#!/usr/bin/env python3
"""
Heptabase Offline Viewer builder
================================
Heptabase 官方備份（Settings > Backup > Export now，勾選 Include files and images）
→ 可離線開啟的 HTML 白板檢視器。

  python build_viewer.py --src <備份資料夾或 .zip> --out <輸出資料夾>
                  [--board 關鍵字 ...] [--exclude-board 關鍵字 ...] [--title "標題"] [--theme dark|light]
                  [--single-file] [--inspect]

設計原則
- 卡片內容保留 Heptabase 原生 ProseMirror JSON，不轉成 Markdown，由檢視器在瀏覽器端渲染。
- 每一個來源物件都要對到輸出，或明列在轉換報告；不做靜默刪除。
- 輸出完全離線：index.html + data.js + assets/（檔名與位置可用參數調整），雙擊 HTML 即可開啟（file:// 可用）。
"""
import argparse, json, os, re, shutil, sys, zipfile, hashlib, unicodedata, datetime, tempfile
from collections import Counter, defaultdict
from urllib.parse import unquote

HERE = os.path.dirname(os.path.abspath(__file__))
UUID_RE = re.compile(r'[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}', re.I)

def log(*a): print(*a, file=sys.stderr)

def pick(d, *names, default=None):
    for n in names:
        if isinstance(d, dict) and n in d and d[n] is not None:
            return d[n]
    return default

def as_list(v):
    if v is None: return []
    if isinstance(v, dict): return list(v.values())
    if isinstance(v, list): return v
    return []

def num(v, default=0.0):
    try:
        f = float(v)
        return f if f == f else default
    except (TypeError, ValueError):
        return default

def parse_doc(raw):
    if raw is None: return None
    if isinstance(raw, dict): return raw
    s = str(raw)
    if s.lstrip().startswith('{'):
        try: return json.loads(s)
        except Exception: pass
    return s

def walk(node, fn):
    if isinstance(node, dict):
        fn(node)
        for c in node.get('content') or []: walk(c, fn)
    elif isinstance(node, list):
        for c in node: walk(c, fn)

BLOCK = re.compile(r'paragraph|heading|title|list_item|code_block|table_cell|table_header|blockquote')
def plain_text(doc):
    if doc is None: return ''
    if isinstance(doc, str): return doc
    out = []
    def rec(n):
        if not isinstance(n, dict): return
        t = n.get('type')
        if t == 'text': out.append(n.get('text') or ''); return
        if t == 'hard_break': out.append('\n'); return
        for c in n.get('content') or []: rec(c)
        if BLOCK.search(t or ''): out.append('\n')
    rec(doc)
    return re.sub(r'\n{2,}', '\n', ''.join(out)).strip()

def slug(s, maxlen=60):
    s = unicodedata.normalize('NFKC', s)
    s = re.sub(r'[\\/:*?"<>|#%&{}$!\'@+`=\s]+', '-', s).strip('-.')
    return (s[:maxlen] or 'file')

# --------------------------------------------------------------- source
def zip_name(info):
    n = info.filename
    if not info.flag_bits & 0x800:
        try: n = n.encode('cp437').decode('utf-8')
        except Exception: pass
    return n

class Source:
    """Reads a Heptabase backup either from a folder or directly from the .zip (no extraction,
    so over-long card titles cannot break anything)."""
    def __init__(self, path):
        self.path = path
        self.zip = None
        self.entries = {}   # logical path -> ZipInfo or filesystem path
        if os.path.isdir(path):
            for dp, _, fs in os.walk(path):
                for f in fs:
                    p = os.path.join(dp, f)
                    self.entries[os.path.relpath(p, path).replace(os.sep, '/')] = p
        elif zipfile.is_zipfile(path):
            self.zip = zipfile.ZipFile(path)
            for info in self.zip.infolist():
                if not info.is_dir(): self.entries[zip_name(info)] = info
        else:
            raise SystemExit('找不到來源：%s' % path)
    def read(self, key):
        v = self.entries[key]
        if self.zip: return self.zip.read(v)
        with open(v, 'rb') as f: return f.read()
    def size(self, key):
        v = self.entries[key]
        return v.file_size if self.zip else os.path.getsize(v)
    def copy_to(self, key, dest):
        v = self.entries[key]
        if self.zip:
            with self.zip.open(v) as fi, open(dest, 'wb') as fo: shutil.copyfileobj(fi, fo)
        else:
            shutil.copy2(v, dest)

# --------------------------------------------------------------- main
def make_parser():
    ap = argparse.ArgumentParser(description='Heptabase 完整備份 → 免安裝的離線白板 HTML')
    ap.add_argument('--src', default=None)
    ap.add_argument('--out', required=True)
    ap.add_argument('--board', action='append', default=[], help='只輸出名稱含此關鍵字的白板（含子白板），可重複')
    ap.add_argument('--exclude-board', action='append', default=[], help='不輸出名稱含此關鍵字的白板（含子白板），可重複')
    ap.add_argument('--title', default=None)
    ap.add_argument('--theme', default='dark')
    ap.add_argument('--single-file', action='store_true')
    ap.add_argument('--inspect', action='store_true')
    ap.add_argument('--home', default=None, help='開啟時預設顯示的白板（名稱關鍵字）')
    ap.add_argument('--empty', action='store_true', help='只輸出空白的拖放工具（不含資料），--src 可省略')
    ap.add_argument('--extra-assets', default=None, help='另一個含圖片的備份（資料夾或 zip），只用來補圖片')
    ap.add_argument('--html-name', default='index.html', help='輸出的 HTML 檔名')
    ap.add_argument('--data-path', default='data.js', help='data.js 相對於輸出資料夾的位置')
    ap.add_argument('--report-path', default='轉換報告.md', help='轉換報告相對於輸出資料夾的位置')
    return ap

def _utf8_console():
    # Windows 的終端機或 CI 預設編碼可能不是 UTF-8，印出中文與符號時會直接當掉
    for s in (sys.stdout, sys.stderr):
        try:
            s.reconfigure(encoding='utf-8', errors='replace')
        except Exception:
            pass

def main():
    _utf8_console()
    run(make_parser().parse_args())

def write_tool(path, theme='dark'):
    rd = lambda f: open(os.path.join(HERE, 'viewer', f), encoding='utf-8').read()
    js = rd('viewer.js').replace('/*@@LOADER@@*/', rd('loader.js')).replace('</script', '<\\/script')
    html = rd('template.html').replace('{{TITLE}}', 'Heptabase 離線白板檢視器').replace('{{CSS}}', rd('viewer.css')).replace('{{DATA_TAG}}', '').replace('{{JS}}', js)
    html = html.replace('data-theme="dark"', 'data-theme="%s"' % theme, 1)
    with open(path, 'w', encoding='utf-8') as f: f.write(html)

def run(args):
    if args.empty:
        os.makedirs(args.out, exist_ok=True)
        write_tool(os.path.join(args.out, 'Heptabase 離線白板檢視器.html'), args.theme); log('已輸出空白拖放工具'); return
    if not args.src: raise SystemExit('請用 --src 指定 Heptabase 備份（資料夾或 .zip）')
    src = Source(args.src)
    alld = [k for k in src.entries if k.split('/')[-1].lower() == 'all-data.json']
    if not alld: raise SystemExit('備份裡找不到 All-Data.json')
    alld.sort(key=src.size, reverse=True)
    A = json.loads(src.read(alld[0]).decode('utf-8'))
    log('All-Data.json：%s（%.1f MB，Heptabase %s）' % (alld[0], src.size(alld[0]) / 1e6, A.get('VERSION')))

    discovery = {}
    for k, v in A.items():
        items = as_list(v)
        fields = Counter()
        for it in items[:3000]:
            if isinstance(it, dict): fields.update(it.keys())
        discovery[k] = {'type': type(v).__name__, 'count': len(items) if isinstance(v, (list, dict)) else None, 'fields': dict(fields)}
    if args.inspect:
        wb = [b.get('name') for b in as_list(A.get('whiteBoardList')) if isinstance(b, dict) and not b.get('isTrashed')]
        imgs = sum(1 for k in src.entries if not k.lower().endswith(('.md', '.json')))
        print(json.dumps({'cards': sum(1 for c in as_list(A.get('cardList')) if isinstance(c, dict) and not c.get('isTrashed')),
                          'files_in_backup': imgs, 'files_referenced': len(as_list(A.get('files'))),
                          'whiteboards': wb, 'discovery': discovery}, ensure_ascii=False, indent=1)); return

    L = lambda k: as_list(A.get(k))
    alive = lambda o: isinstance(o, dict) and o.get('id') and not o.get('isTrashed') and not o.get('removedTime')

    boards = {b['id']: b for b in L('whiteBoardList') if alive(b)}
    cards = {c['id']: c for c in L('cardList') if alive(c)}
    files = {f['id']: f for f in L('files') if isinstance(f, dict) and f.get('id')}
    media_cards = {m['id']: m for m in L('mediaCards') if alive(m)}
    pdf_cards = {p['id']: p for p in L('pdfCards') if alive(p)}
    trashed_cards = sum(1 for c in L('cardList') if isinstance(c, dict) and c.get('isTrashed'))
    trashed_boards = sum(1 for b in L('whiteBoardList') if isinstance(b, dict) and b.get('isTrashed'))

    # ---------- tags & properties
    tags = {t['id']: t.get('name') for t in L('tagList') if isinstance(t, dict)}
    card_tags = defaultdict(list)
    for r in L('cardTagList'):
        if r.get('tagId') in tags: card_tags[r['cardId']].append(tags[r['tagId']])
    props = {p['id']: p for p in L('properties') if isinstance(p, dict)}
    card_props = defaultdict(list)
    for r in L('objectPropertyRelations'):
        p = props.get(r.get('propertyId'))
        if not p: continue
        val = (r.get('value') or {}).get('value')
        label, color = val, None
        for opt in ((p.get('config') or {}).get('options') or []):
            if isinstance(val, list):
                pass
            elif opt.get('id') == val:
                label, color = opt.get('name'), opt.get('color')
        if isinstance(val, list):
            opts = {o.get('id'): o for o in ((p.get('config') or {}).get('options') or [])}
            label = '、'.join((opts.get(v) or {}).get('name', str(v)) for v in val)
        card_props[r['objectId']].append({'name': p.get('name'), 'value': label, 'color': color})

    # ---------- chat message elements (AI chat blocks placed on a whiteboard)
    chat_msgs = {m['id']: m for m in L('chatMessages') if isinstance(m, dict)}
    chat_el_msgs = defaultdict(list)
    for r in L('chatMessage2ChatMessagesElementRelations'):
        if r.get('chatMessageId') in chat_msgs: chat_el_msgs[r['chatMessagesElementId']].append(chat_msgs[r['chatMessageId']])

    # ---------- whiteboard objects
    bobj = defaultdict(list)
    for o in L('cardInstances'):
        if alive(o): bobj[o['whiteboardId']].append(('card', o))
    for o in L('sections'):
        if alive(o): bobj[o['whiteboardId']].append(('section', o))
    for o in L('textElements'):
        if alive(o): bobj[o['whiteboardId']].append(('text', o))
    for o in L('mediaElements'):
        if alive(o): bobj[o['whiteboardId']].append(('image', o))
    for o in L('chatMessagesElements'):
        if alive(o): bobj[o['whiteboardId']].append(('chat', o))
    for o in L('webElements'):
        if alive(o): bobj[o.get('whiteboardId')].append(('web', o))
    children, parents, map_roots = defaultdict(list), defaultdict(list), []
    for o in L('whiteboardInstances'):
        if not alive(o): continue
        child, cont, ctype = o.get('whiteboardId'), o.get('containerId'), o.get('containerType')
        if ctype == 'whiteboard':
            bobj[cont].append(('board', o))
            if child != cont:
                children[cont].append((num(o.get('y')), num(o.get('x')), child)); parents[child].append(cont)
        elif ctype == 'map':
            map_roots.append((o.get('y', 0), o.get('x', 0), child))
    children = {k: [c for _, _, c in sorted(v)] for k, v in children.items()}
    # other object kinds present in the export that we do not draw yet
    other_kinds = {}
    for k in ('pdfCardInstances', 'mediaCardInstances', 'journalInstances', 'highlightElementInstances', 'mindMapInstances',
              'webCardInstances', 'chatInstances', 'insightInstances'):
        n = sum(1 for o in L(k) if alive(o))
        if n: other_kinds[k] = n

    # ---------- scope
    selected = set(boards)
    if args.board:
        seeds = {bid for bid, b in boards.items() if any(k.lower() in (b.get('name') or '').lower() for k in args.board)}
        if not seeds: raise SystemExit('找不到名稱含 %s 的白板' % args.board)
        selected, stack = set(), list(seeds)
        while stack:
            b = stack.pop()
            if b in selected or b not in boards: continue
            selected.add(b); stack.extend(children.get(b, []))
    excluded = set()
    if args.exclude_board:
        stack = [bid for bid, b in boards.items() if any(k.lower() in (b.get('name') or '').lower() for k in args.exclude_board)]
        if not stack: raise SystemExit('找不到名稱含 %s 的白板可以排除' % args.exclude_board)
        while stack:
            b = stack.pop()
            if b in excluded or b not in boards: continue
            excluded.add(b); stack.extend(children.get(b, []))
        selected -= excluded
    log('白板：輸出 %d／全庫 %d' % (len(selected), len(boards)))

    docs = {cid: parse_doc(c.get('content')) for cid, c in cards.items()}

    def refs_in(doc):
        out = set()
        def fn(n):
            t = n.get('type'); a = n.get('attrs') or {}
            if t == 'card' and a.get('cardId'): out.add(a['cardId'])
            if t in ('embed', 'mention') and a.get('objectType') == 'note' and a.get('objectId'): out.add(a['objectId'])
            for m in n.get('marks') or []:
                href = (m.get('attrs') or {}).get('href') or ''
                if m.get('type') == 'link' and 'heptabase' in href:
                    out.update(UUID_RE.findall(href))
        walk(doc, fn); return out

    on_boards = {o['cardId'] for bid in selected for k, o in bobj.get(bid, []) if k == 'card' and o.get('cardId') in cards}
    if args.board or excluded:
        base = set(on_boards)
        if not args.board:   # 排除模式：沒放上任何白板的卡片照樣要搬
            on_any = {o.get('cardId') for lst in bobj.values() for k, o in lst if k == 'card'}
            base |= {c for c in cards if c not in on_any}
        included, frontier = set(base), list(base)
        while frontier:
            cid = frontier.pop()
            for r in refs_in(docs.get(cid)):
                if r in cards and r not in included: included.add(r); frontier.append(r)
    else:
        included = set(cards)

    # ---------- assets: fileId -> file in backup
    src_x = Source(args.extra_assets) if args.extra_assets else None
    sources = [s for s in (src, src_x) if s]
    by_uuid, by_name, by_ns = {}, {}, defaultdict(list)
    def norm_name(n):
        # Heptabase export de-duplicates names globally: image.png -> "image 1.png", "6.jpg" -> "6 1.jpg"
        stem, ext = os.path.splitext(unicodedata.normalize('NFC', n))
        return (re.sub(r' \d+$', '', stem) + ext).lower()
    for s in sources:
        for key in s.entries:
            if key.lower().endswith(('.md', 'all-data.json')) or key.endswith('/'): continue
            base = key.split('/')[-1]
            for u in UUID_RE.findall(key): by_uuid.setdefault(u.lower(), (s, key))
            for nm in {base, unicodedata.normalize('NFC', base), base.lower()}: by_name.setdefault(nm, (s, key))
            by_ns[(norm_name(base), s.size(key))].append((s, key))
    out_assets = os.path.join(args.out, 'assets')
    shutil.rmtree(out_assets, ignore_errors=True)   # no stale files from earlier builds
    os.makedirs(out_assets, exist_ok=True)
    asset_map, missing, copied, bytes_out = {}, {}, set(), 0
    name_owner = {}

    def resolve(file_id=None, src_url=None, kind='file', owner=None):
        nonlocal bytes_out
        key = file_id or src_url
        if not key: return None
        if key in asset_map: return asset_map[key]
        hit = None
        if file_id:
            hit = by_uuid.get(file_id.lower())
            f = files.get(file_id)
            if not hit and f and f.get('name') and f.get('size') is not None:
                cands = by_ns.get((norm_name(f['name']), f['size']), [])
                if len(cands) > 1 and owner:
                    own = [c for c in cands if ('/' + owner.replace('/', '!') + '-assets/') in ('/' + c[1])]
                    cands = own or cands
                if cands: hit = cands[0]
            if not hit and f and f.get('name') and f.get('size') is None:   # name-only matching is unsafe when many files share a name
                nm = f['name']
                hit = by_name.get(nm) or by_name.get(unicodedata.normalize('NFC', nm)) or by_name.get(nm.lower())
        if not hit and src_url:
            base = unquote(src_url.split('?')[0]).split('/')[-1]
            hit = by_name.get(base) or by_name.get(base.lower())
            if not hit:
                for u in UUID_RE.findall(src_url):
                    if u.lower() in by_uuid: hit = by_uuid[u.lower()]; break
        if not hit:
            f = files.get(file_id) if file_id else None
            missing[key] = {'name': (f or {}).get('name') or (src_url or '').split('/')[-1], 'type': (f or {}).get('type') or kind,
                            'size': (f or {}).get('size')}
            asset_map[key] = None
            return None
        s, k = hit
        stem, ext = os.path.splitext(k.split('/')[-1])
        if not ext and file_id and files.get(file_id):
            ext = os.path.splitext(files[file_id].get('name') or '')[1]
        # 保留原始檔名（Obsidian 裡比較好認），只有撞名時才加上短雜湊
        name = '%s%s' % (slug(stem, 60), ext.lower())
        if name_owner.get(name.lower(), k) != k:
            name = '%s-%s%s' % (slug(stem, 50), hashlib.sha1(k.encode()).hexdigest()[:6], ext.lower())
        name_owner[name.lower()] = k
        if name not in copied:
            s.copy_to(k, os.path.join(out_assets, name)); copied.add(name); bytes_out += s.size(k)
        asset_map[key] = 'assets/' + name
        return asset_map[key]

    node_types, mark_types = Counter(), Counter()
    def scan(doc, owner=None):
        if not isinstance(doc, dict): return
        def fn(n):
            t = n.get('type'); node_types[t] += 1
            for m in n.get('marks') or []: mark_types[m.get('type')] += 1
            a = n.get('attrs') or {}
            if t in ('image', 'video', 'file', 'audio') and (a.get('fileId') or (a.get('src') and not str(a.get('src')).startswith('http'))):
                resolve(a.get('fileId'), a.get('src'), t, owner)
            if t == 'embed' and a.get('objectType') in ('image', 'video'):
                oid = a.get('objectId'); mc = media_cards.get(oid)
                if mc and mc.get('fileId'): resolve(mc['fileId'], None, a['objectType'])
                elif oid in files: resolve(oid, None, a['objectType'])
        walk(doc, fn)

    # embedded media objects referenced from docs (so the viewer can resolve embed -> file)
    media_index = {}
    def note_media(doc):
        def fn(n):
            a = n.get('attrs') or {}
            if n.get('type') == 'embed' and a.get('objectType') in ('image', 'video'):
                oid = a.get('objectId'); mc = media_cards.get(oid)
                if mc: media_index[oid] = {'title': mc.get('title'), 'type': mc.get('type'), 'fileId': mc.get('fileId'), 'link': mc.get('link')}
                elif oid in files: media_index[oid] = {'title': files[oid].get('name'), 'type': a['objectType'], 'fileId': oid}
        walk(doc, fn)

    out_cards = {}
    for cid in sorted(included, key=lambda i: (cards[i].get('createdTime') or '', i)):   # deterministic
        c = cards[cid]; doc = docs[cid]
        scan(doc, c.get('title')); note_media(doc)
        out_cards[cid] = {'id': cid, 'title': c.get('title') or '', 'doc': doc, 'text': plain_text(doc)[:20000],
                          'created': c.get('createdTime'), 'edited': c.get('lastEditedTime'),
                          'boards': [], 'links': sorted(r for r in refs_in(doc) if r in cards and r != cid), 'backlinks': [],
                          'tags': card_tags.get(cid, []), 'props': card_props.get(cid, [])}
    for cid, oc in out_cards.items():
        for r in oc['links']:
            if r in out_cards and cid not in out_cards[r]['backlinks']: out_cards[r]['backlinks'].append(cid)

    issues_obj = Counter()
    out_boards = {}
    for bid in sorted(selected):
        objs, ids = [], set()
        for kind, o in bobj.get(bid, []):
            base = {'id': o['id'], 'type': kind, 'x': num(o.get('x')), 'y': num(o.get('y')),
                    'w': num(o.get('width')) or None, 'h': num(o.get('height')) or None, 'color': o.get('color')}
            if kind == 'card':
                if o.get('cardId') not in out_cards: issues_obj['白板上的卡片實例指向已刪除的卡片'] += 1; continue
                base['ref'] = o['cardId']
                if o.get('isFolded'): base['folded'] = True; base['fh'] = num(o.get('foldedHeight'), 62) if num(o.get('foldedHeight'), -1) > 0 else 62
                if bid not in out_cards[o['cardId']]['boards']: out_cards[o['cardId']]['boards'].append(bid)
            elif kind == 'section':
                base['title'] = o.get('title') or ''
            elif kind == 'text':
                base['doc'] = parse_doc(o.get('content')); scan(base['doc'])
            elif kind == 'image':
                base['src'] = resolve(o.get('fileId'), o.get('link'), o.get('type') or 'image', boards[bid].get('name'))
                base['name'] = (files.get(o.get('fileId')) or {}).get('name')
                base['mtype'] = o.get('type')
                if not base['src']: base['missing'] = base['name'] or o.get('fileId')
            elif kind == 'board':
                base['ref'] = o.get('whiteboardId')
                if base['ref'] not in boards: issues_obj['嵌入的子白板已刪除'] += 1; continue
            elif kind == 'chat':
                msgs = sorted(chat_el_msgs.get(o['id'], []), key=lambda m: m.get('createdTime') or '')
                base['msgs'] = [{'doc': parse_doc(m.get('content')), 'model': m.get('aiModelDisplayName'), 'time': m.get('createdTime')} for m in msgs]
                for m in base['msgs']: scan(m['doc'])
            elif kind == 'web':
                base['url'] = o.get('url') or o.get('link'); base['title'] = o.get('title')
            objs.append(base); ids.add(o['id'])
        edges = []
        for e in L('connections'):
            if not alive(e) or e.get('whiteboardId') != bid: continue
            if e.get('beginId') not in ids or e.get('endId') not in ids:
                issues_obj['連線的端點物件不在白板上'] += 1; continue
            label = plain_text(parse_doc(e.get('description'))) or None
            edges.append({'id': e['id'], 'from': e['beginId'], 'to': e['endId'], 'shape': e.get('type') or 'elbow',
                          'color': e.get('color'), 'style': e.get('lineStyle'), 'width': e.get('lineThickness'),
                          'fromSide': e.get('beginPos'), 'toSide': e.get('endPos'),
                          'startArrow': (e.get('beginStyle') or 'none') != 'none', 'endArrow': (e.get('endStyle') or 'none') != 'none',
                          'points': [{'x': p.get('x'), 'y': p.get('y'), 'dir': p.get('direction')} for p in (e.get('controlPoints') or []) if isinstance(p, dict)],
                          'label': label})
        b = boards[bid]
        out_boards[bid] = {'id': bid, 'name': b.get('name') or '未命名白板', 'objects': objs, 'edges': edges,
                           'parents': [p for p in parents.get(bid, []) if p in selected],
                           'children': [c for c in dict.fromkeys(children.get(bid, [])) if c in selected],
                           'created': b.get('createdTime'), 'edited': b.get('lastEditedTime')}

    # root order: follow Heptabase's whiteboard map (y, then x); then any orphan boards
    ordered = [c for _, _, c in sorted(map_roots) if c in out_boards and not out_boards[c]['parents']]
    rest = sorted([b for b in out_boards if not out_boards[b]['parents'] and b not in ordered], key=lambda b: out_boards[b]['name'])
    roots = list(dict.fromkeys(ordered + rest))

    # ---------- report
    total_inst = sum(1 for lst in bobj.values() for k, _ in lst if k == 'card')
    def cnt(kind): return sum(1 for b in out_boards.values() for o in b['objects'] if o['type'] == kind)
    def src_cnt(kind):
        n = 0
        for bid in selected:
            for k, o in bobj.get(bid, []):
                if k != kind: continue
                if k == 'board' and o.get('whiteboardId') not in boards: continue   # embeds of trashed boards (reported separately)
                if k == 'card' and o.get('cardId') not in cards: continue
                n += 1
        return n
    rows = [
        ('白板', len(selected) if (args.board or excluded) else len(boards), len(out_boards)),
        ('卡片（卡片庫）', len(included), len(out_cards)),
        ('白板上的卡片', src_cnt('card'), cnt('card')),
        ('Section 區塊', src_cnt('section'), cnt('section')),
        ('文字物件', src_cnt('text'), cnt('text')),
        ('白板上的圖片', src_cnt('image'), cnt('image')),
        ('嵌入的子白板', src_cnt('board'), cnt('board')),
        ('AI 對話區塊', src_cnt('chat'), cnt('chat')),
        ('連線', sum(1 for e in L('connections') if alive(e) and e.get('whiteboardId') in selected), sum(len(b['edges']) for b in out_boards.values())),
        ('圖片／影片／附件檔', len(asset_map), len([v for v in asset_map.values() if v])),
    ]
    counts = [{'label': l, 'source': s, 'output': o, 'ok': s == o} for l, s, o in rows]

    viewer_nodes = {'doc','text','paragraph','heading','hard_break','bullet_list_item','numbered_list_item','todo_list_item','toggle_list_item',
                    'blockquote','code_block','horizontal_rule','image','video','audio','file','embed','mention','card','table','table_row',
                    'table_cell','table_header','math_inline','math_display','bullet_list','ordered_list','list_item','emoji','date'}
    viewer_marks = {'strong','em','underline','strike','code','link','color','bold','italic','highlight','superscript','subscript'}
    issues = []
    if missing:
        names = sorted({m['name'] for m in missing.values()})
        found = len([v for v in asset_map.values() if v])
        why = '（這份匯出沒有勾選 Include files and images）' if found == 0 else '（Heptabase 匯出本身沒有包含這些檔案，例如影片卡的影片）'
        issues.append('備份中沒有附上的檔案 %d 個%s：%s' % (len(missing), why, '、'.join(names[:30]) + ('…' if len(names) > 30 else '')))
    for k, n in issues_obj.items(): issues.append('%s：%d（已略過）' % (k, n))
    un = {t: n for t, n in node_types.items() if t not in viewer_nodes}
    if un: issues.append('檢視器尚未對應的內容格式（原始資料已完整保留在 data.js）：' + '、'.join('%s×%d' % kv for kv in un.items()))
    um = {t: n for t, n in mark_types.items() if t not in viewer_marks}
    if um: issues.append('檢視器尚未對應的文字樣式（原始資料已保留）：' + '、'.join('%s×%d' % kv for kv in um.items()))
    for k, n in other_kinds.items(): issues.append('白板上的「%s」物件 %d 個尚未繪製' % (k, n))
    notes = []
    if trashed_cards or trashed_boards: notes.append('垃圾桶中的 %d 張卡片、%d 張白板依原樣排除' % (trashed_cards, trashed_boards))
    if excluded:
        notes.append('依設定排除白板 %d 張（含子白板）：%s；只出現在這些白板上、也沒被其他卡片引用的卡片 %d 張沒有輸出'
                     % (len(excluded), '、'.join(sorted(boards[b].get('name') or '' for b in excluded)), len(cards) - len(included)))
    if media_cards: notes.append('影片卡 %d 張不在白板檢視範圍，保留在原始備份' % len(media_cards))
    if pdf_cards: notes.append('PDF 卡 %d 張不在白板檢視範圍，保留在原始備份' % len(pdf_cards))
    if L('journalList'): notes.append('日誌 %d 篇未放入白板檢視' % len(L('journalList')))
    if L('insights'): notes.append('AI Insight %d 則未顯示（保留在原始備份）' % len(L('insights')))

    now = datetime.datetime.now().astimezone().isoformat(timespec='seconds')
    m = re.search(r'(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})', os.path.basename(os.path.abspath(args.src)) + ' ' + alld[0])
    exported = ('%sT%s:%s:%sZ' % m.groups()) if m else None
    ws = (L('workspaces') or [{}])[0]
    title = args.title or (out_boards[roots[0]]['name'] if len(roots) == 1 else (ws.get('name') or 'Heptabase') + ' 離線白板')
    home = roots[0] if roots else None
    if args.board and roots:
        home = max(roots, key=lambda b: (len(out_boards[b]['children']), len(out_boards[b]['objects'])))
    if args.home:
        hm = [b for b in out_boards if args.home.lower() in out_boards[b]['name'].lower()]
        if hm: home = sorted(hm, key=lambda b: (b not in roots, out_boards[b]['name']))[0]

    data = {
        'meta': {'title': title, 'theme': args.theme, 'workspace': ws.get('name'), 'source': os.path.basename(args.src),
                 'exportedAt': exported, 'builtAt': now, 'heptabaseVersion': A.get('VERSION'),
                 'generator': 'Heptabase Offline Viewer 1.0', 'home': home},
        'boards': out_boards, 'roots': roots, 'cards': out_cards, 'media': media_index,
        'assets': {k: v for k, v in asset_map.items() if v},
        'missing': missing,
        'report': {'counts': counts, 'issues': issues, 'notes': notes, 'nodeTypes': dict(node_types), 'markTypes': dict(mark_types)},
    }

    os.makedirs(args.out, exist_ok=True)
    payload = 'window.HEPTA=' + json.dumps(data, ensure_ascii=False, separators=(',', ':')) + ';\n'
    rd = lambda f: open(os.path.join(HERE, 'viewer', f), encoding='utf-8').read()
    css, js, tpl = rd('viewer.css'), rd('viewer.js').replace('/*@@LOADER@@*/', rd('loader.js')).replace('</script', '<\\/script'), rd('template.html')
    if args.single_file:
        data_tag = '<script>' + payload.replace('</script', '<\\/script') + '</script>'
    else:
        dp = os.path.join(args.out, args.data_path)
        os.makedirs(os.path.dirname(dp) or '.', exist_ok=True)
        with open(dp, 'w', encoding='utf-8') as f: f.write(payload)
        data_tag = '<script src="%s"></script>' % args.data_path.replace(os.sep, '/')
    html = tpl.replace('{{TITLE}}', title.replace('<', '&lt;')).replace('{{CSS}}', css).replace('{{DATA_TAG}}', data_tag).replace('{{JS}}', js)
    html = html.replace('data-theme="dark"', 'data-theme="%s"' % args.theme, 1)
    with open(os.path.join(args.out, args.html_name), 'w', encoding='utf-8') as f: f.write(html)

    lines = ['# 轉換報告', '', '- 來源：`%s`' % os.path.basename(args.src), '- Heptabase 版本：%s' % A.get('VERSION'), '- 產生時間：%s' % now, '',
             '| 項目 | 來源 | 輸出 | 狀態 |', '|---|---|---|---|']
    lines += ['| %s | %s | %s | %s |' % (c['label'], c['source'], c['output'], '✓' if c['ok'] else '⚠︎') for c in counts]
    lines += ['', '## 需要注意', ''] + (['- ' + i for i in issues] or ['- 無'])
    lines += ['', '## 依設計排除', ''] + (['- ' + i for i in notes] or ['- 無'])
    if missing:
        lines += ['', '## 缺少的檔案清單', ''] + ['- %s（%s）' % (v['name'], k) for k, v in missing.items()]
    lines += ['', '## 內容格式統計', ''] + ['- %s：%d' % kv for kv in node_types.most_common()]
    lines += ['', '## 文字樣式統計', ''] + ['- %s：%d' % kv for kv in mark_types.most_common()]
    rp = os.path.join(args.out, args.report_path)
    os.makedirs(os.path.dirname(rp) or '.', exist_ok=True)
    with open(rp, 'w', encoding='utf-8') as f: f.write('\n'.join(lines) + '\n')
    log('輸出：%s' % args.out)
    log('  白板 %d、卡片 %d、檔案 %d 個（%.1f MB）、缺少 %d 個' % (len(out_boards), len(out_cards), len(copied), bytes_out / 1e6, len(missing)))
    for c in counts: log('  %s %s：%s → %s' % ('✓' if c['ok'] else '⚠︎', c['label'], c['source'], c['output']))
    for i in issues: log('  ⚠︎', i[:300])
    for i in notes: log('  ·', i)
    return data

if __name__ == '__main__':
    main()
