# 2026-12-05 共用戰鬥動作續作與 BattleTest 預覽

## 基準、安裝及回退
- 最初讀取 main `49d370616d10926c69b76bd37cf6f6d019f4b0d7` 與紅龍動作整合、PVPVE 交接。打包前重讀 main `18596ee814323966e6f7be224ea68e6b8f1f1d70` 及火山玄武岩重做交接。中間 3 個 commit 修改地貌、部署、地形與移動系統，未修改本次 5 個既有檔。5/5 基準 Git blob SHA 與最新 main 完全一致。保留火山、紅龍、PVPVE。
- 解壓 UPDATE，按相對路徑上傳，建議一次 commit。只上傳 UPDATE，不混用前一版更新／回退包。若之後 main 有同路徑變更，須再次比對，不可直接覆蓋。Pages 與 Worker 同版更新；未直接推送或部署。
- 回退優先 Git revert 本次 commit。ROLLBACK 只還原這 5 份原檔；另刪除新增的 `cloudflare-pvp/tests/motion-preview.test.mjs`，交接可留。不要用此包撤銷火山或 Boss 功能。

## 驗收入口
1. 部署後開 `battletestindex.html`（不要加 `mode=boss`），在現有自由召喚控制台生成角色。
2. 選「已生成角色／重設站位」的角色。下方「動作預覽」列出 18 個基礎動作和此角色正式 loadout 技能、技能 variants；莉維亞雙極兩種奧義讀共用 ResourceEngine 的 spellForms。
3. 選技能、目標、面向、速度（0.25/0.5/1/2 倍）。位移演出使用上方重設站位 X/Y。播放自動收起面板，右方重播／停止；重新開控制台可換動作。雁反需先召喚另一個角色，展示首斬→敵方反擊→招架→返斬。死亡之舞可使用多個同陣營預覽目標。
4. 預覽只建構 renderer 事件，在既有 per-unit animationQueues / activeAnimations 和原 Babylon render clock 播放。預覽死亡不銷毀角色；不扣 HP、MP、不移動正式 Game State、不執行判定、不送伺服器、不觸發技能特效／音效。真正戰鬥事件到達時清除預覽，不能覆蓋正式動畫。預覽路徑為展示用，不是合法移動驗證；技能傷害、命中、VFX 和音效請正常戰鬥驗收。

## 動作修改
- UnitAnimationEngine：抽出純 describeAction，正式 emitAction 與預覽共用武器解析；依實際技能 hitCount 分配每段動畫時間，根據既有技能欄位選盾擊、下砸、斬殺、返斬、劍舞、治療、歌唱、附魔與範圍施法姿勢。BattleResolution 只補已執行接觸數及既有幽影連斬提交路徑；死亡／移動／數值、RNG 不改。若連擊提前終止，Renderer 不再播放多餘斬擊。
- UnitRenderer：擴充既有 TransformNode 肢體結構，雙手大劍依實際劍柄兩握點、肢體長度計算解析式肘部約束；弓繩線段可更新並跟隨右手拉弦，弓附左手。多段斬擊、盾擊、返斬、斬殺、震地、劍舞、施法姿勢分流。保留原紅龍專屬動作與既有模型；不新增平行動畫引擎。新姿勢為程序式候選，角度與表演不是逐幀動捕資料。
- 仍待實際畫面驗收：雙手 IK/弓弦與角色服裝穿模、各角色特殊技能、移動與姿勢完整度。箭矢發射／火箭爆炸與音效未重新對齊骨架命中幀，本包不修改箭矢 VFX／音效；所有特殊技能的獨立 VFX 與動作尚未逐一完成。預覽功能不包含技能特效。

## 驗證
- 4 個修改 JS 的 node --check 通過。
- 23/23 針對性 Node 測試通過（既有 shared-combat-motion 9、既有 dancer-vfx-motion-memory 5、新 motion-preview 9）。其中包括雙方雁反依賴、重播／停止、死亡預覽不刪除角色、正式動畫優先、純事件建立、接觸數及解析式肘部長度/握點約束。
- 390×844 Chromium：執行實際 BattleTest UI handlers、實際 UnitRenderer 預覽佇列；使用 mock 遊戲／地圖／角色資料。召喚、技能列表、雁反、0.25x、收起、重播、停止、死亡、雙極奧義和 HP 不變均通過，無頁面例外。不是完整 Babylon 3D 或 iPhone 實機測試。
- 本環境無法解析 CDN/GitHub DNS 以取得完整可執行 repo / Babylon；未執行完整 npm test、Wrangler 或正式場景實測。GitHub 只讀核對，無直接部署。不要以測具通過冒充完整遊戲測試。
