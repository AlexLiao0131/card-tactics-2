# 2026-12-03 音效偵測、戰場設定與河流循環

## 基準與範圍
- 最新 main：`f7383142471b391b8011e5691fe12de515d28074`，交付前再次確認未變動。原本五個文字檔均已用 Git blob SHA 逐檔核對。
- 未直接寫入 GitHub：GitHub integration 的 create-tree 回傳 403。以本 UPDATE ZIP 手動覆蓋正式檔案；解壓後維持原相對路徑。
- 只擴充原 AudioManager、ShellUI、app.css、既有音效測試、素材索引及河流音檔。無平行引擎、無新遊戲 UI 系統、無遊戲數值、判定、PVP protocol 或 Worker 改動。

## 根因與處理
- 已確認：回合提示音走 SE。原本三路音量為零應阻止正常 AudioManager 播放，但未在模擬環境重現 iPhone 上的殘留聲，不能宣稱已確診或已實機修好。原架構缺主音量、靜音後聲部統一取消、非同步 decode 代次與可追蹤診斷；滑桿僅監聽 input。新增 master、統一 set／停止、bus epoch、input/change、同文件 singleton。舊儲存鍵及三路設定保留；主音量預設 100% 以保留原音量，原 .75 headroom 不改。
- 音效錯誤偵測在原設定頁：記錄 UI 設定、混音器增益與實際有效值、目前聲部、循環、回合、近 100 筆播放／阻止／錯誤、素材長度、近靜音、其他 DOM media 與 storage 錯誤。僅診斷既有混音器與可見 DOM，不攔截未知 AudioContext、其他分頁、OS 聲音；無上傳、無測試聲。診斷顯示 revision，便於辨識舊快取。
- 已確認：原 `ambient_river_01.mp3` 30620 bytes，MPEG 音框長度約 5.088 s；原碼 source.loop=true，沒有接縫處理。河流、火焰共用 localAmbient，火焰會取代河流；切換時直接 stop。新檔是 48 秒原創合成流水底噪，維持相同 mp3 路徑；解碼後環境循環使用 0.25 s 等功率交疊、環境切換 0.25 s 淡入淡出，河流與火焰獨立內部聲道，共用原環境音量。原可見性判斷不變；沒有改為鏡頭距離混音。
- 解碼長度 48.000 秒；100 ms 視窗 RMS 最低 0.0584、最高 0.0926；沒有低於 0.001 RMS 的完整 100 ms 視窗；峰值 0.3438。 音檔仍是合成音源，未實際人耳聆聽驗收。
- catalog 移除已被刪除的 bgm_menu、bgm_preparation 兩個條目；保留 bgm_battle、其他 SE。沒有刪除音效檔或替換玩家自訂 BGM。
- 原 battleBack 改放進齒輪選單，新增「設定」。ShellUI 把同一個 settings-panel 移入原生 dialog，關閉時移回原 settingsScreen；不切 active battleScreen，不重置鏡頭／戰鬥。既有 PVP 離場函式和 Battletest 原本隱藏離場按鈕的規則保留。設定視窗不代表暫停 AI 或 PVP 計時。

## 驗證與未完成
- Node 語法檢查：audio-manager.js、shell-ui.js、正式 audio-presentation-contract.test.mjs 均通過。
- 本機 Node 測試 12/12：舊分類、移動、未解鎖、接觸、迷霧、缺檔；新增全靜音回合、河流火焰共存、decode 取消、原選單接線、PCM 接縫、同文件 singleton。完整測試檔保留原有 2 項需其他資產／unit-animation-engine 的測試，未在局部 checkout 執行。
- Chromium 實際 DOM／CSS fixture：852×393 橫向與 393×852 直向；齒輪下拉、原設定面板、戰場 active 不變、change-only 音量同步、診斷、返回戰場、原離場 handler、Escape 均通過。Web Audio 與 localStorage 使用模擬；非完整遊戲／非 iPhone Safari 實機。
- ffprobe + ffmpeg 解碼與 RMS 檢查新 MP3 通過。
- 未執行完整 npm test、完整遊戲、真實 iPhone Safari、雙端 PVP 或聽音驗收。若手機仍有聲，重現時不要離開戰場，打開齒輪 → 設定 → 偵測音效狀態 → 複製診斷，回報 JSON。先確認 revision 為 audio-diagnostic-20261203。

## 交付與回退
- 上傳 ZIP 內所有檔案至 main 的原相對路徑；無需手動刪檔、無需上傳原始 WAV、無需另設 Cloudflare build settings。部署完成後重整頁面，保留既有設定。
- 如需回退，從基準 commit `f7383142471b391b8011e5691fe12de515d28074` 恢復本次修改的六個正式檔案（包括原河流 MP3）；交接資料可保留。main 若已更新，先核對檔案 SHA，不可盲目覆蓋後續修改。

| 檔案 | 原始 Git blob | 更新 Git blob |
|---|---|---|
| `assets/audio/catalog.json` | `df606cd45ca78de3d52afc2faa510970dec0965c` | `3dfcd9a00440e44fcf469f76e11de9e7270dc9f6` |
| `assets/audio/environment/ambient_river_01.mp3` | `230423f16a17c2cd15127dc6cd47259943952103` | `2fa98291cbc1666690cf3e9214c3985a783c11b2` |
| `cloudflare-pvp/tests/audio-presentation-contract.test.mjs` | `7d398ef77687afdb62fb7e228572c3a9af33c67f` | `78105366768c9697f4ae4f44332d67653d8de013` |
| `css/app.css` | `b1211314c80cf7673f645f941d395c63e2372cd3` | `75573d796774e759dd71686dafae5c4d0d862ce9` |
| `js/audio-manager.js` | `e1d93cbdc8c5025ed603dc53a2e903b6b87d6e36` | `e4fbe4fb2358486c0626f77896385d385121a39b` |
| `js/shell-ui.js` | `1be115dd2d98f25f671ca3e67e2f0fb387fd4ae0` | `86869daf4d62e818a053ffe80f15afc4562bb03e` |
