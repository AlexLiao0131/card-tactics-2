# PVP 共用戰場生命週期架構候選（尚未通過部署門檻）

## 基準與問題
- main: `dea7c8a3966f69c97d210f84026c0e1df1a796b0`。由 11/24 備份及歷次正式更新重建；以 GitHub tree 的路徑及 Git Blob SHA 清單摘要核對 340 個檔案：`js/` 127、`shared/` 1、`cloudflare-pvp/src/` 34、`cloudflare-pvp/tests/` 178。FNV-1a 摘要分別 e6b830b4、e259e83a、379c6ae8、4bcf9fac。不是完整含資產的 checkout。
- Cloudflare 上傳 log：舊 commit 81f5f9d，1161 測試、897 通過、264 失敗。新版 Worker 無法建置，INVALID_DECK 仍可能是舊 Worker 卡表拒絕新卡；未確認實際線上 Worker 版本，不能宣稱修復線上。
- EncounterEngine 將 map、units、createUnit 函式保存在 stageState.runtime，Worker structuredClone 失敗；PVP BEGIN_BATTLE 又另行生成生態怪，與共用 BattleSetupEngine 職責重複。舊測試透過 VM 移除 import 而遺失正式函式，部分舊測試以非模組方式執行 ESM。

## 本包實作
1. `monster-database.js` 遭遇事件保存純遊戲資料；trigger 明確接受當前 world 與 runtime callback。既有怪物生成規則不變。
2. `battle-setup-engine.js` 單一初始化及初次遭遇觸發；由呼叫者提供 UnitRuntimeEngine 實例，瀏覽器沿用原本 singleton。`pvp-canonical-setup.mjs` 以獨立 runtime 使用此入口，不另外生成地圖、卡牌或生態規則。
3. `stage-engine.js` 新增正式 `runBattleEvent` 統一 ENTER_TILE / ROUND_START 順序：地格環境處理、盾衛搭載與效果解除、森林靈魂同步，最後為既有 StageEngine 腳本與遭遇事件。單機與 Worker 的事件橋接都改用同一個入口。
4. `unit-runtime-engine.js` _runtimeMap 為非列舉執行期依賴；`pvp-engine-context.mjs` 每次命令/投影重新綁定房間當前 map 及 roster，不把 map 參考持久化於單位內。保留既有 PVP 伺服器權威、RNG、同步及命令檢查。
5. `pvp-headless-tactical.mjs` 移除重複初次生態生成，依序使用共用事件入口及持久化 state。無新角色白名單、無新遊戲資料庫、無角色數值改動、無跳過測試。
6. 舊 VM 測試改用正式 attackWeaponFor / AreaSpellMechanics 等 ESM 依賴，修復舊載入/路徑方式。既有架構契約更新至共用 StageEngine / BattleSetupEngine；新增所有可收藏卡牌牌組驗證、持久化遭遇及房間隔離的實測。

## 驗證
- Node v22.16.0。原始重建版本全套 npm test：1161 項，896 通過、265 失敗、0 跳過。
- 中間候選全套：1172 項，1021 通過、151 失敗、0 跳過。
- 最終候選全套 npm test：1182 項、1071 通過、111 失敗、0 跳過。未通過門檻，禁止宣稱可部署；測試數目因修復檔案級載入錯誤和新增測試而變化，不能把通過數差直接等同修復的遊戲 BUG 數。
- 最終重點測試（shared-world-lifecycle、pvp-engine-context、water-lurker-four-cell、pvp-canonical-setup、deck-intake）：30/30 通過。全套錯誤細項見同目錄 failure_report。
- 未實際部署 Cloudflare、未跑瀏覽器實機或 Babylon GPU、未驗證所有新角色對戰。未測試既有線上房間跨版本遷移。npm test 仍原樣保留。

## 尚未完成的架構收斂（阻擋正式上線）
- 技能、卡牌與整回合的其餘 PVP headless 分流還未統一；不可將此包視為完整單一核心。
- 仍需釐清實際規則問題 vs 舊測試 fixture（例如假設戰場只有雙方角色、未提供實際模組依賴）、技能調度的能力判定與 PVP 指令合法性、舊版本技能/模型/介面斷言。不要刪除失敗測試或削弱安全驗證。
- 下一步收斂共用 Action/Turn 流程：沿用既有 js 控制器，把單機與 PVP 的指令正規化及遊戲規則的執行歸同一正式入口；Worker 保留身分、合法指令、狀態交易、視野投影、網路同步，UI 只消費 Presentation。先逐一證明原有技能與實際行為一致，再移除重複 headless 路徑，禁止建立替代引擎或猜參數。待 100% 完整測試及真實雙端對戰通過後才部署。
- Cloudflare 建置監控須涵蓋 js/、shared/、cloudflare-pvp/，仍需使用者後台核對；本包未修改線上設定。

## 交付 / 回退
- 僅供候選分支或本地驗證；不建議覆蓋正式 main。完整替換檔已依 repo 原路徑打包，無需產生器。
- 回退包包含所有原有被替換檔案；若曾套用候選，再依回退包內 `DELETE_NEW_FILES.txt` 移除新測試與交接檔。回退仍需使用部署流程，不代表舊版通過建置。
- `manifest.json` 記錄原始及候選 Git Blob SHA；若 main 不再是基準，先重新核對，不盲目覆蓋。
