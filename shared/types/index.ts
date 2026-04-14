export type WarningCode =
  | 'INSUFFICIENT_DATA'
  | 'MA5_UNAVAILABLE'
  | 'MA20_UNAVAILABLE'
  | 'DATE_ORDER_ANOMALY'
  | 'DATE_GAP_DETECTED'
  | 'INVALID_RATES_EXCLUDED'
  | 'AI_BASIS_INSUFFICIENT'
  | 'AI_NOT_CONFIGURED'

export type ApiErrorCode =
  | 'VALIDATION_ERROR'
  | 'UNSUPPORTED_CURRENCY'
  | 'DATA_QUALITY_ERROR'
  | 'CONNECTION_ERROR'

export interface Warning {
  code: WarningCode
  message: string
}

export interface RateRecord {
  date: string
  rate: number
  ma5: number | null
  ma20: number | null
}

export interface RateQuery {
  base: string
  target: string
  count?: number
}

export interface DataQuality {
  recordCount: number
  requestedCount: number
  dateRange: {
    from: string
    to: string
  }
  gapDates: string[]
  ma5Available: boolean
  ma20Available: boolean
  source: string
  warnings: Warning[]
}

export interface RateQueryResult {
  query: {
    base: string
    target: string
    count: number
    requestedAt: string
  }
  data: RateRecord[]
  quality: DataQuality
  analysis: string | null
}

export interface ApiErrorResponse {
  error: ApiErrorCode
  message: string
  details?: unknown
}

export interface SupportedCurrency {
  code: string
  name: string
}

export interface SupportedCurrenciesResult {
  currencies: SupportedCurrency[]
  fetchedAt: string
  stale: boolean
}
