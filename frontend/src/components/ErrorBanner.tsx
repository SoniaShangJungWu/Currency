import type { ApiErrorResponse } from '../types'

interface ErrorBannerProps {
  error: ApiErrorResponse | null
}

export function ErrorBanner({ error }: ErrorBannerProps) {
  if (!error) {
    return null
  }

  return (
    <div className="error-banner" role="alert">
      <strong>{error.error}</strong>
      <span>{error.message}</span>
    </div>
  )
}
