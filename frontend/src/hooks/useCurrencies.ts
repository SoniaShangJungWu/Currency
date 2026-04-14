import { useEffect, useState } from 'react'
import { apiClient, toApiError } from '../api/client'
import type { ApiErrorResponse, SupportedCurrenciesResult } from '../types'

let currenciesCache: SupportedCurrenciesResult | null = null

export function useCurrencies() {
  const [data, setData] = useState<SupportedCurrenciesResult | null>(currenciesCache)
  const [loading, setLoading] = useState(!currenciesCache)
  const [error, setError] = useState<ApiErrorResponse | null>(null)

  useEffect(() => {
    if (currenciesCache) {
      setLoading(false)
      return
    }

    let cancelled = false

    apiClient
      .get<SupportedCurrenciesResult>('/currencies')
      .then((response) => {
        if (cancelled) {
          return
        }
        currenciesCache = response.data
        setData(response.data)
        setError(null)
      })
      .catch((reason) => {
        if (!cancelled) {
          setError(toApiError(reason))
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false)
        }
      })

    return () => {
      cancelled = true
    }
  }, [])

  return {
    currencies: data?.currencies ?? [],
    stale: data?.stale ?? false,
    fetchedAt: data?.fetchedAt ?? null,
    loading,
    error,
  }
}
