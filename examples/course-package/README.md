# 進階案例：課程教材包

這個資料夾是 [案例說明](../../docs/case-study.md) 裡用到的打包程式與閱讀器，依照《我獨自升級！用 ChatGPT 打造一人公司》的課程結構客製，**不能直接套用在別的內容上**，請當作範本參考。

| 檔案 | 用途 |
|---|---|
| `pkg.py` | 從搬家後的課程資料夾產生乾淨的教材包：最外層只留 `0-開啟課程.html` 與 `0-課程總覽.md`，連結改成純檔名，只複製有用到的圖片，並移除舊平台的連結 |
| `reader.js` | Heptabase 風格的閱讀器，讀取 frontmatter 的 `card_kind`、`chapter`、`section`、`course_order`、`summary`、`cover` 排出章節白板 |
| `reader.css`、`template.html` | 閱讀器的樣式與外框 |

使用方式：

```bash
npm install markdown-it          # 閱讀器用的 Markdown 渲染器，打包時會複製一份進教材包
python3 pkg.py <搬家後的課程資料夾> <輸出資料夾>
```

要改成你自己的內容，通常要調整的地方：

1. `pkg.py` 最上面的 `NAME`、`PREFIX`、`BOARD_TITLE`、`CH_FOLDER`。
2. `pkg.py` 第 3 段「root note」裡清除舊連結的規則。
3. `reader.js` 最上面的 `COURSE_NAME`、`BOARD_TITLE`、`SEC_COLS`。
