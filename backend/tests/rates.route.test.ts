import type { FastifyInstance } from 'fastify'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ConnectionError, DataQualityError } from '../src/errors.js'

const { fetchCurrenciesMock, fetchRatesMock, generateAnalysisMock } = vi.hoisted(() => ({
  fetchCurrenciesMock: vi.fn(),
  fetchRatesMock: vi.fn(),
  generateAnalysisMock: vi.fn(),
}))

vi.mock('../src/services/frankfurter.js', () => ({
  fetchCurrencies: fetchCurrenciesMock,
  fetchRates: fetchRatesMock,
}))

vi.mock('../src/services/ai.js', () => ({
  generateAnalysis: generateAnalysisMock,
}))

import { buildServer } from '../src/index.js'

function buildHistory(count: number, startRate = 100) {
  return Array.from({ length: count }, (_, index) => ({
    date: new Date(Date.UTC(2026, 0, index + 1)).toISOString().slice(0, 10),
    rate: startRate + index,
  }))
}

describe('GET /api/rates', () => {
  let server: FastifyInstance

  beforeEach(async () => {
    vi.clearAllMocks()
    fetchCurrenciesMock.mockResolvedValue({
      currencies: [
        { code: 'USD', name: 'US Dollar' },
        { code: 'JPY', name: 'Japanese Yen' },
        { code: 'EUR', name: 'Euro' },
      ],
      fetchedAt: '2026-04-14T02:00:00.000Z',
      stale: false,
    })
    generateAnalysisMock.mockResolvedValue({
      analysis: null,
      warningCode: 'AI_NOT_CONFIGURED',
    })
    server = await buildServer()
  })

  afterEach(async () => {
    await server.close()
  })

  it('returns normalized query data, moving averages, and warnings', async () => {
    fetchRatesMock.mockResolvedValue({
      records: buildHistory(6, 150.1),
      diagnostics: {
        dateOrderAnomaly: false,
        invalidRatesExcluded: 1,
      },
      excludedCount: 1,
      source: 'Frankfurter API (ECB)',
    })

    const response = await server.inject({
      method: 'GET',
      url: '/api/rates?base=usd&target=jpy&count=6',
    })

    expect(response.statusCode).toBe(200)

    const payload = response.json()
    expect(payload.query.base).toBe('USD')
    expect(payload.query.target).toBe('JPY')
    expect(payload.query.count).toBe(6)
    expect(payload.data[0].ma5).toBeNull()
    expect(payload.data[4].ma5).toBe(152.1)
    expect(payload.data[5].ma5).toBe(153.1)
    expect(payload.data[5].ma20).toBeNull()
    expect(payload.quality.warnings.map((warning: { code: string }) => warning.code)).toEqual(
      expect.arrayContaining([
        'INVALID_RATES_EXCLUDED',
        'MA20_UNAVAILABLE',
        'AI_NOT_CONFIGURED',
      ]),
    )
    expect(generateAnalysisMock).toHaveBeenCalledOnce()
  })

  it('computes MA20 on full history before returning the latest 30 records', async () => {
    fetchRatesMock.mockResolvedValue({
      records: buildHistory(55, 100),
      diagnostics: {
        dateOrderAnomaly: false,
        invalidRatesExcluded: 0,
      },
      excludedCount: 0,
      source: 'Frankfurter API (ECB)',
    })

    const response = await server.inject({
      method: 'GET',
      url: '/api/rates?base=USD&target=JPY&count=30',
    })

    expect(response.statusCode).toBe(200)

    const payload = response.json()
    expect(payload.data).toHaveLength(30)
    expect(payload.data[0].date).toBe('2026-01-26')
    expect(payload.data[0].ma20).toBe(115.5)
    expect(payload.data.every((record: { ma20: number | null }) => record.ma20 !== null)).toBe(true)
    expect(payload.quality.ma20Available).toBe(true)
    expect(payload.quality.warnings.map((warning: { code: string }) => warning.code)).not.toContain(
      'MA20_UNAVAILABLE',
    )
  })

  it('marks MA20 unavailable only when the fetched history is truly insufficient', async () => {
    fetchRatesMock.mockResolvedValue({
      records: buildHistory(12, 200),
      diagnostics: {
        dateOrderAnomaly: false,
        invalidRatesExcluded: 0,
      },
      excludedCount: 0,
      source: 'Frankfurter API (ECB)',
    })

    const response = await server.inject({
      method: 'GET',
      url: '/api/rates?base=USD&target=JPY',
    })

    expect(response.statusCode).toBe(200)

    const payload = response.json()
    expect(payload.data).toHaveLength(12)
    expect(payload.data.some((record: { ma5: number | null }) => record.ma5 !== null)).toBe(true)
    expect(payload.data.every((record: { ma20: number | null }) => record.ma20 === null)).toBe(true)
    expect(payload.quality.ma5Available).toBe(true)
    expect(payload.quality.ma20Available).toBe(false)
    expect(payload.quality.warnings.map((warning: { code: string }) => warning.code)).toContain(
      'MA20_UNAVAILABLE',
    )
    expect(payload.quality.warnings.map((warning: { code: string }) => warning.code)).not.toContain(
      'MA5_UNAVAILABLE',
    )
  })

  it('rejects unsupported currencies with an explicit TWD message', async () => {
    const response = await server.inject({
      method: 'GET',
      url: '/api/rates?base=TWD&target=JPY',
    })

    expect(response.statusCode).toBe(400)
    expect(response.json()).toMatchObject({
      error: 'UNSUPPORTED_CURRENCY',
      message: 'Frankfurter/ECB 不支援幣別 TWD。請改查其他幣別對。',
    })
    expect(fetchRatesMock).not.toHaveBeenCalled()
  })

  it('returns validation errors before calling upstream services', async () => {
    const response = await server.inject({
      method: 'GET',
      url: '/api/rates?target=JPY',
    })

    expect(response.statusCode).toBe(400)
    expect(response.json()).toMatchObject({
      error: 'VALIDATION_ERROR',
      message: 'base 與 target 為必填欄位。',
    })
    expect(fetchCurrenciesMock).not.toHaveBeenCalled()
  })

  it('maps data quality failures to 422 responses', async () => {
    fetchRatesMock.mockRejectedValue(new DataQualityError('資料品質不足，無法產生可信結果。'))

    const response = await server.inject({
      method: 'GET',
      url: '/api/rates?base=USD&target=JPY',
    })

    expect(response.statusCode).toBe(422)
    expect(response.json()).toMatchObject({
      error: 'DATA_QUALITY_ERROR',
      message: '資料品質不足，無法產生可信結果。',
    })
  })

  it('maps connection failures to 502 responses', async () => {
    fetchRatesMock.mockRejectedValue(new ConnectionError())

    const response = await server.inject({
      method: 'GET',
      url: '/api/rates?base=USD&target=JPY',
    })

    expect(response.statusCode).toBe(502)
    expect(response.json()).toMatchObject({
      error: 'CONNECTION_ERROR',
      message: '無法連線至資料來源（Frankfurter API），請稍後再試。',
    })
  })
})
