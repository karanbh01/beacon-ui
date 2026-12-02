import { useMemo, useState, type ReactElement, type ReactNode } from 'react'
import { GroupedBarChart } from '../../charts/GroupedBarChart'
import { seriesColor } from '../../charts/theme'
import { HeaderChoice } from '../../components/HeaderChoice/HeaderChoice'
import { Section } from '../../components/Section/Section'
import { Select } from '../../components/Select/Select'
import { Table } from '../../components/Table/Table'
import { useThemeMode } from '../../state/theme'
import type { InstrumentProfile } from '../shared/beaconQueries'
import { shortMonth } from '../shared/indexMetrics'
import { ExposureRange, type Range, type Scale } from './ExposureRange'
import {
  columnOf,
  dayOf,
  missingOf,
  numberIn,
  partOf,
  type Part,
  type ProfileColumn
} from './profile'

/** A beta whose t-statistic is under this is noise more than signal, and is greyed. */
const SIGNIFICANT = 2

/** The chart's height, so the face ends within the window as the others do. */
const HEIGHT = 240

/** An exposure in its unit: a theme's score as a percent of the business, a factor's as it is. */
function exposureText(value: number, unit: ProfileColumn['unit'] | undefined): string {
  return unit === 'fraction' ? `${(value * 100).toFixed(1)}%` : value.toFixed(2)
}

/** What the range column spans: the exposures, or the returns' betas. */
type RangeOf = 'exposure' | 'beta'

const RANGES: readonly { value: RangeOf; label: string }[] = [
  { value: 'exposure', label: 'Exposure range' },
  { value: 'beta', label: 'Beta range' }
]

/**
 * The risk model's style factors, and the themes kept out of it (Karan,
 * 2026-11-28), each a pair of parts shaped alike: exposures a rebalance, and
 * betas fitted to the name's returns (BN-490).
 */
const GROUPS = [
  {
    key: 'style',
    title: 'Factors',
    row: 'Factor',
    exposures: 'factor_exposures',
    betas: 'factor_betas'
  },
  {
    key: 'theme',
    title: 'Themes',
    row: 'Theme',
    exposures: 'theme_exposures',
    betas: 'theme_betas'
  }
] as const

type GroupKey = (typeof GROUPS)[number]['key']

interface Group {
  key: GroupKey
  title: string
  row: string
  exposures: Part | undefined
  betas: Part | undefined
  factors: readonly Factor[]
  /** Why it has no rows, in the engine's words. */
  why: string
}

interface Factor {
  /** The group and the factor, so a theme and a style factor never share one. */
  id: string
  group: GroupKey
  factor: string
  label: string
  exposure: number | undefined
  /** Its exposure's: a theme's score is a fraction, a style factor's a ratio (BN-490). */
  unit: ProfileColumn['unit'] | undefined
  /** Its exposure's and its beta's lowest and highest over the run's rebalances. */
  ranges: Record<RangeOf, Range | undefined>
  beta: number | undefined
  t: number | undefined
}

/**
 * Drilldown → Exposures: what the name is exposed to, beside how its own
 * returns have behaved (BN-471), on a face of their own next to Risk (Karan,
 * 2026-11-28). The style factors at the latest rebalance and its themes
 * under them, and one of either through the run, picked above the chart or
 * from its row.
 */
export function DrilldownExposures({
  profile
}: {
  profile: InstrumentProfile | undefined
}): ReactElement {
  const groups = useMemo(
    (): Group[] =>
      GROUPS.map((group) => {
        const exposures = partOf(profile, group.exposures)
        const betas = partOf(profile, group.betas)
        return {
          ...group,
          exposures,
          betas,
          factors: factorsOf(group.key, exposures, betas),
          why: missingOf(profile, group.exposures)
        }
      }),
    [profile]
  )
  const all = groups.flatMap((group) => group.factors)
  const [picked, setPicked] = useState<string | undefined>(undefined)
  const shown = all.find((each) => each.id === picked) ?? all[0]

  if (shown === undefined) {
    return (
      <div className="drilldown-face">
        <p className="drilldown-none type-11">{missingOf(profile, 'factor_exposures')}</p>
      </div>
    )
  }
  const charted = groups.find((group) => group.key === shown.group)
  // The one note goes under the last table with rows, the themes' when there are any.
  const noted = [...groups].reverse().find((group) => group.factors.length > 0)
  return (
    <div className="drilldown-face">
      <div className="drilldown-pair drilldown-exposures">
        <div className="drilldown-exposure-tables">
          {groups.map((group) => (
            <GroupTable
              key={group.key}
              group={group}
              picked={shown.id}
              onPick={setPicked}
              footer={group === noted ? <FitNote groups={groups} /> : undefined}
            />
          ))}
        </div>
        <div className="drilldown-exposure-chart">
          <FactorChart
            factor={shown}
            exposures={charted?.exposures}
            betas={charted?.betas}
            picker={
              <Select
                groups={groups
                  .filter((group) => group.factors.length > 0)
                  .map((group) => ({
                    label: group.title,
                    options: group.factors.map((each) => ({ value: each.id, label: each.label }))
                  }))}
                value={shown.id}
                onChange={setPicked}
                label="Factor"
              />
            }
          />
        </div>
      </div>
    </div>
  )
}

/**
 * A row a factor, the exposure beside the returns' beta and its
 * t-statistic, at the latest rebalance each has. The factors are read from
 * the columns, since they differ from model to model and theme list to theme
 * list.
 */
function factorsOf(
  group: GroupKey,
  exposures: Part | undefined,
  betas: Part | undefined
): Factor[] {
  const exposed = exposures?.rows.at(-1)
  const measured = betas?.rows.at(-1)
  const names = [
    ...new Set(
      [...(exposures?.columns ?? []), ...(betas?.columns ?? [])]
        .map((column) => column.name)
        .filter((name) => name.startsWith('exposure/') || name.startsWith('beta/'))
        .map((name) => name.slice(name.indexOf('/') + 1))
        // The themes' betas are fitted with the market beside them; its beta
        // is the fit's, not a theme's, and the factors already show one.
        .filter((name) => group !== 'theme' || name !== 'market')
    )
  ]
  return names.map((factor) => ({
    id: `${group}/${factor}`,
    group,
    factor,
    ranges: {
      exposure: rangeOf(exposures, `exposure/${factor}`),
      beta: rangeOf(betas, `beta/${factor}`)
    },
    label:
      columnOf(exposures, `exposure/${factor}`)?.label ??
      factor.charAt(0).toUpperCase() + factor.slice(1),
    exposure: numberIn(exposed, `exposure/${factor}`),
    unit: columnOf(exposures, `exposure/${factor}`)?.unit,
    beta: numberIn(measured, `beta/${factor}`),
    t: numberIn(measured, `t_stat/${factor}`)
  }))
}

function rangeOf(part: Part | undefined, name: string): Range | undefined {
  const values = (part?.rows ?? []).flatMap((row) => numberIn(row, name) ?? [])
  if (values.length === 0) return undefined
  return {
    low: Math.min(...values),
    high: Math.max(...values),
    latest: numberIn(part?.rows.at(-1), name)
  }
}

/** One scale for all the rows, so a length means the same on each; zero always on it. */
function scaleOf(ranges: readonly (Range | undefined)[]): Scale {
  const shown = ranges.filter((range) => range !== undefined)
  return {
    floor: Math.min(0, ...shown.map((range) => range.low)),
    top: Math.max(0, ...shown.map((range) => range.high))
  }
}

function GroupTable({
  group,
  picked,
  onPick,
  footer
}: {
  group: Group
  picked: string
  onPick: (id: string) => void
  footer: ReactNode
}): ReactElement {
  const fixed = (value: number | undefined): string =>
    value === undefined ? '—' : value.toFixed(2)
  const exposureOf = (row: Factor): string =>
    row.exposure === undefined ? '—' : exposureText(row.exposure, row.unit)
  const faint = (row: Factor): string | undefined =>
    row.t !== undefined && Math.abs(row.t) < SIGNIFICANT ? 'drilldown-faint' : undefined
  const latest = group.exposures?.rows.at(-1)?.date ?? group.betas?.rows.at(-1)?.date
  const [of, setOf] = useState<RangeOf>('exposure')
  const scale = scaleOf(group.factors.map((row) => row.ranges[of]))

  return (
    <Section title={latest === undefined ? group.title : `${group.title} at ${dayOf(latest)}`}>
      {group.factors.length === 0 ? (
        <p className="drilldown-none type-11">{group.why}</p>
      ) : (
        <>
          <Table
            columns={[
              {
                key: 'label',
                header: group.row,
                width: 110,
                rowName: true,
                render: (row) => row.label
              },
              {
                key: 'exposure',
                header: 'Exposure',
                width: 80,
                align: 'right',
                render: (row) => exposureOf(row)
              },
              {
                key: 'beta',
                header: 'Beta',
                width: 70,
                align: 'right',
                render: (row) => <span className={faint(row)}>{fixed(row.beta)}</span>
              },
              {
                key: 't',
                header: 't-statistic',
                width: 80,
                align: 'right',
                render: (row) => <span className={faint(row)}>{fixed(row.t)}</span>
              },
              {
                key: 'range',
                header: (
                  <HeaderChoice choices={RANGES} value={of} onChange={setOf} label="Range of" />
                ),
                width: 200,
                align: 'right',
                render: (row) => (
                  <ExposureRange
                    label={`${row.label} ${of}`}
                    range={row.ranges[of]}
                    scale={scale}
                    format={
                      of === 'exposure' ? (value) => exposureText(value, row.unit) : undefined
                    }
                  />
                )
              }
            ]}
            rows={group.factors}
            getRowId={(row) => row.id}
            selectedId={picked}
            onSelectRow={(row) => {
              onPick(row.id)
            }}
          />
          {footer}
        </>
      )}
    </Section>
  )
}

/**
 * Where both tables' figures come from, and how well each's betas fit, once
 * under them both so the tables sit together (Karan, 2026-11-28).
 */
function FitNote({ groups }: { groups: readonly Group[] }): ReactElement {
  const fitted = groups.flatMap((group) => {
    const squared = numberIn(group.betas?.rows.at(-1), 'r_squared')
    return squared === undefined
      ? []
      : [`${(squared * 100).toFixed(0)}% for the ${group.title.toLowerCase()}`]
  })
  const observations = groups
    .map((group) => numberIn(group.betas?.rows.at(-1), 'observations'))
    .find((count) => count !== undefined)
  const themed = groups.some((group) => group.key === 'theme' && group.factors.length > 0)
  return (
    <p className="drilldown-note type-11">
      {themed
        ? "Factor exposures are the risk model's, theme exposures are theme scores. "
        : "Exposures are the risk model's. "}
      Betas are fitted to the name&apos;s own returns
      {observations === undefined ? '' : ` over ${String(observations)} days`}
      {themed ? ", the themes' after the market and the factors" : ''}
      {fitted.length === 0 ? '' : ` (R² ${fitted.join(', ')})`}. A beta with a t-statistic under 2
      is greyed.
      {groups.some((group) => group.betas === undefined) && ' Betas need the data store loaded.'}
    </p>
  )
}

/** One factor at each rebalance: its exposure and the returns' beta, side by side. */
function FactorChart({
  factor,
  exposures,
  betas,
  picker
}: {
  factor: Factor
  exposures: Part | undefined
  betas: Part | undefined
  /** The factor it charts, picked at the start of its legend's row. */
  picker: ReactNode
}): ReactElement {
  const mode = useThemeMode()
  const dates = useMemo(
    () =>
      [
        ...new Set([...(exposures?.rows ?? []), ...(betas?.rows ?? [])].map((row) => row.date))
      ].sort(),
    [exposures, betas]
  )
  const rows = useMemo(
    () => ({
      exposure: new Map((exposures?.rows ?? []).map((row) => [row.date, row])),
      beta: new Map((betas?.rows ?? []).map((row) => [row.date, row]))
    }),
    [exposures, betas]
  )
  return (
    <>
      <GroupedBarChart
        categories={dates}
        series={[
          { key: 'exposure', label: `${factor.label} exposure`, colour: seriesColor(mode, 0) },
          { key: 'beta', label: `${factor.label} beta`, colour: seriesColor(mode, 1) }
        ]}
        value={(date, key) =>
          key === 'exposure'
            ? numberIn(rows.exposure.get(date), `exposure/${factor.factor}`)
            : numberIn(rows.beta.get(date), `beta/${factor.factor}`)
        }
        mode={mode}
        height={HEIGHT}
        tickFormat={(value) => value.toFixed(1)}
        format={(value, key) =>
          key === 'exposure' ? exposureText(value, factor.unit) : value.toFixed(2)
        }
        tickLabel={shortMonth}
        label={`${factor.label} exposure and beta at each rebalance`}
        legendStart={picker}
      />
      <p className="drilldown-note type-11">
        At each rebalance: the exposure that day, the beta from the returns before it.
      </p>
    </>
  )
}
