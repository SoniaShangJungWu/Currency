import { lazy, startTransition, Suspense, useDeferredValue, useEffect, useState } from 'react'
import './App.css'
import { AnalysisPanel } from './components/AnalysisPanel'
import { CurrencyPairInput } from './components/CurrencyPairInput'
import { DataQualityCard } from './components/DataQualityCard'
import { ErrorBanner } from './components/ErrorBanner'
import { useCurrencies } from './hooks/useCurrencies'
import { useRates } from './hooks/useRates'
import type { RateQuery } from './types'

const RateChart = lazy(async () => {
  const module = await import('./components/RateChart')
  return { default: module.RateChart }
})

function getInitialQuery(): Required<RateQuery> {
  const params = new URLSearchParams(window.location.search)
  const base = params.get('base')?.toUpperCase() || 'USD'
  const target = params.get('target')?.toUpperCase() || 'JPY'
  return { base, target, count: 30 }
}

function setLocationQuery(query: Required<RateQuery>) {
  const params = new URLSearchParams()
  params.set('base', query.base)
  params.set('target', query.target)
  window.history.pushState({}, '', `?${params.toString()}`)
}

function App() {
  const currenciesState = useCurrencies()
  const [query, setQuery] = useState<Required<RateQuery>>(getInitialQuery)
  const ratesState = useRates(query)
  const deferredData = useDeferredValue(ratesState.data?.data ?? [])

  useEffect(() => {
    const handlePopState = () => {
      startTransition(() => {
        setQuery(getInitialQuery())
      })
    }

    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [])

  return (
    <div className="app-shell">
      <header className="hero-shell">
        <div className="hero-copy">
          <span className="eyebrow">Currency observatory</span>
          <h1>把 ECB 的歷史匯率，整理成能看懂的走勢與品質報告。</h1>
          <p>
            以 Frankfurter v2 的 ECB 資料為基礎，固定查最近 30 筆有效日期，並揭露 MA、資料缺口、
            不足與 AI 狀態。
          </p>
        </div>
        <div className="hero-stat">
          <span>目前查詢方向</span>
          <strong>
            1 {query.base} = rate {query.target}
          </strong>
          <small>Latest 以 UTC 與 Frankfurter/ECB 最新可用交易日為準</small>
        </div>
      </header>

      <ErrorBanner error={currenciesState.error ?? ratesState.error} />

      <main className="content-grid">
        <section className="left-column">
          <CurrencyPairInput
            currencies={currenciesState.currencies}
            initialBase={query.base}
            initialTarget={query.target}
            loading={ratesState.loading}
            onSubmit={(nextQuery) => {
              startTransition(() => {
                const normalized = { ...nextQuery, count: 30 }
                setQuery(normalized)
                setLocationQuery(normalized)
              })
            }}
          />

          {currenciesState.stale ? (
            <div className="stale-banner">目前顯示的是快取幣別清單，可能不是最新資料。</div>
          ) : null}

          {ratesState.loading ? (
            <div className="skeleton-stack">
              <div className="skeleton-card" />
              <div className="skeleton-card tall" />
            </div>
          ) : (
            <Suspense
              fallback={
                <div className="skeleton-stack">
                  <div className="skeleton-card tall" />
                </div>
              }
            >
              <RateChart
                data={deferredData}
                base={ratesState.data?.query.base}
                target={ratesState.data?.query.target}
              />
            </Suspense>
          )}
        </section>

        <section className="right-column">
          {ratesState.data ? (
            <>
              <DataQualityCard
                quality={ratesState.data.quality}
                requestedAt={ratesState.data.query.requestedAt}
                base={ratesState.data.query.base}
                target={ratesState.data.query.target}
              />
              <AnalysisPanel
                analysis={ratesState.data.analysis}
                warnings={ratesState.data.quality.warnings}
              />
            </>
          ) : (
            <section className="quality-card empty-state">
              <div className="section-heading">
                <span className="eyebrow">Ready</span>
                <h2>等待查詢</h2>
              </div>
              <p>請從左側選擇幣別對。若查詢 TWD 或其他 ECB 不支援幣別，系統會顯示醒目提示。</p>
              <p>
                幣別清單載入狀態：
                {currenciesState.loading ? '讀取中' : `${currenciesState.currencies.length} 種`}
              </p>
            </section>
          )}
        </section>
      </main>
    </div>
  )
}

export default App
