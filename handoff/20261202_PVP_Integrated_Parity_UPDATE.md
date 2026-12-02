# PVP 與單機共用流程整合更新（2026-12-02）

## 基準與交付
- GitHub main: `fbd900a6ecdab3a46a5452f8621cc75ca8a414ef`。重建自 11/24 備份及後續更新包，核對 js 127 支、shared 1 支、Worker src 34 支、測試 179 個檔案；基準路徑與 Git blob 雜湊摘要一致。打包前再以 GitHub compare 確認 main 無新提交。
- 交付 24 個完整覆蓋檔、2 個新增測試檔及本交接。全部以原始 repo 根目錄相對路徑提供。無須刪除原有檔案。不要覆蓋圖片或其他未列檔案。更新包包含測試，避免 Cloudflare build 跑到舊手動回合假設的 fixture。
- 未直接推送 GitHub、未操作 Cloudflare 部署。請把本包一次上傳 main，維持既有自動 build / deploy 設定，待 Worker 成功後兩台手機開新房實測；舊房間跨版本遷移沒有驗證。若 Cloudflare 建置失敗，不強制發布，保留已成功的 Worker。

## 根因與實作
1. `js/card-phase-controller.js`：共用卡牌合法性、實際施法地格、可用牌判斷；明確以當前 P/E 陣營映射部署所有者，不假設每個人都是 PLAYER。判定包含水晶、可部署地格、施法 LOS / 範圍、水域限制與偷竊時對手手牌。單機原本的視覺阻塞、選牌與換牌保留。
2. `js/card-phase-engine.js`：共用牌庫／手牌均耗盡時的跳過規則，不新增水晶成長或改角色數值。`js/battle-presentation-controller.js` 使用同一施法地格判斷。
3. `cloudflare-pvp/src/pvp-headless-tactical.mjs`：每個已接受權威指令完成後，在同一交易內檢查是否應切換階段；自動切換直接重用既有 END_CARD_PHASE / END_TACTICAL_PHASE 命令，不複寫回合規則。檢查雙方，包含開始戰鬥、新回合、最後一次部署或行動；等待反應、血液記憶、附魔後續與未提交移動時不切換。與單機 allFinished 規則一致，沒有可行動單位的空軍隊不自行無限跳過；一次操作最多自動走四個階段以避免死循環。手動按鈕保留。未改任何正式技能數值。
4. `pvp-headless-instant-cards.mjs`、`pvp-headless-targeted-cards.mjs`：實際 pending card 狀態，只有 Worker 權威交易完成後才統一檢查階段；`pvp-headless-turns.mjs` 使用共享 beginRound。
5. Core 攻擊技能的候選來源改用既有 runtime 技能及效果清單，仍保留原合法攻擊分類與資源驗證，未開放不受支援的複合攻擊。
6. `js/encounter-reward-engine.js`、`js/death-lifecycle-engine.js` 與 Worker：遭遇卡獎勵接回正式引擎，使用權威 RNG、正確座位卡牌狀態、私有日誌；兩邊深海女王的收服及洪水卡獎勵均有測試。幻象內禁止真正發放獎勵。部署後補勝負檢查。
7. `js/card-hand-ui.js`、`js/pvp-lobby.js`、`js/pvp-tactical-ui.js`：權威可用卡牌 ID 隨私有視圖同步，階段或操作方改變時清除過期瞄準、卡牌預覽與選擇，反應識別使用正確 defenderId；保留現有 UI。演出事件於原指令及各自動階段後收集，跟同一 revision 提交，沒有用手機模擬按結束。
8. `js/card-database.js`、`canonical-deck-rules.mjs`、`worker.mjs`、`pvp-lobby.js`：共用卡牌資料庫產生穩定 catalogVersion 指紋；新版客戶端提交版本時，Worker 不一致會拒絕且回報版本錯誤。INVALID_DECK 保留原代碼，增加原因、未知卡牌 ID／索引等診斷。舊客戶端仍使用原牌組驗證；指紋不是身分或安全憑證，沒有放鬆正式合法性驗證。舊 Worker 可能不認得此版本欄位，不能把版本診斷誤認為自動部署功能。

## 測試
- 既有完整回歸 `cd cloudflare-pvp && npm test`：1183 項，1182 通過，1 項失敗，0 跳過。唯一失敗 `alchemist-3v-character.test.mjs:30`，因本地重建備份缺少 `assets/images/cards/heroes/alchemist.PNG`。GitHub main tree 已核對此原檔存在（blob `199e1658755e96a20a37a0abf6fc942e61cd2304`，2,294,401 bytes），未複製替代圖、未略過測試或修改該斷言。
- 新增 `pvp-auto-phase-contract.test.mjs`（完整回歸啟動後寫入，另以 `node --test tests/pvp-auto-phase-contract.test.mjs` 執行）：4/4 通過。包含牌庫耗盡、空軍隊防死循環、未完成選擇不切換、雙方卡牌合法性及收服獎勵私有同步。
- 合計兩次測試 1187 項中 1186 項通過；不是在具完整資產的正式環境跑到 1187/1187。現有反擊、幻象、雙方對戰至 Core 勝利、技能、持久化、重連、道具等測試仍保留。因自動換回合規則改變而修正既有手動操作流程與測試 fixture，沒有停用測試或放鬆權威判定。兩個測試原始 log 可供比對；新增 reserve actor helper 只在測試使用，不進入正式引擎。

## 邊界與尚未驗證
- 本包完成上述整合，不等於全部 PVP/單機 1:1。仍存在 PVP 專屬技能操作分類／複合技能轉接、部分只在本地庫存的道具權威及跨房間持久化差異；不得為對齊單機而信任客戶端庫存。原有不受支援卡牌效果與技能未憑空新增規則。
- 未執行實體 iPhone 雙端、Babylon GPU 逐幀、網路抖動、整場每個角色每個技能實測；即使 Node 測試通過，也不能保證全部動畫時序 1:1。特別驗收最後一招動畫、反應選單、卡牌預覽、回合自動切換。PVP 仍保留必要的 Worker 轉接，沒有新建平行規則引擎。
- 本地資產缺失是唯一測試阻礙，但 Cloudflare 是否成功仍須實際 build log 確認。

## 回退
- 回退包只有本次 24 個覆蓋檔的原始內容；新增的 2 個測試檔必須一起刪除，詳見回退包內的 `handoff/20261202_PVP_Integrated_Parity_ROLLBACK.md`。這是備用，不要與更新包一起上傳。也可用 GitHub revert 整次提交。
