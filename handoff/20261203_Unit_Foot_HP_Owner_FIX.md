# 2026-12-03 腳底血條不可見：正式模組所有權修復

## 根因（已重現）
- main: `3b8e68175434baad0ffda4ac791a6d174eb66d43`。
- BabylonRenderer 載入 `vfx-manager.js?rev=20261126-aquatic-owner-1`，UnitHudOverlay 原本另從 `vfx-manager.js` 匯入 `visualManagerFor`。ESM 以完整 URL 為身分，兩個模組各有獨立 WeakMap。實際 VfxManager 註冊在前者，後者查找同一 scene 回傳 null。既有血條投影保護判斷因找不到 renderer entry 將節點隱藏。
- 舊測試以替身注入查詢結果，沒有覆蓋實際 ESM URL 身分差異。新增測試以正式匯入路徑實際建立 VfxManager 與 HUD（DOM/Babylon GPU 採測試替身），已重現原本 registry 失聯，確認修正後血條可見且隨模型位置更新。

## 修改
- BabylonRenderer 在唯一建構點直接傳入場景擁有的 VfxManager；UnitHudOverlay 驗證 scene 與 units 身分並直接持有該實例，移除跨模組 registry 查找。dispose 時清除參照。血條與浮字沿用同一個模型來源，不添加第二套渲染系統、備援猜測座標、數值或遊戲規則。
- ShellUI、BabylonRenderer 同步採用新版 HUD import URL，保留原角色血條開關與 localStorage。未改 CSS、地圖、Worker、PVP 協議及音效。
- HUD diagnostics 增加 visibleHealthBars、visualOwnerConnected，方便區分是否建立血條、是否可見以及所有權是否連接。
- 三個現有測試檔依新的明確建構合約傳入 scene-owned manager；不刪除原斷言，新增正式 ESM 身分回歸。

## 驗證
- 48/48 相關測試通過；另補齊音訊素材後 14/14 音效測試通過。測試紀錄附檔。
- 完整回歸首次執行時本地素材不全，煉金術士立繪與音訊 catalog 缺失；音訊測試已補齊原素材獨立通過。完整回歸是否跑完及結果見交付當下紀錄。未實測真實 GPU/iPhone Safari，未部署。

## 上傳與回退
- UPDATE 三支完整正式 JS、三支既有測試完整替換檔與交接文件，依原路徑覆蓋 main；不必刪除檔案。等待 GitHub Pages 部署後重新載入，進戰場確認設定「角色血條」開啟。單機、Gemini、BattleTest 與 PVP 共用原渲染入口。
- ROLLBACK 為六個同一基準原始檔，若 main 已更新需先核對差異。不得盲目覆蓋其他修改。

## 交付當下全套狀態
未完成，不能宣稱完整回歸通過
