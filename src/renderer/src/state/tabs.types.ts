/**
 * Tab model, specified from taxonomy §1–2 before any view consumes it.
 *
 * The six archetypes in §1 reduce to five stored shapes, because "document
 * (active)" and "document (dirty)" differ only by the `dirty` flag — active
 * is a property of the workspace, not of the tab.
 *
 *   archetype   chip            subject source        can type?
 *   ---------   -------------   -------------------   ---------
 *   document    none            n/a                   n/a
 *   global      none            n/a                   n/a
 *   query       subject         its own `subject`     yes
 *   linked      subject+chain   ANOTHER TAB, live     yes → severs
 *   pinned      chain           `pinnedDoc`, fixed    no query bar
 *
 * The single most important rule: a linked tab does NOT store a subject. It
 * resolves one from its source every read. Storing a copy is the obvious
 * shortcut and it is wrong — the copy drifts the moment the source changes,
 * which is exactly the behaviour the link exists to provide.
 */

export type Archetype = 'document' | 'global' | 'query' | 'linked' | 'pinned'

export interface Tab {
  id: string
  /** Sidebar page this tab belongs to. Tabs are per-page (BU-17). */
  page: string
  /**
   * Pane within the page (BU-55). 0 is the first pane.
   *
   * Stored, not derived, and deliberately NOT clamped to the current layout:
   * a tab put in pane 3 keeps saying so after a collapse to one pane, so
   * splitting again puts it back where it was. `visiblePane` does the
   * clamping at read time.
   */
  pane: number
  /** Which view component renders in the pane. */
  viewKind: string
  archetype: Archetype
  title: string
  /** Own subject. Only meaningful for `query`. */
  subject?: string
  /** Document this view is pinned to. Only meaningful for `pinned`. */
  pinnedDoc?: string
  /** Tab whose subject this one follows. Only meaningful for `linked`. */
  linkSourceId?: string
  /** Unsaved changes. Only documents own dirty state (taxonomy §1). */
  dirty: boolean
}

/**
 * A preset opened as a tab of its own (Karan, 2026-11-29): a copy of its
 * arrangement, drawn in place of the page's panes while it is the one shown,
 * and the preset's again only once saved.
 *
 * Its tabs are ordinary tabs whose `page` is this one's scope (`scopeOf`), so
 * everything already keyed by page serves it unchanged: the active map, the
 * layout and splits, the current window.
 */
export interface OpenedPreset {
  id: string
  /** The sidebar page whose bar it sits on. */
  page: string
  presetId: string
  /** The preset's name when opened, for one forgotten since. */
  title: string
}

/** A closed tab kept for reopen, with the index it occupied. */
export interface ClosedTab {
  tab: Tab
  index: number
}

export interface WorkspaceState {
  tabs: Tab[]
  /**
   * Active tab id per pane, keyed by `paneKey(page, pane)` — so switching
   * pages restores where you were in each pane.
   *
   * Keyed by the pane a tab is VISIBLE in rather than the one it is stored
   * in. Selection has to be authoritative: when a collapse folds panes 0 and
   * 3 into one strip, clicking a tab from either has to win, and it cannot if
   * two stored panes each keep their own answer.
   */
  activeByPane: Record<string, string | undefined>
  /** Presets opened as tabs, in the order their bar draws them. */
  opened: OpenedPreset[]
  /**
   * Per sidebar page, the opened preset on screen. None is the page's own
   * arrangement, which is all a page without opened presets has.
   */
  shownByPage: Record<string, string | undefined>
  /** Most-recently-closed first. */
  closed: ClosedTab[]
  /**
   * Monotonic stamp per tab id, for "what was I just doing" (BU-79).
   *
   * Deliberately NOT persisted — `partialize` covers tabs and the active map
   * only, so this is session-scoped and needs no migration. Recency across a
   * restart would also be a lie: the tabs are restored all at once, so every
   * stamp would say the same thing.
   */
  activatedAt: Record<string, number | undefined>
}
