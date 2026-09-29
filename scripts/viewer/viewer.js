/* Heptabase Offline Viewer — runtime (no dependencies, works from file://) */
(function(){
'use strict';
const PRISTINE = '<!doctype html>\n' + document.documentElement.outerHTML;   // for "save as offline folder"
const EMPTY = {meta:{title:'Heptabase 離線檢視器'},boards:{},roots:[],cards:{},assets:{},missing:{},media:{},report:{}};
let D = window.HEPTA || EMPTY;

/* ------------------------------------------------------------------ utils */
const $ = (s,r=document)=>r.querySelector(s);
const $$ = (s,r=document)=>[...r.querySelectorAll(s)];
const esc = s => String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const store={get(k){try{return localStorage.getItem('hv:'+k)}catch(e){return null}},set(k,v){try{localStorage.setItem('hv:'+k,v)}catch(e){}}};
const fmtDate = t => { if(!t) return ''; const d=new Date(t); if(isNaN(d)) return ''; return d.getFullYear()+'/'+String(d.getMonth()+1).padStart(2,'0')+'/'+String(d.getDate()).padStart(2,'0'); };
const ICON = {
  board:'<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M3 5.5 7.5 3.5l5 2 4.5-2v11l-4.5 2-5-2L3 16.5z"/><path d="M7.5 3.5v11M12.5 5.5v11"/></svg>',
  card:'<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="4" y="3" width="12" height="14" rx="2"/><path d="M7 7h6M7 10h6M7 13h4"/></svg>',
  chev:'<svg viewBox="0 0 12 12" fill="currentColor"><path d="M4 2.5 8 6l-4 3.5z"/></svg>',
};

/* -------------------------------------------------------------- colours */
/* Heptabase stores colours as names; map them per theme. Unknown values that
   look like CSS colours are used as-is. */
const PALETTE = {
  // name: [light card bg, dark card bg, light ink, dark ink, text colour light, text colour dark, highlight light, highlight dark]
  red:    ['#fde8e7','#4a2523','#1f1f1f','#f1dedd','#d4412f','#ff7b6b','#ffd9d4','#6b2b25'],
  orange: ['#fdeedd','#4c3320','#1f1f1f','#f3e4d6','#d06a12','#ffa45c','#ffe3c6','#6e4420'],
  yellow: ['#fdf6d8','#4a4222','#1f1f1f','#f2ecd2','#a8860a','#f2cc4b','#fff1a8','#5c5213'],
  green:  ['#e3f4e6','#23402b','#1f1f1f','#dcece0','#2e8a4a','#6fd08f','#d3f2da','#244d31'],
  blue:   ['#e2eefd','#1d3a5c','#1f1f1f','#dde8f6','#2a6fd6','#78adff','#d3e5ff','#1e3f6b'],
  purple: ['#efe6fb','#3a2a55','#1f1f1f','#e8def6','#7c4dd6','#b596ff','#e6d9ff','#44306a'],
  pink:   ['#fde6f1','#4d2438','#1f1f1f','#f4dde8','#c93d85','#ff86c0','#ffd6ea','#6a2a4a'],
  gray:   ['#eeeeec','#333333','#1f1f1f','#e5e5e3','#6b6b67','#a8a8a4','#e6e6e3','#444444'],
  brown:  ['#f1e8e1','#3f3027','#1f1f1f','#ebe0d8','#8a5a3c','#c9977a','#eadbd0','#4f3a2e'],
  teal:   ['#dff4f2','#1f403d','#1f1f1f','#d8ecea','#1d8a80','#5fd0c5','#cff0ec','#1f4f4a'],
};
PALETTE.black = ['#2b2b2b','#0e0e0e','#f2f2f2','#e8e8e6','#1f1f1f','#6a6a66','#dcdcd8','#3a3a3a'];
const ALIAS = {grey:'gray',violet:'purple',cyan:'teal',default:null,none:null,'':null,white:null};
function normColor(c){
  if(c==null) return null;
  if(typeof c==='object') c = c.name||c.value||c.color||null;
  if(c==null) return null;
  const s=String(c).trim(); const k=s.toLowerCase().replace(/^(color[-_]?|bg[-_]?)/,'').replace(/[-_]?(light|dark|background|bg)$/,'');
  if(k in ALIAS) return ALIAS[k];
  if(PALETTE[k]) return k;
  if(/^(#|rgb|hsl)/i.test(s)) return s;
  return null;
}
function isDark(){return document.documentElement.getAttribute('data-theme')==='dark'}
function cardColors(c){ const n=normColor(c); if(!n) return null; if(PALETTE[n]){const p=PALETTE[n],d=isDark();return {bg:d?p[1]:p[0],ink:d?p[3]:p[2],bd:d?p[1]:p[0]};} return {bg:n,ink:null,bd:n}; }
function textColor(c){ const n=normColor(c); if(!n) return null; if(PALETTE[n]) return isDark()?PALETTE[n][5]:PALETTE[n][4]; return n; }
function hlColor(c){ const n=normColor(c)||'yellow'; if(PALETTE[n]) return isDark()?PALETTE[n][7]:PALETTE[n][6]; return n; }
function edgeColor(c){ const n=normColor(c); if(!n) return null; if(n==='black') return isDark()?'#5c5c58':'#1f1f1f'; if(PALETTE[n]) return isDark()?PALETTE[n][5]:PALETTE[n][4]; return n; }

/* ------------------------------------------------------ asset resolving */
let ASSETS = D.assets||{};
let MISSING = D.missing||{};
function fileUrl(a){ return (a.fileId && ASSETS[a.fileId]) || assetUrl(a.src||a.url) ; }
function missingName(a){ const m=a.fileId&&MISSING[a.fileId]; return (m&&m.name) || a.src || a.url || a.fileId; }
function assetUrl(src){
  if(!src) return null;
  if(ASSETS[src]) return ASSETS[src];
  const clean = String(src).split('?')[0];
  if(ASSETS[clean]) return ASSETS[clean];
  const base = decodeURIComponent(clean.split('/').pop()||'');
  if(ASSETS[base]) return ASSETS[base];
  if(/^(data:|blob:)/.test(src)) return src;
  if(!/^[a-z]+:\/\//i.test(src)) return src; // already relative
  return null; // remote and not archived -> treat as missing (offline mode)
}

/* ------------------------------------------------ ProseMirror renderer */
const LIST_ITEM = /^(bullet_list_item|bulletListItem|numbered_list_item|ordered_list_item|orderedListItem|todo_list_item|task_list_item|check_list_item|taskItem|toggle_list_item|toggleListItem)$/;
function listKind(t){ if(/bullet/i.test(t)) return 'ul'; if(/numbered|ordered/i.test(t)) return 'ol'; if(/todo|task|check/i.test(t)) return 'todo'; if(/toggle/i.test(t)) return 'toggle'; return 'ul'; }
const unsupportedSeen = new Set();

function renderDoc(doc, opts){
  opts = opts||{};
  if(!doc) return '';
  if(typeof doc==='string'){ try{ doc=JSON.parse(doc);}catch(e){ return '<p>'+esc(doc).replace(/\n/g,'<br>')+'</p>'; } }
  let nodes = doc.type==='doc' ? (doc.content||[]) : [doc];
  if(opts.skipTitle && nodes.length && /heading|title/.test(nodes[0].type) && plain(nodes[0]).trim()===String(opts.skipTitle).trim()) nodes = nodes.slice(1);
  return renderBlocks(nodes, opts);
}
function plain(n){ if(!n) return ''; if(n.type==='text') return n.text||''; return (n.content||[]).map(plain).join(n.type==='paragraph'?'':''); }

/* groups consecutive flat list items into proper lists */
function renderBlocks(nodes, opts){
  let out=''; let i=0;
  while(i<nodes.length){
    const n=nodes[i];
    if(n && LIST_ITEM.test(n.type)){
      const kind=listKind(n.type); const group=[];
      while(i<nodes.length && nodes[i] && LIST_ITEM.test(nodes[i].type) && listKind(nodes[i].type)===kind){ group.push(nodes[i]); i++; }
      out += renderListGroup(kind, group, opts);
      continue;
    }
    out += renderNode(n, opts); i++;
  }
  return out;
}
function renderListGroup(kind, items, opts){
  if(kind==='toggle') return items.map(it=>renderToggle(it,opts)).join('');
  if(kind==='todo') return '<ul class="todo">'+items.map(it=>{const done=!!(it.attrs&&(it.attrs.checked||it.attrs.done||it.attrs.isChecked)); return '<li class="'+(done?'done':'')+'"><input type="checkbox" disabled'+(done?' checked':'')+'><div>'+renderBlocks(it.content||[],opts)+'</div></li>';}).join('')+'</ul>';
  const tag = kind==='ol'?'ol':'ul';
  const start = kind==='ol' && items[0].attrs && (items[0].attrs.order||items[0].attrs.start||items[0].attrs.number);
  return '<'+tag+(start&&start!==1?' start="'+(+start)+'"':'')+'>'+items.map(it=>{
    const c=it.content||[];
    // Heptabase lets any list item be folded: first block stays visible, nested blocks collapse
    if(it.attrs&&it.attrs.folded&&c.length>1) return '<li><details><summary>'+renderNode(c[0],opts)+'</summary><div class="tg-body">'+renderBlocks(c.slice(1),opts)+'</div></details></li>';
    return '<li>'+renderBlocks(c,opts)+'</li>';
  }).join('')+'</'+tag+'>';
}
function renderToggle(it, opts){
  const c = it.content||[]; const head=c[0]; const rest=c.slice(1);
  const open = !(it.attrs && (it.attrs.folded||it.attrs.collapsed||it.attrs.isFolded));
  return '<details'+(open?' open':'')+'><summary>'+(head?renderNode(head,opts):'')+'</summary><div class="tg-body">'+renderBlocks(rest,opts)+'</div></details>';
}
function alignStyle(a){ const t=a&&(a.textAlign||a.align||a.alignment); return t&&t!=='left'?' style="text-align:'+esc(t)+'"':''; }

function renderNode(n, opts){
  if(!n) return '';
  const a=n.attrs||{}; const kids=()=>renderBlocks(n.content||[],opts); const inl=()=>(n.content||[]).map(x=>renderNode(x,opts)).join('');
  switch(n.type){
    case 'doc': return kids();
    case 'text': return renderText(n);
    case 'paragraph': return '<p'+alignStyle(a)+'>'+inl()+'</p>';
    case 'title':
    case 'heading': { const l=clamp(+(a.level||1),1,6); return '<h'+l+alignStyle(a)+'>'+inl()+'</h'+l+'>'; }
    case 'hard_break': case 'hardBreak': case 'br': return '<br>';
    case 'bullet_list': case 'bulletList': return '<ul>'+kids()+'</ul>';
    case 'ordered_list': case 'orderedList': case 'numbered_list': { const s=+(a.order||a.start||1); return '<ol'+(s!==1?' start="'+s+'"':'')+'>'+kids()+'</ol>'; }
    case 'task_list': case 'taskList': case 'todo_list': return '<ul class="todo">'+(n.content||[]).map(it=>{const done=!!(it.attrs&&(it.attrs.checked||it.attrs.done));return '<li class="'+(done?'done':'')+'"><input type="checkbox" disabled'+(done?' checked':'')+'><div>'+renderBlocks(it.content||[],opts)+'</div></li>';}).join('')+'</ul>';
    case 'list_item': case 'listItem': return '<li>'+kids()+'</li>';
    case 'blockquote': case 'quote': return '<blockquote>'+kids()+'</blockquote>';
    case 'callout': return '<blockquote style="border-left-color:'+esc(textColor(a.color)||'var(--accent)')+'">'+(a.emoji?esc(a.emoji)+' ':'')+kids()+'</blockquote>';
    case 'code_block': case 'codeBlock': { const lang=(a.params||a.language||'').replace(/!/g,''); return '<pre'+(lang?' data-lang="'+esc(lang)+'"':'')+'><code>'+esc(plain(n))+'</code></pre>'; }
    case 'horizontal_rule': case 'horizontalRule': case 'divider': return '<hr>';
    case 'image': return renderImage(a);
    case 'video': return renderVideo(a);
    case 'audio': { const u=fileUrl(a); return u?'<audio controls preload="none" src="'+esc(u)+'"></audio>':missing('音訊',missingName(a)); }
    case 'file': case 'attachment': { const u=fileUrl(a); const name=a.name||a.fileName||a.title||missingName(a)||'附件'; return u?'<a class="file-att" href="'+esc(u)+'" download>📎 '+esc(name)+(a.size?' <small>'+esc(humanSize(a.size))+'</small>':'')+'</a>':missing('附件',name); }
    case 'embed': {
      const ot=a.objectType, oid=a.objectId;
      if(ot==='note'||ot==='card') return renderCardEmbed(oid, opts);
      if(ot==='whiteboard'){ const b=D.boards[oid]; return '<p><a class="card-ref" data-board="'+esc(b?b.id:'')+'">▦ '+esc(b?b.name:'白板')+'</a></p>'; }
      const md=(D.media||{})[oid];
      if(md && (ot==='image'||ot==='video')){
        const u=md.fileId&&ASSETS[md.fileId];
        if(u) return ot==='image'?renderImage({fileId:md.fileId,width:a.width,alignment:a.alignment,alt:md.title}):'<figure class="img-wrap al-'+esc(a.alignment||'center')+'"><video controls preload="metadata" src="'+esc(u)+'" style="width:'+esc(sizeVal(a.width)||'100%')+'"></video>'+(md.title?'<figcaption>'+esc(md.title)+'</figcaption>':'')+'</figure>';
        if(md.link) return linkCard(md.link, md.title);
        return missing(ot==='image'?'圖片':'影片', md.title);
      }
      if(a.src||a.url||a.href) return linkCard(a.src||a.url||a.href, a.title);
      return missing('嵌入物件（'+(ot||'未知')+'）', oid);
    }
    case 'iframe': case 'web_embed': case 'bookmark': return linkCard(a.src||a.url||a.href, a.title);
    case 'table': return '<table><tbody>'+kids()+'</tbody></table>';
    case 'table_row': case 'tableRow': return '<tr>'+kids()+'</tr>';
    case 'table_cell': case 'tableCell': return '<td'+span(a)+'>'+kids()+'</td>';
    case 'table_header': case 'tableHeader': return '<th'+span(a)+'>'+kids()+'</th>';
    case 'math_inline': case 'inline_math': case 'mathInline': return '<span class="math">'+esc(a.latex||a.content||plain(n))+'</span>';
    case 'math_display': case 'math_block': case 'block_math': case 'mathBlock': case 'math': return '<span class="math block">'+esc(a.latex||a.content||plain(n))+'</span>';
    case 'card': case 'card_embed': case 'cardEmbed': case 'embedded_card': return renderCardEmbed(a.cardId||a.id, opts);
    case 'mention': {
      if(a.objectType==='whiteboard'){ const b=D.boards[a.objectId]; return '<a class="card-ref" data-board="'+esc(b?b.id:'')+'">▦ '+esc(b?b.name:'白板')+'</a>'; }
      return renderCardLink(a.objectId||a.cardId||a.id, a.title||a.label);
    }
    case 'card_mention': case 'cardMention': case 'card_link': case 'card_ref': return renderCardLink(a.cardId||a.objectId||a.id, a.title||a.label);
    case 'whiteboard_mention': case 'whiteboard': case 'whiteboard_embed': { const b=D.boards[a.whiteboardId||a.id||a.objectId]; return '<a class="card-ref" data-board="'+esc(b?b.id:'')+'">▦ '+esc(b?b.name:(a.title||'白板'))+'</a>'; }
    case 'date': case 'date_mention': return '<span class="card-ref">📅 '+esc(a.date||a.value||plain(n))+'</span>';
    case 'emoji': return esc(a.emoji||a.native||plain(n));
    default: {
      unsupportedSeen.add(n.type);
      const inner = n.content ? (isInlineList(n.content)?inl():kids()) : (n.text?esc(n.text):'');
      if(opts.strict===false) return inner;
      return inner ? '<div data-unknown="'+esc(n.type)+'">'+inner+'</div>' : '<div class="unsupported"><b>未支援的區塊</b>：'+esc(n.type)+'（原始資料已保留在 data.js）</div>';
    }
  }
}
function isInlineList(c){ return c.every(x=>x && (x.type==='text'||/mention|hard_?break|emoji|math_inline|date/i.test(x.type))); }
function span(a){ let s=''; if(a.colspan>1) s+=' colspan="'+a.colspan+'"'; if(a.rowspan>1) s+=' rowspan="'+a.rowspan+'"';
  let st=''; if(a.background||a.backgroundColor){ const n=normColor(a.background||a.backgroundColor); if(n) st+='background:'+hlColor(n)+';'; }
  if(a.textColor){ const c=textColor(a.textColor); if(c) st+='color:'+c+';'; }
  const cw=Array.isArray(a.colwidth)&&a.colwidth[0]; if(cw) st+='width:'+(+cw)+'px;';
  if(st) s+=' style="'+esc(st)+'"'; return s; }
function linkCard(u, title){ if(!u) return ''; let host=''; try{ host=new URL(u).hostname.replace(/^www\./,''); }catch(e){}
  const yt=/youtube\.com|youtu\.be|vimeo\.com/.test(host);
  return '<p><a class="file-att" href="'+esc(u)+'" target="_blank" rel="noopener">'+(yt?'▶':'🔗')+' '+esc(title||u)+(host?' <small>'+esc(host)+(yt?'・需連網播放':'')+'</small>':'')+'</a></p>'; }
function renderVideo(a){
  const u=a.fileId&&ASSETS[a.fileId];
  if(u) return '<figure class="img-wrap al-'+esc(a.alignment||'center')+'"><video controls preload="metadata" src="'+esc(u)+'" style="width:'+esc(sizeVal(a.width)||'100%')+'"></video></figure>';
  if(a.url){
    // keep Heptabase's 16:9 player footprint so card layout matches; playback needs the internet
    let host=''; try{ host=new URL(a.url).hostname.replace(/^www\./,''); }catch(e){}
    return '<figure class="img-wrap al-'+esc(a.alignment||'center')+'"><a class="vid-embed" href="'+esc(a.url)+'" target="_blank" rel="noopener" style="width:'+esc(sizeVal(a.width)||'100%')+'"><span class="play"></span><span class="vt">'+esc(host||'線上影片')+'・需連網播放</span></a></figure>';
  }
  return missing('影片', missingName(a));
}
function sizeVal(w){ if(w==null||w==='') return null; if(typeof w==='number') return w<=1?(w*100)+'%':w+'px'; return String(w); }
function humanSize(b){ b=+b; if(!b) return ''; const u=['B','KB','MB','GB']; let i=0; while(b>=1024&&i<3){b/=1024;i++} return b.toFixed(i?1:0)+' '+u[i]; }
function missing(kind, src){ return '<div class="missing">⚠︎ '+esc(kind)+'未隨備份附上'+(src?'<br><small>'+esc(String(src).split('/').pop())+'</small>':'')+'</div>'; }
function renderImage(a){
  const u=fileUrl(a);
  if(!u) return missing('圖片',missingName(a));
  const w=sizeVal(a.width); const al=(a.alignment||a.align||'').toLowerCase();
  const ar=(+a.originalWidth>0&&+a.originalHeight>0)?'aspect-ratio:'+(+a.originalWidth)+'/'+(+a.originalHeight)+';':'';
  return '<figure class="img-wrap'+(al?' al-'+esc(al):'')+'"><img loading="lazy" decoding="async" src="'+esc(u)+'" alt="'+esc(a.alt||'')+'" style="'+(w?'width:'+esc(w)+';':'')+ar+'">'+(a.caption?'<figcaption>'+esc(a.caption)+'</figcaption>':'')+'</figure>';
}
function renderCardLink(id, fallback){ const c=D.cards[id]; return '<a class="card-ref" data-card="'+esc(id||'')+'">'+esc(c?(c.title||'未命名卡片'):(fallback||'（卡片不在匯出範圍）'))+'</a>'; }
function renderCardEmbed(id, opts){
  const c=D.cards[id];
  if(!c) return '<div class="missing">⚠︎ 內嵌卡片不在匯出範圍</div>';
  if((opts.depth||0)>=1) return '<p>'+renderCardLink(id)+'</p>';
  return '<div class="embed-card" data-card="'+esc(id)+'"><div class="et">'+ICON.card.replace('<svg','<svg style="width:14px;height:14px;vertical-align:-2px;margin-right:4px"')+esc(c.title||'未命名卡片')+'</div><div class="es">'+esc((c.text||'').slice(0,220))+'</div></div>';
}
function renderText(n){
  let h = esc(n.text||'');
  const marks = (n.marks||[]).slice().sort((x,y)=>(x.type==='link')-(y.type==='link'));
  for(const m of marks){
    const a=m.attrs||{};
    switch(m.type){
      case 'bold': case 'strong': h='<strong>'+h+'</strong>'; break;
      case 'italic': case 'em': h='<em>'+h+'</em>'; break;
      case 'underline': h='<u>'+h+'</u>'; break;
      case 'strike': case 'strikethrough': case 's': h='<s>'+h+'</s>'; break;
      case 'code': h='<code>'+h+'</code>'; break;
      case 'superscript': case 'sup': h='<sup>'+h+'</sup>'; break;
      case 'subscript': case 'sub': h='<sub>'+h+'</sub>'; break;
      case 'link': { const href=a.href||a.url||''; const cm=/^heptabase:|card:\/\//.test(href)?href.match(/[0-9a-f-]{36}/):null; if(cm&&D.cards[cm[0]]) h='<a class="card-ref" data-card="'+cm[0]+'">'+h+'</a>'; else h='<a href="'+esc(href)+'" target="_blank" rel="noopener">'+h+'</a>'; break; }
      case 'color': {
        // Heptabase: {type:'color', attrs:{type:'text'|'background', color:'green'}}
        if(a.type==='background'){ h='<mark style="background:'+esc(hlColor(a.color))+'">'+h+'</mark>'; }
        else { const c=textColor(a.color||a.value); if(c) h='<span style="color:'+esc(c)+'">'+h+'</span>'; }
        break; }
      case 'textColor': case 'text_color': case 'font_color': { const c=textColor(a.color||a.value); if(c) h='<span style="color:'+esc(c)+'">'+h+'</span>'; break; }
      case 'highlight': case 'background': case 'backgroundColor': case 'background_color': case 'mark': h='<mark style="background:'+esc(hlColor(a.color||a.value||a.backgroundColor))+'">'+h+'</mark>'; break;
      case 'textStyle': { let st=''; if(a.color){const c=textColor(a.color); if(c) st+='color:'+c+';';} if(a.backgroundColor) st+='background:'+hlColor(a.backgroundColor)+';'; if(a.fontSize) st+='font-size:'+a.fontSize+';'; if(st) h='<span style="'+esc(st)+'">'+h+'</span>'; break; }
      default: unsupportedSeen.add('mark:'+m.type);
    }
  }
  return h;
}

/* ------------------------------------------------------------ state */
const S = { board:null, card:null, s:1, tx:0, ty:0, mounted:new Map(), rects:new Map(), els:new Map(), lodOn:store.get('lod')==='1' };
const vp = $('#viewport'), world=$('#world'), objLayer=$('#objects'), edgeLayer=$('#edges');

/* ------------------------------------------------------------ theme */
function applyTheme(t){ document.documentElement.setAttribute('data-theme',t); store.set('theme',t); if(S.board) renderBoard(S.board.id,{keepView:true}); if(S.card) openCard(S.card,{noNav:true}); drawDots(); }
(function initTheme(){ const saved=store.get('theme'); const pref = saved || (D.meta&&D.meta.theme) || (window.matchMedia&&matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'); document.documentElement.setAttribute('data-theme',pref); })();

/* ------------------------------------------------------------ sidebar */
function boardStats(b){ const cards=b.objects.filter(o=>o.type==='card').length; const boards=b.objects.filter(o=>o.type==='board').length; return {cards,boards}; }
function buildTree(){
  const box=$('#tree'); box.innerHTML='';
  const seen=new Set();
  const make=(id,depth)=>{
    const b=D.boards[id]; if(!b) return null;
    const wrap=document.createElement('div');
    const kids=(b.children||[]).filter(k=>D.boards[k]&&!seen.has(k+'@'+id));
    const row=document.createElement('div'); row.className='tree-item'; row.dataset.board=id;
    row.innerHTML='<span class="tw">'+(kids.length?ICON.chev:'')+'</span><span class="ico">'+ICON.board+'</span><span class="lbl" title="'+esc(b.name)+'">'+esc(b.name||'未命名白板')+'</span><span class="cnt">'+boardStats(b).cards+'</span>';
    wrap.appendChild(row);
    if(kids.length && depth<8){
      const ch=document.createElement('div'); ch.className='tree-children'; ch.hidden=true;
      kids.forEach(k=>{seen.add(k+'@'+id); const n=make(k,depth+1); if(n) ch.appendChild(n);});
      wrap.appendChild(ch);
      row.querySelector('.tw').addEventListener('click',e=>{e.stopPropagation(); ch.hidden=!ch.hidden; row.classList.toggle('open',!ch.hidden);});
    }
    row.addEventListener('click',()=>{ go({board:id}); closeSidebarMobile(); });
    return wrap;
  };
  (D.roots||Object.keys(D.boards)).forEach(id=>{ const n=make(id,0); if(n) box.appendChild(n); });
  if(!box.children.length) box.innerHTML='<div class="empty">這份匯出沒有白板。</div>';
}
function markTree(){
  $$('#tree .tree-item').forEach(r=>r.classList.toggle('active', S.board && r.dataset.board===S.board.id));
  // expand ancestors of active board
  const act=$('#tree .tree-item.active'); let p=act&&act.parentElement;
  while(p && p.id!=='tree'){ if(p.classList.contains('tree-children')){ p.hidden=false; const r=p.previousElementSibling; if(r) r.classList.add('open'); } p=p.parentElement; }
}
let CARD_LIST = Object.values(D.cards);
function libSorted(){
  const mode=$('#libsort').value;
  const arr=CARD_LIST.slice();
  if(mode==='title') arr.sort((a,b)=>(a.title||'').localeCompare(b.title||'','zh-Hant'));
  else if(mode==='created') arr.sort((a,b)=>String(b.created||'').localeCompare(String(a.created||'')));
  else arr.sort((a,b)=>String(b.edited||'').localeCompare(String(a.edited||'')));
  return arr;
}
function buildLibrary(){
  const box=$('#liblist');
  box.innerHTML = libSorted().map(c=>'<div class="lib-item" data-card="'+esc(c.id)+'"><div class="t">'+esc(c.title||'未命名卡片')+'</div><div class="s">'+esc((c.text||'').slice(0,120))+'</div><div class="m">'+fmtDate(c.edited)+' · '+(c.boards||[]).length+' 張白板</div></div>').join('') || '<div class="empty">沒有卡片。</div>';
  $('#libcount').textContent = CARD_LIST.length+' 張卡片';
}
function setTab(t){
  $$('.sb-tab').forEach(b=>b.setAttribute('aria-selected', String(b.dataset.tab===t)));
  $('#tree').hidden = t!=='boards'; $('#libpane').hidden = t!=='cards'; $('#results').hidden=true;
  store.set('tab',t);
}

/* ------------------------------------------------------------ search */
let IDX = [];
function buildIndex(){ IDX = CARD_LIST.map(c=>({c, t:(c.title||'').toLowerCase(), x:(c.text||'').toLowerCase()})); }
function search(q){
  const res=$('#results'); q=q.trim().toLowerCase();
  if(!q){ res.hidden=true; setTab(store.get('tab')||'boards'); return; }
  $('#tree').hidden=true; $('#libpane').hidden=true; res.hidden=false;
  const terms=q.split(/\s+/).filter(Boolean);
  const hits=[];
  for(const e of IDX){
    let score=0, ok=true;
    for(const t of terms){ const inT=e.t.includes(t), inX=e.x.includes(t); if(!inT&&!inX){ok=false;break;} score+=(inT?10:0)+(inX?1:0); }
    if(ok) hits.push({e,score});
  }
  hits.sort((a,b)=>b.score-a.score);
  const boards = Object.values(D.boards).filter(b=>terms.every(t=>(b.name||'').toLowerCase().includes(t)));
  let html='';
  if(boards.length) html+='<div class="lib-tools"><span>白板 '+boards.length+'</span></div>'+boards.map(b=>'<div class="tree-item" data-board="'+esc(b.id)+'"><span class="ico">'+ICON.board+'</span><span class="lbl">'+hl(b.name,terms)+'</span></div>').join('');
  html+='<div class="lib-tools"><span>卡片 '+hits.length+'</span></div>';
  html+=hits.slice(0,200).map(({e})=>'<div class="lib-item" data-card="'+esc(e.c.id)+'"><div class="t">'+hl(e.c.title||'未命名卡片',terms)+'</div><div class="s">'+snippet(e.c.text||'',terms)+'</div></div>').join('') || '<div class="empty">找不到符合的卡片。</div>';
  res.innerHTML=html;
}
function hl(s,terms){ let h=esc(s); for(const t of terms){ if(!t) continue; const re=new RegExp(esc(t).replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'gi'); h=h.replace(re,m=>'<mark>'+m+'</mark>'); } return h; }
function snippet(text,terms){ const low=text.toLowerCase(); let i=-1; for(const t of terms){ i=low.indexOf(t); if(i>=0) break; } const st=Math.max(0,i-30); return (st>0?'…':'')+hl(text.slice(st,st+140),terms); }

/* ------------------------------------------------------------ board */
function objRectFor(o){ const r=S.rects.get(o.id); return r||{x:o.x,y:o.y,w:o.w||320,h:o.h||200}; }
function boardBounds(b){
  let x1=Infinity,y1=Infinity,x2=-Infinity,y2=-Infinity;
  for(const o of b.objects){ const r=objRectFor(o); x1=Math.min(x1,r.x); y1=Math.min(y1,r.y-(o.type==='section'?60:0)); x2=Math.max(x2,r.x+r.w); y2=Math.max(y2,r.y+r.h); }
  if(!isFinite(x1)) return {x:0,y:0,w:800,h:600};
  return {x:x1,y:y1,w:x2-x1,h:y2-y1};
}
function renderBoard(id, o){
  o=o||{};
  const b=D.boards[id]; if(!b) return;
  const same = S.board && S.board.id===id;
  S.board=b; S.mounted.clear(); S.rects.clear(); S.els.clear();
  objLayer.innerHTML=''; edgeLayer.innerHTML='';
  document.title = (b.name||'白板')+' · '+(D.meta&&D.meta.title||'Heptabase 離線檢視器');
  const order={section:0,image:1,text:2,board:2,card:3,unknown:3};
  const objs=b.objects.slice().sort((p,q)=>(order[p.type]??3)-(order[q.type]??3) || (p.z||0)-(q.z||0));
  const frag=document.createDocumentFragment();
  for(const ob of objs){ const el=makeObj(ob); if(el){ frag.appendChild(el); S.els.set(ob.id,el);} }
  objLayer.appendChild(frag);
  // measure auto-height objects
  for(const ob of objs){ const el=S.els.get(ob.id); if(!el) continue; S.rects.set(ob.id,{x:ob.x,y:ob.y,w:ob.w||el.offsetWidth,h:ob.h||el.offsetHeight}); }
  drawEdges();
  renderCrumbs(); markTree();
  if(!(o.keepView&&same)){ fit(false); S.userMoved=false; }
  else applyTransform();
  cull();
}
function makeObj(o){
  const el=document.createElement('div'); el.className='obj o-'+o.type; el.dataset.id=o.id;
  el.style.left=o.x+'px'; el.style.top=o.y+'px';
  if(o.w) el.style.width=o.w+'px'; if(o.h) el.style.height=o.h+'px';
  if(o.type==='section'){
    const cc=cardColors(o.color);
    const nm=normColor(o.color); const vivid = nm&&PALETTE[nm] ? PALETTE[nm][isDark()?5:4] : (nm||null);
    if(vivid){ el.style.setProperty('--sec-bg', hexA(vivid, isDark()?.07:.08)); el.style.setProperty('--sec-bd', hexA(vivid, isDark()?.22:.3)); }
    if(vivid){ el.style.setProperty('--sec-chip', vivid); el.style.setProperty('--sec-chip-ink', nm==='yellow'?'#2a2300':'#fff'); }
    const lab=document.createElement('div'); lab.className='sec-label'; lab.textContent=o.title||''; if(!o.title) lab.style.display='none';
    lab.style.setProperty('--sec-fs', clamp(Math.round((o.w||600)/28),16,40)+'px');
    el.appendChild(lab);
  } else if(o.type==='card'){
    const c=D.cards[o.ref]; const cc=cardColors(o.color);
    if(cc){ el.style.setProperty('--card-bg',cc.bg); el.style.setProperty('--card-bd',cc.bd); if(cc.ink) el.style.setProperty('--card-ink',cc.ink); }
    if(o.folded){
      // folded card: Heptabase shows only the (full) title bar
      el.classList.add('folded'); el.style.height='auto'; el.style.minHeight=(o.fh||62)+'px';
      el.innerHTML='<div class="fold-title">'+esc(c?(c.title||'未命名卡片'):'（卡片不在匯出範圍）')+'</div>';
      S.mounted.set(o.id,true);
    } else {
      el.innerHTML='<div class="cb"></div><div class="lod-title">'+esc(c?(c.title||'未命名卡片'):'（卡片不在匯出範圍）')+'</div>';
      el.style.setProperty('--lod-fs', clamp(Math.round((o.w||400)/9),28,90)+'px');
      if(!o.h) el.style.maxHeight='1400px';
    }
  } else if(o.type==='text'){
    el.innerHTML='<div class="doc">'+renderDoc(o.doc)+'</div>';
    const tc=textColor(o.color); if(tc) el.style.color=tc;
    if(o.fontSize) el.firstChild.style.fontSize=o.fontSize+'px';
    el.style.height='auto'; el.style.minHeight=(o.h||0)+'px';
  } else if(o.type==='image'){
    const u=o.src&&(ASSETS[o.src]||o.src);
    if(o.mtype==='video' && u) el.innerHTML='<video controls preload="metadata" src="'+esc(u)+'"></video>';
    else el.innerHTML = u?'<img loading="lazy" decoding="async" src="'+esc(u)+'" alt="'+esc(o.name||'')+'">':'<div class="doc" style="padding:10px">'+missing('圖片',o.missing||o.name)+'</div>';
    const cc=cardColors(o.color); if(cc) el.style.outline='3px solid '+cc.bd;
  } else if(o.type==='chat'){
    el.style.height='auto'; el.style.minHeight=(o.h||0)+'px';
    el.innerHTML='<div class="chat-h">✦ AI 對話'+(o.msgs&&o.msgs[0]&&o.msgs[0].model?'・'+esc(o.msgs[0].model):'')+'</div>'+(o.msgs||[]).map(m=>'<div class="doc">'+renderDoc(m.doc,{depth:1})+'</div>').join('<hr>');
  } else if(o.type==='web'){
    el.innerHTML='<div class="doc" style="padding:14px">'+linkCard(o.url,o.title)+'</div>';
  } else if(o.type==='board'){
    const sb=D.boards[o.ref];
    const st=sb?boardStats(sb):{cards:0,boards:0};
    const chips = sb ? sb.objects.filter(x=>x.type==='card').slice().sort((p,q)=>p.id<q.id?-1:p.id>q.id?1:0).slice(0,64).map(x=>{const c=D.cards[x.ref]; const cc=cardColors(x.color); return '<div class="chip"'+(cc?' style="--chip-bg:'+esc(cc.bg)+'"':'')+'><span>'+esc(c?(c.title||'未命名'):'…')+'</span></div>';}).join('') : '';
    el.innerHTML='<div class="bh">'+ICON.board+'<span>'+esc(sb?sb.name:(o.title||'白板'))+'</span></div><div class="bm">'+st.cards+' Cards, '+st.boards+' Whiteboards</div><div class="chips">'+chips+'</div>';
    const cc=cardColors(o.color); if(cc){ el.style.background=cc.bg; el.style.borderColor=cc.bd; }
  } else {
    el.className='obj o-unknown'; el.textContent=(o.label||o.type||'物件');
  }
  return el;
}
function hexA(c,a){ const m=/^#([0-9a-f]{6})$/i.exec(c); if(!m) return c; const n=parseInt(m[1],16); return 'rgba('+(n>>16&255)+','+(n>>8&255)+','+(n&255)+','+a+')'; }
function mountCard(o, el){
  if(S.mounted.has(o.id)) return;
  const c=D.cards[o.ref]; const cb=el.querySelector('.cb');
  cb.innerHTML = c ? '<div class="doc">'+(c.title&&!startsWithTitle(c)?'<div class="card-title">'+esc(c.title)+'</div>':'')+renderDoc(c.doc,{depth:1})+'</div>' : '<div class="ph">（卡片不在匯出範圍）</div>';
  S.mounted.set(o.id,true);
  if(!o.h){ requestAnimationFrame(()=>{ const r=S.rects.get(o.id); if(r){ r.h=el.offsetHeight; drawEdges(); } }); }
  else if(cb.scrollHeight<=cb.clientHeight+2) cb.classList.add('fits');
}
function startsWithTitle(c){
  // Heptabase derives a card's title from its first line, so the doc normally already contains it.
  const d=typeof c.doc==='string'?null:c.doc; const f=d&&d.content&&d.content.find(n=>plain(n).trim()||/image|video/.test(n.type));
  if(!f) return !(c.title||'').trim();
  const first=plain(f).trim(), t=(c.title||'').trim();
  return !t || first===t || first.startsWith(t) || t.startsWith(first) || (f.type==='heading'&&(+(f.attrs||{}).level||1)===1);
}

/* elbow connectors */
function drawEdges(){
  const b=S.board; if(!b) return;
  const markers=new Map(); let paths='';
  for(const e of (b.edges||[])){
    const A=S.rects.get(e.from), B=S.rects.get(e.to); if(!A||!B) continue;
    const col=edgeColor(e.color)||getComputedStyle(document.documentElement).getPropertyValue('--edge').trim();
    if(!markers.has(col)) markers.set(col,'mk'+markers.size);
    const mk=markers.get(col);
    const d = e.shape==='curve' ? curve(A,B,e) : e.shape==='straight' ? straight(A,B,e) : elbow(A,B,e);
    const cls='edge'+(/dash/i.test(e.style||'')?' dashed':/dot/i.test(e.style||'')?' dotted':'');
    const arrowEnd = e.endArrow!==undefined ? e.endArrow : (e.arrow!=='none' && e.arrow!=='start');
    const arrowStart = e.startArrow!==undefined ? e.startArrow : (e.arrow==='both' || e.arrow==='start');
    const wmul = e.width ? Math.max(.8,(+e.width)/3) : 1;
    paths+='<path class="'+cls+'" d="'+d.path+'" style="--edge-c:'+esc(col)+';stroke-width:calc(var(--ew,2) * '+wmul.toFixed(2)+')"'+(arrowEnd?' marker-end="url(#'+mk+')"':'')+(arrowStart?' marker-start="url(#'+mk+'s)"':'')+'/>';
    if(e.label) paths+='<text class="edge-label" x="'+d.lx+'" y="'+d.ly+'" text-anchor="middle">'+esc(e.label)+'</text>';
  }
  let defs='<defs>';
  markers.forEach((id,col)=>{ defs+='<marker id="'+id+'" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="4.5" markerHeight="4.5" orient="auto-start-reverse" markerUnits="strokeWidth"><path d="M0,0 L10,5 L0,10 z" fill="'+esc(col)+'"/></marker><marker id="'+id+'s" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="4.5" markerHeight="4.5" orient="auto-start-reverse" markerUnits="strokeWidth"><path d="M0,0 L10,5 L0,10 z" fill="'+esc(col)+'"/></marker>'; });
  defs+='</defs>';
  edgeLayer.setAttribute('width','1'); edgeLayer.setAttribute('height','1');
  edgeLayer.innerHTML=defs+paths;
}
function sidePoint(R,side){ switch(side){ case 'top':return [R.x+R.w/2,R.y]; case 'bottom':return [R.x+R.w/2,R.y+R.h]; case 'left':return [R.x,R.y+R.h/2]; default:return [R.x+R.w,R.y+R.h/2]; } }
const NORMAL={top:[0,-1],bottom:[0,1],left:[-1,0],right:[1,0]};
/* Heptabase stores beginPos/endPos as 'auto' | 'top' | 'bottom' | 'left' | 'right' */
function pickSides(A,B,e){
  const acx=A.x+A.w/2, acy=A.y+A.h/2, bcx=B.x+B.w/2, bcy=B.y+B.h/2;
  const gapX=Math.max(B.x-(A.x+A.w), A.x-(B.x+B.w));
  const gapY=Math.max(B.y-(A.y+A.h), A.y-(B.y+B.h));
  const autoH = gapX>=gapY;
  let s1=(e.fromSide&&e.fromSide!=='auto')?e.fromSide:null, s2=(e.toSide&&e.toSide!=='auto')?e.toSide:null;
  if(!s1) s1 = s2 ? oppositeFacing(A,B,s2,true) : (autoH ? (bcx>=acx?'right':'left') : (bcy>=acy?'bottom':'top'));
  if(!s2) s2 = oppositeFacing(B,A,s1,false);
  return [s1,s2];
}
function oppositeFacing(Self,Other,otherSide,isStart){
  // choose the side of Self that faces Other, preferring the axis of otherSide
  const sx=Self.x+Self.w/2, sy=Self.y+Self.h/2, ox=Other.x+Other.w/2, oy=Other.y+Other.h/2;
  const horiz = otherSide==='left'||otherSide==='right';
  if(horiz) return ox>=sx?'right':'left';
  return oy>=sy?'bottom':'top';
}
function elbow(A,B,e){
  const [s1,s2]=pickSides(A,B,e);
  const [x1,y1]=sidePoint(A,s1), [x2,y2]=sidePoint(B,s2);
  const pts=[[x1,y1]];
  const stub=24;
  let cx=x1+NORMAL[s1][0]*stub, cy=y1+NORMAL[s1][1]*stub; pts.push([cx,cy]);
  const cps=(e.points||[]).filter(p=>p&&p.x!=null&&p.y!=null);
  if(cps.length){
    for(const p of cps){
      if(p.dir==='vertical'){ pts.push([p.x,cy]); cx=p.x; }        // vertical segment located at x
      else { pts.push([cx,p.y]); cy=p.y; }                          // horizontal segment located at y
    }
  }
  const ex=x2+NORMAL[s2][0]*stub, ey=y2+NORMAL[s2][1]*stub;
  const endH = s2==='left'||s2==='right';
  if(!cps.length){
    const startH = s1==='left'||s1==='right';
    if(startH && endH){ const mx=(cx+ex)/2; pts.push([mx,cy],[mx,ey]); }
    else if(!startH && !endH){ const my=(cy+ey)/2; pts.push([cx,my],[ex,my]); }
    else if(startH){ pts.push([ex,cy]); }
    else { pts.push([cx,ey]); }
  } else {
    if(endH) pts.push([cx,ey]); else pts.push([ex,cy]);
  }
  pts.push([ex,ey],[x2,y2]);
  const clean=pts.filter((p,i)=>i===0||Math.hypot(p[0]-pts[i-1][0],p[1]-pts[i-1][1])>0.5);
  const mid=clean[Math.floor(clean.length/2)];
  return {path:roundPath(clean,14), lx:mid[0], ly:mid[1]-8};
}
function curve(A,B,e){
  const [s1,s2]=pickSides(A,B,e);
  const [x1,y1]=sidePoint(A,s1), [x2,y2]=sidePoint(B,s2);
  const d=Math.max(60, Math.hypot(x2-x1,y2-y1)*0.4);
  const c1=[x1+NORMAL[s1][0]*d, y1+NORMAL[s1][1]*d], c2=[x2+NORMAL[s2][0]*d, y2+NORMAL[s2][1]*d];
  return {path:'M'+x1.toFixed(1)+','+y1.toFixed(1)+' C'+c1[0].toFixed(1)+','+c1[1].toFixed(1)+' '+c2[0].toFixed(1)+','+c2[1].toFixed(1)+' '+x2.toFixed(1)+','+y2.toFixed(1), lx:(x1+x2)/2, ly:(y1+y2)/2-8};
}
function straight(A,B,e){
  const [s1,s2]=pickSides(A,B,e); const [x1,y1]=sidePoint(A,s1), [x2,y2]=sidePoint(B,s2);
  return {path:'M'+x1+','+y1+' L'+x2+','+y2, lx:(x1+x2)/2, ly:(y1+y2)/2-8};
}
function roundPath(p,r){
  let d='M'+p[0][0].toFixed(1)+','+p[0][1].toFixed(1);
  for(let i=1;i<p.length-1;i++){
    const [px,py]=p[i-1],[cx,cy]=p[i],[nx,ny]=p[i+1];
    const l1=Math.hypot(cx-px,cy-py), l2=Math.hypot(nx-cx,ny-cy); const rr=Math.min(r,l1/2,l2/2);
    if(rr<1){ d+=' L'+cx.toFixed(1)+','+cy.toFixed(1); continue; }
    const ax=cx-(cx-px)/l1*rr, ay=cy-(cy-py)/l1*rr, bx=cx+(nx-cx)/l2*rr, by=cy+(ny-cy)/l2*rr;
    d+=' L'+ax.toFixed(1)+','+ay.toFixed(1)+' Q'+cx.toFixed(1)+','+cy.toFixed(1)+' '+bx.toFixed(1)+','+by.toFixed(1);
  }
  const l=p[p.length-1]; d+=' L'+l[0].toFixed(1)+','+l[1].toFixed(1); return d;
}

/* ------------------------------------------------------------ view transform */
function applyTransform(){
  world.style.transform='translate('+S.tx+'px,'+S.ty+'px) scale('+S.s+')';
  edgeLayer.style.setProperty('--ew', Math.max(1.6, 1.3/S.s).toFixed(2));
  world.style.setProperty('--inv', (1/S.s).toFixed(4));
  $('#zoomlbl').textContent=Math.round(S.s*100)+'%';
  drawDots(); scheduleCull();
}
let dotsRaf=0;
function drawDots(){
  const cv=$('#dots'); if(!cv) return;
  const step=24*S.s; if(step<7){ cv.style.backgroundImage='none'; return; }
  const col=getComputedStyle(document.documentElement).getPropertyValue('--dot').trim();
  const r=Math.max(.8,Math.min(1.6,S.s*1.4));
  cv.style.backgroundImage='radial-gradient('+col+' '+r+'px, transparent '+(r+.3)+'px)';
  cv.style.backgroundSize=step+'px '+step+'px';
  cv.style.backgroundPosition=(S.tx%step)+'px '+(S.ty%step)+'px';
}
function zoomAt(f, px, py){
  S.userMoved=true;
  const ns=clamp(S.s*f, 0.02, 4); const k=ns/S.s;
  S.tx = px-(px-S.tx)*k; S.ty = py-(py-S.ty)*k; S.s=ns; applyTransform();
}
function fit(animate, rect){
  const b=S.board; if(!b) return;
  const R=rect||boardBounds(b); const vw=vp.clientWidth, vh=vp.clientHeight; const pad=rect?60:40;
  const s=clamp(Math.min((vw-pad*2)/R.w,(vh-pad*2)/R.h), 0.02, rect?1.2:1);
  const tx=(vw-R.w*s)/2-R.x*s, ty=(vh-R.h*s)/2-R.y*s;
  if(animate) animateTo(s,tx,ty); else { S.s=s;S.tx=tx;S.ty=ty; applyTransform(); }
}
let anim=0;
function animateTo(s,tx,ty){
  cancelAnimationFrame(anim); const s0=S.s,x0=S.tx,y0=S.ty; const t0=performance.now(); const dur=380;
  world.classList.add('moving');
  const step=t=>{ const k=Math.min(1,(t-t0)/dur); const e=1-Math.pow(1-k,3);
    S.s=s0+(s-s0)*e; S.tx=x0+(tx-x0)*e; S.ty=y0+(ty-y0)*e; applyTransform();
    if(k<1) anim=requestAnimationFrame(step); else world.classList.remove('moving'); };
  anim=requestAnimationFrame(step);
}
function focusObject(id){
  const r=S.rects.get(id); if(!r) return;
  const vw=vp.clientWidth, vh=vp.clientHeight;
  const panelW = $('#panel').classList.contains('open') && vw>820 ? $('#panel').offsetWidth : 0;
  const avail=vw-panelW;
  const s=clamp(Math.min((avail-80)/r.w,(vh-80)/Math.min(r.h,vh/0.5)),0.15,1);
  const tx=(avail-r.w*s)/2-r.x*s; const ty=Math.max(40, (vh-r.h*s)/2)-r.y*s;
  animateTo(s,tx,ty);
}

/* culling + lazy mount + level of detail */
let cullQueued=false;
function scheduleCull(){ if(cullQueued) return; cullQueued=true; requestAnimationFrame(()=>{cullQueued=false;cull();}); }
function cull(){
  const b=S.board; if(!b) return;
  const vw=vp.clientWidth, vh=vp.clientHeight; const m=0.6;
  const x1=(-S.tx - vw*m)/S.s, y1=(-S.ty - vh*m)/S.s, x2=(vw*(1+m)-S.tx)/S.s, y2=(vh*(1+m)-S.ty)/S.s;
  const lodAt = S.lodOn ? 0.2 : 0;
  for(const o of b.objects){
    if(o.type!=='card') continue;
    const el=S.els.get(o.id); if(!el) continue;
    const r=S.rects.get(o.id)||o;
    const vis = r.x < x2 && r.x+(r.w||300) > x1 && r.y < y2 && r.y+(r.h||300) > y1;
    if(vis) mountCard(o, el);
    el.classList.toggle('lod', S.s < lodAt);
  }
}

/* ------------------------------------------------------------ interactions */
let drag=null; const pointers=new Map(); let pinch=null; let spaceDown=false;
vp.addEventListener('pointerdown',e=>{
  if(e.button!==0 && e.pointerType==='mouse') return;
  pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
  vp.setPointerCapture(e.pointerId);
  if(pointers.size===2){ const [a,b]=[...pointers.values()]; pinch={d:Math.hypot(a.x-b.x,a.y-b.y), s:S.s}; drag=null; return; }
  drag={x:e.clientX,y:e.clientY,tx:S.tx,ty:S.ty,moved:false,target:e.target};
});
vp.addEventListener('pointermove',e=>{
  if(!pointers.has(e.pointerId)) return;
  pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(pinch && pointers.size===2){
    const [a,b]=[...pointers.values()]; const d=Math.hypot(a.x-b.x,a.y-b.y); const rect=vp.getBoundingClientRect();
    const cx=(a.x+b.x)/2-rect.left, cy=(a.y+b.y)/2-rect.top; zoomAt((pinch.s*d/pinch.d)/S.s, cx, cy); return;
  }
  if(!drag) return;
  const dx=e.clientX-drag.x, dy=e.clientY-drag.y;
  if(!drag.moved && Math.hypot(dx,dy)>4){ drag.moved=true; vp.classList.add('grabbing'); world.classList.add('moving'); }
  if(drag.moved){ S.userMoved=true; S.tx=drag.tx+dx; S.ty=drag.ty+dy; applyTransform(); }
});
const endPtr=e=>{
  pointers.delete(e.pointerId);
  if(pointers.size<2) pinch=null;
  if(!drag) return;
  const d=drag; drag=null; vp.classList.remove('grabbing'); world.classList.remove('moving');
  if(!d.moved && e.type==='pointerup') activate(d.target, e);
};
vp.addEventListener('pointerup',endPtr); vp.addEventListener('pointercancel',endPtr);
vp.addEventListener('wheel',e=>{
  e.preventDefault();
  const rect=vp.getBoundingClientRect(); const px=e.clientX-rect.left, py=e.clientY-rect.top;
  if(e.ctrlKey||e.metaKey){ zoomAt(Math.exp(-e.deltaY*(e.deltaMode?0.05:0.0022)*(Math.abs(e.deltaY)<50?4:1)), px, py); }
  else { const k=e.deltaMode?30:1; S.tx-=(e.shiftKey&&!e.deltaX?e.deltaY:e.deltaX)*k; S.ty-=(e.shiftKey?0:e.deltaY)*k; applyTransform(); }
},{passive:false});
vp.addEventListener('dblclick',e=>{
  const o=e.target.closest('.obj'); if(o){ const ob=S.board.objects.find(x=>x.id===o.dataset.id); if(ob&&ob.type!=='card'){ focusObject(ob.id); return; } }
  const rect=vp.getBoundingClientRect(); zoomAt(1.8, e.clientX-rect.left, e.clientY-rect.top);
});
function activate(t, e){
  if(t.closest('.doc a[href]')&&!t.closest('.card-ref')) return;
  const img=t.closest('img'); const objEl=t.closest('.obj');
  if(img && objEl && objEl.classList.contains('o-image')){ lightbox(img.src); return; }
  if(!objEl) { closeCard(); return; }
  const ob=S.board.objects.find(x=>x.id===objEl.dataset.id); if(!ob) return;
  if(ob.type==='card'){ go({board:S.board.id, card:ob.ref, inst:ob.id}); }
  else if(ob.type==='board' && D.boards[ob.ref]){ S.via=S.via||{}; S.via[ob.ref]=S.board.id; go({board:ob.ref}); }
  else if(ob.type==='section'){ if(t.closest('.sec-label')) focusObject(ob.id); }
}
document.addEventListener('keydown',e=>{
  const typing=/input|textarea|select/i.test(document.activeElement&&document.activeElement.tagName);
  if(e.key==='Escape'){ if($('#lightbox').classList.contains('open')){closeLightbox();return;} if($('#modal').classList.contains('open')){$('#modal').classList.remove('open');return;} if(typing){document.activeElement.blur();return;} if(S.card){ closeCard(); return; } }
  if(typing) return;
  if(e.key==='/'){ e.preventDefault(); $('#q').focus(); return; }
  if(document.body.classList.contains('mode-lib')) return;
  const cx=vp.clientWidth/2, cy=vp.clientHeight/2;
  if(e.key==='='||e.key==='+'){ zoomAt(1.25,cx,cy); }
  else if(e.key==='-'||e.key==='_'){ zoomAt(0.8,cx,cy); }
  else if(e.key==='0'||e.key==='1'){ fit(true); }
  else if(e.key==='ArrowLeft'){ S.tx+=80; applyTransform(); }
  else if(e.key==='ArrowRight'){ S.tx-=80; applyTransform(); }
  else if(e.key==='ArrowUp'){ S.ty+=80; applyTransform(); }
  else if(e.key==='ArrowDown'){ S.ty-=80; applyTransform(); }
  else if(e.key===' '&&!spaceDown){ spaceDown=true; vp.classList.add('space'); }
});
document.addEventListener('keyup',e=>{ if(e.key===' '){ spaceDown=false; vp.classList.remove('space'); } });
let rzT=0; window.addEventListener('resize',()=>{ clearTimeout(rzT); rzT=setTimeout(()=>{ if(!S.userMoved && S.board && !document.body.classList.contains('mode-lib')) fit(false); scheduleCull(); drawDots(); },120); });

/* delegated clicks for card links anywhere in docs / lists */
document.addEventListener('click',e=>{
  const cr=e.target.closest('[data-card]');
  const inBoard = e.target.closest('#viewport');
  if(cr && !inBoard){ e.preventDefault(); const id=cr.dataset.card; if(D.cards[id]) go({card:id, reveal:true}); closeSidebarMobile(); return; }
  const br=e.target.closest('[data-board]');
  if(br && !inBoard && !br.closest('#tree')){ e.preventDefault(); if(D.boards[br.dataset.board]) go({board:br.dataset.board}); closeSidebarMobile(); return; }
  const img=e.target.closest('.doc img');
  if(img && !inBoard){ lightbox(img.src, img.alt); }
});

/* ------------------------------------------------------------ reader panel */
function openCard(id, o){
  o=o||{};
  const c=D.cards[id]; if(!c) return;
  S.card=id;
  const panel=$('#panel');
  $('#pn-title').textContent = (c.boards||[]).map(b=>D.boards[b]&&D.boards[b].name).filter(Boolean).slice(0,1).join('') || '卡片';
  const boards=(c.boards||[]).filter(b=>D.boards[b]);
  const links=(c.links||[]).filter(x=>D.cards[x]);
  const back=(c.backlinks||[]).filter(x=>D.cards[x]);
  let meta='<div class="pn-meta">';
  meta+='<div>建立 '+(fmtDate(c.created)||'—')+'　·　最後編輯 '+(fmtDate(c.edited)||'—')+'</div>';
  if(boards.length) meta+='<div><h4>出現在 '+boards.length+' 張白板</h4><div class="links">'+boards.map(b=>'<button data-goto-board="'+esc(b)+'">▦ '+esc(D.boards[b].name)+'</button>').join('')+'</div></div>';
  if(links.length) meta+='<div><h4>連到 '+links.length+' 張卡片</h4><div class="links">'+links.map(x=>'<button data-card="'+esc(x)+'">'+esc(D.cards[x].title||'未命名')+'</button>').join('')+'</div></div>';
  if(back.length) meta+='<div><h4>被 '+back.length+' 張卡片引用</h4><div class="links">'+back.map(x=>'<button data-card="'+esc(x)+'">'+esc(D.cards[x].title||'未命名')+'</button>').join('')+'</div></div>';
  if(c.tags&&c.tags.length) meta+='<div><h4>標籤</h4><div class="links">'+c.tags.map(t=>'<button disabled># '+esc(t)+'</button>').join('')+'</div></div>';
  meta+='</div>';
  $('#pn-body').innerHTML='<div class="doc">'+(c.title&&!startsWithTitle(c)?'<h1 class="card-title">'+esc(c.title)+'</h1>':'')+renderDoc(c.doc)+'</div>'+meta;
  $('#pn-body').scrollTop=0;
  panel.classList.add('open');
  $$('.o-card.sel').forEach(x=>x.classList.remove('sel'));
  if(S.board){ for(const ob of S.board.objects){ if(ob.type==='card'&&ob.ref===id){ const el=S.els.get(ob.id); if(el) el.classList.add('sel'); } } }
  $$('.lib-item').forEach(x=>x.classList.toggle('active',x.dataset.card===id));
}
function closeCard(){ if(!S.card) return; S.card=null; $('#panel').classList.remove('open'); $$('.o-card.sel').forEach(x=>x.classList.remove('sel')); setHash(); }
$('#pn-close').addEventListener('click',closeCard);
$('#pn-wide').addEventListener('click',()=>$('#panel').classList.toggle('wide'));
$('#pn-locate').addEventListener('click',()=>{ if(S.card) go({card:S.card, reveal:true, force:true}); });
$('#panel').addEventListener('click',e=>{ const b=e.target.closest('[data-goto-board]'); if(b){ go({board:b.dataset.gotoBoard, card:S.card, reveal:true}); } });

/* ------------------------------------------------------------ lightbox */
function lightbox(src, cap){ const lb=$('#lightbox'); lb.innerHTML='<img src="'+esc(src)+'" alt="">'+(cap?'<div class="cap">'+esc(cap)+'</div>':''); lb.classList.add('open'); }
function closeLightbox(){ $('#lightbox').classList.remove('open'); }
$('#lightbox').addEventListener('click',closeLightbox);

/* ------------------------------------------------------------ breadcrumbs */
function reachesHome(id, seen){ const home=D.meta&&D.meta.home; if(!home) return false; if(id===home) return true; seen=seen||new Set(); if(seen.has(id)) return false; seen.add(id); return ((D.boards[id]||{}).parents||[]).some(p=>reachesHome(p,seen)); }
function parentChain(id){ const chain=[id]; let cur=id; const seen=new Set([id]); while(true){ const b=D.boards[cur]; const ps=(b&&b.parents)||[]; const p=(S.via&&S.via[cur]&&ps.includes(S.via[cur]))?S.via[cur]:(ps.find(x=>reachesHome(x))||ps[0]); if(!p||seen.has(p)) break; chain.unshift(p); seen.add(p); cur=p; } return chain; }
function renderCrumbs(){
  const box=$('#crumbs');
  if(document.body.classList.contains('mode-lib')){ box.innerHTML='<span class="c cur">卡片庫</span>'; return; }
  if(!S.board){ box.innerHTML=''; return; }
  const ch=parentChain(S.board.id);
  box.innerHTML=ch.map((id,i)=>'<span class="c'+(i===ch.length-1?' cur':'')+'" data-crumb="'+esc(id)+'" title="'+esc(D.boards[id].name)+'">'+esc(D.boards[id].name||'白板')+'</span>').join('<span class="sl">/</span>');
}
$('#crumbs').addEventListener('click',e=>{ const c=e.target.closest('[data-crumb]'); if(c&&!c.classList.contains('cur')) go({board:c.dataset.crumb}); });

/* ------------------------------------------------------------ library grid view */
function renderLibGrid(){
  const g=$('#libgrid'); const arr=libSorted();
  g.innerHTML=arr.map(c=>'<div class="lib-card" data-card="'+esc(c.id)+'"><div class="doc">'+(c.title&&!startsWithTitle(c)?'<div class="card-title" style="font-size:1.35em">'+esc(c.title)+'</div>':'')+renderDoc(c.doc,{depth:1})+'</div></div>').join('');
}

/* ------------------------------------------------------------ routing */
function setHash(){
  let h='#';
  if(document.body.classList.contains('mode-lib')) h+='/lib';
  else if(S.board) h+='/b/'+S.board.id;
  if(S.card) h+='/c/'+S.card;
  if(location.hash!==h){ history.replaceState(null,'',h); }
}
function go(t){
  t=t||{};
  if(t.lib){ document.body.classList.add('mode-lib'); renderLibGrid(); renderCrumbs(); if(t.card) openCard(t.card); setHash(); return; }
  document.body.classList.remove('mode-lib');
  let boardId=t.board;
  if(!boardId && t.card){
    const c=D.cards[t.card];
    if(S.board && S.board.objects.some(o=>o.type==='card'&&o.ref===t.card)) boardId=S.board.id;
    else if(c && c.boards && c.boards.length) boardId=c.boards[0];
    else boardId=S.board?S.board.id:null;
  }
  if(boardId && (!S.board || S.board.id!==boardId)) renderBoard(boardId);
  if(t.card){ openCard(t.card); if(t.reveal && S.board){ const inst=S.board.objects.find(o=>o.type==='card'&&o.ref===t.card); if(inst) setTimeout(()=>focusObject(inst.id),30); } }
  else closeCard();
  setHash();
}
function fromHash(){
  const h=location.hash.replace(/^#/,'');
  const m={}; const parts=h.split('/').filter(Boolean);
  for(let i=0;i<parts.length;i++){ if(parts[i]==='b') m.board=parts[++i]; else if(parts[i]==='c') m.card=parts[++i]; else if(parts[i]==='lib') m.lib=true; }
  if(m.board && !D.boards[m.board]) delete m.board;
  if(m.card && !D.cards[m.card]) delete m.card;
  return m;
}
window.addEventListener('hashchange',()=>{ const m=fromHash(); if(m.board||m.card||m.lib) go(Object.assign({reveal:!!m.card},m)); });

/* ------------------------------------------------------------ chrome */
function closeSidebarMobile(){ if(window.innerWidth<=820) document.body.classList.remove('sidebar-open'); }
$('#tb-side').addEventListener('click',()=>{ if(window.innerWidth<=820) document.body.classList.toggle('sidebar-open'); else document.body.classList.toggle('sidebar-hidden'); setTimeout(()=>{scheduleCull();},250); });
$('#tb-fit').addEventListener('click',()=>fit(true));
$('#tb-in').addEventListener('click',()=>zoomAt(1.25,vp.clientWidth/2,vp.clientHeight/2));
$('#tb-out').addEventListener('click',()=>zoomAt(0.8,vp.clientWidth/2,vp.clientHeight/2));
$('#tb-theme').addEventListener('click',()=>applyTheme(isDark()?'light':'dark'));
$('#tb-lod').addEventListener('click',()=>{ S.lodOn=!S.lodOn; store.set('lod',S.lodOn?'1':'0'); $('#tb-lod').setAttribute('aria-pressed',String(S.lodOn)); cull(); });
$('#tb-lod').setAttribute('aria-pressed',String(S.lodOn));
$('#tb-lib').addEventListener('click',()=>{ if(document.body.classList.contains('mode-lib')) go({board:S.board?S.board.id:(D.roots||[])[0]}); else go({lib:true}); });
$$('.sb-tab').forEach(b=>b.addEventListener('click',()=>{ $('#q').value=''; setTab(b.dataset.tab); }));
$('#libsort').addEventListener('change',()=>{ buildLibrary(); if(document.body.classList.contains('mode-lib')) renderLibGrid(); });
let qT=0; $('#q').addEventListener('input',e=>{ clearTimeout(qT); qT=setTimeout(()=>search(e.target.value),120); });
$('#results').addEventListener('click',e=>{ const b=e.target.closest('[data-board]'); if(b){ go({board:b.dataset.board}); closeSidebarMobile(); } });
$('#libpane').addEventListener('click',()=>{});
$('#sb-report').addEventListener('click',showReport);
function showReport(){
  const r=D.report||{}; const m=$('#modal');
  const rows=(r.counts||[]).map(x=>'<tr><td>'+esc(x.label)+'</td><td>'+esc(x.source)+'</td><td>'+esc(x.output)+'</td><td class="'+(x.ok?'ok':'warn')+'">'+(x.ok?'✓ 一致':'⚠︎ 請看下方')+'</td></tr>').join('');
  const issues=(r.issues||[]).map(x=>'<li>'+esc(x)+'</li>').join('');
  const unsup=[...unsupportedSeen];
  m.innerHTML='<div class="box"><h2>轉換報告</h2><p style="color:var(--muted);font-size:13px;margin:0">來源：'+esc(D.meta&&D.meta.source||'')+'<br>產生時間：'+esc(D.meta&&D.meta.builtAt||'')+'</p><table><thead><tr><th>項目</th><th>來源</th><th>輸出</th><th>狀態</th></tr></thead><tbody>'+rows+'</tbody></table>'+(issues?'<h3 style="font-size:15px">需要注意</h3><ul style="font-size:13px">'+issues+'</ul>':'<p class="ok">沒有發現遺失或未支援的內容。</p>')+(unsup.length?'<p class="warn" style="font-size:13px">本次瀏覽遇到未支援的節點：'+esc(unsup.join(', '))+'</p>':'')+'<p style="font-size:12px;color:var(--muted)">完整原始 JSON 保存在 data.js，任何未支援的格式都不會被刪除，之後更新檢視器即可重新顯示。</p><div style="text-align:right"><button class="tb-btn" style="background:var(--accent);color:#fff" onclick="this.closest(\'#modal\').classList.remove(\'open\')">關閉</button></div></div>';
  m.classList.add('open');
}
$('#modal').addEventListener('click',e=>{ if(e.target.id==='modal') e.currentTarget.classList.remove('open'); });

/* ------------------------------------------------------------ boot */
function setData(nd){
  D=nd; ASSETS=D.assets||{}; MISSING=D.missing||{}; CARD_LIST=Object.values(D.cards||{}); buildIndex();
  S.board=null; S.card=null; S.via={}; unsupportedSeen.clear();
  objLayer.innerHTML=''; edgeLayer.innerHTML=''; $('#panel').classList.remove('open');
}
function boot(){
  if(!Object.keys(D.boards).length && !CARD_LIST.length){ showDrop(true); return; }
  $('#sb-name').textContent = D.meta&&D.meta.title || 'Heptabase 離線檢視器';
  $('#sb-sub').textContent = (Object.keys(D.boards).length)+' 張白板 · '+CARD_LIST.length+' 張卡片';
  $('#sb-built').textContent = (D.meta&&D.meta.exportedAt?'資料匯出於 '+fmtDate(D.meta.exportedAt):'');
  buildTree(); buildLibrary(); setTab(store.get('tab')||'boards');
  const m=fromHash();
  if(m.lib) go(Object.assign({},m));
  else if(m.board||m.card) go(Object.assign({reveal:!!m.card},m));
  else { const first=(D.meta&&D.meta.home)||(D.roots||[])[0]||Object.keys(D.boards)[0]; if(first) go({board:first}); else go({lib:true}); }
  const hint=$('#hint'); if(matchMedia('(pointer:coarse)').matches) hint.textContent='拖曳平移 · 雙指縮放 · 點卡片閱讀全文'; if(!store.get('hinted')){ hint.classList.add('show'); setTimeout(()=>hint.classList.remove('show'),5200); store.set('hinted','1'); }
  $('#sb-save').hidden = !LIVE;
}
/*@@LOADER@@*/
buildIndex(); boot();
window.__HV = {S, go, renderDoc, fit, unsupportedSeen, get D(){return D}, loadZip};
})();
