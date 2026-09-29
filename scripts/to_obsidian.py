#!/usr/bin/env python3
"""把 build_viewer.py 產生的 data.js 轉成 Obsidian 可以直接開的 Markdown 資料夾。

  python to_obsidian.py --data <輸出資料夾>/assets/viewer/data.js --out <輸出資料夾>
                        [--exclude-board 關鍵字 ...] [--viewer-html 0-開啟白板.html]

設計原則
- 每張白板變成一個資料夾，裡面一份「白板整理頁」，子白板變成子資料夾。
- 每張卡片變成一份 .md，放在它第一次出現的白板資料夾；沒放上任何白板的卡片集中到「未放上白板的卡片」。
- 所有筆記名稱全庫唯一，連結一律用純檔名 [[名稱]]，整個資料夾搬到哪裡都不會斷。
- 圖片共用最外層的 assets/，Markdown 與 HTML 白板讀的是同一份檔案。
- 每個來源物件都要對到輸出，或寫進搬家報告，不做靜默刪除。
"""
import argparse, datetime, json, os, re, sys, unicodedata
from collections import Counter, OrderedDict, defaultdict

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from pm2md import Ctx, render_blocks, inline_text, wikilink, esc_text, image_md  # noqa: E402

ORPHAN_NAME = '未放上白板的卡片'
ROOT_NOTE = '0-總覽'
LOG_DIR = '_搬家紀錄'

# Windows 與 Obsidian 不能用在檔名裡的字，換成長得很像的全形字，標題看起來幾乎一樣
FW = {'\\': '＼', '/': '／', ':': '：', '*': '＊', '?': '？', '"': '＂', '<': '〈', '>': '〉',
      '|': '｜', '#': '＃', '^': '＾', '[': '［', ']': '］'}
WIN_RESERVED = {'con', 'prn', 'aux', 'nul'} | {'com%d' % i for i in range(1, 10)} | {'lpt%d' % i for i in range(1, 10)}


def nfc(s):
    return unicodedata.normalize('NFC', s or '')


def norm_ws(s):
    return re.sub(r'\s+', ' ', s or '').strip()


def safe_name(s, maxlen=60):
    """回傳（安全檔名，是否有改動）。"""
    orig = norm_ws(nfc(s))
    x = ''.join(FW.get(ch, ch) for ch in orig)
    x = re.sub(r'[\x00-\x1f​﻿]', '', x)
    x = re.sub(r'\s+', ' ', x).strip().strip('.').strip()
    if len(x) > maxlen:
        x = x[:maxlen].rstrip('，、。：；！？ ') + '…'
    if x.lower() in WIN_RESERVED:
        x += '＿'
    return x, x != orig


def reading_key(o):
    # 由上到下、由左到右；120px 以內視為同一列，跟人眼看白板的順序接近
    return (round((o.get('y') or 0) / 120.0), o.get('x') or 0)


def center_in(o, sec):
    cx, cy = o['x'] + (o.get('w') or 0) / 2, o['y'] + (o.get('h') or 0) / 2
    return sec['x'] <= cx <= sec['x'] + (sec.get('w') or 0) and sec['y'] <= cy <= sec['y'] + (sec.get('h') or 0)


def iso(t):
    if not t:
        return None
    try:
        d = datetime.datetime.fromisoformat(t.replace('Z', '+00:00')).astimezone()
        return d.strftime('%Y-%m-%dT%H:%M:%S')
    except Exception:
        return None


def yq(v):
    return json.dumps(v, ensure_ascii=False)


def load_data(path):
    s = open(path, encoding='utf-8').read()
    return json.loads(s[s.index('=') + 1:s.rstrip().rindex(';')])


def convert(D, out, exclude=(), viewer_html='0-開啟白板.html'):
    C, B = D['cards'], D['boards']
    MEDIA, ASSETS, MISSING = D.get('media') or {}, D.get('assets') or {}, D.get('missing') or {}
    STATS, WARN = Counter(), []
    renamed = []

    # ---------------------------------------------------------------- names (全庫唯一)
    used = set()

    def claim(folder, title, fallback):
        base, changed = safe_name(title)
        base = base or fallback
        name, k = base, 2
        while name.lower() in used:
            name = '%s (%d)' % (base, k)
            k += 1
        used.add(name.lower())
        if changed or name != base:
            renamed.append((norm_ws(title) or '（無標題）', name))
        return (folder + '/' + name) if folder else name

    used.update({ROOT_NOTE.lower(), ORPHAN_NAME.lower(), '搬家報告', '白板轉換報告'})
    excluded_boards = {bid for bid, b in B.items() if any(k.lower() in (b.get('name') or '').lower() for k in exclude)}

    # ---------------------------------------------------------------- board folders
    board_folder, board_note, order, board_parent = OrderedDict(), {}, [], {}

    def place_board(bid, parent_folder, parent_bid=None):
        if bid in board_folder or bid not in B or bid in excluded_boards:
            return
        b = B[bid]
        fname, _ = safe_name(b.get('name') or '未命名白板', 50)
        folder = (parent_folder + '/' + fname) if parent_folder else fname
        # 同名資料夾加編號
        k, base = 2, folder
        while folder in board_folder.values():
            folder = '%s (%d)' % (base, k)
            k += 1
        board_folder[bid] = folder
        if parent_bid:
            board_parent[bid] = parent_bid
        board_note[bid] = claim(folder, b.get('name') or '未命名白板', '未命名白板-' + bid[:8])
        order.append(bid)
        subs = [o['ref'] for o in sorted([o for o in b['objects'] if o['type'] == 'board'], key=reading_key)]
        for c in list(dict.fromkeys(subs + (b.get('children') or []))):
            place_board(c, folder, bid)

    for r in D.get('roots') or []:
        place_board(r, '')
    for bid in sorted(B, key=lambda i: B[i].get('name') or ''):
        place_board(bid, '')          # 找不到上層的白板也要有位置

    # ---------------------------------------------------------------- card homes
    note_of, home_of = {}, {}
    for bid in order:
        for o in sorted([o for o in B[bid]['objects'] if o['type'] == 'card'], key=reading_key):
            cid = o['ref']
            if cid in note_of or cid not in C:
                continue
            note_of[cid] = claim(board_folder[bid], C[cid].get('title'), '未命名卡片-' + cid[:8])
            home_of[cid] = bid

    on_any_board = {o['ref'] for b in B.values() for o in b['objects'] if o['type'] == 'card'}
    skipped_excluded = []
    for cid in sorted(C, key=lambda i: (C[i].get('created') or '', i)):
        if cid in note_of:
            continue
        if cid in on_any_board:           # 只出現在被排除的白板上
            skipped_excluded.append(cid)
            continue
        note_of[cid] = claim(ORPHAN_NAME, C[cid].get('title'), '未命名卡片-' + cid[:8])
        home_of[cid] = None
    # 被排除白板上的卡片，如果被別的卡片引用到，還是要搬
    changed = True
    while changed:
        changed = False
        for cid in list(note_of):
            for r in C[cid].get('links') or []:
                if r in skipped_excluded and r not in note_of:
                    note_of[r] = claim(ORPHAN_NAME, C[r].get('title'), '未命名卡片-' + r[:8])
                    skipped_excluded.remove(r)
                    changed = True

    # ---------------------------------------------------------------- resolvers
    def resolve_card(cid):
        return (note_of[cid].split('/')[-1], norm_ws(nfc(C[cid].get('title')))) if cid in note_of else None

    def resolve_file(fid, note_dir):
        src = ASSETS.get(fid)
        if not src:
            return None
        rel = os.path.relpath(src, note_dir or '.').replace(os.sep, '/')
        return rel, os.path.basename(src)

    def resolve_media(x):
        return MEDIA.get(x) or MISSING.get(x)

    def ctx_for(path):
        return Ctx(resolve_card, resolve_file, resolve_media, STATS, os.path.dirname(path))

    FILES = OrderedDict()

    # ---------------------------------------------------------------- card notes
    def first_block_is_title(blocks, title):
        if not blocks or blocks[0].get('type') not in ('heading', 'paragraph'):
            return False
        return norm_ws(inline_text(blocks[0].get('content') or [])) == norm_ws(title)

    for cid, path in note_of.items():
        c = C[cid]
        title = norm_ws(c.get('title')) or '未命名卡片'
        fm = ['---', 'title: ' + yq(title), 'source: Heptabase', 'heptabase_id: ' + yq(cid)]
        if iso(c.get('created')):
            fm.append('created: ' + iso(c['created']))
        if iso(c.get('edited')):
            fm.append('updated: ' + iso(c['edited']))
        bl = [b for b in (c.get('boards') or []) if b in board_note]
        if bl:
            fm.append('boards:')
            fm += ['  - ' + yq(wikilink(board_note[b].split('/')[-1])) for b in bl]
        tags = ['heptabase'] + [re.sub(r'[\s#,]+', '-', t).strip('-') for t in (c.get('tags') or []) if t]
        fm.append('tags:')
        fm += ['  - ' + yq(t) for t in tags]
        for p in c.get('props') or []:
            k = re.sub(r'[^\w一-鿿]+', '_', str(p.get('name') or 'prop')).strip('_') or 'prop'
            fm.append('%s: %s' % (k, yq(p.get('value'))))
        fm += ['---', '']
        blocks = (c.get('doc') or {}).get('content') or [] if isinstance(c.get('doc'), dict) else []
        if isinstance(c.get('doc'), str):
            body = esc_text(c['doc'])
            STATS['卡片內容是純文字'] += 1
        else:
            if first_block_is_title(blocks, title):
                blocks = blocks[1:]
            body = render_blocks(blocks, ctx_for(path)).strip()
        FILES[path + '.md'] = '\n'.join(fm) + '# ' + esc_text(title) + '\n\n' + (body + '\n' if body else '')
        STATS['卡片筆記'] += 1

    # ---------------------------------------------------------------- board notes
    def obj_label(b, oid):
        for o in b['objects']:
            if o['id'] != oid:
                continue
            t = o['type']
            if t == 'card':
                r = resolve_card(o['ref'])
                return wikilink(*r) if r else '（卡片）'
            if t == 'section':
                return '區塊「%s」' % esc_text(o.get('title') or '')
            if t == 'board':
                return wikilink(board_note[o['ref']].split('/')[-1]) if o['ref'] in board_note else '白板'
            if t == 'text':
                txt = norm_ws(inline_text(sum([(x.get('content') or []) for x in (o.get('doc') or {}).get('content') or []], [])))
                return '文字「%s」' % esc_text(txt[:20])
            if t == 'image':
                return '圖片「%s」' % esc_text(o.get('name') or '')
            return t
        return '（已刪除的物件）'

    def quote(text):
        return '\n'.join(('> ' + l) if l else '>' for l in text.split('\n'))

    for bid in order:
        b, folder, path = B[bid], board_folder[bid], board_note[bid]
        ctx = ctx_for(path)
        objs = b['objects']
        parent = [board_parent[bid]] if bid in board_parent else []
        others = [p for p in (b.get('parents') or []) if p in board_note and p not in parent]
        fm = ['---', 'title: ' + yq(b['name']), 'type: heptabase-whiteboard', 'source: Heptabase', 'heptabase_id: ' + yq(bid)]
        if iso(b.get('created')):
            fm.append('created: ' + iso(b['created']))
        if iso(b.get('edited')):
            fm.append('updated: ' + iso(b['edited']))
        if parent:
            fm.append('parent: ' + yq(wikilink(board_note[parent[0]].split('/')[-1])))
        fm += ['tags:', '  - heptabase', '  - heptabase-whiteboard', '---', '']
        out_lines = ['# ' + esc_text(b['name'])]
        if parent:
            out_lines.append('上一層：' + wikilink(board_note[parent[0]].split('/')[-1]))
        if others:
            out_lines.append('也出現在：' + '、'.join(wikilink(board_note[p].split('/')[-1]) for p in others))
        out_lines.append('> [!tip] 這頁是原本 Heptabase 白板的整理版\n> 下面依白板上的區塊與位置，由上到下、由左到右列出所有內容。'
                         '想看原本的白板排版，雙擊搬家資料夾最外層的「%s」。' % viewer_html)
        if not objs:
            out_lines.append('> [!info] 這張白板在 Heptabase 裡是空的。')
        secs = sorted([o for o in objs if o['type'] == 'section'], key=reading_key)
        groups = OrderedDict((s['id'], []) for s in secs)
        groups[None] = []
        for o in sorted([o for o in objs if o['type'] != 'section'], key=reading_key):
            home, best = None, None
            for s in secs:
                if center_in(o, s):
                    area = (s.get('w') or 0) * (s.get('h') or 0)
                    if best is None or area < best:
                        best, home = area, s['id']
            groups[home].append(o)

        def render_obj(o):
            t = o['type']
            if t == 'card':
                r = resolve_card(o['ref'])
                return '- ' + wikilink(*r) if r else '- （這張卡片不在搬家範圍）'
            if t == 'board':
                if o['ref'] not in board_note:
                    return '- （子白板已排除或已刪除）'
                sb = B[o['ref']]
                n = sum(1 for x in sb['objects'] if x['type'] == 'card')
                return '- 子白板：' + wikilink(board_note[o['ref']].split('/')[-1]) + '（%d 張卡片）' % n
            if t == 'text':
                body = render_blocks((o.get('doc') or {}).get('content') or [], ctx)
                return '\n' + quote('[!note] 白板上的文字\n' + body) + '\n'
            if t == 'image':
                fid = next((f for f, p in ASSETS.items() if p == o.get('src')), None)
                r = resolve_file(fid, folder) if fid else None
                if r:
                    return '\n' + image_md(r[0], o.get('name') or r[1]) + '\n'
                return '\n> [!warning] 白板上的圖片沒有在備份裡：%s\n' % esc_text(o.get('name') or o.get('missing') or '')
            if t == 'chat':
                lines = ['> [!quote]- AI 對話（%d 則）' % len(o.get('msgs') or [])]
                for m in o.get('msgs') or []:
                    lines.append('>')
                    lines += [('> ' + l) if l else '>' for l in render_blocks((m.get('doc') or {}).get('content') or [], ctx).split('\n')]
                return '\n' + '\n'.join(lines) + '\n'
            if t == 'web':
                return '- 網頁：[%s](%s)' % (esc_text(o.get('title') or o.get('url') or '連結'), o.get('url') or '')
            STATS['白板上未知物件:' + t] += 1
            return '- （%s）' % t

        for sid, items in groups.items():
            if not items:
                continue
            if sid is None:
                out_lines.append('## 白板上其他內容' if secs else '## 白板內容')
            else:
                s = next(x for x in secs if x['id'] == sid)
                out_lines.append('## ' + esc_text(s.get('title') or '未命名區塊'))
            out_lines.append(re.sub(r'\n{3,}', '\n\n', '\n'.join(render_obj(o) for o in items)).strip())
        edges = b.get('edges') or []
        if edges:
            out_lines.append('## 白板上的連線')
            for e in edges:
                arrow = '↔' if e.get('startArrow') and e.get('endArrow') else ('→' if e.get('endArrow') else ('←' if e.get('startArrow') else '－'))
                lbl = '（%s）' % esc_text(e['label']) if e.get('label') else ''
                out_lines.append('- %s %s %s%s' % (obj_label(b, e['from']), arrow, obj_label(b, e['to']), lbl))
        for k, v in Counter(o['type'] for o in objs).items():
            STATS['白板物件:' + k] += v
        STATS['白板連線'] += len(edges)
        STATS['白板整理頁'] += 1
        FILES[path + '.md'] = '\n'.join(fm) + '\n\n'.join(out_lines) + '\n'

    orphans = [cid for cid, p in note_of.items() if p.startswith(ORPHAN_NAME + '/')]
    if orphans:
        FILES[ORPHAN_NAME + '/' + ORPHAN_NAME + '.md'] = (
            '---\ntitle: "%s"\ntype: heptabase-whiteboard\ntags:\n  - heptabase\n---\n# %s\n\n'
            '這些卡片在 Heptabase 的卡片庫裡，但沒有放在任何白板上，多半是草稿或舊版本，確認後可以再移到合適的地方。\n\n' % (ORPHAN_NAME, ORPHAN_NAME)
            + '\n'.join('- ' + wikilink(*resolve_card(c)) for c in sorted(orphans, key=lambda c: note_of[c])) + '\n')

    # ---------------------------------------------------------------- root note
    def tree(bid, depth):
        n = sum(1 for o in B[bid]['objects'] if o['type'] == 'card')
        lines = ['%s- %s（%d 張卡片）' % ('\t' * depth, wikilink(board_note[bid].split('/')[-1]), n)]
        for o in sorted([o for o in B[bid]['objects'] if o['type'] == 'board'], key=reading_key):
            if o['ref'] in board_note and board_folder[o['ref']].startswith(board_folder[bid] + '/'):
                lines += tree(o['ref'], depth + 1)
        return lines

    top = [bid for bid in order if '/' not in board_folder[bid]]
    meta = D.get('meta') or {}
    root = ['---', 'title: ' + yq(meta.get('title') or 'Heptabase 搬家結果'), 'type: heptabase-home', '---',
            '# ' + esc_text(meta.get('title') or 'Heptabase 搬家結果'), '',
            '> [!tip] 不用安裝任何程式也能看\n> 雙擊同一層的「%s」，就能用原本 Heptabase 的白板排版瀏覽全部內容，Mac 與 Windows 都可以。'
            '這份 Markdown 是正本，之後的修改都在 Obsidian 裡做。' % viewer_html, '',
            '## 白板', '']
    for bid in top:
        root += tree(bid, 0)
    if orphans:
        root += ['- %s（%d 張卡片）' % (wikilink(ORPHAN_NAME), len(orphans))]
    root += ['', '## 搬家紀錄', '',
             '- 來源：%s' % (meta.get('source') or ''),
             '- 備份時間：%s' % (meta.get('exportedAt') or '未知'),
             '- 白板 %d 張、卡片 %d 張、圖片與附件 %d 個' % (len(order), len(note_of), len(set(ASSETS.values()))),
             '- 完整清點結果請看 [[搬家報告]]', '']
    FILES[ROOT_NOTE + '.md'] = '\n'.join(root)

    # ---------------------------------------------------------------- report
    all_cards, all_boards = len(C), len(B)
    rows = [
        ('卡片', all_cards, len(note_of), '被排除白板上、而且沒有被其他卡片引用的卡片：%d 張' % len(skipped_excluded) if skipped_excluded else ''),
        ('白板', all_boards, len(order), '依設定排除：%s' % '、'.join(B[b]['name'] for b in excluded_boards) if excluded_boards else ''),
        ('圖片與附件（有找到檔案）', len(set(ASSETS.values())), len(set(ASSETS.values())), ''),
        ('圖片與附件（備份裡沒有）', len(MISSING), 0, '請看下方「缺少的檔案」'),
    ]
    rep = ['---', 'title: "搬家報告"', 'type: heptabase-report', '---', '# 搬家報告', '',
           '產生時間：%s' % datetime.datetime.now().astimezone().strftime('%Y-%m-%d %H:%M'), '',
           '| 項目 | Heptabase | Obsidian | 說明 |', '|---|---|---|---|']
    rep += ['| %s | %s | %s | %s |' % r for r in rows]
    rep += ['', '## 轉換細節', ''] + ['- %s：%d' % kv for kv in sorted(STATS.items())]
    unknown = [k for k in STATS if k.startswith(('未知', '白板上未知'))]
    rep += ['', '## 需要注意', '']
    notes = []
    if unknown:
        notes.append('有 %d 種內容格式沒有對應的 Markdown，已經用純文字保留：%s' % (len(unknown), '、'.join(unknown)))
    notes += ((D.get('report') or {}).get('issues') or [])
    if MISSING:
        notes.append('筆記裡會用警告框標出這 %d 個缺少的檔案原本的位置' % len(MISSING))
    if skipped_excluded:
        notes.append('被排除的白板上有 %d 張卡片沒有搬（原始資料仍在 Heptabase 備份裡）' % len(skipped_excluded))
    rep += ['- ' + n for n in notes] or ['- 沒有需要處理的項目']
    bnotes = ((D.get('report') or {}).get('notes') or [])
    if bnotes:
        rep += ['', '## 依設計不搬的內容', ''] + ['- ' + n for n in bnotes]
    if MISSING:
        rep += ['', '## 缺少的檔案', ''] + ['- %s' % esc_text(v.get('name') or k) for k, v in MISSING.items()]
    if renamed:
        rep += ['', '## 檔名有調整的卡片', '', '標題裡有檔名不能用的符號、太長或重複時，檔名會調整，筆記裡的標題維持原樣。', '',
                '| 原本標題 | 檔名 |', '|---|---|'] + ['| %s | %s |' % (esc_text(a, True), esc_text(b_, True)) for a, b_ in renamed]
    FILES[LOG_DIR + '/搬家報告.md'] = '\n'.join(rep) + '\n'

    # ---------------------------------------------------------------- emit
    for vp, txt in FILES.items():
        p = os.path.join(out, nfc(vp))
        os.makedirs(os.path.dirname(p), exist_ok=True)
        with open(p, 'w', encoding='utf-8', newline='\n') as f:
            f.write(txt)
    summary = {'notes': len(FILES), 'cards': len(note_of), 'boards': len(order), 'orphans': len(orphans),
               'assets': len(set(ASSETS.values())), 'missing_files': len(MISSING), 'renamed': len(renamed),
               'excluded_cards': len(skipped_excluded), 'unknown_formats': unknown, 'source_cards': all_cards,
               'source_boards': all_boards, 'excluded_boards': len(excluded_boards)}
    return summary


def _utf8_console():
    # Windows 的終端機或 CI 預設編碼可能不是 UTF-8，印出中文與符號時會直接當掉
    for s in (sys.stdout, sys.stderr):
        try:
            s.reconfigure(encoding='utf-8', errors='replace')
        except Exception:
            pass

def main():
    _utf8_console()
    ap = argparse.ArgumentParser(description='data.js（build_viewer.py 產生）→ Obsidian Markdown')
    ap.add_argument('--data', required=True)
    ap.add_argument('--out', required=True)
    ap.add_argument('--exclude-board', action='append', default=[])
    ap.add_argument('--viewer-html', default='0-開啟白板.html')
    a = ap.parse_args()
    s = convert(load_data(a.data), a.out, a.exclude_board, a.viewer_html)
    print(json.dumps(s, ensure_ascii=False, indent=1))


if __name__ == '__main__':
    main()
