# 精靈帝國魔法卡驗收

保留 01af1ef6c06682e8c0e033fa2b5af3c3b87cfd60。候選分支合入 9d5d1d8a3b1654e2575889a77b3e58bc728b5f30，合併點 0a0e105c242133e2c303dedce5bf3593584fe02f。未更新 main 或推送。

## 目標與規則

- 卡包和卡牌歸 ELF_EMPIRE。第一版同勢力限制是設計假設，本版改用角色 race ELF，包括 ELVEN 奧菲、柯林、艾芙瑞希等八名精靈。黑暗精靈和鷹不屬於 ELF。牌組 AI 的 roster 和對戰施法共用同一條件。原本林間伏擊接地活樹速度 +12、制高點弓直射向較低目標射程 +1、森語植物觀測均未修改。
- 共用 FIELD_SPELL / STATUS。中心必須是存活、己方、未搭載且有效模式 GROUND 的精靈。teamCanCastSpell 需要己方觀測者看見中心，沿用關卡施法距離（預設 6，最大 32）和屏障判定。中心本身可作觀測者。確認時重新判定，無合法目標不支付。
- 古根封徑 4 水晶。中心需 FOREST 且同格有未被摧毀、未被搬走的 TREE。僅燃燒未被摧毀仍依 livingForest。樹毀或地形改變後無法新施放。曼哈頓半徑 1，斜角不含。只影響同通道層、隊伍可辨識及可見、地面、未搭載、無 controlImmunity 的敵軍。距離 1 遵循近距感知，沒有額外直線射擊門檻。無敵、全無效或全已有同名狀態時不能施放。新敵進入可重施，僅新目標受影響。限制主動移動，未增加禁止攻擊、擊退或強制位移的規則。至受影響方戰棋階段結束。
- 峰頂烽眼 2 水晶。單體限定 HIGH_GROUND，僅海拔較高不算。無敵人亦可。觀測者自身視野 +2，受天候上限、遮蔽與隱蔽規則限制。不增加弓射程或授予森語。同一目標不疊加，至己方戰棋階段結束。
- 地形及接地只在施放時檢查。效果跟隨受術單位，離格、事後樹毀或改變地形不會主動解除。沿用效果引擎和回合清除，不新增執行模組。費用、距離和持續時間是候選設計，尚未平衡實測。

## 驗證

- Node 24，cloudflare-pvp/tests 下 doom-mark、darkelf-models、darkelf-faction、race-faction-inheritance、deck-intake、spell-frame-hud-art、viola-collection-regression 共 69/69，51.036 秒。含 6 個精靈測試。Worker PLAY_TARGET_CARD 驗證缺牌、錯座標、晶石不足、重複、暴風雪夜晚、屋頂分層、遮蔽、空中敵人、被搭載、樹毀旗標、無敵人、支付及效果。單機 TacticalEnemyController.runPhase 分別自主施放兩張。
- Edge 由本機工作樹載入 index.html、index.en.playtest.html、index.ja.playtest.html，使用原頁面 Babylon CDN。戰役 → 原型戰 → 精靈帝國 → 自動組牌 → 整備 → 開戰。內建 debug 給牌和生成角色，固定奧菲及精靈衛士地形。每語兩張都點手牌、詳情、使用，再呼叫正式 clickBattleTile 點格。水晶 10 → 6 → 4，兩牌入棄牌堆。卡圖均解碼為 512 × 768。詳情截圖另存 D:/ct2-elf-{zh-Hant,en,ja}-spell_elf_{roots,beacon}.png。既有多語測試版部分共用介面仍有中文。
- 初版三單位晴天 fieldSpellTiles 1000 次共 239.44 / 46.53 ms（古根／峰頂）。不是改版後 FPS 測量。未連線正式服務、未進行雙端真人整場、未模擬完整野火燒樹過程或強制擊退動畫。

- 額外執行 scripts/test-card-art.py 6/8。Windows 測試資料只產生 5 個來源檔，livia.png 與 livia.PNG 未分開。caseConflicts 清單及兩個 URL 必須不同的檢查失敗。兩項工具腳本與 9d5d1d8 相同，未修改斷言。

## SHA256 (Git blobs relative to 9d5d1d8)

    5cf5e36e816f847bbb4c95881e3048099f7a83c890cae4e541c47355a631bd6c  assets/images/cards/spells/spell_elf_beacon.png
    1f740a0b703a05d0e5dfa5a8ff395ae430a98b1ad9c4ff8d2d2ca5f7ce588235  assets/images/cards/spells/spell_elf_roots.png
    da99d395a594fd690ce02bd34ff4e7d853656d392527c9d4d44359a5193e878e  cloudflare-pvp/tests/doom-mark.test.mjs
    b8b84f5b1a2cdf2a87ed9d120709ca7227497b32a6893778818b47165d0e1e6b  js/card-database.js
    f5b51198f9bad248af86274b6f5b8f9ffe8e9c7ba37029676dca7d9e6679d8b5  js/card-phase-controller.js
    3c12923f6d1de000f7eceb9af141cb3db00d7f48423dac0b418bd849ad240409  js/ct2-en-playtest.js
    b00aa2c9571ce20fd43b98b96421f2cecc0b5735071ec619b7d2e368d1f9ab51  js/ct2-ja-playtest.js
    827708c0b9e7d0ad2d3309bbe33868a8c84a1e9e8e327725457f411a1d564fc4  js/pack-database.js
    067bb6f9626adefb1f89346525f2004a1acf28f854896c559eb0e58a994b5ad3  js/visual-database.js
