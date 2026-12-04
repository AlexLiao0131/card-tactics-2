# Card Tactics 2.0 – Livia V15 現成模型驗證

## 範圍與安裝
基於 GitHub main 既有 V14 測試檔（index 81062bc69891f1e2f8a50e64eba51ec7c70c52a1、native-demo ffd641deea3586a9d673d4492caca9a02e36d8ad、native-rig 5c10d7feba322851a1cbe7d0c2458b493c4b98bb）。僅合併本包同名測試資料夾；不修改正式遊戲、PVP、Worker 或 V14 原始動作檔。新版 URL 使用 `?model=reference&v=20261204-reference-v15`。不加 model 參數仍是 V14；MAP 可以切換。若載入失敗，回退 V14 並在 LOG 留下明確錯誤。

## 素材
Quaternius Universal Base Characters 與 Modular Character Outfits – Fantasy，CC0：
- https://quaternius.com/packs/universalbasecharacters.html
- https://quaternius.com/packs/modularcharacteroutfitsfantasy.html
- https://github.com/marginsystems/the-lost-storm/blob/main/ASSETS.md

使用第三方專案已整理的女性頭部、遊俠裝備、長髮 GLB，以及既有 Quaternius Idle_Loop、Jog_Fwd_Loop、Sword_Attack 原始資料。瀏覽器從公開 GitHub 原始資產網址下載，逐檔驗證 Git blob SHA-1，並使用 Babylon glTF loader（Meshopt / WebP）。ZIP 不含四個遠端 GLB；本環境網路限制，不能將其下載至本機。若來源變更或 CDN/CORS 不可用，會顯示錯誤並回退。

女性頭部、服裝、髮型三個來源的 65 關節綁定姿勢相同。從舊動作來源映射 52 個關節，其餘根及末端節點維持原綁定。按原始骨架旋轉、休止姿勢方向、骨盆高度轉接動作；攻擊鏡像為左手，沿用 V12 配件網格中的弓、黑劍、披風、箭袋，披風及箭袋此版為胸骨剛性掛件。現成遊俠服裝保留原材質，棕色長髮近似莉維亞，沒有完成專屬長辮與服裝精修。三套模型各自保留同構蒙皮骨架並共用一組姿勢資料，測試通過後再考慮合併實際 skeleton。

## 驗證狀態 / 回退
已核對 main V14 原始檔 SHA、來源 GLB metadata、三個部件關節名稱與綁定資料、動畫通道與 52 個關節映射、JS 語法。尚未在本機或 Safari 成功下載並渲染外部 GLB；武器掛點、披風穿模、視角、實際外觀仍需瀏覽器測試。回退只需移除 URL 的 model=reference，或覆蓋原 V14 的 index.html / native-demo.js。既有 V14 native-rig.js / native-assets 保留，不需重新上傳。
