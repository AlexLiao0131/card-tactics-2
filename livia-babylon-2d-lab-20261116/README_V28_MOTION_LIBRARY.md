# V28｜完整來源骨架動作庫（既有戰場整合＋原始骨架對照）

## 基準、範圍與回退

基準 main：`32284d49f592d5cad1dea9a08bb557e5edb0cc22`（V27）。
本包只改既有 `livia-babylon-2d-lab-20261116/` 內的 index.html（只增加一行 module script，去除此行後 Git blob SHA 與 V27 完全相同：`3fb8c53c70835191dcf44b4f0294a1aecdafa077`），其餘為新增檔。未改 `native-demo.js`、`reference-model.js`、正式遊戲根目錄、BattleTest、PVP Worker 或模型配件。已驗收的 V27 單手劍與射箭取樣不改。回退：還原 V27 的子目錄 index.html，刪除本包其餘新增檔。

## 安裝與測試

將 ZIP 中 `livia-babylon-2d-lab-20261116/` 內的檔案，上傳到 repo 內同名資料夾（不是根目錄）。GitHub Pages 部署後先開啟原本的戰場頁面，點「骨架動作預覽」→「完整原始動作庫 V28」：

https://alexliao0131.github.io/card-tactics-2/livia-babylon-2d-lab-20261116/

原始骨架對照及下載頁：

https://alexliao0131.github.io/card-tactics-2/livia-babylon-2d-lab-20261116/motion-library.html

原始骨架對照頁選擇來源、分類、動畫名，再按載入／播放。可暫停、逐幀、變速、旋轉鏡頭、循環。原戰場的 V28 動作庫則將來源動作重映射到現有莉維亞骨架，使用既有預覽控制。雙手劍額外讀取原有黑劍網格，解算副手握點，顯示 31 幀最大誤差。這不代表姿勢、手部握點、弓弦、雙持、盾及所有工具已驗收。原 V27 選單仍保留。

## 資料庫

`motion-library-catalog.json`：16 個 GLB 來源包／261 筆原始動畫條目（含不同骨架的重複名與校正姿勢），包含 KayKit Medium 8 包、Large 6 包、Quaternius UAL 1 與 2 各一包。每筆保留來源、原始名稱、穩定 ID、Git commit、blob SHA-1、授權、分類、道具標註與循環預設。原始動畫來源清冊不因角色目前用不到而刪除，包含釣魚、伐木、採集、農耕、日常、骷髏、殭屍、特殊移動、槍械、未分類及校正姿勢。分類和循環設定屬預覽建議，不是原始 GLB 定義。

來源：KayKit Character Animations 1.1（CC0，Kay Lousberg）；Quaternius Universal Animation Library 1/2 Standard（CC0，Quaternius）。免費來源版本，不包含付費版。作者頁與固定的鏡像位置保留在清冊。

**本次沒有把 16 個 GLB 二進位原檔封裝在 ZIP 裡**：本環境無法直接下載到容器，GitHub connector 可讀取來源 metadata 但建立分支遭 403，無法將二進位存進 repo。預覽會優先讀取 repo 的 `reference-assets/motion-library/<filename>`，其次才讀取清冊中固定 commit 的兩個來源 URL，並檢查 Git blob SHA-1、完整動畫名稱清單。也可以選擇本機 GLB。頁面的「下載驗證後 GLB」可將選定的來源檔下載到裝置，之後可上傳至上述路徑，形成完全自託管的素材庫；檔名依清冊，不需轉格式。

## 驗證結果與限制

- Node 語法檢查、清冊 261 個穩定 ID、分類、固定來源及 16 組檔案驗證規則。
- 合成骨架 121 個採樣點：旋轉正規化、關節骨長、確定性 seek；通過。
- 合成 GLB blob SHA-1 正常接受與篡改拒絕；通過。
- 尚未在實際 Safari/Babylon 網頁執行視覺驗收，也未對 261 個實際來源動作逐幀驗證莉維亞握點、腳底接觸、身體穿模、配件碰撞或 root motion。原始動作預覽直接播放來源 GLB；重映射模式明確標記實驗。正式遊戲的技能綁定與既有雙手劍動畫不替換。
