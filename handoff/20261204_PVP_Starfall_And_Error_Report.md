# Card Tactics 2.0｜PVP 星隕、空間折疊落點與錯誤回報

## 基準與上傳
- 基準：GitHub main `884acbc`，與本次聊天功能實戰版本同一系列。沿用現有對戰 Worker、連線與資料，沒有新增 Worker、Build Settings、API Key 或 storage migration。
- 將 UPDATE 內檔案按原路徑上傳，最好同一 commit，等待 GitHub Pages 與 Cloudflare Workers Builds 都成功再重整。
- 分開上傳時：先改 `shared/pvp-room-chat.mjs`（新增共用 helper，與舊版相容）；再上傳 `cloudflare-pvp/`；最後上傳 `js/`、`css/`、`index.html` 和 `handoff/`。整個 UPDATE 的檔案都要傳，ROLLBACK 不要上傳。
- 回退用 GitHub Revert 或 ROLLBACK 中同基準完整原檔，不要覆蓋之後同路徑的新開發。

## 根因與修正
- 德魯伊的技能星隕（`avreshi_starfall`）不是牌組卡牌星隕。原本的星隕會走共用 `AreaSpellMechanics.resolveShockwave`。PVP 地格技能橋接沒有提供 `applyForcedMovement`，即使合法、甚至外圈無人仍會拋錯。接回既有 `BattleEnvironmentController.applyForcedMovement`，保留原星能、內圈傷害、外圈震波及地形規則，不在 PVP 複製規則。
- 空間折疊：原對戰匯出的瞄準記錄只有 Worker 的 51 個可選地格，不含玩家實際點下的落點或伺服器拒絕碼，不能斷言原局是什麼拒絕。以相同地圖種子重建六個位置，328 次合法落點的伺服器執行都成功。另找到非拖曳地格技能原先會讓未認證的落點送到 Worker；修成和範圍瞄準一樣，僅允許最新 Worker 標亮格。沒有放寬伺服器校驗。
- 未更改煉金術士、認知污染、其他技能或單機規則。

## 自動錯誤回報
- 任何拒絕的對戰指令，原操作者的聊天欄會自動出現「系統・僅自己可見」，帶能辨認的技能、回合與代碼。聊天關著只亮小紅點，不跳窗、不搶操作。
- 聊天欄勾選「自動分享錯誤碼與回合給同房對手」後，只送回合、錯誤代碼和由 Worker 判定的座位，不送技能／手牌／目標座標／房號／權杖。預設關閉、換房／重整要重選；同頁短線重新連線沿用，取消後立即以同連線事件更新。分享每席每秒至多一則，私人本地回報不受分享限制。
- 這不是聊天正文，不另開 HTTP 呼叫、不寫進資料庫，不改對戰 revision。僅在已開啟既有「開發者診斷」時，匯出的 `pvpCommandRejections` 保留最近 32 則自己的拒絕，帶技能 ID、指令、回合與版本；不存聊天對話或座標。

## 驗證
- 正式規則裁決測到星隕合法出手、星能正確扣一次、原外圈震波有作用。同地圖種子、六個重建站位共 95 個合法瞄準，修前全部失敗，修後全部成功。空間折疊另驗證了前端不送出未認證格。
- 本機 Wrangler / workerd，兩個真 WebSocket 開房、整備、進戰場後測到：預設私人、開啟分享時對手只收最小欄位、關閉後停止、拒絕不推進版本。Worker dry-run 通過；未部署或在正式房間驗證修後版本。
- 完整測試：1,273／1,273 通過，0 失敗、0 跳過。
