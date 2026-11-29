import type { ReactElement } from 'react'
import { Section } from '../../components/Section/Section'
import type { InstrumentProfile } from '../shared/beaconQueries'
import { missingOf, partOf, type Cell, type Part } from './profile'
import { PartTable } from './ProfileTable'

/**
 * Drilldown → Trading: what it cost to hold and trade the name. Every trade
 * with why it was made and what it cost, and beside it how big the holding
 * was against what the market trades of it (Karan, 2026-11-29: one table,
 * not two). Its dividends and splits have a face of their own (Karan,
 * 2026-11-27).
 */
export function DrilldownTrading({
  profile
}: {
  profile: InstrumentProfile | undefined
}): ReactElement {
  const trades = partOf(profile, 'trades')
  return (
    <div className="drilldown-face">
      <Section title="Trades">
        {trades === undefined ? (
          <p className="drilldown-none type-11">{missingOf(profile, 'trades')}</p>
        ) : (
          <PartTable
            part={withLiquidity(trades, partOf(profile, 'liquidity'))}
            currency={profile?.currency ?? ''}
            shown={[
              { name: 'side', width: 54, tone: sideTone },
              { name: 'quantity', width: 84 },
              { name: 'price', width: 84 },
              { name: 'notional', width: 96 },
              { name: 'cost', width: 84 },
              { name: 'impact', width: 84 },
              { name: 'value', width: 96 },
              { name: 'traded_value', width: 110 },
              { name: 'days_to_sell', width: 86 },
              { name: 'reason', width: 110 },
              { name: 'tags', width: 140 }
            ]}
          />
        )}
      </Section>
    </div>
  )
}

/** A buy in green, a sell in red. */
function sideTone(value: Cell): string | undefined {
  const side = typeof value === 'string' ? value.toUpperCase() : ''
  if (side === 'BUY') return 'drilldown-up'
  if (side === 'SELL') return 'drilldown-down'
  return undefined
}

/**
 * Each trade with the engine's liquidity at the rebalance it was made for:
 * the latest one on or before its date. The figures are the engine's, put
 * side by side; a run without liquidity leaves its columns out.
 */
function withLiquidity(trades: Part, liquidity: Part | undefined): Part {
  if (liquidity === undefined) return trades
  const ordered = [...liquidity.rows].sort((one, other) => one.date.localeCompare(other.date))
  return {
    columns: [...trades.columns, ...liquidity.columns],
    rows: trades.rows.map((trade) => {
      const at = ordered.filter((row) => row.date <= trade.date).at(-1)
      return { date: trade.date, values: { ...at?.values, ...trade.values } }
    })
  }
}
