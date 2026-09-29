#!/usr/bin/env python3
"""Heptabase → Obsidian 一鍵搬家。

  python migrate.py <Heptabase 備份 .zip 或解壓後的資料夾> <輸出資料夾>
                    [--board 白板關鍵字 ...] [--exclude-board 白板關鍵字 ...]
                    [--title 標題] [--theme dark|light]

輸出資料夾一定要是新的（不存在或是空的），這個工具不會覆蓋任何既有檔案。
完成後的結構：

  輸出資料夾/
    0-開啟白板.html     雙擊就能看原本的白板排版，不用安裝任何程式
    0-總覽.md           Obsidian 的入口頁
    <白板名稱>/         每張白板一個資料夾，子白板是子資料夾
    未放上白板的卡片/
    assets/             圖片與附件（Markdown 與 HTML 共用）
    _搬家紀錄/          搬家報告與白板轉換報告
"""
import argparse, os, sys, json

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import build_viewer, to_obsidian, verify  # noqa: E402

HTML = '0-開啟白板.html'


def _utf8_console():
    # Windows 的終端機或 CI 預設編碼可能不是 UTF-8，印出中文與符號時會直接當掉
    for s in (sys.stdout, sys.stderr):
        try:
            s.reconfigure(encoding='utf-8', errors='replace')
        except Exception:
            pass

def main():
    _utf8_console()
    ap = argparse.ArgumentParser(description='Heptabase 完整備份 → Obsidian 資料夾＋免安裝的 HTML 白板')
    ap.add_argument('src', help='Heptabase 備份 .zip（Settings → Backup → Export，勾選 Include files and images）或解壓後的資料夾')
    ap.add_argument('out', help='輸出資料夾（必須是新的）')
    ap.add_argument('--board', action='append', default=[], help='只搬名稱含此關鍵字的白板與它的子白板，可重複')
    ap.add_argument('--exclude-board', action='append', default=[], help='不搬名稱含此關鍵字的白板，可重複')
    ap.add_argument('--title', default=None)
    ap.add_argument('--theme', default='dark', choices=['dark', 'light'])
    ap.add_argument('--extra-assets', default=None, help='另一份含圖片的備份，只用來補圖片')
    a = ap.parse_args()

    if os.path.exists(a.out) and not os.path.isdir(a.out):
        sys.exit('✗「%s」是一個檔案，請指定一個新的資料夾名稱。' % a.out)
    if os.path.exists(a.out) and os.listdir(a.out):
        sys.exit('✗ 輸出資料夾「%s」已經有東西了。為了不覆蓋你的資料，請指定一個新的資料夾。' % a.out)
    os.makedirs(a.out, exist_ok=True)

    print('① 讀取 Heptabase 備份，產生免安裝的 HTML 白板…')
    va = build_viewer.make_parser().parse_args(['--src', a.src, '--out', a.out, '--theme', a.theme,
                                                '--html-name', HTML, '--data-path', 'assets/viewer/data.js',
                                                '--report-path', '_搬家紀錄/白板轉換報告.md']
                                               + sum([['--board', b] for b in a.board], [])
                                               + sum([['--exclude-board', b] for b in a.exclude_board], [])
                                               + (['--title', a.title] if a.title else [])
                                               + (['--extra-assets', a.extra_assets] if a.extra_assets else []))
    data = build_viewer.run(va)

    print('② 轉成 Obsidian Markdown…')
    s = to_obsidian.convert(data, a.out, [], HTML)   # 排除已在上一步處理

    print('③ 驗收連結、圖片與檔名…')
    problems, stats, n = verify.check(a.out)

    print()
    print('搬家完成：%s' % os.path.abspath(a.out))
    print('  白板 %d／%d 張，卡片 %d／%d 張，圖片與附件 %d 個' % (s['boards'], s['source_boards'], s['cards'], s['source_cards'], s['assets']))
    if s['missing_files'] and s['assets'] == 0:
        print('  ⚠ 這份備份沒有包含任何圖片：請到 Heptabase 的 Settings → Backup → Export now 重新匯出，並勾選 Include files and images')
    elif s['missing_files']:
        print('  ⚠ 備份裡缺少 %d 個檔案（清單在 _搬家紀錄/搬家報告.md）' % s['missing_files'])
    if s['unknown_formats']:
        print('  ⚠ 有沒有對應的內容格式，已用純文字保留：%s' % '、'.join(s['unknown_formats']))
    if problems:
        print('  ✗ 驗收發現 %d 個問題：' % len(problems))
        for p in problems[:30]:
            print('    - ' + p)
        sys.exit(1)
    print('  ✓ 驗收通過：%s' % '、'.join('%s %d' % kv for kv in stats.items()))
    print()
    print('下一步：先雙擊「%s」確認內容，再把整個資料夾拖進你的 Obsidian Vault。' % HTML)


if __name__ == '__main__':
    main()
