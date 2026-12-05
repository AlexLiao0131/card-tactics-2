# Card Tactics 2.0｜合作入口部署阻塞與交付門檻

## 根因與本次修改

- 基準：GitHub main `cef50aebdb5096c18f38325d4ad21d915a74b3fb`。Cloudflare Production Build 在 `npm test` 中 1372/1375 通過，退出於 build 指令，未進 deploy。Dashboard 變數部署成功只換了設定，沒有證明 GitHub 新程式已部署。
- 豹形狂舞：舊測試要求 Renderer 含寫死四段的算式，改測正式 Renderer 對四個節拍實際交替揮動武器，以及提早結束時不假播第 4 擊；呈現不能改戰鬥座標。
- 女聖殿騎士：過時的假 Renderer 缺新增的 `applyFigureAttackBeat`，改繼承實際 Renderer 原型，保留起手、下砍、身體前進與魔法類型的原驗證。
- 莉維亞：正式權威的一次攻擊事件帶 `transitCommitted` 和已提交路徑；另有 `LIVIA_FLURRY_PATH` 提供特效。測試改為捕捉同一份攻擊收據，確認四接觸、實際扣血、單次消耗、每個合法落點、Renderer 本體和腳底標記跟隨及同步到最終座標；確認不另播一筆 MOVE。其餘阻塞格、死亡提早結束、既有 VFX 測試保留。
- 不更動戰鬥規則、角色、資料庫、Renderer、既有 PVP 或合作 UI。沒有略過測試。
- 新 GitHub workflow 於 PR 跑同一 `npm test`，Pages 發佈也須等同一工作通過。Cloudflare 現有 `npm test` 保留，不以 GitHub Actions 部署 Worker。正式合併阻擋須於 GitHub Ruleset 要求 PR 及檢查 `Worker regression (npm test)`；Ruleset 沒在本包中設定。
- Wrangler 保留控制台變數，避免透過 GitHub 重新部署時丟失已手動開啟的合作測試旗標。它不會另開旗標，也不會讓 Production 自動開啟合作。使用版本以設定檔及 Cloudflare Dashboard 共同確認。

## 上傳、驗收與回退

1. 以同一個 commit 合併相對於基準的全部更新，不要將另一聊天的舊包交叉覆蓋。確認兩個 `.github/workflows/` 路徑都進 GitHub；iPhone 若解壓後看不到隱藏資料夾，進 GitHub 的對應路徑更新 YAML，不能改存到根目錄。
2. GitHub 檢查通過與 Pages 部署成功後，在 Cloudflare Worker Builds 確認同一 Git commit 已 build、deploy 成功，去 `/health` 檢查 `coopBattleTest: true`，再從首頁實際開房。若仍無合作能力，檢查活動版本與旗標，不重傳舊包。
3. 後續啟用 GitHub main Ruleset，要求 PR 與上述必經檢查。Cloudflare 與 Pages 各自的檢查保留，不把一邊成功當成兩邊已上線。
4. 回退優先 revert 這次單一提交。手動 ROLLBACK 僅復原本包修改的 6 個基準檔，另外刪除新 workflow 與本交接；相同檔案若有別人後續提交，應合併回退，不覆蓋。Cloudflare 線上配置及任何實際部署都未由本次變更操作。

## 本次驗證

- Node 24.22.3，執行 Cloudflare 相同的 `cd cloudflare-pvp && npm test`：1376/1376 通過，0 失敗、0 略過。包含正式 Durable Object 的雙人反應、私有收據、重連和合作技能回歸。
- 390×844 Chromium + 本地 Wrangler：正式遊戲首頁用 2 真人＋2 內建 AI 開房並同步進 16×12 迷宮；房主下「守住」，另一真人收到聊天但無操作權。另實際從首頁進迷宮，完成瑟拉菲娜血影瞬襲及血液記憶選擇。開關缺席／Worker 無法連線時，確認合作按鈕仍正確停用，普通 PVP 入口仍可選。
- Wrangler 本地 dry-run 445.87 KiB gzip，未上傳；GitHub YAML 已本地解析檢查依賴，尚未在 GitHub 執行。未做 Production 部署，不以本地成功代替線上驗收。
