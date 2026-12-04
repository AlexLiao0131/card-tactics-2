# Card Tactics 2.0｜紅龍與共用戰鬥動作整合

## 上傳與回退

- 新包基準是 GitHub main `a0073b526acb5fb2f1ff3bde302c2e7a15600d64`。該版本 22/22 個紅龍第 3 階段更新檔和實際交付包位元組相同。紅龍已在 GitHub main，無需重傳紅龍 UPDATE。
- **只上傳這次整合 UPDATE**，解壓後維持原路徑，建議單一 commit；不要先傳或再傳舊共用動作包，亦不能使用舊動畫 ROLLBACK。正式連線仍要照既有流程更新 Worker，這裡不直接推 GitHub 或部署。
- 優先 Revert 該次整合 commit。若用本次 ROLLBACK 手動回退，依原路徑還原 6 個既有檔（5 個程式、1 個既有測試），並移除新加 `cloudflare-pvp/tests/shared-combat-motion.test.mjs`；交接可留。本回退以已含紅龍的 main 為基準，不移除紅龍。後續如有其他改動寫入任何上述完整檔，不應跨版覆蓋。

## 為什麼不能直接疊包

另一聊天的 `CT2_Shared_Combat_Motion_UPDATE_20261205(1).zip` 以 **`ff12a96`** 為基準。按照原始 Git blob、包內新 blob、最新 main 核對後三方整合：

| 舊動作包的程式 | 在 main 的情形 | 處理方式 |
|---|---|---|
| `js/unit-renderer.js` | 已有紅龍模型、4 足／雙翼、下顎、尾節和專屬 pose | 保留紅龍，合入防禦、武器和共用 poses |
| `js/tactical-action-controller.js` | 已有紅龍固定預警範圍執行和正式命中格 | 保留紅龍地格規則，合入原獅子瞬斬的動作投影 |
| `js/unit-animation-engine.js`、`js/battle-resolution.js`、`cloudflare-pvp/src/pvp-headless-presentation.mjs` | 原始 blob 仍吻合 | 依序合入反應收據、雁反順序、可視性過濾 |

對紅龍不重寫角色／技能／特效或火山檔；共用戰鬥動畫仍取正式結果。雁反以招架完成後才播返斬；獅子瞬斬以已提交路徑播放、不額外推測 WALK；既有單雙手使用不同姿勢和原武器掛點。未新增傷害、命中或資源公式。此為程序式動作，沒有宣稱已做完整雙手 IK 或所有角色特技。

## 驗證

- 正式測試指令全套 1306/1306 通過，零失敗／略過。包含舊動作包針對反應收據、雁反先招架再反擊、多段動作、被擊者不誤揮武器、單雙手姿勢及獅子瞬斬終點的 9 個測試。原劍舞測試的局部 Renderer 測具補納新增掛劍方法，不調整技能或測試期望。
- 390×844 Chromium／Babylon：從 BattleTest 正式選單進紅龍場，使用已知測具放一名劍兵，正常推進至第 3 輪。模型維持 19 個繪製網格；第 2 輪有 17 個可見扇形預警格和 Babylon 網格；第 3 輪測試兵實扣 92 HP（240 → 148），未遇前端例外。沒有聲稱完成每個動作的 iPhone 實機驗收或已部署線上。
- Wrangler 4.171.0 dry-run：420.78 KiB gzip，沒有上傳。
