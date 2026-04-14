import type { DataQuality } from '../types'

interface DataQualityCardProps {
  quality: DataQuality
  requestedAt: string
  base: string
  target: string
}

const severityClassByCode = {
  INSUFFICIENT_DATA: 'warning-item is-warning',
  MA5_UNAVAILABLE: 'warning-item is-warning',
  MA20_UNAVAILABLE: 'warning-item is-warning',
  DATE_ORDER_ANOMALY: 'warning-item is-info',
  DATE_GAP_DETECTED: 'warning-item is-warning',
  INVALID_RATES_EXCLUDED: 'warning-item is-warning',
  AI_BASIS_INSUFFICIENT: 'warning-item is-muted',
  AI_NOT_CONFIGURED: 'warning-item is-muted',
} as const

export function DataQualityCard({ quality, requestedAt, base, target }: DataQualityCardProps) {
  return (
    <section className="quality-card">
      <div className="section-heading">
        <span className="eyebrow">Data quality</span>
        <h2>資料品質報告</h2>
      </div>

      <div className="quality-grid">
        <div>
          <span>筆數</span>
          <strong>
            {quality.recordCount} / {quality.requestedCount}
          </strong>
        </div>
        <div>
          <span>日期區間</span>
          <strong>
            {quality.dateRange.from} → {quality.dateRange.to}
          </strong>
        </div>
        <div>
          <span>MA 可用性</span>
          <strong>
            MA5 {quality.ma5Available ? '可計算' : '不足'} / MA20 {quality.ma20Available ? '可計算' : '不足'}
          </strong>
        </div>
        <div>
          <span>來源與方向</span>
          <strong>
            {quality.source} · 1 {base} = rate {target}
          </strong>
        </div>
        <div>
          <span>查詢時間</span>
          <strong>{requestedAt}</strong>
        </div>
        <div>
          <span>Gap 標記</span>
          <strong>{quality.gapDates.length > 0 ? quality.gapDates.join(', ') : '無'}</strong>
        </div>
      </div>

      <div className="warning-list">
        {quality.warnings.length === 0 ? (
          <div className="warning-item is-success">目前沒有需要額外揭露的警告。</div>
        ) : (
          quality.warnings.map((warning) => (
            <div key={`${warning.code}-${warning.message}`} className={severityClassByCode[warning.code]}>
              <strong>{warning.code}</strong>
              <span>{warning.message}</span>
            </div>
          ))
        )}
      </div>
    </section>
  )
}
