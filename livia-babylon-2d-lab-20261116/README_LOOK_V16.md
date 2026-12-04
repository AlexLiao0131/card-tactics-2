# Card Tactics 2.0 — 莉維亞 V16 外觀測試

基準：main 已上傳的 V15，index 6940f57ae43955d26ac1e069f0962e031bfa5149、native-demo d368459415bd9e51bdb5dc05ced85d9a2bd584c4、reference-model 74a4547939a6cfc2c926a7b612ef2e869c82a136。三個本機檔案均與 Git blob SHA 一致。

合併覆蓋同名 livia-babylon-2d-lab-20261116 資料夾。保留既有 native-assets 和 native-rig。V16：index.html?model=reference&v=20261204-look-v16；V15 原色比較：index.html?model=reference&look=v15&v=20261204-look-v16；不加 model 仍為 V14。

依據原始莉維亞立繪與 Quaternius GLB 中實際檢視的 Ranger、眼睛、皮膚及頭髮 UV。依 mesh 名稱分別重映射綠色布料至米白／深灰／深棕，保留原始法線與 ORM 貼圖、皮革明暗及金屬細節。眼睛只改中央虹膜，頭髮棕色，皮膚略微調亮。V12 既有胸骨髮辮三部分用實際蒙皮權重挑選三角形後掛至 V15 胸骨；腰間劍鞘／收納的劍柄沿用 V12 配件，掛至 pelvis，攻擊時隱藏劍柄及弓，保留劍鞘。披風沿用既有藍金配件，略微調整位置。不是重製身體或服裝網格，衣服造型仍與立繪有差異。V15 動作重定向完全不變。

驗證：JS 語法、原始檔案雜湊、配色單元測試、實際 V12 資料上的配件索引與掛點測試。未能下載 GLB 至本機渲染，尚未確認瀏覽器實際顏色、髮辮位置、穿模與 Safari。原 V15 遠端資產與 SHA 檢查不變，錯誤仍回退 V14。若不滿意可使用 look=v15，或覆蓋原 V15 三檔。素材授權沿用 V15（Quaternius CC0，https://github.com/marginsystems/the-lost-storm/blob/main/ASSETS.md）。不修改正式版、PVP、Worker。
