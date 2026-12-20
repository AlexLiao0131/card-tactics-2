# 2026-12-21 環境渲染優化 V4 — 地圖物件
基準 main：cfbe4203a1b9e665547455b2d3c0ee7ec3a6e2a2。
V3 的 water-renderer、visual-surface-resolver、terrain-renderer 已在此 main，逐檔 Git blob SHA 完全一致。
本包只更換既有 js/map-object-renderer.js，勿覆蓋 V3 或改動戰鬥規則。單機/PVP 皆使用原本的共用物件渲染器。

## 根因及修正
- tintModel 每次染色使用 setVerticesData，重設原本可更新的色彩 Buffer；改用完整資料的 updateVerticesData，完全相同則跳過。保留原始精度及 WebGL 重建的 CPU 備份。
- updateGroundDetail 原本每次重新建立法線並上傳位置、法線、色彩；現在精確比較頂點與索引，只有位置改變或缺乏法線時才重算法線。拓撲不一致仍走既有替換流程。
- syncStaticBatches 同時接受既有 owner dirty flag 與實際 source mesh 的 dirty flag，位置變化仍傳播至該物件所有來源；接地染色不再令樹幹/樹葉批次重算位置或法線。
- 不改物件材質公式、光源/陰影分組、物理、尺寸或可見性。光源分組真正改變時仍可能需要重新合批。

## 驗收
完整 V3 31 項 + V4 9 項隔離測試，40/40 通過。V4 包含實際 renderer 原碼方法與模擬 Babylon Buffer；原版/新版 11 種材質、3 類接地模型、雨後與高度變更結果相同。
無 iPhone 或實際 GPU 實測；本次未量測 FPS 或記憶體下降幅度，不宣稱閃退根因已排除。
上傳前重新核對 main 與 manifest；若 map-object-renderer 已被其他提交修改，停止覆蓋並合併核對。
回退只需還原本包對應的 map-object-renderer.js，不回退 V3。
