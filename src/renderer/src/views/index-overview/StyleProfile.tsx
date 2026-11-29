import type { ReactElement } from 'react'
import type { StatisticSpec, TableFrame, Unit } from '../../api/analytics'
import { Table } from '../../components/Table/Table'

/*
 * How a fundamental reads by its unit (py-beacon BN-425): a market cap is
 * money in the run's currency, the P/E and P/B ratios, the yield a fraction.
 */
const BY_UNIT: Partial<Record<Unit, (value: number, currency: string) => string>> = {
  money: (value, currency) => `${currency} ${(value / 1e9).toFixed(1)}bn`,
  ratio: (value) => `${value.toFixed(1)}x`,
  fraction: (value) => `${(value * 100).toFixed(1)}%`
}

/** A box's classification table and its columns' labels. */
interface Classified {
  frame: TableFrame | undefined
  spec: StatisticSpec | undefined
}

/**
 * Beside the box (BU-294): where the fund sits, its size and style in
 * Morningstar's words and how thematic it is, "Large Value | Core",
 * whichever box is shown (Karan, 2026-11-29), then its fundamentals against
 * the index's. All the engine's; the classifications are provisional until
 * py-beacon names them.
 */
export function StyleProfile({
  style,
  theme,
  fundamentals,
  fundamentalsSpec,
  currency
}: {
  /** The style box's classification: the fund's size and style. */
  style: Classified
  /** The theme box's: how thematic the fund is. */
  theme: Classified
  fundamentals: TableFrame | undefined
  /** The characteristics' columns, with each figure's label and unit. */
  fundamentalsSpec: StatisticSpec | undefined
  /** The run's own currency, which market cap is in. */
  currency: string
}): ReactElement {
  const size = fundClass(style, 'size')
  const styled = fundClass(style, 'style')
  const themed = fundClass(theme, 'theme')
  const sized = size === undefined || styled === undefined ? undefined : `${size} ${styled}`

  return (
    <div className="style-profile">
      <div className="style-profile-name">
        {sized === undefined && themed === undefined ? (
          'Not classified'
        ) : (
          <>
            {sized !== undefined && <span>{sized}</span>}
            {sized !== undefined && themed !== undefined && (
              <span className="style-profile-rule" aria-hidden="true" />
            )}
            {themed !== undefined && <span>{themed}</span>}
          </>
        )}
      </div>
      {fundamentals !== undefined && (
        <Fundamentals frame={fundamentals} spec={fundamentalsSpec} currency={currency} />
      )}
    </div>
  )
}

/** The fund's cell on one axis, in the engine's words: "Large", "Value", "Core". */
function fundClass(table: Classified, column: string): string | undefined {
  const row = table.frame?.data.find((cells) => cells[0] === 'fund')
  const code = row?.[table.frame?.columns.indexOf(column) ?? -1]
  if (typeof code !== 'string') return undefined
  return table.spec?.columns?.find((candidate) => candidate.name === column)?.labels?.[code] ?? code
}

interface FundamentalRow {
  code: string
  label: string
  unit: Unit | null | undefined
  fund: number | null
  index: number | null
}

function Fundamentals({
  frame,
  spec,
  currency
}: {
  frame: TableFrame
  spec: StatisticSpec | undefined
  currency: string
}): ReactElement {
  const rows = fundamentalsOf(frame, spec)
  return (
    <Table
      columns={[
        {
          key: 'label',
          header: 'Fundamentals',
          width: 110,
          rowName: true,
          render: (row) => row.label
        },
        {
          key: 'fund',
          header: 'Fund',
          width: 74,
          align: 'right',
          render: (row) => fundamental(row.unit, row.fund, currency)
        },
        {
          key: 'index',
          header: 'Index',
          width: 74,
          align: 'right',
          render: (row) => fundamental(row.unit, row.index, currency)
        }
      ]}
      rows={rows}
      getRowId={(row) => row.code}
    />
  )
}

/**
 * The latest rebalance's figures, a row per characteristic. The table has a
 * row per rebalance and a column per book and figure ("fund/MARKET_CAP");
 * each figure's label is its fund column's, less the book's name.
 */
function fundamentalsOf(frame: TableFrame, spec: StatisticSpec | undefined): FundamentalRow[] {
  const latest = frame.data.at(-1) ?? []
  const value = (name: string): number | null => {
    const cell = latest[frame.columns.indexOf(name)]
    return typeof cell === 'number' ? cell : null
  }
  return frame.columns
    .filter((name) => name.startsWith('fund/'))
    .map((name) => {
      const code = name.slice('fund/'.length)
      const column = spec?.columns?.find((candidate) => candidate.name === name)
      const label = column?.label.replace(/^Fund /, '') ?? code
      return {
        code,
        label: label.charAt(0).toUpperCase() + label.slice(1),
        unit: column?.unit,
        fund: value(name),
        index: value(`index/${code}`)
      }
    })
}

/** A fundamental in its own unit, a dash where no held name has it. */
function fundamental(
  unit: Unit | null | undefined,
  value: number | null,
  currency: string
): string {
  if (value === null) return '—'
  return (unit == null ? undefined : BY_UNIT[unit]?.(value, currency)) ?? value.toFixed(2)
}
