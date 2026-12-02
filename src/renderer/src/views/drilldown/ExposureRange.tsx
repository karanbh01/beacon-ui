import type { ReactElement } from 'react'
import { HoverTip } from '../index-overview/HoverTip'

export interface Range {
  low: number
  high: number
  latest: number | undefined
}

/** The scale every row's range is drawn on: the lowest low to the highest high, and zero. */
export interface Scale {
  floor: number
  top: number
}

const fixed = (value: number): string => value.toFixed(2)

/**
 * A factor's exposure, or its beta, over the run, in its row of the
 * factors' table: the lowest to the highest as a line, its two ends written
 * beside it, and the latest as a circle, as the Overview's volatility ranges
 * are drawn (Karan, 2026-11-28). The line is its stretch of one gradient
 * across the whole scale, so a colour means the same value on every row; a
 * dashed line where the value is zero.
 */
export function ExposureRange({
  label,
  range,
  scale,
  format = fixed
}: {
  label: string
  range: Range | undefined
  scale: Scale
  /** How a value reads: a theme's score as a percent (BN-490). */
  format?: ((value: number) => string) | undefined
}): ReactElement | null {
  if (range === undefined) return null
  const span = scale.top - scale.floor || 0.01
  const along = (value: number): number => ((value - scale.floor) / span) * 100
  return (
    <HoverTip
      className="volatility-range exposure-range"
      tip={<RangeTip label={label} range={range} format={format} />}
    >
      <span className="volatility-range-row">
        <span className="volatility-ranges-divider" style={{ left: `${String(along(0))}%` }} />
        <span
          className="volatility-range-bar"
          style={{
            clipPath: `inset(0 ${String(100 - along(range.high))}% 0 ${String(along(range.low))}%)`
          }}
        />
        {range.latest !== undefined && (
          <span
            className="volatility-range-now"
            style={{ left: `${String(along(range.latest))}%` }}
          />
        )}
        <span
          className="volatility-range-end volatility-range-low"
          style={{ right: `${String(100 - along(range.low))}%` }}
        >
          {format(range.low)}
        </span>
        <span
          className="volatility-range-end volatility-range-high"
          style={{ left: `${String(along(range.high))}%` }}
        >
          {format(range.high)}
        </span>
      </span>
    </HoverTip>
  )
}

function RangeTip({
  label,
  range,
  format
}: {
  label: string
  range: Range
  format: (value: number) => string
}): ReactElement {
  return (
    <>
      <div className="header-tip-title">{label}</div>
      <dl className="header-tip-params">
        <dt>Latest</dt>
        <dd>{range.latest === undefined ? '—' : format(range.latest)}</dd>
        <dt>Lowest</dt>
        <dd>{format(range.low)}</dd>
        <dt>Highest</dt>
        <dd>{format(range.high)}</dd>
      </dl>
    </>
  )
}
