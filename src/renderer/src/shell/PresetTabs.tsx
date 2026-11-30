import type { ReactElement } from 'react'
import { Button } from '../components/Button/Button'
import { Tab } from '../components/Tab/Tab'
import { TabBar } from '../components/Tab/TabBar'
import { useChrome } from '../state/chrome'
import { changedCopy, usePresets, type Preset } from '../state/presets'
import { openedOn, scopeOf, shownPreset } from '../state/presetTabs'
import { useWorkspace } from '../state/tabs.store'
import type { OpenedPreset } from '../state/tabs.types'
import { pageLabel } from './pages'
import './PresetTabs.css'

export interface PresetTabsProps {
  /** The sidebar page whose bar this is. */
  page: string
  /** What was saved, so the app can say so as it does for any preset. */
  onSaved?: (preset: Preset) => void
}

/**
 * The bar of presets opened as tabs (Karan, 2026-11-29), over the panes: the
 * page's own arrangement first, then a copy of each preset opened. Only there
 * once one is, and a step lighter than the strips below it, as the level
 * above them.
 *
 * A copy stays a copy until saved: its dot says it has changed since, and
 * Save puts it back into the preset.
 */
export function PresetTabs({ page, onSaved }: PresetTabsProps): ReactElement {
  // All of it: whether a copy has changed is read off its tabs.
  const workspace = useWorkspace()
  const layoutByPage = useChrome((state) => state.layoutByPage)
  const presets = usePresets((state) => state.presets)
  const overwrite = usePresets((state) => state.overwrite)

  const mine = openedOn(workspace, page)
  const shown = shownPreset(workspace, page)
  const presetOf = (entry: OpenedPreset): Preset | undefined =>
    presets.find((preset) => preset.id === entry.presetId)
  // The code too, as the picker and Save show it: two copies of one name stay apart.
  const labelOf = (entry: OpenedPreset): string => {
    const preset = presetOf(entry)
    return preset === undefined ? entry.title : `${preset.name} [${preset.code}]`
  }
  const changed = (entry: OpenedPreset): boolean => {
    const preset = presetOf(entry)
    return preset !== undefined && changedCopy(preset, entry, workspace, layoutByPage)
  }
  const saving = shown !== undefined && changed(shown) ? presetOf(shown) : undefined

  return (
    <div className="preset-tabs">
      <TabBar
        className="preset-tabs-bar"
        activeIndex={shown === undefined ? 0 : mine.indexOf(shown) + 1}
      >
        <Tab
          label={pageLabel(page)}
          active={shown === undefined}
          onSelect={() => {
            workspace.showArrangement(page, undefined)
          }}
        />
        {mine.map((entry) => (
          <Tab
            key={entry.id}
            className="preset-tab"
            label={labelOf(entry)}
            active={entry.id === shown?.id}
            dirty={changed(entry)}
            onSelect={() => {
              workspace.showArrangement(page, entry.id)
            }}
            onClose={() => {
              workspace.closeOpened(entry.id)
            }}
          />
        ))}
      </TabBar>

      {saving !== undefined && shown !== undefined && (
        <Button
          variant="accent"
          className="preset-tabs-save"
          onClick={() => {
            const stored = overwrite(saving.id, scopeOf(shown))
            if (stored !== undefined) onSaved?.(stored)
          }}
        >
          Save to {saving.code}
        </Button>
      )}
    </div>
  )
}
