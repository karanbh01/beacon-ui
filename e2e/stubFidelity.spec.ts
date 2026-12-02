import { expect, test } from './fixtures'
import { CATALOGUE_STATISTICS } from './stubAnalyticsCatalogue'

/**
 * The fake engine must refuse what the real one refuses (BU-88).
 *
 * Every expectation here was probed against a running py-beacon, not
 * imagined. The point is narrow and worth stating plainly: a stub that is
 * MORE GENEROUS than the engine makes a test pass and ships the failure to
 * the user. Four bugs reached Karan exactly that way.
 *
 * These talk to the stub over HTTP rather than through the app, because the
 * app is now correct — driving it would prove the client behaves, not that
 * the fake still bites.
 *
 * **Run this file against a live py-beacon** and every claim below is
 * checked against the thing it mirrors rather than against itself:
 *
 *     BEACON_LIVE_URL=http://127.0.0.1:8765  *     BEACON_API_TOKEN=...  *     BEACON_LIVE_INDEX=MYIDX BEACON_LIVE_IDENTIFIER=AAPL
 *     BEACON_LIVE_STRATEGY=mystrat BEACON_LIVE_UNRUN=neverrun BEACON_LIVE_SAMPLED=apart  *     pnpm run e2e:fidelity
 *
 * Karan chose that over validating the stub against the published schemas,
 * because all four of our stub-fidelity failures were schema-VALID payloads
 * describing behaviour the engine no longer had: a field set on every row
 * that the engine sets on few, a timestamp where a date had arrived, a
 * fallback that had been removed. Shape was never what drifted.
 *
 * Only this file is meaningful live. Every other spec asserts fixture
 * VALUES, which a real store does not have.
 */

/**
 * A name the store carries, which STRATEGY's run held (its profile is a 422
 * otherwise), and an index the store holds a definition for.
 */
const IDENTIFIER = process.env.BEACON_LIVE_IDENTIFIER ?? 'CMP000'
const INDEX = process.env.BEACON_LIVE_INDEX ?? 'TECH10'
/** A stored strategy with a run, and one never run (py-beacon 0.9.0). */
const STRATEGY = process.env.BEACON_LIVE_STRATEGY ?? 'TECH10'
const UNRUN = process.env.BEACON_LIVE_UNRUN ?? 'TECH10-OPT'

interface Envelope {
  error?: { code?: string; message?: string }
}

function headers(token: string): Record<string, string> {
  return { authorization: `Bearer ${token === '' ? 'stub' : token}` }
}

async function get(
  engine: { url: string; token: string },
  path: string
): Promise<{ status: number; body: Envelope }> {
  const response = await fetch(`${engine.url}${path}`, { headers: headers(engine.token) })
  return { status: response.status, body: (await response.json()) as Envelope }
}

test('an unknown reference column is a 422, not an invented value', async ({ engine }) => {
  // BU-85: the client asked for `name`, `gics_sector` and `market_cap`. The
  // engine rejects the whole batch; the stub used to fabricate all three, so
  // every detail column was empty against a real engine and green here.
  const { status, body } = await get(
    engine,
    `/data/reference?identifiers=${IDENTIFIER}&fields=NOPE`
  )

  expect(status).toBe(422)
  expect(body.error?.code).toBe('INVALID_RULE')
  expect(body.error?.message).toContain('unknown reference column')
})

test('a derived field is still accepted, since the client asks for one', async ({ engine }) => {
  const response = await fetch(
    `${engine.url}/data/reference?identifiers=${IDENTIFIER}&fields=adv_3m`,
    {
      headers: headers(engine.token)
    }
  )
  expect(response.status).toBe(200)
})

test('an unknown identifier is a 404 in the engine’s own words', async ({ engine }) => {
  const prices = await get(engine, '/data/prices/ZZZNOPE')
  expect(prices.status).toBe(404)
  expect(prices.body.error?.code).toBe('DATA_NOT_FOUND')

  const reference = await get(engine, '/data/reference/ZZZNOPE')
  expect(reference.status).toBe(404)
  expect(reference.body.error?.code).toBe('DATA_NOT_FOUND')

  const actions = await get(engine, '/data/corporate-actions/ZZZNOPE')
  expect(actions.status).toBe(404)
  expect(actions.body.error?.code).toBe('DATA_NOT_FOUND')
})

test('an id that cannot address a document is a 422, not a lookup', async ({ engine }) => {
  // BU-87: the view sent its tab TITLE as an index id. The engine refuses a
  // space against `^[A-Za-z0-9_-]{1,64}$`; the stub answered anyway.
  const { status, body } = await get(engine, '/indices/my%20index')

  expect(status).toBe(422)
  expect(body.error?.code).toBe('VALIDATION_ERROR')
})

test('reference data answers for the identifier asked for', async ({ engine }) => {
  // BU-114: it served one instrument's fields under every name, so the view
  // showed one company's data for all of them and no test could tell.
  const response = await fetch(`${engine.url}/data/reference/${IDENTIFIER}`, {
    headers: headers(engine.token)
  })
  const payload = (await response.json()) as { identifier: string; fields: Record<string, unknown> }

  // The identifier, not a name: a real store's names are its own, and the
  // claim here is that the row belongs to what was asked for. A field is
  // named as the store's column is, NAME in py-beacon's fixture (2026-11-30),
  // so either case, as the app reads it.
  expect(payload.identifier).toBe(IDENTIFIER)
  expect(payload.fields.NAME ?? payload.fields.name).toBeDefined()
})

test('the index list returns whole documents, as the endpoint does', async ({ engine }) => {
  // BU-95: it returned `{id, name}`, and the overview crashed reading
  // `universe.universe_id` off a row the real endpoint always carries.
  const response = await fetch(`${engine.url}/indices`, {
    headers: headers(engine.token)
  })
  const payload = (await response.json()) as { indices: { universe?: unknown }[] }

  expect(payload.indices[0]?.universe).toBeDefined()
})

test('the prices interval is echoed, not hard-coded', async ({ engine }) => {
  // BU-106: it always said 'native', so a client that never sent the
  // parameter was indistinguishable from one that did.
  const response = await fetch(`${engine.url}/data/prices/${IDENTIFIER}?interval=monthly`, {
    headers: headers(engine.token)
  })
  const payload = (await response.json()) as { interval: string }

  expect(payload.interval).toBe('monthly')
})

test('the overview carries dates, while its level series carries moments', async ({ engine }) => {
  /*
   * BN-187. `OverviewView.start`/`.end` changed from `2023-01-02T00:00:00`
   * to `2023-01-02`, matching `CompareView` next door — the engine slices
   * its own index there (`str(level.index[0])[:10]`) while the SERIES keeps
   * its timestamps. So one payload carries both forms deliberately.
   *
   * A stub that sent timestamps for both would let a client parse the wrong
   * one and pass here, which is the shape of every fidelity bug BU-88
   * catalogued.
   */
  const { body } = await get(engine, `/strategies/${STRATEGY}/overview`)
  const overview = body as unknown as {
    start: string
    end: string
    last_rebalance: string
    level: { index: string[] }
  }

  expect(overview.start).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  expect(overview.end).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  // A snapshot's own date, which was never a timestamp.
  expect(overview.last_rebalance).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  // And the series is unchanged, which is the half that makes this a trap.
  expect(overview.level.index[0]).toMatch(/^\d{4}-\d{2}-\d{2}T/)
})

test('the schedule answers with the whole history when asked for it', async ({ engine }) => {
  const { status, body } = await get(engine, `/indices/${INDEX}/schedule?limit=512`)
  const view = body as unknown as {
    recent: string[]
    recent_total: number
    upcoming: string[]
    upcoming_total: number
  }

  expect(status).toBe(200)
  expect(view.recent.length).toBe(view.recent_total)
  expect(view.recent.length).toBeGreaterThan(20)

  /*
   * The lookahead is a SEPARATE bound from the trim (BN-195). Raising
   * `limit` buys more history and cannot produce further future dates — a
   * stub that extended both would let a client believe otherwise and pass.
   */
  const strip = await get(engine, `/indices/${INDEX}/schedule`)
  const four = strip.body as unknown as { recent: string[]; upcoming_total: number }
  expect(four.recent).toHaveLength(4)
  expect(view.upcoming_total).toBe(four.upcoming_total)
})

test('a seeded universe refuses an edit as a conflict, not as bad input', async ({ engine }) => {
  /*
   * py-beacon 0.1.0 (BN-131). 409 CONFLICT, where it was 422 — and this stub
   * never matched the 422 either, answering VALIDATION_ERROR where the engine
   * said INVALID_RULE. Nothing in the REQUEST is wrong: the same body is
   * accepted against any other id. The target's state refuses, which is what
   * 409 says, and "failed validation" sent a client looking at its own input.
   */
  const response = await fetch(`${engine.url}/universes/GLOBAL`, {
    method: 'DELETE',
    headers: headers(engine.token)
  })
  const body = (await response.json()) as Envelope

  expect(response.status).toBe(409)
  expect(body.error?.code).toBe('CONFLICT')
  // And the remedy, since a refusal that does not say what to do instead is
  // half an answer.
  expect(body.error?.message).toContain('POST /universes')
})

/*
 * py-beacon 0.3.0 (BU-221). Each was checked against the engine's own
 * changelog and code at the v0.3.1 tag.
 */

test('an expression naming a field the data lacks is refused, not empty', async ({ engine }) => {
  /*
   * #267: it used to select nothing, which read as "no name qualifies" — a
   * claim about the market made by a typo. A saved index meets this when the
   * data behind it changes, so the preview of its draft is where it lands.
   */
  const document = (await get(engine, `/indices/${INDEX}`)).body as unknown as {
    pipeline: { selection: unknown[] }
  }
  const draft = {
    ...document,
    pipeline: {
      ...document.pipeline,
      selection: [
        ...document.pipeline.selection,
        {
          id: 'no-such-field',
          type: 'ExpressionRule',
          params: {
            expression: {
              node: 'comparison',
              field: { node: 'field', namespace: 'reference', name: 'no_such_field' },
              comparison: 'eq',
              value: 'x'
            }
          }
        }
      ]
    }
  }
  const response = await fetch(`${engine.url}/indices/preview`, {
    method: 'POST',
    headers: { ...headers(engine.token), 'content-type': 'application/json' },
    body: JSON.stringify({ document: draft })
  })
  const body = (await response.json()) as Envelope

  expect(response.status).toBe(422)
  expect(body.error?.code).toBe('INVALID_EXPRESSION')
  expect(body.error?.message).toContain('no_such_field')
})

test('the fields catalogue no longer offers corporate-action fields', async ({ engine }) => {
  // #267: no expression could read `actions.*`, so the engine stopped
  // publishing them rather than fixing what nothing used.
  const catalogue = (await get(engine, '/data/fields')).body as unknown as {
    namespaces: string[]
    fields: { namespace: string }[]
  }
  expect(catalogue.namespaces).not.toContain('actions')
  expect(catalogue.fields.some((field) => field.namespace === 'actions')).toBe(false)
})

test('comparing fewer than two strategies is refused by the schema', async ({ engine }) => {
  // #263: `ids` declares minItems 2, so it never reaches the handler.
  const { status, body } = await get(engine, `/strategies/compare?ids=${STRATEGY}`)
  expect(status).toBe(422)
  expect(body.error?.code).toBe('VALIDATION_ERROR')
})

test('a strategy never run has no views, rather than the index’s', async ({ engine }) => {
  /*
   * 0.9.0 reads every Beacon View answer from a run. The stub used to answer
   * for any index, which is how the app came to treat these as index views
   * and to draw a strategy's portfolio under the index's name.
   */
  const { status, body } = await get(engine, `/strategies/${UNRUN}/overview`)
  expect(status).toBe(404)
  expect(body.error?.code).toBe('DATA_NOT_FOUND')
})

test('an index calculated on its own needs no run', async ({ engine }) => {
  // BN-316: what Summary draws beside the run, and Index History will.
  const { status, body } = await get(engine, `/indices/${INDEX}/level`)
  const level = body as unknown as { index_id: string; level: { index: string[] } }

  expect(status).toBe(200)
  expect(level.index_id).toBe(INDEX)
  expect(level.level.index.length).toBeGreaterThan(0)
})

test('an unknown price interval is a bad argument, not missing data', async ({ engine }) => {
  // #270: it was 404 DATA_NOT_FOUND, which reads as "no prices exist".
  const { status, body } = await get(engine, `/data/prices/${IDENTIFIER}?interval=hourly`)
  expect(status).toBe(422)
  expect(body.error?.code).toBe('INVALID_ARGUMENT')
})

test('the engine says which releases it is', async ({ engine }) => {
  // What the home page lists once connected; `summary` arrived in 0.3.0.
  const changelog = (await get(engine, '/changelog')).body as unknown as {
    version: string
    entries: { version: string; summary: string | null; sections: unknown[] }[]
  }
  expect(changelog.entries.some((entry) => entry.version === changelog.version)).toBe(true)
  expect(changelog.entries.every((entry) => 'summary' in entry)).toBe(true)
})

test('the preview’s caps are the reference answer’s, field for field', async ({ engine }) => {
  /*
   * py-beacon 0.4.0 (#291) returns each constituent's caps with the preview,
   * computed by the same code as /data/reference and tested to match. The
   * app reads them in place of that request, so a preview that disagreed
   * with it would change the numbers on screen, not only the wait.
   */
  const response = await fetch(`${engine.url}/indices/${INDEX}/preview`, {
    method: 'POST',
    headers: { ...headers(engine.token), 'content-type': 'application/json' },
    body: JSON.stringify({})
  })
  const preview = (await response.json()) as {
    as_of: string
    resolved_date?: string | null
    assets: Record<string, unknown>[]
  }
  const sample = preview.assets.slice(0, 5)
  const currency = String(sample[0]?.market_cap_currency)
  const date = preview.resolved_date ?? preview.as_of.slice(0, 10)

  const query = [
    ...sample.map((asset) => `identifiers=${String(asset.identifier)}`),
    'fields=market_cap',
    'fields=free_float_market_cap',
    `date=${date}`,
    `currency=${currency}`
  ].join('&')
  const reference = (await get(engine, `/data/reference?${query}`)).body as unknown as {
    entries: { identifier: string; fields: Record<string, unknown> | null }[]
  }

  for (const asset of sample) {
    const entry = reference.entries.find((candidate) => candidate.identifier === asset.identifier)
    for (const key of [
      'market_cap',
      'free_float_market_cap',
      'market_cap_local',
      'local_currency'
    ]) {
      expect(asset[key], `${String(asset.identifier)} ${key}`).toEqual(entry?.fields?.[key] ?? null)
    }
  }
})

/*
 * Themes (py-beacon BN-489..493, 0.11.0). The stub was built from the names
 * agreed between the two sessions before the engine had any of it, so these
 * are where that agreement meets what was built.
 */
const THEME_STATISTICS = [
  'theme_positions',
  'theme_box',
  'theme_classification',
  'style_theme_positions',
  'style_theme_box',
  'style_theme_classification',
  'theme_exposures',
  'theme_betas'
]
/** Why a run can lack a theme statistic or part: no scores, or stored before they were kept. */
const THEMELESS = ['no_themes', 'run_predates']

interface Column {
  name: string
  label: string
  unit?: string | null
  labels?: Record<string, string> | null
}

/** What the app reads off a column; a missing unit or labels is the same as null. */
function readOf(columns: readonly Column[] | undefined): Column[] {
  return (columns ?? []).map((column) => ({
    name: column.name,
    label: column.label,
    unit: column.unit ?? null,
    labels: column.labels ?? null
  }))
}

test('the theme statistics are catalogued as the stub has them', async ({ engine }) => {
  const options = (await get(engine, '/analysis/options')).body as unknown as {
    statistics: { id: string; unit: string | null; columns?: Column[] }[]
    unavailable: { code: string }[]
  }
  for (const id of THEME_STATISTICS) {
    const live = options.statistics.find((statistic) => statistic.id === id)
    const stub = CATALOGUE_STATISTICS.find((statistic) => statistic.id === id)
    expect(live, id).toBeDefined()
    // A score is a share of the business, so theme_exposures is a fraction.
    expect(live?.unit, id).toBe(stub?.unit)
    // theme_exposures has none: the themes are a setting, so not known ahead.
    expect(readOf(live?.columns), id).toEqual(readOf(stub?.columns))
  }
  expect(options.unavailable.map((reason) => reason.code)).toContain('no_themes')
})

test('a run gives each theme statistic, or says why not', async ({ engine }) => {
  const answer = (await get(engine, `/strategies/${STRATEGY}/analytics`)).body as unknown as {
    status: string
    analytics: {
      statistics: Record<
        string,
        { point: { index: unknown[]; columns: string[] }; summary?: Record<string, unknown> }
      >
      unavailable: Record<string, { code: string }>
    } | null
  }
  expect(answer.status, 'BEACON_LIVE_STRATEGY needs a run analysed').toBe('computed')
  const catalogue = new Map(CATALOGUE_STATISTICS.map((statistic) => [statistic.id, statistic]))
  for (const id of THEME_STATISTICS) {
    const given = answer.analytics?.statistics[id]
    const missing = answer.analytics?.unavailable[id]
    if (given === undefined) {
      expect(THEMELESS, `${id} neither given nor said to be unavailable`).toContain(missing?.code)
      continue
    }
    if (id === 'theme_exposures') {
      // Each theme's label comes with the run, as the catalogue cannot know them.
      for (const column of given.point.columns) {
        expect(column).toMatch(/^(fund|index|benchmark|active)\//)
        const code = column.slice(column.indexOf('/') + 1)
        expect(typeof given.summary?.[`labels/${code}`], `labels/${code}`).toBe('string')
      }
      continue
    }
    if (id === 'theme_betas') {
      // The fund fitted as a name's theme betas are (0734937): alpha, the market, then each theme.
      expect(given.point.columns).toEqual(['coefficient', 'std_error', 't_stat'])
      expect(given.point.index.slice(0, 2)).toEqual(['alpha', 'market'])
      for (const code of given.point.index.slice(2)) {
        expect(typeof given.summary?.[`labels/${String(code)}`], `labels/${String(code)}`).toBe(
          'string'
        )
      }
      expect(typeof given.summary?.r_squared).toBe('number')
      expect(typeof given.summary?.observations).toBe('number')
      continue
    }
    // A book the run lacks has no column, so the run's are among the catalogue's.
    const named = (catalogue.get(id)?.columns ?? []).map((column) => column.name)
    for (const column of given.point.columns) expect(named, id).toContain(column)
  }
})

test("a name's theme betas carry the market beside its themes", async ({ engine }) => {
  const profile = (await get(engine, `/strategies/${STRATEGY}/instrument/${IDENTIFIER}?by=quarter`))
    .body as unknown as {
    parts: Record<string, { columns: Column[] }>
    unavailable: Record<string, string>
  }
  for (const part of ['theme_exposures', 'theme_betas', 'theme', 'style_theme']) {
    expect(
      profile.parts[part] !== undefined || profile.unavailable[part] !== undefined,
      `${part} neither given nor said to be unavailable`
    ).toBe(true)
  }
  // Where it sits in each theme box, read by the box's two positions (BN-491).
  for (const [part, down] of [
    ['theme', 'size_position'],
    ['style_theme', 'style_position']
  ] as const) {
    const placed = profile.parts[part]
    if (placed === undefined) continue
    const names = placed.columns.map((column) => column.name)
    expect(names, part).toEqual(expect.arrayContaining([down, 'theme_position', 'theme']))
  }
  const exposures = profile.parts.theme_exposures
  const betas = profile.parts.theme_betas
  if (exposures === undefined || betas === undefined) return

  const themes = exposures.columns.map((column) => {
    expect(column.name).toMatch(/^exposure\//)
    expect(column.unit, column.name).toBe('fraction')
    return column.name.slice('exposure/'.length)
  })
  const fitted = betas.columns.map((column) => column.name)
  for (const name of ['market', ...themes]) {
    expect(fitted).toContain(`beta/${name}`)
    expect(fitted).toContain(`t_stat/${name}`)
  }
  expect(fitted).toEqual(expect.arrayContaining(['r_squared', 'observations']))
})

/*
 * A name's betas shrunk toward its sector's (py-beacon BN-498, 740d01a), on
 * by default: beta/ is the shrunk figure, beside own/, sector/ and shrink/,
 * and t_stat/ stays the own beta's.
 */
const SHRUNK = [
  ['beta', '', 'ratio'],
  ['own', ' (own)', 'ratio'],
  ['sector', ', sector average', 'ratio'],
  ['shrink', ' shrink weight', 'fraction'],
  ['t_stat', '', 'ratio']
] as const

test("a name's betas are shrunk toward its sector's, beside its own", async ({ engine }) => {
  const profile = (await get(engine, `/strategies/${STRATEGY}/instrument/${IDENTIFIER}?by=quarter`))
    .body as unknown as {
    parts: Record<string, { columns: Column[]; data: (number | null)[][] }>
  }
  for (const part of ['factor_betas', 'theme_betas', 'macro_betas']) {
    const given = profile.parts[part]
    if (given === undefined) continue
    const names = given.columns.map((column) => column.name)
    const codes = names.filter((name) => name.startsWith('beta/')).map((name) => name.slice(5))
    expect(codes[0], part).toBe('market')
    expect(names, part).toEqual([
      ...SHRUNK.flatMap(([prefix]) => codes.map((code) => `${prefix}/${code}`)),
      'r_squared',
      'observations'
    ])
    for (const [prefix, words, unit] of SHRUNK.slice(1, 4)) {
      const column = given.columns.find((candidate) => candidate.name === `${prefix}/market`)
      expect(column?.label, `${part} ${prefix}/market`).toContain(words)
      expect(column?.unit, `${part} ${prefix}/market`).toBe(unit)
    }
    for (const code of codes) {
      const at = names.indexOf(`shrink/${code}`)
      for (const row of given.data) {
        const weight = row[at]
        if (weight === null || weight === undefined) continue
        expect(weight, `${part} shrink/${code}`).toBeGreaterThanOrEqual(0)
        expect(weight, `${part} shrink/${code}`).toBeLessThanOrEqual(1)
      }
    }
  }
})

interface Frame {
  index: unknown[]
  columns: string[]
  data: (string | number | null)[][]
}

/** STRATEGY's analytics, its tables as frames with what they say beside them. */
async function analyticsOf(engine: Parameters<typeof get>[0]): Promise<{
  statistics: Record<string, { point: Frame; summary?: Record<string, unknown> }>
  unavailable: Record<string, { code: string }>
}> {
  const answer = (await get(engine, `/strategies/${STRATEGY}/analytics`)).body as unknown as {
    analytics: Awaited<ReturnType<typeof analyticsOf>> | null
  }
  return answer.analytics ?? { statistics: {}, unavailable: {} }
}

function columnsOf(id: string): string[] {
  const statistic = CATALOGUE_STATISTICS.find((candidate) => candidate.id === id)
  return (statistic?.columns ?? []).map((column) => column.name)
}

function total(frame: Frame, column: string): number {
  const at = frame.columns.indexOf(column)
  return frame.data.reduce((sum, row) => sum + Number(row[at] ?? 0), 0)
}

/*
 * Measured contributions against the tracked comparator (py-beacon BN-494,
 * eddda70): a row a name or `other`, the names in the index. STRATEGY tracks
 * its index and keeps its weights, so the tracking pair is there too.
 */
test('measured contributions split the tracking risk by name as the stub does', async ({
  engine
}) => {
  const given = (await analyticsOf(engine)).statistics.measured_contributions
  expect(given, 'measured_contributions').toBeDefined()
  if (given === undefined) return
  const columns = columnsOf('measured_contributions')
  expect(given.point.columns).toEqual(columns)
  expect(given.point.index).toContain('other')
  expect(total(given.point, 'share')).toBeCloseTo(1, 4)
  // A tracking error under a millionth of the fund's volatility gives shares of 0,
  // as a fund that holds its index exactly does.
  const tracking = given.point.data.map((row) => Number(row[columns.indexOf('tracking_share')]))
  if (tracking.some((share) => share !== 0))
    expect(total(given.point, 'tracking_share')).toBeCloseTo(1, 4)
})

/*
 * Beta attribution (py-beacon BN-495, 2a3d011): the fund's betas by name and
 * group, measured and forecast, and against the tracked comparator.
 */
const BETA_ATTRIBUTIONS = [
  'beta_attribution',
  'factor_beta_attribution',
  'theme_beta_attribution',
  'macro_beta_attribution'
]

test('each beta attribution splits the betas by name and adds up', async ({ engine }) => {
  const analytics = await analyticsOf(engine)
  for (const id of BETA_ATTRIBUTIONS) {
    const given = analytics.statistics[id]
    const missing = analytics.unavailable[id]
    expect(given ?? missing, `${id} neither given nor said to be unavailable`).toBeDefined()
    if (given === undefined) continue
    const { index, columns, data } = given.point
    expect(columns[0], id).toBe('level')
    for (const column of columns.slice(1)) {
      expect(column, id).toMatch(/^(fund|active)\/(measured|forecast)\/[a-z_]+$/)
    }
    const betas = [...new Set(columns.slice(1).map((column) => column.split('/')[2] ?? ''))]
    if (id === 'beta_attribution') expect(betas).toEqual(['beta'])
    else expect(betas[0], id).toBe('market')
    if (id === 'theme_beta_attribution' || id === 'macro_beta_attribution') {
      for (const code of betas.slice(1)) {
        expect(typeof given.summary?.[`labels/${code}`], `labels/${code}`).toBe('string')
      }
    }
    const levels = data.map((row) => row[0])
    expect(levels[index.indexOf('other')], id).toBe('other')
    for (const level of levels) expect(['name', 'group', 'other']).toContain(level)
    // The names and other add up to the total, measured exactly.
    const counted = data.filter((row) => row[0] !== 'group')
    for (const column of columns.filter((name) => name.includes('/measured/'))) {
      const at = columns.indexOf(column)
      const sum = counted.reduce((total, row) => total + Number(row[at] ?? 0), 0)
      expect(sum, `${id} ${column}`).toBeCloseTo(Number(given.summary?.[`total/${column}`]), 6)
    }
    // The macro model is fitted on weeks (baf6e3e).
    const span = id === 'macro_beta_attribution' ? 'weeks' : 'days'
    for (const key of ['start', 'end', span, 'r_squared']) {
      expect(given.summary, `${id} ${key}`).toHaveProperty([key])
    }
  }
})

/*
 * The thematic (py-beacon BN-500, b17da22) and macro (BN-501, 3cd02d5)
 * models' risk forecasts: five statistics each in a category of their own,
 * laid out alike with their prefixes changed, the expected risk split into
 * the market, the model's factors and specific.
 */
const FORECAST_MODELS = [
  {
    name: 'thematic',
    ids: [
      'thematic_risk',
      'thematic_risk_contributions',
      'theme_correlation',
      'thematic_forecast_check',
      'thematic_bias_test'
    ],
    lead: ['volatility', 'market', 'themes', 'specific', 'theme_share'],
    prefix: 'theme/'
  },
  {
    name: 'macro',
    ids: [
      'macro_risk',
      'macro_risk_contributions',
      'macro_correlation',
      'macro_forecast_check',
      'macro_bias_test'
    ],
    lead: ['volatility', 'market', 'macro', 'specific', 'macro_share'],
    prefix: 'factor/'
  }
]

for (const model of FORECAST_MODELS) {
  test(`the ${model.name} risk statistics are catalogued and split the risk as the stub does`, async ({
    engine
  }) => {
    const options = (await get(engine, '/analysis/options')).body as unknown as {
      statistics: {
        id: string
        kind: string
        unit: string | null
        category: string
        columns?: Column[]
      }[]
    }
    for (const id of model.ids) {
      const live = options.statistics.find((statistic) => statistic.id === id)
      const stub = CATALOGUE_STATISTICS.find((statistic) => statistic.id === id)
      expect(live, id).toBeDefined()
      expect([live?.kind, live?.unit, live?.category], id).toEqual([
        stub?.kind,
        stub?.unit,
        stub?.category
      ])
      expect(
        (live?.columns ?? []).map((column) => column.name),
        id
      ).toEqual(columnsOf(id))
    }

    const analytics = await analyticsOf(engine)
    for (const id of model.ids) {
      const given = analytics.statistics[id]
      const missing = analytics.unavailable[id]
      expect(given ?? missing, `${id} neither given nor said to be unavailable`).toBeDefined()
    }
    const risk = analytics.statistics[model.ids[0] ?? '']
    if (risk === undefined) return
    const { columns, data } = risk.point
    expect(columns.slice(0, 5)).toEqual(model.lead)
    expect(columns.at(-1)).toBe('covered_weight')
    for (const column of columns.filter((name) => name.startsWith(model.prefix))) {
      const code = column.slice(model.prefix.length)
      expect(typeof risk.summary?.[`labels/${code}`], `labels/${code}`).toBe('string')
    }
    // The market, the model's factors and specific add up to the volatility.
    for (const row of data) {
      const [volatility, market, factors, specific] = row.slice(0, 4).map(Number)
      expect((market ?? 0) + (factors ?? 0) + (specific ?? 0)).toBeCloseTo(volatility ?? 0, 6)
    }
  })
}

/*
 * The macro model (py-beacon BN-499, baf6e3e): the fund's betas to the
 * market and the macro factors on weekly returns, laid out as theme_betas.
 * A run whose data has none of the series says so with no_macro.
 */
test("the fund's macro betas are catalogued and laid out as its theme betas", async ({
  engine
}) => {
  const options = (await get(engine, '/analysis/options')).body as unknown as {
    statistics: { id: string; kind: string; unit: string | null; category: string }[]
    unavailable: { code: string }[]
  }
  for (const id of ['macro_betas', 'macro_beta_attribution']) {
    const live = options.statistics.find((statistic) => statistic.id === id)
    const stub = CATALOGUE_STATISTICS.find((statistic) => statistic.id === id)
    expect([live?.kind, live?.unit, live?.category], id).toEqual([
      stub?.kind,
      stub?.unit,
      stub?.category
    ])
  }
  expect(options.unavailable.map((reason) => reason.code)).toContain('no_macro')

  const analytics = await analyticsOf(engine)
  const given = analytics.statistics.macro_betas
  if (given === undefined) {
    expect(['no_macro', 'no_data_store', 'run_predates', 'too_short']).toContain(
      analytics.unavailable.macro_betas?.code
    )
    return
  }
  expect(given.point.columns).toEqual(['coefficient', 'std_error', 't_stat'])
  expect(given.point.index.slice(0, 2)).toEqual(['alpha', 'market'])
  for (const code of given.point.index.slice(2)) {
    expect(typeof given.summary?.[`labels/${String(code)}`], `labels/${String(code)}`).toBe(
      'string'
    )
  }
  expect(typeof given.summary?.observations).toBe('number')
})

/*
 * The portfolios' macro exposures (py-beacon BN-502, 0fbc3a2): each book's
 * weights times its names' shrunk macro betas, laid out as theme_exposures
 * with the market beside the factors.
 */
test('the macro exposures are catalogued and laid out as the stub has them', async ({ engine }) => {
  const options = (await get(engine, '/analysis/options')).body as unknown as {
    statistics: { id: string; kind: string; unit: string | null; category: string }[]
  }
  const live = options.statistics.find((statistic) => statistic.id === 'macro_exposures')
  const stub = CATALOGUE_STATISTICS.find((statistic) => statistic.id === 'macro_exposures')
  expect([live?.kind, live?.unit, live?.category]).toEqual([stub?.kind, stub?.unit, stub?.category])
  const after = options.statistics.findIndex((statistic) => statistic.id === 'theme_exposures')
  expect(options.statistics[after + 1]?.id).toBe('macro_exposures')

  const analytics = await analyticsOf(engine)
  const given = analytics.statistics.macro_exposures
  if (given === undefined) {
    expect(['no_macro', 'no_data_store', 'too_short']).toContain(
      analytics.unavailable.macro_exposures?.code
    )
    return
  }
  const codes = new Set<string>()
  for (const column of given.point.columns) {
    expect(column).toMatch(/^(fund|index|benchmark|active)\//)
    codes.add(column.slice(column.indexOf('/') + 1))
  }
  expect(codes).toContain('market')
  for (const code of codes) {
    expect(typeof given.summary?.[`labels/${code}`], `labels/${code}`).toBe('string')
  }
  // The same rebalances as the macro risk forecast's.
  const risk = analytics.statistics.macro_risk
  if (risk !== undefined) expect(given.point.index).toEqual(risk.point.index)
})

/*
 * A strategy that differs from its index (py-beacon's TECH10-SAMPLED, a
 * sampled replication): its tracking error is real, so the measured split
 * adds up to 1 and the beta attribution has a forecast. Live only, as the
 * stub's strategies all track their index.
 */
const SAMPLED = process.env.BEACON_LIVE_SAMPLED

test('a sampled strategy splits its tracking risk by name and forecasts its beta', async ({
  engine
}) => {
  test.skip(SAMPLED === undefined, 'BEACON_LIVE_SAMPLED names a strategy apart from its index')
  const answer = (await get(engine, `/strategies/${SAMPLED ?? ''}/analytics`)).body as unknown as {
    analytics: Awaited<ReturnType<typeof analyticsOf>> | null
  }
  const statistics = answer.analytics?.statistics ?? {}
  const measured = statistics.measured_contributions
  expect(measured, 'measured_contributions').toBeDefined()
  if (measured !== undefined) expect(total(measured.point, 'tracking_share')).toBeCloseTo(1, 4)
  const beta = statistics.beta_attribution
  expect(beta, 'beta_attribution').toBeDefined()
  expect(typeof beta?.summary?.date, 'the forecast is dated').toBe('string')
  const forecast = beta?.point.columns.indexOf('fund/forecast/beta') ?? -1
  const names = (beta?.point.data ?? []).filter((row) => row[0] === 'name')
  expect(names.some((row) => typeof row[forecast] === 'number')).toBe(true)
})
