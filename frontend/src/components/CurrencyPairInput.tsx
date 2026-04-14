import { useEffect, useState, type FormEvent } from 'react'
import type { SupportedCurrency } from '../types'

interface CurrencyPairInputProps {
  currencies: SupportedCurrency[]
  initialBase: string
  initialTarget: string
  loading: boolean
  onSubmit: (pair: { base: string; target: string; count: number }) => void
}

function parsePair(value: string): { base: string; target: string } | null {
  const compact = value.trim().toUpperCase()
  if (/^[A-Z]{3}\/[A-Z]{3}$/.test(compact)) {
    const [base, target] = compact.split('/')
    return { base, target }
  }

  if (/^[A-Z]{6}$/.test(compact)) {
    return {
      base: compact.slice(0, 3),
      target: compact.slice(3, 6),
    }
  }

  return null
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
  const [pairText, setPairText] = useState(`${initialBase}/${initialTarget}`)
  const [message, setMessage] = useState<string | null>(null)

  useEffect(() => {
    setBase(initialBase)
    setTarget(initialTarget)
    setPairText(`${initialBase}/${initialTarget}`)
  }, [initialBase, initialTarget])

  const applyPairText = () => {
    const parsed = parsePair(pairText)
    if (!parsed) {
      setMessage('請輸入像 USD/JPY 或 USDJPY 的幣別對格式。')
      return
    }

    if (
      supportedCodes.size > 0 &&
      (!supportedCodes.has(parsed.base) || !supportedCodes.has(parsed.target))
    ) {
      setMessage('目前僅支援 Frankfurter/ECB 幣別清單；TWD 也不在支援範圍內。')
      return
    }

    setBase(parsed.base)
    setTarget(parsed.target)
    setPairText(`${parsed.base}/${parsed.target}`)
    setMessage(null)
  }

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

      <div className="pair-quick-input">
        <label htmlFor="pairText">快速輸入</label>
        <div className="pair-quick-row">
          <input
            id="pairText"
            value={pairText}
            onChange={(event) => setPairText(event.target.value)}
            onBlur={applyPairText}
            placeholder="USD/JPY"
          />
          <button className="ghost-button" type="button" onClick={applyPairText}>
            套用
          </button>
        </div>
      </div>

      <div className="pair-select-grid">
        <label>
          Base
          <select value={base} onChange={(event) => setBase(event.target.value)}>
            {currencies.map((currency) => (
              <option key={currency.code} value={currency.code}>
                {currency.code} · {currency.name}
              </option>
            ))}
          </select>
        </label>

        <label>
          Target
          <select value={target} onChange={(event) => setTarget(event.target.value)}>
            {currencies.map((currency) => (
              <option key={currency.code} value={currency.code}>
                {currency.code} · {currency.name}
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
