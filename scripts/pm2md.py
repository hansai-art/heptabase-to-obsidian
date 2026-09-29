"""Heptabase ProseMirror JSON -> Obsidian Markdown.

Design goals
- Lossless where Obsidian has an equivalent, explicit (reported) where it does not.
- Clean Markdown first; inline HTML only where Markdown cannot express it
  (colours, underline) or where CommonMark flanking rules would break
  emphasis next to CJK punctuation.
"""
import re, unicodedata

INDENT = '\t'

TEXT_COLOR = {
    'red': '#e5484d', 'orange': '#e8772e', 'yellow': '#c99a06', 'green': '#30a46c',
    'blue': '#3e7fe6', 'purple': '#8e5cd9', 'pink': '#d6409f', 'gray': '#8b8d98',
    'brown': '#a07553', 'teal': '#12a594',
}
BG_COLOR = {
    'red': 'rgba(229,72,77,.2)', 'orange': 'rgba(232,119,46,.22)', 'green': 'rgba(48,164,108,.22)',
    'blue': 'rgba(62,127,230,.2)', 'purple': 'rgba(142,92,217,.2)', 'pink': 'rgba(214,64,159,.2)',
    'gray': 'rgba(139,141,152,.22)', 'brown': 'rgba(160,117,83,.22)', 'teal': 'rgba(18,165,148,.2)',
}
ALIAS = {'grey': 'gray', 'violet': 'purple', 'cyan': 'teal'}

# canonical nesting order, outermost first
ORDER = ['link', 'bg', 'fg', 'underline', 'strike', 'strong', 'em']
MD_DELIM = {'strong': '**', 'em': '*', 'strike': '~~', 'bgmd': '=='}
HTML_TAG = {'strong': ('<strong>', '</strong>'), 'em': ('<em>', '</em>'),
            'strike': ('<del>', '</del>'), 'bgmd': ('<mark>', '</mark>'),
            'underline': ('<u>', '</u>')}


def is_ws(ch):
    return ch is None or ch == '' or ch.isspace()


def is_punct(ch):
    if ch is None or ch == '':
        return False
    cat = unicodedata.category(ch)
    return cat.startswith('P') or cat.startswith('S')


class Ctx:
    """Conversion context supplied by the caller."""

    def __init__(self, resolve_card, resolve_file, resolve_media, stats, note_dir=''):
        self.resolve_card = resolve_card      # card_id -> (link_target, title) or None
        self.resolve_file = resolve_file      # (file_id, note_dir) -> (relpath, name) or None
        self.resolve_media = resolve_media    # media_id -> dict or None
        self.stats = stats                    # collections.Counter
        self.note_dir = note_dir


# ------------------------------------------------------------------ marks
def norm_color(c):
    if not c:
        return None
    c = str(c).strip().lower()
    c = ALIAS.get(c, c)
    return c


def mark_key(m):
    t = m.get('type')
    a = m.get('attrs') or {}
    if t == 'strong':
        return ('strong',)
    if t == 'em':
        return ('em',)
    if t == 'strike':
        return ('strike',)
    if t == 'underline':
        return ('underline',)
    if t == 'code':
        return ('code',)
    if t == 'link':
        href = (a.get('href') or '').strip()
        if not href:
            return None
        if not re.match(r'^[a-zA-Z][a-zA-Z0-9+.-]*:', href) and not href.startswith('#'):
            if re.match(r'^(www\.)?[\w-]+(\.[\w-]+)+(/\S*)?$', href) and not href.lower().endswith(('.md', '.txt', '.json')):
                href = 'https://' + href
            else:
                return None   # relative link that points nowhere outside Heptabase: keep the text only
        return ('link', href)
    if t == 'color':
        col = norm_color(a.get('color'))
        if not col or col in ('default', 'none', 'white', 'black'):
            return None
        if a.get('type') == 'background':
            return ('bg', col)
        return ('fg', col)
    return ('unknown', t)


def order_marks(keys):
    ks = [k for k in keys if k and k[0] not in ('code', 'unknown')]
    return sorted(ks, key=lambda k: ORDER.index(k[0]) if k[0] in ORDER else 99)


# ------------------------------------------------------------------ escaping
URL_RE = re.compile(r'https?://[^\s<>"「」（）　]+')


def esc_text(s, in_table=False):
    out = []
    pos = 0
    for m in URL_RE.finditer(s):
        out.append(_esc_plain(s[pos:m.start()], in_table, s, pos))
        u = m.group(0)
        if in_table:
            u = u.replace('|', '\\|')
        out.append(u)
        pos = m.end()
    out.append(_esc_plain(s[pos:], in_table, s, pos))
    return ''.join(out)


def _esc_plain(seg, in_table, whole, offset):
    r = []
    n = len(seg)
    for i, ch in enumerate(seg):
        prev = seg[i - 1] if i > 0 else (whole[offset - 1] if offset > 0 else '')
        nxt = seg[i + 1] if i + 1 < n else (whole[offset + n] if offset + n < len(whole) else '')
        if ch in '\\`*[]$':
            r.append('\\' + ch)
        elif ch == '_':
            if is_ws(prev) or is_punct(prev) or is_ws(nxt) or is_punct(nxt):
                r.append('\\_')
            else:
                r.append('_')
        elif ch == '<':
            r.append('\\<' if (nxt and (nxt.isalpha() or nxt in '/!?')) else '<')
        elif ch in '~=%' and (nxt == ch or prev == ch):
            r.append('\\' + ch)
        elif ch == '#':
            r.append('\\#' if (nxt and not nxt.isspace() and nxt != '#' and (is_ws(prev) or is_punct(prev) and prev not in '#')) else '#')
        elif ch == '&':
            r.append('\\&' if re.match(r'#?\w+;', whole[offset + i + 1: offset + i + 12]) else '&')
        elif ch == '|' and in_table:
            r.append('\\|')
        else:
            r.append(ch)
    return ''.join(r)


LINE_START = re.compile(r'^(#{1,6}(?=\s|$)|>|[-+*](?=\s|$)|\d{1,9}[.)](?=\s|$)|={2,}\s*$|-{2,}\s*$|`{3,}|~{3,}|\|)')


def esc_line_start(line):
    s = line.lstrip(' \t')
    m = LINE_START.match(s)
    if not m:
        return s
    tok = m.group(0)
    if tok[0].isdigit():
        k = len(tok) - 1
        return s[:k] + '\\' + s[k:]
    return '\\' + s


# ------------------------------------------------------------------ inline
def inline_text(nodes):
    """Plain text of inline nodes (for titles, comparisons)."""
    out = []
    for n in nodes or []:
        t = n.get('type')
        if t == 'text':
            out.append(n.get('text', ''))
        elif t == 'hard_break':
            out.append('\n')
        elif n.get('content'):
            out.append(inline_text(n['content']))
    return ''.join(out)


def render_inline(nodes, ctx, in_table=False):
    # 1. flatten into runs: (kind, payload, marks)
    runs = []
    for n in nodes or []:
        t = n.get('type')
        if t == 'text':
            keys = [mark_key(m) for m in (n.get('marks') or [])]
            for k in keys:
                if k and k[0] == 'unknown':
                    ctx.stats['未知文字樣式:' + str(k[1])] += 1
            is_code = any(k and k[0] == 'code' for k in keys)
            mk = tuple(order_marks(keys))
            txt = n.get('text', '')
            if runs and runs[-1][0] == ('code' if is_code else 'text') and runs[-1][2] == mk:
                runs[-1] = (runs[-1][0], runs[-1][1] + txt, mk)
            else:
                runs.append(('code' if is_code else 'text', txt, mk))
        elif t == 'hard_break':
            runs.append(('br', None, runs[-1][2] if runs else ()))
        elif t in ('mention', 'card'):
            a = n.get('attrs') or {}
            oid = a.get('cardId') if t == 'card' else a.get('objectId')
            ref = ctx.resolve_card(oid) if (t == 'card' or a.get('objectType') in (None, 'note', 'card')) else None
            ctx.stats['卡片連結'] += 1
            if ref:
                target, title = ref
                runs.append(('raw', wikilink(target, title), ()))
            else:
                ctx.stats['提及的卡片不存在'] += 1
                runs.append(('text', '（已刪除的卡片）', ()))
        elif t in ('image',):
            runs.append(('raw', render_image(n, ctx), ()))
        else:
            ctx.stats['未知行內節點:' + str(t)] += 1
            txt = inline_text(n.get('content') or [])
            if txt:
                runs.append(('text', txt, ()))
    # 1b. push leading/trailing whitespace out of Markdown delimiters
    MDK = ('strong', 'em', 'strike')
    def md_able(m):
        return m[0] in MDK or (m[0] == 'bg' and m[1] == 'yellow')
    split = []
    for kind, payload, mk in runs:
        if kind == 'text' and any(md_able(m) for m in mk) and not payload.strip():
            split.append(('text', payload, tuple(m for m in mk if not md_able(m))))
        elif kind == 'text' and any(md_able(m) for m in mk) and payload != payload.strip():
            keep = tuple(m for m in mk if not md_able(m))
            lead = payload[:len(payload) - len(payload.lstrip())]
            trail = payload[len(payload.rstrip()):]
            if lead:
                split.append(('text', lead, keep))
            split.append(('text', payload.strip(), mk))
            if trail:
                split.append(('text', trail, keep))
        else:
            split.append((kind, payload, mk))
    runs = split
    # 2. build tokens with a mark stack
    toks = []
    stack = []
    for idx, (kind, payload, mk) in enumerate(runs):
        if kind == 'br':
            # keep open only the marks that the next run continues
            nxt = next((r[2] for r in runs[idx + 1:] if r[0] != 'br'), ())
            k2 = 0
            while k2 < len(stack) and k2 < len(nxt) and stack[k2] == nxt[k2]:
                k2 += 1
            mk = tuple(stack[:k2])
        k = 0
        while k < len(stack) and k < len(mk) and stack[k] == mk[k]:
            k += 1
        for m in reversed(stack[k:]):
            toks.append({'k': 'close', 'm': m})
        stack = stack[:k]
        for m in mk[k:]:
            toks.append({'k': 'open', 'm': m})
            stack.append(m)
        if kind == 'text':
            toks.append({'k': 'text', 's': payload})
        elif kind == 'code':
            toks.append({'k': 'code', 's': payload})
        elif kind == 'br':
            toks.append({'k': 'br'})
        else:
            toks.append({'k': 'raw', 's': payload})
    for m in reversed(stack):
        toks.append({'k': 'close', 'm': m})
    # pair opens/closes
    st = []
    for i, t in enumerate(toks):
        if t['k'] == 'open':
            st.append(i)
        elif t['k'] == 'close':
            j = st.pop()
            toks[j]['pair'] = i
            toks[i]['pair'] = j
    # choose syntax per mark
    for t in toks:
        if t['k'] in ('open', 'close'):
            m = t['m']
            if m[0] in ('strong', 'em', 'strike'):
                t['syn'] = 'md'
            elif m[0] == 'bg' and m[1] == 'yellow':
                t['syn'] = 'md'
            else:
                t['syn'] = 'html'
    # 3. iterate: render, check flanking, demote failing md delimiters to html
    for _ in range(12):
        s, spans = _emit(toks, in_table)
        bad = _check_flanking(s, spans, toks)
        if not bad:
            break
        for i in bad:
            toks[i]['syn'] = 'html'
            toks[toks[i]['pair']]['syn'] = 'html'
    s, _ = _emit(toks, in_table)
    for t in toks:
        if t['k'] == 'open':
            ctx.stats['樣式:' + t['m'][0] + ('(HTML)' if t['syn'] == 'html' and t['m'][0] in ('strong', 'em', 'strike') else '')] += 1
    return s


def _delim(m):
    if m[0] == 'bg' and m[1] == 'yellow':
        return MD_DELIM['bgmd']
    return MD_DELIM.get(m[0])


def _emit(toks, in_table):
    out = []
    spans = {}  # token index -> (start, end) in output of its delimiter
    pos = 0
    for i, t in enumerate(toks):
        k = t['k']
        if k == 'text':
            piece = esc_text(t['s'], in_table)
        elif k == 'code':
            txt = t['s'].replace('\n', ' ')
            ticks = '`'
            while ticks in txt:
                ticks += '`'
            pad = ' ' if (txt.startswith('`') or txt.endswith('`') or (txt.startswith(' ') and txt.endswith(' ') and txt.strip())) else ''
            piece = ticks + pad + txt + pad + ticks
            if in_table:
                piece = piece.replace('|', '\\|')
        elif k == 'br':
            piece = '<br>' if in_table else '\n'
        elif k == 'raw':
            piece = t['s']
            if in_table:
                piece = piece.replace('|', '\\|')
        else:
            m = t['m']
            opening = k == 'open'
            if m[0] == 'link':
                href = m[1]
                if opening:
                    piece = '['
                else:
                    dest = href.replace(' ', '%20')
                    if '(' in dest or ')' in dest:
                        dest = '<' + dest.replace('<', '%3C').replace('>', '%3E') + '>'
                    piece = '](' + dest + ')'
            elif t['syn'] == 'md':
                piece = _delim(m)
            else:
                if m[0] == 'fg':
                    piece = '<span style="color:%s">' % TEXT_COLOR.get(m[1], m[1]) if opening else '</span>'
                elif m[0] == 'bg':
                    if m[1] == 'yellow':
                        piece = '<mark>' if opening else '</mark>'
                    else:
                        piece = '<mark style="background:%s">' % BG_COLOR.get(m[1], m[1]) if opening else '</mark>'
                else:
                    key = 'bgmd' if m[0] == 'bg' else m[0]
                    o, c = HTML_TAG[key]
                    piece = o if opening else c
        spans[i] = (pos, pos + len(piece))
        out.append(piece)
        pos += len(piece)
    return ''.join(out), spans


def _check_flanking(s, spans, toks):
    bad = []
    for i, t in enumerate(toks):
        if t['k'] not in ('open', 'close') or t.get('syn') != 'md':
            continue
        a, b = spans[i]
        if a == b:
            continue
        ch = s[a]
        # extend to the full delimiter run of the same character
        ra, rb = a, b
        while ra > 0 and s[ra - 1] == ch:
            ra -= 1
        while rb < len(s) and s[rb] == ch:
            rb += 1
        prev = s[ra - 1] if ra > 0 else None
        nxt = s[rb] if rb < len(s) else None
        left = (not is_ws(nxt)) and (not is_punct(nxt) or is_ws(prev) or is_punct(prev))
        right = (not is_ws(prev)) and (not is_punct(prev) or is_ws(nxt) or is_punct(nxt))
        if t['k'] == 'open' and not left:
            bad.append(i)
        elif t['k'] == 'close' and not right:
            bad.append(i)
        # an empty emphasis ("****") never renders
        if t['k'] == 'open' and spans[t['pair']][0] == b:
            bad.append(i)
    return bad


def wikilink(target, title=None):
    t = target
    if title and title.strip() and title.strip() != target.split('/')[-1]:
        disp = re.sub(r'[\[\]|]', ' ', title.strip())
        disp = re.sub(r'\s+', ' ', disp).strip()
        return '[[%s|%s]]' % (t, disp)
    return '[[%s]]' % t


# ------------------------------------------------------------------ blocks
def render_image(n, ctx):
    a = n.get('attrs') or {}
    fid = a.get('fileId')
    width = a.get('width')
    px = None
    if isinstance(width, str) and width.endswith('%'):
        try:
            pct = float(width[:-1])
            if pct < 100:
                px = int(round(700 * pct / 100))
        except ValueError:
            pass
    elif isinstance(width, (int, float)) and width:
        px = int(width)
    if fid:
        r = ctx.resolve_file(fid, ctx.note_dir)
        if r:
            rel, name = r
            ctx.stats['圖片（本機）'] += 1
            out = image_md(rel, name, px)
            ref = a.get('reference') or {}
            if ref.get('objectType') in ('card', 'note') and ref.get('objectId'):
                tgt = ctx.resolve_card(ref['objectId'])
                if tgt:
                    ctx.stats['圖片連到卡片'] += 1
                    out += '\n↳ ' + wikilink(*tgt)
            return out
        ctx.stats['圖片（缺檔）'] += 1
        return missing_callout('圖片', fid, ctx)
    src = a.get('src')
    if src:
        ctx.stats['圖片（外部網址）'] += 1
        return image_md(src, '', px, external=True)
    ctx.stats['空白圖片區塊（原卡片就沒有放圖）'] += 1
    return ''


def image_md(rel, name, px=None, external=False):
    alt = re.sub(r'[\[\]|]', ' ', re.sub(r'\.[A-Za-z0-9]+$', '', name or '')).strip() or 'image'
    if px:
        alt += '|%d' % px
    dest = rel if external else rel
    if re.search(r'[\s()<>]', dest):
        dest = '<' + dest + '>'
    return '![%s](%s)' % (alt, dest)


def missing_callout(kind, fid, ctx, name=None):
    info = ctx.resolve_media(fid) if name is None else None
    nm = name or (info or {}).get('name') or fid
    return '> [!warning] 原始%s未隨 Heptabase 備份匯出\n> %s' % (kind, esc_text(nm))


def render_blocks(nodes, ctx, in_table=False):
    parts = []  # (kind, text)
    num = 0
    prev_type = None
    for n in nodes or []:
        t = n.get('type')
        if t == 'numbered_list_item':
            num = num + 1 if prev_type == 'numbered_list_item' else 1
        prev_type = t
        r = render_block(n, ctx, num)
        if r is None:
            continue
        kind, text = r
        if text is None or text == '':
            continue
        parts.append((kind, text))
    out = []
    for i, (kind, text) in enumerate(parts):
        if i == 0:
            out.append(text)
            continue
        pk = parts[i - 1][0]
        sep = '\n' if (pk == 'list' and kind == 'list') else '\n\n'
        out.append(sep + text)
    return ''.join(out)


def indent_block(text, first_prefix, rest_prefix):
    lines = text.split('\n')
    res = []
    for i, l in enumerate(lines):
        if i == 0:
            res.append(first_prefix + l)
        else:
            res.append((rest_prefix + l) if l.strip() else '')
    return '\n'.join(res)


def para_text(n, ctx):
    s = render_inline(n.get('content') or [], ctx)
    lines = [esc_line_start(l) for l in s.split('\n')]
    # drop trailing empty lines produced by trailing hard breaks
    while lines and not lines[-1].strip():
        lines.pop()
    return '\n'.join(lines)


def render_list_item(n, ctx, marker):
    kids = n.get('content') or []
    head = ''
    rest = kids
    if kids and kids[0].get('type') == 'paragraph':
        head = para_text(kids[0], ctx)
        rest = kids[1:]
    text = indent_block(head, marker, INDENT) if head else marker.rstrip()
    if rest:
        sub = render_blocks(rest, ctx)
        if sub:
            first_kind = rest[0].get('type')
            sep = '\n\n' if first_kind in ('table', 'horizontal_rule', 'blockquote') else '\n'
            text += sep + indent_block(sub, INDENT, INDENT)
    return text


def render_block(n, ctx, num=1):
    t = n.get('type')
    a = n.get('attrs') or {}
    ctx.stats['區塊:' + str(t)] += 1
    if t == 'paragraph':
        s = para_text(n, ctx)
        if not s.strip():
            ctx.stats['空白段落（略過）'] += 1
            return None
        return ('para', s)
    if t == 'heading':
        lvl = min(max(int(a.get('level') or 1), 1), 6)
        s = render_inline(n.get('content') or [], ctx).replace('\n', ' ').strip()
        if not s:
            return None
        return ('other', '#' * lvl + ' ' + s)
    if t == 'bullet_list_item':
        if a.get('folded'):
            ctx.stats['清單摺疊狀態（Obsidian 不存檔）'] += 1
        return ('list', render_list_item(n, ctx, '- '))
    if t == 'numbered_list_item':
        return ('list', render_list_item(n, ctx, '%d. ' % num))
    if t == 'todo_list_item':
        return ('list', render_list_item(n, ctx, '- [x] ' if a.get('checked') else '- [ ] '))
    if t == 'toggle_list_item':
        kids = n.get('content') or []
        title = ''
        rest = kids
        if kids and kids[0].get('type') == 'paragraph':
            title = render_inline(kids[0].get('content') or [], ctx).replace('\n', ' ').strip()
            rest = kids[1:]
        body = render_blocks(rest, ctx)
        head = '> [!toggle]%s %s' % ('-' if a.get('folded') else '+', title or '　')
        if body:
            head += '\n' + '\n'.join(('> ' + l) if l else '>' for l in body.split('\n'))
        return ('other', head)
    if t == 'blockquote':
        body = render_blocks(n.get('content') or [], ctx)
        if not body:
            return None
        return ('other', '\n'.join(('> ' + l) if l else '>' for l in body.split('\n')))
    if t == 'horizontal_rule':
        return ('other', '---')
    if t == 'code_block':
        txt = inline_text(n.get('content') or [])
        lang = (a.get('params') or a.get('language') or '')
        lang = str(lang).lstrip('!').strip()
        if lang in ('null', 'none', 'plain', 'cql', 'text', 'undefined'):
            lang = ''
        fence = '```'
        while fence in txt:
            fence += '`'
        return ('other', fence + lang + '\n' + txt.rstrip('\n') + '\n' + fence)
    if t == 'image':
        s = render_image(n, ctx)
        return ('other', s) if s else None
    if t == 'video':
        url = a.get('url')
        fid = a.get('fileId')
        if fid:
            r = ctx.resolve_file(fid, ctx.note_dir)
            if r:
                ctx.stats['影片（本機）'] += 1
                return ('other', image_md(r[0], r[1]))
            ctx.stats['影片（缺檔）'] += 1
            return ('other', missing_callout('影片', fid, ctx))
        if url:
            ctx.stats['影片（線上）'] += 1
            return ('other', '![](%s)' % url)
        return None
    if t == 'embed':
        ot = a.get('objectType')
        oid = a.get('objectId')
        if ot in ('note', 'card'):
            ref = ctx.resolve_card(oid)
            if ref:
                ctx.stats['嵌入卡片'] += 1
                return ('other', '!' + wikilink(ref[0]))
            ctx.stats['嵌入的卡片不存在'] += 1
            return ('other', '> [!warning] 原本嵌入的卡片已不在 Heptabase 資料庫中')
        if ot in ('image', 'video'):
            md = ctx.resolve_media(oid) or {}
            fid = md.get('fileId')
            r = ctx.resolve_file(fid, ctx.note_dir) if fid else None
            if r:
                ctx.stats['嵌入媒體（本機）'] += 1
                return ('other', image_md(r[0], md.get('title') or r[1]))
            if md.get('link'):
                return ('other', '![](%s)' % md['link'])
            ctx.stats['嵌入媒體（缺檔）'] += 1
            nm = md.get('title') or oid
            return ('other', '> [!warning] 原始%s未隨 Heptabase 備份匯出\n> %s' % ('圖片' if ot == 'image' else '影片', esc_text(nm)))
        ctx.stats['未知嵌入:' + str(ot)] += 1
        return None
    if t in ('card', 'mention'):
        s = render_inline([n], ctx)
        return ('para', s) if s.strip() else None
    if t == 'table':
        return ('other', render_table(n, ctx))
    ctx.stats['未知區塊:' + str(t)] += 1
    txt = inline_text(n.get('content') or [])
    return ('para', esc_text(txt)) if txt.strip() else None


def cell_text(cell, ctx):
    parts = []
    for b in cell.get('content') or []:
        bt = b.get('type')
        if bt == 'paragraph':
            parts.append(render_inline(b.get('content') or [], ctx, in_table=True))
        elif bt in ('bullet_list_item', 'numbered_list_item', 'todo_list_item', 'toggle_list_item'):
            inner = cell_text({'content': b.get('content') or []}, ctx)
            mark = {'bullet_list_item': '• ', 'numbered_list_item': '・', 'todo_list_item': ('☑ ' if (b.get('attrs') or {}).get('checked') else '☐ '), 'toggle_list_item': '▸ '}[bt]
            parts.append(mark + inner)
        elif bt == 'image':
            parts.append(render_image(b, ctx).replace('|', '\\|'))
        else:
            parts.append(esc_text(inline_text(b.get('content') or []), in_table=True))
    return '<br>'.join(p for p in parts if p is not None).strip() or ' '


def render_table(n, ctx):
    rows = []
    for r in n.get('content') or []:
        cells = []
        for c in r.get('content') or []:
            ca = c.get('attrs') or {}
            if ca.get('backgroundColor') or ca.get('textColor'):
                ctx.stats['表格儲存格顏色（Markdown 無法表達）'] += 1
            if (ca.get('colspan') or 1) > 1 or (ca.get('rowspan') or 1) > 1:
                ctx.stats['表格合併儲存格（Markdown 無法表達）'] += 1
            cells.append(cell_text(c, ctx))
        rows.append(cells)
    if not rows:
        return ''
    ncol = max(len(r) for r in rows)
    rows = [r + [' '] * (ncol - len(r)) for r in rows]
    out = ['| ' + ' | '.join(rows[0]) + ' |', '|' + '|'.join([' --- '] * ncol) + '|']
    for r in rows[1:]:
        out.append('| ' + ' | '.join(r) + ' |')
    return '\n'.join(out)


def doc_blocks(doc):
    return (doc or {}).get('content') or []
