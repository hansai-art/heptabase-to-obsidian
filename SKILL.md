---
name: heptabase-to-obsidian
description: 把 Heptabase 的白板、卡片、圖片完整搬到 Obsidian，並產生免安裝的 HTML 白板預覽。當使用者提到 Heptabase 搬家、Heptabase 匯出、Heptabase 轉 Obsidian、Heptabase 備份 zip、All-Data.json，或想在沒有 Heptabase 的情況下看自己的白板時使用。Migrate Heptabase whiteboards, cards and images to Obsidian with a no-install HTML whiteboard preview.
---

# Heptabase 搬家到 Obsidian

這個 Skill 帶使用者把 Heptabase 完整備份搬成 Obsidian 資料夾，同時產生一個雙擊就能看原本白板排版的 HTML。所有程式都在 `scripts/`，只用 Python 內建模組。

## 鐵則

1. **只輸出到新的資料夾。** 絕對不要寫進使用者現有的 Obsidian Vault，也不要修改、移動、刪除 Heptabase 備份。`migrate.py` 遇到非空資料夾會停下來，不要繞過它。
2. **不靜默遺失。** 搬完一定要讀 `_搬家紀錄/搬家報告.md`，把對帳表裡不一致的項目、缺少的檔案、檔名有調整的卡片，用白話告訴使用者。
3. **Markdown 是正本，HTML 是快照。** 跟使用者說清楚 HTML 不會跟著 Obsidian 的修改更新。
4. **放進 Vault 是使用者自己的決定。** 驗收完只提出建議，由使用者決定要不要、放到哪裡。

## 流程

### 1. 找到備份

請使用者提供 Heptabase 完整備份 zip（**Settings → Backup → Export now**，畫面上有 **Include files and images** 就要勾）。不需要解壓縮，`migrate.py` 直接讀 zip，解壓縮反而可能因為卡片標題太長在 Windows 失敗。

先檢查兩件事：

```bash
python3 scripts/build_viewer.py --src <備份.zip> --out /tmp/h2o-inspect --inspect | head -40
```

- 指令報錯「找不到 All-Data.json」：不是完整備份，請使用者重新匯出。
- `files_in_backup` 是 0 或遠小於 `files_referenced`：這份備份沒有包含圖片（我們實測沒勾時 zip 只有 2.4 MB，勾了是 141 MB）。先告訴使用者，讓他決定要重新匯出還是先搬文字。
- `whiteboards` 是所有白板名稱，步驟 2 會用到。

### 2. 確認範圍

只在需要時問一個問題，把選項講清楚：

- 全部搬（預設），或只搬某幾張白板：`--board 關鍵字`，可重複，子白板會一起搬。
- 要不要排除 Heptabase 內建的新手教學白板：`--exclude-board 新手教學`。被排除白板上的卡片如果被其他卡片引用，仍會搬過來。

白板名稱用步驟 1 的 `whiteboards` 清單，關鍵字取名稱裡不重複的一段即可。

### 3. 搬家

```bash
python3 scripts/migrate.py <備份.zip> <新的輸出資料夾> [--board …] [--exclude-board …] [--theme light]
```

它會依序做三件事：產生 HTML 白板（`build_viewer.py`），轉成 Obsidian Markdown（`to_obsidian.py`），驗收連結、圖片、檔名（`verify.py`）。驗收失敗時結束代碼是 1，要把問題逐條讀給使用者，不要宣稱成功。

### 4. 回報

讀 `_搬家紀錄/搬家報告.md`，用三句話回報：

1. 搬了什麼：白板幾張、卡片幾張、圖片幾個，和 Heptabase 的數字是否一致。
2. 有什麼要注意：缺少的檔案、沒有對應格式的內容、依設計不搬的內容（垃圾桶、日誌、PDF 卡等）。
3. 下一步：先雙擊 `0-開啟白板.html` 確認，再把資料夾放進 Obsidian，入口是 `0-總覽.md`。

如果環境裡有瀏覽器可以用，可以自己打開 `0-開啟白板.html` 截圖確認畫面正常。

### 5. 只想預覽，不想搬

給使用者 `tools/Heptabase離線白板檢視器.html`，用 Chrome、Edge 或 Arc 打開，把 zip 拖進去。資料只在本機讀取。

## 輸出結構

```
<輸出資料夾>/
├─ 0-開啟白板.html        免安裝白板，讀 assets/viewer/data.js
├─ 0-總覽.md              Obsidian 入口
├─ <白板>/<白板>.md        白板整理頁：依區塊與位置列出卡片、文字、圖片、連線
├─ <白板>/<卡片>.md        每張卡片一份，放在第一次出現的白板
├─ <白板>/<子白板>/        子白板是子資料夾
├─ 未放上白板的卡片/
├─ assets/                圖片（Markdown 與 HTML 共用）
└─ _搬家紀錄/搬家報告.md、白板轉換報告.md
```

- 所有筆記名稱全庫唯一，連結一律是 `[[名稱]]`，資料夾放哪裡都不會斷。
- 檔名統一 NFC，Windows 不能用的字元換成全形字，筆記標題維持原樣。
- frontmatter 有 `heptabase_id`、`created`、`updated`、`boards`、`tags`，以及 Heptabase 的屬性。

## 常見狀況

| 狀況 | 處理 |
|---|---|
| 報告說「這份匯出沒有勾選 Include files and images」 | 請使用者重新匯出含圖片的備份，或用 `--extra-assets 另一份含圖片的備份.zip` 補圖 |
| 少數圖片缺檔 | 通常是影片卡的影片或 Heptabase 本來就沒存的檔案，筆記裡有警告框標出位置，列給使用者看 |
| `未知區塊`、`未知文字樣式` | 內容已用純文字保留，告訴使用者是哪幾種，建議回報 Issue |
| 使用者要把搬家結果整理成課程或教材包 | 參考 `docs/case-study.md` 與 `examples/course-package/`，那是客製範本，不能直接套用 |

完整的踩坑清單在 `docs/pitfalls.md`，遇到沒看過的狀況先讀它。
