import { useMemo, type ReactElement } from 'react'
import { LevelChart, type Series } from '../../charts/LevelChart'
import { Section } from '../../components/Section/Section'
import { useThemeMode } from '../../state/theme'
import type { InstrumentProfile } from '../shared/beaconQueries'
import { ProfileTable } from './ProfileTable'
import { missingOf, numberIn, partOf } from './profile'

/** The chart's height; the table beside it ends with it, both within the window. */
const HEIGHT = 225

/**
 * Drilldown → Risk: what the name adds to the fund's risk. Its share of
 * the fund's volatility and tracking error at each rebalance, charted beside
 * the table of them; the factors and the style box were taken off (Karan,
 * 2026-11-28).
 */
export function DrilldownRisk({
  profile,
  comparator
}: {
  profile: InstrumentProfile | undefined
  comparator: string
}): ReactElement {
  const mode = useThemeMode()
  const risk = partOf(profile, 'risk')
  const series = useMemo((): Series[] => {
    const line = (name: string): { date: string; value: number }[] =>
      (risk?.rows ?? []).flatMap((row) => {
        const value = numberIn(row, name)
        return value === undefined ? [] : [{ date: row.date, value: value * 100 }]
      })
    const tracking = line('tracking_error_share')
    return [
      { label: 'Share of volatility', points: line('volatility_share') },
      ...(tracking.length === 0
        ? []
        : [
            {
              label: `Share of tracking error against the ${comparator}`,
              points: tracking,
              tone: 'second' as const
            }
          ])
    ]
  }, [risk, comparator])

  return (
    <div className="drilldown-face">
      <div className="drilldown-pair drilldown-risk">
        <Section title="Fund risk attribution">
          {risk === undefined ? (
            <p className="drilldown-none type-11">{missingOf(profile, 'risk')}</p>
          ) : (
            <LevelChart
              mode={mode}
              legend="above"
              series={series}
              height={HEIGHT}
              note="at each rebalance, from the run's risk model"
            />
          )}
        </Section>
        <Section title="Risk at each rebalance" className="drilldown-fitted">
          <ProfileTable
            profile={profile}
            part="risk"
            dateHeader="Rebalance"
            maxBodyHeight={HEIGHT - 20}
            shown={[
              { name: 'volatility_contribution', width: 96 },
              { name: 'volatility_share', width: 86 },
              { name: 'tracking_error_contribution', width: 106 },
              { name: 'tracking_error_share', width: 96 }
            ]}
          />
        </Section>
      </div>
    </div>
  )
}
