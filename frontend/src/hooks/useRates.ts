import { startTransition, useEffect, useState } from 'react'
import { apiClient, toApiError } from '../api/client'
import type { ApiErrorResponse, RateQuery, RateQueryResult } from '../types'

export function useRates(query: Required<RateQuery>) {
  const [data, setData] = useState<RateQueryResult | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<ApiErrorResponse | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError(null)

    apiClient
      .get<RateQueryResult>('/rates', {
        params: query,
        signal: controller.signal,
      })
      .then((response) => {
        startTransition(() => {
          setData(response.data)
        })
      })
      .catch((reason) => {
        if (controller.signal.aborted) {
          return
        }
        setError(toApiError(reason))
        setData(null)
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false)
        }
      })

    return () => controller.abort()
  }, [query.base, query.count, query.target])

  return { data, loading, error }
}
