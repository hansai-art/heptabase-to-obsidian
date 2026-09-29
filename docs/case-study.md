# 案例：把一門線上課程從 Heptabase 搬成可閱讀的教材包

[回到 README](../README.md)

這是我自己的搬家紀錄，對象是《我獨自升級！用 ChatGPT 打造一人公司》這門課。一般的搬家用 `migrate.py` 就夠了，這篇是搬完之後，我怎麼再往前一步，把內容整理成學生拿到就能讀的教材包。

## 起點

- Heptabase 裡有一張課程總覽白板，底下三張章節白板，一共 72 張卡片，300 多張圖片。
- 目標一：搬進 Obsidian，Markdown 當正本，之後由 AI 與我自己維護。
- 目標二：假設打開資料夾的人**沒有安裝任何軟體**，雙擊就能像逛 Heptabase 一樣，先看到全部卡片，可以縮放，再點進去讀。
- 目標三：Mac 與 Windows 都能用。

## 流程

### 1. 先做隔離的預覽版本，不碰原本的 Vault

用 `migrate.py` 輸出到一個全新的資料夾，逐項看搬家報告，再用 HTML 白板一張一張對照 Heptabase 原畫面。這個階段發現了 9 張圖片不見，原因是第一次匯出沒有包含圖片，重新匯出後補齊。

### 2. 決定最外層只留兩個檔案

```
我獨自升級！用 ChatGPT 打造一人公司/
├─ 0-開啟課程.html     ← 不用安裝，雙擊就能讀
├─ 0-課程總覽.md       ← Obsidian 的入口
├─ 1-用 ChatGPT 建立專業團隊/
├─ 2-掌握商業邏輯/
├─ 3-面對 AI 時代的策略/
├─ 4-AI 時代的人力與流程管理/
└─ assets/
   ├─ 原圖/              ← 教材裡的圖片
   ├─ card-covers/       ← 卡片封面
   ├─ viewer/            ← HTML 用的程式與資料（用英文資料夾名，避免編碼問題）
   └─ 課程看板.base      ← Obsidian Bases 卡片看板
```

學生只需要知道一件事：「雙擊 0 開頭的 HTML」。

### 3. 用 frontmatter 描述課程結構

每一篇教材的 frontmatter 記錄它在課程裡的位置，HTML 閱讀器與 Obsidian 看板都讀同一份資料：

```yaml
---
title: "我從個人品牌到一人公司"
card_kind: lesson                        # lesson 教材／overview 章節總覽
card_title: "04｜我從個人品牌到一人公司"
chapter: 2
chapter_name: "第 2 章｜掌握商業邏輯"
section: "商業模式"                        # 章節裡的分組
course_order: 2004                       # 全課程的閱讀順序
summary: "沿著作品、課程、社群活動與國際年會的時間線，理解個人品牌如何累積成一人公司。"
cover: "[[0b333a46-04-我從個人品牌到一人公司.webp]]"
---
```

### 4. HTML 閱讀器直接讀 Markdown

`0-開啟課程.html` 讀的是打包進 `assets/viewer/content.js` 的 Markdown 原文，在瀏覽器裡用 markdown-it 即時渲染，所以：

- 內容永遠跟 Markdown 一致，重新打包一次就更新。
- 右上角的「讀取最新 MD」可以直接選擇課程資料夾，不用重新打包也能看到剛在 Obsidian 改的內容。
- 圖片找不到時，會自動用 NFC 與 NFD 兩種檔名再找一次，Mac 與 Windows 同步後也不會破圖。

![教材包全覽](images/case-reader-home-light.jpg)

![閱讀教材](images/case-reader-card.jpg)

### 5. 清掉舊平台的內容

課程原本放在我自己的平台上，首頁有舊的社群連結，外部參考連結，還有「如何使用 Heptabase」的說明。搬到新家後這些都不需要了，打包程式在產生首頁時會移除，而且是寫在程式裡的規則，下次重新打包也不會跑回來。

### 6. 取代舊資料夾，並且逐檔驗收

確認預覽版沒問題後，才把 Vault 裡的舊課程資料夾換掉，換完逐一比對 488 個檔案的檔名與大小，全部一致才算完成。總索引頁的連結也同步改成新的入口。

## 程式

[`examples/course-package/`](../examples/course-package/) 裡是這個案例用的打包程式與閱讀器，它依賴上面那套 frontmatter 欄位，所以不能直接套在別的內容上，但可以當作範本：

| 檔案 | 用途 |
|---|---|
| `pkg.py` | 從預覽 Vault 產生乾淨的教材包，改寫連結，只複製有用到的圖片 |
| `reader.js`、`reader.css`、`template.html` | Heptabase 風格的免安裝閱讀器 |

閱讀器需要 [markdown-it](https://github.com/markdown-it/markdown-it)（`npm install markdown-it`），打包時會把 `markdown-it.min.js` 一起複製進 `assets/viewer/`，學生端不用安裝任何東西。

## 學到的事

1. **先決定誰會打開這個資料夾。** 給自己用和給學生用，需要的入口完全不同。
2. **正本只能有一份。** Markdown 是正本，HTML 永遠是從 Markdown 產生的，不手動改 HTML。
3. **驗收要能被重複執行。** 數量，檔名，大小，連結，全部用程式比對，不靠肉眼。
4. **舊東西要用規則移除，不要手動刪。** 手動刪的內容，下次重新產生時又會回來。
