# 設計問答補充

## Q1. 請將本系統拆解為主要模組（最多 6 個）

| # | 模組 | 職責 |
|---|------|------|
| 1 | **Data Fetcher** | 呼叫 Frankfurter API，取得指定幣別對的歷史日期→匯率 map；處理查詢窗口（往前 60 天取最後 30 筆） |
| 2 | **MA Calculator** | 純函數計算 MA5 / MA20（滾動窗口）；不足時回傳 null；與資料來源解耦 |
| 3 | **Quality Inspector** | 評估資料完整性：筆數、日期缺口偵測、MA 可用性；輸出 `DataQuality` + `Warning[]` |
| 4 | **AI Analyzer** | 組裝嚴格受控的 prompt → 呼叫 Claude API → 回傳繁體中文分析；依 Quality 判斷是否生成 |
| 5 | **API Server** | Fastify routes（`/currencies`, `/rates`）；串接上述 4 個模組；輸入驗證、錯誤格式化 |
| 6 | **Frontend UI** | 幣別輸入、Recharts 圖表（匯率 + MA5 + MA20）、DataQualityCard、AI 分析面板 |

依賴方向：`UI → API Server → [Data Fetcher, MA Calculator, Quality Inspector, AI Analyzer]`  
MA Calculator 與 Quality Inspector 無外部 I/O，可獨立單元測試。

---

## Q2. 本題中有哪些需求或定義可能存在模糊處？你如何定義？

### 1. 「有效日期資料」——最核心的模糊點
規格要求排除無效資料，但未定義「有效」。可能的解讀：
- 只取工作日？哪個國家的工作日？
- 若某工作日 API 無資料算缺漏還是跳過？

**本系統定義**：以 API 實際回傳的日期為準（ECB 公告日 = 歐洲工作日）。不補值、不插值。理由：自行維護假日曆不在 3 小時可信範圍內，且 ECB 資料的「有無」本身即為最可靠的有效性判斷依據。

### 2. 「最近 30 筆」——30 個什麼？
30 個日曆天？交易日？還是 API 回傳的資料筆數？

**本系統定義**：30 筆有效資料紀錄（API 有回傳的日期）。查詢窗口設為往前 60 個日曆天，再取最後 30 筆。

### 3. MA 的計算基礎
MA5 是「30 筆中每筆往前數 5 筆」還是「另外抓更多歷史資料」？

**本系統定義**：在取得的 30 筆資料就地滾動計算。第 1~4 筆的 MA5 為 null，圖表斷點不連線，並在 DataQualityCard 中說明。

### 4. AI 分析的「可信前提」底線
規格說「資料不完整時不應輸出誤導結果」，但未定義門檻。

**本系統定義**：
- `< 10 筆` → 不生成，回傳 null + `AI_BASIS_INSUFFICIENT`
- `10–19 筆` → 生成，但 prompt 要求標注「MA20 依據不足」
- `≥ 20 筆` → 正常生成

### 5. 輸入格式（匯率代碼 vs 貨幣對）
「USDJPY」、「USD/JPY」、還是分開的 base + target？

**本系統定義**：UI 採用分開的兩個欄位（搭配支援幣別下拉），同時接受手動輸入並解析 slash 格式。理由：分開欄位可即時驗證各幣別是否受支援，避免整串輸入後才報錯。

### 6. `/api/currencies` 的回傳格式
前後端若一邊用 `Record<string, string>`、一邊轉陣列，後續容易漂移。

**本系統定義**：`GET /api/currencies` 統一回傳：
- `currencies: Array<{ code: string; name: string }>`
- `fetchedAt: string`
- `stale: boolean`

理由：排序、下拉選單渲染與型別同步都更穩定。

### 7. `/api/rates` 的 `count` 是否開放
若完全不開放，測試與未來擴充較不方便；若 UI 也開放，會讓規格焦點偏離。

**本系統定義**：API 保留 `count` 參數，預設 30、最大 30；前端正式 UI 固定查 30 筆，不提供使用者調整。

### 8. 匯率方向怎麼解讀
使用者容易把 `base`/`target` 方向看反。

**本系統定義**：所有畫面與文件統一使用  
`1 {base} = {rate} {target}`  
例如 `base=USD&target=JPY` 時，`rate=143.2` 表示 `1 USD = 143.2 JPY`。

### 9. 「最近」的時間基準
若 backend 用本地時區，使用者又在不同地區，容易出現查詢窗口邊界不一致。

**本系統定義**：
- backend 一律用 **UTC** 計算查詢窗口與 `requestedAt`
- `latest` 代表 Frankfurter/ECB 最新可用交易日
- 不保證等於使用者所在地的「今天」

### 10. 快取與 stale 資料策略
所有 endpoint 都自動用舊資料補上，看似穩定，但會隱藏資料時效問題。

**本系統定義**：
- `/api/currencies` 可在 upstream 不可用時回傳 stale cache，但必須明示 `stale: true`
- `/api/rates` 預設不做靜默 stale fallback；除非未來新增顯式 stale 契約，否則直接回錯誤

### 11. 不支援幣別與 TWD
Frankfurter/ECB 不含 TWD，如果只回一般錯誤，使用者很容易以為系統壞掉。

**本系統定義**：
- 明確標示：本系統 **不支援 TWD**
- 查詢 Frankfurter/ECB 不支援幣別時，必須顯示醒目提示
- 錯誤文案需直接指出「Frankfurter/ECB 不支援此幣別」

### 12. AI 未設定時的前端行為
若只靠 `analysis === null`，無法區分「資料不足」與「AI 根本未設定 / 已停用」。

**本系統定義**：
- 所有人都必須看得到 `AI 未設定` 提示
- 建議 backend 以非致命狀態碼 `AI_NOT_CONFIGURED` 傳遞給 frontend
- 若 AI 已設定但資料不足，再顯示 `AI_BASIS_INSUFFICIENT`
- 若 Ollama 服務未啟動或模型未下載，`analysis` 可為 `null`，frontend 顯示「AI 服務暫時不可用」

---

## Q3. 若時間不足，你會優先完成哪三件事？放棄哪一件？為什麼？

### 優先完成的三件事

**1. Data Fetcher + MA Calculator（後端核心）**  
資料取得與指標計算是整個系統的根基。沒有可信的數字，圖表和 AI 分析都無從建立。這兩個模組皆為純邏輯，可以快速單元測試驗證正確性。

**2. 圖表 + DataQualityCard（前端核心展示）**  
規格明確要求「匯率走勢圖 + MA5/MA20 曲線」，且 DataQualityCard 是讓使用者理解資料可信度的關鍵輸出。沒有這兩個，系統不算滿足功能需求。

**3. Quality Inspector + Warning 系統**  
規格特別強調「當資料不完整時應明確提示」。若跳過這個模組，系統可能在資料不足時輸出無意義的圖表或誤導性 AI 分析，直接違反規格的可信度要求。

### 放棄的一件事：AI Analyzer

**理由**：
- AI 分析是加分項，不是核心功能展示路徑
- Claude API 需要有效 API Key 與外部網路環境
- 相比之下，「沒有 AI 分析但圖表正確」遠比「有 AI 分析但數字錯誤」可信
- 若未配置 AI，前端仍需顯示明確的 `AI 未設定` 提示，避免讓使用者誤以為功能壞掉

---

## Q4. 若資料來源 API 出現以下情況，說明策略

> 背後決策原則：**寧可不顯示，也不顯示錯的。**

### 1. 連線失敗（Network Error / Timeout）

**偵測方式**：Fetch/Axios 拋出網路例外（`ECONNREFUSED`、`ETIMEDOUT`、HTTP 5xx）

**是否繼續計算**：
- `/api/rates`：否，中止查詢
- `/api/currencies`：若本地已有快取，可回傳 stale cache，但必須標示 `stale: true`

**提示使用者**：
- `/api/rates`：紅色 Banner「無法連線至資料來源（Frankfurter API），請確認網路狀態後重試。」
- `/api/currencies` stale：黃色提示「目前顯示的是快取幣別清單，可能不是最新資料。」

### 2. 回傳資料筆數不足（< 30 筆）

**偵測方式**：排序後 `records.length < 30`

**是否繼續計算**：是，但降級。
- 筆數 ≥ 20：正常顯示，MA20 可計算
- 筆數 10–19：顯示圖表，MA20 = null，AI 分析附免責聲明
- 筆數 < 10：顯示圖表，不生成 AI 分析

**提示使用者**：黃色警告卡，明示「實際取得 N 筆資料（請求 30 筆）」。

### 3. 日期排序錯誤（亂序回傳）

**偵測方式**：回傳日期與升序排序結果不一致

**是否繼續計算**：是，強制升序排序後繼續。

**提示使用者**：DataQualityCard 顯示「資料來源回傳順序異常，系統已自動修正排序。」

### 4. 欄位缺失或為空（rate = null / undefined / 0）

**偵測方式**：`rate > 0 && isFinite(rate)` 逐筆驗證

**是否繼續計算**：
- 無效筆數佔比 < 10%：排除後繼續
- 無效筆數佔比 ≥ 10%：中止計算

**提示使用者**：
- 黃色警告：「N 筆資料的匯率值異常，已從計算中排除」
- 紅色錯誤：「資料品質不足，無法產生可信結果」

### 5. 不支援幣別（含 TWD）

**偵測方式**：`base` 或 `target` 不在 Frankfurter/ECB 支援清單內

**是否繼續計算**：否。

**提示使用者**：紅色 Banner：「Frankfurter/ECB 不支援此幣別。TWD 不在支援清單內，請改查其他幣別對。」

### 6. 不同來源資料不一致（非本次 MVP 範圍）

> 本系統目前僅使用 Frankfurter API 單一來源，不存在跨來源比對問題。  
> 若未來擴充第二資料源，再設計差異仲裁策略；本次不納入 MVP。

---

### 策略總表

| 情況 | 偵測 | 繼續計算？ | 使用者提示層級 |
|------|------|-----------|--------------|
| 連線失敗（rates） | 網路例外 / 5xx | 否 | 🔴 紅色 Banner |
| 連線失敗（currencies） | 網路例外 / 5xx | 可回 stale cache | 🟡 黃色提示 |
| 資料不足 | `length < 30` | 降級繼續 | 🟡 黃色警告卡 |
| 日期亂序 | 排序比對 | 是（強制排序） | 🟡 黃色說明 |
| 欄位缺失/為空 | 逐筆驗證 | 條件繼續（< 10%） | 🟡 / 🔴 依比例 |
| 不支援幣別 / TWD | 支援清單驗證 | 否 | 🔴 紅色 Banner |
