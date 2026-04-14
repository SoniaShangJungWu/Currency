import type { ApiErrorCode } from '../../shared/types/index.js'

export class AppError extends Error {
  readonly code: ApiErrorCode
  readonly statusCode: number
  readonly details?: unknown

  constructor(code: ApiErrorCode, statusCode: number, message: string, details?: unknown) {
    super(message)
    this.name = this.constructor.name
    this.code = code
    this.statusCode = statusCode
    this.details = details
  }
}

export class ValidationError extends AppError {
  constructor(message: string, details?: unknown) {
    super('VALIDATION_ERROR', 400, message, details)
  }
}

export class UnsupportedCurrencyError extends AppError {
  constructor(code: string) {
    const message =
      code === 'TWD'
        ? 'Frankfurter/ECB 不支援幣別 TWD。請改查其他幣別對。'
        : `Frankfurter/ECB 不支援幣別 ${code}。請先確認支援清單。`
    super('UNSUPPORTED_CURRENCY', 400, message)
  }
}

export class DataQualityError extends AppError {
  constructor(message: string, details?: unknown) {
    super('DATA_QUALITY_ERROR', 422, message, details)
  }
}

export class ConnectionError extends AppError {
  constructor(message = '無法連線至資料來源（Frankfurter API），請稍後再試。', details?: unknown) {
    super('CONNECTION_ERROR', 502, message, details)
  }
}
