# 莉維亞隔離測試：Babylon 原生 V12

## 安裝
在 repository root 解壓更新包，合併到現有 `livia-babylon-2d-lab-20261116/`。只覆蓋該資料夾的 `index.html`，其餘新增檔案為 `native-demo.js`、`native-rig.js`、`native-assets/` 和本文件。不要刪除原有 `hybrid-demo.js`、`lab.css`、`assets/`。不需要改正式 `js/`、根目錄 index、PVP 或 Worker。

URL: https://alexliao0131.github.io/card-tactics-2/livia-babylon-2d-lab-20261116/index.html?v=20261204-native-v12
舊版: 同 URL 加上 `&legacy=1`；固定地圖: 加 `&map=static`。

## 架構及決策
保留原有隔離測試的 DOM、原版 BabylonRenderer、環境引擎及地圖模組；以 native-demo.js 取代隔離頁原先的 sprite controller，正式 UnitRenderer 未修改。頂點資料取自上一版 V12 livia_ranger.glb 的作者資料，重新打包成普通 typed-array binary + JSON、獨立 PNG；執行時以 Babylon.VertexData、Skeleton、Bone、StandardMaterial 直接建立，沒有 GLB/GLTF loader、billboard、逐幀圖或 Python 渲染。人體並非這次新美術，應與 V12 具有相同網格及動作，實際光影由原版 Babylon 戰場決定。身高依正式 coordinate-system.js 的 UNIT_VISUAL_HEIGHT 縮放。移動只是視覺測試，採相鄰格路徑，非正式戰鬥判定。武器於斬擊時切換至持劍狀態，無拔劍收劍動畫。可換遊俠/斥候服裝，皆共用骨架；斥候不顯示遊俠武器。

## 驗證
- 19 關節，15,172 三角面（含兩套服裝及武器狀態），精確頂點焊接後 8,565 頂點，共 37 個材質分件，16 張材質 PNG。
- 待機 73、走路 35、斜斬 51 取樣。全部權重和為 1、關節索引合法、所有動畫取樣骨長一致，旋轉四元數為單位長度。
- JS 語法檢查通過；資產與 index DOM 引用檢查通過。
- 未能完成真實瀏覽器/WebGL 驗證：執行環境無 Babylon SDK/CDN，GitHub connector 寫入回覆 403。上傳後需要檢查頁面能否啟動、動作、實際光影、手機效能、武器遮擋。出錯請查看 LOG。未宣稱部署已完成。

## 回退點
只須將隔離頁 index.html 的 script module 還原為 `<script type="module" src="./hybrid-demo.js?v=livia-alpha-uv-20261116"></script>`，或使用 `?legacy=1`。原先的 index.html blob SHA: 10a2395502a2ca15da1823347a9cf817ee5efc43；原先 hybrid-demo.js blob SHA: 531896372858f860a7acba2a790b89ccbbdfab20。新增 native 檔案可保留或移除，不影響正式遊戲。
