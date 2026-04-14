import type { FastifyInstance } from 'fastify'
import { fetchCurrencies } from '../services/frankfurter.js'

export async function registerCurrenciesRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/currencies', async (_request, reply) => {
    const result = await fetchCurrencies()
    reply.header('Cache-Control', 'public, max-age=86400')
    reply.header('X-Data-Stale', String(result.stale))
    return result
  })
}
