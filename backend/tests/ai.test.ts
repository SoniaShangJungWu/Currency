import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DataQuality, RateRecord } from '../../shared/types/index.js'

const { createChatCompletionMock, openAiConstructorMock } = vi.hoisted(() => ({
  openAiConstructorMock: vi.fn(),
  createChatCompletionMock: vi.fn(),
}))

vi.mock('openai', () => ({
  default: class OpenAI {
    constructor(config: unknown) {
      openAiConstructorMock(config)
    }

    responses = {
      create: createChatCompletionMock,
    }

    chat = {
      completions: {
        create: createChatCompletionMock,
      },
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
    delete process.env.OLLAMA_ENABLED
    delete process.env.OLLAMA_BASE_URL
    delete process.env.OLLAMA_MODEL
    delete process.env.OLLAMA_API_KEY
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('returns AI_NOT_CONFIGURED when Ollama is explicitly disabled', async () => {
    process.env.OLLAMA_ENABLED = 'false'

    const result = await generateAnalysis(buildRecords(20), buildQuality(20))

    expect(result).toEqual({
      analysis: null,
      warningCode: 'AI_NOT_CONFIGURED',
    })
    expect(createChatCompletionMock).not.toHaveBeenCalled()
  })

  it('returns AI_BASIS_INSUFFICIENT when there are fewer than 10 records', async () => {
    const result = await generateAnalysis(buildRecords(9), buildQuality(9))

    expect(result).toEqual({
      analysis: null,
      warningCode: 'AI_BASIS_INSUFFICIENT',
    })
    expect(createChatCompletionMock).not.toHaveBeenCalled()
  })

  it('calls Ollama via the OpenAI-compatible chat completions API', async () => {
    process.env.OLLAMA_BASE_URL = 'http://127.0.0.1:11434/v1'
    process.env.OLLAMA_MODEL = 'llama3.2:3b'
    createChatCompletionMock.mockResolvedValue({
      choices: [{ message: { content: '最近 12 筆資料顯示匯率穩步走升。' } }],
    })

    const result = await generateAnalysis(buildRecords(12), buildQuality(12))

    expect(result).toEqual({
      analysis: '最近 12 筆資料顯示匯率穩步走升。',
    })
    expect(openAiConstructorMock).toHaveBeenCalledWith({
      apiKey: 'ollama',
      baseURL: 'http://127.0.0.1:11434/v1',
    })
    expect(createChatCompletionMock).toHaveBeenCalledOnce()

    const request = createChatCompletionMock.mock.calls[0]?.[0]
    expect(request.model).toBe('llama3.2:3b')
    expect(request.messages[0].content).toContain('不得預測')
    expect(request.messages[1].content).toContain('不可預測')
    expect(request.messages[1].content).toContain('至少引用 2 個具體數字')
    expect(request.messages[1].content).toContain('MA20 依據不足')
  })

  it('fails open when the AI provider throws', async () => {
    createChatCompletionMock.mockRejectedValue(new Error('provider unavailable'))

    const result = await generateAnalysis(buildRecords(20), buildQuality(20))

    expect(result).toEqual({
      analysis: null,
    })
  })
})
