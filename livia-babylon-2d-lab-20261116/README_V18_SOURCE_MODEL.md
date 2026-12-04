# V18 莉維亞：現成網格造型整合測試

## 基準與範圍
2026-12-04 重讀 main：index.html b8ed315b8a436c32c6d4a71961dacfa3f5720207；native-demo.js 9ea0f599415770bf426b11124a5ba9b411176192；reference-model.js a75e395b65a3fefd864206338f06de93e94caf42。
僅更新既有 livia-babylon-2d-lab-20261116 測試資料夾。保留 V15 人體、五官、65 關節骨架與 Quaternius 原動作，V14/V13 仍可手動選擇；不變更正式遊戲、PVP、test 或共用遊戲判定。原有走路、攻擊速度不改。

## 原因與修改
- V16 普通網址走舊模型、指定現成模型出錯時靜默回退；V18 整合 V17 的修正，預設現成模型，錯誤顯示在 HUD/LOG；固定資產來源提交與 SHA-1。實際 Safari 失敗原因尚未從使用者的錯誤紀錄驗證。
- 依原始設計圖：獨立米白襯衣與棕束腰，袖子膨度與腰帶斜度以現成網格修改；深灰長褲、棕色皮革；以既有肩甲網格調整為雙側護膝。保留既有黑劍、弓、箭袋與同手切換，保留劍鞘。
- 新增真正的 MakeHuman 長辮來源網格，沿現有頭部與胸部掛點重新變形和蒙皮。保留 V15 頭髮的頭皮部分。髮辮來源 4663 頂點／5518 三角面，裁切條件保留 3726 頂點／4278 三角面。
- KayKit 原披風網格 56 頂點、84 三角面，兩輪細分為 1344 三角面；變形為長披風、短披肩及側腰布片，外側深藍金邊與米白內襯採本地 UV 貼圖。這些是現有網格的裁切與變形，不是球體或圓柱自製人體。披風及側腰布片以骨骼掛點跟隨，尚未實作布料碰撞。
- 65 關節名稱及 rest translation/rotation 在女性、遊俠、原長髮、Peasant 服裝之間完全一致，最大差異 0。關節名表以 skin joints 建立，避免 Head 網格和 Head 骨骼同名歧義。

## 資產及授權
- Quaternius Universal Base Characters / Modular Character Outfits - Fantasy / Universal Animation Library，CC0，來源 https://github.com/marginsystems/the-lost-storm/blob/008afecd53a8ca0e267ac9cb7122a48b84dfae26/ASSETS.md 。來源提交 008afecd53a8ca0e267ac9cb7122a48b84dfae26，head/outfit/hair/motion/blouse 各自 Git blob SHA 固定於 reference-model.js。
- MakeHuman braid01，CC0；https://github.com/kblood/CharacterCreator/blob/852e48f316b90a0937234886630e4fb4cdfd1f78/output/hair_braid01.glb ；授權 https://github.com/kblood/CharacterCreator/blob/852e48f316b90a0937234886630e4fb4cdfd1f78/LICENSE-NOTES.md 。blob e793d1dc8317e161434e140ef51f68ea1a42f175。
- KayKit Adventurers Rogue_Cape，CC0；https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0 。本地 cape-source.json 為來源網格及重映射 UV；另附兩張新材質。
- 外部 GLB 未內嵌 ZIP：瀏覽器先查同源 reference-assets/{head,outfit,hair,motion,blouse,braid}.glb，再向固定 GitHub raw 及 jsDelivr 來源下載並檢查 Git blob SHA。容器不能下載完整外部檔案，未做實際 Safari 或完整 WebGL 渲染驗證。若日後自架 GLB，只需放入對應路徑及原始內容，不需改程式；不能任意改 SHA。

## 操作、驗證與回退
整包覆蓋既有測試資料夾，保留原 native-assets、native-rig.js、lab.css 等未變更檔案。普通網址為 V18；?look=v15 比較原模型；?look=v16 比較未獲認可的舊配色；?model=native 回到 V14；?motion=v13 回到 V13。失敗不會自動降版。若需回退整包，覆蓋 V17 或 V16 的原三檔；新增 reference-assets 可留置，未使用不影響舊版。
已做 Node.js 語法檢查、7 種網址選擇邏輯、24576 組顏色運算、實際披風來源索引細分，以及合成測試資料的辮髮變形/權重單元測試。透過 GitHub 讀取實際 MakeHuman GLB 檢查裁切數量、原始服裝關節綁定。未通過或未執行的驗收項目：Safari/WebGL 畫面、GLB 下載、實際服裝裁切與蒙皮外觀、髮辮及披風穿模、精確造型還原。禁止視為正式角色美術完成或正式戰場可部署。
