# 2026-12-03 角色腳底血條與顯示設定

## 基準、架構與範圍
- 最新 main `84fccc529ebdcfe016a0dd18fce2912cae1c76b6`；交付前再次核對無變更。
- 重建本地版本的 127 個 js、1 個 shared、34 個 Worker src、182 個測試及 6 個 CSS 檔全部以 Git tree 路徑與 blob SHA 摘要核對一致；6 個被替換正式檔各自核對原始 Git blob SHA。完整美術資產未取得。
- 保留既有 BabylonRenderer、UnitRenderer、UnitHudOverlay、ShellUI。沒有新增平行 HUD、3D mesh、動畫迴圈、角色數值、戰鬥規則、Worker 指令或網路資料欄位。
- 原本只有長按角色詳細 HUD，沒有常駐腳底生命值；這次擴充既有 `UnitHudOverlay` 的同一個投影與渲染時鐘。使用 renderer 的實際動畫 root，而不是 snapshot 中的最終座標。CAPSULE 使用底部而非中心，巨型單位以正式 footprint 放寬，飛行與位移跟隨 root，可見潛水單位的血條至少位於正式水面高度。血條在腳底投影下方 6px、6px 高、約 80% 格寬並限制 CSS 像素大小（一般 24–64px；巨型依 footprint 放寬）。視覺參數不涉及遊戲數值。
- 血量使用正式 viewer-filtered snapshot 的 hp/maxHp；75% 以上綠、35–75% 黃、低於 35% 紅。敵我邊框依正式 `friendlyToViewer` 判斷（PVP 第二席也正確），中立金色，選中外框高亮。未提供合法 HP 的單位不畫。不可從 live roster 或保留的死亡 mesh 補回迷霧中的角色。死亡、隱藏、換圖和 scene dispose 清理節點；不改長按 HUD 和傷害浮字。HP 隨正式快照更新，未另外重建逐次接觸的 HP 歷史或新增受傷閃動動畫。
- 在主選單與戰場共用的 `settingsScreen .settings-panel` 增加「角色血條」checkbox，預設開啟，保存鍵 `cardtactics:display:unit-health-bars`；localStorage 受限時本頁仍可開關。關閉移除節點且不執行血條投影。`index.html`、`battletestindex.html` 的 HUD CSS 與 `ShellUI`、`BabylonRenderer` 的 HUD import 同時更新版本，避免 Safari 舊快取及設定／渲染不同 module instance。舊獨立壓力實驗頁不另開架構。

## 驗證
- Node v22.16.0 語法檢查通過；新增 `unit-foot-health-bar.test.mjs` 共 7 項：動畫 root／血量／尺寸、capsule 與水面、迷霧與死亡、設定持久化／無投影、PVP 第二席、既有設定 UI、共用模組與 CSS。相關測試共 45/45 通過。
- 完整 `npm test` 共 1208 項、1206 通過、2 失敗、0 跳過。完整紀錄包含最終新增的第二席測試。失敗一：`alchemist-3v-character.test.mjs` 第 30 行，重建缺少 alchemist.PNG；已查遠端確有檔案（blob `199e1658755e96a20a37a0abf6fc942e61cd2304`，2294401 bytes）。不修改測試、不以別的圖充數。
- 失敗二：`worker-tactical-wiring.test.mjs` 第 389 行，Durable Object channel spell ticks at next round：195 !== 205。原始 main 獨立重跑 5/5、候選 3/3 通過，未能再現；不宣稱已確定根因或已修復。Worker 和戰鬥程式皆未修改。若 Cloudflare 建置重現，應另排查正式治療之歌回合判定，不移除測試。
- 尚未實測真實 Babylon GPU 畫面、iPhone Safari 或雙機 PVP，需實際確認視覺位置及效能。完整測試未達 100%，不得宣稱正式部署已通過。

## 交付與回退
- UPDATE 為六個完整替換檔、新增測試及交接紀錄，依原路徑覆蓋；不需刪除正式既有檔案，不含音訊或其他無關改動。GitHub Pages 自動部署；若原 Worker watch path 包含 js 或測試則也會觸發，建置是否通過以 Cloudflare 為準。未直接推送或部署。
- ROLLBACK 含同一基準的六個原始檔案。回退時亦需刪除新測試 `cloudflare-pvp/tests/unit-foot-health-bar.test.mjs`；交接文件可保留。若 main 已有後續修改，不應盲目覆蓋。
