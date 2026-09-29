"""Build the clean, portable course package.

Input : the course folder from the preview vault (SRC)
Output: OUT/我獨自升級！用 ChatGPT 打造一人公司/  with only
        0-開啟課程.html, 0-課程總覽.md, 1-4 chapter folders, assets/
All links are rewritten to bare names so the folder works in any vault or on its own.
"""
import os, re, sys, json, shutil, collections, unicodedata

SRC, OUT = sys.argv[1], sys.argv[2]
NAME = '我獨自升級！用 ChatGPT 打造一人公司'
PREFIX = 'B9_美第奇 AI 學院/' + NAME + '/'
DST = os.path.join(OUT, NAME)
HERE = os.path.dirname(os.path.abspath(__file__))
if os.path.exists(DST): shutil.rmtree(DST)
os.makedirs(DST)
nfc = lambda s: unicodedata.normalize('NFC', s)

def read(p): return open(p, encoding='utf-8').read()
def write(p, s):
    os.makedirs(os.path.dirname(p), exist_ok=True)
    open(p, 'w', encoding='utf-8', newline='\n').write(s)

def split_fm(t):
    m = re.match(r'---\n(.*?)\n---\n?', t, re.S)
    return (m.group(1), t[m.end():]) if m else ('', t)

def fm_get(fm, k):
    m = re.search(r'^%s:\s*(.*)$' % re.escape(k), fm, re.M)
    if not m: return ''
    v = m.group(1).strip()
    return v[1:-1] if len(v) > 1 and v[0] == v[-1] == '"' else v

BOARD_TITLE = {1: '1│用 ChatGPT 建立屬於你的專業團隊', 2: '2│掌握商業邏輯！讓創作更具價值',
               3: '3│面對 AI 時代的策略', 4: '4│AI 時代的人力與流程管理'}
CH_FOLDER = {0: '1-用 ChatGPT 建立專業團隊', 1: '1-用 ChatGPT 建立專業團隊', 2: '2-掌握商業邏輯',
             3: '3-面對 AI 時代的策略', 4: '4-AI 時代的人力與流程管理'}

# ---------- 1. collect lessons and supplements ----------
notes = {}   # dst relpath -> text
lessons = []
for ch_dir in sorted(set(CH_FOLDER.values())):
    for f in sorted(os.listdir(os.path.join(SRC, ch_dir))):
        if not f.endswith('.md') or f in ('00-索引.md', '01-連續閱讀.md'): continue
        rel = ch_dir + '/' + f
        t = read(os.path.join(SRC, rel))
        notes[rel] = t
        fm, _ = split_fm(t)
        if fm_get(fm, 'card_kind') == 'lesson':
            lessons.append(dict(rel=rel, name=f[:-3], title=fm_get(fm, 'card_title') or f[:-3],
                                chapter=int(fm_get(fm, 'chapter')), section=fm_get(fm, 'section'),
                                order=int(fm_get(fm, 'course_order') or 0), summary=fm_get(fm, 'summary')))
lessons.sort(key=lambda x: x['order'])
supp = [r for r in notes if fm_get(split_fm(notes[r])[0], 'card_kind') != 'lesson']

# ---------- 2. chapter overview notes (replace 99-維護/看板資料 + 00-索引) ----------
ov_src = {int(re.match(r'0(\d)', f).group(1)): read(os.path.join(SRC, '99-維護/看板資料', f))
          for f in os.listdir(os.path.join(SRC, '99-維護/看板資料')) if f.endswith('.md')}
overview_names = {}
for ch, t in sorted(ov_src.items()):
    fm, _ = split_fm(t)
    title = fm_get(fm, 'card_title'); summary = fm_get(fm, 'summary')
    cover = re.search(r'\[\[([^\]|]+)', fm_get(fm, 'cover')).group(1).split('/')[-1]
    board = 1 if ch in (0, 1) else ch
    items = [l for l in lessons if l['chapter'] == ch]
    secs = collections.OrderedDict()
    for l in items: secs.setdefault(l['section'], []).append(l)
    name = '00-第%d章總覽' % ch
    overview_names[ch] = name
    body = ['# ' + title, '', summary, '']
    for s, ls in secs.items():
        if s and s != title: body += ['## ' + s, '']
        body += ['- [[%s|%s]]' % (l['name'], l['title']) for l in ls] + ['']
    if ch == 1:
        body += ['## 補充', ''] + ['- [[%s]]' % r.split('/')[-1][:-3] for r in supp if r.startswith(CH_FOLDER[1])] + ['']
    idx = os.path.join(SRC, CH_FOLDER[ch], '00-索引.md')
    if ch == int(CH_FOLDER[ch][0]) and os.path.exists(idx):  # board-level images that sat on the whiteboard, not in a card
        m = re.search(r'(## 白板上直接放置的圖片\n[\s\S]*?)(?=\n## |\Z)', read(idx))
        if m: body += [m.group(1).rstrip(), '']
    body += ['[[0-課程總覽|返回課程總覽]]', '']
    fmo = '\n'.join([
        '---', 'title: "%s"' % title, 'type: course-overview', 'course_id: medici-solo-leveling',
        'course_card: true', 'card_kind: overview', 'overview_order: %d' % (ch + 1), 'chapter: %d' % ch,
        'board: %d' % board, 'board_title: "%s"' % BOARD_TITLE[board], 'card_title: "%s"' % title,
        'lesson_count: %d' % len(items), 'summary: "%s"' % summary, 'cover: "[[%s]]"' % cover, '---', ''])
    notes[CH_FOLDER[ch] + '/' + name + '.md'] = fmo + '\n'.join(body)

# ---------- 3. root note ----------
intro = split_fm(read(os.path.join(SRC, '01-課程說明.md')))[1]
intro = re.sub(r'^\s*# .*\n', '', intro, count=1)
intro = re.sub(r'^\*\*✨ 了解怎麼使用 Heptabase.*\n+', '', intro, flags=re.M)  # Heptabase is no longer used
intro = re.sub(r'^\*\*➡️ 課程進行方式\*\*.*?(?=^## |\Z)', '', intro, flags=re.M|re.S)  # old community section
intro = re.sub(r'\(\[可參考\]\([^)]*\)\)', '', intro)  # old medici.work link
toc = []
for board in (1, 2, 3, 4):
    toc += ['### ' + BOARD_TITLE[board], '']
    for ch in [c for c in sorted(ov_src) if (1 if c in (0, 1) else c) == board]:
        items = [l for l in lessons if l['chapter'] == ch]
        toc += ['**[[%s|%s]]**（%d 篇）' % (overview_names[ch], fm_get(split_fm(ov_src[ch])[0], 'card_title'), len(items)), '']
        toc += ['- [[%s|%s]]' % (l['name'], l['title']) for l in items] + ['']
    if board == 1:
        toc += ['**補充**', ''] + ['- [[%s]]' % r.split('/')[-1][:-3] for r in supp if r.startswith(CH_FOLDER[1])] + ['']
root = '\n'.join([
    '---', 'title: "%s"' % NAME, 'type: course-home', 'course_id: medici-solo-leveling', 'lesson_count: %d' % len(lessons), '---', '',
    '# ' + NAME, '',
    '美第奇未來職涯 AI 學院｜25 招 AI 實戰技巧，打造數位遊牧人生', '',
    '> [!tip] 不用安裝任何程式也能看', '> 雙擊同一層的「0-開啟課程.html」，就能用白板方式瀏覽全部教材，點任何一張卡片閱讀全文，Mac 與 Windows 都可以用。', '',
    '## 課程說明', '', intro.strip(), '',
    '## 章節目錄', '', *toc,
    '## 課程看板', '', '在 Obsidian 裡可以直接切換下面看板的分頁，用封面瀏覽每一章。', '', '![[課程看板.base]]', ''])
notes['0-課程總覽.md'] = root

# ---------- 4. link rewriting (bare names, portable) ----------
basenames = collections.Counter(r.split('/')[-1][:-3] for r in notes)
dups = [b for b, c in basenames.items() if c > 1]
assert not dups, dups
def fix_links(t):
    def wl(m):
        bang, inner = m.group(1), m.group(2)
        target, _, alias = inner.partition('|')
        base = target.split('#')[0]
        head = target[len(base):]
        base = base.replace(PREFIX, '')
        if base.endswith('.md'): base = base[:-3]
        short = base.split('/')[-1]
        if short in ('00-索引', '01-連續閱讀', '02-課程看板.base', '05-完整文字目錄', '03-課程作業', '04-原始白板預覽', '90-原課程入口'):
            return ''  # navigation notes that no longer exist
        return '%s[[%s%s%s]]' % (bang, short, head, ('|' + alias) if alias else '')
    t = re.sub(r'(!?)\[\[([^\]]+)\]\]', wl, t)
    t = re.sub(r'^\s*-\s*\n', '', t, flags=re.M)  # bullets emptied by removed nav links
    return t
for r in list(notes): notes[r] = fix_links(notes[r])

# ---------- 5. assets ----------
used = set()
for r, t in notes.items():
    d = os.path.dirname(r)
    for m in re.finditer(r'!\[[^\]]*\]\((?:<([^>]+)>|([^)\s]+))', t):
        u = m.group(1) or m.group(2)
        if u.startswith('http'): continue
        used.add(os.path.normpath(os.path.join(d, u)).replace(os.sep, '/'))
    for m in re.finditer(r'\[\[([^\]|#]+\.(?:png|jpe?g|gif|webp))', t, re.I):
        n = m.group(1)
        hit = [p for p in ('assets/card-covers/' + n, 'assets/原圖/' + n) if os.path.exists(os.path.join(SRC, p))]
        assert hit, n; used.add(hit[0])
missing = [u for u in used if not os.path.exists(os.path.join(SRC, u))]
assert not missing, missing[:5]
for u in sorted(used):
    os.makedirs(os.path.dirname(os.path.join(DST, u)), exist_ok=True)
    shutil.copy2(os.path.join(SRC, u), os.path.join(DST, u))
unused = [p for d in ('assets/原圖', 'assets/card-covers') for p in (d + '/' + f for f in os.listdir(os.path.join(SRC, d))) if p not in used]

base = read(os.path.join(SRC, '02-課程看板.base'))
base = re.sub(r'\n    - not:\n        - file\.inFolder\([^\n]*\)', '', base)
write(os.path.join(DST, 'assets/課程看板.base'), base)

for r, t in notes.items(): write(os.path.join(DST, r), t)

# ---------- 6. reader ----------
files = {nfc(r): t for r, t in notes.items()}
asset_list = sorted(nfc(u) for u in used)
d = os.path.join(DST, 'assets', 'viewer'); os.makedirs(d, exist_ok=True)
write(os.path.join(d, 'content.js'), '/* 課程 MD 內容打包檔：MD 是正本，這個檔只是給「0-開啟課程.html」讀的副本 */\nwindow.COURSE_FILES=' +
      json.dumps(files, ensure_ascii=False) + ';\nwindow.COURSE_ASSETS=' + json.dumps(asset_list, ensure_ascii=False) + ';\n')
shutil.copy(os.path.join(HERE, 'node_modules/markdown-it/dist/markdown-it.min.js'), d)
html = read(os.path.join(HERE, 'template.html'))
html = html.replace('/*CSS*/', read(os.path.join(HERE, 'reader.css'))).replace('/*JS*/', read(os.path.join(HERE, 'reader.js')))
write(os.path.join(DST, '0-開啟課程.html'), html)

print(json.dumps(dict(notes=len(notes), lessons=len(lessons), supplements=supp, assets=len(used), unused_assets=unused), ensure_ascii=False, indent=1))
