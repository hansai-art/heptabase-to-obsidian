/* ------------------------------------------------------------ load a Heptabase backup .zip directly (no install) */
let LIVE = null;   // {file, assetEnt:{fileId: zipEntry}} when the data came from a dropped zip
const UUID_G = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/ig;

async function readZipDir(file){
  const tailLen = Math.min(file.size, 65557 + 22);
  const buf = new DataView(await file.slice(file.size - tailLen).arrayBuffer());
  let e = -1;
  for(let i = buf.byteLength - 22; i >= 0; i--) if(buf.getUint32(i, true) === 0x06054b50){ e = i; break; }
  if(e < 0) throw new Error('這個檔案不是有效的 ZIP。');
  let n = buf.getUint16(e + 10, true), size = buf.getUint32(e + 12, true), off = buf.getUint32(e + 16, true);
  if((off === 0xFFFFFFFF || n === 0xFFFF) && e >= 20 && buf.getUint32(e - 20, true) === 0x07064b50){
    const z64 = Number(buf.getBigUint64(e - 20 + 8, true));
    const z = new DataView(await file.slice(z64, z64 + 56).arrayBuffer());
    n = Number(z.getBigUint64(32, true)); size = Number(z.getBigUint64(40, true)); off = Number(z.getBigUint64(48, true));
  }
  const cd = new DataView(await file.slice(off, off + size).arrayBuffer());
  const dec = new TextDecoder(); const out = []; let p = 0;
  for(let k = 0; k < n && p + 46 <= cd.byteLength; k++){
    const method = cd.getUint16(p + 10, true);
    let csize = cd.getUint32(p + 20, true), usize = cd.getUint32(p + 24, true), lo = cd.getUint32(p + 42, true);
    const nl = cd.getUint16(p + 28, true), el = cd.getUint16(p + 30, true), cl = cd.getUint16(p + 32, true);
    const name = dec.decode(new Uint8Array(cd.buffer, cd.byteOffset + p + 46, nl));
    if(csize === 0xFFFFFFFF || usize === 0xFFFFFFFF || lo === 0xFFFFFFFF){
      let q = p + 46 + nl; const end = q + el;
      while(q + 4 <= end){ const id = cd.getUint16(q, true), sz = cd.getUint16(q + 2, true);
        if(id === 1){ let r = q + 4;
          if(usize === 0xFFFFFFFF){ usize = Number(cd.getBigUint64(r, true)); r += 8; }
          if(csize === 0xFFFFFFFF){ csize = Number(cd.getBigUint64(r, true)); r += 8; }
          if(lo === 0xFFFFFFFF){ lo = Number(cd.getBigUint64(r, true)); } }
        q += 4 + sz; }
    }
    if(!name.endsWith('/')) out.push({name, method, csize, usize, off: lo});
    p += 46 + nl + el + cl;
  }
  return out;
}
async function entryBlob(file, e, type){
  if(e.start == null){ const lh = new DataView(await file.slice(e.off, e.off + 30).arrayBuffer()); e.start = e.off + 30 + lh.getUint16(26, true) + lh.getUint16(28, true); }
  const raw = file.slice(e.start, e.start + e.csize, type || '');
  if(e.method === 0) return raw;
  if(e.method === 8 && window.DecompressionStream){ const b = await new Response(raw.stream().pipeThrough(new DecompressionStream('deflate-raw'))).blob(); return type ? new Blob([b], {type}) : b; }
  throw new Error('不支援的 ZIP 壓縮格式（' + e.method + '）');
}
const MIME = {jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',gif:'image/gif',webp:'image/webp',svg:'image/svg+xml',avif:'image/avif',bmp:'image/bmp',mp4:'video/mp4',webm:'video/webm',mov:'video/quicktime',m4v:'video/mp4',mp3:'audio/mpeg',wav:'audio/wav',m4a:'audio/mp4',pdf:'application/pdf'};
const mimeOf = n => MIME[(n.split('.').pop() || '').toLowerCase()] || '';

/* JavaScript port of build.py's normalisation (keep the two in sync) */
function normalizeBackup(A, ents){
  const L = k => Array.isArray(A[k]) ? A[k] : (A[k] && typeof A[k] === 'object' ? Object.values(A[k]) : []);
  const alive = o => o && o.id && !o.isTrashed && !o.removedTime;
  const parse = r => { if(r == null) return null; if(typeof r === 'object') return r; const s = String(r); if(s.trim().startsWith('{')){ try{ return JSON.parse(s); }catch(e){} } return s; };
  const plainOf = d => { if(!d) return ''; if(typeof d === 'string') return d; const out = []; const rec = n => { if(!n || typeof n !== 'object') return; if(n.type === 'text'){ out.push(n.text || ''); return; } if(n.type === 'hard_break'){ out.push('\n'); return; } (n.content || []).forEach(rec); if(/paragraph|heading|list_item|code_block|table_cell|table_header|blockquote/.test(n.type || '')) out.push('\n'); }; rec(d); return out.join('').replace(/\n{2,}/g, '\n').trim(); };
  const walkDoc = (d, fn) => { const rec = n => { if(!n || typeof n !== 'object') return; fn(n); (n.content || []).forEach(rec); }; rec(d); };

  const boards = {}, cards = {}, files = {}, mediaCards = {};
  L('whiteBoardList').forEach(b => { if(alive(b)) boards[b.id] = b; });
  L('cardList').forEach(c => { if(alive(c)) cards[c.id] = c; });
  L('files').forEach(f => { if(f && f.id) files[f.id] = f; });
  L('mediaCards').forEach(m => { if(alive(m)) mediaCards[m.id] = m; });
  const trashedCards = L('cardList').filter(c => c && c.isTrashed).length, trashedBoards = L('whiteBoardList').filter(b => b && b.isTrashed).length;

  const tags = {}; L('tagList').forEach(t => { if(t) tags[t.id] = t.name; });
  const cardTags = {}; L('cardTagList').forEach(r => { if(tags[r.tagId]) (cardTags[r.cardId] = cardTags[r.cardId] || []).push(tags[r.tagId]); });
  const props = {}; L('properties').forEach(p => { if(p) props[p.id] = p; });
  const cardProps = {}; L('objectPropertyRelations').forEach(r => { const p = props[r.propertyId]; if(!p) return; const val = (r.value || {}).value; const opts = ((p.config || {}).options) || []; let label = val, color = null;
    if(Array.isArray(val)) label = val.map(v => (opts.find(o => o.id === v) || {}).name || v).join('、'); else { const o = opts.find(o => o.id === val); if(o){ label = o.name; color = o.color; } }
    (cardProps[r.objectId] = cardProps[r.objectId] || []).push({name: p.name, value: label, color}); });
  const chatMsgs = {}; L('chatMessages').forEach(m => { if(m) chatMsgs[m.id] = m; });
  const chatElMsgs = {}; L('chatMessage2ChatMessagesElementRelations').forEach(r => { if(chatMsgs[r.chatMessageId]) (chatElMsgs[r.chatMessagesElementId] = chatElMsgs[r.chatMessagesElementId] || []).push(chatMsgs[r.chatMessageId]); });

  const bobj = {}; const add = (kind, o, wid) => { (bobj[wid] = bobj[wid] || []).push([kind, o]); };
  L('cardInstances').forEach(o => { if(alive(o)) add('card', o, o.whiteboardId); });
  L('sections').forEach(o => { if(alive(o)) add('section', o, o.whiteboardId); });
  L('textElements').forEach(o => { if(alive(o)) add('text', o, o.whiteboardId); });
  L('mediaElements').forEach(o => { if(alive(o)) add('image', o, o.whiteboardId); });
  L('chatMessagesElements').forEach(o => { if(alive(o)) add('chat', o, o.whiteboardId); });
  const children = {}, parents = {}, mapRoots = [];
  L('whiteboardInstances').forEach(o => { if(!alive(o)) return;
    if(o.containerType === 'whiteboard'){ add('board', o, o.containerId); if(o.whiteboardId !== o.containerId){ (children[o.containerId] = children[o.containerId] || []).push([+o.y || 0, +o.x || 0, o.whiteboardId]); (parents[o.whiteboardId] = parents[o.whiteboardId] || []).push(o.containerId); } }
    else if(o.containerType === 'map') mapRoots.push([+o.y || 0, +o.x || 0, o.whiteboardId]); });
  const sortTriples = a => a.sort((p, q) => p[0] - q[0] || p[1] - q[1]).map(t => t[2]);
  Object.keys(children).forEach(k => children[k] = [...new Set(sortTriples(children[k]))]);

  const docs = {}; Object.values(cards).forEach(c => docs[c.id] = parse(c.content));
  const refsIn = d => { const s = new Set(); walkDoc(d, n => { const a = n.attrs || {}; if(n.type === 'card' && a.cardId) s.add(a.cardId); if((n.type === 'embed' || n.type === 'mention') && a.objectType === 'note' && a.objectId) s.add(a.objectId); (n.marks || []).forEach(m => { const h = (m.attrs || {}).href || ''; if(m.type === 'link' && h.includes('heptabase')) (h.match(UUID_G) || []).forEach(u => s.add(u)); }); }); return s; };

  // ---- files: Heptabase stores attachments as "<card title>-assets/<name>" and de-duplicates names
  //      globally ("image.png" -> "image 12.png"), so match on (name without counter, byte size).
  const normName = n => { n = String(n).normalize('NFC'); const i = n.lastIndexOf('.'); let st = i > 0 ? n.slice(0, i) : n; const ext = i > 0 ? n.slice(i) : ''; return (st.replace(/ \d+$/, '') + ext).toLowerCase(); };
  const byNS = new Map();
  ents.forEach(e => { if(/\.md$/i.test(e.name) || /all-data\.json$/i.test(e.name)) return; const k = normName(e.name.split('/').pop()) + '|' + e.usize; if(!byNS.has(k)) byNS.set(k, []); byNS.get(k).push(e); });
  const assetMap = {}, missing = {}, assetEnt = {};
  const resolve = (fileId, owner, kind) => { if(!fileId) return null; if(fileId in assetMap) return assetMap[fileId];
    const f = files[fileId]; let hit = null;
    if(f && f.name != null && f.size != null){ let c = byNS.get(normName(f.name) + '|' + f.size) || [];
      if(c.length > 1 && owner){ const own = c.filter(e => e.name.includes('/' + String(owner).replace(/\//g, '!') + '-assets/')); if(own.length) c = own; }
      hit = c[0] || null; }
    if(!hit){ missing[fileId] = {name: (f && f.name) || fileId, type: (f && f.type) || kind || 'file', size: f && f.size}; assetMap[fileId] = null; return null; }
    assetEnt[fileId] = hit; assetMap[fileId] = fileId; return fileId; };
  const nodeTypes = {}, markTypes = {};
  const scan = (d, owner) => walkDoc(d, n => { nodeTypes[n.type] = (nodeTypes[n.type] || 0) + 1; (n.marks || []).forEach(m => markTypes[m.type] = (markTypes[m.type] || 0) + 1);
    const a = n.attrs || {}; if(/^(image|video|file|audio)$/.test(n.type) && a.fileId) resolve(a.fileId, owner, n.type);
    if(n.type === 'embed' && (a.objectType === 'image' || a.objectType === 'video')){ const mc = mediaCards[a.objectId]; if(mc && mc.fileId) resolve(mc.fileId, null, a.objectType); else if(files[a.objectId]) resolve(a.objectId, null, a.objectType); } });
  const media = {};
  const noteMedia = d => walkDoc(d, n => { const a = n.attrs || {}; if(n.type === 'embed' && (a.objectType === 'image' || a.objectType === 'video')){ const mc = mediaCards[a.objectId]; if(mc) media[a.objectId] = {title: mc.title, type: mc.type, fileId: mc.fileId, link: mc.link}; else if(files[a.objectId]) media[a.objectId] = {title: files[a.objectId].name, type: a.objectType, fileId: a.objectId}; } });

  const outCards = {};
  Object.values(cards).forEach(c => { const d = docs[c.id]; scan(d, c.title); noteMedia(d);
    outCards[c.id] = {id: c.id, title: c.title || '', doc: d, text: plainOf(d).slice(0, 20000), created: c.createdTime, edited: c.lastEditedTime,
      boards: [], links: [...refsIn(d)].filter(r => cards[r] && r !== c.id).sort(), backlinks: [], tags: cardTags[c.id] || [], props: cardProps[c.id] || []}; });
  Object.values(outCards).forEach(oc => oc.links.forEach(r => { if(outCards[r] && !outCards[r].backlinks.includes(oc.id)) outCards[r].backlinks.push(oc.id); }));

  const outBoards = {}; const issues = {}; const bump = k => issues[k] = (issues[k] || 0) + 1;
  Object.values(boards).forEach(b => { const objs = [], ids = new Set();
    (bobj[b.id] || []).forEach(([kind, o]) => {
      const base = {id: o.id, type: kind, x: +o.x || 0, y: +o.y || 0, w: +o.width || null, h: +o.height || null, color: o.color};
      if(kind === 'card'){ if(!outCards[o.cardId]){ bump('白板上的卡片實例指向已刪除的卡片'); return; } base.ref = o.cardId;
        if(o.isFolded){ base.folded = true; base.fh = (+o.foldedHeight > 0) ? +o.foldedHeight : 62; }
        if(!outCards[o.cardId].boards.includes(b.id)) outCards[o.cardId].boards.push(b.id); }
      else if(kind === 'section') base.title = o.title || '';
      else if(kind === 'text'){ base.doc = parse(o.content); scan(base.doc); }
      else if(kind === 'image'){ base.src = resolve(o.fileId, b.name, o.type || 'image'); base.name = (files[o.fileId] || {}).name; base.mtype = o.type; if(!base.src) base.missing = base.name || o.fileId; }
      else if(kind === 'board'){ base.ref = o.whiteboardId; if(!boards[base.ref]){ bump('嵌入的子白板已刪除'); return; } }
      else if(kind === 'chat'){ base.msgs = (chatElMsgs[o.id] || []).slice().sort((p, q) => String(p.createdTime).localeCompare(String(q.createdTime))).map(m => ({doc: parse(m.content), model: m.aiModelDisplayName, time: m.createdTime})); base.msgs.forEach(m => scan(m.doc)); }
      objs.push(base); ids.add(o.id); });
    const edges = [];
    L('connections').forEach(e => { if(!alive(e) || e.whiteboardId !== b.id) return; if(!ids.has(e.beginId) || !ids.has(e.endId)){ bump('連線的端點物件不在白板上'); return; }
      edges.push({id: e.id, from: e.beginId, to: e.endId, shape: e.type || 'elbow', color: e.color, style: e.lineStyle, width: e.lineThickness, fromSide: e.beginPos, toSide: e.endPos,
        startArrow: (e.beginStyle || 'none') !== 'none', endArrow: (e.endStyle || 'none') !== 'none', points: (e.controlPoints || []).filter(p => p && typeof p === 'object').map(p => ({x: p.x, y: p.y, dir: p.direction})), label: plainOf(parse(e.description)) || null}); });
    outBoards[b.id] = {id: b.id, name: b.name || '未命名白板', objects: objs, edges, parents: (parents[b.id] || []).filter(p => boards[p]), children: (children[b.id] || []).filter(c => boards[c]), created: b.createdTime, edited: b.lastEditedTime}; });

  const ordered = sortTriples(mapRoots).filter(c => outBoards[c] && !outBoards[c].parents.length);
  const rest = Object.keys(outBoards).filter(b => !outBoards[b].parents.length && !ordered.includes(b)).sort((p, q) => outBoards[p].name.localeCompare(outBoards[q].name));
  const roots = [...new Set([...ordered, ...rest])];
  const cnt = k => Object.values(outBoards).reduce((s, b) => s + b.objects.filter(o => o.type === k).length, 0);
  const assetsFound = Object.values(assetMap).filter(Boolean).length;
  const counts = [['白板', Object.keys(boards).length, Object.keys(outBoards).length], ['卡片（卡片庫）', Object.keys(cards).length, Object.keys(outCards).length],
    ['白板上的卡片', cnt('card'), cnt('card')], ['Section 區塊', cnt('section'), cnt('section')], ['連線', L('connections').filter(e => alive(e) && boards[e.whiteboardId]).length, Object.values(outBoards).reduce((s, b) => s + b.edges.length, 0)],
    ['圖片／影片／附件檔', Object.keys(assetMap).length, assetsFound]].map(([label, source, output]) => ({label, source, output, ok: source === output}));
  const issueList = [];
  const miss = Object.values(missing);
  if(miss.length) issueList.push('備份中沒有附上的檔案 ' + miss.length + ' 個' + (assetsFound === 0 ? '（這份匯出沒有勾選 Include files and images）' : '') + '：' + miss.slice(0, 30).map(m => m.name).join('、') + (miss.length > 30 ? '…' : ''));
  Object.entries(issues).forEach(([k, n]) => issueList.push(k + '：' + n + '（已略過）'));
  const ws = L('workspaces')[0] || {};
  const home = roots.find(r => /學習地圖/.test(outBoards[r].name)) || roots[0] || null;
  return {data: {meta: {title: (ws.name || 'Heptabase') + ' 離線白板', workspace: ws.name, source: 'Heptabase 備份（直接讀取 ZIP）', exportedAt: null, builtAt: new Date().toISOString(), heptabaseVersion: A.VERSION, generator: 'Heptabase Offline Viewer 1.0（瀏覽器內轉換）', home},
    boards: outBoards, roots, cards: outCards, media, assets: {}, missing,
    report: {counts, issues: issueList, notes: [(trashedCards || trashedBoards) ? '垃圾桶中的 ' + trashedCards + ' 張卡片、' + trashedBoards + ' 張白板依原樣排除' : ''].filter(Boolean), nodeTypes, markTypes}}, assetEnt};
}

function showDrop(on, msg){
  const d = $('#drop'); d.classList.toggle('show', !!on);
  if(msg != null) $('#drop-msg').innerHTML = msg;
  $('#drop-close').hidden = !Object.keys(D.boards).length;
}
function dropProgress(p, text){ $('#drop').classList.toggle('busy', p != null); $('#drop .bar i').style.width = Math.round((p || 0) * 100) + '%'; if(text) $('#drop-msg').textContent = text; }

async function loadZip(file){
  try{
    showDrop(true); dropProgress(0.02, '讀取 ZIP 目錄…');
    const ents = await readZipDir(file);
    const ad = ents.filter(e => /(^|\/)all-data\.json$/i.test(e.name)).sort((a, b) => b.usize - a.usize)[0];
    if(!ad) throw new Error('ZIP 裡找不到 All-Data.json。請用 Heptabase 的 Settings → Backup → Export now 匯出。');
    dropProgress(0.1, '解析 All-Data.json…');
    const A = JSON.parse(await (await entryBlob(file, ad)).text());
    dropProgress(0.3, '重建白板與卡片…');
    const {data, assetEnt} = normalizeBackup(A, ents);
    const ids = Object.keys(assetEnt); const urls = {};
    for(let i = 0; i < ids.length; i++){
      const e = assetEnt[ids[i]]; urls[ids[i]] = URL.createObjectURL(await entryBlob(file, e, mimeOf(e.name)));
      if(i % 20 === 0) dropProgress(0.3 + 0.65 * i / Math.max(1, ids.length), '載入圖片與附件 ' + i + '／' + ids.length + '…');
    }
    data.assets = urls;
    LIVE = {file, assetEnt, name: file.name};
    setData(data); location.hash = ''; dropProgress(null); showDrop(false); boot();
    const miss = Object.keys(data.missing).length;
    toast('已載入 ' + Object.keys(data.boards).length + ' 張白板、' + Object.keys(data.cards).length + ' 張卡片、' + ids.length + ' 個檔案' + (miss ? '；' + miss + ' 個檔案不在備份裡（詳見轉換報告）' : '') + '。');
  }catch(err){
    dropProgress(null); showDrop(true, '⚠︎ ' + esc(err.message || String(err)));
  }
}
function toast(t){ const h = $('#hint'); h.textContent = t; h.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => h.classList.remove('show'), 6500); }

/* save the currently loaded backup as a self-contained offline folder (Chrome / Edge) */
async function saveFolder(){
  if(!LIVE) return;
  if(!window.showDirectoryPicker){ toast('這個瀏覽器不支援直接寫入資料夾，請改用 Chrome 或 Edge。'); return; }
  let root;
  try{ root = await window.showDirectoryPicker({mode: 'readwrite', id: 'heptabase-offline'}); }catch(e){ return; }
  try{
    showDrop(true); dropProgress(0.01, '建立資料夾…');
    const stamp = new Date().toISOString().slice(0, 10);
    const out = await root.getDirectoryHandle(((D.meta.workspace || 'Heptabase') + ' 離線白板 ' + stamp).replace(/[\\/:*?"<>|]/g, '-'), {create: true});
    const ad = await out.getDirectoryHandle('assets', {create: true});
    const paths = {}, done = new Map(); const ids = Object.keys(LIVE.assetEnt);
    const h8 = s => { let h = 2166136261; for(const ch of s){ h ^= ch.codePointAt(0); h = Math.imul(h, 16777619) >>> 0; } return h.toString(16).padStart(8, '0'); };
    for(let i = 0; i < ids.length; i++){
      const e = LIVE.assetEnt[ids[i]];
      if(!done.has(e.name)){
        const base = e.name.split('/').pop(); const dot = base.lastIndexOf('.');
        const nm = h8(e.name) + '-' + (dot > 0 ? base.slice(0, dot) : base).normalize('NFKC').replace(/[\\/:*?"<>|#%&{}$!'@+`=\s]+/g, '-').slice(0, 40) + (dot > 0 ? base.slice(dot).toLowerCase() : '');
        const fh = await ad.getFileHandle(nm, {create: true}); const w = await fh.createWritable(); await w.write(await entryBlob(LIVE.file, e, mimeOf(e.name))); await w.close();
        done.set(e.name, 'assets/' + nm);
      }
      paths[ids[i]] = done.get(e.name);
      if(i % 10 === 0) dropProgress(0.05 + 0.85 * i / Math.max(1, ids.length), '寫入檔案 ' + i + '／' + ids.length + '…');
    }
    const data = Object.assign({}, D, {assets: paths, meta: Object.assign({}, D.meta, {source: LIVE.name, generator: 'Heptabase Offline Viewer 1.0'})});
    const wr = async (name, text) => { const fh = await out.getFileHandle(name, {create: true}); const w = await fh.createWritable(); await w.write(new Blob([text], {type: 'text/plain;charset=utf-8'})); await w.close(); };
    dropProgress(0.93, '寫入 data.js…');
    await wr('data.js', 'window.HEPTA=' + JSON.stringify(data) + ';\n');
    const html = PRISTINE.replace(/<script>window\.HEPTA=[\s\S]*?<\/script>/, '<script src="data.js"><\/script>').replace(/<html([^>]*) data-theme="[^"]*"/, '<html$1 data-theme="' + (document.documentElement.getAttribute('data-theme') || 'dark') + '"');
    await wr('index.html', html.includes('src="data.js"') ? html : html.replace('</body>', '<script src="data.js"><\/script></body>'));
    dropProgress(null); showDrop(false);
    toast('完成：已寫入 index.html、data.js 與 ' + done.size + ' 個檔案。之後直接雙擊那個資料夾裡的 index.html 就能開。');
  }catch(err){ dropProgress(null); showDrop(true, '⚠︎ 寫入失敗：' + esc(err.message || String(err))); }
}

/* wiring */
(function(){
  const input = $('#zipinput');
  input.addEventListener('change', () => { if(input.files[0]) loadZip(input.files[0]); input.value = ''; });
  $('#sb-open').addEventListener('click', () => input.click());
  $('#drop-pick').addEventListener('click', () => input.click());
  $('#drop-close').addEventListener('click', () => showDrop(false));
  $('#sb-save').addEventListener('click', saveFolder);
  let depth = 0;
  window.addEventListener('dragenter', e => { if([...(e.dataTransfer && e.dataTransfer.types || [])].includes('Files')){ depth++; showDrop(true); } });
  window.addEventListener('dragleave', () => { depth = Math.max(0, depth - 1); if(!depth && Object.keys(D.boards).length && !$('#drop').classList.contains('busy')) showDrop(false); });
  window.addEventListener('dragover', e => e.preventDefault());
  window.addEventListener('drop', e => { e.preventDefault(); depth = 0; const f = [...(e.dataTransfer.files || [])].find(f => /\.zip$/i.test(f.name)); if(f) loadZip(f); else showDrop(true, '請拖入 Heptabase 匯出的 .zip 檔'); });
})();
