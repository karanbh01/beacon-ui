import { useEffect, useState } from 'react'
import type { ReactElement } from 'react'
import type { AppInfo } from '@shared/ipc'
import { BeaconProvider } from './api/BeaconProvider'
import { JobTray } from './api/JobTray'
import { useDataAge } from './api/useHealth'
import { AssistantPanel } from './assistant/AssistantPanel'
import { MockTranscript } from './assistant/transcript'
import { AppShell } from './shell/AppShell'
import { useNavigationKeys } from './shell/navigationKeys'
import { PaneHost } from './shell/PaneHost'
import { DataSourcesDialog, type SourcesStart } from './shell/DataSourcesDialog'
import { PresetDialog } from './shell/PresetDialog'
import { PresetSaved } from './shell/PresetSaved'
import { PresetTabs } from './shell/PresetTabs'
import { openedOn, shownPage } from './state/presetTabs'
import { HomeView } from './views/home/HomeView'
import { useEngineChangelog } from './views/shared/queries'
import { inOrder, startJobRecorder } from './views/home/jobActivity'
import { useActivityLog } from './state/activityLog'
import { useEngine } from './state/engine'
import { useTheme } from './state/theme'
import { runUpdateAction, useUpdate } from './state/update'
import { usePresets, type Preset } from './state/presets'
import { useWorkspace } from './state/tabs.store'
import { registerPlaceholderViews } from './views/register'
import { allViews, type ViewOption } from './shell/viewRegistry'
import { useBackgroundWork } from './api/work'
import { assistantShips } from './shell/release'
import { DataPreferencesDialog } from './shell/DataPreferencesDialog'
import { FindBar } from './shell/find/FindBar'

type BridgeState = { status: 'pending' } | { status: 'ok'; info: AppInfo } | { status: 'failed' }

// Registered at module scope so the registry is populated before the first
// render — a view resolved during render would otherwise miss it.
registerPlaceholderViews()

/**
 * Home, every launch — not the last page visited.
 *
 * `home` deliberately matches no sidebar id, which is what leaves every slot
 * unhighlighted while it is showing. That is the frame's behaviour (its
 * Sidebar instance highlights nothing) rather than an oversight.
 */
const HOME_PAGE = 'home'

const REPO = 'https://github.com/karanbh01/beacon-ui'

/**
 * Everything that needs the API client sits inside BeaconProvider, so the
 * shell can render before — and without — an engine.
 */
export function App(): ReactElement {
  const engine = useEngine()

  return (
    <BeaconProvider engine={engine}>
      <AppBody />
    </BeaconProvider>
  )
}

function AppBody(): ReactElement {
  const [bridge, setBridge] = useState<BridgeState>({ status: 'pending' })
  const [page, setPage] = useState(HOME_PAGE)
  const [assistantOpen, setAssistantOpen] = useState(false)
  const [namingPreset, setNamingPreset] = useState(false)
  // Closed, open on the list, or open to go straight to a picker.
  const [managingSources, setManagingSources] = useState<SourcesStart | 'list' | undefined>(
    undefined
  )
  const [editingPreferences, setEditingPreferences] = useState(false)
  const [justSaved, setJustSaved] = useState<Preset | undefined>(undefined)
  const engine = useEngine()
  const update = useUpdate()
  const dataAge = useDataAge()
  const work = useBackgroundWork()
  const changelog = useEngineChangelog()
  const selectTab = useWorkspace((state) => state.selectTab)
  // A preset opened as a tab draws in place of the page's panes (Karan, 2026-11-29).
  const shown = useWorkspace((state) => shownPage(state, page))
  const hasOpened = useWorkspace((state) => openedOn(state, page).length > 0)
  const openOrRetarget = useWorkspace((state) => state.openOrRetarget)
  const logged = useActivityLog((state) => state.entries)
  const applyPreset = usePresets((state) => state.apply)
  const presets = usePresets((state) => state.presets)

  // Fixed at mount rather than recomputed each render, so Home's date and its
  // relative timestamps agree with each other and nothing re-renders on a tick.
  const [today] = useState(() => new Date())

  /**
   * An identifier picked from the app-wide search (BU-72).
   *
   * Retargets the Prices tab already open rather than stacking another —
   * `openOrRetarget` is the same route a watchlist row takes, so anything
   * linked to that tab follows along, which is the point of a link.
   */
  const openIdentifier = (subject: string): void => {
    setPage('data-explorer')
    openOrRetarget({
      page: 'data-explorer',
      viewKind: 'prices',
      title: 'Prices',
      subject
    })
  }

  /**
   * A view picked from the palette, optionally pinned to a subject (BU-79).
   *
   * Goes to the page that holds the view, because a view is not reachable
   * from anywhere else — `openOrRetarget` then reuses a tab of that kind if
   * one is already open, which is what stops "frontier" stacking a new tab
   * every time it is typed.
   */
  const openView = (view: ViewOption, subject?: string): void => {
    setPage(view.page)
    openOrRetarget({
      page: view.page,
      viewKind: view.viewKind,
      title: view.title,
      subject: subject ?? ''
    })
  }

  /** An index from the palette: its overview, pinned to the index. */
  const openIndex = (id: string): void => {
    setPage('beacon-view')
    openOrRetarget({
      page: 'beacon-view',
      viewKind: 'index-overview',
      title: 'Index Overview',
      subject: id
    })
  }

  // The footer toggle is the manual override (BU-39). Until someone touches
  // it the preference stays `system`, so a fresh install follows the OS live;
  // flipping it writes an explicit light or dark and stops tracking.
  const theme = useTheme()

  useEffect(() => {
    // Never let a bridge failure escape this effect. An uncaught throw here
    // tears down the whole React tree and the user gets a blank window.
    const load = async (): Promise<void> => {
      const api = window.beacon
      if (api === undefined) {
        setBridge({ status: 'failed' })
        return
      }
      try {
        setBridge({ status: 'ok', info: await api.appInfo() })
      } catch {
        setBridge({ status: 'failed' })
      }
    }
    void load()
  }, [])

  // Every job the app watches goes into Home's activity log (BU-287).
  useEffect(() => startJobRecorder(), [])

  // Ctrl+arrows between sections and windows, Shift+arrows between tabs.
  useNavigationKeys(page, setPage)

  // beacon-ui's own version, distinct from py-beacon's which the engine reports.
  const appVersion = bridge.status === 'ok' ? bridge.info.version : undefined

  return (
    <AppShell
      sidebar={{ activeId: page, onSelect: setPage }}
      menuBar={{
        onToggleAssistant: () => {
          setAssistantOpen((open) => !open)
        },
        // The data sources panel reports what is actually connected, so it
        // needs the same engine state the footer uses.
        engine: engine.status,
        onManageSources: (start) => {
          setManagingSources(start ?? 'list')
        },
        onDataPreferences: () => {
          setEditingPreferences(true)
        },
        onSelectTab: selectTab,
        onOpenIdentifier: openIdentifier,
        onOpenView: openView,
        onOpenIndex: openIndex,
        // Layout is per page (BU-75), so the bar's layout menu needs to know
        // which one it is acting on.
        page,
        onGoHome: () => {
          setPage(HOME_PAGE)
        },
        // Saving needs a name typed somewhere, and the bar has nowhere to put
        // one — so it asks, and the dialog lands here (BU-119).
        onSavePreset: () => {
          setNamingPreset(true)
        },

        // Applying from search has to travel: the arrangement is on another
        // page as often as not, and restoring it out of sight would look
        // like nothing happened (BU-120).
        onApplyPreset: (id: string, subject?: string) => {
          const preset = presets.find((entry) => entry.id === id)
          if (preset === undefined) return
          applyPreset(id, subject)
          setPage(preset.page)
        },
        ...(bridge.status === 'ok' ? { platform: bridge.info.platform } : {})
      }}
      footer={{
        // Truthful: this is the python supervisor's own state, pushed from
        // main, not an inference from whether the IPC bridge answered.
        engine: {
          state: engine.status,
          ...(engine.version === undefined ? {} : { version: engine.version }),
          ...(engine.detail === undefined ? {} : { detail: engine.detail }),
          ...(engine.busy === undefined ? {} : { busy: engine.busy })
        },
        // Real freshness from /health's cache_age, refreshed when py-beacon
        // publishes a data.freshness event rather than on a timer.
        ...(dataAge === undefined ? {} : { dataUpdated: dataAge }),
        // Off main's /health poll, beside the version it already carries.
        data: {
          ...(engine.dataLoaded === undefined ? {} : { loaded: engine.dataLoaded }),
          ...(engine.dataLoading === undefined ? {} : { loading: engine.dataLoading })
        },
        // Everything running anywhere in the app, in one place (BU-201). It
        // sits beside data freshness because it answers the same kind of
        // question: is what I am looking at finished?
        work,
        ...(appVersion === undefined ? {} : { version: appVersion }),
        // electron-updater, live from main. Nothing downloads unasked, so
        // this is also the control surface — see ADR-0004.
        update,
        onUpdateAction: runUpdateAction,
        themeMode: theme.mode,
        onThemeChange: theme.setPreference,
        // The button has rendered against this prop since it was added and
        // nothing ever supplied it, so it did nothing at all (BU-112).
        onOpenRepo: () => {
          void window.beacon?.shell.openExternal(REPO)
        }
      }}
      {...(assistantOpen && assistantShips()
        ? {
            assistant: (
              <AssistantPanel
                context={['TECH10 Backtest']}
                onClose={() => {
                  setAssistantOpen(false)
                }}
              >
                <MockTranscript />
              </AssistantPanel>
            )
          }
        : {})}
    >
      {page === HOME_PAGE ? (
        <HomeView
          today={today}
          running={{ app: appVersion, engine: engine.version }}
          engineChangelog={changelog.data?.entries}
          activity={inOrder(logged)}
          now={Date.now()}
          onOpenActivity={(target) => {
            const view = allViews().find((option) => option.viewKind === target.viewKind)
            if (view !== undefined) openView(view, target.subject)
          }}
          onQuickstart={(target, tab) => {
            setPage(target)
            selectTab(tab)
          }}
        />
      ) : hasOpened ? (
        <div className="preset-tabs-host">
          <PresetTabs page={page} onSaved={setJustSaved} />
          <PaneHost key={shown} page={shown} />
        </div>
      ) : (
        <PaneHost page={page} />
      )}
      {namingPreset && (
        <PresetDialog
          page={page}
          from={shown}
          onSaved={setJustSaved}
          onClose={() => {
            setNamingPreset(false)
          }}
        />
      )}

      {managingSources !== undefined && (
        <DataSourcesDialog
          {...(managingSources === 'list' ? {} : { start: managingSources })}
          onClose={() => {
            setManagingSources(undefined)
          }}
        />
      )}

      {/* Ctrl+F's find bar, over the windows (BU-283). */}
      <FindBar />

      {editingPreferences && (
        <DataPreferencesDialog
          onClose={() => {
            setEditingPreferences(false)
          }}
        />
      )}

      {justSaved !== undefined && (
        <PresetSaved
          preset={justSaved}
          onDismiss={() => {
            setJustSaved(undefined)
          }}
        />
      )}

      <JobTray />
    </AppShell>
  )
}
