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
      records: [
        { date: '2026-04-01', rate: 150.1 },
        { date: '2026-04-02', rate: 151.1 },
        { date: '2026-04-03', rate: 152.1 },
        { date: '2026-04-04', rate: 153.1 },
        { date: '2026-04-05', rate: 154.1 },
        { date: '2026-04-06', rate: 155.1 },
      ],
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
