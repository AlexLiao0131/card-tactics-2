# Card Tactics 2.0｜Battle Test 啟動修復

- 基準為 GitHub main `66cb08df9abb5d87ce72b8a5b477289c913e9757`。原入口 `battletestindex.html` 和正式首頁用同一個 `ShellUI.bind()`。合作混編更新後，測試頁的「對象」缺少 `versusPartnerRow`，也缺少 `versusHumanSeatsRow` 及其下拉欄。初始化讀取不存在的元素，再存取 `.style`，使正式執行環境無法完成啟動。不是關卡、瀏覽器操作或 Worker 旗標。
- 對齊既有對戰欄位，保留測試頁獨有 Boss 選單與原自由召喚面板。不改正式首頁、共用 JS、技能、其他玩法、Cloudflare 或 Wrangler 設定。新增回歸測試，要求兩頁的共用對戰區塊保持一致，只有 Boss 測試欄例外。
- 390×844 Chromium＋Babylon：先重現現行版 `shell-ui` 啟動錯誤；修版由原 Battle Test 網址進 20×14 測試場並召喚莉維亞，`?mode=boss` 保留紅龍選擇，正式首頁能打開對戰並顯示 2 真人＋2 AI（本機健康端點使用測試回應，未開線上房）。比對線上正式首頁 HTML 與共用 ShellUI 檔案和本機位元組吻合；未在線上部署修正版。
- 將 UPDATE 內檔案原路徑上傳；立即修入口的必要檔案是根目錄 `battletestindex.html`，其餘為測試／交接。待 GitHub Pages 部署完成後重新整理原 Battle Test。此修正不必手動改 Worker 或重填合作變數。
- 回退優先 revert 此單一提交；手動以 ROLLBACK 還原相同基準的兩個舊檔，並刪除本交接（同檔已有後續改動時請合併回退）。
- 完整 `npm test` 1377/1377 通過，0 失敗、0 略過。
