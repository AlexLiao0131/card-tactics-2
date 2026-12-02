# PVP 共用核心續修候選版（未達部署門檻）

## 基準
- 基準為先前核對的 main dea7c8a3966f69c97d210f84026c0e1df1a796b0。由 11/24 備份及歷次更新重建，先前核對 340 個 js/shared/Worker src/tests Git blob 清單摘要；本次 GitHub 連接器多次限流，無法重新確認目前 main。不是完整含資產 checkout。不得盲目覆蓋正式分支。
- 此包累計取代上一份候選包，55 個完整檔案（14 個正式 JS/MJS、40 個測試、1 個建置說明），另附此交接、manifest、測試紀錄。未修改卡牌、角色、技能數值資料庫；未跳過測試、未放寬伺服器驗證。

## 架構變更與根因
- 保留前次 BattleSetupEngine 單一初始化、EncounterEngine 純資料狀態、StageEngine.runBattleEvent 共用事件入口及 runtime map 綁定；Worker 不再次生成初始中立怪。
- UnitRuntimeEngine 建立實例時接受 getWorld，PVP 每個房間提供當前地圖與氣候。技能資源判定、消耗、星能增益、資源縮放使用該上下文；保留單機既有預設。增加兩個環境交錯星能回歸測試。
- area field state 在共用戰場初始化階段準備，避免合法性檢查意外生成狀態。
- 聖殿騎士衝鋒待反擊階段的預覽與結算使用同一個 pendingAttackSkill：同樣的正式技能 variant 及已完成位移的接觸型態，保留防守方選擇與資源驗證。
- 血爆、裁決十字聖光、陷阱及 Core 的日誌附帶真實受影響單位的 scope，既有 BattleLog.mayPublish 仍判斷可見性；血爆彙總在存在不可辨識單位時不應揭露全部傷害。單機 damageCore 轉接器亦透傳 scope。未改全域迷霧過濾規則。
- 測試使用 ID/陣營找單位，不再依賴 units[0]/[1] 或假設場上無中立怪。舊 VM fixture 引入正式模組；血能測試依正式 30% 傷害信用與 35 上限，技能交易仍須支付既有資源成本。僅對可核對正式規格的舊文字/資源/能力分類斷言作同步。

## 驗證
- 原始重建版本 896/1161、前次候選 1071/1182、本次中間 1134/1182、1144/1183；最近完整 npm test 1152/1183（31 失敗、0 跳過，97.38%）。
- 完整測試啟動後補上單機 damageCore 一行 scope 透傳；該行語法檢查通過，最後針對 deck-intake、world lifecycle、engine context、衝鋒、裁決、血爆、血影、星能及 headless tactical 重跑：68/69，唯一失敗為飛行高度舊 fixture。不可將此視為最終精確全套重新驗證。
- 仍未達 npm test 門檻；未部署 Cloudflare，未做真實雙端／Babylon GPU 測試。無法確認線上 Worker 新卡整備已恢復。

## 未完成（詳見 failures 及原始 log）
1. steal_hand_card 在現有卡包和卡片流程中被引用，但正式卡表沒有該卡定義；需核對歷史正式數值/規格，不能臆造或新增 PVP 白名單。
2. 仍有 PVP 技能調度、UI 指令、幻象自動反擊，以及腳本事件 fixture 與正式共用流程差異，不能宣稱已統一技能/卡牌/回合控制器。
3. 舊技能多重箭、德魯伊舊憤怒、武器與六維基準、VFX/地形/資源配色等斷言需要和確定規格核對。煉金立繪存在性測試因本地無完整 assets 不能驗證。不要為通過測試自行回填舊卡或放寬驗證。
4. Cloudflare Build watch paths 文件已更新為 cloudflare-pvp/*、js/*、shared/*，實際後台仍未修改。npm test / deploy command 保持不變。需先核對最新 main，取得完整 checkout、修完剩餘失敗，完整測試 100% 通過後再做雙端驗證與正式部署。

## 交付／回退
- 完整替換檔，依原始 repo 相對路徑。候選包包含前次累計更動，不需要先套上一包。不要直接上傳 main。
- 回退包以同一基準保存 54 個原有檔案，另列新檔案移除清單；僅限基準一致才使用。回退不會令舊 Worker 通過測試。
