// ---- drawing the Judge ranks cells, and the views built on them ----
// A session is {label, judges:[{name, first, rank, parli}], total, extra:[{name, first, rank}], chamber}.
// name: a judge's last name, '?' when unknown, "A or B" when two are possible, undefined for numbers only.
// extra: parliamentarians whose rank isn't counted in the total.
const JR=(window.__judgeRanksData=window.__judgeRanksData||{byRow:new Map(), full:false});
// 1 green, 9 and past red. Rank caps differ, so everything past 9 gets the same red.
function rankColor(r){ const v=Math.max(1,Math.min(9,+r||9)); return `hsl(${120-(v-1)*15},65%,84%)`; }
const plainName=n=>!!n&&n!=='?'&&!/ or /.test(n);
// Tabroom's paradigm search takes a first name or initial; one match opens that judge's paradigm.
function paradigmURL(j){ return 'https://www.tabroom.com/index/paradigm.mhtml?search_first='+encodeURIComponent((j.first||'').replace(/\.$/,''))+'&search_last='+encodeURIComponent(j.name); }
function judgeText(j){ return j.name?`${j.name}${j.parli?' (parli)':''} ${j.rank}`:String(j.rank); }
function sessionText(s){
  if(s.raw) return s.raw;
  return `${s.label}: ${s.judges.map(judgeText).join(', ')}`+(s.total!=null?` (total ${s.total})`:'')+(s.extra&&s.extra.length?`; parli ${s.extra.map(j=>j.name+(j.rank!=null?' '+j.rank:'')).join(', ')}`:'');
}
// Judges more than 4 ranks apart in one session (not counting the parliamentarian).
function splitInfo(s){
  const rs=(s.judges||[]).filter(j=>!j.parli).map(j=>+j.rank).filter(Number.isFinite);
  if(rs.length<2) return null; const lo=Math.min(...rs), hi=Math.max(...rs); return hi-lo>=5?{lo,hi}:null;
}
function judgeNode(j){
  if(!plainName(j.name)) return document.createTextNode(j.name);
  const a=document.createElement('a'); a.className='jr-judge'; a.href=paradigmURL(j); a.target='_blank'; a.rel='noopener';
  a.title='Open '+(j.first?j.first+' ':'')+j.name+'\u2019s paradigm on Tabroom'; a.textContent=j.name; return a;
}
function chip(r){ const b=document.createElement('span'); b.className='jr-rk'; b.textContent=r; b.style.background=r==='\u2013'?'none':rankColor(r); return b; }
const shortLabel=l=>l.replace(/^Session (\d+)$/,'S$1');
// Sessions in the order they happen: prelims ("Session 2", "Rd3") by number, then elims (octos, quarters, semis,
// final). Sorting by name alone put "Final" before "Session 1".
function roundKey(l){
  const t=(l||'').toLowerCase(), n=+((t.match(/(\d+)\s*$/)||[])[1]||0);
  const tier=/double/.test(t)?1:/oct/.test(t)?2:/qu?a?rt|qtr/.test(t)?3:/semi/.test(t)?4:/final/.test(t)?5:0;
  return [tier,n];
}
function roundCmp(a,b){ const x=roundKey(a), y=roundKey(b); return x[0]-y[0]||x[1]-y[1]||a.localeCompare(b,undefined,{numeric:true}); }
// A session's judges in the order they're drawn: the judges, then the parliamentarian, so the P is always last.
// seasonMark (season.js) finds each judge's tag by this order too.
const sessionOrder=s=>[...s.judges.filter(j=>!j.parli).map(j=>({j,unc:false})),...s.judges.filter(j=>j.parli).map(j=>({j,unc:false})),...(s.extra||[]).map(j=>({j,unc:true}))];
// One judge: name and rank kept together so a line only ever breaks between judges.
function pill(j,uncounted){
  const p=document.createElement('span'); p.className='jr-pill'+(j.name?'':' jr-num')+(j.rank==null?' jr-norank':'');
  if(j.parli||uncounted){ const m=document.createElement('span'); m.className='jr-p'; m.textContent='P'; m.title=uncounted?'Parliamentarian (not counted in the total)':'Parliamentarian'; p.appendChild(m); }
  if(j.name){ const n=document.createElement('span'); n.className='jr-nm'; n.appendChild(judgeNode(j)); p.appendChild(n); }
  // A parliamentarian with no rank on record: the name alone.
  if(j.rank!=null) p.appendChild(chip(j.rank)); else p.title='Parliamentarian: no rank on record for this session';
  return p;
}
// One session: its label ("S1", red when the judges split), then a tag per judge. Wrapped tags line up under
// the first tag, not under the label.
function sessionLine(s){
  const line=document.createElement('div'); line.className='jr-line';
  if(s.raw){ line.classList.add('jr-raw'); line.textContent=s.raw; return line; }
  const l=document.createElement('span'); l.className='jr-sl'; l.textContent=shortLabel(s.label); l.title=s.label+(s.total!=null?`, total ${s.total}`:'');
  const sp=splitInfo(s);
  if(sp){ l.classList.add('jr-sl-split'); l.title+=` \u00b7 split: judges ranked from ${sp.lo} to ${sp.hi}`; }
  const tags=document.createElement('span'); tags.className='jr-tags';
  sessionOrder(s).forEach(({j,unc})=>tags.appendChild(pill(j,unc)));
  line.append(l,tags); return line;
}
function fillCell(c, sessions){
  c.textContent=''; c.dataset.jrText=sessions.map(sessionText).join('\n');
  const box=document.createElement('div'); box.className='jr-sessions';
  sessions.forEach(s=>box.appendChild(sessionLine(s))); c.appendChild(box);
}
// Every Judge ranks cell is styled here, since Tabroom's CSS would restyle links and spans.
function addCellStyles(){
  if(document.getElementById('judge-ranks-cell-style')) return;
  const st=document.createElement('style'); st.id='judge-ranks-cell-style';
  const rules=[
    // A line's width is capped so the column wraps instead of squeezing the other columns; useSpareWidth lifts the
    // cap where the column came out wider anyway.
    '.jr-scroll{max-width:100%;overflow-x:auto;}',
    // One grid per cell, so every session's label sits in one column and every session's judges start at the same place.
    // The label column fits "Final" and "Qtr1", so judges start at the same place from row to row too.
    '.jr-sessions{display:grid;grid-template-columns:minmax(42px,auto) 1fr;align-items:baseline;gap:4px 6px;max-width:max(390px,var(--jr-room,390px));margin:3px 0;line-height:1.3;}',
    // Tabroom gives every div an empty ::after (a clearfix), which would take a grid cell of its own.
    '.jr-line{display:contents;}', '.jr-line::before,.jr-line::after,.jr-sessions::after,.jr-sessions::before{content:none !important;display:none !important;}',
    '.jr-line.jr-raw{display:block;grid-column:1/-1;}',
    '.jr-tags{display:flex;flex-wrap:wrap;align-items:center;gap:4px 6px;}',
    // Tabroom breaks words anywhere (word-break:break-word), which let the table shrink School to one letter.
    'table.jr-compact > * > tr > th, table.jr-compact > * > tr > td{word-break:normal;overflow-wrap:normal;}',
    'table.jr-compact > thead > tr > th, table.jr-compact > thead > tr > th .tablesorter-header-inner{white-space:nowrap;word-break:normal;}',
    '.jr-sl{justify-self:start;padding:0 5px;border:1px solid transparent;border-radius:4px;color:#5a6b7d;font-size:12px;font-weight:700;line-height:1.6;white-space:nowrap;}',
    '.jr-rk{display:inline-block;min-width:1.7em;padding:0 4px;border-radius:3px;color:#1b1b1b;font-size:12px;font-weight:700;text-align:center;line-height:1.5;}',
    '.jr-p{display:inline-block;padding:0 3px;border-radius:3px;background:#e7e1f6;color:#4b3a80;font-size:10px;font-weight:700;line-height:1.5;}',
    // A judge's tag is one piece: P, name and rank fill its height edge to edge, with the same space on both sides of
    // the name, so a tag without a rank or without a P is as tall and as evenly spaced as the rest.
    '.jr-pill{display:inline-flex;align-items:stretch;overflow:hidden;white-space:nowrap;border:1px solid #cdd8e3;border-radius:4px;background:#fff;font-size:12.5px;line-height:20px;}',
    // Each part centers its own text, so P, name, mark and rank share one middle line whatever their font size.
    '.jr-pill .jr-nm,.jr-pill .jr-rk,.jr-pill .jr-p{display:flex;align-items:center;justify-content:center;height:20px;line-height:20px;}',
    '.jr-pill .jr-nm{gap:4px;padding:0 7px;}',
    '.jr-pill .jr-rk{min-width:24px;padding:0 3px;border-radius:0;}',
    '.jr-pill .jr-p{min-width:16px;padding:0 1px;border-radius:0;}',
    // An underline drawn as text, not a border: Tabroom's tall line height left a border hanging far below the name.
    'a.jr-judge{color:#1b365d;text-decoration:underline dotted #8a9bb0 1px;text-underline-offset:2px;}',
    // Inside a tag the box already marks the name, so the underline waits for the mouse.
    // Tabroom pads every link by 3px and makes it a block, which made tags taller than their rank.
    '.jr-pill a.jr-judge{display:block;margin:0;padding:0;border:0;line-height:20px;text-decoration:none;}',
    'a.jr-judge:hover,a.jr-judge:focus-visible,.jr-pill a.jr-judge:hover,.jr-pill a.jr-judge:focus-visible{text-decoration:underline solid #1b365d 1px;}',
    // Outlined, not filled: filled colors mean ranks.
    '.jr-sl.jr-sl-split{border-color:#8b2323;background:#fff;color:#8b2323;}',
    // Once a row shows its ranks, its own Ranks button has nothing left to do.
    'tr:has(.jr-sessions) button.jr-row.jr-row{display:none;}',
    '.jr-hide{display:none !important;}',
    '.jr-seen{display:inline-flex;align-items:center;color:#6b4fbf;}',
    '.jr-prep .jr-rk{vertical-align:baseline;}',
    '.jr-prep .jr-seen,#judge-ranks-bar .jr-seen{vertical-align:-1px;}',
    '#judge-ranks-bar .jr-seen{display:inline-flex;color:#6b4fbf;}',
    '.jr-seen svg,#judge-ranks-bar .jr-seen svg{display:block;width:11px;height:11px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;}',
    'td.jr-break{white-space:nowrap;text-align:left;font-size:12px;}',
    'td .jr-adv{display:inline-block;padding:1px 6px;border-radius:8px;background:#d6f0d6;color:#1d5a1d;font-weight:600;}',
    'td .jr-miss{display:inline-block;padding:1px 6px;border-radius:8px;background:#fbe3c8;color:#7a3e00;font-weight:600;}',
    '#judge-names-note .jr-legend{display:flex;flex-wrap:wrap;align-items:center;gap:4px 16px;margin-top:6px;color:#555;}',
    '#judge-names-note .jr-lg{display:inline-flex;align-items:center;gap:4px;}',
    '#judge-names-note button.jr-mini{all:revert;margin-left:auto;padding:2px 9px;border:1px solid #b9a24f;border-radius:4px;background:#fff;color:#5a4a10;font:600 12px/1.4 -apple-system,BlinkMacSystemFont,"Segoe UI",Helvetica,Arial,sans-serif;cursor:pointer;}',
    '#judge-names-note button.jr-mini:hover{background:#fff3c4;}'
  ];
  // The bar's panels reset every style inside them (against Tabroom's CSS), so repeat the tag styles there.
  st.textContent=rules.concat(rules.filter(r=>/^(\.|a\.)jr-/.test(r)).map(r=>{ const i=r.indexOf('{');
    // Every selector in a list needs the prefix, not just the first.
    return r.slice(0,i).split(',').map(x=>x.startsWith('#')?x:'#judge-ranks-panel '+x).join(',')+r.slice(i); })).join('\n');
  document.head.appendChild(st);
  window.addEventListener('resize',useSpareWidth);
}
// Lets judge tags use the column's real width. Measured with the cap on, so it never takes room from other columns.
function useSpareWidth(){
  const tables=[...document.querySelectorAll('table')].filter(t=>t.querySelector('td > .jr-sessions')&&!t.closest('#judge-ranks-panel'));
  tables.forEach(t=>t.style.removeProperty('--jr-room'));
  const room=tables.map(t=>{ const c=t.querySelector('td > .jr-sessions').parentNode, cs=getComputedStyle(c);
    return Math.floor(c.clientWidth-parseFloat(cs.paddingLeft)-parseFloat(cs.paddingRight)); });
  tables.forEach((t,i)=>{ if(room[i]>390) t.style.setProperty('--jr-room',room[i]+'px'); });
}
// Tabroom's own rank columns (S1 J1, PARL...) repeat what the Judge ranks column shows, and so do the
// tiebreakers after the first; State makes room. These are hidden once everyone's ranks are filled in.
function rawColumns(hs){
  if(!hs.some(x=>/^(Ballots|Judge ranks)$/i.test(x))) return [];
  const isJ=x=>/^(S\d+\s*J\d+|PARL|Parli|P)$/i.test(x);
  const keep=x=>!x||/^(Place|Entry|School|Institution|Code|Name|Seed|Chamber|Section|Room|Ballots|Judge ranks|Break)$/i.test(x);
  // Pages without per-judge columns (most Final Places pages) still get their extra tiebreakers hidden.
  const hide=[]; let first=true;
  hs.forEach((x,i)=>{ if(keep(x)) return; if(isJ(x)||x==='State'){ hide.push(i); return; } if(first){ first=false; return; } hide.push(i); });
  return hide;
}
function headTexts(t){ return [...t.tHead.rows[0].cells].map(c=>c.classList.contains('jr-break')?'Break':c.textContent.trim()); }
// Wide results tables (10 judge columns plus tiebreakers) can be wider than Tabroom's main column, and then run
// under the sidebar. Put each in a box that scrolls sideways instead. Tabroom's sticky header is a separate fixed copy
// of the header row that follows the sideways scroll, so clip it to the box's edges.
function fitTables(){
  document.querySelectorAll('table').forEach(t=>{
    if(/-sticky$/.test(t.id)||!t.tHead||!t.tHead.rows[0]||t.closest('.jr-scroll,#judge-ranks-panel')) return;
    if(!headTexts(t).some(x=>/^(Ballots|Judge ranks|Entry)$/.test(x))) return;
    const box=document.createElement('div'); box.className='jr-scroll';
    t.parentNode.insertBefore(box,t); box.appendChild(t);
    const clip=()=>{ const sw=t.id&&document.getElementById(t.id+'-sticky')?.closest('.tablesorter-sticky-wrapper'); if(!sw) return;
      const b=box.getBoundingClientRect(), r=sw.getBoundingClientRect();
      sw.style.clipPath=`inset(0 ${Math.max(0,r.right-b.right)}px 0 ${Math.max(0,b.left-r.left)}px)`; };
    box.addEventListener('scroll',()=>{ window.dispatchEvent(new Event('scroll')); requestAnimationFrame(clip); });
    window.addEventListener('scroll',()=>requestAnimationFrame(clip),{passive:true});
    window.addEventListener('resize',()=>requestAnimationFrame(clip));
  });
}
function compactColumns(on){
  JR.compact=on; let any=false;
  document.querySelectorAll('table').forEach(t=>{ if(!t.tHead||!t.tHead.rows[0]) return; const hs=headTexts(t);
    if(!hs.some(x=>/^(Judge ranks|Ballots)$/.test(x))) return;
    const hide=new Set(rawColumns(hs)); if(hide.size) any=true;
    t.classList.toggle('jr-compact',on);
    t.querySelectorAll('tr').forEach(r=>[...r.cells].forEach((c,i)=>c.classList.toggle('jr-hide',on&&hide.has(i)))); });
  window.dispatchEvent(new Event('resize'));
  return any;
}
// The note above the table: what happened, a color legend, and the switch for Tabroom's columns.
function legendItem(...parts){ const g=document.createElement('span'); g.className='jr-lg'; g.append(...parts); return g; }
function showNote(before,text){
  addCellStyles();
  const box=document.getElementById('judge-names-note')||document.createElement('div'); box.id='judge-names-note';
  box.style.cssText='margin:8px 0;padding:8px 10px;background:#fff8e1;border:1px solid #e0c060;border-radius:4px;font-size:13px;line-height:1.4;';
  box.textContent='';
  const msg=document.createElement('div'); msg.textContent=text; box.appendChild(msg);
  const lg=document.createElement('div'); lg.className='jr-legend';
  const sp=document.createElement('span'); sp.className='jr-sl jr-sl-split'; sp.textContent='S1';
  const pm=document.createElement('span'); pm.className='jr-p'; pm.textContent='P';
  lg.append(legendItem(...[1,3,5,7,'9+'].map(chip),'rank'),legendItem(sp,'judges 5+ apart'),legendItem(pm,'parliamentarian'));
  const hasRaw=[...document.querySelectorAll('table')].some(t=>t.tHead&&t.tHead.rows[0]&&rawColumns(headTexts(t)).length);
  if(hasRaw){ const b=document.createElement('button'); b.type='button'; b.className='jr-mini';
    const label=()=>{ b.textContent=JR.compact===false?'Fewer columns':'All columns'; };
    label(); b.addEventListener('click',()=>{ compactColumns(JR.compact===false); label(); }); lg.appendChild(b); }
  box.appendChild(lg);
  if(before.parentNode.classList.contains('jr-scroll')) before=before.parentNode;
  before.parentNode.insertBefore(box,before);
}

// ---- export: one line per judge's rank ----
// Names as shown while "Hide other names" is on (ui.js turns it on): everyone except you and the people you track.
// Your own school stays readable on every row (a teammate's row showing "School C" next to yours would give it away).
JR.hide={on:false, keep:new Set(), focus:[], keepSchools:new Set(), names:new Map(), schools:new Map()};
const hideKey=n=>(n||'').replace(/\s+/g,' ').trim().toLowerCase();
function shownName(n){ const h=JR.hide; if(!h.on||!n||h.keep.has(hideKey(n))) return n;
  if(!h.names.has(n)) h.names.set(n,'Competitor\u00a0'+(h.names.size+1)); return h.names.get(n); }
function shownSchool(sc,n){ const h=JR.hide; if(!h.on||!sc||(n&&h.keep.has(hideKey(n)))||h.keepSchools.has(sc)) return sc;
  if(!h.schools.has(sc)){ const k=h.schools.size; h.schools.set(sc,'School\u00a0'+String.fromCharCode(65+k%26)+(k>=26?Math.floor(k/26)+1:'')); }
  return h.schools.get(sc); }
function exportRows(){
  const out=[['Entry','School','Session','Judge','Rank','Role','Session total','Split']];
  // In page order, whatever order the rows were filled in.
  const recs=[...JR.byRow.entries()].filter(([r])=>r.isConnected).sort(([a],[b])=>a.compareDocumentPosition(b)&Node.DOCUMENT_POSITION_FOLLOWING?-1:1).map(([,v])=>v);
  for(const rec of recs) for(const s of rec.sessions){
    if(s.raw) continue; const sp=splitInfo(s)?'yes':'';
    const who=shownName(rec.entry), sch=shownSchool(rec.school,rec.entry);
    s.judges.forEach(j=>out.push([who,sch,s.label,j.name&&j.name!=='?'?j.name:'',j.rank,j.parli?'parliamentarian':'judge',s.total??'',sp]));
    (s.extra||[]).forEach(j=>out.push([who,sch,s.label,j.name,j.rank,'parliamentarian (not counted)',s.total??'',sp]));
  }
  return out;
}
const toCSV=rows=>rows.map(r=>r.map(v=>{const t=String(v??''); return /[",\n]/.test(t)?'"'+t.replace(/"/g,'""')+'"':t;}).join(',')).join('\r\n');
const toTSV=rows=>rows.map(r=>r.map(v=>String(v??'').replace(/[\t\n]/g,' ')).join('\t')).join('\n');
function downloadCSV(rows){
  const name=((document.querySelector('h2,h3')?.textContent||'judge-ranks').trim()+' judge ranks').replace(/[^\w -]+/g,'').trim().replace(/\s+/g,'-')+'.csv';
  const a=document.createElement('a'); a.href=URL.createObjectURL(new Blob([toCSV(rows)],{type:'text/csv'})); a.download=name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(()=>URL.revokeObjectURL(a.href),5000); return name;
}
async function copyText(t){
  try{ await navigator.clipboard.writeText(t); return true; }catch(e){}
  const ta=document.createElement('textarea'); ta.value=t; ta.style.cssText='position:fixed;left:-9999px;top:0;'; document.body.appendChild(ta); ta.select();
  let ok=false; try{ ok=document.execCommand('copy'); }catch(e){} ta.remove(); return ok;
}

// ---- judge view: how one judge ranked their chamber ----
// How closely one judge's ranks followed the rest of the chamber: for each person they ranked, their rank
// against the average of every other judge's (parli included) rank for that person in that session.
function agreement(e){
  const pts=e.rows.filter(r=>Number.isFinite(+r.rank)&&r.otherRanks.length).map(r=>[+r.rank,r.otherRanks.reduce((a,b)=>a+b,0)/r.otherRanks.length]);
  if(pts.length<3) return null;
  const n=pts.length, mx=pts.reduce((a,p)=>a+p[0],0)/n, my=pts.reduce((a,p)=>a+p[1],0)/n;
  let sxy=0,sxx=0,syy=0; pts.forEach(([x,y])=>{sxy+=(x-mx)*(y-my); sxx+=(x-mx)**2; syy+=(y-my)**2;});
  return {r:sxx&&syy?sxy/Math.sqrt(sxx*syy):null, diff:pts.reduce((a,[x,y])=>a+Math.abs(x-y),0)/n, n};
}
// Describes how a judge ranked, not how good they are: judges can rank differently for good reasons (their paradigm).
function agreeWord(r){ return r==null?'n/a':r>=0.7?'very similar':r>=0.4?'similar':r>=0.1?'somewhat different':'very different'; }
function agreePhrase(r){ const w=agreeWord(r); return `their ranks are usually ${w} ${/similar$/.test(w)?'to':'from'} the other judges\u2019 (${r.toFixed(2)})`; }
const capFirst=t=>t.charAt(0).toUpperCase()+t.slice(1);
function agreeText(a){ return a&&a.r!=null?`${capFirst(agreeWord(a.r))} (${a.r.toFixed(2)})`:'Not enough ranks'; }
// Every named judge, grouped by chamber. A judge sits in one chamber per session, so judges who ranked the
// same person in the same session were in the same chamber: that groups them whatever way the page splits
// its tables (by chamber at Glenbrooks, by placing on most Final Places pages).
function judgeIndex(){
  const idx={}, parent={}; let ord=0;
  const find=k=>parent[k]===k?k:(parent[k]=find(parent[k]));
  const rows=[...JR.byRow].filter(([row])=>row.isConnected).sort(([a],[b])=>a.compareDocumentPosition(b)&Node.DOCUMENT_POSITION_FOLLOWING?-1:1);
  for(const [,rec] of rows){
    for(const s of rec.sessions){ if(s.raw) continue;
      const all=[...s.judges.map(j=>({...j})),...(s.extra||[]).map(j=>({...j,parli:true,uncounted:true}))];
      const keys=[];
      all.forEach((j,k)=>{ if(!plainName(j.name)||j.rank==null) return;
        const key=[s.label,j.name,(j.first||'').charAt(0),j.parli?'P':'',s.chamber||''].join('|');
        if(!parent[key]) parent[key]=key;
        const e=idx[key]||(idx[key]={key,name:j.name,first:j.first,parli:j.parli,uncounted:!!j.uncounted,label:s.label,known:s.chamber,chName:s.chamberName,ord:ord++,rows:[]});
        // A judge with no rank here presided as parliamentarian without ranking: named once under the table, not per row.
        const others=all.filter((o,m)=>m!==k&&o.rank!=null);
        all.forEach(o=>{ if(o.rank==null&&plainName(o.name)) (e.noRank=e.noRank||new Set()).add(o.name+(o.parli?'|P':'')); });
        e.rows.push({entry:rec.entry,school:rec.school,rank:j.rank,total:s.total,others,otherRanks:others.map(o=>+o.rank).filter(Number.isFinite)});
        keys.push(key); });
      keys.slice(1).forEach(k=>{ const a=find(keys[0]), b=find(k); if(a!==b) parent[b]=a; });
    }
  }
  const groups={}; Object.values(idx).forEach(e=>{ const g=find(e.key); (groups[g]=groups[g]||[]).push(e); });
  const bySession={}; Object.values(groups).forEach(g=>{ g.ord=Math.min(...g.map(e=>e.ord)); (bySession[g[0].label]=bySession[g[0].label]||[]).push(g); });
  Object.values(bySession).forEach(gs=>{ gs.sort((a,b)=>a.ord-b.ord); let n=0;
    gs.forEach(g=>{ const known=g.find(e=>e.known)?.known, nm=g.find(e=>e.chName)?.chName;
      const no=known?+known.split('-')[1]+1:++n;
      const label=nm||'chamber '+no;
      g.forEach(e=>{ e.chamberNo=no; e.chamberLabel=label; e.group=g; e.agree=agreement(e); }); }); });
  return Object.values(idx).sort((a,b)=>roundCmp(a.label,b.label)||a.chamberNo-b.chamberNo||a.group.ord-b.group.ord||(a.parli?1:0)-(b.parli?1:0)||a.name.localeCompare(b.name));
}
function judgeLabel(e){ return `${e.name}${e.parli?' (parli)':''}, ${e.label}, ${e.chamberLabel}`; }
function showJudgePanel(anchor){
  const list=judgeIndex();
  let p=document.getElementById('judge-ranks-panel');
  if(!p){ p=document.createElement('div'); p.id='judge-ranks-panel'; anchor.parentNode.insertBefore(p,anchor.nextSibling); }
  if(!list.length){ p.innerHTML=''; const m=document.createElement('div'); m.textContent='No judge names on this page yet, so there is nothing to show by judge.'; p.appendChild(m); return; }
  p.innerHTML='<div class="jr-ptop"><span class="jr-label">How one judge ranked their chamber</span><select aria-label="Judge"></select><button type="button" class="jr-btn jr-light jr-close" data-a="close">Close</button></div><div class="jr-pbody"></div>';
  const sel=p.querySelector('select'), body=p.querySelector('.jr-pbody');
  let lastGroup=null, og=null;
  list.forEach((e,i)=>{ const g=e.label+', '+e.chamberLabel+' ('+e.group.filter(x=>!x.parli).map(x=>x.name).sort().join(', ')+')';
    if(e.group!==lastGroup){ og=document.createElement('optgroup'); og.label=g; sel.appendChild(og); lastGroup=e.group; }
    const o=document.createElement('option'); o.value=i; o.textContent=e.name+(e.parli?' (parli)':'')+(e.agree&&e.agree.r!=null?', '+agreeWord(e.agree.r):'')+' ('+e.rows.length+' ranked)'; og.appendChild(o); });
  const draw=()=>{ const e=list[+sel.value]; body.textContent='';
    const h=document.createElement('div'); h.className='jr-phead'; h.append(judgeLabel(e)+' ');
    const a=judgeNode(e); a.textContent='Paradigm'; h.append(a); body.appendChild(h);
    // The extension adds this judge's record at other tournaments (season.js); the console snippet doesn't.
    if(JR.judgeExtra){ const x=document.createElement('div'); x.className='jr-pnote'; body.appendChild(x); JR.judgeExtra(e,x).catch(()=>x.remove()); }
    // How each judge in this chamber lined up with the others.
    const ag=document.createElement('table'); ag.className='jr-ptable jr-agree';
    ag.innerHTML='<thead><tr><th>Judge</th><th title="Correlation between this judge\u2019s ranks and the average of the other judges\u2019 ranks for the same people: 1 is perfect agreement, 0 is none, below 0 is the opposite order">Ranks like the others?</th><th title="On average, how many ranks this judge was from the other judges\u2019 average for the same person">Avg. ranks apart</th><th>People</th></tr></thead><tbody></tbody>';
    e.group.slice().sort((x,y)=>(y.agree?.r??-9)-(x.agree?.r??-9)).forEach(x=>{ const tr=document.createElement('tr'); if(x===e) tr.className='jr-sel';
      [x.name+(x.parli?' (parli)':''),agreeText(x.agree),x.agree?x.agree.diff.toFixed(1):'',String(x.rows.length)].forEach(v=>{const c=document.createElement('td'); c.textContent=v; tr.appendChild(c);}); ag.tBodies[0].appendChild(tr); });
    const cap=document.createElement('div'); cap.className='jr-pnote'; cap.textContent='One session is a small sample, and judges can rank differently for good reasons. Their paradigm often says why.';
    body.append(ag,cap);
    const cap2=document.createElement('div'); cap2.className='jr-phead'; cap2.textContent=`${e.name}\u2019s ranks`; body.appendChild(cap2);
    const t=document.createElement('table'); t.className='jr-ptable';
    t.innerHTML='<thead><tr><th>Rank</th><th>Entry</th><th>School</th><th>Other judges</th><th>Session total</th></tr></thead><tbody></tbody>';
    e.rows.slice().sort((x,y)=>x.rank-y.rank||x.entry.localeCompare(y.entry)).forEach(r=>{
      const tr=document.createElement('tr'); const td=v=>{const c=document.createElement('td'); if(v instanceof Node) c.appendChild(v); else c.textContent=v??''; tr.appendChild(c);};
      td(chip(r.rank)); td(shownName(r.entry)); td(shownSchool(r.school,r.entry)); const o=document.createElement('span'); o.className='jr-tags'; [...r.others].sort((x,y)=>(x.parli?1:0)-(y.parli?1:0)).forEach(x=>o.appendChild(pill({...x,name:x.name==='?'?'':x.name},!!x.uncounted))); td(o); td(r.total); t.tBodies[0].appendChild(tr); });
    body.appendChild(t);
    (e.noRank?[...e.noRank]:[]).forEach(k=>{ const [nm,P]=k.split('|'); const d=document.createElement('div'); d.className='jr-pnote';
      d.textContent=`${nm} ${P?'was the parliamentarian and ':''}gave no ranks in this session.`; body.appendChild(d); });
    const n=document.createElement('div'); n.className='jr-pnote'; n.textContent=e.uncounted?'This parliamentarian\u2019s ranks aren\u2019t counted in the session totals.':'This lists only the people we know had this judge.'; body.appendChild(n); };
  sel.addEventListener('change',draw);
  p.querySelector('[data-a="close"]').addEventListener('click',()=>p.remove());
  draw(); p.scrollIntoView({block:'nearest'});
}

// ---- who advanced: compares this results page with the next round's results ----
const LEVELS=[[/octo/i,1],[/quarter|qtr/i,2],[/semi/i,3],[/final/i,4]];
function levelOf(label){ if(/place|bid|speaker|award|qualif/i.test(label)) return -1; for(const [re,n] of LEVELS) if(re.test(label)) return n; return /prelim|session|round|chamber/i.test(label)?0:-1; }
const resultLinks=()=>[...document.querySelectorAll('a[href*="event_results.mhtml"]')].map(a=>({label:a.textContent.replace(/\s+/g,' ').trim(),url:new URL(a.getAttribute('href'),location.href)}));
// This page's name in the sidebar ("Prelim Chamber Results", "Final Places"...).
function resultLabel(){
  const here=new URLSearchParams(location.search).get('result_id');
  return resultLinks().find(l=>l.url.searchParams.get('result_id')===here)?.label||[...document.querySelectorAll('h4,h5')].map(h=>h.textContent.trim()).find(t=>/results|places/i.test(t))||'';
}
// Whether this page has a next round to compare with, read from the sidebar's results links.
function breakCheck(){
  const links=resultLinks(), cur=resultLabel();
  const lv=levelOf(cur);
  if(lv<0) return {error:`This page (${cur||'unknown results'}) isn't a round of chambers, so there's no next round to compare with.`};
  const next=links.filter(l=>levelOf(l.label)>lv).sort((a,b)=>levelOf(a.label)-levelOf(b.label))[0];
  if(!next) return {error:lv===4?'These are the finals, so nobody advances from here.':'This tournament hasn\u2019t posted results for the next round, so I can\u2019t tell who advanced.'};
  return {cur,next};
}
async function breakInfo(P,tid){
  const nn=t=>(t||'').replace(/\s+/g,' ').trim().toLowerCase();
  const ck=breakCheck(); if(ck.error) return ck;
  const {cur,next}=ck;
  const d=(await P(next.url.pathname+next.url.search)).doc;
  const adv=new Set();
  d.querySelectorAll('table').forEach(t=>{ const h=t.tHead&&t.tHead.rows[0]; if(!h) return; const i=[...h.cells].findIndex(c=>c.textContent.trim()==='Entry'); if(i<0) return;
    [...(t.tBodies[0]?.rows||[])].forEach(r=>{ const n=nn(r.cells[i]?.textContent); if(n) adv.add(n); }); });
  if(!adv.size) return {error:`Couldn\u2019t read the entries on the ${next.label} page.`};
  return {adv, cur, next:next.label};
}
// Adds a "Break" column: who advanced, and for everyone else how far they were from the last person in
// their chamber who did, using the tournament's own first tiebreaker column (e.g. RkPm).
function drawBreak(info){
  const nn=t=>(t||'').replace(/\s+/g,' ').trim().toLowerCase();
  let shown=0, tbName='';
  document.querySelectorAll('table').forEach(t=>{
    if(/-sticky$/.test(t.id)) return; const h=t.tHead&&t.tHead.rows[0]; if(!h||!t.tBodies[0]) return;
    const hs=[...h.cells].map(c=>c.classList.contains('jr-break')?'':c.textContent.trim());
    const ei=hs.indexOf('Entry'); if(ei<0) return;
    const pi=hs.indexOf('Place'); const lastJ=Math.max(-1,...hs.map((x,i)=>/^(S\d+\s*J\d+|PARL|Parli|P)$/i.test(x)?i:-1));
    const rows=[...t.tBodies[0].rows]; const num=(r,i)=>{const m=(r.cells[i]?.textContent||'').trim().match(/^-?\d+(\.\d+)?$/); return m?+m[0]:null;};
    let ti=hs.findIndex((x,i)=>i>lastJ&&lastJ>=0&&x&&!/^(Ballots|Judge ranks|Place|Entry|School|State|Institution)$/i.test(x)&&rows.every(r=>num(r,i)!=null));
    if(ti<0) ti=pi; if(ti<0) return; tbName=hs[ti];
    // Lower is better unless the column falls as Place rises.
    let lower=true; if(pi>=0&&ti!==pi){ const s=rows.filter(r=>num(r,pi)!=null&&num(r,ti)!=null).sort((a,b)=>num(a,pi)-num(b,pi)); if(s.length>1&&num(s[0],ti)>num(s[s.length-1],ti)) lower=false; }
    const better=(a,b)=>lower?a<b:a>b;
    // Group by a Chamber column when one table holds several chambers.
    const ci=hs.findIndex(x=>/^(Chamber|Section|Room)$/i.test(x));
    const groups={}; rows.forEach(r=>{const g=ci>=0?(r.cells[ci]?.textContent||'').trim():'all'; (groups[g]=groups[g]||[]).push(r);});
    if(!h.querySelector('th.jr-break')){ const th=document.createElement('th'); th.className='jr-break'; th.textContent='Break'; h.appendChild(th);
      const sticky=document.getElementById(t.id+'-sticky'); const sh=sticky?.tHead?.rows[0]; if(sh&&!sh.querySelector('th.jr-break')){ sh.appendChild(th.cloneNode(true)); } }
    const fmt=v=>Number.isInteger(v)?String(v):v.toFixed(2).replace(/\.?0+$/,'');
    for(const g of Object.values(groups)){
      const advRows=g.filter(r=>info.adv.has(nn(entryText(r.cells[ei]))));
      const vals=advRows.map(r=>num(r,ti)).filter(v=>v!=null);
      const cut=vals.length?vals.reduce((a,b)=>better(a,b)?b:a):null; // the last person in who advanced
      g.forEach(r=>{
        let c=r.querySelector('td.jr-break'); if(!c){ c=document.createElement('td'); c.className='jr-break'; r.appendChild(c); }
        c.textContent=''; const v=num(r,ti); const b=document.createElement('span');
        if(advRows.includes(r)){ b.className='jr-adv'; b.textContent='Advanced'; c.appendChild(b); }
        else if(cut==null||v==null){ c.textContent='Didn\u2019t advance'; }
        else { const gap=Math.abs(v-cut);
          b.className='jr-miss';
          if(v===cut){ b.textContent='Tied on '+hs[ti]; b.title=`Same ${hs[ti]} as the last person in this chamber who advanced; lost on a later tiebreaker.`; }
          else if(better(v,cut)){ b.textContent='Didn\u2019t advance'; b.title=`Better ${hs[ti]} than someone who advanced; the tournament may use other rules.`; }
          else { b.textContent=`Missed by ${fmt(gap)}`; b.title=`${hs[ti]} ${fmt(v)}; the last person in this chamber to advance had ${fmt(cut)}.`; }
          c.appendChild(b); }
        shown++; });
    }
  });
  return {shown, tbName};
}
