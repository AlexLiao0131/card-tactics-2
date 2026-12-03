# 2026-12-03 實際移動路徑演出修復

基準 main：`0252e69b7e8c7f1087ed9074ff69153287e95de2`。四個被修改的正式來源檔均與 main Git blob SHA 完全一致。未直接推送 main。其餘依賴使用本地重建的測試樹，未逐一確認整棵 tree 完全一致。

## 根因
一般 UNIT 移動原本由 TacticalEngine.pathTo 計算合法路徑並由環境控制器實際遍歷，但本地及 PVP wrapper 僅對大盾特殊移動發布路徑。一般移動落入 UnitAnimationEngine.observe 的 STATE_DELTA 起終點推估。UnitRenderer.applyWalk 原本已能按路徑逐段插值，因此無須另建 renderer 尋路。

## 修改
- 共用 BattleEnvironmentController 每個實際進入的地格，在 entry 效果之前發布 WALK receipt，保留正式 VerticalMobilityEngine renderZ、大盾 transit via 與支援資料。未走過的預定格不發布；傳送／強制位移保留原事件順序。
- UnitAnimationEngine 只合併相鄰、同一 actor、同高度連續且無其他事件介入的普通 traversal WALK；沿用既有每格動畫時間規則。
- 本地 tactical-game 及 PVP headless tactical 刪除重複的大盾路徑發布，維持原本遊戲判定、耗用、移動旗標與取消移動流程。無新平行系統、無戰鬥數值調整、無網路協定變更。

## 驗證
- 4 個新增測試通過：PVP 正式 reducer → seat-scoped renderer snapshot 完整避障路徑、進入地格後傳送中斷的真實順序、埋困無移動、逐格高度及事件合併。
- 原版對照：PVP 避障測試失敗（STATE_DELTA），新版通過。
- 既有針對性回歸：40/41。唯一失敗 flying altitude 測試在還原上述四份正式原檔的本地測試樹也同樣失敗（expected 3 actual 1），不更動該測試或無關的飛行規則。
- 四個修改檔 Node ES module 語法檢查通過。完整回歸、實機瀏覽器畫面未驗證。新增測試使用控制地形與事件注入的測試 fixture，不代表實機測試。

## 部署與回退
UPDATE ZIP 按相對路徑覆蓋；PVP 的 Worker 需要重新部署（共用 JS 被伺服器使用），Pages 正常部署後測試。不需刪除既有正式檔。建議沒有進行中 PVP 時部署。ROLLBACK ZIP 只還原四個正式檔；若回退，也刪除本次新測試 committed-movement-presentation.test.mjs，因為原版刻意無法通過此回歸測試。保留交接與紀錄。
