import Anthropic from '@anthropic-ai/sdk'
import type { DataQuality, RateRecord, WarningCode } from '../../../shared/types/index.js'

interface AnalysisResult {
  analysis: string | null
  warningCode?: WarningCode
}

function buildPrompt(records: RateRecord[], quality: DataQuality): string {
  const payload = records.map(({ date, rate, ma5, ma20 }) => ({
    date,
    rate,
    ma5,
    ma20,
  }))

  return [
    '請僅根據以下 JSON 資料，用繁體中文輸出 3 到 5 句分析。',
    '限制：不可預測、不可提供換匯建議、不可加入主觀推薦、至少引用 2 個具體數字。',
    quality.recordCount < 20 ? '請明確說明 MA20 依據不足。' : '若均線可計算，可描述均線關係。',
    JSON.stringify(payload),
  ].join('\n')
}

export async function generateAnalysis(
  records: RateRecord[],
  quality: DataQuality,
  apiKey?: string,
): Promise<AnalysisResult> {
  if (!apiKey) {
    return { analysis: null, warningCode: 'AI_NOT_CONFIGURED' }
  }

  if (quality.recordCount < 10) {
    return { analysis: null, warningCode: 'AI_BASIS_INSUFFICIENT' }
  }

  try {
    const client = new Anthropic({ apiKey })
    const response = await client.messages.create({
      model: 'claude-sonnet-4-5',
      max_tokens: 240,
      system:
        '你是匯率資料解讀助手。只能描述已提供的數據事實，不得預測、不得提供投資或換匯建議。',
      messages: [{ role: 'user', content: buildPrompt(records, quality) }],
    })

    type TextContentBlock = Extract<(typeof response.content)[number], { type: 'text' }>
    const text = response.content
      .filter((item): item is TextContentBlock => item.type === 'text')
      .map((item) => item.text.trim())
      .filter(Boolean)
      .join('\n')

    return { analysis: text || null }
  } catch {
    return { analysis: null }
  }
}
