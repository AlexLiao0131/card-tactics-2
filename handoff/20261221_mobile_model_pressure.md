# 手機 XL 角色資源生命週期優化｜2026-12-21

基準：`5b435082fb9229123fcda697f8d3d43e01a43749`。上傳前重新確認 main；只覆蓋 manifest 列出的檔案。舊檔 Git blob SHA 已逐一比對。這是完整替換檔，不是 patch 或產生器。

## 已確認的架構缺口
- 512 RGBA 載入失敗後原路徑可落入桌機 GLB 載入，資源上限失效。
- XL 壓縮候選失敗後立即開始下一個候選，未經既有完成繪製邊界。
- 先前延遲建立的舊身體，在特殊技能或缺少動作時具現化後，回到 GLB 待機仍保留。新版僅記錄此時新增的確切節點所有權；當角色回到無排隊動作的 IDLE，且無額外子物件、運輸、游泳或特殊支援，才釋放。共用材質、根節點、GLB 與 overlay 不釋放。
- 實際載入失敗時先解除模型 lease，再在既有畫面邊界建立備援。恢復期間禁止新建備援，取消/離場角色不重新建立。
- 已有對應動作但接入過晚的 XL 角色，保留驗證過的待機姿態而非再建舊身體；真正無對應動作仍保持原程序式技能、武器定位和預覽路線。固定姿態重複取樣只在無其他 pose owner 的一般 imported rig 上略過。
- 增加 MODEL_LEGACY_MOTION_FALLBACK、MODEL_LEGACY_LOAD_FALLBACK、MODEL_LEGACY_BODY_RETIRED 與 ROSTER_LOAD_ERROR，區分模型載入錯誤與動作備援。

## 變動與限制
未修改遊戲規則、傷害、素材或陰影品質。沒有刪除全部舊模型：本來就存在的身體、真正需要舊版技能/附件的身體仍保留。釋放後若再次需要舊身體，會按原流程重建，因此須實機觀察是否造成反覆配置尖峰。手機 RGBA 若實際失敗會使用既有重試/備援，不再下載桌機模型。沒有改動骨架/陰影整體預算或實施畫質降級。GPU/CPU 峰值未實測，不能宣稱閃退已解決。

## 驗收
- 17 項新增測試及 6 項既有 RGBA 路徑測試通過。使用實際修改後 roster-render-pilot.js，外部依賴及 Babylon 以隔離 mock 測試；完整素材清單測試未執行（本地無全量 GLB）。
- 額外以既有 36 項恢復測試檢查，35 通過，1 項 geometry sharing failure 因本地使用 no-op native geometry 依賴而未能通過，需在完整 repo 執行；不可計為通過。
- 推送前在完整 repo 執行 `node --test cloudflare-pvp/tests/roster-mobile-model-pressure.test.mjs cloudflare-pvp/tests/roster-mobile-rgba-fallback.test.mjs cloudflare-pvp/tests/roster-texture-recovery.test.mjs`，並跑既有 CI。新測試及既有測試以 repo 實際依賴再驗證。
- iPhone Safari XL 至少測到第 15 回合，包含 19+ 角色、大雨、敵方連續部署、手牌及 DOT；觀察 MODEL_LEGACY_BODY_RETIRED/LOAD_FALLBACK、模型接入時間、context loss、drawAge 與資源數目。重現特定技能時記錄角色、技能、回合。這是建議驗收條件，並非已測結果。

## 回退
使用 rollback ZIP 還原兩個修改前檔案，並刪除新增的 `cloudflare-pvp/tests/roster-mobile-model-pressure.test.mjs`。環境 V1–V4 不回退。若 main 已有新的同檔修改，不可直接覆蓋，須合併。
