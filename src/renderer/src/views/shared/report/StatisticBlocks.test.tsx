import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { Analytics } from '../../../api/analytics'
import { StatisticTable } from './StatisticBlocks'
import type { LaidOutStatistic } from './reportLayout'

const THEME_BETAS: LaidOutStatistic = {
  spec: {
    id: 'theme_betas',
    label: 'Theme betas',
    category: 'Factors',
    kind: 'table',
    unit: 'ratio',
    part: 'risk',
    decimals: 2,
    description: 'Returns-based betas of the fund to the market and the themes together.',
    rolling: { cost: 'moderate', step: 'day' }
  },
  entry: { id: 'theme_betas', state: 'included', view: 'both' }
}

function analyticsWith(index: (string | number)[]): Analytics {
  return {
    request: {},
    active_against: 'index',
    reports: {},
    statistics: {
      theme_betas: {
        kind: 'table',
        point: {
          index,
          columns: ['coefficient', 'std_error', 't_stat'],
          data: index.map(() => [0.9, 0.1, 9])
        },
        summary: { r_squared: 0.9, observations: 250, 'labels/ai': 'AI' }
      }
    },
    unavailable: {},
    tables: {},
    timings: {}
  }
}

describe('StatisticTable', () => {
  it("names a regression's rows from its index, a theme by its label", () => {
    render(
      <StatisticTable item={THEME_BETAS} analytics={analyticsWith(['alpha', 'market', 'ai'])} />
    )
    expect(screen.getByText('Alpha')).toBeInTheDocument()
    expect(screen.getByText('Market')).toBeInTheDocument()
    expect(screen.getByText('AI')).toBeInTheDocument()
    expect(screen.getByText('Standard error')).toBeInTheDocument()
    expect(screen.getByText('t-statistic')).toBeInTheDocument()
  })

  it('adds no row names when the index only counts rows', () => {
    render(<StatisticTable item={THEME_BETAS} analytics={analyticsWith([0, 1])} />)
    expect(screen.queryByText('Alpha')).not.toBeInTheDocument()
    expect(screen.getAllByRole('columnheader')).toHaveLength(3)
  })
})
