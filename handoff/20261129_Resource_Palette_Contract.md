# 專屬資源統一配色與 Sanity 回歸修復

基準 main: `82a997fc37bca3e4eaad7811ee217217a917a6f4`。

## 根因
`26d1046`（2026-11-15）把 HUD 一般資源預設紫色 #8D5BD6 改成灰色 #8B98A7，未獨立指定 sanity；卡牌 CSS 卻仍使用原本紫色。

## 正式架構
- resource-profile-database.js：既有資源規則中集中普通色碼與卡面用色，resourceAppearance(key) 為純顯示查詢，未知資源回傳中性色。
- unit-runtime-engine.js：resourceSnapshot 的 color 統一取自正式色盤，原有血能覺醒、滿魂、暴走旗標保留。沒有把顏色寫進資源數值狀態。
- unit-hud-overlay.js：一般條形及雙極配色讀取 resourceAppearance；不信任舊 PVP 傳輸的 color，僅按正式資源 ID 顯示。聲望保留桃紅光暈。
- card-hand-ui.js：原本技能解說不變；卡面及長按資料讀取正式色盤。信仰卡面保留深金色以維持對比。原本未獨立指定色碼的卡面文字，已採用對應正式資源色。
- css/unit-hud.css、css/hero-card.css：改為 CSS 變數，取消重複的普通資源色盤。聖能球、靈魂石、煉成符文、獸化獠牙的特殊造型與圖像色階不變；雙極維持左藍右紫。星能依既有 Snapshot 宣告 #8A9CDB 顯示，而非先前被灰色預設掩蓋。

## 驗證
8 個被替換的原始檔案均以 Git blob SHA 核對 main。Node 語法檢查、3 項新增測試通過（正式 Snapshot、實際 HUD 更新函式的模擬 DOM／舊 PVP payload、實際卡面及資料 HTML）。8 組既有回歸檔案：修改前 54/61、修改後 54/61，原 7 項失敗仍存在；加上新增測試 57/64。測試環境以 11/24 基礎 ZIP 加既有更新檔及 SHA 核對來源組成，非完整最新 main checkout，不能當成全庫驗證。既有靜態 CSS 測試改為檢驗共用色盤及正式消費者，貓女 VM fixture 改為匯入正式資源設定。未執行實機瀏覽器及 PVP 連線測試。

## 上傳及回退
覆蓋本包六支正式 JS/CSS（4 JS、2 CSS）即可；測試及交接同時上傳。舊 Worker payload 仍可使用新 HUD，但建議重新部署 PVP Worker 使共用 runtime 版本一致。Gemini Worker 不需要更新。回退覆蓋原本八檔，並刪除新增的 resource-appearance-contract.test.mjs 與本交接文件（如需完全回退）。
