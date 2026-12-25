# 專案交接（word-guess-daily）

## 目標與使用情境

**Word Guess Daily（每日五字猜詞 × 無限練習）** — 零廣告、無訂閱牆、純靜態離線可用的經典 5 字母英文猜詞 Web App。支援全球同日同題「每日模式（日期種子確定性洗牌）」與「無限練習模式」、內建精選 2,236 個常用答案詞（總有效猜測詞 3,594 個）、實體與螢幕鍵盤顏色連動、高對比色盲模式（橘／藍）、困難模式、統計四格＋猜測分佈圖＋30 局 SVG 連勝曲線，以及一鍵複製不劇透彩色方塊 Emoji 戰績。

## 使用者已確認的偏好、專案例外及原因

- 使用者當次明確全權授權一條龍執行：建置、自動化驗收、本機 Git 提交、建立/推送公開 GitHub Repo `peterkuo/word-guess-daily`、啟用 Pages、同步 Local 與 `webApps` 公開清單並標記 `v001 · Beta`。
- **Beta 雙語介面例外**：目前介面提供 `en`（預設）與 `zh-TW`（繁體中文／台灣）；不支援的首選語言依 `languages.md` 回退英文。`tools/directory-names.json` 已填妥完整 18 語系名稱。轉正前再補齊其餘 16 語系介面翻譯。
- **R053 分享歸類**：成果／互動型 App，當局結束後在主頁子列與統計結算彈窗皆提供「分享戰績」。
- **R042 署名**：頁首顯示 `v001 · Beta by TaiOne`（純文字、可選取、不可點擊）；問號說明底部附「查看 TaiOne 的其他應用程式 ↗」外開 `https://peterkuo.github.io/webApps/`。

## 檔案分工、資料保存、版本與快取機制

- `index.html` / `style.css` / `app.js`：UI 結構、無印風 CSS Design Tokens、遊戲狀態機與統計／連勝曲線／分享邏輯。
- `words.js`：本地精選 5 字母英文詞庫（2,236 答案詞＋1,358 補充詞＝3,594 有效詞，零外部請求）。
- `locales.js`：Beta 雙語（`en`、`zh-TW`）文案與嚴格首選語言偵測。
- `version.js`：`const RELEASE = 'v001';`（頁首加上 ` · Beta` 顯示標記）。
- `site.js` / `sw.js` / `download.js` / `versions.js`：雙軌快取（瀏覽器自動檢查／主畫面手動更新）、GoatCounter `/word-guess-daily/` 統計、離線單檔下載（`Ctrl+S`/`⌘S`）、歷史版本按需載入。
- `localStorage` 鍵：`word-guess-daily.state.v1`（`schemaVersion: 1`，所有讀寫皆 `try/catch` 包裝並做欄位消毒）、`word-guess-daily.language`。

## 單檔離線版產生與驗收、授權和素材來源

- 執行 `node tools/prepare-preview.mjs` 產生 `offline.html`（內嵌 CSS、JS、詞庫與 MIT 授權全文，不含外部載入或統計程式；R042 清單連結與字典連結於執行期透過 `setAttribute('href', ...)` 掛載，確保通過 `tools/history.mjs` 靜態安全封存檢查）。
- 自製圖示：`tools/icons.mjs` 產生 180 / 192 / 512 PNG。
- 授權與權利盤點見 [RIGHTS.md](RIGHTS.md)。

## 本機預覽、測試、建置及發布指令

```powershell
node tools/icons.mjs
node tools/prepare-preview.mjs
node --test tools/verify.mjs
node tools/preview.mjs
```

## GitHub 儲存庫、分支、Pages 來源、正式網址

- 儲存庫：`https://github.com/peterkuo/word-guess-daily`（public，分支 `main`）
- 首次發布提交：`77f1e2fc9b8af44b8a9612926f156903f15b6256`（`v001 · Beta`）
- Pages 來源：`main` / `/`（根目錄）
- Pages 部署：deployment `8835868539` → `status: built`、`state: success`（`2026-12-25T03:45:10Z`）
- 正式網址：`https://peterkuo.github.io/word-guess-daily/`
- 公開清單 `webApps`：已收錄為 `app69`（共 70 款，含 `data-beta`、18 語系名稱與簡介、`fun` 分類、中英文介紹頁與 Sitemap），發布為 `v131`（`a7338fd14219c0518207303179773be3d7488e19`，36/36 verify PASS），deployment `8835935919` → `status: built`、`state: success`（`2026-12-25T03:50:25Z`）。
- Local 清單：`catalog.local` 已登記 `"word-guess-daily": "每日五字猜詞"`（`127.0.0.1:4417` 服務未啟動，待開啟後自動刷新顯示）。
- 已知環境限制：本機 DNS 目前將 `peterkuo.github.io` 解析至 `202.39.62.156`，導致本機無法直連 HTTP 抽檢線上 HTML，以及 `webApps` 的 `sitemap-sync` 標記 `state: pending`；待網路／DNS 恢復正常後可從 `webApps` 重跑 `node tools/publish.mjs` 補齊 `sitemap-sync`，並以手機或外部網路驗證正式站實機畫面。
- 註：因本機 `gh` OAuth token 未含 `workflow` scope，`.github/workflows/verify.yml` 已從首發提交移出，所有測試於本機 `node --test tools/verify.mjs` 與無頭瀏覽器完成驗證；日後若授權 `workflow` scope 可補回 CI。

## 已測項目與結果、實機待測項目

- 靜態與單元測試（`node --test tools/verify.mjs`）：13/13 PASS（詞庫 3,594 詞、雙階段重複字母演算法、離線打包與 `fixedHTML`、SW precache、無重複 ID 與無根路徑、18 語目錄名、GoatCounter 範圍、預覽伺服器放行清單）。
- 無頭 Microsoft Edge CDP 煙霧與 RWD 驗收：20/20 PASS（桌面 `1280×800` 與手機 `390×844` 無水平溢位且全盤面＋鍵盤一屏可見、0 `console.error` / `pageerror` / 失敗請求、核心流程／邊界／兩段式公佈答案／SVG 連勝曲線／不劇透分享／高對比色盲／`localStorage` 重整還原／`offline.html` 獨立運作）。
- **待實機驗證**：iOS Safari 主畫面安裝與安全區頂端模糊、Android Chrome 安裝與觸控手感、原生剪貼簿與社群 App 貼上 Emoji 排版、線上 GoatCounter 後台實際入帳。

## 已知限制與下一步

- Beta 期介面僅含 `en` 與 `zh-TW`；轉正時補齊其餘 16 語系翻譯、依作者試玩回饋微調詞庫與手感，移除 `· Beta` 標記並編 `v002` 發布。
- 若未來使用者希望有實體鍵盤回饋音效或深色主題（Dark Mode），可於「？」偏好設定中擴充。
