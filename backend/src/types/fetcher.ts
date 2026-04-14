export interface FetcherDiagnostics {
  dateOrderAnomaly: boolean
  invalidRatesExcluded: number
}

export interface FetchedRatePoint {
  date: string
  rate: number
}

export interface FetcherResult {
  records: FetchedRatePoint[]
  diagnostics: FetcherDiagnostics
  excludedCount: number
  source: string
}
