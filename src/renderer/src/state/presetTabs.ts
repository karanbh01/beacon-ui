import { findTab, replacePage, selectTab } from './tabs.logic'
import type { OpenedPreset, WorkspaceState } from './tabs.types'

/**
 * Presets opened as tabs (Karan, 2026-11-29). A page's bar of them appears
 * once one is opened: its own arrangement first, then each preset's copy.
 * Only a page's own bar holds them, so a preset opened as a tab never holds
 * another.
 *
 * Pure, as tabs.logic is: every function returns new state.
 */

/**
 * The page key an opened preset's tabs carry: `beacon-view/opened-2`. A
 * slash, because no sidebar page has one.
 */
export function scopeOf(opened: Pick<OpenedPreset, 'page' | 'id'>): string {
  return `${opened.page}/${opened.id}`
}

/** The sidebar page a scope belongs to, or the page itself. */
export function basePage(page: string): string {
  const at = page.indexOf('/')
  return at === -1 ? page : page.slice(0, at)
}

export function openedOn(state: WorkspaceState, page: string): OpenedPreset[] {
  return state.opened.filter((opened) => opened.page === page)
}

/** The opened preset on screen on this page, if one is. */
export function shownPreset(state: WorkspaceState, page: string): OpenedPreset | undefined {
  const id = state.shownByPage[page]
  return state.opened.find((opened) => opened.page === page && opened.id === id)
}

/**
 * The page key of whatever is on screen: the shown preset's scope, or the
 * page itself. What the panes, the layout menu and the keyboard act on.
 */
export function shownPage(state: WorkspaceState, page: string): string {
  const opened = shownPreset(state, page)
  return opened === undefined ? page : scopeOf(opened)
}

/** Deterministic, as tab ids are. */
export function newOpenedId(existing: readonly OpenedPreset[]): string {
  const taken = new Set(existing.map((opened) => opened.id))
  for (let n = 1; ; n++) {
    const id = `opened-${String(n)}`
    if (!taken.has(id)) return id
  }
}

/** Show an opened preset, or with none the page's own arrangement. */
export function showArrangement(
  state: WorkspaceState,
  page: string,
  openedId: string | undefined
): WorkspaceState {
  return { ...state, shownByPage: { ...state.shownByPage, [page]: openedId } }
}

/**
 * Close an opened preset, and every tab in it: they are its copy, and with
 * the preset still saved nothing is lost but changes never saved.
 *
 * The one to its left is shown after it, or the page's own arrangement, as
 * closing a tab hands over to its neighbour.
 */
export function closeOpened(state: WorkspaceState, openedId: string): WorkspaceState {
  const opened = state.opened.find((entry) => entry.id === openedId)
  if (opened === undefined) return state

  const siblings = openedOn(state, opened.page)
  const left = siblings[siblings.indexOf(opened) - 1]
  const scope = scopeOf(opened)
  const emptied = replacePage(state, scope, [], {})
  const showing = state.shownByPage[opened.page] === openedId

  return {
    ...emptied,
    // A tab closed in the copy has nowhere to come back to.
    closed: state.closed.filter((entry) => entry.tab.page !== scope),
    opened: state.opened.filter((entry) => entry.id !== openedId),
    shownByPage: showing ? { ...state.shownByPage, [opened.page]: left?.id } : state.shownByPage
  }
}

/**
 * Selecting a tab shows the arrangement it is in, so one picked from search
 * inside an opened preset is on screen rather than behind its bar.
 */
export function selectShowing(state: WorkspaceState, id: string, pane?: number): WorkspaceState {
  const tab = findTab(state, id)
  if (tab === undefined) return state
  const page = basePage(tab.page)
  const opened = state.opened.find((entry) => scopeOf(entry) === tab.page)
  return selectTab(showArrangement(state, page, opened?.id), id, pane)
}
