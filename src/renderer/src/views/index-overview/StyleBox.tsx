import { useMemo, type ReactElement } from 'react'
import type { StatisticSpec, TableFrame } from '../../api/analytics'
import { HeaderChoice } from '../../components/HeaderChoice/HeaderChoice'
import { percent } from '../shared/indexMetrics'
import { AXES, BOXES, type BoxKind } from './boxKinds'
import { HoverTip } from './HoverTip'
import { trailOutline } from './styleTrail'

export type { BoxKind } from './boxKinds'

const KINDS = (Object.keys(BOXES) as BoxKind[]).map((kind) => ({
  value: kind,
  label: BOXES[kind].name
}))

/** Which box is shown, picked from its section's name, in Summary and in Drilldown alike. */
export function BoxKindChoice({
  value,
  onChange
}: {
  value: BoxKind
  onChange: (kind: BoxKind) => void
}): ReactElement {
  return <HeaderChoice choices={KINDS} value={value} onChange={onChange} label="Box" />
}
const CELL = 48
/** How far each name's weight spreads around its place, in px. */
const SPREAD = CELL * 0.6
const SIDE = CELL * 3
/** How far round each of a name's past places its outline runs, in px. */
const REACH = CELL * 0.22

/*
 * Where a position is drawn. py-beacon does not clip positions (Karan,
 * BN-427): a name over $1tn sits above 0 and one under $100m below 3, so
 * the drawing pins them to the box's edge while every figure keeps the true
 * value.
 */
const pinned = (position: number): number => Math.min(3, Math.max(0, position))

type Weights = number[][]

/**
 * Morningstar's style box (BU-294), or the theme box or style by theme box in
 * its place (Karan, 2026-11-28 and 29): size down, style across, shaded from
 * the pane's grey to the accent by where the fund's weight sits, name by
 * name, so it reads as where the money is rather than as nine numbers. A circle
 * marks the fund's centre and a diamond the index's; the weights are in the
 * hover popup (Karan, 2026-11-19). A benchmark other than the index is an X;
 * one that is the index shares its diamond (Karan, 2026-11-20). Drilldown
 * adds the name it is about, in the accent so it stands apart from the
 * books, and an outline in the same accent round everywhere it sat over
 * the run (Karan, 2026-11-26).
 */
export function StyleBox({
  kind = 'style',
  frame,
  positions,
  classification,
  spec,
  benchmarkIsIndex,
  name,
  trail
}: {
  kind?: BoxKind
  frame: TableFrame | undefined
  /** Each held name's place and weight; the shading follows these when there are any. */
  positions: TableFrame | undefined
  /** Each book's cell and weighted centre, where its marker sits. */
  classification: TableFrame | undefined
  spec: StatisticSpec | undefined
  benchmarkIsIndex: boolean
  /** One name's place, on the same 0 to 3 scale as the books' centres. */
  name?: { label: string; down: number; across: number } | undefined
  /** The name's place at each rebalance, outlined together as where it has sat. */
  trail?: readonly { down: number; across: number }[] | undefined
}): ReactElement {
  const outline = useMemo(
    () =>
      trailOutline(
        (trail ?? []).map((place) => ({
          x: pinned(place.across) * CELL,
          y: pinned(place.down) * CELL
        })),
        REACH,
        SIDE
      ),
    [trail]
  )
  if (frame === undefined) return <p className="summary-profile-none type-11">Not worked out</p>
  const labelOf = (column: string, code: string): string =>
    spec?.columns?.find((candidate) => candidate.name === column)?.labels?.[code] ?? code
  const box = BOXES[kind]
  const fund = weightsOf(frame, kind, 'fund')
  const index = weightsOf(frame, kind, 'index')
  const names = positions === undefined ? [] : placedOf(positions, kind)
  const heaviest = Math.max(...names.map((entry) => entry.fund), 0.0001)
  const mine = centreOf(classification, kind, 'fund')
  const theirs = centreOf(classification, kind, 'index')
  const benchmark = benchmarkIsIndex ? undefined : centreOf(classification, kind, 'benchmark')

  return (
    <div className="style-box">
      <span />
      <div className="style-box-heads">
        {AXES[box.across].map((code) => (
          <span key={code}>{labelOf(box.across, code)}</span>
        ))}
      </div>
      <div className="style-box-sides">
        {AXES[box.down].map((code) => (
          <span key={code}>{labelOf(box.down, code)}</span>
        ))}
      </div>
      <HoverTip
        className="style-box-plot"
        tip={
          <StyleTip
            kind={kind}
            fund={fund}
            index={index}
            benchmark={benchmark === undefined ? undefined : weightsOf(frame, kind, 'benchmark')}
            labelOf={labelOf}
          />
        }
      >
        <svg width={SIDE} height={SIDE} role="img" aria-label={box.title}>
          <defs>
            <clipPath id="style-box-clip">
              <rect width={SIDE} height={SIDE} />
            </clipPath>
            <radialGradient id="style-box-glow">
              <stop offset="0" className="style-box-glow-core" />
              <stop offset="1" className="style-box-glow-edge" />
            </radialGradient>
          </defs>
          <rect className="style-box-ground" width={SIDE} height={SIDE} />
          {/*
            Each held name as a soft spot where it sits, as deep as its
            weight against the heaviest name's, so the colour gathers where
            the fund's money is (Morningstar's ownership zone).
          */}
          <g clipPath="url(#style-box-clip)">
            {names
              .filter((entry) => entry.fund > 0)
              .map((entry) => (
                <circle
                  key={entry.name}
                  cx={pinned(entry.across) * CELL}
                  cy={pinned(entry.down) * CELL}
                  r={SPREAD}
                  fill="url(#style-box-glow)"
                  opacity={Math.min(1, (entry.fund / heaviest) * 0.9)}
                />
              ))}
          </g>
          <line className="style-box-guide" x1={CELL} x2={CELL} y1={0} y2={SIDE} />
          <line className="style-box-guide" x1={CELL * 2} x2={CELL * 2} y1={0} y2={SIDE} />
          <line className="style-box-guide" x1={0} x2={SIDE} y1={CELL} y2={CELL} />
          <line className="style-box-guide" x1={0} x2={SIDE} y1={CELL * 2} y2={CELL * 2} />
          <rect className="style-box-outline" width={SIDE} height={SIDE} />
          {outline !== '' && (
            <path className="style-box-trail" d={outline} clipPath="url(#style-box-clip)" />
          )}
          {theirs !== undefined && (
            <rect
              className="style-box-index"
              x={theirs.x - 5}
              y={theirs.y - 5}
              width={10}
              height={10}
              transform={`rotate(45 ${String(theirs.x)} ${String(theirs.y)})`}
            />
          )}
          {benchmark !== undefined && <BenchmarkMark x={benchmark.x} y={benchmark.y} half={4.5} />}
          {mine !== undefined && (
            <circle className="style-box-fund" cx={mine.x} cy={mine.y} r={5.5} />
          )}
          {name !== undefined && (
            <circle
              className="style-box-name"
              cx={pinned(name.across) * CELL}
              cy={pinned(name.down) * CELL}
              r={5.5}
            />
          )}
        </svg>
      </HoverTip>
      <span />
      <div className="style-box-legend type-11">
        {name !== undefined && (
          <span>
            <svg width={10} height={10} aria-hidden="true">
              <circle className="style-box-name" cx={5} cy={5} r={4} />
            </svg>
            {name.label}
          </span>
        )}
        {trail !== undefined && trail.length > 0 && (
          <span>
            <svg width={12} height={10} aria-hidden="true">
              <rect
                className="style-box-trail-key"
                x={0.5}
                y={0.5}
                width={11}
                height={9}
                rx={4.5}
              />
            </svg>
            Over the run
          </span>
        )}
        <span>
          <svg width={10} height={10} aria-hidden="true">
            <circle className="style-box-fund" cx={5} cy={5} r={4} />
          </svg>
          Fund
        </span>
        <span>
          <svg width={10} height={10} aria-hidden="true">
            <rect
              className="style-box-index"
              x={2}
              y={2}
              width={6}
              height={6}
              transform="rotate(45 5 5)"
            />
          </svg>
          {benchmarkIsIndex ? 'Index/benchmark' : 'Index'}
        </span>
        {benchmark !== undefined && (
          <span>
            <svg width={10} height={10} aria-hidden="true">
              <BenchmarkMark x={5} y={5} half={3.5} />
            </svg>
            Benchmark
          </span>
        )}
      </div>
    </div>
  )
}

/** A benchmark other than the index: an X, drawn about its centre. */
export function BenchmarkMark({
  x,
  y,
  half
}: {
  x: number
  y: number
  half: number
}): ReactElement {
  return (
    <path
      className="style-box-benchmark"
      d={`M${String(x - half)} ${String(y - half)}L${String(x + half)} ${String(y + half)}M${String(x + half)} ${String(y - half)}L${String(x - half)} ${String(y + half)}`}
    />
  )
}

function weightsOf(frame: TableFrame, kind: BoxKind, book: string): Weights {
  const { down, across } = BOXES[kind]
  const at = frame.columns.indexOf(book)
  const downAt = frame.columns.indexOf(down)
  const acrossAt = frame.columns.indexOf(across)
  return AXES[down].map((row) =>
    AXES[across].map((column) => {
      const cells = frame.data.find((each) => each[downAt] === row && each[acrossAt] === column)
      const value = cells?.[at]
      return typeof value === 'number' ? value : 0
    })
  )
}

interface Placed {
  name: string
  down: number
  across: number
  fund: number
  index: number
}

function placedOf(frame: TableFrame, kind: BoxKind): Placed[] {
  const at = (name: string): number => frame.columns.indexOf(name)
  const number = (value: unknown): number => (typeof value === 'number' ? value : 0)
  const { down, across } = BOXES[kind]
  return frame.data.map((cells) => ({
    name: String(cells[at('name')] ?? ''),
    down: number(cells[at(down)]),
    across: number(cells[at(across)]),
    fund: number(cells[at('fund')]),
    index: number(cells[at('index')])
  }))
}

/** The engine's centre for a book, in the plot's pixels; the middle when it gives none. */
function centreOf(
  frame: TableFrame | undefined,
  kind: BoxKind,
  book: string
): { x: number; y: number } | undefined {
  if (frame === undefined) return undefined
  const row = frame.data.find((cells) => cells[0] === book)
  const down = row?.[frame.columns.indexOf(`${BOXES[kind].down}_centre`)]
  const across = row?.[frame.columns.indexOf(`${BOXES[kind].across}_centre`)]
  if (typeof down !== 'number' || typeof across !== 'number') return undefined
  return { x: pinned(across) * CELL, y: pinned(down) * CELL }
}

function StyleTip({
  kind,
  fund,
  index,
  benchmark,
  labelOf
}: {
  kind: BoxKind
  fund: Weights
  index: Weights
  /** Only for a benchmark other than the index. */
  benchmark: Weights | undefined
  labelOf: (column: string, code: string) => string
}): ReactElement {
  const { down, across } = BOXES[kind]
  const share = (weights: Weights, r: number, c: number): string =>
    percent((weights[r]?.[c] ?? 0) * 100, 1)
  return (
    <>
      <div className="header-tip-title">{`Weight by ${down} and ${across}`}</div>
      <dl className="header-tip-params">
        {AXES[down].flatMap((row, r) =>
          AXES[across].map((code, c) => [
            <dt key={`${row}-${code}-name`}>
              {`${labelOf(down, row)} ${labelOf(across, code).toLowerCase()}`}
            </dt>,
            <dd key={`${row}-${code}-value`}>
              {`${share(fund, r, c)} fund · ${share(index, r, c)} index`}
              {benchmark !== undefined && ` · ${share(benchmark, r, c)} benchmark`}
            </dd>
          ])
        )}
      </dl>
    </>
  )
}
