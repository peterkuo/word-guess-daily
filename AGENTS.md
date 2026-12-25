# word-guess-daily 專案規範

本專案為獨立靜態 Web App「**Word Guess Daily（每日五字猜詞）**」，沿用 `webapp-kit` 共用規範。

## 適用範圍與專案例外

- **目錄、儲存庫與 Pages 路徑**：`word-guess-daily` → `https://peterkuo.github.io/word-guess-daily/`（GoatCounter 統計路徑 `/word-guess-daily/`）。
- **目前階段**：`v001 · Beta`（試作首發版，頁首低調顯示 `v001 · Beta by TaiOne`，`version.js` 維持標準三位數 `const RELEASE = 'v001';`）。
- **Beta 雙語介面例外**：依使用者授權與 `publishing.md` Beta 期規則，介面目前先提供 `en`（預設）與 `zh-TW`（繁體中文／台灣），不支援的首選語言一律回退英文；公開清單 `tools/directory-names.json` 已填妥完整 18 語系顯示名稱。轉正時補齊其餘 16 語系介面翻譯。
- **裝置優先順序**：一般全裝置工具（行動裝置優先，支援實體鍵盤與螢幕鍵盤連動）。
- **分享歸類（R053）**：屬成果／互動型 App，當局結束後在主頁子列與統計結算彈窗皆提供「分享戰績」（一鍵複製不劇透彩色方塊 Emoji）。
- **零外部執行期依賴**：詞庫（`words.js`）、圖示、CSS、JS 均為本地純靜態檔案；字典外連（Cambridge Dictionary）與公開清單連結（R042）僅在使用者主動點擊時另開新分頁，絕不背景連線。

## 常用指令

在專案根目錄執行：

```powershell
node tools/icons.mjs
node tools/prepare-preview.mjs
node --test tools/verify.mjs
node tools/preview.mjs
```

獲准發布時於乾淨 `main` 分支從共用庫執行：

```powershell
node ..\webapp-kit\tools\publish-app.mjs word-guess-daily --publish
```
