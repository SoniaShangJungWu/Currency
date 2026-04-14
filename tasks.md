# Tasks — 匯率查詢 Full-Stack Web 系統

> Feature Spec: spec-01.md  
> Plan: plan.md  
> Revised: 2026-04-14  
> Total Tasks: 75  
> Tech Stack: Node.js + Fastify + TypeScript (backend) / React + Vite + Recharts + Tailwind (frontend)

---

## 本次修補的任務漏洞

- 原版本的任務總數與摘要不一致：標頭寫 72，實際清單只有 64；本版改為可驗證的 75 個任務。
- 原版本把 `Warning` 與致命 `API Error` 混在一起，會讓 backend route、frontend 顯示層與測試責任邊界不清；本版明確分流。
- 原版本要求 frontend 直接「複製 backend 型別」，容易造成型別漂移；本版改為 `shared/` 單一來源。
- 原版本缺少 `env` 載入策略、錯誤類型、契約同步、快取中繼資訊與文件同步任務；這些缺口都已補齊。
- 原版本把「多來源資料不一致」的假設情境混入 MVP 驗收，但目前系統只有單一來源；本版將其移出本次實作範圍。
- 原版本 AI 面板顯示規則前後矛盾；本版明確定義為所有使用者都看得到 AI 狀態，未設定時顯示 `AI 未設定`，資料不足時顯示依據不足說明。

---

## 執行原則

- `quality.warnings` 僅承載非致命降級訊號：`INSUFFICIENT_DATA`、`MA5_UNAVAILABLE`、`MA20_UNAVAILABLE`、`DATE_ORDER_ANOMALY`、`DATE_GAP_DETECTED`、`INVALID_RATES_EXCLUDED`、`AI_BASIS_INSUFFICIENT`、`AI_NOT_CONFIGURED`。
- API 失敗回應統一走 `{ error, message, details? }`，使用獨立的 `ApiErrorCode`：`VALIDATION_ERROR`、`UNSUPPORTED_CURRENCY`、`DATA_QUALITY_ERROR`、`CONNECTION_ERROR`。
- `SOURCE_DEFINITION_UNCLEAR` 不做 runtime warning，改成 UI 固定顯示來源、base、target 定義，避免做出永遠不會穩定觸發的邏輯。
- `GET /api/currencies` 契約固定為 `currencies: Array<{ code, name }>`，並附帶 `fetchedAt`、`stale`。
- `GET /api/rates` 保留 `count<=30` 供 API 與測試使用，但正式 UI 固定查 30 筆。
- 所有匯率文案統一顯示為 `1 {base} = {rate} {target}`。
- backend 一律用 UTC 計算查詢窗口與 `requestedAt`；「最新」指 Frankfurter/ECB 最新可用交易日，不保證等於使用者當地今天。
- `gapDates` 定義統一為「相鄰有效日期差距 > 7 個日曆天」。
- `/api/currencies` 可使用 stale cache，但必須明示 `stale: true`；`/api/rates` 不做靜默 stale fallback。
- AI 分析為可選能力，且必須是 non-blocking；AI 失敗不得影響主查詢成功回傳。
- TWD 明確視為不支援幣別，且查詢到 Frankfurter/ECB 不支援之幣別時必須有醒目提示。
- 本次 MVP 不處理多來源比對；若未來擴充第二資料源，再追加「來源不一致」策略。

---

## User Stories

| ID | 描述 | 對應模組 | 優先級 |
|----|------|---------|--------|
| US1 | 輸入幣別對，取得最近 30 筆有效日期與匯率 | M1 Data Fetcher + M5 | P1 |
| US2 | 計算 MA5/MA20，並揭露資料完整性與降級原因 | M2 MA Calculator + M3 Quality Inspector + M5 | P1 |
| US3 | 在前端顯示匯率走勢圖、MA 曲線、資料品質與錯誤提示 | M6 Frontend UI | P2 |
| US4 | 依實際顯示數據產生繁體中文 AI 分析，且嚴格受限 | M4 AI Analyzer + M6 AnalysisPanel | P4 |

---

## Dependency Graph

```text
Phase 1 (Setup)
    │
    ▼
Phase 2 (Shared Contract / Errors / Bootstrapping)
    │
    ├──► Phase 3 [US1] Backend Fetcher + Routes
    │         │
    │         ▼
    │    Phase 4 [US2] MA + Quality + Final rates response
    │
    ├──► Phase 5 [US3] Frontend UI（Phase 2 後即可用 mock data 先跑靜態骨架）
    │         │
    │         ▼
    │    Phase 6 [US4] AI Analyzer + AnalysisPanel（可省略）
    │
    ▼
Phase 7 (Polish / Docs Sync / Final Validation)
```

**平行執行機會**：
- Phase 3（backend M1）可與 Phase 5 前段（frontend 靜態 UI + hooks 骨架）平行。
- T033 `ma.ts` 與 T034 `quality.ts` 可平行實作。
- T043 `ma.test.ts` 與 T044 `quality.test.ts` 可平行撰寫。
- T068-T070 的 script 整理可與最終文件同步平行進行。

---

## Phase 1: Setup — 專案初始化

- [ ] T001 初始化 `backend/` 目錄與基礎檔案結構：`src/routes`、`src/services`、`src/types`、`tests`
- [ ] T002 安裝 backend runtime 依賴：`fastify`、`@fastify/cors`、`dotenv`、`@anthropic-ai/sdk`
- [ ] T003 安裝 backend dev 依賴：`typescript`、`tsx`、`@types/node`、`vitest`
- [ ] T004 建立 `backend/tsconfig.json`：NodeNext、strict、`outDir=dist`，並預留匯入 `../shared`
- [ ] T005 建立 `backend/.env.example`：`PORT`、`FRANKFURTER_BASE_URL`、`REQUEST_TIMEOUT_MS`、`ANTHROPIC_API_KEY`
- [ ] T006 [P] 初始化 `frontend/`：Vite + React + TypeScript
- [ ] T007 [P] 安裝 frontend 依賴：`axios`、`recharts`
- [ ] T008 [P] 完成 frontend 樣式系統整合（Tailwind 或等價方案），但不要把任務綁死在單一版本 CLI 指令
- [ ] T009 建立根目錄 `package.json` 與開發協調 scripts；若需要同時啟動兩端，加入 `concurrently` 或等價方案
- [ ] T010 驗證 frontend 與 backend 可獨立啟動，並記錄預設埠號與代理假設

---

## Phase 2: Foundational — Shared Contract / Error Boundary / App Bootstrap

> **前提**：Phase 1 完成。所有後續 Phase 均依賴此 Phase。

- [ ] T011 建立 `shared/types/index.ts`：定義 `RateRecord`、`RateQuery`、`RateQueryResult`、`DataQuality`、`Warning` 等共用型別
- [ ] T012 在 `shared/types` 中拆分 `WarningCode` 與 `ApiErrorCode`，避免成功回應與失敗回應共用同一組 code
- [ ] T013 建立 `backend/src/errors.ts`：`ConnectionError`、`ValidationError`、`UnsupportedCurrencyError`、`DataQualityError`
- [ ] T014 建立 `backend/src/types/fetcher.ts`：定義 `FetcherResult`、`FetcherDiagnostics`、`SupportedCurrenciesResult`
- [ ] T015 建立 `backend/src/index.ts`：載入 env、初始化 Fastify、註冊 CORS、掛載 routes、監聽 `PORT`
- [ ] T016 [P] 建立 `frontend/src/api/client.ts`：Axios 實例、`baseURL='/api'`、timeout、統一錯誤轉譯
- [ ] T017 [P] 設定 frontend/backend 對 `shared/` 的 TypeScript 匯入路徑，避免複製型別
- [ ] T018 同步 `contracts/api.yaml`：補齊 `/api/currencies`、`/api/rates`、成功與錯誤 response schema
- [ ] T019 設定 `frontend/vite.config.ts`：proxy `/api` → `http://localhost:3001`

---

## Phase 3: US1 — 資料取得（M1 Data Fetcher + currencies/rates routes）

> **Story Goal**：使用者輸入幣別對後，系統能回傳最近 30 筆有效日期的匯率資料（日期 + 匯率值）。  
> **獨立測試標準**：`GET /api/currencies` 可回傳幣別清單與快取中繼資訊；`GET /api/rates?base=USD&target=JPY` 可回傳升序 `data[]`，每筆至少含 `date`、`rate`。

- [ ] T020 建立 `backend/src/services/frankfurter.ts`：定義 `fetchRates(base, target, count)` 與 `fetchCurrencies()` 介面
- [ ] T021 實作 `fetchRates` 查詢窗口：今天往前 60 日曆天，組裝 Frankfurter API URL
- [ ] T022 實作 `fetchRates` 連線與 timeout 錯誤處理：將網路例外與 HTTP 5xx 轉為 `ConnectionError`
- [ ] T023 實作日期排序檢查：回傳資料一律升序，若原始順序異常則記錄 `DATE_ORDER_ANOMALY`
- [ ] T024 實作逐筆匯率驗證：`rate > 0 && isFinite(rate)`；無效筆比例 < 10% 時排除並記錄，≥ 10% 時拋出 `DataQualityError`
- [ ] T025 實作 `slice(-count)` 與 `FetcherResult`：回傳 `records`、`diagnostics`、`excludedCount`、`source`
- [ ] T026 建立 `backend/src/routes/currencies.ts`：`GET /api/currencies` 回傳 `currencies[] + fetchedAt + stale`，加入 24h memory cache
- [ ] T027 在 `currencies.ts` 支援 upstream 失敗時的 stale cache fallback，並輸出清楚的 stale 中繼資訊
- [ ] T028 建立 `backend/src/routes/rates.ts` 骨架：query parsing、trim、uppercase normalization、`count` 預設 30 且上限 30；正式 UI 固定不暴露 count
- [ ] T029 在 `rates.ts` 實作驗證：`base`/`target` 必填、不可相同、必須在支援清單內，並對 TWD/不支援幣別給出明確錯誤文案
- [ ] T030 在 `rates.ts` 串接 `fetchRates`：先完成最小成功路徑與 `query`/`data` 骨架
- [ ] T031 撰寫 `backend/tests/frankfurter.test.ts`：驗證排序、無效值排除、30 筆截取、錯誤轉譯
- [ ] T032 撰寫 `backend/tests/currencies.route.test.ts`：驗證 24h 快取與快取中繼資訊輸出

---

## Phase 4: US2 — MA 計算 + 品質檢查（M2 + M3 + M5 完整版）

> **Story Goal**：每筆資料附帶 MA5/MA20；`quality` 物件反映資料完整性，警告清單只承載非致命降級原因。  
> **獨立測試標準**：`GET /api/rates?base=USD&target=JPY` 回傳的 `data[]` 中第 5+ 筆可有 `ma5`、第 20+ 筆可有 `ma20`；`quality.warnings` 與 `error` 回應邊界清楚。

- [ ] T033 [P] 建立 `backend/src/services/ma.ts`：實作 `calculateMA(rates: number[], window: number): (number | null)[]`
- [ ] T034 [P] 建立 `backend/src/services/quality.ts`：定義 `buildQuality(records, diagnostics, requestedCount): DataQuality`
- [ ] T035 實作 `quality` 基礎欄位：`recordCount`、`requestedCount`、`dateRange`、`source`、`ma5Available`、`ma20Available`
- [ ] T036 實作非致命 warning 規則：`INSUFFICIENT_DATA`、`MA5_UNAVAILABLE`、`MA20_UNAVAILABLE`、`INVALID_RATES_EXCLUDED`
- [ ] T037 實作 `gapDates` 偵測：相鄰日期差距 > 7 個日曆天時加入 `DATE_GAP_DETECTED`
- [ ] T038 實作 warning message mapping：每個 `WarningCode` 產生固定繁體中文 `message`
- [ ] T039 在 `rates.ts` 串接 M2：計算 `ma5`、`ma20` 並回填到 `RateRecord[]`
- [ ] T040 在 `rates.ts` 串接 M3：輸出完整 `quality`
- [ ] T041 在 `rates.ts` 完成錯誤回應格式：400 `VALIDATION_ERROR` / `UNSUPPORTED_CURRENCY`、422 `DATA_QUALITY_ERROR`、502 `CONNECTION_ERROR`
- [ ] T042 完成 `RateQueryResult`：`query`、`data`、`quality`、`analysis: null`
- [ ] T043 [P] 撰寫 `backend/tests/ma.test.ts`：驗證 MA5/MA20、null 前綴、窗口邊界
- [ ] T044 [P] 撰寫 `backend/tests/quality.test.ts`：驗證 warning 觸發條件、`gapDates`、中文 message
- [ ] T045 撰寫 `backend/tests/rates.route.test.ts`：驗證成功路徑與 400/422/502 分支

---

## Phase 5: US3 — 前端視覺化（RateChart + DataQualityCard + Input + Error UX）

> **Story Goal**：使用者在瀏覽器輸入幣別對，看到匯率走勢圖、MA 曲線、資料品質卡與清楚錯誤提示。  
> **獨立測試標準**：瀏覽器顯示三條線；DataQualityCard 顯示筆數、日期區間、來源與 MA 可用性；致命錯誤與非致命 warnings 顯示層級正確。

- [ ] T046 建立 `frontend/src/hooks/useCurrencies.ts`：呼叫 `GET /api/currencies`，加入記憶體快取與基本 retry
- [ ] T047 建立 `frontend/src/hooks/useRates.ts`：呼叫 `GET /api/rates`，管理 loading/error/data，避免 stale request 覆蓋新結果
- [ ] T048 建立 `frontend/src/components/CurrencyPairInput.tsx`：雙下拉 + 手動輸入 `USD/JPY` 解析 + Submit 按鈕
- [ ] T049 在 `CurrencyPairInput.tsx` 加入前端檢查：不可同幣、不可空值、輸入需可解析為有效 base/target
- [ ] T050 建立 `frontend/src/components/RateChart.tsx`：Recharts `LineChart`，三條線、Tooltip、Legend、`connectNulls={false}`
- [ ] T051 建立 `frontend/src/components/DataQualityCard.tsx`：顯示 `recordCount/requestedCount`、`dateRange`、`source`、`requestedAt`、base/target 定義與 `1 {base} = {rate} {target}` 說明
- [ ] T052 在 `DataQualityCard.tsx` 實作完整 warning 顯示：針對所有非致命 `WarningCode` 提供對應文案與嚴重度配色
- [ ] T053 建立 `frontend/src/components/ErrorBanner.tsx`：處理 `CONNECTION_ERROR`、`UNSUPPORTED_CURRENCY`、`DATA_QUALITY_ERROR`、`VALIDATION_ERROR`，且不支援幣別提示需明確點出 Frankfurter/ECB 與 TWD 不支援
- [ ] T054 建立 `frontend/src/App.tsx`：整合 `CurrencyPairInput` → `useRates` → `RateChart` + `DataQualityCard` + `ErrorBanner`
- [ ] T055 實作 URL query string 同步：`?base=USD&target=JPY`，支援分享連結與瀏覽器上下頁
- [ ] T056 實作 loading skeleton、空狀態與資料來源說明，避免使用者誤解畫面靜止為查詢失敗
- [ ] T057 實作響應式版面：行動裝置下圖表與卡片改為垂直堆疊，圖表使用 `ResponsiveContainer`
- [ ] T058 手動驗收正常路徑：查詢 USD/JPY、EUR/GBP，確認圖表、MA 斷點、資料品質卡、URL 同步正常
- [ ] T059 手動驗收異常路徑：至少覆蓋資料不足、不支援幣別、連線失敗三種情境

---

## Phase 6: US4 — AI 分析（M4 + AnalysisPanel）⚠ P4，可省略

> **Story Goal**：系統基於實際顯示數據生成繁體中文分析，不含預測、換匯建議或超出資料支持的推論。  
> **獨立測試標準**：當 `recordCount >= 10` 且功能啟用時，`analysis` 才可能出現；若資料不足或 AI 服務不可用，主查詢仍成功回傳。

- [ ] T060 建立 `backend/src/services/ai.ts`：定義 `generateAnalysis(records, quality): Promise<string | null>`
- [ ] T061 實作 AI gating：未設定 `ANTHROPIC_API_KEY` → `null` + `AI_NOT_CONFIGURED`；`recordCount < 10` → `null` + `AI_BASIS_INSUFFICIENT`；`10-19` → 允許生成但必須附帶依據不足聲明；`>= 20` → 正常生成
- [ ] T062 實作 Claude API 呼叫與 prompt：system prompt 禁止預測/建議，user prompt 僅引用實際顯示資料並要求至少 2 個具體數字
- [ ] T063 在 `rates.ts` 串接 AI：未設定 `ANTHROPIC_API_KEY` 時寫入 `AI_NOT_CONFIGURED`；Claude 呼叫失敗時 `analysis = null` 且不得中止主流程
- [ ] T064 建立 `frontend/src/components/AnalysisPanel.tsx`：顯示 AI 分析、`AI 未設定` 提示或依據不足說明
- [ ] T065 在 `App.tsx` 整合 `AnalysisPanel`：所有使用者都必須看到 AI 狀態；未設定時固定顯示 `AI 未設定`
- [ ] T066 撰寫 `backend/tests/ai.test.ts`：驗證門檻判斷、prompt guardrails 與 non-blocking fallback
- [ ] T067 更新 `contracts/api.yaml` 與 `shared/types`：補齊 `analysis`、`AI_BASIS_INSUFFICIENT`、`AI_NOT_CONFIGURED` 契約

---

## Phase 7: Polish & Cross-Cutting Concerns

- [ ] T068 [P] 設定 `backend/package.json` scripts：`dev`、`build`、`test`、`start`
- [ ] T069 [P] 設定 `frontend/package.json` scripts：`dev`、`build`、`preview`
- [ ] T070 [P] 設定根目錄 scripts：`dev`、`build`、`test:backend`，並驗證 quickstart 能直接照做
- [ ] T071 驗證 `/api/currencies` 24h 快取行為與快取中繼資訊輸出是否一致
- [ ] T072 同步 `quickstart.md` 並新增 `installation.md`：提供安裝教學、AI 可選設定、TWD 不支援與 AI 未設定提示說明
- [ ] T073 同步 `data-model.md`：統一 `WarningCode` / `ApiErrorCode` 分流、`gapDates` 定義與 AI 顯示規則
- [ ] T074 執行最終驗證：backend 測試、frontend build、root level smoke check 全部通過
- [ ] T075 最終驗收：圖表、警告、錯誤、快取中繼資訊、AI 未設定提示與安裝文件均符合 MVP 與文件定義

---

## 實作策略（MVP 定義）

### MVP（最小可交付）= Phase 1 + Phase 2 + Phase 3 + Phase 4 + Phase 5

**完成條件**：
1. `GET /api/currencies` 回傳支援幣別清單，並揭露快取中繼資訊。
2. `GET /api/rates?base=USD&target=JPY` 回傳最多 30 筆升序資料，包含 `ma5`/`ma20` 與完整 `quality`。
3. 當資料不足時，系統以 warning 降級而非靜默失敗；當資料不可用時，系統以明確 `error` 結束查詢。
4. 瀏覽器可顯示三條線圖表、DataQualityCard、ErrorBanner 與 URL 同步。
5. AI 分析不列入 MVP 阻塞條件，可在 Phase 6 獨立追加。

**不列入本次 MVP 驗收**：
- 多來源比對與來源不一致仲裁
- TWD 或第二資料源擴充
- frontend 自動化測試（若未追加測試框架，則以 build + 手動驗收為準）

---

## 格式驗證摘要

- 總任務數：**75 個**
- Phase 1（Setup）：10 個
- Phase 2（Foundational）：9 個
- Phase 3（US1）：13 個
- Phase 4（US2）：13 個
- Phase 5（US3）：14 個
- Phase 6（US4）：8 個
- Phase 7（Polish）：8 個
- MVP 截止點：**T059**
- AI 可選階段：**T060-T067**
- 文件與驗收收尾：**T068-T075**
