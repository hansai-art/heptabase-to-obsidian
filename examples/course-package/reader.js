(function(){
'use strict';
const COURSE_NAME='我獨自升級！用 ChatGPT 打造一人公司';
const VAULT_PREFIX='B9_美第奇 AI 學院/'+COURSE_NAME+'/';
const BOARD_TITLE={1:'1│用 ChatGPT 建立屬於你的專業團隊',2:'2│掌握商業邏輯！讓創作更具價值',3:'3│面對 AI 時代的策略',4:'4│AI 時代的人力與流程管理'};
// columns per section (keeps each whiteboard compact like the original Heptabase map)
const SEC_COLS={'第 0 章｜先讀觀念':1,'第 1 章｜25 招 AI 實戰技巧':10,'補充':1,'商業模式':3,'客戶需求':3,'個人品牌':2,'品牌實作':5,'吉卜力之亂':2,'人類創造力理論':3,'學習路徑':5};
const ROOT_KEY='0-課程總覽';
const $=s=>document.querySelector(s);
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const store={get(k){try{return localStorage.getItem('hl-reader:'+k)}catch(e){return null}},set(k,v){try{localStorage.setItem('hl-reader:'+k,v)}catch(e){}}};
const encPath=p=>p.split('/').map(encodeURIComponent).join('/');

/* ---------- data ---------- */
let FILES={}, NOTES={}, BYNAME={}, LESSONS=[], CHAPTERS=[], BOARDS=[], ORDER=[], ASSETS={}, SOURCE='';
function parseFM(text){
  text=text.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n');
  const m=/^---\n([\s\S]*?)\n---\n?/.exec(text); const fm={};
  if(!m) return {fm,body:text};
  let key=null;
  for(const line of m[1].split('\n')){
    const li=/^\s+-\s*(.*)$/.exec(line);
    if(li&&key){ if(!Array.isArray(fm[key])) fm[key]=[]; fm[key].push(unq(li[1])); continue; }
    const kv=/^([A-Za-z0-9_\-]+):\s*(.*)$/.exec(line);
    if(kv){ key=kv[1]; fm[key]=kv[2]===''?'':unq(kv[2]); }
  }
  return {fm,body:text.slice(m[0].length)};
}
function unq(v){ v=v.trim(); if((v[0]==='"'&&v.slice(-1)==='"')||(v[0]==="'"&&v.slice(-1)==="'")) v=v.slice(1,-1).replace(/\\"/g,'"'); return v; }
function load(files, source, assets){
  FILES={}; for(const p of Object.keys(files)) FILES[p.normalize('NFC')]=files[p];
  SOURCE=source; NOTES={}; BYNAME={}; ASSETS={};
  for(const a of (assets||[])){ const k=a.normalize('NFC'); ASSETS[k.split('/').pop()]=k; }
  for(const p of Object.keys(FILES)){
    if(!/\.md$/i.test(p)) continue;
    const key=p.replace(/\.md$/i,''); const {fm,body}=parseFM(FILES[p]);
    const dir=key.includes('/')?key.slice(0,key.lastIndexOf('/')):''; const name=key.split('/').pop();
    const n={key,dir,name,fm,body,title:fm.card_title||fm.title||name};
    NOTES[key]=n; (BYNAME[name]=BYNAME[name]||[]).push(n);
  }
  const all=Object.values(NOTES);
  LESSONS=all.filter(n=>n.fm.card_kind==='lesson').sort((a,b)=>(+a.fm.course_order||0)-(+b.fm.course_order||0));
  const ov={}; all.filter(n=>n.fm.card_kind==='overview').forEach(n=>ov[+n.fm.chapter]=n);
  const chs={}; const mk=c=>(chs[c]=chs[c]||{num:c,secs:[],items:[]});
  for(const n of LESSONS){ const ch=mk(+n.fm.chapter); const s=n.fm.section||''; let sec=ch.secs.find(x=>x.name===s); if(!sec){sec={name:s,items:[]}; ch.secs.push(sec);} sec.items.push(n); ch.items.push(n); }
  // any other note inside a chapter folder becomes a 補充 card, so nothing in the folder is hidden
  const folderCh={}; LESSONS.forEach(n=>{ if(!(n.dir in folderCh)) folderCh[n.dir]=+n.fm.chapter; });
  for(const n of all){
    if(n.fm.card_kind||n.key===ROOT_KEY||!(n.dir in folderCh)) continue;
    const dirChs=Object.keys(chs).map(Number).filter(c=>chs[c].items.some(x=>x.dir===n.dir)); const c=Math.max(...dirChs);
    let sec=chs[c].secs.find(x=>x.name==='補充'); if(!sec){sec={name:'補充',items:[],extra:true}; chs[c].secs.push(sec);} sec.items.push(n); chs[c].items.push(n);
  }
  CHAPTERS=Object.values(chs).sort((a,b)=>a.num-b.num).map(ch=>{ const o=ov[ch.num]; const t=(o&&o.fm.card_title)||(ch.items[0]&&ch.items[0].fm.chapter_name)||('第 '+ch.num+' 章'); const parts=t.split('｜'); return Object.assign(ch,{title:t,label:parts.length>1?parts.slice(1).join('｜'):t,summary:o?o.fm.summary:'',overview:o||null,board:o&&o.fm.board?+o.fm.board:(ch.num||1)}); });
  const bmap={}; for(const ch of CHAPTERS){ const b=(bmap[ch.board]=bmap[ch.board]||{num:ch.board,title:(ch.overview&&ch.overview.fm.board_title)||BOARD_TITLE[ch.board]||ch.title,chapters:[]}); b.chapters.push(ch); }
  BOARDS=Object.values(bmap).sort((a,b)=>a.num-b.num);
  const root=NOTES[ROOT_KEY];
  ORDER=[...(root?[root]:[]), ...CHAPTERS.flatMap(c=>c.items)];
  ORDER.forEach((n,i)=>n.idx=i);
  for(const ch of CHAPTERS) ch.items.forEach(n=>{n.ch=ch;});
  if(root) root.ch=null;
  buildIndex(); renderBoard(); route();
}

/* ---------- link / path resolution ---------- */
function stripVault(t){ t=t.trim(); if(t.startsWith(VAULT_PREFIX)) return t.slice(VAULT_PREFIX.length); const i=t.indexOf(COURSE_NAME+'/'); return i>=0?t.slice(i+COURSE_NAME.length+1):t; }
function findNote(target, fromDir){
  let t=stripVault(target.split('#')[0]).replace(/\.md$/i,''); if(!t) return null;
  if(NOTES[t]) return NOTES[t];
  if(fromDir){ const r=joinPath(fromDir,t); if(NOTES[r]) return NOTES[r]; }
  const c=BYNAME[t.split('/').pop()]; return c&&c.length?c[0]:null;
}
function joinPath(dir,rel){ const out=dir?dir.split('/'):[]; for(const seg of rel.split('/')){ if(seg==='..') out.pop(); else if(seg&&seg!=='.') out.push(seg); } return out.join('/'); }
function fileHref(target, fromDir){ // URL relative to this html (course root); null if outside the course folder
  let t=stripVault(target.trim()).normalize('NFC'); if(/^[a-z]+:/i.test(t)) return t;
  if(!t.includes('/')){ if(ASSETS[t]) t=ASSETS[t]; else return null; } // Obsidian-style bare file name
  else if(t.startsWith('.')) t=joinPath(fromDir||'',t);
  return encPath(t);
}
function coverOf(n){ const c=n.fm.cover; if(!c) return null; const m=/\[\[([^\]|]+)/.exec(c); return fileHref(m?m[1]:c,''); }
function resolveRel(src, dir){ // markdown-it gives encoded relative URL
  if(/^(https?:|data:|mailto:|#)/i.test(src)) return src;
  try{ const base='http://x/'+encPath(dir?dir+'/':''); const u=new URL(src,base); return u.pathname.slice(1)+u.search+u.hash; }catch(e){ return src; }
}

/* ---------- markdown ---------- */
const md=window.markdownit({html:true,linkify:true,breaks:true,typographer:false});
const defImg=md.renderer.rules.image;
md.renderer.rules.image=function(tokens,idx,opt,env,self){
  const t=tokens[idx]; let src=t.attrGet('src')||''; let alt=self.renderInlineAsText(t.children,opt,env);
  if(/youtube\.com|youtu\.be|vimeo\.com/i.test(src)) return videoCard(src);
  let w=null; const m=/^(.*)\|(\d+)(x\d+)?$/.exec(alt); if(m){alt=m[1]; w=+m[2];}
  src=resolveRel(src, env.dir||'');
  return '<img src="'+esc(src)+'" alt="'+esc(alt)+'" loading="lazy"'+(w?' style="width:'+w+'px"':'')+'>';
};
const defLinkOpen=md.renderer.rules.link_open||((t,i,o,e,s)=>s.renderToken(t,i,o));
md.renderer.rules.link_open=function(tokens,idx,opt,env,self){
  const t=tokens[idx]; const h=t.attrGet('href')||'';
  if(/^https?:/i.test(h)){ t.attrSet('target','_blank'); t.attrSet('rel','noopener'); }
  else if(!/^(mailto:|#)/i.test(h)){ // relative link to a note or file
    let dec=h; try{dec=decodeURIComponent(h)}catch(e){}
    const n=findNote(joinPath(env.dir||'',dec),'')||findNote(dec,env.dir||'');
    if(n){ t.attrSet('href','#/n/'+encodeURIComponent(n.key)); t.attrJoin('class','wl'); }
    else t.attrSet('href',resolveRel(h,env.dir||''));
  }
  return defLinkOpen(tokens,idx,opt,env,self);
};
md.renderer.rules.fence=function(tokens,idx){ const t=tokens[idx]; return '<pre><button class="copy" type="button">複製</button><code>'+esc(t.content)+'</code></pre>'; };
md.renderer.rules.code_block=md.renderer.rules.fence;
function videoCard(u){ let host=''; try{host=new URL(u).hostname.replace(/^www\./,'')}catch(e){} return '<a class="video" href="'+esc(u)+'" target="_blank" rel="noopener"><span class="pl">▶</span><span><b>觀看影片</b><small>'+esc(host)+' · 需連網，會在瀏覽器新分頁開啟</small></span></a>'; }

function preprocess(src, dir, depth, slots){
  // 1) split out fenced code so we never touch it
  const parts=src.split(/(^```[\s\S]*?^```[ \t]*$)/m);
  for(let i=0;i<parts.length;i+=2) parts[i]=prose(parts[i], dir, depth, slots);
  return parts.join('');
}
function prose(s, dir, depth, slots){
  s=callouts(s, dir, depth, slots);
  // embeds ![[...]]
  s=s.replace(/!\[\[([^\]]+?)\]\]/g,(all,inner)=>{
    const [target,opt]=inner.split('|');
    if(/\.base$/i.test(target.trim())) return '';
    if(/\.(png|jpe?g|gif|webp|svg|avif)$/i.test(target.trim())){ const h=fileHref(target.trim(),dir); if(!h) return ''; return '<img src="'+esc(h)+'" alt="" loading="lazy"'+(/^\d+$/.test(opt||'')?' style="width:'+opt+'px"':'')+'>'; }
    const n=findNote(target,dir);
    if(!n) return '<span class="wl broken">'+esc(opt||target)+'</span>';
    if(depth>0){ return '<a class="wl" href="#/n/'+encodeURIComponent(n.key)+'">'+esc(n.title)+'</a>'; }
    const k=slots.length; slots.push('<div class="embed"><p class="eh">嵌入自：<a class="wl" href="#/n/'+encodeURIComponent(n.key)+'">'+esc(n.title)+'</a></p>'+renderNote(n,depth+1)+'</div>');
    return '\n\n<!--SLOT'+k+'-->\n\n';
  });
  // wikilinks [[...]]
  s=s.replace(/\[\[([^\]]+?)\]\]/g,(all,inner)=>{
    const bar=inner.indexOf('|'); const target=bar>=0?inner.slice(0,bar):inner; const alias=bar>=0?inner.slice(bar+1):null;
    const n=findNote(target,dir);
    if(n) return '<a class="wl" href="#/n/'+encodeURIComponent(n.key)+'">'+esc(alias||n.title)+'</a>';
    if(/\.[a-z0-9]{2,5}$/i.test(target)){ const h=fileHref(target,dir); if(h) return '<a href="'+esc(h)+'" target="_blank">'+esc(alias||target.split('/').pop())+'</a>'; }
    return '<span class="wl broken" title="這篇不在課程資料夾內">'+esc(alias||target.split('/').pop())+'</span>';
  });
  // ==highlight== outside inline code
  s=s.split(/(`[^`\n]*`)/).map((seg,i)=>i%2?seg:seg.replace(/==([^=\n](?:[^\n]*?[^=\n])?)==/g,'<mark>$1</mark>')).join('');
  return s;
}
function callouts(s, dir, depth, slots){
  const lines=s.split('\n'); const out=[];
  for(let i=0;i<lines.length;i++){
    const m=/^([ \t]*)>[ \t]?\[!([a-zA-Z-]+)\]([+-]?)[ \t]*(.*)$/.exec(lines[i]);
    if(!m){ out.push(lines[i]); continue; }
    const ind=m[1], kind=m[2].toLowerCase(), fold=m[3], title=m[4];
    const inner=[]; let j=i+1;
    while(j<lines.length && lines[j].startsWith(ind+'>')){ inner.push(lines[j].slice(ind.length+1).replace(/^[ \t]/,'')); j++; }
    i=j-1;
    const body=md.render(preprocess(inner.join('\n'),dir,depth,slots),{dir});
    const label=title?md.renderInline(prose(title,dir,depth,slots),{dir}):({info:'說明',note:'筆記',success:'完成',warning:'注意',toggle:'展開'}[kind]||kind);
    const html=fold? '<details class="callout k-'+esc(kind)+'"'+(fold==='+'?' open':'')+'><summary>'+label+'</summary><div class="cb">'+body+'</div></details>'
                   : '<div class="callout k-'+esc(kind)+'"><div class="ct">'+label+'</div><div class="cb">'+body+'</div></div>';
    const k=slots.length; slots.push(html);
    out.push(ind+'<!--SLOT'+k+'-->');
  }
  return out.join('\n');
}
function renderNote(n, depth){
  depth=depth||0; const slots=[];
  let body=n.body;
  // drop a leading H1 that repeats the title (the reader header already shows it)
  body=body.replace(/^\s*#\s+(.+)\n/,(all,h)=>norm(h)===norm(n.title)||norm(h)===norm(n.fm.title||'')?'':all);
  let html=md.render(preprocess(body,n.dir,depth,slots),{dir:n.dir});
  for(let r=0;r<3&&/<!--SLOT\d+-->/.test(html);r++) html=html.replace(/<!--SLOT(\d+)-->/g,(a,k)=>slots[+k]||'');
  return html;
}
const norm=s=>String(s).replace(/[\s｜|：:！!？?，,。.「」"'#*]/g,'').toLowerCase();

/* ---------- board ---------- */
const isMobile=()=>innerWidth<760; function setMode(){ document.documentElement.classList.toggle('mobile',isMobile()); }
setMode();
const vp=$('#vp'), board=$('#board');
let V={x:0,y:0,s:1};
const WB='<svg class="wbi" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M7 9h4M7 13h7M15 9h2"/></svg>';
function tileHTML(n){
  const cv=coverOf(n); const od=n.fm.display_order||(n.fm.card_kind?'':'Q&A');
  const tip=n.fm.summary?' title="'+esc(n.title+'\n'+n.fm.summary)+'"':'';
  return '<button class="tile" type="button" data-k="'+esc(n.key)+'"'+tip+'>'+
    (cv?'<img class="cv" src="'+esc(cv)+'" alt="" loading="lazy" draggable="false">':'<span class="nc">'+esc(n.title.slice(0,8))+'</span>')+
    '<span class="tt">'+(od?'<em>'+esc(od)+'</em>':'')+esc(n.title.replace(/^\d+(-\d+)?｜/,''))+'</span></button>';
}
function secHTML(s, ch, showName){
  const cols=Math.min(SEC_COLS[s.name]||Math.ceil(Math.sqrt(s.items.length)), s.items.length);
  const label=showName?'<h3 class="sl"'+(ch&&!s.extra&&s.name===ch.title?' data-go="'+ch.num+'"':'')+'>'+esc(s.name)+'<span>'+s.items.length+'</span></h3>':'';
  return '<div class="sec'+(showName?'':' bare')+'">'+label+'<div class="grid" style="--cols:'+cols+'">'+s.items.map(n=>tileHTML(n)).join('')+'</div></div>';
}
function boardHTML(b){
  const secs=[]; for(const ch of b.chapters) for(const s of ch.secs) secs.push([s,ch]);
  const named=secs.length>1;
  const count=b.chapters.reduce((a,c)=>a+c.items.length,0);
  const sum=b.chapters.length===1?b.chapters[0].summary:'';
  let pics='';
  for(const ch of b.chapters){ const o=ch.overview; if(!o) continue; const m=/##\s*白板上[^\n]*\n([\s\S]*?)(?=\n##\s|$)/.exec(o.body); if(!m) continue;
    const ims=[...m[1].matchAll(/!\[[^\]]*\]\((?:<([^>]+)>|([^)\s]+))/g)].map(x=>resolveRel(encodeURI(x[1]||x[2]),o.dir));
    if(ims.length) pics+='<div class="sec"><h3 class="sl">白板上的圖片<span>'+ims.length+'</span></h3><div class="grid pics" style="--cols:'+Math.min(4,ims.length)+'">'+ims.map(u=>'<button class="pic" type="button" data-src="'+esc(u)+'"><img src="'+esc(u)+'" alt="" loading="lazy" draggable="false"></button>').join('')+'</div></div>'; }
  return '<section class="wb" data-b="'+b.num+'" style="grid-area:b'+b.num+'"><header class="wbh" data-go="'+b.chapters[0].num+'">'+WB+'<h2>'+esc(b.title)+'</h2><span class="cnt">'+count+' 張卡片</span></header>'+(sum?'<p class="sum">'+esc(sum)+'</p>':'')+
    '<div class="secs">'+secs.map(([s,ch])=>secHTML(s,ch,named)).join('')+pics+'</div></section>';
}
function introHTML(){
  const r=NOTES[ROOT_KEY]; if(!r) return '';
  const m=/##\s*課程說明\s*\n([\s\S]*?)(?=\n##\s)/.exec(r.body); const src=m?m[1]:'';
  return '<section class="txt" style="grid-area:txt"><h2>課程說明與使用提醒</h2><div class="md">'+md.render(preprocess(src,'',1,[]),{dir:''})+'</div><button class="more" type="button" data-k="'+esc(ROOT_KEY)+'">打開課程總覽與完整目錄 →</button></section>';
}
function renderBoard(){
  const total=LESSONS.length;
  board.innerHTML='<div class="hb">'+
    '<header class="banner" style="grid-area:banner" data-k="'+esc(ROOT_KEY)+'"><div class="kicker">美第奇未來職涯 AI 學院</div><h1>《'+esc(COURSE_NAME)+'》</h1><p>25 招 AI 實戰技巧，打造數位遊牧人生　·　'+total+' 篇教材　·　點白板標題放大那一區，點卡片閱讀全文</p></header>'+
    BOARDS.map(boardHTML).join('')+introHTML()+'</div>';
  $('#count').textContent=total+' 篇教材　·　免安裝離線閱讀';
  requestAnimationFrame(()=>{ if(!S.viewSet){ fitAll(false); S.viewSet=true; } });
}
function apply(anim){ if(isMobile()){ board.style.transform=''; return; } board.style.transition=anim?'transform .35s ease':'none'; board.style.transform='translate('+V.x+'px,'+V.y+'px) scale('+V.s+')'; $('#zv').textContent=Math.round(V.s*100)+'%'; vp.style.backgroundSize=(24*V.s)+'px '+(24*V.s)+'px'; vp.style.backgroundPosition=V.x+'px '+V.y+'px'; }
function viewW(){ return vp.clientWidth-(S.open&&innerWidth>1100?$('#reader').offsetWidth:0); }
function fitRect(r, anim, pad){ pad=pad==null?40:pad; const w=viewW(), h=vp.clientHeight; const s=Math.min((w-pad*2)/r.w,(h-pad*2)/r.h,1.6); V.s=Math.max(.08,s); V.x=(w-r.w*V.s)/2-r.x*V.s; V.y=(h-r.h*V.s)/2-r.y*V.s; apply(anim); }
function fitAll(anim){ fitRect({x:0,y:0,w:board.offsetWidth,h:board.offsetHeight},anim,24); }
function rectOf(el){ let x=0,y=0,e=el; while(e&&e!==board){ x+=e.offsetLeft; y+=e.offsetTop; e=e.offsetParent; } return {x,y,w:el.offsetWidth,h:el.offsetHeight}; }
function focusChapter(num){ const ch=CHAPTERS.find(c=>c.num===num); const el=ch&&board.querySelector('.wb[data-b="'+ch.board+'"]'); if(el&&isMobile()){ el.scrollIntoView({behavior:'smooth'}); return; } if(el) fitRect(rectOf(el),true,30); }
function zoomAt(f,px,py){ const ns=Math.min(3,Math.max(.08,V.s*f)); const k=ns/V.s; V.x=px-(px-V.x)*k; V.y=py-(py-V.y)*k; V.s=ns; apply(false); }
// pan & zoom input
const S={pointers:new Map(),moved:false,open:null,viewSet:false};
vp.addEventListener('wheel',e=>{ if(isMobile()) return; e.preventDefault(); const r=vp.getBoundingClientRect(); if(e.ctrlKey||e.metaKey){ zoomAt(Math.exp(-e.deltaY*(e.ctrlKey&&Math.abs(e.deltaY)<40?0.02:0.0022)), e.clientX-r.left, e.clientY-r.top); } else if(e.shiftKey){ V.x-=e.deltaY; apply(false);} else { V.x-=e.deltaX; V.y-=e.deltaY; apply(false); } hideHint(); },{passive:false});
let pinch=null;
vp.addEventListener('pointerdown',e=>{ if(isMobile()) return; if(e.button!==0&&e.pointerType==='mouse') return; S.pointers.set(e.pointerId,{x:e.clientX,y:e.clientY}); S.moved=false; S.down={x:e.clientX,y:e.clientY,vx:V.x,vy:V.y}; if(S.pointers.size===2){ const [a,b]=[...S.pointers.values()]; pinch={d:Math.hypot(a.x-b.x,a.y-b.y),s:V.s}; } });
addEventListener('pointermove',e=>{ if(!S.pointers.has(e.pointerId)) return; S.pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(S.pointers.size===2&&pinch){ const [a,b]=[...S.pointers.values()]; const r=vp.getBoundingClientRect(); const d=Math.hypot(a.x-b.x,a.y-b.y); zoomAt((pinch.s*d/pinch.d)/V.s,(a.x+b.x)/2-r.left,(a.y+b.y)/2-r.top); S.moved=true; return; }
  const dx=e.clientX-S.down.x, dy=e.clientY-S.down.y; if(!S.moved&&Math.hypot(dx,dy)<5) return; if(!S.moved){ S.moved=true; vp.classList.add('drag'); try{vp.setPointerCapture(e.pointerId)}catch(_){} } V.x=S.down.vx+dx; V.y=S.down.vy+dy; apply(false); hideHint(); });
const up=e=>{ S.pointers.delete(e.pointerId); if(S.pointers.size<2) pinch=null; if(S.pointers.size===0) vp.classList.remove('drag'); if(S.pointers.size===1){ const p=[...S.pointers.values()][0]; S.down={x:p.x,y:p.y,vx:V.x,vy:V.y}; } };
addEventListener('pointerup',up); addEventListener('pointercancel',up);
board.addEventListener('click',e=>{ if(S.moved){ e.preventDefault(); return; } if(e.target.closest('.txt a')) return; const pic=e.target.closest('.pic'); if(pic){ openLB(pic.querySelector('img').src); return; } const t=e.target.closest('.tile,.more,.banner'); if(t){ go('#/n/'+encodeURIComponent(t.dataset.k)); return; } const h=e.target.closest('[data-go]'); if(h){ go('#/c/'+h.dataset.go); } });
$('#zin').onclick=()=>zoomAt(1.25,viewW()/2,vp.clientHeight/2);
$('#zout').onclick=()=>zoomAt(1/1.25,viewW()/2,vp.clientHeight/2);
$('#zfit').onclick=()=>fitAll(true);
$('#home').onclick=()=>{ go('#/'); fitAll(true); };
function hideHint(){ const h=$('#hint'); if(h&&!h.classList.contains('off')) setTimeout(()=>h.classList.add('off'),2500); }
addEventListener('resize',()=>{ const was=document.documentElement.classList.contains('mobile'); setMode(); if(!S.moved||was!==isMobile()) fitAll(false); });

/* ---------- reader ---------- */
function openNote(n){
  S.open=n; const r=$('#reader');
  $('#rcrumb').innerHTML=n.ch?('<i>第 '+n.ch.num+' 章</i>　'+esc(n.ch.label)+(n.fm.section&&n.fm.section!==n.ch.title?'　›　'+esc(n.fm.section):'')):(n.key===ROOT_KEY?'<i>課程總覽</i>':'<i>課程資料夾</i>　'+esc(n.dir||''));
  $('#rtitle').textContent=n.title;
  const lead=n.fm.summary?'<div class="lead">'+esc(n.fm.summary)+'</div>':'';
  $('#rbody').innerHTML=lead+'<article class="md">'+renderNote(n,0)+'</article>';
  $('#rbody').scrollTop=0;
  const prev=n.idx!=null?ORDER[n.idx-1]:null, next=n.idx!=null?ORDER[n.idx+1]:null;
  setNav($('#prev'),prev,'上一篇'); setNav($('#next'),next,'下一篇');
  r.classList.add('on');
  board.querySelectorAll('.tile.cur').forEach(t=>t.classList.remove('cur'));
  const t=board.querySelector('.tile[data-k="'+cssq(n.key)+'"]'); if(t) t.classList.add('cur');
  document.title=n.title+'｜'+COURSE_NAME;
  $('#rbody').querySelectorAll('img').forEach(im=>im.addEventListener('error',()=>{im.classList.add('bad'); im.alt='（找不到圖片：'+decodeURIComponent(im.getAttribute('src').split('/').pop())+'）';},{once:true}));
}
function cssq(s){ return String(s).replace(/["\\]/g,'\\$&'); }
function setNav(b,n,label){ if(n){ b.disabled=false; b.innerHTML='<small>'+label+'</small>'+esc(n.title); b.onclick=()=>go('#/n/'+encodeURIComponent(n.key)); } else { b.disabled=true; b.innerHTML='<small>'+label+'</small>—'; b.onclick=null; } }
function closeReader(){ S.open=null; $('#reader').classList.remove('on'); document.title=COURSE_NAME+'｜離線閱讀版'; board.querySelectorAll('.tile.cur').forEach(t=>t.classList.remove('cur')); }
$('#rclose').onclick=()=>go('#/');
$('#rlocate').onclick=()=>{ const n=S.open; if(!n) return; const t=board.querySelector('.tile[data-k="'+cssq(n.key)+'"]'); if(t){ const r=rectOf(t); fitRect({x:r.x-300,y:r.y-200,w:r.w+600,h:r.h+400},true,20);} };
$('#rprint').onclick=()=>{ $('#rbody').querySelectorAll('details').forEach(d=>d.open=true); print(); };
$('#rbody').addEventListener('click',e=>{
  const c=e.target.closest('.copy'); if(c){ const code=c.parentNode.querySelector('code').innerText; const done=()=>{c.textContent='已複製'; setTimeout(()=>c.textContent='複製',1400);}; if(navigator.clipboard&&navigator.clipboard.writeText) navigator.clipboard.writeText(code).then(done,()=>fallbackCopy(code,done)); else fallbackCopy(code,done); return; }
  const im=e.target.closest('.md img'); if(im&&!im.classList.contains('bad')){ openLB(im.src); }
});
function fallbackCopy(t,done){ const ta=document.createElement('textarea'); ta.value=t; document.body.appendChild(ta); ta.select(); try{document.execCommand('copy'); done();}catch(e){} ta.remove(); }

/* ---------- lightbox ---------- */
const lb=$('#lb'), lbi=$('#lbimg'); let L={x:0,y:0,s:1,p:new Map(),d:null,pinch:null};
function openLB(src){ lb.classList.add('on'); lbi.onload=()=>lbFit(); lbi.src=src; if(lbi.complete) lbFit(); }
function lbFit(){ const w=innerWidth,h=innerHeight,iw=lbi.naturalWidth||1,ih=lbi.naturalHeight||1; L.s=Math.min((w-40)/iw,(h-80)/ih,1); L.x=(w-iw*L.s)/2; L.y=(h-ih*L.s)/2; lbApply(); }
function lbApply(){ lbi.style.transform='translate('+L.x+'px,'+L.y+'px) scale('+L.s+')'; }
function lbZoom(f,px,py){ const ns=Math.min(8,Math.max(.05,L.s*f)); const k=ns/L.s; L.x=px-(px-L.x)*k; L.y=py-(py-L.y)*k; L.s=ns; lbApply(); }
lb.addEventListener('wheel',e=>{ e.preventDefault(); lbZoom(Math.exp(-e.deltaY*0.0025),e.clientX,e.clientY); },{passive:false});
lb.addEventListener('pointerdown',e=>{ if(e.target.closest('.x')) return; L.p.set(e.pointerId,{x:e.clientX,y:e.clientY}); L.d={x:e.clientX,y:e.clientY,lx:L.x,ly:L.y,m:false}; if(L.p.size===2){ const [a,b]=[...L.p.values()]; L.pinch={d:Math.hypot(a.x-b.x,a.y-b.y),s:L.s}; } try{lb.setPointerCapture(e.pointerId)}catch(_){} });
lb.addEventListener('pointermove',e=>{ if(!L.p.has(e.pointerId)) return; L.p.set(e.pointerId,{x:e.clientX,y:e.clientY}); if(L.p.size===2&&L.pinch){ const [a,b]=[...L.p.values()]; lbZoom((L.pinch.s*Math.hypot(a.x-b.x,a.y-b.y)/L.pinch.d)/L.s,(a.x+b.x)/2,(a.y+b.y)/2); L.d.m=true; return; } const dx=e.clientX-L.d.x, dy=e.clientY-L.d.y; if(Math.hypot(dx,dy)>4) L.d.m=true; if(L.d.m){ L.x=L.d.lx+dx; L.y=L.d.ly+dy; lbApply(); } });
lb.addEventListener('pointerup',e=>{ L.p.delete(e.pointerId); if(L.p.size<2) L.pinch=null; if(L.p.size===0&&L.d&&!L.d.m&&e.target===lb) closeLB(); });
lb.addEventListener('dblclick',e=>{ if(L.s<.99) lbZoom(1/L.s,e.clientX,e.clientY); else lbFit(); });
$('#lbx').onclick=closeLB;
function closeLB(){ lb.classList.remove('on'); lbi.removeAttribute('src'); }

/* ---------- search ---------- */
let IDX=[];
function plainText(n){ return (n.body||'').replace(/!\[[^\]]*\]\([^)]*\)/g,'').replace(/<[^>]+>/g,'').replace(/\[\[([^\]|]+\|)?([^\]]+)\]\]/g,'$2').replace(/[#>*_`=\[\]()]/g,'').replace(/\s+/g,' '); }
function buildIndex(){ IDX=ORDER.map(n=>({n,t:n.title.toLowerCase(),s:(n.fm.summary||'').toLowerCase(),x:plainText(n),xl:plainText(n).toLowerCase()})); }
const q=$('#q'), res=$('#res'); let sel=0, hits=[];
function hlt(s,t){ const i=s.toLowerCase().indexOf(t); if(i<0) return esc(s); return esc(s.slice(0,i))+'<mark>'+esc(s.slice(i,i+t.length))+'</mark>'+esc(s.slice(i+t.length)); }
function doSearch(){
  const t=q.value.trim().toLowerCase(); const tiles=board.querySelectorAll('.tile');
  if(!t){ res.classList.remove('on'); tiles.forEach(x=>x.classList.remove('dim','hit')); return; }
  hits=IDX.map(r=>({r,score:(r.t.includes(t)?10:0)+(r.s.includes(t)?4:0)+(r.xl.includes(t)?1:0)})).filter(h=>h.score).sort((a,b)=>b.score-a.score);
  const keys=new Set(hits.map(h=>h.r.n.key)); tiles.forEach(x=>{ x.classList.toggle('dim',!keys.has(x.dataset.k)); x.classList.toggle('hit',keys.has(x.dataset.k)); });
  sel=0;
  res.innerHTML=hits.length?hits.slice(0,30).map((h,i)=>{ const x=h.r.x; const j=h.r.xl.indexOf(t); const snip=j>=0?(j>30?'…':'')+x.slice(Math.max(0,j-30),j+90):(h.r.n.fm.summary||''); return '<a data-k="'+esc(h.r.n.key)+'"'+(i===0?' class="sel"':'')+'><b>'+hlt(h.r.n.title,t)+'</b><span>'+hlt(snip,t)+'</span></a>'; }).join(''):'<a><span>找不到「'+esc(q.value)+'」</span></a>';
  res.classList.add('on');
}
q.addEventListener('input',doSearch);
q.addEventListener('keydown',e=>{ const items=[...res.querySelectorAll('a[data-k]')]; if(e.key==='ArrowDown'||e.key==='ArrowUp'){ e.preventDefault(); if(!items.length) return; sel=(sel+(e.key==='ArrowDown'?1:-1)+items.length)%items.length; items.forEach((a,i)=>a.classList.toggle('sel',i===sel)); items[sel].scrollIntoView({block:'nearest'}); } else if(e.key==='Enter'&&items[sel]){ go('#/n/'+encodeURIComponent(items[sel].dataset.k)); res.classList.remove('on'); q.blur(); } else if(e.key==='Escape'){ q.value=''; doSearch(); q.blur(); } });
res.addEventListener('click',e=>{ const a=e.target.closest('a[data-k]'); if(a){ go('#/n/'+encodeURIComponent(a.dataset.k)); res.classList.remove('on'); } });
document.addEventListener('click',e=>{ if(!e.target.closest('.search')) res.classList.remove('on'); });
q.addEventListener('focus',()=>{ if(q.value.trim()) res.classList.add('on'); });

/* ---------- routing / keys / theme ---------- */
function go(h){ if(location.hash===h) route(); else location.hash=h; }
function route(){
  const h=decodeURIComponent(location.hash.slice(1)||'/');
  let m=/^\/n\/(.+)$/.exec(h); if(m){ const n=NOTES[m[1]]; if(n){ openNote(n); return; } }
  closeReader();
  m=/^\/c\/(\d+)$/.exec(h); if(m) setTimeout(()=>focusChapter(+m[1]),30);
}
addEventListener('hashchange',route);
addEventListener('keydown',e=>{
  if(lb.classList.contains('on')){ if(e.key==='Escape') closeLB(); return; }
  if(e.target.matches('input,textarea')) return;
  if(e.key==='/'){ e.preventDefault(); q.focus(); return; }
  if(e.key==='Escape'&&S.open){ go('#/'); return; }
  if(S.open&&(e.key==='ArrowRight'||e.key==='ArrowLeft')){ const b=$(e.key==='ArrowRight'?'#next':'#prev'); if(!b.disabled) b.click(); return; }
  if(e.key==='0') fitAll(true); if(e.key==='='||e.key==='+') $('#zin').click(); if(e.key==='-') $('#zout').click();
});
function setTheme(t){ document.documentElement.setAttribute('data-theme',t); store.set('theme',t); }
setTheme(store.get('theme')||(window.matchMedia&&matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'));
$('#theme').onclick=()=>setTheme(document.documentElement.getAttribute('data-theme')==='dark'?'light':'dark');

/* ---------- live folder reload (no install) ---------- */
const pick=$('#pick');
$('#reload').onclick=()=>pick.click();
pick.addEventListener('change',()=>readPicked([...pick.files]));
async function readPicked(list){
  const rel=f=>{ const segs=(f.webkitRelativePath||f.name).normalize('NFC').split('/'); const i=segs.indexOf(COURSE_NAME); return (i>=0?segs.slice(i+1):segs.slice(1)).join('/'); };
  const mdFiles=list.filter(f=>/\.md$/i.test(f.name));
  if(!mdFiles.length){ toast('這個資料夾裡沒有 MD 檔，請選「'+COURSE_NAME+'」資料夾。'); return; }
  const out={}; await Promise.all(mdFiles.map(async f=>{ const p=rel(f); if(p) out[p]=await f.text(); }));
  const assets=list.filter(f=>/\.(png|jpe?g|gif|webp|svg|avif)$/i.test(f.name)).map(rel).filter(p=>p.startsWith('assets/'));
  const keep=S.open&&S.open.key; S.viewSet=true; load(out,'folder',assets);
  if(keep&&NOTES[keep]) openNote(NOTES[keep]);
  toast('已從資料夾讀取 '+Object.keys(out).length+' 個 MD 檔，畫面已更新。', '存成預設內容', saveBundle);
  pick.value='';
}
window.__readPicked=readPicked;
function saveBundle(){
  const js='/* 由「讀取最新 MD」產生，'+new Date().toLocaleString('zh-TW')+' */\nwindow.COURSE_FILES='+JSON.stringify(FILES)+';\nwindow.COURSE_ASSETS='+JSON.stringify(Object.values(ASSETS))+';\n';
  const a=document.createElement('a'); a.href=URL.createObjectURL(new Blob([js],{type:'text/javascript'})); a.download='content.js'; document.body.appendChild(a); a.click(); a.remove();
  toast('已下載 content.js，把它放進 assets/viewer/ 取代舊檔，下次打開就是新內容。');
}
let tt=null;
function toast(msg,btn,fn){ const t=$('#toast'); t.innerHTML='<span>'+esc(msg)+'</span>'+(btn?'<button type="button">'+esc(btn)+'</button>':''); if(btn) t.querySelector('button').onclick=fn; t.classList.add('on'); clearTimeout(tt); tt=setTimeout(()=>t.classList.remove('on'),btn?12000:6000); }

/* ---------- Mac/Windows filename normalization guard ----------
   A folder zipped on a Mac can carry decomposed (NFD) Chinese file names; retry the other form once. */
document.addEventListener('error',e=>{ const im=e.target; if(!im||im.tagName!=='IMG'||im.dataset.nf) return; const s=im.getAttribute('src'); if(!s||/^[a-z]+:/i.test(s)) return;
  let d; try{ d=decodeURI(s); }catch(_){ return; } im.dataset.nf='1'; const alt=encPath(d.normalize(d===d.normalize('NFC')?'NFD':'NFC')); if(alt!==s){ e.stopImmediatePropagation(); im.src=alt; } },true);

/* ---------- boot ---------- */
if(window.COURSE_FILES){ load(window.COURSE_FILES,'bundle',window.COURSE_ASSETS); }
else { board.innerHTML='<div class="panel" style="width:900px"><h2>找不到課程內容</h2><p class="meta">assets/viewer/content.js 不見了。可以按右上角「讀取最新 MD」，選這個課程資料夾，一樣能直接閱讀。</p></div>'; }
setTimeout(hideHint,6000);
})();
