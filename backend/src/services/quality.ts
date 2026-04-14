import type { DataQuality, RateRecord, Warning, WarningCode } from '../../../shared/types/index.js'
import type { FetcherDiagnostics } from '../types/fetcher.js'

function createWarning(code: WarningCode, details?: Record<string, number>): Warning {
  switch (code) {
    case 'INSUFFICIENT_DATA':
      return {
        code,
        message: `實際取得 ${details?.recordCount ?? 0} 筆資料，少於請求的 ${details?.requestedCount ?? 30} 筆。`,
      }
    case 'MA5_UNAVAILABLE':
      return { code, message: '資料不足 5 筆，MA5 無法計算。' }
    case 'MA20_UNAVAILABLE':
      return { code, message: '資料不足 20 筆，MA20 無法計算。' }
    case 'DATE_ORDER_ANOMALY':
      return { code, message: '資料來源回傳順序異常，系統已自動修正排序。' }
    case 'DATE_GAP_DETECTED':
      return { code, message: '資料日期存在超過 7 天的缺口，請留意資料連續性。' }
    case 'INVALID_RATES_EXCLUDED':
      return {
        code,
        message: `已排除 ${details?.excludedCount ?? 0} 筆異常匯率資料。`,
      }
    case 'AI_BASIS_INSUFFICIENT':
      return { code, message: '資料筆數不足，AI 分析依據不足。' }
    case 'AI_NOT_CONFIGURED':
      return { code, message: 'AI 未設定，僅顯示匯率與資料品質結果。' }
  }
}

function diffDays(left: string, right: string): number {
  const leftDate = new Date(`${left}T00:00:00Z`)
  const rightDate = new Date(`${right}T00:00:00Z`)
  return Math.round((rightDate.getTime() - leftDate.getTime()) / 86_400_000)
}

export function buildQuality(
  records: RateRecord[],
  diagnostics: FetcherDiagnostics,
  requestedCount: number,
  source: string,
  extraCodes: WarningCode[] = [],
): DataQuality {
  const warnings: Warning[] = []

  if (records.length < requestedCount) {
    warnings.push(createWarning('INSUFFICIENT_DATA', { recordCount: records.length, requestedCount }))
  }

  if (records.length < 5) {
    warnings.push(createWarning('MA5_UNAVAILABLE'))
  }

  if (records.length < 20) {
    warnings.push(createWarning('MA20_UNAVAILABLE'))
  }

  if (diagnostics.dateOrderAnomaly) {
    warnings.push(createWarning('DATE_ORDER_ANOMALY'))
  }

  if (diagnostics.invalidRatesExcluded > 0) {
    warnings.push(createWarning('INVALID_RATES_EXCLUDED', { excludedCount: diagnostics.invalidRatesExcluded }))
  }

  const gapDates: string[] = []
  for (let index = 1; index < records.length; index += 1) {
    if (diffDays(records[index - 1].date, records[index].date) > 7) {
      gapDates.push(records[index].date)
    }
  }

  if (gapDates.length > 0) {
    warnings.push(createWarning('DATE_GAP_DETECTED'))
  }

  for (const code of extraCodes) {
    warnings.push(createWarning(code))
  }

  return {
    recordCount: records.length,
    requestedCount,
    dateRange: {
      from: records[0]?.date ?? '',
      to: records.at(-1)?.date ?? '',
    },
    gapDates,
    ma5Available: records.length >= 5,
    ma20Available: records.length >= 20,
    source,
    warnings,
  }
}
