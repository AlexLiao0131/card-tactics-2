# 2026-12-03 地面雙層血量圓環（點選顯示）

## 基準、功能及決策
- 基準 main：`262e1dfac4f1a53fcc5fd1e5962ea8ba21079c01`。七個原始修改檔逐一核對 Git blob SHA，交付前重查 main 未變動。
- 擴充 UnitRenderer 既有 facingMarker/敵軍圓環職責，取代 HUD 的獨立投影血條；保留 HUD 長按內容、浮字實際 VFX owner、飛行/潛水提示。
- 外圈完整且持續顯示：藍色我方、紅色敵方、金色中立；透過 snapshot friendlyToViewer 判定 PVP 相對陣營。內圈只在實際點擊可見角色時出現，HP/maxHp 為唯一血量來源；點空地、死亡、隱藏、換地圖取消。內圈保留既有 75%/35% 綠黃紅分界，未變更戰鬥數據。
- 既有設定 key `cardtactics:display:unit-health-bars` 保留；關閉僅停用內圈。資料仍為唯讀 presentation；不新增 JS 模組、網路欄位或另一套渲染引擎。
- BabylonRenderer 共用 BattleInputController 點擊入口：一般點擊選定唯讀血量目標，aimOnly 不變更目標；原本戰術/PVP 回呼仍照常執行。沿用 main 中的 sharedBattleRenderer。
- BabylonRenderer 明確傳入同一 TerrainRenderer；沿用 VisualSurfaceResolver.sampleRenderedHeight / waterSurfaceOf；沿用 facingMarker 的動畫位置，圓環頂點取樣以貼合地表/水面。半徑、厚度及防 z-fighting 高度均是顯示參數。未改角色碰撞或地圖規則。
- 外圈 mesh 共用陣營材質，內圈 mesh 延遲配置；未點選與關閉時停用內圈，靜止時重用幾何及取樣結果；原有死亡保留模型不保留圓環，搭載單位不重疊顯示。

## 檔案與測試
- js/unit-renderer.js、js/babylon-renderer.js、js/unit-hud-overlay.js、js/shell-ui.js、css/unit-hud.css：完整替換。
- cloudflare-pvp/tests/unit-foot-health-bar.test.mjs：改測新圓環、實際點擊入口、可見 roster、地表取樣與設定。blood-memory-enemy-ring.test.mjs 原敵軍專屬圈測試已由新測試取代，其他戰鬥測試不改。
- 使用最新匹配原始檔與已核對的 coordinate-system.js 執行針對性 Node 測試：7/7。所有四個 JS 與兩個測試檔通過 node --check。測試使用 Babylon Mesh/VertexData 與 surfaceResolver 替身，不是 WebGL 實機。未執行完整回歸、Worker 部署或 iPhone Safari 實測，不能據此宣稱實際畫面已驗證。
- 本地容器無 GitHub 直連 DNS，未取得可完整核對的最新 repo 全部相依檔。以已核對的七個檔案建立更新包，不直接推送 main。無需另刪檔，不需更新 Worker protocol。依原路徑覆蓋並等待 Pages 部署，實機檢查一般/斜坡/水面/選取敵方。若異常用 ROLLBACK ZIP 同路徑覆蓋。
