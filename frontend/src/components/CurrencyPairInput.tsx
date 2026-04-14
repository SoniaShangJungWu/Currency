import { useEffect, useState, type FormEvent } from 'react'
import type { SupportedCurrency } from '../types'

interface CurrencyPairInputProps {
  currencies: SupportedCurrency[]
  initialBase: string
  initialTarget: string
  loading: boolean
  onSubmit: (pair: { base: string; target: string; count: number }) => void
}

export function CurrencyPairInput({
  currencies,
  initialBase,
  initialTarget,
  loading,
  onSubmit,
}: CurrencyPairInputProps) {
  const supportedCodes = new Set(currencies.map((currency) => currency.code))
  const [base, setBase] = useState(initialBase)
  const [target, setTarget] = useState(initialTarget)
  const [message, setMessage] = useState<string | null>(null)

  useEffect(() => {
    setBase(initialBase)
    setTarget(initialTarget)
  }, [initialBase, initialTarget])

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (base === target) {
      setMessage('base 與 target 不可相同。')
      return
    }

    if (supportedCodes.size > 0 && (!supportedCodes.has(base) || !supportedCodes.has(target))) {
      setMessage('請從支援的 Frankfurter/ECB 幣別清單中選擇查詢幣別。')
      return
    }

    setMessage(null)
    onSubmit({ base, target, count: 30 })
  }

  return (
    <form className="pair-panel" onSubmit={handleSubmit}>
      <div className="pair-topline">
        <span className="eyebrow">ECB reference flow</span>
        <span className="panel-hint">固定查最近 30 筆有效日期</span>
      </div>
      <p className="pair-caption">請直接從幣別名稱選擇。</p>
      <p className="pair-notice">注意：僅包含 ECB 支援幣別，不包含台幣（TWD）。</p>

      <div className="pair-select-grid">
        <label>
          基準貨幣
          <select value={base} onChange={(event) => setBase(event.target.value)}>
            {currencies.map((currency) => (
              <option key={currency.code} value={currency.code}>
                {currency.name} ({currency.code})
              </option>
            ))}
          </select>
        </label>

        <label>
          目標貨幣
          <select value={target} onChange={(event) => setTarget(event.target.value)}>
            {currencies.map((currency) => (
              <option key={currency.code} value={currency.code}>
                {currency.name} ({currency.code})
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="pair-actions">
        <button className="primary-button" type="submit" disabled={loading || currencies.length === 0}>
          {loading ? '查詢中...' : '查詢匯率'}
        </button>
        {message ? <p className="field-message">{message}</p> : null}
      </div>
    </form>
  )
}
