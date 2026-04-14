import OpenAI from 'openai'
import type { DataQuality, RateRecord, WarningCode } from '../../../shared/types/index.js'

interface AnalysisResult {
  analysis: string | null
  warningCode?: WarningCode
}

const DEFAULT_OPENAI_MODEL = 'gpt-5.4-mini'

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

function getModel(): string {
  return process.env.OPENAI_MODEL?.trim() || DEFAULT_OPENAI_MODEL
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
    const client = new OpenAI({ apiKey })
    const response = await client.responses.create({
      model: getModel(),
      input: buildPrompt(records, quality),
    })

    const text = (response.output_text ?? '').trim()
    return { analysis: text || null }
  } catch {
    return { analysis: null }
  }
}
