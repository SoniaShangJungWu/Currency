import type { FastifyInstance } from 'fastify'
import type { RateRecord, WarningCode } from '../../../shared/types/index.js'
import { UnsupportedCurrencyError, ValidationError } from '../errors.js'
import { generateAnalysis } from '../services/ai.js'
import { fetchCurrencies, fetchRates } from '../services/frankfurter.js'
import { calculateMA } from '../services/ma.js'
import { buildQuality } from '../services/quality.js'

function normalizeCurrency(input: unknown): string {
  return typeof input === 'string' ? input.trim().toUpperCase() : ''
}

function parseCount(input: unknown): number {
  if (input === undefined) {
    return 30
  }

  const count = Number(input)
  if (!Number.isInteger(count) || count < 1 || count > 30) {
    throw new ValidationError('count 必須是 1 到 30 之間的整數。')
  }
  return count
}

export async function registerRatesRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/rates', async (request) => {
    const query = request.query as Record<string, unknown>
    const base = normalizeCurrency(query.base)
    const target = normalizeCurrency(query.target)
    const count = parseCount(query.count)

    if (!base || !target) {
      throw new ValidationError('base 與 target 為必填欄位。')
    }

    if (!/^[A-Z]{3}$/.test(base) || !/^[A-Z]{3}$/.test(target)) {
      throw new ValidationError('base 與 target 必須是 3 碼大寫 ISO 4217 幣別代碼。')
    }

    if (base === target) {
      throw new ValidationError('base 與 target 不可相同。')
    }

    const supported = await fetchCurrencies()
    const supportedCodes = new Set(supported.currencies.map((currency) => currency.code))

    if (!supportedCodes.has(base)) {
      throw new UnsupportedCurrencyError(base)
    }

    if (!supportedCodes.has(target)) {
      throw new UnsupportedCurrencyError(target)
    }

    const requestedAt = new Date().toISOString()
    const fetched = await fetchRates(base, target, count)
    const history = fetched.records.map<RateRecord>((record) => ({
      date: record.date,
      rate: record.rate,
      ma5: null,
      ma20: null,
    }))

    const values = history.map((record) => record.rate)
    const ma5 = calculateMA(values, 5)
    const ma20 = calculateMA(values, 20)
    const enrichedHistory = history.map((record, index) => ({
      ...record,
      ma5: ma5[index],
      ma20: ma20[index],
    }))
    const enriched = enrichedHistory.slice(-count)

    const preAiQuality = buildQuality(enriched, fetched.diagnostics, count, fetched.source)
    const extraWarningCodes: WarningCode[] = []
    const aiResult = await generateAnalysis(enriched, preAiQuality, process.env.OPENAI_API_KEY)
    if (aiResult.warningCode) {
      extraWarningCodes.push(aiResult.warningCode)
    }

    const quality = buildQuality(enriched, fetched.diagnostics, count, fetched.source, extraWarningCodes)

    return {
      query: {
        base,
        target,
        count,
        requestedAt,
      },
      data: enriched,
      quality,
      analysis: aiResult.analysis,
    }
  })
}
