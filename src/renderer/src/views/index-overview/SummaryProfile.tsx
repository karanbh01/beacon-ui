import { useState, type ReactElement } from 'react'
import type { StatisticSpec } from '../../api/analytics'
import { Section } from '../../components/Section/Section'
import { useAnalysisOptions, useAnalytics } from '../shared/analyticsQueries'
import { frameOf, summaryOf } from './analyticsFrames'
import type { Comparators } from './comparators'
import { Exposures } from './Exposures'
import { HoldingsBar } from './HoldingsBar'
import { RiskBox } from './RiskBox'
import { BoxKindChoice, StyleBox, type BoxKind } from './StyleBox'
import { StyleProfile } from './StyleProfile'
import './SummaryProfile.css'

export interface SummaryProfileProps {
  strategyId: string
  /** The backtest's name as the run recorded it. */
  name: string
  indexId: string | undefined
  /** The run's own currency. */
  currency: string
  comparators: Comparators
}

/**
 * Summary's left column (BU-294): what the backtest is and what it holds,
 * beside the figures and the chart that show how it did. The holdings range and the
 * style box are provisional tables until py-beacon names its own, and the
 * theme and style by theme boxes that can stand in its place (Karan,
 * 2026-11-28 and 29) until it settles the themes.
 */
export function SummaryProfile({
  strategyId,
  name,
  indexId,
  currency,
  comparators
}: SummaryProfileProps): ReactElement {
  const options = useAnalysisOptions()
  const analytics = useAnalytics(strategyId)
  const answer = analytics.data?.status === 'computed' ? analytics.data.analytics : undefined
  const specOf = (id: string): StatisticSpec | undefined =>
    options.data?.statistics.find((statistic) => statistic.id === id)
  const [kind, setKind] = useState<BoxKind>('style')

  return (
    <div className="summary-profile">
      {/* The names, and beside them how risky the strategy is (Karan, 2026-11-20). */}
      <div className="summary-head">
        <div className="summary-titles">
          <Title label="Backtest" value={name} />
          <Title label="Index" value={indexId ?? '—'} />
          <Title label="Benchmark" value={comparators.benchmark?.id ?? 'None'} />
        </div>
        <RiskBox
          rating={frameOf(answer, 'risk_rating')}
          distribution={frameOf(answer, 'risk_distribution')}
          spec={specOf('risk_rating')}
        />
      </div>

      <HoldingsBar
        range={frameOf(answer, 'holdings_range')}
        days={frameOf(answer, 'holdings_distribution')}
      />

      <div className="summary-profile-pair">
        <Section title={<BoxKindChoice value={kind} onChange={setKind} />}>
          <StyleBox
            kind={kind}
            frame={frameOf(answer, `${kind}_box`)}
            positions={frameOf(answer, `${kind}_positions`)}
            classification={frameOf(answer, `${kind}_classification`)}
            spec={specOf(`${kind}_box`)}
            benchmarkIsIndex={comparators.benchmarkIsIndex}
          />
        </Section>
        <StyleProfile
          style={{
            frame: frameOf(answer, 'style_classification'),
            spec: specOf('style_classification')
          }}
          theme={{
            frame: frameOf(answer, 'theme_classification'),
            spec: specOf('theme_classification')
          }}
          fundamentals={frameOf(answer, 'characteristics')}
          fundamentalsSpec={specOf('characteristics')}
          currency={currency}
        />
      </div>

      <Exposures
        frame={frameOf(answer, 'group_exposures')}
        factors={{ frame: frameOf(answer, 'factor_exposures'), spec: specOf('factor_exposures') }}
        themes={{
          frame: frameOf(answer, 'theme_exposures'),
          spec: specOf('theme_exposures'),
          summary: summaryOf(answer, 'theme_exposures')
        }}
        benchmarkIsIndex={comparators.benchmarkIsIndex}
      />
    </div>
  )
}

/** A heading over its value: what the run is and what it is measured against. */
function Title({ label, value }: { label: string; value: string }): ReactElement {
  return (
    <div className="summary-title">
      <span className="summary-title-label">{label}</span>
      <span className="summary-title-value">{value}</span>
    </div>
  )
}
