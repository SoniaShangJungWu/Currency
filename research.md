# Research Report — 匯率查詢 Full-Stack Web 系統

> Generated: 2026-04-14  
> Resolves all NEEDS CLARIFICATION from Technical Context

---

## 1. 資料來源選型

### Decision
**Primary API**: `api.frankfurter.app`（Frankfurter，歐洲央行 ECB 資料）

| 項目 | 說明 |
|------|------|
| 基底貨幣 | EUR（可指定 base） |
| 支援幣別 | ~33 種（USD, JPY, GBP, CHF, AUD, CAD, CNY, KRW, SEK, NOK, DKK … 不含 TWD） |
| 歷史資料 | 1999 年至今 |
| API Key | **不需要** |
| Rate Limit | 無限制 |
| 端點格式 | `GET /YYYY-MM-DD..YYYY-MM-DD?base=USD&symbols=JPY` |

### Rationale
- 免費、無需 API Key、無流量上限，最適合 Demo/考試環境
- ECB 資料可信度高，來源明確（可在 UI 標示）
- 歷史資料豐富，回傳格式 JSON 結構清晰

### TWD 缺失的處理
TWD 不在 ECB 資料集內，Frankfurter 不支援。系統應：
1. 從 API 取得支援幣別清單，動態顯示於 UI
2. 若用戶輸入不支援的幣別，顯示明確錯誤：「此幣別不在支援清單內，請參考支援幣別列表」
3. 不回傳空白或誤導性資料

### Alternatives Considered
| API | 排除原因 |
|-----|---------|
| exchangerate.host | 2024 年後轉為付費，免費層不穩定 |
| openexchangerates.org | 免費層固定 USD base，月上限 1,000 次，需 API Key |
| 台灣央行 | 僅有 NTD/USD，需網頁 Scraping，非標準 API |

---

## 2. 「有效日期資料」定義

### Decision
**有效日期資料 = API 實際回傳該日期之匯率紀錄**

### Rationale
- Frankfurter 只在交易日（歐洲工作日，ECB 公告日）發布資料，週末和假日自動無資料
- 採用「API 有回傳即為有效」，避免在系統層自行定義假日曆（各國不同）
- 「30 筆有效日期資料」= 最近 30 個 API 有回傳資料的日期

### 邊界情況
| 情況 | 系統行為 |
|------|---------|
| 資料筆數 < 30 | 顯示實際筆數，警告 MA20 / MA5 可能無法計算 |
| 某日 API 無資料（假日/週末）| 自動被跳過，不計入 30 筆 |
| 日期缺口過大 | UI 明確標示缺口，不補值 |

---

## 3. Moving Average 定義

### Decision
- **MA5** = 最近 5 筆匯率的算術平均值（滾動窗口，逐筆計算）
- **MA20** = 最近 20 筆匯率的算術平均值（滾動窗口，逐筆計算）
- **不足** = 資料筆數 < 5 時 MA5 無值；< 20 時 MA20 無值
- 圖表中，無值的位置不繪製線段（斷點 gap）

### How MA is Calculated (Example with N=30 records)
```
record[i].MA5  = avg(record[i-4..i].rate)   (i >= 4)
record[i].MA20 = avg(record[i-19..i].rate)  (i >= 19)
```

---

## 4. AI 分析約束

### Decision
使用 Claude API（`claude-sonnet-4-6`）生成 AI 分析，prompt 嚴格限制：
1. 僅提供系統計算出的數據（30 筆日期、匯率、MA5、MA20）
2. 禁止推測、預測、換匯建議
3. 必須引用至少 2 項具體數字
4. 資料不足（< 20 筆）時提示「依據不足，分析僅供參考」

---

## 5. 技術棧決定

| 層 | 選型 | 理由 |
|----|------|------|
| Backend | Node.js + Fastify + TypeScript | 輕量，適合 API Proxy + AI 整合 |
| Frontend | React + TypeScript + Vite | 快速開發，生態豐富 |
| Chart | Recharts | React 原生，支援自訂 MA 曲線 |
| AI | @anthropic-ai/sdk | Claude API 官方 SDK |
| Styling | Tailwind CSS | 快速佈局，無額外配置 |
| Monorepo | Turborepo (optional) / 單 repo with `/backend` `/frontend` | 簡單雙目錄結構即可 |

---

## 6. 資料可信度指標（UI 呈現）

每次查詢結果需附帶「資料品質卡」：
- 實際筆數 / 請求筆數（30）
- 日期範圍（最早 ~ 最近）
- MA5 可計算：是 / 否
- MA20 可計算：是 / 否
- 資料來源：Frankfurter API（ECB）
- 查詢時間（UTC）
