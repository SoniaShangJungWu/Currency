import type { FastifyInstance } from 'fastify'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { fetchCurrenciesMock, fetchRatesMock } = vi.hoisted(() => ({
  fetchCurrenciesMock: vi.fn(),
  fetchRatesMock: vi.fn(),
}))

vi.mock('../src/services/frankfurter.js', () => ({
  fetchCurrencies: fetchCurrenciesMock,
  fetchRates: fetchRatesMock,
}))

import { buildServer } from '../src/index.js'

describe('GET /api/currencies', () => {
  let server: FastifyInstance

  beforeEach(async () => {
    vi.clearAllMocks()
    server = await buildServer()
  })

  afterEach(async () => {
    await server.close()
  })

  it('returns currencies with cache metadata headers', async () => {
    fetchCurrenciesMock.mockResolvedValue({
      currencies: [{ code: 'USD', name: 'US Dollar' }],
      fetchedAt: '2026-04-14T02:00:00.000Z',
      stale: false,
    })

    const response = await server.inject({
      method: 'GET',
      url: '/api/currencies',
    })

    expect(response.statusCode).toBe(200)
    expect(response.headers['cache-control']).toBe('public, max-age=86400')
    expect(response.headers['x-data-stale']).toBe('false')
    expect(response.json()).toEqual({
      currencies: [{ code: 'USD', name: 'US Dollar' }],
      fetchedAt: '2026-04-14T02:00:00.000Z',
      stale: false,
    })
  })

  it('surfaces stale cache state in both body and headers', async () => {
    fetchCurrenciesMock.mockResolvedValue({
      currencies: [{ code: 'EUR', name: 'Euro' }],
      fetchedAt: '2026-04-14T02:00:00.000Z',
      stale: true,
    })

    const response = await server.inject({
      method: 'GET',
      url: '/api/currencies',
    })

    expect(response.statusCode).toBe(200)
    expect(response.headers['x-data-stale']).toBe('true')
    expect(response.json().stale).toBe(true)
  })
})
