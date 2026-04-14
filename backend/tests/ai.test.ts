import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DataQuality, RateRecord } from '../../shared/types/index.js'

const { createMessageMock } = vi.hoisted(() => ({
  createMessageMock: vi.fn(),
}))

vi.mock('@anthropic-ai/sdk', () => ({
  default: class Anthropic {
    messages = {
      create: createMessageMock,
    }
  },
}))

import { generateAnalysis } from '../src/services/ai.js'

function buildRecords(count: number): RateRecord[] {
  return Array.from({ length: count }, (_, index) => ({
    date: `2026-04-${String(index + 1).padStart(2, '0')}`,
    rate: 150 + index,
    ma5: index >= 4 ? 148 + index : null,
    ma20: index >= 19 ? 140 + index : null,
  }))
}

function buildQuality(recordCount: number): DataQuality {
  const records = buildRecords(recordCount)
  return {
    recordCount,
    requestedCount: 30,
    dateRange: {
      from: records[0]?.date ?? '',
      to: records.at(-1)?.date ?? '',
    },
    gapDates: [],
    ma5Available: recordCount >= 5,
    ma20Available: recordCount >= 20,
    source: 'Frankfurter API (ECB)',
    warnings: [],
  }
}

describe('generateAnalysis', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('returns AI_NOT_CONFIGURED when no API key is present', async () => {
    const result = await generateAnalysis(buildRecords(20), buildQuality(20))

    expect(result).toEqual({
      analysis: null,
      warningCode: 'AI_NOT_CONFIGURED',
    })
    expect(createMessageMock).not.toHaveBeenCalled()
  })

  it('returns AI_BASIS_INSUFFICIENT when there are fewer than 10 records', async () => {
    const result = await generateAnalysis(buildRecords(9), buildQuality(9), 'test-key')

    expect(result).toEqual({
      analysis: null,
      warningCode: 'AI_BASIS_INSUFFICIENT',
    })
    expect(createMessageMock).not.toHaveBeenCalled()
  })

  it('adds guardrails and MA20 insufficiency guidance for 10-19 records', async () => {
    createMessageMock.mockResolvedValue({
      content: [{ type: 'text', text: '最近 12 筆資料顯示匯率穩步走升。' }],
    })

    const result = await generateAnalysis(buildRecords(12), buildQuality(12), 'test-key')

    expect(result).toEqual({
      analysis: '最近 12 筆資料顯示匯率穩步走升。',
    })
    expect(createMessageMock).toHaveBeenCalledOnce()

    const request = createMessageMock.mock.calls[0]?.[0]
    expect(request.system).toContain('不得預測')
    expect(request.messages[0].content).toContain('不可預測')
    expect(request.messages[0].content).toContain('至少引用 2 個具體數字')
    expect(request.messages[0].content).toContain('MA20 依據不足')
  })

  it('fails open when the AI provider throws', async () => {
    createMessageMock.mockRejectedValue(new Error('provider unavailable'))

    const result = await generateAnalysis(buildRecords(20), buildQuality(20), 'test-key')

    expect(result).toEqual({
      analysis: null,
    })
  })
})
