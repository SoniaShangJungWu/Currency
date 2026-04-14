import axios from 'axios'
import type { ApiErrorResponse } from '../types'

function resolveApiBaseUrl(): string {
  const configuredBaseUrl = import.meta.env.VITE_API_BASE_URL?.trim()
  if (configuredBaseUrl) {
    return configuredBaseUrl
  }

  if (typeof window === 'undefined') {
    return '/api'
  }

  const { protocol, hostname, port } = window.location
  if (
    protocol === 'file:' ||
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname === '0.0.0.0'
  ) {
    return port === '3001' ? '/api' : 'http://localhost:3001/api'
  }

  return '/api'
}

export const apiClient = axios.create({
  baseURL: resolveApiBaseUrl(),
  timeout: 10_000,
})

export function toApiError(error: unknown): ApiErrorResponse {
  if (axios.isAxiosError<ApiErrorResponse>(error)) {
    return (
      error.response?.data ?? {
        error: 'CONNECTION_ERROR',
        message: '無法連線至系統服務，請稍後再試。',
      }
    )
  }

  return {
    error: 'CONNECTION_ERROR',
    message: '發生未預期錯誤，請稍後再試。',
  }
}
