# Workers Builds 設定值（直接複製到 Cloudflare 畫面）

本專案不需要手動申請 Cloudflare API Token。Cloudflare 的 GitHub 連線自行管理 Worker 部署授權；GitHub Actions 只負責 GitHub 驗證及 Pages，不從 GitHub Actions 部署 Worker。

- Repository：`AlexLiao0131/card-tactics-2`
- Branch：`main`
- Worker / project name：`card-tactics-pvp`（必須和 wrangler.jsonc 的 name 相同）
- Root directory：`cloudflare-pvp`（從 GitHub Repo 根目錄算起）
- Build command：`npm test`
- Deploy command：`npx wrangler deploy`
- Build watch paths（Settings → Build）：Includes `cloudflare-pvp/*`、`js/*`、`shared/*`；Excludes 空白。這些值必須在 Cloudflare 控制台設定，此文件不會自動修改控制台設定。
- 連線 URL：部署成功後，從 Cloudflare Worker 頁面複製真實 `workers.dev` 地址，填入 `js/pvp-config.js` 的 `PVP_API_BASE`。

不要手動建立 D1；這裡用的是 SQLite Durable Objects。不要修改原有 Gemini Worker。不要開啟未實作的 PvP 戰鬥操作。

完整繁體中文教程：專案根目錄 `【先看這份】Cloudflare直連GitHub_零Token部署教學.pdf`，HTML／Markdown 同內容。

## 2026-12-02：重新觸發 PVP 建置

本次文件更新用於觸發 main 的新建置，不是重試先前失敗的 commit。保留 npm test 與原有部署指令。確認新建置的 commit 為本次提交或更新的 main，且 Building、Deploying 均成功；再以包含新卡牌的 20 張牌組驗證 PVP 整備。若建置失敗，下載該次日誌，不能以舊版日誌判定現行 main 的錯誤。

## 正式更新門檻

- 在基於最新 main 的單一 PR 驗證，先跑 `cd cloudflare-pvp && npm test`，失敗或跳過即不交付。GitHub Actions 在 PR 跑同一套；Pages 自動部署也要等它通過。GitHub 管理員應將此檢查設為 main 的必經檢查並要求 PR，否則直接上傳仍可寫入 main，Cloudflare 會另行把關。
- Production 的兩個合作測試開關 `PVE_COOP_LOBBY_TEST` 與 `PVE_COOP_BATTLE_TEST` 保留在 Worker 的 Variables and Secrets，不放入 Build variables。Wrangler 的 `keep_vars: true` 防止重新部署刪掉既有控制台變數；它不會自動新增或打開開關。
- 查 Cloudflare Worker 最新 Build 和 Deploy 對應的 Git commit；GitHub Pages 綠勾不能替代。若這次是合作測試更新，再查正式 `/health` 有 `coopBattleTest: true`，用正式首頁在手機尺寸進合作房、建立或加入及重連。更新共用技能時另驗同技能的單機與連線結果，至少比對受擊、座標、動作及 LOG。

## 2026-12-06：以完整的 main 重新觸發統計後台部署

這是一次文件提交，用來觸發當前完整 main 的 Workers Builds，沒有變更遊戲程式、測試門檻、Wrangler 或任何 Secret。聊天＋統計整合檔已在 `8192425` 齊備；不要重試早於 `8192425` 的提交，因為當時 Worker / 測試已更新但 `index.html` 尚未更新。

部署後檢查正式 `/analytics`：當載入有效的 `CT2_ANALYTICS_ADMIN_KEY` 時應回傳管理頁，未持有金鑰時 `/v1/analytics` 不回傳統計。不要分享金鑰或把它寫進此檔。
