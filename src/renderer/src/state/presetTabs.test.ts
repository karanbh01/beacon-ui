import { describe, expect, it } from 'vitest'
import { applied, changedCopy, openedAsTab, type Preset } from './presets'
import { basePage, closeOpened, openedOn, scopeOf, selectShowing, shownPage } from './presetTabs'
import { closeTab, emptyWorkspace, openOrRetarget, paneKey, tabsForPage } from './tabs.logic'
import type { OpenedPreset, Tab, WorkspaceState } from './tabs.types'

function tab(over: Partial<Tab> & { id: string }): Tab {
  return {
    page: 'data-explorer',
    pane: 0,
    viewKind: 'prices',
    archetype: 'query',
    title: 'Prices',
    dirty: false,
    ...over
  }
}

const RESEARCH: Preset = {
  id: 'preset-1',
  name: 'Research',
  code: 'DE001',
  page: 'data-explorer',
  layout: 'columns',
  tabs: [
    { pane: 0, viewKind: 'prices', archetype: 'query', title: 'Prices', subject: 'CMP001' },
    { pane: 1, viewKind: 'charting', archetype: 'linked', title: 'Charting', linkSource: 0 }
  ]
}

const OPENED: OpenedPreset = {
  id: 'opened-1',
  page: 'data-explorer',
  presetId: 'preset-1',
  title: 'Research'
}

// The page's own arrangement: one Prices tab on CMP009.
const PAGE: WorkspaceState = {
  ...emptyWorkspace(),
  tabs: [tab({ id: 'tab-prices', subject: 'CMP009' })],
  activeByPane: { [paneKey('data-explorer', 0)]: 'tab-prices' }
}

const SCOPE = 'data-explorer/opened-1'

describe('a preset opened as a tab (Karan, 2026-11-29)', () => {
  it('copies the preset under its own scope and shows it, leaving the page alone', () => {
    const state = openedAsTab(PAGE, RESEARCH, OPENED)

    expect(scopeOf(OPENED)).toBe(SCOPE)
    expect(basePage(SCOPE)).toBe('data-explorer')
    expect(shownPage(state, 'data-explorer')).toBe(SCOPE)
    expect(tabsForPage(state, 'data-explorer')).toEqual(PAGE.tabs)

    const copy = tabsForPage(state, SCOPE)
    expect(copy.map((entry) => entry.title)).toEqual(['Prices', 'Charting'])
    // The link is rebuilt inside the copy, to the copy's own Prices.
    expect(copy[1]?.linkSourceId).toBe(copy[0]?.id)
    expect(copy.every((entry) => !PAGE.tabs.some((own) => own.id === entry.id))).toBe(true)
  })

  it('opens a view into what is on screen, under an id of its own', () => {
    const state = openedAsTab(
      { ...PAGE, tabs: [tab({ id: 'reference-CMP001', viewKind: 'reference' })] },
      { ...RESEARCH, tabs: [] },
      OPENED
    )
    const next = openOrRetarget(state, {
      page: shownPage(state, 'data-explorer'),
      viewKind: 'reference',
      title: 'Reference Data',
      subject: 'CMP001'
    })
    const opened = tabsForPage(next, SCOPE)
    expect(opened).toHaveLength(1)
    expect(opened[0]?.id).not.toBe('reference-CMP001')
  })

  it('stays the preset until something in it changes', () => {
    const layouts = { [SCOPE]: 'columns' }
    const state = openedAsTab(PAGE, RESEARCH, OPENED)
    expect(changedCopy(RESEARCH, OPENED, state, layouts)).toBe(false)

    // Looking at another tab is not a change.
    const looked = selectShowing(state, tabsForPage(state, SCOPE)[1]?.id ?? '')
    expect(changedCopy(RESEARCH, OPENED, looked, layouts)).toBe(false)

    expect(changedCopy(RESEARCH, OPENED, state, { [SCOPE]: 'rows' })).toBe(true)
    const closed = closeTab(state, tabsForPage(state, SCOPE)[1]?.id ?? '', 1, 2)
    expect(changedCopy(RESEARCH, OPENED, closed, layouts)).toBe(true)
  })

  it('shows the arrangement a tab picked from elsewhere is in', () => {
    const state = openedAsTab(PAGE, RESEARCH, OPENED)
    const own = selectShowing(state, 'tab-prices')
    expect(shownPage(own, 'data-explorer')).toBe('data-explorer')

    const back = selectShowing(own, tabsForPage(state, SCOPE)[0]?.id ?? '')
    expect(shownPage(back, 'data-explorer')).toBe(SCOPE)
  })

  it('closes with its tabs, handing over to its left and forgetting its closed tabs', () => {
    const second: OpenedPreset = { ...OPENED, id: 'opened-2' }
    const both = openedAsTab(openedAsTab(PAGE, RESEARCH, OPENED), RESEARCH, second)
    const inCopy = tabsForPage(both, 'data-explorer/opened-2')[0]?.id ?? ''
    const withClosed = closeTab(both, inCopy, 0, 2)

    const state = closeOpened(withClosed, 'opened-2')
    expect(openedOn(state, 'data-explorer')).toEqual([OPENED])
    expect(shownPage(state, 'data-explorer')).toBe(SCOPE)
    expect(tabsForPage(state, 'data-explorer/opened-2')).toEqual([])
    expect(state.closed).toEqual([])

    const last = closeOpened(state, 'opened-1')
    expect(openedOn(last, 'data-explorer')).toEqual([])
    expect(shownPage(last, 'data-explorer')).toBe('data-explorer')
    expect(tabsForPage(last, 'data-explorer')).toEqual(PAGE.tabs)
  })

  it('is left behind when a preset is applied to the page, which comes on screen', () => {
    const state = applied(openedAsTab(PAGE, RESEARCH, OPENED), RESEARCH)
    expect(shownPage(state, 'data-explorer')).toBe('data-explorer')
    expect(tabsForPage(state, SCOPE)).toHaveLength(2)
  })
})
