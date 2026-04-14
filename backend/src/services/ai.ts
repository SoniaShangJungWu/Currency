import OpenAI from 'openai'
import type { DataQuality, RateRecord, WarningCode } from '../../../shared/types/index.js'

interface AnalysisResult {
  analysis: string | null
  warningCode?: WarningCode
}

const DEFAULT_OLLAMA_BASE_URL = 'http://127.0.0.1:11434/v1'
const DEFAULT_OLLAMA_MODEL = 'llama3.2:3b'
const FALLBACK_API_KEY = 'ollama'

function buildPrompt(records: RateRecord[], quality: DataQuality): string {
  const payload = records.map(({ date, rate, ma5, ma20 }) => ({
    date,
    rate,
    ma5,
    ma20,
  }))

  return [
    '你是匯率資料解讀助手。只能描述已提供的數據事實，不得預測、不得提供投資或換匯建議。',
    '請僅根據以下 JSON 資料，用繁體中文輸出 3 到 5 句分析。',
    '限制：不可預測、不可提供換匯建議、不可加入主觀推薦、至少引用 2 個具體數字。',
    quality.recordCount < 20 ? '請明確說明 MA20 依據不足。' : '若均線可計算，可描述均線關係。',
    JSON.stringify(payload),
  ].join('\n')
}

function getBaseUrl(): string {
  return process.env.OLLAMA_BASE_URL?.trim() || DEFAULT_OLLAMA_BASE_URL
}

function getModel(): string {
  return process.env.OLLAMA_MODEL?.trim() || DEFAULT_OLLAMA_MODEL
}

function isOllamaEnabled(): boolean {
  return process.env.OLLAMA_ENABLED?.trim().toLowerCase() !== 'false'
}

function extractText(content: string | Array<{ type?: string; text?: string }> | null | undefined): string {
  if (typeof content === 'string') {
    return content.trim()
  }

  if (!Array.isArray(content)) {
    return ''
  }

  return content
    .map((part) => (part.type === 'text' ? part.text?.trim() ?? '' : ''))
    .filter(Boolean)
    .join('\n')
}

export async function generateAnalysis(records: RateRecord[], quality: DataQuality): Promise<AnalysisResult> {
  if (!isOllamaEnabled()) {
    return { analysis: null, warningCode: 'AI_NOT_CONFIGURED' }
  }

  if (quality.recordCount < 10) {
    return { analysis: null, warningCode: 'AI_BASIS_INSUFFICIENT' }
  }

  try {
    const client = new OpenAI({
      apiKey: process.env.OLLAMA_API_KEY?.trim() || FALLBACK_API_KEY,
      baseURL: getBaseUrl(),
    })
    const response = await client.chat.completions.create({
      model: getModel(),
      messages: [
        {
          role: 'system',
          content: '你是匯率資料解讀助手。只能描述已提供的數據事實，不得預測、不得提供投資或換匯建議。',
        },
        {
          role: 'user',
          content: buildPrompt(records, quality),
        },
      ],
    })

    const text = extractText(response.choices[0]?.message?.content)
    return { analysis: text || null }
  } catch {
    return { analysis: null }
  }
}
