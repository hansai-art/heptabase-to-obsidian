# Heptabase 搬家到 Obsidian

繁體中文｜[English](README.en.md)

[![搬家測試](https://github.com/hansai-art/heptabase-to-obsidian/actions/workflows/test.yml/badge.svg)](https://github.com/hansai-art/heptabase-to-obsidian/actions/workflows/test.yml)

把 Heptabase 的白板、卡片、圖片一次完整搬到 Obsidian，搬家前後都能用瀏覽器直接預覽，不用安裝任何軟體。

![操作示範：把 Heptabase 備份拖進瀏覽器，白板、卡片、圖片立刻出現](docs/images/demo.gif)

這套工具是我（林思翰）把一門線上課程從 Heptabase 搬到 Obsidian 時做出來的，整個 Heptabase 有 19 張白板，181 張卡片，371 個圖片與附件，課程本身是其中 4 張白板，72 張卡片。搬家過程踩過的坑都已經寫進程式，也整理在這份說明裡，希望你只要搬一次就成功。

> [!TIP]
> **只想先看看自己的白板？** 下載 [`tools/Heptabase離線白板檢視器.html`](tools/Heptabase離線白板檢視器.html)，用瀏覽器打開，把 Heptabase 備份 zip 拖進去就好，資料只在你的電腦上讀取，不會上傳。

## 目錄

- [搬家前後對照](#搬家前後對照)
- [這個工具會幫你做什麼](#這個工具會幫你做什麼)
- [三種用法，挑一種就好](#三種用法挑一種就好)
- [完整搬家步驟](#完整搬家步驟)
- [踩坑清單](#踩坑清單)
- [進階：我怎麼把課程再整理成可閱讀的教材包](#進階我怎麼把課程再整理成可閱讀的教材包)
- [常見問題](#常見問題)
- [已知限制](#已知限制)

## 搬家前後對照

以下全部是真實資料，來自《我獨自升級！用 ChatGPT 打造一人公司》這門課。

### 課程總覽白板

| 搬家前：Heptabase | 搬家後：免安裝 HTML 白板 |
|---|---|
| ![Heptabase 原本的課程總覽白板](docs/images/before-heptabase-map.jpg) | ![搬家後在瀏覽器打開的課程總覽白板](docs/images/after-html-map.jpg) |

### 第二章白板（連線、區塊、圖片都保留原位）

| 搬家前：Heptabase | 搬家後：免安裝 HTML 白板 |
|---|---|
| ![Heptabase 原本的第二章白板](docs/images/before-heptabase-ch2.jpg) | ![搬家後的第二章白板](docs/images/after-html-ch2.jpg) |

### 搬到 Obsidian 之後

每張白板變成一個資料夾與一份整理頁，每張卡片變成一份 Markdown，圖片放在同一個 `assets` 資料夾，連結全部接好。

| 白板整理頁 | 卡片筆記 |
|---|---|
| ![Obsidian 裡的白板整理頁，依區塊列出所有卡片](docs/images/obsidian-board.jpg) | ![Obsidian 裡的卡片筆記，保留建立時間、所屬白板與圖片](docs/images/obsidian-card.jpg) |

| 入口頁 | 關係圖（Graph view） |
|---|---|
| ![Obsidian 的搬家入口頁](docs/images/obsidian-home.jpg) | ![Obsidian 關係圖，每張白板都是一個群組](docs/images/obsidian-graph.jpg) |

### 在瀏覽器裡閱讀卡片、搜尋、看清點報告

| 點卡片閱讀全文 | 全文搜尋 |
|---|---|
| ![點開卡片閱讀全文](docs/images/after-html-card.jpg) | ![搜尋所有卡片](docs/images/after-html-search.jpg) |

| 卡片庫 | 轉換報告（來源與輸出逐項對帳） |
|---|---|
| ![卡片庫](docs/images/after-html-library.jpg) | ![轉換報告](docs/images/after-html-report.jpg) |

手機也能看：

<p>
<img src="docs/images/after-html-mobile.jpg" width="260" alt="手機上的白板">
<img src="docs/images/after-html-mobile-card.jpg" width="260" alt="手機上閱讀卡片">
</p>

## 這個工具會幫你做什麼

輸入一份 Heptabase 完整備份 zip，輸出一個新的資料夾：

```
搬家結果/
├─ 0-開啟白板.html      ← 雙擊就能看原本的白板排版，Mac 與 Windows 都可以
├─ 0-總覽.md            ← Obsidian 的入口頁
├─ 我的白板 A/
│  ├─ 我的白板 A.md      ← 白板整理頁：依區塊與位置列出所有卡片、文字、圖片、連線
│  ├─ 卡片一.md
│  ├─ 卡片二.md
│  └─ 子白板/            ← 白板裡的子白板變成子資料夾
├─ 未放上白板的卡片/     ← 在卡片庫但沒有放在任何白板上的卡片
├─ assets/              ← 圖片與附件，Markdown 和 HTML 共用同一份
└─ _搬家紀錄/
   ├─ 搬家報告.md        ← 每一項都有「Heptabase 幾個、Obsidian 幾個」
   └─ 白板轉換報告.md
```

三個原則：

1. **不靜默遺失**：每張卡片、每張白板、每張圖片都要對到輸出，對不到的會寫進搬家報告，並在筆記裡用警告框標出原本的位置。
2. **不覆蓋任何東西**：輸出資料夾必須是新的，你原本的 Obsidian Vault 和 Heptabase 備份都不會被動到。
3. **Markdown 是正本**：HTML 白板只是搬家當下的快照，方便沒裝 Obsidian 的人看，之後的修改都在 Obsidian 裡做。

## 三種用法，挑一種就好

| 你想做的事 | 用什麼 | 需要安裝 |
|---|---|---|
| 先看看自己的白板，或分享給沒有 Heptabase 的人看 | [`tools/Heptabase離線白板檢視器.html`](tools/Heptabase離線白板檢視器.html) | 不用，瀏覽器就好 |
| 一次搬到 Obsidian | [`scripts/migrate.py`](scripts/migrate.py) | Python 3.8 以上 |
| 讓 Claude 一步一步帶你搬 | [`SKILL.md`](SKILL.md) | Claude Code |

### 讓 Claude 帶你搬

有 Claude Code 的話，把這個 repo 放進 Skill 資料夾：

```bash
git clone https://github.com/hansai-art/heptabase-to-obsidian ~/.claude/skills/heptabase-to-obsidian
```

然後跟 Claude 說「幫我把 Heptabase 搬到 Obsidian，備份在下載資料夾」，它會照 [SKILL.md](SKILL.md) 的流程檢查備份，問你要搬哪些白板，執行搬家，最後讀報告給你聽。也可以到 [Releases](https://github.com/hansai-art/heptabase-to-obsidian/releases) 下載打包好的 Skill ZIP。

## 完整搬家步驟

### 步驟一：從 Heptabase 匯出完整備份

1. 打開 Heptabase，進到 **Settings → Backup → Export now**。
2. 如果畫面上有 **Include files and images** 的選項，一定要勾起來。
3. 下載得到一個 `Heptabase-Data-Backup-日期.zip`，**不用解壓縮**。

**怎麼確認有沒有包含圖片**：看 zip 的大小，我的課程沒勾圖片時只有 2.4 MB，勾了之後是 141 MB。如果你的白板上有很多圖片，但 zip 只有幾 MB，就是圖片沒有跟著匯出。

| 沒有包含圖片的備份 | 包含圖片的完整備份 |
|---|---|
| ![沒有勾選圖片時，每張圖都變成警告框](docs/images/pitfall-no-images.jpg) | ![完整備份，圖片都在原位](docs/images/after-html-card.jpg) |

### 步驟二：不用安裝任何程式，先預覽一次

1. 下載這個 repo 裡的 [`tools/Heptabase離線白板檢視器.html`](tools/Heptabase離線白板檢視器.html)（點進去之後按右上角的下載按鈕）。
2. 用 Chrome、Edge 或 Arc 打開（Safari 與 Firefox 還沒有完整測試）。
3. 把步驟一的 zip 拖進畫面。

| 打開檢視器 | 拖進備份後 |
|---|---|
| ![空白的檢視器，等待拖入 zip](docs/images/tool-empty.jpg) | ![拖入備份後立刻看到所有白板](docs/images/tool-loaded.jpg) |

左下角的「查看轉換報告」會列出這份備份裡有幾張白板，幾張卡片，幾個檔案，有沒有缺圖。**先在這一步確認資料是完整的，再開始搬家**，可以省掉很多來回。

### 步驟三：一行指令搬到 Obsidian

先確認電腦有 Python 3.8 以上：

- **Mac**：打開「終端機」輸入 `python3 --version`，第一次會跳出安裝開發者工具的提示，按安裝就好。
- **Windows**：到 [python.org](https://www.python.org/downloads/) 下載安裝，安裝畫面記得勾 **Add Python to PATH**。

下載這個 repo（綠色 **Code** 按鈕 → **Download ZIP**，解壓縮），然後在終端機執行：

```bash
# Mac
python3 scripts/migrate.py ~/Downloads/Heptabase-Data-Backup-XXXX.zip ~/Desktop/Heptabase搬家結果

# Windows（PowerShell）
python scripts\migrate.py "$HOME\Downloads\Heptabase-Data-Backup-XXXX.zip" "$HOME\Desktop\Heptabase搬家結果"
```

不需要安裝任何套件，全部只用 Python 內建功能。完成後會看到：

```
搬家完成：/Users/you/Desktop/Heptabase搬家結果
  白板 19／19 張，卡片 181／181 張，圖片與附件 371 個
  ⚠ 備份裡缺少 3 個檔案（清單在 _搬家紀錄/搬家報告.md）
  ✓ 驗收通過：筆記 204、連結 540、本機圖片 375、外部圖片 45、嵌入 1
```

常用的選項：

| 選項 | 用途 | 例子 |
|---|---|---|
| `--board 關鍵字` | 只搬名稱含這個關鍵字的白板，以及它底下的子白板 | `--board 學習地圖` |
| `--exclude-board 關鍵字` | 不搬某些白板與它底下的子白板，例如 Heptabase 內建的新手教學，HTML 白板也不會出現 | `--exclude-board 新手教學` |
| `--theme light` | HTML 白板改用淺色 | |
| `--title 標題` | HTML 白板左上角的名稱 | `--title "我的知識庫"` |

### 步驟四：看搬家報告，確認沒有東西不見

打開輸出資料夾裡的 `_搬家紀錄/搬家報告.md`，重點看三個地方：

1. **最上面的對帳表**：Heptabase 與 Obsidian 兩欄的數字要一樣，不一樣的會寫原因。
2. **缺少的檔案**：備份裡本來就沒有的檔案，通常是沒勾圖片，或是影片卡的影片。
3. **檔名有調整的卡片**：標題裡有 `/`、`:`、`?` 這類 Windows 不能用的符號，或標題重複時，檔名會調整，筆記裡的標題維持原樣。

### 步驟五：放進你的 Obsidian

1. 先雙擊 `0-開啟白板.html` 再看一次，確認內容都對。
2. 把整個輸出資料夾拖進你的 Obsidian Vault，或是直接用 Obsidian 的 **Open folder as vault** 打開它。
3. 從 `0-總覽.md` 開始逛。

連結一律用純檔名 `[[卡片名稱]]`，而且全部筆記的名稱都不重複，所以資料夾放在 Vault 的哪一層都不會斷。

### 步驟六：Mac 和 Windows 互通檢查

同一個資料夾要在 Mac 與 Windows 之間同步（例如用 Google Drive、Dropbox、iCloud），可以再跑一次驗收：

```bash
python3 scripts/verify.py ~/Desktop/Heptabase搬家結果
```

它會檢查每個連結，每張圖片，檔名編碼，Windows 不能用的字元，以及路徑長度。

### 先用示範資料試跑

還沒匯出自己的資料，也可以先用 repo 裡的示範備份試一次：

```bash
python3 scripts/migrate.py examples/demo-backup.zip 示範搬家結果
```

![示範備份搬家後的 HTML 白板](docs/images/demo-html.jpg)

示範備份裡刻意放了真實搬家會遇到的狀況：標題有特殊符號，重複標題，Mac 產生的檔名編碼，缺圖，子白板，同一張卡片放在兩張白板，垃圾桶裡的卡片，沒放上白板的卡片。

## 踩坑清單

完整說明與截圖在 [docs/pitfalls.md](docs/pitfalls.md)，這裡先列重點：

| 坑 | 症狀 | 這個工具的做法 |
|---|---|---|
| 匯出時沒有包含圖片 | 搬完才發現每張圖都是空的 | 預覽時就先檢查，報告會直接寫「這份匯出沒有勾選 Include files and images」 |
| 只用官方 Markdown 匯出 | 白板的位置、區塊、連線全部不見 | 改讀備份裡的 `All-Data.json`，裡面有每個物件的座標 |
| 在 Windows 解壓縮備份 | 卡片標題太長，解壓縮直接失敗 | 直接讀 zip，不解壓縮 |
| 同名圖片 | 備份把 `image.png` 改名成 `image 1.png`，圖片對錯卡片 | 先用檔案 ID，再用檔名加檔案大小比對 |
| Mac 與 Windows 的中文檔名編碼不同 | 換一台電腦就破圖 | 所有檔名統一轉成 NFC |
| 標題有 `/ : ? *` 等符號 | Windows 無法建立檔案，或連結斷掉 | 換成外觀接近的全形字，筆記標題保持原樣 |
| 直接雙擊 HTML 打開 | 瀏覽器不讓網頁讀旁邊的資料檔，畫面一片白 | 資料包成 `.js`，用 script 載入 |
| 想用 Obsidian Canvas 重建白板 | 版面還是會跑，維護成本很高 | 白板排版交給 HTML，Markdown 只管內容 |
| 連結帶完整路徑 | 資料夾一換位置，連結全斷 | 全庫名稱不重複，一律用純檔名連結 |
| 直接覆蓋原本的 Vault | 出錯就回不去 | 只輸出到新資料夾 |
| 以為搬完了 | 其實少了幾張卡 | 每一項都對帳，對不到的寫進報告 |
| YouTube 影片 | 離線時看不到縮圖 | 保留影片網址，連網時可以播放 |

## 進階：我怎麼把課程再整理成可閱讀的教材包

搬完之後，我又把課程整理成一個乾淨的教材包：最外層只有一個 HTML 和一個 Markdown，學生雙擊 HTML 就能像逛 Heptabase 一樣瀏覽全部教材。

| 全覽 | 點章節放大 |
|---|---|
| ![教材包全覽](docs/images/case-reader-home-light.jpg) | ![點章節放大](docs/images/case-reader-chapter.jpg) |

| 閱讀教材 | 深色模式 |
|---|---|
| ![閱讀教材](docs/images/case-reader-card.jpg) | ![深色模式](docs/images/case-reader-home-dark.jpg) |

這部分是依照我的課程結構客製的，程式放在 [`examples/course-package/`](examples/course-package/)，做法寫在 [docs/case-study.md](docs/case-study.md)，可以當作你整理自己內容的參考。

## 常見問題

完整版在 [docs/faq.md](docs/faq.md)。

**會不會動到我原本的資料？**
不會，程式只讀備份 zip，輸出到你指定的新資料夾，而且資料夾裡已經有東西時會直接停下來。

**我的資料會上傳到哪裡嗎？**
不會，HTML 檢視器與 Python 程式都只在你的電腦上執行，不會上傳任何資料。唯一會連網的情況，是卡片裡本來就是網路圖片或 YouTube 影片，瀏覽時會從原網址載入。

**搬完之後還可以回去改 Heptabase 嗎？**
可以，Heptabase 完全不受影響，但這份搬家結果不會自動同步，想更新就重新匯出一次，輸出到另一個新資料夾。

**HTML 白板會跟著我在 Obsidian 的修改更新嗎？**
不會，HTML 是搬家當下的快照，Markdown 才是之後要維護的正本。

## 已知限制

- HTML 檢視器只在 Chromium 核心的瀏覽器上測試過（Chrome、Edge、Arc 都是），Safari 與 Firefox 歡迎回報使用狀況。
- 日誌（Journal）、PDF 卡、AI Insight、心智圖不會搬，搬家報告會列出數量，原始資料仍在你的備份裡。
- Heptabase 的白板排版在 Obsidian 裡是用「白板整理頁」呈現，依區塊由上到下列出，不是 1:1 的畫布。想看原本的排版請開 HTML。
- 顏色與底線用 HTML 標籤保留，Obsidian 顯示正常，其他 Markdown 編輯器可能看到標籤原文。
- Heptabase 的匯出格式沒有公開規格，這個工具是依 2026 年 9 月的備份（Heptabase 1.112）寫的，格式如果改版，歡迎開 Issue 附上報告內容。

## 檔案結構

```
heptabase-to-obsidian/
├─ SKILL.md                    給 Claude Code 使用的 Skill
├─ tools/Heptabase離線白板檢視器.html   免安裝拖放檢視器
├─ scripts/
│  ├─ migrate.py               一鍵搬家（下面三支的組合）
│  ├─ build_viewer.py          備份 → HTML 白板
│  ├─ to_obsidian.py           HTML 白板資料 → Obsidian Markdown
│  ├─ pm2md.py                 Heptabase 卡片內容（ProseMirror）→ Markdown
│  ├─ verify.py                連結、圖片、檔名驗收
│  └─ viewer/                  HTML 白板的原始碼
├─ examples/
│  ├─ demo-backup.zip          示範備份（內容虛構）
│  ├─ make_demo.py             產生示範備份的程式
│  └─ course-package/          進階案例：課程教材包
└─ docs/                       踩坑清單、常見問題、案例、截圖
```

## 授權

MIT License，歡迎自由使用、修改、分享。

如果這個工具幫你搬家成功，歡迎在 Issue 分享你的經驗，或把你踩到的新坑告訴我，讓下一個人更順利。

**作者** 林思翰 Hans Lin，AI 導演與開發者，AITerms.tw 開發者，Taiwan.md 主要貢獻者。[完整經歷](https://www.techhanlin.tw/about/)

教學文章：[我把 Heptabase 搬到 Obsidian，連白板、卡片和圖片一起留下來](https://www.techhanlin.tw/heptabase-to-obsidian-migration-tool/)
