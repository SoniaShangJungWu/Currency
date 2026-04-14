# Implementation Plan — 匯率查詢 Full-Stack Web 系統

> Feature Spec: spec-01.md  
> Design Q&A: design-qa.md  
> Updated: 2026-04-14  
> Status: Phase 1 Complete — Ready for Implementation

---

## Technical Context

| 項目 | 決定 |
|------|------|
| 資料來源 | Frankfurter API（ECB）— 免費、無 API Key、~33 種幣別 |
| 不支援幣別 | TWD（ECB 資料集不含）；系統明確標示不支援，且查詢時以醒目提示告知 |
| 「有效日期」定義 | API 實際回傳的 ECB 交易日；週末/假日自動排除，不補值 |
| 「30 筆」定義 | 30 筆 API 有回傳資料的日期（非 30 個日曆天） |
| `/api/currencies` 契約 | 回傳 `currencies: Array<{ code, name }>`、`fetchedAt`、`stale` |
| `/api/rates count` | API 保留 `count<=30`；正式 UI 固定查 30 筆 |
| 匯率方向 | 所有文案統一為 `1 {base} = {rate} {target}` |
| 時間基準 | backend 一律用 UTC 計算查詢窗口與 `requestedAt` |
| 快取策略 | `/api/currencies` 可回 stale cache 並明示；`/api/rates` 不做靜默 stale fallback |
| MA 計算基礎 | 30 筆就地滾動計算；前 N-1 筆為 null；圖表斷點不連線 |
| AI 分析 | Claude API `claude-sonnet-4-6`；< 10 筆不生成；10-19 筆附免責聲明 |
| AI 面板 | 所有使用者都要看到 AI 狀態；未設定時顯示「AI 未設定」 |
| Backend | Node.js + Fastify + TypeScript |
| Frontend | React + TypeScript + Vite + Recharts + Tailwind CSS |
| 目錄結構 | `/backend` + `/frontend` 雙目錄 |

---

## Module Architecture（6 個模組）

> 來源：design-qa.md § Q1

```
┌─────────────────────────────────────────────────────────┐
│                     Frontend UI [M6]                     │
│  CurrencyPairInput │ RateChart │ DataQualityCard │ AI面板 │
└────────────────────────┬────────────────────────────────┘
                         │ HTTP
┌────────────────────────▼────────────────────────────────┐
│                   API Server [M5]                        │
│  GET /api/currencies   │   GET /api/rates                │
│  輸入驗證 / 錯誤格式化 / 串接下列模組                    │
└──────┬───────────────────┬──────────────┬───────────────┘
       │                   │              │
┌──────▼──────┐  ┌─────────▼──────┐  ┌───▼───────────────┐
│Data Fetcher │  │ MA Calculator  │  │Quality Inspector  │
│    [M1]     │  │     [M2]       │  │      [M3]         │
│Frankfurter  │  │MA5 / MA20 純函數│  │筆數/缺口/可用性   │
│API Client   │  │無外部 I/O      │  │DataQuality+Warning│
└──────┬──────┘  └────────────────┘  └───────────────────┘
       │ (資料流入 M2、M3)
       │
┌──────▼──────────────────────────────────────────────────┐
│                   AI Analyzer [M4]                       │
│  Claude API 呼叫 / Prompt 組裝 / 可信度門檻判斷          │
│  ⚠ P4 優先級：時間不足時首選放棄（見「優先順序」章節）   │
└─────────────────────────────────────────────────────────┘
```

**依賴方向**：`M6 → M5 → [M1, M2, M3, M4]`

| 模組 | 外部 I/O | 可獨立單元測試 |
|------|---------|--------------|
| M1 Data Fetcher | Frankfurter API | 需 mock HTTP |
| M2 MA Calculator | 無 | ✅ 純函數 |
| M3 Quality Inspector | 無 | ✅ 純函數 |
| M4 AI Analyzer | Claude API | 需 mock SDK |
| M5 API Server | 串接 M1-M4 | 需 mock 各模組 |
| M6 Frontend UI | M5 API | 需 mock API |

---

## Ambiguity Resolution 模糊處定義

> 來源：design-qa.md § Q2

### A1. 「有效日期資料」——最核心的模糊點
**問題**：只取工作日？哪個國家？假日無資料算缺漏還是跳過？  
**定義**：以 Frankfurter API 實際回傳的日期為準（ECB 公告日）。不補值、不插值。  
**風險**：ECB 假日 ≠ 台灣假日；部分台灣交易日在 ECB 側無資料。  
**處理**：UI 標示資料來源為 ECB，使用者自行理解基準差異。

### A2. 「最近 30 筆」——30 個什麼？
**問題**：30 日曆天 vs 30 交易日 vs 30 筆 API 資料？  
**定義**：30 筆 API 有回傳的有效日期資料。查詢窗口設往前 60 日曆天，取最後 30 筆。

### A3. MA 計算基礎
**問題**：「30 筆中滾動計算」vs「額外抓更多歷史資料計算」？  
**定義**：30 筆就地滾動計算。MA5 從第 5 筆起有值，MA20 從第 20 筆起有值，前面為 null，圖表斷點。

### A4. AI 分析「可信前提」底線
**問題**：資料不完整時，分析門檻為何？  
**定義**：
- `< 10 筆` → 不生成，回傳 null + `AI_BASIS_INSUFFICIENT`
- `10–19 筆` → 生成，prompt 要求標注「MA20 依據不足」
- `≥ 20 筆` → 正常生成

### A5. 輸入格式
**問題**：單一文字框（"USDJPY" / "USD/JPY"）vs 分開欄位？  
**定義**：UI 採分開的 base + target 欄位（搭配幣別下拉），同時接受手動輸入並解析 slash 格式。理由：分開欄位可即時驗證各幣別，避免整串輸入後才報錯。

### A6. API 契約
- `GET /api/currencies` 固定回傳 `currencies[] + fetchedAt + stale`
- `GET /api/rates` 可保留 `count` 供測試與擴充，但正式 UI 固定查 30 筆

### A7. 匯率方向與時間基準
- 所有畫面與文件統一解讀為 `1 {base} = {rate} {target}`
- backend 一律用 UTC 計算查詢窗口與 `requestedAt`
- `latest` 指 Frankfurter/ECB 最新可用交易日，不保證等於使用者當地今天

### A8. 快取策略
- `/api/currencies` 可在 upstream 失敗時使用 stale cache，但必須明示 `stale: true`
- `/api/rates` 不做靜默 stale fallback，避免誤導使用者

### A9. 不支援幣別
- TWD 明確不支援
- 查詢 Frankfurter/ECB 不支援之幣別時，必須顯示醒目提示，不可只回模糊錯誤

### A10. AI 未設定提示
- 所有使用者都必須看得到 AI 狀態
- 若 backend 未設定 `ANTHROPIC_API_KEY`，前端固定顯示「AI 未設定」
- 若 AI 已設定但資料不足，再顯示「AI 分析依據不足」

### A11. 交付文件
- 交付時除 `quickstart.md` 外，另提供一份安裝教學文件 `installation.md`
- 內容需包含安裝、環境變數、啟動方式與常見提示說明

### A12. 範圍取捨（3 小時內無法可信完成）
- **TWD 支援**：需申請 OER API Key，無法在無 Key 環境可信測試，省略並文件化
- **即時匯率**：Frankfurter 為前一工作日資料，非即時；UI 標示
- **E2E 自動測試**：省略，以單元測試替代

---

## API 錯誤策略

> 來源：design-qa.md § Q4  
> **背後決策原則：寧可不顯示，也不顯示錯的。**

### 1. 連線失敗（Network Error / Timeout）

| 項目 | 說明 |
|------|------|
| 偵測 | `ECONNREFUSED` / `ETIMEDOUT` / HTTP 5xx |
| 繼續計算 | `/api/rates`：**否**；`/api/currencies`：若已有快取，可回 stale cache |
| 提示使用者 | `/api/rates`：🔴 Banner；`/api/currencies` stale：🟡 提示目前顯示的是快取幣別清單 |
| 原則 | `/api/currencies` 可用 stale cache，但必須明示 `stale: true`；`/api/rates` 不做靜默回退 |

### 2. 資料筆數不足（< 30 筆）

| 項目 | 說明 |
|------|------|
| 偵測 | 排序後 `records.length < 30` |
| 繼續計算 | **降級繼續**（見門檻表） |
| 提示使用者 | 🟡 黃色警告卡：「實際取得 N 筆（請求 30 筆）」+ DataQualityCard MA 可用性 |
| 原則 | 部分資料有展示價值，但不可讓使用者誤以為 MA 基於完整筆數 |

降級門檻：

| 筆數 | MA5 | MA20 | AI 分析 |
|------|-----|------|---------|
| ≥ 20 | ✅ | ✅ | 正常生成 |
| 10–19 | ✅ | null（斷點） | 生成 + 免責聲明 |
| 5–9 | ✅ | null | 不生成 |
| < 5 | null | null | 不生成 |

### 3. 日期排序錯誤

| 項目 | 說明 |
|------|------|
| 偵測 | `dates.every((d, i) => d === sorted[i])` 比對 |
| 繼續計算 | **是**，強制升序排序後繼續 |
| 提示使用者 | 🟡 DataQualityCard：「資料來源回傳順序異常，系統已自動修正排序。」 |
| 原則 | 排序錯誤可修正，不應阻斷查詢；但需透明告知 |

### 4. 欄位缺失或為空（rate = null / 0 / NaN）

| 項目 | 說明 |
|------|------|
| 偵測 | `rate !== null && rate > 0 && isFinite(rate)` 逐筆驗證 |
| 繼續計算 | 無效 < 10% → 排除後繼續；≥ 10% → 中止 |
| 提示使用者 | 🟡 「N 筆匯率值異常，已排除。」/ 🔴 「資料品質不足，無法產生可信結果。」|
| 原則 | 少量壞資料可排除；大量壞資料代表來源問題，輸出圖表反而誤導 |

### 5. 不支援幣別（含 TWD）

| 項目 | 說明 |
|------|------|
| 偵測 | `base` 或 `target` 不在 Frankfurter/ECB 支援清單內 |
| 繼續計算 | **否** |
| 提示使用者 | 🔴「Frankfurter/ECB 不支援此幣別。TWD 不在支援清單內。」 |
| 原則 | 不支援幣別不能模糊處理成一般失敗，必須明確指出來源限制 |

### 6. 來源資料不一致（單來源時為假設情境）

> 本系統目前為單一來源（Frankfurter），此情境在未來擴充多來源時適用，**不納入本次 MVP**。

| 項目 | 說明 |
|------|------|
| 偵測 | `Math.abs(A - B) / A > 0.01`（> 1% 視為不一致）|
| 繼續計算 | **否** |
| 提示使用者 | 🔴「偵測到來源不一致（差異 X%），系統暫停計算，請確認來源設定。」並顯示兩來源數值 |
| 原則 | 不替使用者選邊站；揭露差異讓使用者判斷 |

### 錯誤策略總表

| 情況 | 繼續計算 | 提示層級 |
|------|---------|---------|
| 連線失敗（rates） | 否 | 🔴 紅色 Banner |
| 連線失敗（currencies） | 可回 stale cache | 🟡 黃色提示 |
| 資料不足 | 降級繼續 | 🟡 黃色警告卡 |
| 日期亂序 | 是（強制排序）| 🟡 DataQualityCard 說明 |
| 欄位缺失 / 為空 | 條件繼續（< 10%）| 🟡 / 🔴 依比例 |
| 不支援幣別 / TWD | 否 | 🔴 紅色 Banner |
| 來源不一致 | 否 | 🔴 紅色警告 + 明細 |

---

## 優先順序（時間不足時）

> 來源：design-qa.md § Q3

| 優先級 | 內容 | 對應模組 | 理由 |
|--------|------|---------|------|
| **P1** | Data Fetcher + MA Calculator | M1 + M2 | 整個系統的數字根基；純邏輯可快速單元測試 |
| **P2** | RateChart + DataQualityCard | M6（核心元件）| 規格明確要求的功能展示路徑 |
| **P3** | Quality Inspector + Warning 系統 | M3 | 規格強調「資料不完整時明確提示」；缺此會違反可信度要求 |
| **P4 ⚠** | AI Analyzer | M4 | **首選放棄**：加分項、有外部依賴（API Key）、規格限制極嚴，做錯反而違規 |

**P4 放棄理由完整說明**：
- AI 分析是加分項，核心功能是圖表與 MA 計算
- Claude API 需有效 API Key，考試/Demo 環境存在不可預期的外部依賴
- 規格對 AI 輸出限制極嚴（不可預測、不可建議、需引用具體數字），實作不完整比省略更危險
- 省略並文件說明理由，比輸出可能誤導的分析更符合規格精神

---

## Constitution Check

> 本系統為 Full-Stack Web 專案（非 iOS），無 CLAUDE.md 規則適用。  
> 以下為 Web 開發通用原則驗證：

| 原則 | 狀態 | 實作對應 |
|------|------|---------|
| 資料可信度透明 | ✅ | DataQuality 物件 + Warning 系統（M3）|
| AI 輸出限制 | ✅ | Prompt 嚴格禁止預測/建議；門檻觸發不生成（M4）|
| 錯誤不誤導 | ✅ | 5 種 API 錯誤策略，皆有明確中文提示（M5）|
| API 來源標示 | ✅ | DataQualityCard 標示「Frankfurter API (ECB)」|
| 輸入驗證 | ✅ | 幣別格式 + 支援清單驗證（M5 routes）|
| 安全性 | ✅ | 無 DB、無用戶資料儲存；API Key 僅存 backend .env |
| 範圍取捨說明 | ✅ | A12 + Q3-P4 均有文件化理由 |
| API 錯誤降級 | ✅ | Q4 五種情境均定義偵測/繼續/提示策略 |

---

## Implementation Phases（依優先順序）

### Phase 2A: Backend — P1 核心（M1 + M2 + M3）

#### Step 1 — 專案初始化
```
backend/
├── src/
│   ├── index.ts
│   ├── routes/
│   │   ├── currencies.ts   # GET /api/currencies
│   │   └── rates.ts        # GET /api/rates
│   ├── services/
│   │   ├── frankfurter.ts  # [M1] Data Fetcher
│   │   ├── ma.ts           # [M2] MA Calculator
│   │   ├── quality.ts      # [M3] Quality Inspector
│   │   └── ai.ts           # [M4] AI Analyzer（P4，可省略）
│   └── types/index.ts
├── tests/
│   ├── ma.test.ts          # M2 純函數測試（優先）
│   └── quality.test.ts     # M3 純函數測試（優先）
├── package.json
├── tsconfig.json
└── .env.example
```

#### Step 2 — M1: Data Fetcher（`services/frankfurter.ts`）
```typescript
// 端點：GET https://api.frankfurter.app/{start}..{end}?base=USD&symbols=JPY
// 查詢窗口：今天往前 60 日曆天（確保有足夠 ECB 交易日）
// 結果：升序排序，取最後 30 筆
// 錯誤處理：連線失敗 → 拋出 ApiError；欄位缺失 → 逐筆驗證後過濾
```

關鍵邏輯：
- 回傳資料強制升序排序（處理 A3 日期亂序）
- 逐筆驗證 `rate > 0 && isFinite(rate)`（處理 A4 欄位缺失）
- 無效筆數 ≥ 10% → 拋出 `DataQualityError`

#### Step 3 — M2: MA Calculator（`services/ma.ts`）
```typescript
// 純函數，無外部依賴，可直接單元測試
function calculateMA(rates: number[], window: number): (number | null)[] {
  return rates.map((_, i) => {
    if (i < window - 1) return null;
    const slice = rates.slice(i - window + 1, i + 1);
    return slice.reduce((s, v) => s + v, 0) / window;
  });
}
```

#### Step 4 — M3: Quality Inspector（`services/quality.ts`）
```typescript
// 輸入：RateRecord[]（含 rate / ma5 / ma20）
// 輸出：DataQuality（含 warnings[]）
// 檢查項目：
//   - recordCount < 30 → INSUFFICIENT_DATA
//   - ma5 全 null → MA5_UNAVAILABLE
//   - ma20 全 null → MA20_UNAVAILABLE
//   - 相鄰日期間距 > 7 天 → DATE_GAP_DETECTED
//   - 無效率 ≥ 10% → DATA_QUALITY_ERROR（中止）
```

#### Step 5 — M5: API Routes（`routes/rates.ts`）
```typescript
// GET /api/rates?base=USD&target=JPY
// 1. 驗證幣別是否在支援清單（UNSUPPORTED_CURRENCY）
// 2. 呼叫 M1 Data Fetcher → 捕捉連線錯誤
// 3. 呼叫 M2 MA Calculator
// 4. 呼叫 M3 Quality Inspector → 取得 DataQuality
// 5. 若時間充裕：呼叫 M4 AI Analyzer（可選）
// 6. 回傳 RateQueryResult
```

#### Step 6 — M4: AI Analyzer（`services/ai.ts`）— P4，時間允許才實作
```typescript
// 系統角色：「你是匯率數據分析員，只能描述已知數據，不可預測或建議」
// 使用者 prompt：提供 30 筆 JSON 資料（date, rate, ma5, ma20）
// 要求：繁體中文；引用 ≥ 2 項具體數字；3-5 句；不含換匯建議
// 門檻：recordCount < 10 → 不呼叫，回傳 null
//       10 ≤ count < 20 → 呼叫，prompt 附加「MA20 依據不足，請說明此限制」
```

---

### Phase 2B: Frontend — P2 核心（M6）

#### Step 1 — 專案結構
```
frontend/
├── src/
│   ├── App.tsx
│   ├── components/
│   │   ├── CurrencyPairInput.tsx   # 幣別輸入（下拉 + 手動，slash 格式解析）
│   │   ├── RateChart.tsx           # Recharts 圖表（P2 核心）
│   │   ├── DataQualityCard.tsx     # 資料品質卡（P2 核心）
│   │   ├── AnalysisPanel.tsx       # AI 分析（P4，可省略）
│   │   └── RateTable.tsx           # 資料表格（可選）
│   ├── hooks/
│   │   ├── useCurrencies.ts
│   │   └── useRates.ts
│   ├── types/index.ts
│   └── api/client.ts
├── vite.config.ts                  # proxy /api → localhost:3001
└── tailwind.config.ts
```

#### Step 2 — RateChart 圖表規格
- X 軸：日期（YYYY-MM-DD，間隔自動調整）
- Y 軸：匯率值（自動縮放）
- 線條：匯率（藍色實線）/ MA5（橘色虛線）/ MA20（綠色虛線）
- Tooltip：顯示 date / rate / ma5 / ma20
- null 值：`connectNulls={false}`，不連線（斷點）
- 圖例（Legend）：三條線標示

#### Step 3 — DataQualityCard 規格
```
┌─────────────────────────────────────────────┐
│  資料品質報告                                │
│  筆數：30 / 30  日期：2026-02-28 ~ 2026-04-10│
│  MA5：可計算 ✓   MA20：可計算 ✓              │
│  來源：Frankfurter API (ECB)                 │
│  查詢時間：2026-04-14 03:00 UTC              │
│                                             │
│  ⚠ 警告（0 項）                              │
└─────────────────────────────────────────────┘
```

#### Step 4 — 錯誤狀態 UI（對應 API 錯誤策略）

| API 錯誤情況 | UI 顯示 |
|------------|--------|
| 連線失敗 | 🔴 紅色 Banner：「無法連線至資料來源，請確認網路後重試。」`/currencies` 若使用 stale cache，需另有黃色提示 |
| 不支援幣別 | 🔴 紅色 Banner：「Frankfurter/ECB 不支援幣別 XXX；TWD 不在支援清單內。」|
| 資料筆數不足 | 🟡 黃色警告卡 + 詳細 warnings 列表 |
| 日期亂序（已修正）| 🟡 DataQualityCard 說明 |
| 欄位缺失過多 | 🔴 紅色 Banner：「資料品質不足，無法產生可信結果。」|
| AI 未設定 / 依據不足 | 灰色說明文字；未設定時所有使用者都要看到「AI 未設定」 |

---

### Phase 3: Integration & Polish

1. Vite dev proxy：`/api` → `http://localhost:3001`
2. Loading states：查詢中顯示 skeleton / spinner
3. URL 狀態同步：`?base=USD&target=JPY` query string，支援分享連結
4. 響應式設計：mobile-first，圖表在小螢幕自動縮放

---

## File Tree（最終）

```
Currency/
├── spec-01.md
├── design-qa.md          ← 模組/模糊處/優先順序/API 錯誤策略
├── research.md
├── data-model.md
├── plan.md               ← 本文件
├── quickstart.md
├── installation.md        ← 安裝教學文件
├── contracts/
│   └── api.yaml
├── backend/
│   ├── src/
│   │   ├── index.ts
│   │   ├── routes/
│   │   │   ├── currencies.ts
│   │   │   └── rates.ts
│   │   ├── services/
│   │   │   ├── frankfurter.ts  # M1
│   │   │   ├── ma.ts           # M2
│   │   │   ├── quality.ts      # M3
│   │   │   └── ai.ts           # M4（P4）
│   │   └── types/index.ts
│   ├── tests/
│   │   ├── ma.test.ts
│   │   └── quality.test.ts
│   ├── package.json
│   ├── tsconfig.json
│   └── .env.example
└── frontend/
    ├── src/
    │   ├── App.tsx
    │   ├── components/
    │   │   ├── CurrencyPairInput.tsx
    │   │   ├── RateChart.tsx
    │   │   ├── DataQualityCard.tsx
    │   │   ├── AnalysisPanel.tsx   # P4
    │   │   └── RateTable.tsx
    │   ├── hooks/
    │   │   ├── useCurrencies.ts
    │   │   └── useRates.ts
    │   ├── types/index.ts
    │   └── api/client.ts
    ├── vite.config.ts
    ├── tailwind.config.ts
    └── package.json
```

---

## Risk Register

| 風險 | 可能性 | 影響 | 緩解策略 |
|------|--------|------|---------|
| Frankfurter API 連線失敗 | 低 | 高 | Q4-策略1：紅色 Banner，中止查詢 |
| 資料筆數不足 | 低 | 中 | Q4-策略2：降級門檻表，黃色警告 |
| 回傳日期亂序 | 極低 | 中 | Q4-策略3：強制排序後繼續，告知使用者 |
| 欄位缺失 / 為空 | 低 | 中 | Q4-策略4：逐筆驗證，10% 門檻中止 |
| TWD 需求被提出 | 高 | 中 | A12：文件說明 + 支援幣別清單 |
| Claude API Key 無效 | 中 | 低 | M4 降級為 null + 顯示「AI 未設定」 |
| ECB 假日 vs 台灣假日認知差異 | 中 | 低 | A1：UI 標示 ECB 來源，使用者自行判斷 |

---

## Artifacts

| 檔案 | 狀態 | 說明 |
|------|------|------|
| `research.md` | ✅ | API 選型、幣別定義、技術棧 |
| `data-model.md` | ✅ | TypeScript 型別、驗證規則、狀態流程 |
| `contracts/api.yaml` | ✅ | OpenAPI 3.1 完整規格 |
| `quickstart.md` | ✅ | 安裝與啟動說明 |
| `installation.md` | ✅ | 逐步安裝教學文件 |
| `design-qa.md` | ✅ | 模組/模糊處/優先順序/API 錯誤策略 |
| `plan.md` | ✅ | 本文件（含所有 Q&A 整合）|

**Next Step**: 執行 `/speckit.tasks` 生成 `tasks.md`，再執行 `/speckit.implement` 開始實作。
