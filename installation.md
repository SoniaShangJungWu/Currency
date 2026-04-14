# Installation Guide — 匯率查詢系統安裝教學

本文件提供從零開始安裝本系統的步驟，適合交付後給使用者或接手維護的工程師使用。

---

## 1. 安裝前需求

- Node.js 18 以上
- npm 9 以上
- 可連線外部網路，用於存取 Frankfurter API
- 若要啟用 AI 分析：本機已安裝並執行中的 Ollama

> AI 分析為選配功能。若未安裝或停用 Ollama，系統仍可正常使用匯率查詢、MA 與資料品質檢查。

---

## 2. 取得專案

```bash
git clone <repo-url>
cd Currency
```

若你是直接收到壓縮檔，請先解壓後再進入專案根目錄。

---

## 3. 安裝相依套件

### Backend

```bash
cd backend
npm install
cd ..
```

### Frontend

```bash
cd frontend
npm install
cd ..
```

若專案根目錄後續提供整合 script，也可以直接使用根目錄安裝與啟動流程；但最基本安裝方式以上述兩段指令為準。

---

## 4. 設定環境變數

先建立 backend 環境檔：

```bash
cp backend/.env.example backend/.env
```

接著編輯 `backend/.env`：

```env
PORT=3001
FRANKFURTER_BASE_URL=https://api.frankfurter.dev/v2
REQUEST_TIMEOUT_MS=10000
OLLAMA_ENABLED=true
OLLAMA_BASE_URL=http://127.0.0.1:11434/v1
OLLAMA_MODEL=llama3.2:3b
```

欄位說明：

- `PORT`: backend 啟動埠號，預設 `3001`
- `FRANKFURTER_BASE_URL`: 匯率資料來源
- `REQUEST_TIMEOUT_MS`: 對上游 API 的 timeout 設定
- `OLLAMA_ENABLED`: 選填；若設為 `false`，前端會顯示 `AI 未設定`
- `OLLAMA_BASE_URL`: Ollama OpenAI-compatible endpoint，預設 `http://127.0.0.1:11434/v1`
- `OLLAMA_MODEL`: 要使用的本機開源模型，預設 `llama3.2:3b`

### 啟用 Ollama

若你要使用 AI 分析，請先安裝並啟動 Ollama，然後下載預設模型：

```bash
ollama pull llama3.2:3b
```

若你偏好其他開源模型，也可以改成例如 `qwen`、`gemma` 等 Ollama 支援模型，並同步修改 `OLLAMA_MODEL`。

---

## 5. 啟動系統

### 方式 A：分開啟動 backend / frontend

Terminal 1:

```bash
cd backend
npm run dev
```

Terminal 2:

```bash
cd frontend
npm run dev
```

啟動後，預設可在 [http://localhost:5173](http://localhost:5173) 開啟前端畫面。

### 方式 B：使用根目錄整合 script

若交付版本已提供根目錄 `package.json` 的整合指令，可直接執行：

```bash
npm run dev
```

---

## 6. 安裝完成後如何確認

完成啟動後，請檢查以下項目：

1. 前端頁面可正常開啟。
2. 能查詢如 `USD/JPY`、`EUR/GBP` 等支援幣別對。
3. 畫面可顯示匯率折線、MA5、MA20 與資料品質卡。
4. 若 `OLLAMA_ENABLED=false`，畫面應顯示 `AI 未設定`。
5. 若 Ollama 尚未啟動或模型未下載完成，AI 面板應顯示服務暫時不可用，但匯率查詢仍可正常使用。
6. 若查詢 `TWD` 或其他 Frankfurter/ECB 不支援幣別，畫面應顯示醒目錯誤提示。

---

## 7. 常見問題

### Q1. 為什麼看不到 AI 分析內容？

可能原因：

- 尚未啟動 Ollama，或尚未下載 `OLLAMA_MODEL`
- 資料筆數不足，系統判定 `AI 分析依據不足`
- AI 服務暫時不可用

若未設定 API Key，這是預期行為，系統仍可正常查詢匯率資料。

### Q2. 為什麼 TWD 不能查？

因為 Frankfurter/ECB 資料集不支援 TWD。這不是安裝失敗，而是資料來源限制。

### Q3. 為什麼畫面顯示的不是今天的匯率？

系統使用 Frankfurter/ECB 最新可用交易日資料，時間基準採 UTC，不保證等於你所在地的「今天」。

---

## 8. 交付建議

交付給使用者時，建議至少一併附上：

- `installation.md`
- `quickstart.md`
- `.env.example`

這樣使用者可以先依本文件完成安裝，再用 `quickstart.md` 進行快速啟動與基本操作。
