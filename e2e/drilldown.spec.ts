import type { Page } from '@playwright/test'
import { expect, openPage, openView, test } from './fixtures'

/**
 * Drilldown on a name's profile (py-beacon 0.11.0): the top every face
 * shares, and Summary's return and risk by period (Karan, 2026-11-27). The
 * stub's profile is in stubProfile.ts.
 */

async function drill(window: Page, strategyId: string, identifier: string): Promise<Page> {
  await openPage(window, 'Beacon View')
  await openView(window, 'Overview')
  await window
    .locator('.index-overview-view')
    .getByRole('combobox', { name: 'Subject' })
    .fill(strategyId)
  await window.keyboard.press('Enter')
  await openView(window, 'Drilldown')
  await window
    .locator('.drilldown-view')
    .getByRole('combobox', { name: 'Subject' })
    .fill(identifier)
  await window.keyboard.press('Enter')
  await expect(window.locator('.drilldown-head')).toBeVisible()
  return window
}

test('the top says what the name is and how the fund holds it', async ({ window }) => {
  await drill(window, 'TECH10', 'AAPL')
  const head = window.locator('.drilldown-head')

  await expect(head.locator('.drilldown-name-value')).toHaveText('AAPL Inc.')
  // Dates as Karan reads them: 25 Nov 2025, not 2025-11-25.
  await expect(head.locator('.drilldown-name-meta')).toHaveText(
    /key data at \d{1,2} [A-Z][a-z]{2} \d{4}$/
  )
  await expect(head.getByText('Held since')).toBeVisible()
  await expect(head.getByText('Rebalances held')).toBeVisible()
  await expect(head.locator('.drilldown-name-style .active-token')).toHaveText(/^(OW|UW)$/)
  // Both words of its box capitalised, "Large Value" (Karan, 2026-11-29).
  await expect(head.locator('.drilldown-name-style')).toHaveText(
    /^(Large|Mid|Small) (Value|Blend|Growth)(OW|UW)$/
  )
  await expect(head.locator('.level-chart-legend')).toContainText('Fund weight')

  for (const title of ['Weight', 'Active weight', 'Style']) {
    await expect(head.getByRole('heading', { name: title, exact: true })).toBeVisible()
  }
  // The index and a benchmark other than it are lines over the fund's curve.
  await expect(head.locator('.weight-histogram-legend')).toHaveText(/Fund.*Index.*Benchmark/)
  await expect(head.locator('.active-weights-strip svg')).toBeVisible()

  // The weights at the five latest rebalances, then OW or UW under each.
  const weights = head.locator('.drilldown-rebalances')
  await expect(weights.locator('[role="row"]').filter({ hasText: 'Fund weight' })).toBeVisible()
  await expect(weights.locator('[role="row"]').filter({ hasText: 'Active weight' })).toBeVisible()
  await expect(weights.locator('.active-token')).toHaveCount(5)
})

test('the name has a place in the theme box as in the style box', async ({ window }) => {
  await drill(window, 'TECH10', 'AAPL')
  const placing = window.locator('.drilldown-placing')

  await expect(placing.getByRole('img', { name: 'Style box' })).toBeVisible()
  await placing.getByRole('button', { name: 'Style' }).click()
  await window.getByRole('menuitem', { name: 'Theme', exact: true }).click()
  await expect(placing.getByRole('heading', { name: 'Theme', exact: true })).toBeVisible()
  const box = placing.getByRole('img', { name: 'Theme box' })
  await expect(box).toBeVisible()
  await expect(box.locator('.style-box-name')).toHaveCount(1)
  await expect(box.locator('.style-box-trail')).toHaveCount(1)
  await expect(placing.locator('.style-box-legend')).toContainText('AAPL')
  await expect(placing.locator('.style-box-legend')).toContainText('All periods')

  // And in the style by theme box, style down and theme across (Karan, 2026-11-29).
  await placing.getByRole('button', { name: 'Theme' }).click()
  await window.getByRole('menuitem', { name: 'Style × theme' }).click()
  const crossed = placing.getByRole('img', { name: 'Style by theme box' })
  await expect(crossed).toBeVisible()
  await expect(placing.locator('.style-box-sides span')).toHaveText(['Value', 'Blend', 'Growth'])
  await expect(crossed.locator('.style-box-name')).toHaveCount(1)
  await expect(crossed.locator('.style-box-trail')).toHaveCount(1)
})

test('a benchmark that is the index is one column and one line', async ({ window }) => {
  await drill(window, 'US-QUALITY', 'CMP000')
  const view = window.locator('.drilldown-view')

  await expect(view.locator('.weight-histogram-legend')).toHaveText(/Index\/benchmark/)
  await expect(view.locator('.drilldown-rebalances')).toContainText('Index/BM weight')
  await expect(view.getByRole('columnheader', { name: 'vs. Index/BM' }).first()).toBeVisible()
  await expect(view.getByRole('columnheader', { name: 'vs. BM', exact: true })).toHaveCount(0)
})

test('Summary pages return and risk by period', async ({ window }) => {
  await drill(window, 'TECH10', 'AAPL')
  const view = window.locator('.drilldown-view')

  // The style box's key above says All periods too; the table's is the later one.
  await expect(view.getByText('All periods', { exact: true }).last()).toBeVisible()
  for (const name of ['AAPL', 'vs. Fund', 'vs. Index', 'vs. BM']) {
    await expect(view.getByRole('columnheader', { name, exact: true }).first()).toBeVisible()
  }
  await expect(view.getByText('Share of volatility')).toBeVisible()
  await expect(view.getByText('Tracking error')).toHaveCount(0)

  // Opens on the newest periods; Earlier steps back.
  const later = view.getByRole('button', { name: 'Later' })
  await expect(later).toBeDisabled()
  await view.getByRole('button', { name: 'Earlier' }).click()
  await expect(later).toBeEnabled()

  await view.getByRole('radio', { name: 'Monthly' }).click()
  await expect(view.getByText('Dec 2025', { exact: true }).first()).toBeVisible()
  await view.getByRole('radio', { name: 'Annual' }).click()
  await expect(view.getByText('2025', { exact: true }).first()).toBeVisible()
})

test('the backtest beside the name can be changed', async ({ window }) => {
  await drill(window, 'TECH10', 'AAPL')
  const backtest = window.locator('.drilldown-view').getByRole('combobox', { name: 'Backtest' })

  await expect(window.locator('.drilldown-view .field-label')).toHaveText(['Security', 'Backtest'])
  await expect(backtest).toHaveValue('TECH10')
  await backtest.fill('US-QUALITY')
  await window.keyboard.press('Enter')
  // US-QUALITY's benchmark is its index: one Index/BM column.
  await expect(window.locator('.drilldown-rebalances')).toContainText('Index/BM weight')
})

test('Selection opens a rebalance onto the rules it was tested against', async ({ window }) => {
  await drill(window, 'TECH10', 'AAPL')
  const view = window.locator('.drilldown-view')
  await view.getByRole('radio', { name: 'Selection' }).click()
  const face = view.locator('.drilldown-face')

  for (const name of [
    'Fund weight',
    'Index weight',
    'Benchmark weight',
    'Active weight',
    'OW/UW'
  ]) {
    await expect(face.getByRole('columnheader', { name, exact: true })).toBeVisible()
  }
  // Corporate actions have a face of their own (Karan, 2026-11-27).
  await expect(face.getByRole('heading', { name: 'Corporate actions' })).toHaveCount(0)

  await face.locator('.tbl-body [role="row"]').first().click()
  const tests = face.locator('.drilldown-rule-tests')
  for (const name of ['Rule', 'Threshold', 'Actual', 'Difference', 'Relative']) {
    await expect(tests.getByRole('columnheader', { name, exact: true })).toBeVisible()
  }
  await expect(tests).toContainText('Market cap rule')

  // The chart beside it: one rule's value at each rebalance, named by its field.
  const chart = face.locator('.drilldown-rule-chart')
  await expect(chart.locator('.stacked-bars-legend')).toHaveText(
    /Market cap.*Within 10%.*Threshold/
  )
  await chart.getByRole('combobox', { name: 'Rule' }).click()
  await window.getByRole('option', { name: 'Avg daily volume rule' }).click()
  await expect(chart.locator('.stacked-bars-legend')).toContainText('Avg daily volume')
})

test('corporate actions are a face of their own', async ({ window }) => {
  await drill(window, 'TECH10', 'AAPL')
  const view = window.locator('.drilldown-view')
  await view.getByRole('radio', { name: 'Corporate actions' }).click()

  await expect(view.getByRole('heading', { name: 'Corporate actions' })).toBeVisible()
  await expect(view.getByRole('columnheader', { name: 'Ex-date' })).toBeVisible()

  await view.getByRole('radio', { name: 'Trading' }).click()
  await expect(view.getByRole('heading', { name: 'Trades' })).toBeVisible()
  await expect(view.getByRole('heading', { name: 'Corporate actions' })).toHaveCount(0)
  // One table: each trade with the liquidity at its rebalance, buys green and sells red (Karan, 2026-11-29).
  await expect(view.getByRole('heading', { name: 'Liquidity at each rebalance' })).toHaveCount(0)
  await expect(view.getByRole('columnheader', { name: 'Days to sell' })).toBeVisible()
  await expect(view.locator('.drilldown-up', { hasText: /^Buy$|^BUY$/ }).first()).toBeVisible()
})

test('contribution comes by rebalance period as well as by calendar', async ({ window }) => {
  await drill(window, 'TECH10', 'AAPL')
  const view = window.locator('.drilldown-view')
  await view.getByRole('radio', { name: 'Contribution' }).click()
  // The periods are picked on the table's heading, as Summary's are.
  const periods = view.getByRole('radiogroup', { name: 'Periods' })
  await expect(periods.getByRole('radio', { name: 'Quarter' })).toBeChecked()

  await periods.getByRole('radio', { name: 'Rebalance' }).click()
  await expect(view.getByRole('heading', { name: 'By rebalance' })).toBeVisible()
  await expect(view.getByText('Each rebalance period', { exact: true })).toBeVisible()
})

test('risk is its share of the fund risk, charted beside the table of it', async ({ window }) => {
  await drill(window, 'TECH10', 'AAPL')
  const view = window.locator('.drilldown-view')
  await view.getByRole('radio', { name: 'Risk' }).click()

  const pair = view.locator('.drilldown-risk')
  await expect(pair.locator('.level-chart-legend')).toContainText('Share of volatility')
  await expect(pair.getByRole('heading', { name: 'Risk at each rebalance' })).toBeVisible()
  // The factors and the style box were taken off (Karan, 2026-11-28).
  await expect(view.getByRole('heading', { name: 'Factors at the latest rebalance' })).toHaveCount(
    0
  )
  await expect(view.getByRole('heading', { name: 'Style box over time' })).toHaveCount(0)
})

test('exposures are a face of their own, a factor charted at a time', async ({ window }) => {
  await drill(window, 'TECH10', 'AAPL')
  const view = window.locator('.drilldown-view')
  await view.getByRole('radio', { name: 'Exposures' }).click()

  const face = view.locator('.drilldown-exposures')
  const factors = face.locator('.section').filter({
    has: window.getByRole('heading', { name: /^Factors at \d{1,2} [A-Z][a-z]{2} \d{4}$/ })
  })
  const themes = face.locator('.section').filter({
    has: window.getByRole('heading', { name: /^Themes at / })
  })
  await expect(factors).toBeVisible()
  for (const header of ['Factor', 'Exposure', 'Beta', 't-statistic', 'Exposure range']) {
    await expect(factors.getByRole('columnheader', { name: header, exact: true })).toBeVisible()
  }
  // Each factor's exposure over the run, in its own row, or its beta's.
  await expect(factors.locator('.exposure-range')).toHaveCount(6)
  await factors.getByRole('button', { name: 'Exposure range' }).click()
  await window.getByRole('menuitem', { name: 'Beta range' }).click()
  await expect(factors.getByRole('button', { name: 'Beta range' })).toBeVisible()
  await expect(factors.locator('.exposure-range')).toHaveCount(6)
  await expect(face.locator('.grouped-bars-legend')).toHaveText(/Market exposure.*Market beta/)

  // A row picks the factor the chart follows, as the menu above it does.
  await factors.getByRole('row').filter({ hasText: 'Momentum' }).click()
  await expect(face.locator('.grouped-bars-legend')).toHaveText(/Momentum exposure.*Momentum beta/)

  // The themes, kept out of the risk model, under the factors (Karan, 2026-11-28).
  await expect(themes.getByRole('columnheader', { name: 'Theme', exact: true })).toBeVisible()
  for (const theme of ['AI', 'Clean energy', 'Space', 'Biotechnology']) {
    await expect(themes.getByRole('row').filter({ hasText: theme })).toBeVisible()
  }
  // Their betas are fitted with the market beside them, which is not a theme.
  await expect(themes.getByRole('row').filter({ hasText: 'Market' })).toHaveCount(0)
  // A theme's score is a share of the business, so a percent; a factor's is not.
  await expect(themes.getByRole('row').filter({ hasText: 'AI' })).toContainText(/\d+\.\d%/)
  await expect(factors.getByRole('row').filter({ hasText: 'Momentum' })).not.toContainText('%')
  await themes.getByRole('row').filter({ hasText: 'Clean energy' }).click()
  await expect(face.locator('.grouped-bars-legend')).toHaveText(
    /Clean energy exposure.*Clean energy beta/
  )
})
