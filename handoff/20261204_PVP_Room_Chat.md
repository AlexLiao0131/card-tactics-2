# Card Tactics 2.0｜PVP 房間聊天

覆蓋基準：GitHub main `ffa96d1bb92a290cbf28e86572c14b0d843a33a2`。本包不改單機、Gemini、技能判定、對戰事件／快照和配牌。

## 更新方式
1. 解開 UPDATE，把檔案按原路徑上傳到同一個 commit。若 GitHub 網頁一次只能編一個資料夾，先上傳 shared/pvp-room-chat.mjs，再上傳 Worker／測試，最後上傳網頁檔案。
2. 確認 Cloudflare Worker 的 Build / Deploy 成功。沿用現有 ROOMS、既有 WebSocket 及 SQLite，不用新 Worker、不用改 Build Settings、不用 migration 或 API Key。
3. 兩台裝置重新整理 GitHub Pages，開新房或重新連線既有房，讓新連線收到 chatVersion。舊 Worker 不會收到前端聊天指令，前端會顯示待更新。剛部署時仍在用舊版的對手應重新整理，否則不會顯示新聊天訊息。

## 使用與邊界
- 大廳點「房間聊天」；對戰內開右上既有戰場選單。共用同一個下方抽屜；關閉時只以小紅點提示新訊息，不另佔主畫面。
- 只對兩位已驗證且在線玩家轉送；每席每秒最多一則，每則最多 160 個 UTF-16 單位（部分 emoji 佔兩個）。快語與自訂字句共用同一路徑。
- 只留在目前網頁的最近 40 則；同頁短線重連保留已收到的訊息，重新整理／換房不保留，不補發離線期間的訊息。不輪詢、不把對話正文寫進資料庫。
- 對話來自獨立訊息類型：ROOM_CHAT／ROOM_CHAT_ERROR，不走 MATCH_COMMAND，不改權威版本、不重發戰場畫面。伺服器從現有驗證過的 WebSocket 判定座位，忽略客戶端自報的座位／房號；瀏覽器顯示純文字。

## 回退
- 建議用 GitHub Revert 回退本次上傳的 commit（保留其他更動）。
- 若手動回退，ROLLBACK ZIP 內是基準的七個原檔，可按路徑覆蓋。新增的 shared/pvp-room-chat.mjs 及本交接檔可刪除，也可留著（回退後不再引用）。如同一路徑已有後續開發，不要整檔覆蓋，應以 Git 回退本次差異。

## 驗證
- PVP 全套：1269 / 1269；隔離兩間房、座位不可自報、冷卻、超長拒絕、過期拒絕、休眠重建和聊天零資料庫讀寫皆有測試。客戶端收到聊天拒絕時不會清除進行中的對戰指令。
- Wrangler 4.171.0 打包 dry-run 通過；未部署。
- 用兩個 390×844 Chromium 手機視窗連本機 Wrangler／SQLite Durable Object：建立／加入房間、大廳雙向聊天、快語、字串純文字顯示、兩邊正式整備與準備、打開戰場聊天室、收到後亮紅點、關閉不佔據 HUD，均通過。未驗證實體 iPhone Safari 或正式 Cloudflare。
