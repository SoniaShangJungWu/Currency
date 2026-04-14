# Quickstart — 匯率查詢系統

## 前置需求
- Node.js >= 18
- npm >= 9
- Ollama（本機開源模型服務，選填）

> 如需完整逐步安裝教學，請參考 `installation.md`。

## 1. Clone & Install

```bash
git clone <repo>
cd Currency

# 安裝 backend 依賴
cd backend && npm install && cd ..

# 安裝 frontend 依賴
cd frontend && npm install && cd ..
```

## 2. 環境設定

```bash
# backend/.env
cp backend/.env.example backend/.env
# 選填：
# OLLAMA_ENABLED=true
# OLLAMA_BASE_URL=http://127.0.0.1:11434/v1
# OLLAMA_MODEL=llama3.2:3b
# PORT=3001
# FRANKFURTER_BASE_URL=https://api.frankfurter.dev/v2
```

Frontend 無需額外環境變數（透過 Vite proxy 連 backend）。

若要啟用 AI 分析，先準備本機模型：

```bash
ollama pull llama3.2:3b
```

## 3. 啟動

### 開發模式（兩個 terminal）

```bash
# Terminal 1 — Backend
cd backend && npm run dev

# Terminal 2 — Frontend
cd frontend && npm run dev
```

Browser: http://localhost:5173

### Production Build

```bash
cd backend && npm run build && npm start
cd frontend && npm run build  # dist/ 可靜態伺服
```

## 4. 使用方式

1. 在下拉選單選擇基底貨幣與目標貨幣
2. 點擊「查詢」按鈕
3. 系統顯示：
   - 最近 30 筆有效交易日匯率
   - MA5 / MA20 曲線圖
   - 資料品質卡（筆數、缺漏、可信度）
   - AI 分析（繁體中文）或 `AI 未設定` / `AI 服務暫時不可用` / `AI 分析依據不足` 提示

## 5. 支援幣別

使用 `GET /api/currencies` 取得完整清單，或查看頁面中的下拉選單。

> **注意**：TWD（台幣）不在 Frankfurter/ECB 支援清單內。當使用者查詢不支援幣別時，系統必須顯示醒目提示。

## 6. 測試

```bash
cd backend && npm test
cd frontend && npm run build
```

若交付版本後續補上 frontend 測試腳本，再執行 `cd frontend && npm test`。
