# Data Model — 匯率查詢系統

> Derived from spec-01.md, design-qa.md, and research.md

---

## Core Entities

### RateRecord
單一日期的匯率資料點（API 回傳後計算）

```typescript
interface RateRecord {
  date: string;        // ISO 8601: "YYYY-MM-DD"
  rate: number;        // 匯率值，意義為「1 base = rate target」
  ma5: number | null;  // MA5（前 5 筆含自身平均）；資料不足時 null
  ma20: number | null; // MA20（前 20 筆含自身平均）；資料不足時 null
}
```

### RateQuery（入參）
```typescript
interface RateQuery {
  base: string;        // 基底貨幣代碼，e.g. "USD"
  target: string;      // 目標貨幣代碼，e.g. "JPY"
  count?: number;      // API 選填；預設 30、最大 30。正式 UI 固定查 30
}
```

### RateQueryResult（API 回傳 / 前端接收）
```typescript
interface RateQueryResult {
  query: {
    base: string;
    target: string;
    count: number;         // 實際使用的 count，通常為 30
    requestedAt: string;   // ISO 8601 UTC
  };
  data: RateRecord[];      // 依日期升序排列，最多 30 筆
  quality: DataQuality;
  analysis: string | null; // AI 生成分析，若無足夠依據或未設定則為 null
}
```

### DataQuality（可信度資訊）
```typescript
interface DataQuality {
  recordCount: number;     // 實際取得筆數
  requestedCount: number;  // 請求筆數（通常為 30）
  dateRange: {
    from: string;          // 最早日期
    to: string;            // 最近日期
  };
  gapDates: string[];      // 相鄰有效日期差距 > 7 個日曆天時記錄
  ma5Available: boolean;
  ma20Available: boolean;
  source: string;          // "Frankfurter API (ECB)"
  warnings: Warning[];
}
```

### Warning
```typescript
interface Warning {
  code: WarningCode;
  message: string;  // 繁體中文說明
}

type WarningCode =
  | "INSUFFICIENT_DATA"      // 筆數 < requestedCount
  | "MA5_UNAVAILABLE"        // 筆數 < 5
  | "MA20_UNAVAILABLE"       // 筆數 < 20
  | "DATE_ORDER_ANOMALY"     // 日期亂序，系統已強制排序
  | "DATE_GAP_DETECTED"      // 相鄰有效日期差距 > 7 個日曆天
  | "INVALID_RATES_EXCLUDED" // 少量無效 rate 已排除
  | "AI_BASIS_INSUFFICIENT"  // 資料不足以支持可信 AI 分析
  | "AI_NOT_CONFIGURED";     // backend 未設定 AI 能力，但前端需顯示提示
```

### ApiErrorResponse
```typescript
interface ApiErrorResponse {
  error: ApiErrorCode;
  message: string;
  details?: unknown;
}

type ApiErrorCode =
  | "VALIDATION_ERROR"
  | "UNSUPPORTED_CURRENCY"
  | "DATA_QUALITY_ERROR"
  | "CONNECTION_ERROR";
```

### SupportedCurrenciesResult
```typescript
interface SupportedCurrency {
  code: string;  // e.g. "USD"
  name: string;  // e.g. "United States Dollar"
}

interface SupportedCurrenciesResult {
  currencies: SupportedCurrency[];
  fetchedAt: string;  // ISO 8601 UTC
  stale: boolean;     // true 表示來源失敗時回傳的是快取資料
}
```

---

## Validation Rules

| 欄位 | 規則 |
|------|------|
| `base` | 必填；3 碼大寫字母；必須在支援清單內 |
| `target` | 必填；3 碼大寫字母；必須在支援清單內；不可等於 base |
| `count` | 選填；預設 30；最大 30；最小 1；僅 API 開放 |
| `rate` | `> 0 && isFinite(rate)`；若 API 回傳 0、負數或 NaN，標記為異常 |
| `requestedAt` | 一律使用 UTC |
| `TWD` | 明確視為不支援幣別；回傳 `UNSUPPORTED_CURRENCY` |

---

## State Transitions

> 含 API 錯誤策略與 AI 降級規則

```text
使用者輸入幣別對（base + target）
    │
    ▼
[M5] 驗證幣別格式 + 支援清單
    ├─ 不支援（含 TWD） ──► 🔴 UNSUPPORTED_CURRENCY，停止
    │
    ▼
[M1] 呼叫 Frankfurter API（以 UTC 計算往前 60 日曆天）
    ├─ 連線失敗 / 5xx ──► 🔴 CONNECTION_ERROR，停止
    │
    ▼
[M1] 強制升序排序
    ├─ 原本亂序 ──► 🟡 DATE_ORDER_ANOMALY 警告（繼續）
    │
    ▼
[M1] 逐筆驗證 rate > 0 && isFinite(rate)
    ├─ 無效筆數 ≥ 10% ──► 🔴 DATA_QUALITY_ERROR，停止
    ├─ 無效筆數 < 10%  ──► 🟡 INVALID_RATES_EXCLUDED 警告（繼續，排除無效筆）
    │
    ▼
[M1] 取最後 count 筆有效資料（預設 30）
    ├─ 筆數 < count ──► 🟡 INSUFFICIENT_DATA 警告（繼續降級）
    │
    ▼
[M2] 計算 MA5 / MA20（滾動窗口）
    ├─ 筆數 < 5  ──► MA5 = null，🟡 MA5_UNAVAILABLE
    ├─ 筆數 < 20 ──► MA20 = null，🟡 MA20_UNAVAILABLE
    │
    ▼
[M3] 品質檢查
    ├─ 相鄰日期差距 > 7 天 ──► 🟡 DATE_GAP_DETECTED
    ▼
    組裝 DataQuality + Warnings[]
    │
    ▼
[M4] AI 分析（可省略）
    ├─ 未設定 API Key ──► analysis = null，🟡 AI_NOT_CONFIGURED
    ├─ 筆數 < 10     ──► analysis = null，🟡 AI_BASIS_INSUFFICIENT
    ├─ 10 ≤ 筆數 < 20 ──► 呼叫 Claude，prompt 附加「MA20 依據不足」聲明
    ├─ 筆數 ≥ 20     ──► 正常呼叫 Claude
    │
    ▼
[M5] 回傳 RateQueryResult
```

---

## Additional Notes

- `/api/currencies` 可在 upstream 失敗時回傳 stale cache，但必須明示 `stale: true`
- `/api/rates` 預設不使用 stale fallback
- 前端所有匯率文案統一顯示為 `1 {base} = {rate} {target}`
