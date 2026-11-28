# 2026-11-28 技能解說整頓

基準：main `1867841fe618799a15a56811d2496fee4745e96f`。本次為玩家介面文字與解說資料投影，不修改戰鬥機制。

## 修改內容
- `js/skill-database.js`：146 主動、52 被動、56 變體，統一重寫原有 description；inspect 回傳名稱、中文分類、消耗／射程等短欄位、正文。共用數字及效果從既有技能、變體、資源規則讀取。特殊機制使用原有 description，不建立第二份角色／技能 DB。inspectVariants 使用正式 resolveVariant 及雙極型態；inspectResource 使用正式資源設定合併 profile。
- `js/card-hand-ui.js`：整備與詳細資訊統一使用 inspect，移除第二套逐欄解說；列出已定義形態技能／被動及變體；資源初始值由原 profile 取得。
- `js/tactical-game.js`：提示順序為名稱、消耗／射程、正文，保留原地圖瞄準預覽；PVP 可使用伺服器傳來的實際型態提示。
- `js/resource-profile-database.js`、`js/unit-runtime-engine.js`：僅改寫雙極、滿魂森靈之怒等動態描述字串。
- `js/pvp-tactical-ui.js`、`cloudflare-pvp/src/pvp-headless-tactical.mjs`：保留選中的技能變體；伺服器從既有 skillForUnit 取得變化型態提示（自己隊伍的既有技能目錄），不新增指令或合法性判定。補上原本未註冊技能長按的數個選項。舊 Worker 無新 inspection 時會使用基礎說明。

## 文案標準
主要效果優先；傷害以技能威力百分比表示，不誤稱固定傷害。條件、持續時間、範圍、資源消耗或回復、重要例外保留。避免程式 enum 與冗長操作流程。不將未知或未實裝的效果寫成正式能力。跨技能通用規則不重複堆砌；複雜被動及多型態仍需較長文字。

## 待確認
SWORDSMAN、POLEARM、ARCHERY、HEAVY_STRIKE、ARCANE_TRAINING、RIDING、PERFECT_GENOME_5V 在目前技能資料中未找到獨立額外效果定義；標為目前無額外戰鬥效果，不新增能力。若未來有正式機制，應同步更新該被動。這輪全數讀取技能資料、相關規則與重點執行分支，但非所有技能的實戰端對端驗證；武器屬性、數值預測及當下合法性仍由原引擎判定。沒有實際手機或真人 PVP 連線驗證。

## 驗證
- 將原始 main 的 SKILLS、PASSIVES、RESOURCE_PROFILES 與更新後資料遞迴去除 description 後比對，完全相同。UnitRuntime 的差異僅兩個 description 字串。
- 新增 `skill-tooltip-contract.test.mjs`：5/5 通過，涵蓋 254 條定義、唯讀、卡面／共用解說、變體、雙極與資源數值。
- 既有七組測試共 54 項：更新前與後均 49 通過、5 失敗；五個失敗皆為 magda-shockwave-radial（震地 lift 預期 3 實際 2；四個 VM fixture 不接受 ESM import），並非本次新增。只更新五份既有測試的文字格式斷言，保留遊戲效果判定。
- 測試環境為本地專案合成副本，所有實際交付的修改檔之原版皆已核對 Git SHA；其他測試依賴可能不是 main 完整快照。不得將結果解讀為全專案或真實裝置已驗證。

## 部署與回退
直接覆蓋更新 ZIP 內同路徑檔案，重新部署 PVP Worker；Gemini Worker 無需更新。沒有要刪除的既有檔案。回退包覆蓋原版，移除新增測試 `cloudflare-pvp/tests/skill-tooltip-contract.test.mjs` 及此交接文件，再部署 PVP Worker。
