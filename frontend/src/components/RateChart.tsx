import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import type { RateRecord } from '../types'

interface RateChartProps {
  data: RateRecord[]
}

export function RateChart({ data }: RateChartProps) {
  if (data.length === 0) {
    return (
      <section className="chart-card is-empty">
        <div className="section-heading">
          <span className="eyebrow">Trend view</span>
          <h2>匯率走勢</h2>
        </div>
        <p>尚無資料，請先查詢一組支援的幣別對。</p>
      </section>
    )
  }

  return (
    <section className="chart-card">
      <div className="section-heading">
        <span className="eyebrow">Trend view</span>
        <h2>匯率走勢</h2>
      </div>
      <div className="chart-shell">
        <ResponsiveContainer width="100%" height={340}>
          <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
            <CartesianGrid stroke="rgba(82, 86, 102, 0.18)" strokeDasharray="3 3" />
            <XAxis dataKey="date" tick={{ fill: '#8d95ad', fontSize: 12 }} />
            <YAxis tick={{ fill: '#8d95ad', fontSize: 12 }} domain={['auto', 'auto']} />
            <Tooltip />
            <Legend />
            <Line type="monotone" dataKey="rate" stroke="#1d4ed8" strokeWidth={3} dot={false} name="Rate" />
            <Line
              type="monotone"
              dataKey="ma5"
              stroke="#ea580c"
              strokeWidth={2}
              strokeDasharray="5 4"
              dot={false}
              connectNulls={false}
              name="MA5"
            />
            <Line
              type="monotone"
              dataKey="ma20"
              stroke="#059669"
              strokeWidth={2}
              strokeDasharray="5 4"
              dot={false}
              connectNulls={false}
              name="MA20"
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </section>
  )
}
