# 帝國槍兵・方陣（2026-12-03）

## 基準與交付
- main: `0400ca6f42eeb28ce2ffbe484cbd4ddc4293dad7`，交付前 GitHub 連接器再次核對同一 SHA。
- 9 個被修改原始檔的完整 Git blob SHA 全數與 main 相符。測試目錄從既有 ZIP 找回 main 的 js / shared / cloudflare-pvp/src / cloudflare-pvp/tests 全部 346 個檔案（12 字元 SHA 前綴核對），並以 9 檔候選版覆蓋。
- 更新包為完整檔案，依原相對路徑覆蓋；不直接修改遠端 main、不新增平行引擎、不刪除任何原檔。Worker 必須重新部署，因為共用正式結算與 Worker engagement 模組都有修改。

## 方陣規則與決策
- 既有 `POLEARM` 被動原本沒有戰鬥效果，保留 ID、改名稱及說明為「方陣」，加入 `formationRules` 資料。僅既有擁有此被動的角色適用（目前帝國槍兵）。不改六維、基礎 ATK/DEF、費用、射程、卡片資料、裝備或動畫資料。
- 同陣營、同面向、同地表高度與實際 z 的存活槍兵，在與面向垂直的直線上連續相鄰成陣；空格、不同面向、不同高度、死亡、特定負面控制、失去實體占格或非適合的垂直移動狀態會斷陣。已完成攻擊的槍兵仍可提供隊形的被動增益，但不能再次提供合擊。
- 1/2/3/4+ 人正面攻擊及物理防禦增益分別為 0/25/50/75%；上限是增益而非成員數。側背物理防禦不加成，魔法防禦不變；隊形在每次實際攻擊時重新判斷，並非永久寫入角色數值或限時 Buff。
- 使用正式 `thrust`（制式突刺、1–2 格）時，其他槍兵必須在自己合法射程、正面、合法 LOS/高度且尚未 acted/waited，才加入。共用 `BattleEngine.calculate` 一次判定；合計參戰者有效 ATK，再乘方陣增益，目標物理防禦按原規則扣除。使用主攻者的命中、暴擊與武器分類；附魔各自消耗且用既有魔法成分公式結算。助手耗各自行動，單次攻擊依既有死亡、狀態和反應系統處理。已經排入其他明確支援／反擊行動的槍兵不重複招募。主攻正常使用既有完成行動流程。
- 共同反擊：限正面近戰且選擇現有反擊、仍有合法可攻擊的成員；參戰者一起消耗尚未使用的行動。已耗盡行動者仍可依原規則單獨反擊，但不可再參與共同反擊。AI 若有合法方陣共同反擊，優先選擇該反應；不替 PVP 真人代選。普通孤立槍兵不因此取得新的 AI 反應政策。
- Core 不屬於可共同突刺的角色目標，本次不修改 Core 特殊結算、AOE、部署機制。

## 架構與 AI
- `skill-database.js`: 正式被動資料。`tactical-engine.js`: 隊形成員、共同突刺與攻防投影，沿用正式相對面向、射程、地形、LOS 和占格；不從 Renderer 猜站位。
- `battle-resolution.js`: 單一正式交戰結算，集合合法成員、消耗攻擊行動、同步發送每名參戰者既有 ATTACK 動畫事件；額外附魔仍由正式環境衝擊處理。`battle-reaction-decision-engine.js` 只選合法正面共同反擊。
- `battle-engagement-forecast.js` 共用預測與正式攻防公式；`tactical-game.js` 讓方陣相關的 UI 和 AI 預測使用此模型、並處理既有附魔及戰鬥紀錄。
- `tactical-enemy-controller.js`: 在正式可達格中找同伴側邊位置，優先形成可共同突刺的隊形；以現有尋路逐格移動，只有實際抵達才設定隊形面向。AI 攻擊評分使用正式預測；已參戰成員被原回合佇列跳過。Gemini 的合法行動及戰場摘要包含方陣成員數、面向、組陣選項與共同突刺標記；未另外呼叫真實 Gemini API。
- `tactical-action-controller.js` 啟用原自主反應入口，限本機玩家攻擊合法方陣 AI。`cloudflare-pvp/src/pvp-headless-engagement.mjs` 使用相同 BattleResolution，保留正式 Worker 權威及座位可見性；不增加通訊指令。

## 驗證
- 9/9 原檔完整 SHA 核對、9/9 JS/MJS 語法檢查。新增測試 7/7，包含實際 BattleResolution 合計 ATK、正式 DEF 公式、同面向／高度／斷陣／受控、行動消耗、三人動畫事件、AI 共同反擊、真實 PVP DECLARE_ATTACK + REACT_ATTACK、實際 TacticalEnemyController 移動組陣並攻擊（控制器以測試 context 驅動）。
- 最新相關回歸 67/67 通過（包含新 7 項），含雁反、敵方死亡回合延續、頭端 PVP 正式戰鬥、自主反應、六維、星能及直接交戰。六維既有套件另報 1,369 組比對通過。
- 先前完整回歸因 120 秒超時未完成，當時已列出 651 項通過、5 項失敗。失敗包括本地缺煉金術士 PNG、缺音效 catalog、舊測試的 renderer mock 缺 refreshGroundMarker、兩項 HUD CSS 期望不符。CSS/資產及 UnitRenderer 未被本次修改；尚未用完整資產與未修改 main 重跑這 5 項，不能宣稱都是既有問題。完整回歸、正式部署、iPhone Safari 畫面同步、真實 Gemini API 未驗證。相關測試紀錄隨包附上。

## 回退
- 如有異常，以 ROLLBACK ZIP 原路徑覆蓋 9 個正式檔，移除新增的 `cloudflare-pvp/tests/imperial-spear-phalanx.test.mjs` 以免原版測試因新功能不存在而失敗。不要覆蓋後續其他開發版本而未先比對差異。Worker 同步回退／重新部署。
