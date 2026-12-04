# V21 — 莉維亞硬配件定位及髮辮可見約束

只修改既有隔離測試 `livia-babylon-2d-lab-20261116/`。正式遊戲、PVP、原始人體、65 關節骨架、動作庫和 V20 材質保持不變。

## 最新 main 核對（2026-12-04）
- index.html: d986e2dea30c2d7e8e2777b6ab33697ca094fddf（V19，與先前 V19 包一致）
- native-demo.js: b1b9afd667263303a3e610a7fed1e8cbff9084af（V19，與先前 V19 包一致）
- reference-model.js: 881f0f8240aa169c2bd97c77e8dccf92340d85a6（與 V20 包完全一致）
- 此包使用 V20 完整入口與控制程式並更新至 V21，消除入口與模型版本落差。

## 問題、根因、實作
1. 箭袋：V20 `solveMount` 允許在保守包圍體作用下向後移動；新方法直接切割皮革本體三角面，取 35%/65% 兩截線的靠身體側，配對實際可見上衣、束腰的背部蒙皮頂點。兩接觸點中點固定，箭袋方向依兩點的當前姿勢更新，保留剛體長度。披風以身體為優先，再從箭袋包圍體朝內或側面退出；不能解除時回報。箭袋不再使用自由平移避碰。
2. 劍鞘：V20 `solvePinnedSheath` 的 identity 路徑可能未通過朝向檢查，且舊包絡包含劍柄，會誤判端點。V21 以原鞘口及尖端幾何中心定義方向，選取右後腰蒙皮腰帶頂點；每個候選方向都先符合重力向下、水平背向的硬限制，才計算軸段碰撞。掛點不因避碰平移。手持劍動畫不動。
3. 髮辮：先前只限制向下、未檢查背面遮蔽，可能在披風底下。現在選取實際後腦髮面較高位置，保留原始 MakeHuman 網格及 UV，四節長度固定；候選路徑同時計算後方射線遮蔽與碰撞，使用有限寬度搜尋，全部向下。更新動態網格包圍體，保留原材質、正常深度測試，不做強制覆蓋渲染。遮蔽無解時回報，不偽裝成成功。

角度、截線比例是明示的設計約束/取樣規則，而非已驗證的最佳美術參數；需實機確認。碰撞仍為保守包圍體，不是逐三角形碰撞。箭袋接觸中點誤差與兩端貼合誤差分開回報；後向遮蔽是幾何近似，不等於畫面可見像素驗證。

## 上傳
合併覆蓋本資料夾。三個程式應一起上傳，reference-assets 為 V20 原檔重附。無須刪檔。保留原 native-assets 及 native-rig.js。
測試網址：`https://alexliao0131.github.io/card-tactics-2/livia-babylon-2d-lab-20261116/index.html?v=20261204-v21-contact`
MAP > 掃描待機／跑步／斬擊：記錄 braidOccluded、maxQuiverAnchorError、maxQuiverEndFitError、minSheathDownDot、minSheathRearDot、maxSheathAnchorGap。`HybridLiviaDebug.getRig().attachments.report()` 可查單姿勢。
回退：V20 包覆蓋相同檔案（包含入口、控制與模型三支）；或 MAP 選 V15 原色、V14 原模型。無正式程式改動。

## 驗證限制
離線 Node 使用 V12 原始配件網格（箭袋皮革 32 頂點、空劍鞘 60 頂點）與從 MakeHuman GLB 實際萃取的四節長度、半徑，搭配合成身體/披風碰撞體。未取得外部 GLB 的本機渲染資料，因容器 DNS 禁止外網，故沒有實際 Safari、Babylon 完整模型渲染與動畫掃描驗收。詳見 VALIDATION_V21.txt。
