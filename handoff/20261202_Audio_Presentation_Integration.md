# 共用音效架構與第一批音訊素材（2026-12-02）

## 基準與範圍
- Main：`5fac5393e95a723f097b68eb6c3141bd6ede6041`。已從備份及更新包重建程式；6 個既有修改檔以 Git blob SHA 核對遠端 main 一致。不是含所有美術素材的完整 checkout。
- 僅擴充既有 `AudioManager`；無平行音效／遊戲引擎、不改任何角色能力、資源公式、傷害、隨機判定、戰棋與卡牌規則。

## 根因與正式接線
- 舊 `js/audio-manager.js` 僅有 BGM 設定與 HTMLAudio；沒有 SFX 播放、素材目錄或正式演出事件接線，專案沒有 MP3。
- `unit-animation-engine.js`: 既有 `emitAction` 以正式 `attackWeaponFor` 解析 INHERIT、攻擊種類、元素、武器種類、重擊／既有環境技能描述，添加純演出 `audio` 欄位。`battle-resolution.js`: 正式成功招架結果的音效類型 `audioDefense` 附在既有浮字收據，不更動浮字／結果或機率；只對真實 UNIT_FLOAT_TEXT 收據加欄位。
- `babylon-renderer.js`: 共用 Renderer 正式完整 snapshot commit 與既有 animation clock 接入 AudioManager；不另建計時迴圈。沿用現有 activeAnimations、contactIndex/contactCount、visualPending；不從最終 HP 猜命中。PVP 原事件傳輸可攜帶既有 UNIT_ANIMATION/UNIT_FLOAT_TEXT 上的新欄位。離開戰場／換圖會清除待播放接觸；舊包及缺素材不影響遊戲規則。事件必須通過前後可見角色過濾；MASS_FLOW 全路徑需在可見地格。環境聲使用公開天候及可見地格。
- `audio-manager.js`: Web Audio API 懶建立、使用者手勢解鎖、音訊按需下載和解碼、緩衝區快取、三類音量總線（BGM、SE、環境；環境內部另分聲道）、同類多版本、同類過密節流及同時聲部上限、缺檔不致遊戲失敗。音效使用自身隨機選擇，不消耗戰鬥 RNG。
- `main.js`: 接現有設定畫面及螢幕生命週期；獨立音量和開關存在 localStorage；不新增獨立 UI。單機、Gemini、Battletest、PVP 共同使用 main/BabylonRenderer，PVP Worker 需更新才能傳新演出欄位。首次點擊前的無聲是瀏覽器播放限制。
- 音效素材命名見 `assets/audio/README.md`。54 MP3、641496 bytes（約 627 KiB）。為可直接替換的原創數值合成占位素材，不是專業錄音。`catalog.json` 自動按檔名分組；GitHub Pages 既有工作流新增一次 catalog 掃描，不另做部署工作流。新同類編號無須改遊戲 JS。

## 驗證
- `node --check`：修改的 JS 語法通過。
- 新增 `audio-presentation-contract.test.mjs` 8/8：素材及變體、INHERIT、物理及元素結果、移動材質、手勢解鎖、逐接觸與去重、迷霧／舊場景隔離、缺檔與音效開關。
- 雷昂招架既有測試 8/8 通過。最終 `npm test` 1195 項／1194 通過／1 失敗／0 跳過，85.07 秒；唯一失敗 `alchemist-3v-character.test.mjs` line 30 是本地缺少 `assets/images/cards/heroes/alchemist.PNG`，遠端同基準 Git tree 已確認存在（blob `199e1658755e96a20a37a0abf6fc942e61cd2304`）。不修改、不跳過此測試；正式 Worker 以實際 GitHub 完整 repo 建置為準。
- ffprobe 檢查全部 54 MP3 可解析且 duration >0。瀏覽器實際播放煙霧測試嘗試使用本地 Chromium，但環境管理政策阻擋 localhost（ERR_BLOCKED_BY_ADMINISTRATOR），未完成聽覺、iPhone Safari 或雙端 PVP 實機驗收。

## 待驗收／界線
- 首批音效為基礎音效庫，非專業最終音色。尚未接全抽牌／部署／所有卡牌魔法、箭矢飛行、Core 實際命中、金屬材質碰撞與所有環境爆炸事件；已預留部分音效素材分類。特殊技能依既有環境欄位播放；仍需逐個特殊 VFX 的演出時點驗證。天候及可見火／水環境循環，尚未依鏡頭距離精確混音。
- 手動驗收：手機點開始、設定 BGM/SE/環境音量、近戰斬擊/長槍/鈍擊/弓、成功招架/格擋/迴避、火／雷附魔及多段接觸、移動材質、降雨、離開戰場，最後雙端 PVP 各測一次。不得為了聲音修改任何遊戲數值。

## 交付與回退
- UPDATE ZIP 的所有檔案按原相對路徑上傳 main，包含 `.github/workflows/pages-card-art.yml`（請注意隱藏資料夾）、`js/`、`scripts/`、`assets/audio/`、`cloudflare-pvp/tests/` 及 `handoff/`。不可用本地備份覆蓋未修改的檔案。無須刪舊檔、無須另開 Worker；GitHub Pages 與 PVP Worker 依原自動部署設定重建。未直接修改 GitHub／Cloudflare。
- 回退：ROLLBACK ZIP 6 個原檔按相對路徑覆蓋，依 `DELETE_NEW_FILES.txt` 刪除新增測試、掃描腳本及本次新增的 assets/audio（若後續有自訂素材先保留）。交接可保留。main 若已變更先核對，不能盲目覆蓋。
