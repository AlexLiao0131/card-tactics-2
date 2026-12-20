# CT2 — 水域 Buffer 生命週期與環境等價優化（2026-12-21 台灣）

基準 main：bd37eec2793827efef9b4a319477037f9409368d
兩個原始完整檔案從舊 ZIP 加上已提交的變更還原，Git blob SHA-1 全部核對為最新 main。此更新包含完整替換檔，不是補丁或產生器。

## 已確認的缺陷
Babylon 9.40.0 的 Buffer.updateDirectly 對非零 offset 將 _data 設為 null；offset=0 時僅保存傳入的片段。Buffer._rebuild 無 CPU 資料時只能配置 capacity 而不能填回原內容。
原 water-renderer.js 的 uploadSurfaceVertexData 會選擇局部 span 上傳，故可能讓 CPU 端完整頂點資料遺失，後續的 getVerticesData、bounding info、WebGL context restoration 均可能受影響。
這是確定的程式缺陷。無法據此證明首次 Context Lost 的 OS/GPU 根因。

上游版本：9.40.0
https://github.com/BabylonJS/Babylon.js/blob/9.40.0/packages/dev/core/src/Buffers/buffer.pure.ts
https://github.com/BabylonJS/Babylon.js/blob/9.40.0/packages/dev/core/src/Meshes/geometry.ts

## 修正
- 同長度、可更新的水域頂點 Buffer 使用完整 Float32Array 經正常 updateVerticesData 上傳，保留完整 CPU backing、Mesh 與 Buffer owner；無變化仍不 upload。真正拓撲長度變更或不可更新才走既有替換 API。
- 完整上傳可能比單次局部 span 多傳資料；不宣稱所有場景都提高 FPS。可避免因失去 backing 而反覆替換 Buffer，避免局部片段重建錯誤。
- 無頂點合併時跳過每頂點分組 Map/Array；合併圖仍保留原有連通規則、float32 相等、順序、權威高度、法線及波浪輸入。
- 同水域 component 的精確 sources signature 一次計算；刷新屬性與非 GPU 波浪模式不建立未使用的 GPU 屬性陣列。
- 地表解析器材質混合保留原算式與順序、去除中間陣列；岸線四向接觸改固定數值欄位，保留原 E/W/S/N 機率聯集順序、角落、濕度及高度算法。

## 範圍及限制
原 LOG：第 11 回合 totalCommit 1612ms，terrain 501ms，water 527ms，mapObjects 337ms；488 水域 polygon dirty tiles；預覽後 892ms 首次 WebGL Context Lost。
未取得 iOS 終止原因。此次主要修正 water-renderer 與 visual-surface-resolver。
已檢視 terrain-renderer 的現有材質/幾何失效條件，以及 map-object-renderer 的批次更新。map-object 的 direct 更新傳完整 Float32Array 且 offset=0，不是上述局部片段問題；它也已有行動 XL 先退休不再使用批次的機制。此次未改這些程式或重新設計分區網格，仍須用實機 profile 識別 337ms 的主要來源。
保留遊戲物理、模型、技能、地圖水位、陰影及畫質，未修改玩法或 worker 判定。

## 驗證
14/14 隔離回歸測試、兩支 JS syntax check 通過。
舊版針對三項 Buffer 測試 0/3；其中前綴更新後重建只剩一個 float，中段更新後重建的資料為空。
地表測試使用固定種子 32×22 模擬地圖，11264 岸線與 11264 材質位置與舊公式精確相等（材質另外測試有/無既有 cache）。TerrainMaterial、渲染高度與 Babylon Buffer 使用 fixture；非真實 GPU / Safari 驗收。未測量實戰 FPS 改善或峰值記憶體。
DOT 上傳前確認 main blob 與 manifest 一致，執行 `node --test cloudflare-pvp/tests/environment-buffer-backing.test.mjs` 及現有完整環境/水域測試。部署後，固定相同種子及角色配置對照至少 20 回合、反覆卡牌預覽、雨/雷雨、冰雪、地形破壞。若失敗，收集新 LOG，並使用 Safari/iOS Analytics 的程序終止紀錄確認首次中斷原因。
回退：revert 這次上傳 commit；或用 rollback ZIP 的兩份完整原檔覆蓋並刪除新增 test/handoff。

## V2 — 地表高度取樣去重（包含以上全部修正）
- 此 ZIP 取代前一份 Environment_Buffer_Recovery_FIX，無須先上傳 V1。
- 同一 tile 的 4×4 高度頂點按需重用：3×3 鄰域的精確高度、鄰居是否存在、中心座標及坡度規則逐次檢驗；任一改變即重新算環形高度與取樣。非標準格座標走原本計算。
- 每個 live tile 只有一個 WeakMap 記錄，不保存原始 tile/map 引用，沿用 beginPublishedSurfaceSampling 的清理時機。沒有永久跨地圖快取。
- sampleHeight 改用既有 heightOnly 參數，sampleHeightFromRing 去除迴圈內的座標暫存物件，算式及順序不改。
- 新增 9 項隔離測試。704 格每格 64 點，45,056 個高度取樣與舊公式逐點精確相等。64 個同格取樣由 64 次環形高度重算及 256 次三角高度計算，降至 1 次及 16 次。鄰居高度、增刪、坡度規則和 reset 等情況皆通過。
- 23/23 隔離回歸測試通過。此結果是取樣運算量，不是 iPhone FPS 或整個地圖重算時間。
- 地圖物件與 terrain-renderer 本身未更改；兩者呼叫同一 resolver，從該取樣優化受益的實際幅度仍需測量。全圖幾何重建與物件批次的整體成本尚未解決。
- 執行 `node --test cloudflare-pvp/tests/environment-buffer-backing.test.mjs cloudflare-pvp/tests/terrain-height-patch-cache.test.mjs`，再執行既有完整測試，部署後以實機對照。若回退，另移除新增 V2 test。

## V3 — 全圖合併、淘汰資源的尖峰管理（完整整合 V1/V2）
基準仍為 bd37eec2793827efef9b4a319477037f9409368d。此次包含 3 支完整原位置替換 JS。
- 修正水域 sync() 原先在配置新水面後才處置消失 component 的順序；逕流亦先處置已確定失效或消失的 owner，再執行該批替換。原有可重用 component 保留原 Mesh，不重複 dispose，真正無 drawable geometry 的結果仍由末尾 sweep 清理。現有瀑布已先 dispose，保留原流程。僅確保應用程式的 dispose/allocate 順序，非保證瀏覽器立即收回實體 VRAM。
- 冰面與波浪參數沿用完整 Buffer 更新路徑，精確 float32 比對後跳過未變動的 GPU 上傳；CPU 模式不建立未消耗的屬性陣列。保留凍結權重與水源遮罩。
- TerrainRenderer 合併已存在的逐格 fragment 時，先計算全圖所需的完整陣列長度，再按相同順序填入。CPU 端仍是原雙精度 JS 陣列；索引、顏色、光照法線、貼圖 UV、色彩 binding 偏移、發布三角形不變。這不是分區網格改造；幾何確實變更時仍須全圖合併。
- 相同索引布局時，只提交確實改變的完整位置、法線、UV、色彩和崖壁接觸 Buffer。重算材質混合圖時去除重複 tile signature，像素逐 byte 相等時不再上傳 RawTexture。
- 合併同一基準的 CT2_Terrain_Shore_Exact_CANDIDATE_20261221.zip 中已驗證的單次 recolor 岸線取樣共用及色彩陣列去重，保留 V2 高度取樣修正。該候選原先的 Windows headless Chrome A/B 地形中位數 433.1 -> 359.1ms，整體 945.7 -> 982.6ms，未顯示整體提升；不能當作 V3 或 iPhone 的效能證明。
- 未修改 map-object-renderer：查核到它已使用原本的行批次與變動旗標，並有 XL mobile 提前退休批次流程。它仍保留 source meshes 與合併 batches，須另以完整資源 profile 確認成本；未直接刪除仍有動態用途的 source meshes。

## V3 驗收
31/31 Node 隔離測試，三支 JS syntax check 通過。新增的實際 WaterRenderer.sync fixture 檢查 obsolete surface/runoff 在對應新建之前 dispose、保留 ID、更新幾何版本及 disposed 計數。實際 TerrainRenderer builder A/B 使用 704 格固定種子 fixture、mock Babylon buffer 與 TerrainMaterial，45,372 個地表頂點、10,572 個崖壁頂點；初始、局部改高度、濕度/水位改色三階段的全部 buffer、binding 及發布幾何相同。岸線 edge color 11264 取樣點結果一致，transitionColorAt 呼叫 20286 -> 11264。此非真 GPU、完整遊戲或 Safari 測試。
完整原版比對執行 `CT2_BASE_JS=/path/to/rollback/js node --test cloudflare-pvp/tests/environment-allocation-lifecycle.test.mjs`，其餘兩支新測試亦保留。部署前使用 main 的實際依賴執行完整環境及 PVP 測試。V3 取代 V1/V2；不要先後上傳三包。
尚未解決：首次 WebGL loss 的 OS/driver 根因、完整 battle 20 回合壓力測試、物件批次整體成本、Safari 真實記憶體及 FPS。不可宣稱已消除第 10 回合崩潰。
