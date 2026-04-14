import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

function jsonResponse(body: unknown, init?: ResponseInit): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': 'application/json' },
    ...init,
  })
}

describe('frankfurter service', () => {
  beforeEach(() => {
    vi.resetModules()
    process.env.FRANKFURTER_BASE_URL = 'https://example.test/v2'
    process.env.REQUEST_TIMEOUT_MS = '500'
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    delete process.env.FRANKFURTER_BASE_URL
    delete process.env.REQUEST_TIMEOUT_MS
  })

  it('sorts rates, excludes invalid values, and preserves the full validated history', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse([
        { date: '2026-04-01', base: 'USD', quote: 'JPY', rate: 147.2 },
        { date: '2026-04-02', base: 'USD', quote: 'JPY', rate: 147.6 },
        { date: '2026-04-03', base: 'USD', quote: 'JPY', rate: 147.9 },
        { date: '2026-04-04', base: 'USD', quote: 'JPY', rate: 148.0 },
        { date: '2026-04-11', base: 'USD', quote: 'JPY', rate: 151.5 },
        { date: '2026-04-09', base: 'USD', quote: 'JPY', rate: 150.5 },
        { date: '2026-04-05', base: 'USD', quote: 'JPY', rate: 148.1 },
        { date: '2026-04-06', base: 'USD', quote: 'JPY', rate: 149.2 },
        { date: '2026-04-07', base: 'USD', quote: 'JPY', rate: 0 },
        { date: '2026-04-08', base: 'USD', quote: 'JPY', rate: 149.9 },
        { date: '2026-04-10', base: 'USD', quote: 'JPY', rate: 151.2 },
      ]),
    )
    vi.stubGlobal('fetch', fetchMock)

    const { fetchRates } = await import('../src/services/frankfurter.js')
    const result = await fetchRates('USD', 'JPY', 3)

    expect(result.records).toHaveLength(10)
    expect(result.records[0]).toEqual({ date: '2026-04-01', rate: 147.2 })
    expect(result.records.at(-1)).toEqual({ date: '2026-04-11', rate: 151.5 })
    expect(result.diagnostics).toEqual({
      dateOrderAnomaly: true,
      invalidRatesExcluded: 1,
    })
    expect(result.excludedCount).toBe(1)

    const requestedUrl = new URL(String(fetchMock.mock.calls[0]?.[0]))
    expect(requestedUrl.pathname).toBe('/v2/rates')
    expect(requestedUrl.searchParams.get('base')).toBe('USD')
    expect(requestedUrl.searchParams.get('quotes')).toBe('JPY')
    expect(requestedUrl.searchParams.get('providers')).toBe('ECB')
  })

  it('expands the history window when the initial fetch is too short for MA20 preparation', async () => {
    const buildPayload = (count: number) =>
      Array.from({ length: count }, (_, index) => ({
        date: new Date(Date.UTC(2026, 0, index + 1)).toISOString().slice(0, 10),
        base: 'USD',
        quote: 'JPY',
        rate: 100 + index,
      }))

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(buildPayload(40)))
      .mockResolvedValueOnce(jsonResponse(buildPayload(55)))
    vi.stubGlobal('fetch', fetchMock)

    const { fetchRates } = await import('../src/services/frankfurter.js')
    const result = await fetchRates('USD', 'JPY', 30)

    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(result.records).toHaveLength(55)

    const firstUrl = new URL(String(fetchMock.mock.calls[0]?.[0]))
    const secondUrl = new URL(String(fetchMock.mock.calls[1]?.[0]))
    expect(firstUrl.searchParams.get('from')).not.toBe(secondUrl.searchParams.get('from'))
  })

  it('raises a data quality error when invalid rates reach the rejection threshold', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse([
        { date: '2026-04-01', base: 'USD', quote: 'JPY', rate: 150 },
        { date: '2026-04-02', base: 'USD', quote: 'JPY', rate: 149.5 },
        { date: '2026-04-03', base: 'USD', quote: 'JPY', rate: -1 },
        { date: '2026-04-04', base: 'USD', quote: 'JPY', rate: 151 },
        { date: '2026-04-05', base: 'USD', quote: 'JPY', rate: 150.2 },
        { date: '2026-04-06', base: 'USD', quote: 'JPY', rate: 149.8 },
        { date: '2026-04-07', base: 'USD', quote: 'JPY', rate: 150.1 },
        { date: '2026-04-08', base: 'USD', quote: 'JPY', rate: 149.9 },
        { date: '2026-04-09', base: 'USD', quote: 'JPY', rate: 150.4 },
        { date: '2026-04-10', base: 'USD', quote: 'JPY', rate: 150.7 },
      ]),
    )
    vi.stubGlobal('fetch', fetchMock)

    const { fetchRates } = await import('../src/services/frankfurter.js')

    await expect(fetchRates('USD', 'JPY', 10)).rejects.toMatchObject({
      code: 'DATA_QUALITY_ERROR',
    })
  })

  it('maps non-ok upstream responses to ConnectionError', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(jsonResponse({ message: 'bad gateway' }, { status: 502 }))
    vi.stubGlobal('fetch', fetchMock)

    const { fetchRates } = await import('../src/services/frankfurter.js')

    await expect(fetchRates('USD', 'JPY', 5)).rejects.toMatchObject({
      code: 'CONNECTION_ERROR',
    })
  })

  it('reuses cached currencies and falls back to stale cache when a refresh fails', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse([
          { iso_code: 'EUR', name: 'Euro' },
          { iso_code: 'USD', name: 'US Dollar' },
        ]),
      )
      .mockRejectedValueOnce(new Error('offline'))
    vi.stubGlobal('fetch', fetchMock)

    const { fetchCurrencies } = await import('../src/services/frankfurter.js')

    const first = await fetchCurrencies()
    const second = await fetchCurrencies()
    const refreshed = await fetchCurrencies(true)

    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(first).toEqual({
      currencies: [
        { code: 'EUR', name: 'Euro' },
        { code: 'USD', name: 'US Dollar' },
      ],
      fetchedAt: first.fetchedAt,
      stale: false,
    })
    expect(second).toEqual(first)
    expect(refreshed).toEqual({
      currencies: first.currencies,
      fetchedAt: first.fetchedAt,
      stale: true,
    })
  })
})
