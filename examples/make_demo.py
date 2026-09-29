#!/usr/bin/env python3
"""產生一份「長得跟 Heptabase 真實備份一樣」的示範備份 demo-backup.zip。

內容全部是虛構的，用來：
1. 讓還沒匯出自己資料的人先試跑一次，看看搬家後長什麼樣子。
2. 當作回歸測試：刻意放進真實搬家時踩過的坑（非法檔名、重複標題、NFD 檔名、缺圖、
   子白板、同一張卡片放在兩張白板、垃圾桶裡的卡片、沒放上白板的卡片）。

  python make_demo.py [輸出路徑，預設 demo-backup.zip]

需要 Pillow（pip install pillow）來畫示範圖片。
"""
import io, json, os, sys, unicodedata, uuid, zipfile
from PIL import Image, ImageDraw, ImageFont

OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), 'demo-backup.zip')
NS = uuid.UUID('6f1c1a4e-0000-4000-8000-000000000000')
_n = [0]


def U():
    _n[0] += 1
    return str(uuid.uuid5(NS, str(_n[0])))


T0 = '2026-03-01T09:00:00.000Z'


def font(size):
    for p in ('/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc', '/System/Library/Fonts/PingFang.ttc',
              'C:/Windows/Fonts/msjhbd.ttc'):
        if os.path.exists(p):
            return ImageFont.truetype(p, size)
    return ImageFont.load_default()


def png(text, bg, w=960, h=540, sub=''):
    im = Image.new('RGB', (w, h), bg)
    d = ImageDraw.Draw(im)
    d.rounded_rectangle((40, 40, w - 40, h - 40), 36, outline='white', width=6)
    d.text((90, h // 2 - 70), text, fill='white', font=font(64))
    if sub:
        d.text((92, h // 2 + 20), sub, fill='white', font=font(32))
    b = io.BytesIO()
    im.save(b, 'PNG')
    return b.getvalue()


# ------------------------------------------------------------------ ProseMirror helpers
def t(s, *marks):
    n = {'type': 'text', 'text': s}
    if marks:
        n['marks'] = [m if isinstance(m, dict) else {'type': m} for m in marks]
    return n


def color(c, kind='text'):
    return {'type': 'color', 'attrs': {'type': kind, 'color': c}}


def link(href):
    return {'type': 'link', 'attrs': {'href': href}}


def p(*inl):
    return {'type': 'paragraph', 'attrs': {'id': U()}, 'content': list(inl)}


def h(level, s):
    return {'type': 'heading', 'attrs': {'id': U(), 'level': level}, 'content': [t(s)]}


def li(kind, *blocks, **attrs):
    return {'type': kind, 'attrs': dict(id=U(), **attrs), 'content': list(blocks)}


def img(file_id):
    return {'type': 'image', 'attrs': {'id': U(), 'src': None, 'fileId': file_id, 'width': None, 'alignment': 'center'}}


def mention(cid):
    return {'type': 'mention', 'attrs': {'id': U(), 'objectType': 'note', 'objectId': cid}}


def table(rows):
    def cell(s, head):
        return {'type': 'table_header' if head else 'table_cell', 'attrs': {'id': U(), 'colspan': 1, 'rowspan': 1},
                'content': [p(t(s))]}
    return {'type': 'table', 'attrs': {'id': U()},
            'content': [{'type': 'table_row', 'attrs': {'id': U()}, 'content': [cell(c, i == 0) for c in r]} for i, r in enumerate(rows)]}


def doc(*blocks):
    return json.dumps({'type': 'doc', 'content': list(blocks)}, ensure_ascii=False)


# ------------------------------------------------------------------ data
A = {k: [] for k in ('whiteBoardList', 'cardList', 'cardInstances', 'sections', 'textElements', 'mediaElements',
                     'whiteboardInstances', 'connections', 'files', 'tagList', 'cardTagList', 'properties',
                     'objectPropertyRelations', 'journalList', 'mediaCards', 'pdfCards')}
A.update({'VERSION': 'demo', 'DB_SCHEMA_VERSION': 0, 'workspaces': [{'id': U(), 'name': '示範知識庫'}]})
ZIPFILES = {}   # path in zip -> bytes


def board(name, trashed=False):
    bid = U()
    A['whiteBoardList'].append({'id': bid, 'name': name, 'isTrashed': trashed, 'createdTime': T0, 'lastEditedTime': T0})
    return bid


def card(title, *blocks, trashed=False):
    cid = U()
    A['cardList'].append({'id': cid, 'title': title, 'content': doc(*blocks), 'isTrashed': trashed,
                          'createdTime': T0, 'lastEditedTime': '2026-03-%02dT10:00:00.000Z' % (len(A['cardList']) % 27 + 1)})
    ZIPFILES['Card Library/%s.md' % title.replace('/', '_')] = ('# ' + title + '\n').encode()
    return cid


def put(bid, cid, x, y, w=420, h=None, col=None):
    iid = U()
    A['cardInstances'].append({'id': iid, 'whiteboardId': bid, 'cardId': cid, 'x': x, 'y': y, 'width': w, 'height': h,
                               'color': col, 'isFolded': False})
    return iid


def section(bid, title, x, y, w, h, col):
    sid = U()
    A['sections'].append({'id': sid, 'whiteboardId': bid, 'title': title, 'x': x, 'y': y, 'width': w, 'height': h, 'color': col})
    return sid


def file(owner_title, name, data, stored_name=None):
    fid = U()
    A['files'].append({'id': fid, 'name': name, 'type': 'image/png', 'size': len(data), 'category': 'user', 'createdTime': T0})
    ZIPFILES['Card Library/%s-assets/%s' % (owner_title, stored_name or name)] = data
    return fid


def connect(bid, a, b, label=None, begin='card', end='card'):
    A['connections'].append({'id': U(), 'whiteboardId': bid, 'beginId': a, 'endId': b, 'beginObjectType': begin,
                             'endObjectType': end, 'type': 'curve', 'color': 'gray', 'lineStyle': 'solid', 'lineThickness': 2,
                             'beginStyle': 'none', 'endStyle': 'arrow', 'beginPos': 'right', 'endPos': 'left',
                             'description': doc(p(t(label))) if label else None})


# boards
MAP = board('我的閱讀地圖')
WEEK = board('每週回顧')
CAFE = board('專案企劃：巷口咖啡品牌')
board('已經刪掉的白板', trashed=True)
A['whiteboardInstances'] += [
    {'id': U(), 'whiteboardId': MAP, 'containerId': 'map', 'containerType': 'map', 'x': 0, 'y': 0},
    {'id': U(), 'whiteboardId': CAFE, 'containerId': 'map', 'containerType': 'map', 'x': 800, 'y': 0},
    {'id': U(), 'whiteboardId': WEEK, 'containerId': MAP, 'containerType': 'whiteboard', 'x': 1060, 'y': 760, 'width': 520, 'height': 300},
]

# ---- reading map
habit_img = file('原子習慣：1% 的複利', 'habit-loop.png', png('習慣迴圈', '#2f6f5e', sub='提示 → 渴望 → 回應 → 獎賞'))
c_habit = card('原子習慣：1% 的複利',
               h(2, '核心概念'),
               p(t('每天進步 '), t('1%', 'strong'), t('，一年後會是原本的 '), t('37 倍', 'strong', color('green')), t('。')),
               img(habit_img),
               li('bullet_list_item', p(t('提示：讓它顯而易見')),
                  li('bullet_list_item', p(t('把書放在枕頭上')))),
               li('bullet_list_item', p(t('渴望：讓它有吸引力'))),
               li('bullet_list_item', p(t('回應：讓它簡便易行'))),
               li('bullet_list_item', p(t('獎賞：讓它令人滿足'))),
               {'type': 'blockquote', 'attrs': {'id': U()}, 'content': [p(t('你不會提升到目標的高度，而是會降到系統的水準。', 'em'))]})
c_env = card('環境設計比意志力重要',
             p(t('與其靠意志力，不如'), t('改變環境', color('yellow', 'background')), t('。')),
             li('numbered_list_item', p(t('手機放在另一個房間'))),
             li('numbered_list_item', p(t('工作桌上只留一本書'))),
             li('numbered_list_item', p(t('把水壺放在看得到的地方'))))
c_deep = card('深度工作的四種模式',
              table([['模式', '適合誰', '做法'],
                     ['禁慾式', '作家、研究者', '完全斷開干擾'],
                     ['雙峰式', '教授', '一年中切出整段時間'],
                     ['節奏式', '上班族', '每天固定時段'],
                     ['記者式', '忙碌的人', '一有空檔就切換']]))
c_shallow = card('淺薄工作清單',
                 li('todo_list_item', p(t('回覆 email（一天兩次）')), checked=True),
                 li('todo_list_item', p(t('整理下載資料夾')), checked=False),
                 li('todo_list_item', p(t('更新週報')), checked=False))
c_qa = card('Q&A：What/Why/How？',
            p(t('這張卡片的標題有 '), t('/', 'code'), t(' 和 '), t('？', 'code'), t('，在 Windows 不能當檔名，搬家時會換成全形字。')),
            {'type': 'toggle_list_item', 'attrs': {'id': U(), 'folded': True},
             'content': [p(t('點開看答案')), p(t('標題保留原樣，只有檔名調整。'))]})
c_code = card('我的讀書筆記模板',
              {'type': 'code_block', 'attrs': {'id': U(), 'params': 'markdown'},
               'content': [t('## 書名\n- 一句話摘要：\n- 三個重點：\n- 我要做的一件事：')]},
              {'type': 'horizontal_rule', 'attrs': {'id': U()}},
              p(t('搭配 '), mention(c_habit), t(' 一起用效果最好。')))

sec_a = section(MAP, '原子習慣', 0, 0, 980, 700, 'green')
sec_b = section(MAP, '深度工作', 1040, 0, 980, 700, 'blue')
put(MAP, c_habit, 40, 60, 420, 560)
put(MAP, c_env, 500, 60, 420, 300)
i_deep = put(MAP, c_deep, 1080, 60, 420, 360)
i_shallow = put(MAP, c_shallow, 1540, 60, 420, 260)
put(MAP, c_qa, 1540, 360, 420, 240)
i_code = put(MAP, c_code, 40, 760, 460, 300)
txt = U()
A['textElements'].append({'id': txt, 'whiteboardId': MAP, 'x': 540, 'y': 780, 'width': 460, 'height': 120,
                          'content': doc(p(t('這張白板整理 2026 年讀過的書，', 'strong'), t('每週五回顧一次。')))})
connect(MAP, i_deep, i_shallow, '先做深度，再清淺薄')

# ---- weekly review (sub-board)
c_w1 = card('會議記錄', p(t('3/6 週會：確認下季讀書主題是「專注力」。')))
c_w2 = card('會議記錄', p(t('3/13 週會：同名卡片搬家時會自動加上編號，不會互相覆蓋。')))
put(WEEK, c_w1, 0, 0)
put(WEEK, c_w2, 480, 0)

# ---- cafe project
logo = file('Logo 提案', 'café-logo.png', png('巷口咖啡', '#7a4b2a', sub='LOGO 提案 A'),
            stored_name=unicodedata.normalize('NFD', 'café-logo.png'))   # Mac 產生的 NFD 檔名
menu = file('菜單設計', 'menu.png', png('本週菜單', '#a0522d', sub='拿鐵 120／美式 90'))
mood = png('情緒板', '#3b4a6b', 1200, 600, sub='直接放在白板上的圖片')
mood_id = file('專案企劃：巷口咖啡品牌', 'moodboard-wall.png', mood)
lost = U()
A['files'].append({'id': lost, 'name': '客戶原始簡報.png', 'type': 'image/png', 'size': 123456})   # 備份裡沒有這個檔
c_logo = card('Logo 提案', p(t('兩個方向，客戶偏好 A。')), img(logo),
              p(t('參考：'), t('品牌指南範例', link('https://example.com/brand'))))
c_menu = card('菜單設計', img(menu), img(lost), p(t('第二張圖在 Heptabase 備份裡找不到，搬家報告會列出來。')))
c_persona = card('目標客群', li('bullet_list_item', p(t('附近上班族，早上 8 點到 9 點'))),
                 li('bullet_list_item', p(t('週末帶筆電的學生'))))
put(CAFE, c_logo, 0, 0)
put(CAFE, c_menu, 480, 0)
put(CAFE, c_persona, 960, 0)
put(CAFE, c_env, 960, 420)        # 同一張卡片也出現在閱讀地圖
A['mediaElements'].append({'id': U(), 'whiteboardId': CAFE, 'type': 'image', 'fileId': mood_id, 'x': 0, 'y': 520, 'width': 900, 'height': 450})

# ---- orphan and trashed cards
card('還沒整理的靈感', p(t('咖啡店可以辦讀書會？和閱讀地圖放在一起想。')))
card('丟進垃圾桶的草稿', p(t('這張在垃圾桶裡，不會被搬家。')), trashed=True)

# ---- tags and properties
tag = U()
A['tagList'].append({'id': tag, 'name': '讀書筆記'})
for c in (c_habit, c_env, c_deep):
    A['cardTagList'].append({'cardId': c, 'tagId': tag})
prop, opt = U(), U()
A['properties'].append({'id': prop, 'name': '狀態', 'type': 'select', 'config': {'options': [{'id': opt, 'name': '已讀完', 'color': 'green'}]}})
A['objectPropertyRelations'].append({'objectId': c_habit, 'propertyId': prop, 'value': {'value': opt}})

# ------------------------------------------------------------------ write zip
with zipfile.ZipFile(OUT, 'w', zipfile.ZIP_DEFLATED) as z:
    z.writestr('All-Data.json', json.dumps(A, ensure_ascii=False, indent=1))
    z.writestr('README - How to export all data to markdown files.md', '示範備份，內容皆為虛構。\n')
    for path, data in ZIPFILES.items():
        z.writestr(path, data)
print('已產生 %s（%d 張白板、%d 張卡片、%d 個檔案）' % (OUT, len(A['whiteBoardList']), len(A['cardList']), len(ZIPFILES)))
