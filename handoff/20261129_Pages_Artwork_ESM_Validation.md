# Pages 圖片最佳化驗證：ES Module 載入修復

基準 main: `81f5f9d2d19bb2d5df95b818d3fc9f32eb2e9467`。

## 根因
Actions run 46214816385 / build job 141196380580 在 Validate artwork pipeline 的 test_manifest_runtime_and_fallback 失敗。Node 回報 ERR_UNSUPPORTED_RESOLVE_REQUEST / ERR_INVALID_URL，無法從 data: URL 解析 card-hand-ui.js 新增的 ./resource-profile-database.js。原測試 fixture 亦只複製兩支 JS，缺少真實依賴。其餘五項測試通過；PNG 大小寫衝突為保留原檔的警告，不是失敗原因。

## 修復
- scripts/test-card-art.py：複製正式 js 與 shared 模組樹到臨時 fixture，使用僅存在於臨時目錄的 package.json 明確宣告 ESM。
- 使用 node:url 的 pathToFileURL 及原生 import()，保留 staged 與 original 的獨立路徑；不重寫 import、不 mock 共用資源資料庫。
- 保留既有六項圖片測試與 Pages workflow；不修改正式 JS、CSS、圖片、資源數值、PVP 或 Worker。

## 驗證及回退
本地 Node 22 已驗證帶空白路徑的兩棵臨時 ESM 模組樹可解析相對依賴。完整六項測試須以新 commit 的 Actions 結果為準；本地環境無法連線完整 checkout，GitHub 整合寫入返回 403，因此以覆蓋包交付。
上傳前確認 main 的 scripts/test-card-art.py Git blob 仍為 `6ba90d8818a4423e35e37b2d8696c1042ef4ce66`。回退僅需恢復該檔及移除此交接；不可跳過驗證來掩蓋故障。
