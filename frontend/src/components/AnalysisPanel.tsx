import type { Warning } from '../types'

interface AnalysisPanelProps {
  analysis: string | null
  warnings: Warning[]
}

export function AnalysisPanel({ analysis, warnings }: AnalysisPanelProps) {
  const warningCodes = new Set(warnings.map((warning) => warning.code))

  let fallback = 'AI 服務暫時不可用。'
  if (warningCodes.has('AI_NOT_CONFIGURED')) {
    fallback = 'AI 未設定，目前僅顯示匯率與資料品質資訊。'
  } else if (warningCodes.has('AI_BASIS_INSUFFICIENT')) {
    fallback = 'AI 分析依據不足，目前不產生分析內容。'
  }

  return (
    <section className="analysis-panel">
      <div className="section-heading">
        <span className="eyebrow">AI status</span>
        <h2>分析說明</h2>
      </div>
      {analysis ? <p className="analysis-copy">{analysis}</p> : <p className="analysis-fallback">{fallback}</p>}
    </section>
  )
}
