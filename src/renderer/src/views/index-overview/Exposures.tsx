import { useState, type ReactElement } from 'react'
import type { StatisticSpec, TableFrame, Unit } from '../../api/analytics'
import { Section } from '../../components/Section/Section'
import { SegmentedControl } from '../../components/SegmentedControl/SegmentedControl'
import { percent, signedPercent } from '../shared/indexMetrics'
import { EdgeScroll } from '../home/EdgeScroll'
import { HoverTip } from './HoverTip'
import { BenchmarkMark } from './StyleBox'

type Grouping = 'sector' | 'country' | 'factor' | 'theme'

const GROUPINGS = [
  { value: 'sector', label: 'Sector' },
  { value: 'country', label: 'Country' },
  { value: 'factor', label: 'Factor' },
  { value: 'theme', label: 'Theme' }
] as const

/** A grouping's weights, a share of each book; or its exposures, signed and about zero. */
type Measure = 'weight' | 'exposure'

interface Exposure {
  group: string
  fund: number
  /** Undefined when the engine gives no index figure for it. */
  index: number | undefined
  /** A benchmark other than the index; null when there is none, or it is the index. */
  benchmark: number | null
  /** The engine's own active exposure, for factors and themes. */
  active?: number | undefined
  /** A theme's score is a fraction of the business, a factor's a ratio (BN-490). */
  unit?: Unit | null | undefined
}

/** A factor's or theme's exposures: py-beacon's frame and its columns' labels. */
interface Loadings {
  frame: TableFrame | undefined
  spec: StatisticSpec | undefined
  /** The themes are a setting, so their labels come with the run, `labels/ai` (BN-490). */
  summary?: Record<string, unknown> | undefined
}

/**
 * Under the style box (BU-294): where the fund's money is by sector or by
 * country, against the index (Karan, 2026-11-20), and what it is exposed to
 * by factor and by theme (Karan, 2026-11-29). A thick bar for the fund and
 * the style box's diamond for the index, with the figures on hover; a long
 * list scrolls inside its own box so the face keeps its shape. A benchmark
 * other than the index is the style box's X. The weights' table is
 * provisional until py-beacon names its own, as the themes' is.
 */
export function Exposures({
  frame,
  factors,
  themes,
  benchmarkIsIndex
}: {
  frame: TableFrame | undefined
  factors: Loadings
  themes: Loadings
  benchmarkIsIndex: boolean
}): ReactElement {
  const [chosen, setGrouping] = useState<Grouping>('sector')
  // Only the groupings the run has figures for (py-beacon BN-424 leaves a field it kept none for out).
  const offered = GROUPINGS.filter((option) => {
    if (option.value === 'factor') return (factors.frame?.data.length ?? 0) > 0
    if (option.value === 'theme') return (themes.frame?.data.length ?? 0) > 0
    return (
      frame?.data.some((cells) => cells[frame.columns.indexOf('grouping')] === option.value) ??
      false
    )
  })
  const grouping = offered.some((option) => option.value === chosen)
    ? chosen
    : (offered[0]?.value ?? chosen)
  const loadings = grouping === 'factor' ? factors : grouping === 'theme' ? themes : undefined
  const measure: Measure = loadings === undefined ? 'weight' : 'exposure'
  const shown = loadings === undefined ? frame : loadings.frame
  const rows =
    shown === undefined
      ? []
      : loadings === undefined
        ? exposuresOf(shown, grouping, benchmarkIsIndex)
        : loadingsOf(shown, loadings, benchmarkIsIndex)

  return (
    <Section
      title="Exposures"
      className="exposures"
      aside={
        offered.length > 1 ? (
          <SegmentedControl
            segments={offered}
            value={grouping}
            onChange={setGrouping}
            label="Exposures by"
          />
        ) : undefined
      }
    >
      {shown === undefined ? (
        <p className="summary-profile-none type-11">Not worked out</p>
      ) : (
        // Home's scrolling list: no scrollbar, and an edge with more beyond it blurs.
        <EdgeScroll>
          <div className="exposures-list">
            {rows.map((row) => (
              <ExposureRow
                key={row.group}
                row={row}
                scale={scaleOf(rows)}
                measure={measure}
                benchmarkIsIndex={benchmarkIsIndex}
              />
            ))}
          </div>
        </EdgeScroll>
      )}
    </Section>
  )
}

/**
 * The span every row is drawn on: from zero, or from the lowest exposure
 * below it, to the highest figure in any book, a little wider so the
 * largest bar nearly fills the width.
 */
function scaleOf(rows: readonly Exposure[]): { floor: number; top: number } {
  const values = rows.flatMap((row) => [row.fund, row.index ?? 0, row.benchmark ?? 0])
  return {
    floor: Math.min(0, ...values) * 1.05,
    top: Math.max(...values, 0.0001) * 1.05
  }
}

function ExposureRow({
  row,
  scale,
  measure,
  benchmarkIsIndex
}: {
  row: Exposure
  scale: { floor: number; top: number }
  measure: Measure
  benchmarkIsIndex: boolean
}): ReactElement {
  const along = (value: number): number => ((value - scale.floor) / (scale.top - scale.floor)) * 100
  const at = (value: number): string => `${String(along(value))}%`
  // The bar runs from zero, leftwards for a negative exposure.
  const start = Math.min(0, row.fund)
  return (
    <HoverTip
      // Cash apart and in grey: money the fund holds, not an exposure (Karan, 2026-11-20).
      className={row.group === 'Cash' ? 'exposure exposure-cash' : 'exposure'}
      tip={<ExposureTip row={row} measure={measure} benchmarkIsIndex={benchmarkIsIndex} />}
    >
      <span className="exposure-name type-11">{row.group}</span>
      <span className="exposure-track">
        <span
          className="exposure-fill"
          style={{
            left: at(start),
            width: `${String(along(start + Math.abs(row.fund)) - along(start))}%`
          }}
        />
        {scale.floor < 0 && <span className="exposure-zero" style={{ left: at(0) }} />}
        {row.index !== undefined && (
          <svg
            className="exposure-index"
            style={{ left: at(row.index) }}
            width={10}
            height={10}
            aria-hidden="true"
          >
            <rect x={2} y={2} width={6} height={6} transform="rotate(45 5 5)" />
          </svg>
        )}
        {row.benchmark !== null && (
          <svg
            className="exposure-index"
            style={{ left: at(row.benchmark) }}
            width={10}
            height={10}
            aria-hidden="true"
          >
            <BenchmarkMark x={5} y={5} half={3.5} />
          </svg>
        )}
      </span>
    </HoverTip>
  )
}

function ExposureTip({
  row,
  measure,
  benchmarkIsIndex
}: {
  row: Exposure
  measure: Measure
  benchmarkIsIndex: boolean
}): ReactElement {
  const index = benchmarkIsIndex ? 'Index/benchmark' : 'Index'
  const benchmark = row.benchmark
  if (measure === 'exposure') return <LoadingTip row={row} index={index} />
  return (
    <>
      <div className="header-tip-title">{row.group}</div>
      <dl className="header-tip-params">
        <dt>Fund</dt>
        <dd>{percent(row.fund * 100, 1)}</dd>
        <dt>{index}</dt>
        <dd>{percent((row.index ?? 0) * 100, 1)}</dd>
        {benchmark !== null && (
          <>
            <dt>Benchmark</dt>
            <dd>{percent(benchmark * 100, 1)}</dd>
          </>
        )}
        <dt>{`vs. ${index.toLowerCase()}`}</dt>
        <dd>{signedPercent((row.fund - (row.index ?? 0)) * 100, 1)}</dd>
        {benchmark !== null && (
          <>
            <dt>vs. benchmark</dt>
            <dd>{signedPercent((row.fund - benchmark) * 100, 1)}</dd>
          </>
        )}
      </dl>
    </>
  )
}

/** A factor's or theme's exposures as the engine gives them, the active one its own. */
function LoadingTip({ row, index }: { row: Exposure; index: string }): ReactElement {
  const scored = row.unit === 'fraction'
  const fixed = (value: number): string => (scored ? percent(value * 100, 1) : value.toFixed(2))
  const signed = (value: number): string =>
    scored ? signedPercent(value * 100, 1) : `${value > 0 ? '+' : ''}${value.toFixed(2)}`
  return (
    <>
      <div className="header-tip-title">{row.group}</div>
      <dl className="header-tip-params">
        <dt>Fund</dt>
        <dd>{fixed(row.fund)}</dd>
        {row.index !== undefined && (
          <>
            <dt>{index}</dt>
            <dd>{fixed(row.index)}</dd>
          </>
        )}
        {row.benchmark !== null && (
          <>
            <dt>Benchmark</dt>
            <dd>{fixed(row.benchmark)}</dd>
          </>
        )}
        {row.active !== undefined && (
          <>
            <dt>Active</dt>
            <dd>{signed(row.active)}</dd>
          </>
        )}
      </dl>
    </>
  )
}

/**
 * The groups py-beacon puts after every real one: names with no value for the
 * field, then the fund's cash (py-beacon, 2026-11-20).
 */
const TRAILING = ['Unknown', 'Cash']

/** One grouping's rows, heaviest in the fund first, then Unknown and Cash. */
function exposuresOf(frame: TableFrame, grouping: Grouping, benchmarkIsIndex: boolean): Exposure[] {
  const at = (name: string): number => frame.columns.indexOf(name)
  const number = (value: unknown): number => (typeof value === 'number' ? value : 0)
  const benchmarkOf = (value: unknown): number | null =>
    benchmarkIsIndex || typeof value !== 'number' ? null : value
  return frame.data
    .filter((cells) => cells[at('grouping')] === grouping)
    .map((cells) => ({
      group: String(cells[at('group')] ?? ''),
      fund: number(cells[at('fund')]),
      index: number(cells[at('index')]),
      benchmark: benchmarkOf(cells[at('benchmark')])
    }))
    .sort(
      (one, other) =>
        TRAILING.indexOf(one.group) - TRAILING.indexOf(other.group) || other.fund - one.fund
    )
}

/**
 * Each factor's or theme's exposure at the latest rebalance, in the model's
 * order, from py-beacon's columns a book and factor (`fund/size`,
 * `active/size`). The index's and a benchmark's are drawn only where the
 * engine gives them.
 */
function loadingsOf(
  frame: TableFrame,
  { spec, summary }: Loadings,
  benchmarkIsIndex: boolean
): Exposure[] {
  const latest = frame.data.at(-1) ?? []
  const valueOf = (name: string): number | undefined => {
    const at = frame.columns.indexOf(name)
    const value = at < 0 ? undefined : latest[at]
    return typeof value === 'number' ? value : undefined
  }
  // The engine catalogues no columns for these: a factor is named by its
  // code, a theme by the label the run sends, and the unit is the statistic's.
  const labelOf = (code: string): string => {
    const sent = summary?.[`labels/${code}`]
    if (typeof sent === 'string') return sent
    return (
      spec?.columns?.find((column) => column.name === `fund/${code}`)?.label ??
      code.charAt(0).toUpperCase() + code.slice(1)
    )
  }
  return frame.columns
    .filter((name) => name.startsWith('fund/'))
    .map((name) => name.slice('fund/'.length))
    .map((factor) => ({
      group: labelOf(factor),
      unit: spec?.unit,
      fund: valueOf(`fund/${factor}`) ?? 0,
      index: valueOf(`index/${factor}`),
      benchmark: benchmarkIsIndex ? null : (valueOf(`benchmark/${factor}`) ?? null),
      active: valueOf(`active/${factor}`)
    }))
}
