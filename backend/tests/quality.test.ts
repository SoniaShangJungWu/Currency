import { describe, expect, it } from 'vitest'
import type { RateRecord } from '../../shared/types/index.js'
import { buildQuality } from '../src/services/quality.js'

const sampleRecords = [
  { date: '2026-01-01', rate: 1, ma5: null, ma20: null },
  { date: '2026-01-03', rate: 2, ma5: null, ma20: null },
  { date: '2026-01-12', rate: 3, ma5: null, ma20: null },
] satisfies RateRecord[]

describe('buildQuality', () => {
  it('adds warnings for insufficient data and AI not configured', () => {
    const quality = buildQuality(
      sampleRecords,
      { dateOrderAnomaly: false, invalidRatesExcluded: 0 },
      30,
      'Frankfurter API (ECB)',
      ['AI_NOT_CONFIGURED'],
    )

    expect(quality.warnings.map((warning) => warning.code)).toEqual([
      'INSUFFICIENT_DATA',
      'MA5_UNAVAILABLE',
      'MA20_UNAVAILABLE',
      'DATE_GAP_DETECTED',
      'AI_NOT_CONFIGURED',
    ])
  })

  it('includes anomaly diagnostics', () => {
    const quality = buildQuality(
      sampleRecords,
      { dateOrderAnomaly: true, invalidRatesExcluded: 2 },
      3,
      'Frankfurter API (ECB)',
    )

    expect(quality.warnings.map((warning) => warning.code)).toContain('DATE_ORDER_ANOMALY')
    expect(quality.warnings.map((warning) => warning.code)).toContain('INVALID_RATES_EXCLUDED')
    expect(quality.gapDates).toEqual(['2026-01-12'])
  })
})
