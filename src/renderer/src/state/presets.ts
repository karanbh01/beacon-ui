import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { layoutFor, useChrome } from './chrome'
import { pageCode } from '../shell/pages'
import { newOpenedId, scopeOf, showArrangement } from './presetTabs'
import { newTabId, paneKey, replacePage } from './tabs.logic'
import { useWorkspace } from './tabs.store'
import type { Archetype, OpenedPreset, Tab, WorkspaceState } from './tabs.types'

/**
 * A saved arrangement: the layout, the tabs, and what was active (BU-119).
 *
 * Nothing about the DATA is saved. A preset that restores a Prices tab on
 * CMP001 restores the tab; the tab fetches what is current. Anything else
 * would be a stale copy of the engine's answer, which is the failure mode
 * the whole app is built to avoid.
 */
export interface PresetTab {
  pane: number
  viewKind: string
  archetype: Archetype
  title: string
  subject?: string
  pinnedDoc?: string
  /**
   * Index of the tab this one follows, within this preset's own list.
   *
   * Positional because a link is by id and restored tabs get NEW ids. Storing
   * the old id would restore a link to a tab that no longer exists, which
   * reads on screen as an unlinked tab that still shows the chain.
   */
  linkSource?: number
  /** Was the active tab in its pane. */
  active?: boolean
}

export interface Preset {
  id: string
  name: string
  /**
   * Short, typed, and the point of it (BU-120): `DE001` reaches a Data
   * Explorer arrangement from the search bar on any page. The name is what
   * you call it; the code is what you can type without thinking.
   */
  code: string
  /**
   * Presets belong to a page.
   *
   * A view that exists on Data Explorer may not exist on Reports, so a preset
   * offered there could name views the page cannot open.
   */
  page: string
  layout: string
  tabs: readonly PresetTab[]
}

/**
 * The next free code for a page: DE001, DE002, and so on.
 *
 * Numbered per prefix rather than globally, so the numbers on one page do not
 * jump because another page was busy.
 */
export function suggestCode(page: string, existing: readonly Preset[]): string {
  const prefix = pageCode(page)
  const taken = new Set(existing.map((preset) => preset.code.toUpperCase()))
  for (let n = 1; ; n++) {
    const code = `${prefix}${String(n).padStart(3, '0')}`
    if (!taken.has(code)) return code
  }
}

/** Uppercase and unspaced: it is meant to be typed into a search field. */
export function normaliseCode(code: string): string {
  return code.replace(/\s+/g, '').toUpperCase()
}

/** Deterministic, for the same reasons tab ids are. */
export function newPresetId(existing: readonly Preset[]): string {
  const taken = new Set(existing.map((preset) => preset.id))
  for (let n = 1; ; n++) {
    const id = `preset-${String(n)}`
    if (!taken.has(id)) return id
  }
}

/**
 * Capture a page's arrangement.
 *
 * Tab order is preserved as stored, because that IS the order the strips
 * draw: `tabsForPane` filters the same array.
 *
 * `from` is where the tabs are read, when that is a preset opened as a tab
 * on the page rather than the page's own arrangement.
 */
export function capture(
  input: { id: string; name: string; code: string; page: string; layout: string },
  tabs: readonly Tab[],
  activeByPane: Record<string, string | undefined>,
  from: string = input.page
): Preset {
  const mine = tabs.filter((tab) => tab.page === from)
  const index = new Map(mine.map((tab, at) => [tab.id, at]))

  return {
    ...input,
    tabs: mine.map((tab) => {
      const source = tab.linkSourceId === undefined ? undefined : index.get(tab.linkSourceId)
      return {
        pane: tab.pane,
        viewKind: tab.viewKind,
        archetype: tab.archetype,
        title: tab.title,
        ...(tab.subject === undefined ? {} : { subject: tab.subject }),
        ...(tab.pinnedDoc === undefined ? {} : { pinnedDoc: tab.pinnedDoc }),
        ...(source === undefined ? {} : { linkSource: source }),
        ...(activeByPane[paneKey(from, tab.pane)] === tab.id ? { active: true } : {})
      }
    })
  }
}

/**
 * The tabs a preset restores to, and which of them is active in each pane.
 *
 * Ids are minted against the tabs that will REMAIN — every page but this one
 * — so a restored tab cannot collide with one open elsewhere. They are minted
 * in two passes because a link needs the id of a tab that may come later in
 * the list.
 */
export function restore(
  preset: Preset,
  keeping: readonly Tab[]
): { tabs: Tab[]; actives: Record<string, string | undefined> } {
  const minted: Tab[] = []

  for (const saved of preset.tabs) {
    minted.push({
      id: newTabId(saved.viewKind, [...keeping, ...minted]),
      page: preset.page,
      pane: saved.pane,
      viewKind: saved.viewKind,
      archetype: saved.archetype,
      title: saved.title,
      ...(saved.subject === undefined ? {} : { subject: saved.subject }),
      ...(saved.pinnedDoc === undefined ? {} : { pinnedDoc: saved.pinnedDoc }),
      dirty: false
    })
  }

  preset.tabs.forEach((saved, at) => {
    const source = saved.linkSource === undefined ? undefined : minted[saved.linkSource]
    const tab = minted[at]
    if (tab === undefined || source === undefined) return
    tab.linkSourceId = source.id
  })

  const actives: Record<string, string | undefined> = {}
  preset.tabs.forEach((saved, at) => {
    const tab = minted[at]
    if (tab === undefined) return
    // First tab in a pane is a better answer than none: a pane whose active
    // id is missing falls back to its first tab anyway, so say so plainly.
    const key = paneKey(preset.page, saved.pane)
    if (saved.active === true || actives[key] === undefined) actives[key] = tab.id
  })

  return { tabs: minted, actives }
}

/**
 * Applying a preset, as one workspace transition.
 *
 * `subject` points every LOADABLE tab at one instrument (BU-122) — the ones
 * that own a subject, which is what `query` means. A linked tab is left
 * alone deliberately: it follows its source, and writing a subject onto it
 * would sever the link the preset went to the trouble of restoring. Pinned
 * and document tabs have no subject to point.
 */
export function applied(state: WorkspaceState, preset: Preset, subject?: string): WorkspaceState {
  const keeping = state.tabs.filter((tab) => tab.page !== preset.page)
  const { tabs, actives } = restore(preset, keeping)
  const loaded =
    subject === undefined || subject === ''
      ? tabs
      : tabs.map((tab) => (tab.archetype === 'query' ? { ...tab, subject } : tab))

  // Applied to the page's own arrangement, so that is what comes on screen.
  return showArrangement(replacePage(state, preset.page, loaded, actives), preset.page, undefined)
}

/**
 * A preset opened as a tab (Karan, 2026-11-29): a copy of its tabs under the
 * opened preset's own scope, on screen.
 */
export function openedAsTab(
  state: WorkspaceState,
  preset: Preset,
  opened: OpenedPreset
): WorkspaceState {
  const scope = scopeOf(opened)
  const { tabs, actives } = restore({ ...preset, page: scope }, state.tabs)
  return showArrangement(
    { ...replacePage(state, scope, tabs, actives), opened: [...state.opened, opened] },
    opened.page,
    opened.id
  )
}

/**
 * Whether a copy still matches its preset: the layout, and every tab in
 * order. Which tab is active is left out, as looking at another tab is not a
 * change anyone would want to save.
 */
export function sameArrangement(
  preset: Preset,
  layout: string,
  tabs: readonly PresetTab[]
): boolean {
  if (layout !== preset.layout || tabs.length !== preset.tabs.length) return false
  return tabs.every((tab, at) => {
    const saved = preset.tabs[at]
    if (saved === undefined) return false
    return (
      tab.pane === saved.pane &&
      tab.viewKind === saved.viewKind &&
      tab.archetype === saved.archetype &&
      tab.title === saved.title &&
      tab.subject === saved.subject &&
      tab.pinnedDoc === saved.pinnedDoc &&
      tab.linkSource === saved.linkSource
    )
  })
}

/** Whether an opened preset's copy has changed since it was opened or saved. */
export function changedCopy(
  preset: Preset,
  opened: OpenedPreset,
  workspace: WorkspaceState,
  layoutByPage: Record<string, string | undefined>
): boolean {
  const scope = scopeOf(opened)
  const layout = layoutFor(layoutByPage, scope)
  const now = capture({ ...preset, layout }, workspace.tabs, workspace.activeByPane, scope)
  return !sameArrangement(preset, layout, now.tabs)
}

/** Tabs a subject can be loaded into: enough to say so before applying. */
export function loadableTabs(preset: Preset): number {
  return preset.tabs.filter((tab) => tab.archetype === 'query').length
}

export function presetsFor(presets: readonly Preset[], page: string): Preset[] {
  return presets.filter((preset) => preset.page === page)
}

/** By code or by name, from anywhere: search is app-wide, presets are not. */
export function matchesPreset(preset: Preset, needle: string): boolean {
  return preset.code.toLowerCase().includes(needle) || preset.name.toLowerCase().includes(needle)
}

/**
 * Give every stored preset a code (BU-120).
 *
 * Presets saved by BU-119 have none, and one without a code cannot be
 * searched for — which is now the main way they are reached.
 */
export function migratePresets(persisted: unknown): { presets: Preset[] } {
  const stored = persisted as { presets?: (Partial<Preset> & { id: string })[] } | undefined
  const presets: Preset[] = []

  for (const saved of stored?.presets ?? []) {
    if (saved.page === undefined || saved.layout === undefined) continue
    presets.push({
      id: saved.id,
      name: saved.name ?? saved.id,
      // Numbered against what this pass has already assigned, so a store of
      // five Data Explorer presets comes out DE001…DE005.
      code: normaliseCode(saved.code ?? '') || suggestCode(saved.page, presets),
      page: saved.page,
      layout: saved.layout,
      tabs: saved.tabs ?? []
    })
  }

  return { presets }
}

interface PresetsStore {
  presets: Preset[]
  /**
   * Saves the page's current arrangement, and answers with the preset saved.
   *
   * A name already in use on that page is replaced rather than duplicated.
   * The result comes back so the caller can confirm the code — one assigned
   * and never shown is one nobody can search for.
   */
  save: (name: string, page: string, code?: string, from?: string) => Preset | undefined
  /** `subject` points every loadable tab at one instrument (BU-122). */
  /**
   * Take the page's current arrangement into a preset that already exists
   * (BU-136), keeping its name and its code — the code especially, since it
   * is what anybody who wrote it down will type.
   */
  overwrite: (id: string, from?: string) => Preset | undefined
  apply: (id: string, subject?: string) => void
  /**
   * Open a preset as a tab of its own (Karan, 2026-11-29), or show the one
   * already open.
   */
  openAsTab: (id: string) => void
  forget: (id: string) => void
}

/**
 * The saved arrangements, and the two stores they span.
 *
 * A preset is a layout AND a set of tabs, which live in different stores, so
 * something has to know both. Doing it here rather than in a component keeps
 * the pair atomic — a layout applied without its tabs is an arrangement
 * nobody saved.
 */
export const usePresets = create<PresetsStore>()(
  persist(
    (set, get) => ({
      presets: [],

      save: (name, page, code, from) => {
        const trimmed = name.trim()
        if (trimmed === '') return undefined

        const workspace = useWorkspace.getState()
        const layout = layoutFor(useChrome.getState().layoutByPage, from ?? page)
        const state = get()

        // Same name on the same page is the same preset, re-saved. Two
        // entries reading "Research" would be indistinguishable in a menu.
        const replacing = state.presets.find(
          (preset) => preset.page === page && preset.name === trimmed
        )
        const others = state.presets.filter((preset) => preset.id !== replacing?.id)
        const asked = normaliseCode(code ?? '')
        const free = asked !== '' && !others.some((preset) => preset.code === asked)

        const saved = capture(
          {
            id: replacing?.id ?? newPresetId(state.presets),
            name: trimmed,
            // A code already spoken for falls back to a fresh one rather than
            // refusing: saving the arrangement is the point, and two presets
            // answering to DE001 would make searching it a coin toss.
            code: free ? asked : suggestCode(page, others),
            page,
            layout
          },
          workspace.tabs,
          workspace.activeByPane,
          from
        )

        set({
          presets:
            replacing === undefined
              ? [...others, saved]
              : state.presets.map((preset) => (preset.id === saved.id ? saved : preset))
        })

        return saved
      },

      overwrite: (id, from) => {
        const existing = get().presets.find((entry) => entry.id === id)
        if (existing === undefined) return undefined

        const workspace = useWorkspace.getState()
        const saved = capture(
          {
            id: existing.id,
            name: existing.name,
            code: existing.code,
            page: existing.page,
            layout: layoutFor(useChrome.getState().layoutByPage, from ?? existing.page)
          },
          workspace.tabs,
          workspace.activeByPane,
          from
        )

        set((state) => ({
          presets: state.presets.map((preset) => (preset.id === id ? saved : preset))
        }))

        return saved
      },

      apply: (id, subject) => {
        const preset = get().presets.find((entry) => entry.id === id)
        if (preset === undefined) return

        useChrome.getState().setLayout(preset.page, preset.layout)
        // Written through `setState` rather than as an action on the
        // workspace store, so that store never has to import this one: two
        // zustand modules importing each other is a cycle, and a cycle
        // between two PERSISTED stores is one that shows up as state
        // quietly not being there.
        useWorkspace.setState((state) => applied(state, preset, subject))
      },

      openAsTab: (id) => {
        const preset = get().presets.find((entry) => entry.id === id)
        if (preset === undefined) return

        const workspace = useWorkspace.getState()
        const already = workspace.opened.find(
          (opened) => opened.page === preset.page && opened.presetId === id
        )
        if (already !== undefined) {
          workspace.showArrangement(preset.page, already.id)
          return
        }

        const opened: OpenedPreset = {
          id: newOpenedId(workspace.opened),
          page: preset.page,
          presetId: id,
          title: preset.name
        }
        // Opened ids come round again once closed, so the dividers start even
        // rather than where an earlier copy left them.
        const chrome = useChrome.getState()
        const scope = scopeOf(opened)
        chrome.setLayout(scope, preset.layout)
        chrome.resetSplit(scope, preset.layout, 'x')
        chrome.resetSplit(scope, preset.layout, 'y')
        useWorkspace.setState((state) => openedAsTab(state, preset, opened))
      },

      forget: (id) => {
        set((state) => ({ presets: state.presets.filter((preset) => preset.id !== id) }))
      }
    }),
    {
      name: 'beacon.presets',
      version: 2,
      migrate: (persisted) => migratePresets(persisted)
    }
  )
)
