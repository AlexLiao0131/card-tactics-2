# PVP 回歸測試收斂與 Worker 建置交接

## 基準與驗收
- main：`4f4ef0fbc8edc6f47644e3bb679b538bc449126a`，2026-12-02 04:13:32 UTC。重新確認 main 無新增提交。
- 依歷次更新包重建基準。js 127、shared 1、PVP src 34、tests 179 檔案的排序路徑與 Git blob SHA 摘要與遠端相符。
- 完整 `cd cloudflare-pvp && npm test`：1183 項，1182 通過、1 失敗、0 跳過、0 取消。Node v22.16.0，76.45 秒。唯一失敗是本地重建專案未包含煉金術士立繪；測試未變更。遠端 Git tree 已確認 `assets/images/cards/heroes/alchemist.PNG` 存在，Git blob `199e1658755e96a20a37a0abf6fc942e61cd2304`，2294401 bytes。並未取得其二進位原檔，未以其他圖片替代，不能宣稱本地 100% 或 Worker 已部署成功。請以 Cloudflare 重新建置日誌驗收。

## 正式程式變更
- `js/card-database.js`：恢復已被獸族卡包引用、原表卻遺失的 `steal_hand_card`。完整定義來源歷史 commit `1aa0b4f3b8549aa8482b2c0a5cff7497ced64ad7`、`b574be431db87d2bb0d74c3a1f0363429a830fb4`，消耗 5 水晶、STEAL_HAND；不另建 PVP 資料庫。現有 Worker 手牌偷竊與拒絕非法指令測試通過。
- `js/tactical-action-controller.js`：共用 map skill 入口拒絕空技能，避免退役技能或過期 UI 指令進入執行。
- `cloudflare-pvp/BUILD_SETTINGS.md`：記載 cloudflare-pvp/*、js/*、shared/* 三個 Includes；不是自動更新 Cloudflare 的設定。Build `npm test`、Deploy `npx wrangler deploy` 不變。

## 測試更新與規格依據
- 奧菲：使用者 2026-11-14 明確要求先刪除有 bug 的多重箭。維持技能及 loadout 原狀。歷史 PHYSICAL_VOLLEY 定義只作為退役機制測試輸入，不註冊於正式資料；仍驗證單次消耗、命中敵軍、友軍不受傷及重複拒絕。
- 德魯伊：月相只影響星能累積，保留正式星能規格，舊憤怒已移除；四英雄 VFX 清單納入既有兩個德魯伊水系路由。濕度驗證改取共用 resourceAppearance 而非廢棄 CSS 常數。
- Worker/UI：正式技能 ID、伺服器 aimOptions、固定區域與可拖曳瞄準的確認操作；重複確認不送第二個命令。幻象反擊 fixture 正面朝向攻擊者，避免背襲下官方自主反應優先防禦造成測試錯判。飛行 fixture 使用 VerticalMobilityEngine.setMode 正式切換飛行。
- 六維：44 個角色及 37 組歷史數值全部核對，不改數值。黑劍仍只有 counterOnly 招架，正式一般防禦選單不得出現。Star iron 測試讀完整共用 ES module 圖；修正舊相對路徑。
- Babylon/地形/日誌：更新失效的 fixture 快取欄位、函式簽名及共用可見性守門斷言；保留所有測試，並無停用、skip 或 todo。

## 上傳與驗收
1. 將 UPDATE ZIP 中檔案依原路徑覆蓋至 main，包含 tests；無須刪檔、不必重新上傳前兩包。不要覆蓋 assets、wrangler secret 或設定其他 Worker。
2. Cloudflare 控制台確認 Build watch paths 三項及原 npm test，重新建置最新 commit。預期完整 repo 中立繪存在時通過，但以實際 build log 為準。
3. 實際雙裝置驗證新角色出擊整備、開場、技能、回合及重連；單機及 battletest 同步冒煙測試。此處未執行真實瀏覽器、Cloudflare 或雙端實測。
4. 回退：ROLLBACK ZIP 包含所有 21 個修改檔案在上述 main 的原始內容。回退不須刪除程式檔，handoff 可保留。若 main 再有新修改，須先合併比對，不能直接覆蓋新提交。

## 邊界
本次收斂已知建置回歸，不代表所有 Worker 調度層均已移除或遊戲無 bug。保留正式伺服器權威和既有共用引擎，未改角色數值、UI 遊戲功能或新增平行引擎。未直接推送 GitHub 或部署 Cloudflare。
