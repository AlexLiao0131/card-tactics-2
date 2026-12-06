# 火山口地貌：寬熔岩湖與崩壁

- 基準：重新讀取 main `ed4fa4a5886b1c835f0a843b383760ec0e974772` 與 `20261206_Exterior_Volcano_Lava_Cycle.md`。上版開場的液面確實只有兩格，各一格，從手機戰場視角看起來像噴孔，不能呈現火山口。
- 視覺參考：[USGS／Halemaʻumaʻu 斜向空拍](https://www.usgs.gov/media/images/aerial-photo-inactive-lava-lake-halemaumau-kilauea-summit) 的高內壁和整片下凹湖景，以及 [USGS／岩漿湖越過低岸](https://www.usgs.gov/observatories/hvo/news/photo-and-video-chronology-hawaiian-volcano-observatory-january-26-2023) 的溢流。這些是參考形體，不以現實地理尺度當遊戲參數。
- 地表火山的同一個山頂塌陷區改成兩側各 16 格連通岩漿盆，最寬六格、不規則火山渣口沿；中間為紅龍四乘四的乾燥岩台與雙側上山鞍部。每半盆保留一個側向缺口；溢流走山側導流槽，外圈道路及兩側據點不進入熔岩活動區。地下副本不改。
- 共用地形裁切與液面 renderer 不改，也不加畫面蓋片。MassFlow 先結算原有出口的壓差輸送，再以出口出流後的實際液位平衡整片盆；盆內液位平衡不產生假瀑布。注入／回落完整記帳，山坡上溢流後的熔岩才依既有規則冷卻成岩。既有小孔舊房可繼續走原流程，重開新房才生成寬版。
- 套用：解壓後把 UPDATE 內全部檔案照原路徑放到 main，保持同一 commit。前一整合包已在基準內，不用重傳。回退請 Revert 這次 commit。
