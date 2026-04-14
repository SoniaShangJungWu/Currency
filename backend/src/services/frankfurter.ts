import type { SupportedCurrenciesResult } from '../../../shared/types/index.js'
import { ConnectionError, DataQualityError } from '../errors.js'
import type { FetcherResult, FetchedRatePoint } from '../types/fetcher.js'

interface FrankfurterRate {
  date: string
  base: string
  quote: string
  rate: number
}

interface FrankfurterCurrency {
  iso_code: string
  name: string
}

const DEFAULT_BASE_URL = 'https://api.frankfurter.dev/v2'
const SOURCE = 'Frankfurter API (ECB)'
const PROVIDER = 'ECB'
const DAY_IN_MS = 86_400_000
const CURRENCY_CACHE_TTL_MS = 24 * 60 * 60 * 1000
const LONGEST_MA_WINDOW = 20
const MIN_HISTORY_DAYS_BACK = 60
const MAX_HISTORY_DAYS_BACK = 365
const HISTORY_BUFFER_DAYS = 30

let currenciesCache:
  | {
      currencies: SupportedCurrenciesResult['currencies']
      fetchedAt: string
      fetchedAtMs: number
    }
  | null = null

function getBaseUrl(): string {
  return process.env.FRANKFURTER_BASE_URL?.trim() || DEFAULT_BASE_URL
}

function createApiUrl(pathname: string): URL {
  const normalizedBase = `${getBaseUrl().replace(/\/+$/, '')}/`
  return new URL(pathname.replace(/^\/+/, ''), normalizedBase)
}

function getTimeoutMs(): number {
  const parsed = Number(process.env.REQUEST_TIMEOUT_MS)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 10_000
}

function toIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10)
}

function getDateWindow(daysBack: number): { from: string; to: string } {
  const now = new Date()
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
  const start = new Date(end.getTime() - daysBack * DAY_IN_MS)

  return {
    from: toIsoDate(start),
    to: toIsoDate(end),
  }
}

function getHistoryDaysBack(displayCount: number): number {
  const requiredTradingDays = displayCount + LONGEST_MA_WINDOW - 1
  const estimatedCalendarDays = Math.ceil((requiredTradingDays * 7) / 5)
  return Math.max(MIN_HISTORY_DAYS_BACK, estimatedCalendarDays + HISTORY_BUFFER_DAYS)
}

async function fetchJson<T>(url: URL): Promise<T> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), getTimeoutMs())

  try {
    const response = await fetch(url, { signal: controller.signal })

    if (!response.ok) {
      throw new ConnectionError('無法連線至資料來源（Frankfurter API），請稍後再試。', {
        status: response.status,
        url: url.toString(),
      })
    }

    return (await response.json()) as T
  } catch (error) {
    if (error instanceof ConnectionError) {
      throw error
    }

    throw new ConnectionError('無法連線至資料來源（Frankfurter API），請稍後再試。', {
      cause: error instanceof Error ? error.message : String(error),
      url: url.toString(),
    })
  } finally {
    clearTimeout(timeout)
  }
}

export async function fetchCurrencies(forceRefresh = false): Promise<SupportedCurrenciesResult> {
  const now = Date.now()
  if (
    !forceRefresh &&
    currenciesCache &&
    now - currenciesCache.fetchedAtMs < CURRENCY_CACHE_TTL_MS
  ) {
    return {
      currencies: currenciesCache.currencies,
      fetchedAt: currenciesCache.fetchedAt,
      stale: false,
    }
  }

  const url = createApiUrl('/currencies')
  url.searchParams.set('providers', PROVIDER)

  try {
    const payload = await fetchJson<FrankfurterCurrency[]>(url)
    const currencies = payload
      .map((item) => ({ code: item.iso_code, name: item.name }))
      .sort((left, right) => left.code.localeCompare(right.code))
    const fetchedAt = new Date().toISOString()

    currenciesCache = {
      currencies,
      fetchedAt,
      fetchedAtMs: now,
    }

    return {
      currencies,
      fetchedAt,
      stale: false,
    }
  } catch (error) {
    if (currenciesCache) {
      return {
        currencies: currenciesCache.currencies,
        fetchedAt: currenciesCache.fetchedAt,
        stale: true,
      }
    }
    throw error
  }
}

function validateAndSortRates(records: FrankfurterRate[]): FetcherResult {
  const originalDates = records.map((record) => record.date)
  const sorted = [...records].sort((left, right) => left.date.localeCompare(right.date))
  const sortedDates = sorted.map((record) => record.date)

  let invalidRatesExcluded = 0
  const validRecords: FetchedRatePoint[] = []
  for (const record of sorted) {
    if (Number.isFinite(record.rate) && record.rate > 0) {
      validRecords.push({ date: record.date, rate: Number(record.rate.toFixed(6)) })
    } else {
      invalidRatesExcluded += 1
    }
  }

  if (records.length > 0 && invalidRatesExcluded / records.length >= 0.1) {
    throw new DataQualityError('資料品質不足，無法產生可信結果。', {
      invalidRatesExcluded,
      total: records.length,
    })
  }

  if (validRecords.length === 0) {
    throw new DataQualityError('查無可用匯率資料。')
  }

  return {
    records: validRecords,
    diagnostics: {
      dateOrderAnomaly: originalDates.join('|') !== sortedDates.join('|'),
      invalidRatesExcluded,
    },
    excludedCount: invalidRatesExcluded,
    source: SOURCE,
  }
}

async function fetchRatesForWindow(base: string, target: string, daysBack: number): Promise<FetcherResult> {
  const { from, to } = getDateWindow(daysBack)
  const url = createApiUrl('/rates')
  url.searchParams.set('base', base)
  url.searchParams.set('quotes', target)
  url.searchParams.set('from', from)
  url.searchParams.set('to', to)
  url.searchParams.set('providers', PROVIDER)

  const payload = await fetchJson<FrankfurterRate[]>(url)
  return validateAndSortRates(payload)
}

export async function fetchRates(base: string, target: string, count: number): Promise<FetcherResult> {
  const minimumHistoryCount = count + LONGEST_MA_WINDOW - 1
  const primary = await fetchRatesForWindow(base, target, getHistoryDaysBack(count))

  if (primary.records.length >= minimumHistoryCount) {
    return primary
  }

  try {
    const expanded = await fetchRatesForWindow(base, target, MAX_HISTORY_DAYS_BACK)
    return expanded.records.length > primary.records.length ? expanded : primary
  } catch {
    return primary
  }
}
