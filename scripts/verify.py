#!/usr/bin/env python3
"""搬家結果驗收：連結、圖片、檔名、Mac／Windows 相容性。

  python verify.py <搬家結果資料夾>

只用 Python 內建模組。發現問題時結束代碼為 1，並列出每一個問題。
"""
import os, re, sys, unicodedata
from collections import defaultdict

ILLEGAL = set('\\/:*?"<>|')
MAX_PATH = 200          # 保守值：Windows 預設路徑上限 260，要留給使用者自己的上層資料夾


def strip_code(t):
    t = re.sub(r'^(`{3,}|~{3,}).*?^\1\s*$', '', t, flags=re.S | re.M)
    return re.sub(r'`[^`\n]*`', '', t)


def check(root):
    problems, stats = [], defaultdict(int)
    files = []
    for dp, dn, fn in os.walk(root):
        dn[:] = [d for d in dn if not d.startswith('.')]
        for f in fn:
            files.append(os.path.relpath(os.path.join(dp, f), root).replace(os.sep, '/'))
    by_base = defaultdict(list)
    for f in files:
        base = f.rsplit('/', 1)[-1]
        by_base[base.lower()].append(f)
        if base.lower().endswith('.md'):
            by_base[base[:-3].lower()].append(f)
        for part in f.split('/'):
            if unicodedata.normalize('NFC', part) != part:
                problems.append('檔名不是 NFC 格式（換到另一台電腦可能破圖）：' + f)
            if ILLEGAL & set(part):
                problems.append('檔名含有 Windows 不能用的字元：' + f)
            if part != part.rstrip(' .'):
                problems.append('檔名結尾是空白或句點（Windows 會出錯）：' + f)
        if len(f) > MAX_PATH:
            problems.append('路徑太長（%d 字，Windows 可能打不開）：%s' % (len(f), f))
    for f in files:
        if not f.endswith('.md'):
            continue
        stats['筆記'] += 1
        t = strip_code(open(os.path.join(root, f), encoding='utf-8').read())
        d = os.path.dirname(f)
        for m in re.finditer(r'(!?)\[\[([^\]\n]+?)\]\]', t):
            target = m.group(2).split('|')[0].split('#')[0].strip()
            if not target:
                continue
            stats['嵌入' if m.group(1) else '連結'] += 1
            key = target.rsplit('/', 1)[-1].lower()
            if not (by_base.get(key) or by_base.get(key + '.md')):
                problems.append('連結指向不存在的筆記：%s → [[%s]]' % (f, target))
            elif len(by_base.get(key, [])) > 1 and not m.group(1):
                problems.append('有兩個以上同名筆記，連結可能跳錯：%s → [[%s]]' % (f, target))
        for m in re.finditer(r'!\[[^\]]*\]\((?:<([^>]+)>|([^)\s]+))', t):
            u = m.group(1) or m.group(2)
            if re.match(r'[a-z]+://', u):
                stats['外部圖片'] += 1
                continue
            stats['本機圖片'] += 1
            p = os.path.normpath(os.path.join(root, d, u))
            if not os.path.exists(p):
                problems.append('圖片檔不存在：%s → %s' % (f, u))
    return problems, dict(stats), len(files)


def _utf8_console():
    # Windows 的終端機或 CI 預設編碼可能不是 UTF-8，印出中文與符號時會直接當掉
    for s in (sys.stdout, sys.stderr):
        try:
            s.reconfigure(encoding='utf-8', errors='replace')
        except Exception:
            pass

def main():
    _utf8_console()
    root = sys.argv[1] if len(sys.argv) > 1 else '.'
    problems, stats, n = check(root)
    print('檢查 %d 個檔案：%s' % (n, '、'.join('%s %d' % kv for kv in stats.items())))
    if problems:
        print('發現 %d 個問題：' % len(problems))
        for p in problems[:200]:
            print('  ✗ ' + p)
        sys.exit(1)
    print('✓ 全部通過：連結、圖片、檔名都沒有問題')


if __name__ == '__main__':
    main()
