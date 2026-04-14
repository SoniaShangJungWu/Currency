import axios from 'axios'
import type { ApiErrorResponse } from '../types'

export const apiClient = axios.create({
  baseURL: '/api',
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
