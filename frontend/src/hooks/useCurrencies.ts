import { useEffect, useState } from 'react'
import { apiClient, toApiError } from '../api/client'
import type { ApiErrorResponse, SupportedCurrenciesResult } from '../types'

let currenciesCache: SupportedCurrenciesResult | null = null

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms)
  })
}

export function useCurrencies() {
  const [data, setData] = useState<SupportedCurrenciesResult | null>(currenciesCache)
  const [loading, setLoading] = useState(!currenciesCache)
  const [error, setError] = useState<ApiErrorResponse | null>(null)

  useEffect(() => {
    if (currenciesCache) {
      setLoading(false)
      return
    }

    const controller = new AbortController()

    const loadCurrencies = async () => {
      let lastError: unknown

      for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
          const response = await apiClient.get<SupportedCurrenciesResult>('/currencies', {
            signal: controller.signal,
          })

          currenciesCache = response.data
          setData(response.data)
          setError(null)
          return
        } catch (reason) {
          if (controller.signal.aborted) {
            return
          }

          lastError = reason
          if (attempt === 0) {
            await wait(250)
          }
        }
      }

      if (!controller.signal.aborted) {
        setError(toApiError(lastError))
      }
    }

    loadCurrencies().finally(() => {
      if (!controller.signal.aborted) {
        setLoading(false)
      }
    })

    return () => {
      controller.abort()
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
