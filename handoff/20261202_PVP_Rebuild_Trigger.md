# PVP 重新觸發建置

- 根據使用者提供的 Cloudflare Deployments 截圖，正式版本 1ec4bed8 已運行 24 天，流量 100%。前一次失敗建置為 ab353a6（11 月 28 日）。
- 本次只更新 `cloudflare-pvp/BUILD_SETTINGS.md`，使新提交符合既有監控路徑並修正文件中的 Includes 說明。原始文件 Git blob：53fcae4f0ec9fcd619e4a34f4de047b098d17aa6。
- 不修改遊戲程式、不跳過測試、不更改 Worker、Secret 或資料庫。監控設定仍須以 Cloudflare 控制台實際值為準。
- 驗收：確認新提交觸發建置，npm test 成功、部署成功，Active deployment 版本更新，並進行雙裝置含新卡牌整備測試。
- 回退：若有必要，還原上述文件的上一版本；不需刪除或回退正式遊戲程式。
- 未執行遠端建置或部署，尚不能保證 INVALID_DECK 已排除。
