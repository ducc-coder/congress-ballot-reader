(async () => {
// ---- core logic (no DOM) ----
function parseR(s){
  const segs=s.replace(/\s+/g,'').split(')').filter(x=>x.startsWith('R'));
  const out=[]; let expect=1;
  for(const seg of segs){
    const m=seg.match(/^R(\d+)\|(.*)\|\((\d+)$/); if(!m){out.push({raw:seg+')'});continue;}
    const head=m[1], rest=m[2]===''?[]:m[2].split('|').map(Number), total=+m[3];
    let best=null;
    for(let k=1;k<head.length;k++){
      const rd=+head.slice(0,k), first=+head.slice(k);
      const ranks=[first,...rest]; const sum=ranks.reduce((a,b)=>a+b,0);
      const score=(sum===total?2:0)+(rd===expect?1:0);
      if(!best||score>best.score) best={score,round:rd,ranks,total};
    }
    out.push(best); expect=best.round+1;
  }
  return out;
}
// Name each slot of each session using the user's own ballots.
// userSess: {s:[ranks]}, hist: {s:{chamber, judges:[{name,rank}]}}
function cap(n){return n.replace(/(^|[\s'-])([a-z])/g,(m,a,b)=>a+b.toUpperCase());}
// Label one row: a tied pair of judges is ambiguous only when this row's ranks from them differ.
function labelRow(nm, ranks){
  const out=ranks.map(String); const done=new Set();
  nm.forEach((x,k)=>{ if(done.has(k)) return; if(Array.isArray(x)){ const grp=nm.map((y,i)=>Array.isArray(y)&&y.join()===x.join()?i:-1).filter(i=>i>=0); grp.forEach(i=>done.add(i));
      const same=grp.every(i=>ranks[i]===ranks[grp[0]]);
      grp.forEach((i,j)=>{ out[i]=same?`${x[j]} ${ranks[i]}`:`${x.join(' or ')} ${ranks[i]}`; }); }
    else out[k]=x?`${x} ${ranks[k]}`:`? ${ranks[k]}`; });
  return out.join(', ');
}
// The same labels as data: [{name, rank, parli}], name '?' for an unknown judge, "A or B" when it can't tell.
function labelParts(nm, ranks){
  return labelRow(nm, ranks).split(', ').map((t,i)=>{ const m=t.match(/^(.*) (\d+)$/); const name=m?m[1]:t;
    const parli=/ \(parli\)$/.test(name); return {name:parli?name.replace(/ \(parli\)$/,''):name, rank:ranks[i], parli}; });
}
// Tabroom orders each session's judges by internal judge ID. A judge who appears in more than one
// of your sessions links those sessions' orders, which can settle a tie.
function resolveTies(names){
  for(let pass=0;pass<5;pass++){
    const edges={}; const add=(a,b)=>{(edges[a]=edges[a]||new Set()).add(b)};
    for(const nm of Object.values(names)) nm.forEach((x,i)=>nm.forEach((y,j)=>{ if(i>=j||!x||!y) return;
      const A=Array.isArray(x)?x:[x], B=Array.isArray(y)?y:[y];
      if(Array.isArray(x)&&Array.isArray(y)&&x.join()===y.join()) return;
      A.forEach(a=>B.forEach(b=>{ if(a===b) return;
        const ai=nm.map((z,k)=>(Array.isArray(z)?z:[z]).includes(a)?k:-1).filter(k=>k>=0), bi=nm.map((z,k)=>(Array.isArray(z)?z:[z]).includes(b)?k:-1).filter(k=>k>=0);
        if(Math.max(...ai)<Math.min(...bi)) add(a,b); }));
    }));
    const below=(a,b)=>{const seen=new Set([a]),st=[a];while(st.length){const u=st.pop();for(const v of (edges[u]||[])){if(v===b)return true;if(!seen.has(v)){seen.add(v);st.push(v);}}}return false;};
    let changed=false;
    for(const nm of Object.values(names)){ const done=new Set();
      nm.forEach((x,k)=>{ if(!Array.isArray(x)||done.has(k)) return;
        const slots=nm.map((y,i)=>Array.isArray(y)&&y.join()===x.join()?i:-1).filter(i=>i>=0); slots.forEach(i=>done.add(i));
        const order=x.slice().sort((a,b)=>below(a,b)?-1:below(b,a)?1:0);
        const total=order.every((a,i)=>i===0||below(order[i-1],a));
        if(total){ slots.forEach((i,j)=>nm[i]=order[j]); changed=true; } });
    }
    if(!changed) break;
  }
  return names;
}
function nameSlots(userSess, hist){
  const names={};
  for(const s of Object.keys(hist)){
    const ranks=userSess[s]; if(!ranks) continue;
    const js=hist[s].judges.filter(j=>j.rank!=null);
    names[s]=ranks.map(v=>{const c=js.filter(j=>j.rank===v).map(j=>cap(j.name.split(',')[0].trim())); return c.length===1?c[0]:c.length?c:null;});
  }
  return resolveTies(names);
}
// Find who was in the user's chamber for a group of sessions, by exact cover:
// in every judge slot, ranks 1-10 appear exactly once and ranks 12+ at most once.
function findChamber(entries, userName, sessions, cap=300){
  const slots=[]; for(const s of sessions){const r=entries[userName]?.[s]; if(!r) return null; r.forEach((_,k)=>slots.push([s,k]));}
  const cand=Object.keys(entries).filter(n=>sessions.every(s=>entries[n][s]&&entries[n][s].length===entries[userName][s].length));
  const items=n=>{const p=[],q=[];slots.forEach(([s,k],i)=>{const v=entries[n][s][k]; if(v<=10)p.push(i+':'+v); else if(v>=12)q.push(i+':'+v);});return{p,q};};
  const I={}; cand.forEach(n=>I[n]=items(n));
  const primary=new Set(); slots.forEach((_,i)=>{for(let v=1;v<=10;v++)primary.add(i+':'+v)});
  const coverers={}; for(const it of primary) coverers[it]=[];
  cand.forEach(n=>I[n].p.forEach(it=>coverers[it]&&coverers[it].push(n)));
  const optional=cand.filter(n=>I[n].p.length===0);
  const covered=new Set(), usedSec=new Set(), chosen=[]; const sols=[];
  const fits=n=>I[n].p.every(it=>primary.has(it)&&!covered.has(it))&&I[n].q.every(it=>!usedSec.has(it));
  const take=n=>{I[n].p.forEach(it=>covered.add(it));I[n].q.forEach(it=>usedSec.add(it));chosen.push(n)};
  const drop=n=>{I[n].p.forEach(it=>covered.delete(it));I[n].q.forEach(it=>usedSec.delete(it));chosen.pop()};
  if(!fits(userName)) return {error:'your own ranks do not fit a single chamber'};
  take(userName);
  (function rec(){
    if(sols.length>=cap) return;
    let best=null,bc=null;
    for(const it of primary){ if(covered.has(it)) continue; const c=coverers[it].filter(n=>!chosen.includes(n)&&fits(n)); if(!best||c.length<bc.length){best=it;bc=c;} if(!c.length) return; }
    if(!best){sols.push(chosen.slice());return;}
    for(const n of bc){take(n);rec();drop(n);}
  })();
  if(!sols.length) return {error:'no consistent chamber found'};
  const cnt={}; sols.forEach(s=>s.forEach(n=>cnt[n]=(cnt[n]||0)+1));
  const sure=Object.keys(cnt).filter(n=>cnt[n]===sols.length), maybe=Object.keys(cnt).filter(n=>cnt[n]<sols.length);
  return {sure, maybe, unplaceable:optional.filter(n=>n!==userName), solutions:sols.length, capped:sols.length>=cap};
}
// Tabroom's "Session N Round results" pages name each judge in a column, chamber by chamber.
async function fetchRoundResults(P,tid){
  let links=[...document.querySelectorAll('a[href*="round_results.mhtml"]')].map(a=>({label:a.textContent,url:new URL(a.getAttribute('href'),location.href)}));
  if(!links.length){ try{
    // The results index shows one event at a time, so look under each Congress event.
    const ix=await P('/index/tourn/results/index.mhtml?tourn_id='+tid);
    const evs=[...(ix.doc.querySelector('select[name=event_id]')?.options||[])].filter(o=>/congress|house|senate|chamber|legis/i.test(o.textContent)).map(o=>o.value).slice(0,4);
    for(const ev of evs){ const e=await P('/index/tourn/results/index.mhtml?tourn_id='+tid+'&event_id='+ev);
      links.push(...[...e.doc.querySelectorAll('a[href*="round_results.mhtml"]')].map(a=>({label:a.textContent,url:new URL(a.getAttribute('href'),e.url)}))); }
  }catch(e){ if(isSignedOut(e)) throw e; } }
  const seen=new Set(); links=links.filter(l=>{const k=l.url.searchParams.get('round_id'); if(!k||seen.has(k)) return false; seen.add(k); return true;}).slice(0,20);
  const lastName=t=>{const w=t.trim().split(/\s+/); const n=(w.length>1?w.slice(1):w).join(' '); return /[a-z]/.test(n)&&/[A-Z]/.test(n)?n:cap(n.toLowerCase());};
  const pages=[];
  for(const l of links){
    let d; try{ d=(await P(l.url.pathname+l.url.search)).doc; }catch(e){ if(isSignedOut(e)) throw e; continue; }
    const chambers=[]; let cur=null;
    for(const tr of d.querySelectorAll('table tr')){
      const cells=[...tr.cells]; if(cells.length<4) continue;
      if(cells[0].tagName==='TH'){ const hs=cells.map(c=>c.textContent.trim()); const ni=['Name','Entry','Code'].map(h=>hs.indexOf(h)).find(i=>i>=0)??-1; const ji=hs.indexOf('Institution')+1; if(ni<0||ji<1){ cur=null; continue; }
        cur={ni,ji,cols:cells.slice(ji).map(c=>{const tx=c.textContent.trim(), full=c.getAttribute('title')||tx.replace(/^[A-Z]+\d*\s*[–-]\s*/,''); const w=full.trim().split(/\s+/); return {name:lastName(full), first:w.length>1?w[0]:'', parli:/^P\s*[–-]/.test(tx)};}),rows:[]}; chambers.push(cur); continue; }
      if(!cur) continue;
      cur.rows.push({name:(cells[cur.ni]?.textContent||'').replace(/\s+/g,' ').trim().replace(/^[A-Z0-9]{1,4} (?=[A-Z][a-z])/,''), school:(cells[cur.ji-1]?.textContent||'').replace(/\s+/g,' ').trim(), ranks:cells.slice(cur.ji).map(c=>{const m=c.textContent.trim().match(/^\d+/); return m?+m[0]:null;})});
    }
    pages.push({label:l.label.replace(/\s+/g,' ').replace(/\s*Round results\s*$/i,'').trim()||'Round', chambers});
  }
  const key=l=>{const n=+(l.match(/\d+/)||[0])[0]; return /final/i.test(l)?999:/sem/i.test(l)?998+n/100:/qtr|quarter|^q/i.test(l)?997+n/100:(n||500);};
  return pages.sort((a,b)=>key(a.label)-key(b.label));
}
// Match each chamber's named judge columns to the Ballots numbers. The slot order in the Ballots column
// is usually the same for a whole chamber, but not always (at NCFL 2026 some people's slots were in another
// order), so each row is matched on its own: a judge is named for a slot when the ranks agree.
function roundResultNames(pages,entries){
  const out={}, parli={}, chamber={}, first={}; const norm=t=>t.replace(/\s+/g,' ').trim().toLowerCase();
  const byNorm={}; Object.keys(entries).forEach(n=>byNorm[norm(n)]=n);
  const key=a=>a.slice().sort((x,y)=>x-y).join(',');
  pages.forEach((pg,pi)=>pg.chambers.forEach((ch,ci)=>{
    const all=ch.cols.map((c,i)=>i), jc=all.filter(i=>!ch.cols[i].parli), pc=all.filter(i=>ch.cols[i].parli);
    const rows0=ch.rows.map(r=>({name:byNorm[norm(r.name)],ranks:r.ranks})).filter(r=>r.name);
    if(!rows0.length) return;
    const rounds=new Set(); rows0.forEach(r=>Object.keys(entries[r.name]).forEach(k=>rounds.add(k)));
    // Some tournaments count the parliamentarian's rank in the Ballots column, some keep it separate: try both.
    let hit=null;
    for(const use of (pc.length?[jc,all]:[jc])){
      if(!use.length) continue;
      const fits=[];
      for(const s of rounds){
        const rows=rows0.filter(r=>entries[r.name][s]&&entries[r.name][s].length===use.length);
        if(rows.length<Math.max(2,Math.ceil(rows0.length/2))) continue;
        if(rows.every(r=>key(use.map(j=>r.ranks[j]))===key(entries[r.name][s]))) fits.push({s,rows,use});
      }
      if(fits.length===1){ hit=fits[0]; break; }
    }
    if(!hit) return;
    const {s,rows,use}=hit; const label=j=>ch.cols[j].name+(ch.cols[j].parli?' (parli)':'');
    const extra=pc.filter(i=>!use.includes(i));
    out[s]=out[s]||{}; parli[s]=parli[s]||{}; chamber[s]=chamber[s]||{};
    ch.cols.forEach(c=>{ if(c.first) first[s+'|'+c.name]=c.first; });
    rows.forEach(r=>{ const left=use.slice(); out[s][r.name]=entries[r.name][s].map(v=>{const k=left.findIndex(j=>r.ranks[j]===v); return label(left.splice(k,1)[0]);});
      chamber[s][r.name]=pi+'-'+ci;
      const pv=extra.filter(i=>r.ranks[i]!=null).map(i=>({name:ch.cols[i].name, first:ch.cols[i].first, rank:r.ranks[i]})); if(pv.length) parli[s][r.name]=pv; });
  }));
  return {names:out, parli, chamber, first};
}
// For results pages with no Ballots column: each entry's ranks straight from the round results pages.
function roundResultSessions(pages,name){
  const norm=t=>t.replace(/\s+/g,' ').trim().toLowerCase(); const me=norm(name); const out=[];
  pages.forEach((pg,pi)=>pg.chambers.forEach((ch,ci)=>{ const r=ch.rows.find(x=>norm(x.name)===me); if(!r) return;
    const js=ch.cols.map((c,i)=>({name:c.name,first:c.first,parli:c.parli,rank:r.ranks[i]})).filter(j=>j.rank!=null);
    const reg=js.filter(j=>!j.parli), par=js.filter(j=>j.parli);
    out.push({label:pg.label, judges:reg.map(j=>({name:j.name,first:j.first,rank:j.rank})), total:null, extra:par.map(j=>({name:j.name,first:j.first,rank:j.rank})), chamber:pi+'-'+ci}); }));
  return out;
}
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
// The name in an Entry cell, without the extension's own per-row button.
// A cell whose text "Hide other names" swapped (ui.js) keeps the real text in data-jr-name.
function entryText(c){ if(!c) return ''; if(c.dataset&&c.dataset.jrName!=null) return c.dataset.jrName; return [...c.childNodes].filter(n=>!(n.classList&&n.classList.contains('jr-row'))).map(n=>n.textContent).join('').replace(/\s+/g,' ').trim(); }
async function pairingRosters(P,tid,myName){
  // Reads the tournament's posted pairings and returns {round: Set(names in your chamber)}.
  const norm=t=>t.replace(/\s+/g,' ').trim().toLowerCase();
  const me=norm(myName); const out={};
  let idx; try{ idx=await P('/index/tourn/postings/index.mhtml?tourn_id='+tid); }catch(e){ if(isSignedOut(e)) throw e; return out; }
  const links=[...idx.doc.querySelectorAll('a[href*="round_id"]')].map(a=>({label:a.textContent.replace(/\s+/g,' ').trim(),url:new URL(a.getAttribute('href'),idx.url)}));
  const groups={}; links.forEach(l=>{const m=l.label.match(/^(.*?)\s*(Round|Rd|Session)\s*(\d+)$/i); if(!m) return; (groups[m[1]]=groups[m[1]]||[]).push({n:+m[3],url:l.url});});
  const roster=doc=>{for(const tr of doc.querySelectorAll('tr')){const cells=[...tr.cells]; if(cells.length<3) continue; const last=cells[cells.length-1];
      const names=[...last.querySelectorAll('span,a,div')].filter(e=>!e.children.length).map(e=>norm(e.textContent)).filter(Boolean);
      if(names.includes(me)) return new Set(names);} return null;};
  for(const rounds of Object.values(groups)){
    rounds.sort((a,b)=>a.n-b.n);
    const first=await P(rounds[0].url.pathname+rounds[0].url.search); const r0=roster(first.doc);
    if(!r0) continue;
    out[rounds[0].n]=r0;
    for(const r of rounds.slice(1)){const d=await P(r.url.pathname+r.url.search); const ro=roster(d.doc); if(ro) out[r.n]=ro;}
    break;
  }
  return out;
}
// Every Tabroom page is fetched at most once per page view, so after the first click the others are quick.
// Loads a tabroom.com page with the visitor's own sign-in, once per page view (cached), one at a time with a short
// pause between loads so a click never fires a burst of requests at Tabroom.
// Tabroom sends signed-out visitors to its login page; if the sign-in expired after this page was opened, every load
// comes back as that login page, so stop with a clear message (err.jrSignedOut) instead of reading it as empty results.
const SIGNED_OUT='Your Tabroom sign-in has expired. Sign in to Tabroom again in another tab, then reload this page.';
const isSignedOut=e=>!!(e&&e.jrSignedOut);
let loadChain=Promise.resolve();
function pageGetter(){
  const pc=(window.__judgeRanksPages=window.__judgeRanksPages||{});
  const load=async u=>{
    const r=await fetch(u,{credentials:'include'});
    const to=new URL(r.url);
    if(/^\/user\/login\//.test(to.pathname)||/log ?in/i.test(to.searchParams.get('err')||'')){ const e=new Error(SIGNED_OUT); e.jrSignedOut=true; throw e; }
    return {doc:new DOMParser().parseFromString(await r.text(),'text/html'),url:r.url};
  };
  return u=>pc[u]||(pc[u]=(loadChain=loadChain.catch(()=>{}).then(async()=>{ const x=await load(u); await new Promise(r=>setTimeout(r,250)); return x; })).catch(e=>{delete pc[u]; throw e;}));
}
async function run(opts={}){
  // opts.only: a name, or a Set of names (a team): fill in just those rows (others keep what they showed).
  const nn=t=>(t||'').replace(/\s+/g,' ').trim().toLowerCase();
  const want=opts.only instanceof Set?new Set([...opts.only].map(nn)):opts.only?new Set([nn(opts.only)]):null;
  const skip=name=>!!want&&!want.has(nn(name));
  let scrolled=false; const mark=r=>{ r.style.background='#fff3b0'; if(opts.scroll!==false&&!scrolled){ r.scrollIntoView({block:'center'}); scrolled=true; } };
  const schoolCol=hs=>{ const i=hs.findIndex(h=>/^(School|Institution)$/.test(h)); return i; };
  addCellStyles();
  const keep=(r,ti,name,school,sessions)=>JR.byRow.set(r,{entry:name,school,table:ti,sessions});
  const say=m=>{ if(opts.say) opts.say(m); else alert(m); };
  const P=pageGetter();
  const tid=new URLSearchParams(location.search).get('tourn_id');
  // 1. read the Ballots column of every results table on this page
  const tables=[];
  document.querySelectorAll('table').forEach(t=>{
    const head=t.tHead&&t.tHead.rows[0]; if(!head) return;
    const hs=[...head.cells].map(c=>c.textContent.trim());
    const bi=[...head.cells].findIndex(c=>{const x=c.textContent.trim(); return x==='Ballots'||(x==='Judge ranks'&&!c.classList.contains('judge-ranks'));}); if(bi<0) return;
    let ei=hs.indexOf('Entry'); if(ei<0) ei=1;
    tables.push({t,bi,ei,si:schoolCol(hs)});
  });
  // Round results pages are fetched once per page view, so a second click doesn't load them again.
  const cache=(window.__judgeRanksCache=window.__judgeRanksCache||{});
  let RP=cache['rp'+tid]||[]; if(!cache['rp'+tid]){ try{ RP=await fetchRoundResults(P,tid); cache['rp'+tid]=RP; }catch(e){ if(isSignedOut(e)) throw e; } }
  if(!tables.length){
    // No Ballots column: build the column from the round results pages instead.
    const ets=[...document.querySelectorAll('table')].filter(t=>t.tHead&&t.tHead.rows[0]&&[...t.tHead.rows[0].cells].some(c=>c.textContent.trim()==='Entry'));
    if(!RP.length||!ets.length){ say('No Ballots column or round results pages for this tournament.'); return {note:'none'}; }
    let named=0;
    for(const [ti,t] of ets.entries()){
      const hs=[...t.tHead.rows[0].cells].map(c=>c.textContent.trim()); const ei=hs.indexOf('Entry'), si=schoolCol(hs);
      if(!t.querySelector('th.judge-ranks')){ const th=document.createElement('th'); th.className='judge-ranks'; th.textContent='Judge ranks'; t.tHead.rows[0].appendChild(th); }
      for(const r of (t.tBodies[0]?[...t.tBodies[0].rows]:[])){
        let c=r.querySelector('td.judge-ranks'); if(!c){ c=document.createElement('td'); c.className='judge-ranks'; r.appendChild(c); }
        c.style.whiteSpace='normal'; c.style.minWidth='220px'; c.style.width='100%'; c.style.textAlign='left';
        const rn0=entryText(r.cells[ei]); if(skip(rn0)){ if(!c.dataset.shown) c.textContent=''; } else { const ss=roundResultSessions(RP,rn0); fillCell(c,ss); keep(r,ti,rn0,si>=0?entryText(r.cells[si]):'',ss); c.dataset.shown='1'; } if(c.textContent) named++;
        if(opts.only&&!skip(rn0)) mark(r);
      }
    }
    if(!opts.only){ JR.full=true; compactColumns(JR.compact!==false); }
    showNote(ets[0],`This page has no Ballots column, so the ranks for ${named} people come from the posted round results (${RP.map(p=>p.label).join(', ')}).`);
    return {note:'round results'};
  }
  const entries={};
  for(const {t,bi,ei} of tables) for(const r of (t.tBodies[0]?[...t.tBodies[0].rows]:[])){
    const c=r.cells[bi]; if(!c) continue; if(!c.dataset.raw) c.dataset.raw=c.textContent.trim();
    const raw=c.dataset.raw; if(!raw.startsWith('R')) continue;
    const name=entryText(r.cells[ei]); entries[name]=entries[name]||{};
    parseR(raw).forEach(x=>{ if(x.ranks) entries[name][x.round]=x.ranks; });
  }
  // 1b. named judge columns from the tournament's round results pages, when it posts them
  let RR={names:{},parli:{},chamber:{},first:{}}; try{ RR=roundResultNames(RP,entries); }catch(e){}
  // 2. read your own ballots (judge names) from your Tabroom record for this tournament
  let hist=null, note='';
  const jsonOnly=!Object.keys(entries).length;
  try{
    const home=await P('/user/home.mhtml');
    const links=[...home.doc.querySelectorAll('a[href*="history.mhtml"]')].map(a=>new URL(a.getAttribute('href'),home.url)).filter(u=>u.searchParams.get('tourn_id')===tid);
    for(const u of links){
      const h=await P(u.pathname+u.search);
      const rows=[...h.doc.querySelectorAll('tr')].filter(tr=>tr.cells.length>2&&/judge|rank/i.test(tr.innerHTML)&&tr.querySelector('[title]'));
      const sess=rows.reverse().map((tr,i)=>{
        const judges=[]; let cur=null;
        tr.querySelectorAll('[title]').forEach(el=>{const ti=el.getAttribute('title').trim();
          if(ti==='Rank'){ if(cur){const v=parseInt(el.textContent.trim(),10); cur.rank=isNaN(v)?null:v;} }
          else if(ti!=='Points'&&!/RFD|Comment|Feedback/i.test(ti)&&ti.includes(',')){ if(!cur||cur.name!==ti){cur={name:ti,rank:null};judges.push(cur);} }
        });
        const chamber=([...tr.cells].map(c=>c.textContent.trim()).find(t=>/^(Chamber|Room|Section)\b/i.test(t)&&t.length<30)||'');
        return {round:i+1, chamber, judges};
      }).filter(x=>x.judges.length);
      if(sess.length){ hist={}; sess.forEach(x=>hist[x.round]=x); break; }
    }
  }catch(e){ if(isSignedOut(e)) throw e; note='Could not read your ballots ('+e.message+').'; }
  // 3. find which row is you, name the judge slots, and work out your chamber
  let me=null, slotNames={}, groups={}, members={}, histParli={}, histUncounted={};
  if(hist){
    const key=a=>a.slice().sort((x,y)=>x-y).join(',');
    me=Object.keys(entries).find(n=>Object.values(hist).every(h=>{const mine=h.judges.filter(j=>j.rank!=null).map(j=>j.rank); return !mine.length||entries[n][h.round]&&key(entries[n][h.round])===key(mine);}));
    if(me){
      JR.me=me;
      slotNames=nameSlots(entries[me],hist);
      // Your ballots never say who presided. A judge listed with no rank, in a session where the Ballots column
      // has one rank fewer than judges listed, is the parliamentarian whose rank isn't counted. The same person
      // in another session of that chamber presided there too (Holly 2026: Ravi, no rank in S1, counted in S2).
      { const last=n=>cap(n.split(',')[0].trim()), pres={};
        Object.values(hist).forEach(h=>{ const blank=h.judges.filter(j=>j.rank==null);
          if(blank.length===1&&entries[me][h.round]&&h.judges.length-1===entries[me][h.round].length){
            (pres[h.chamber]=pres[h.chamber]||new Set()).add(last(blank[0].name));
            histUncounted[h.round]={name:last(blank[0].name), first:(blank[0].name.split(',')[1]||'').trim(), rank:null}; } });
        Object.values(hist).forEach(h=>{ if(pres[h.chamber]) histParli[h.round]=pres[h.chamber]; }); }
      Object.values(hist).forEach(h=>{if(entries[me][h.round]) (groups[h.chamber||('r'+h.round)]=groups[h.chamber||('r'+h.round)]||[]).push(h.round)});
      let rosters={}; try{ rosters=await pairingRosters(P,tid,me); }catch(e){ if(isSignedOut(e)) throw e; }
      const norm=t=>t.replace(/\s+/g,' ').trim().toLowerCase();
      const fromPairings=[];
      // Only trust the shared slot order if every slot reads as one judge's ballot (no rank 1-10 given twice).
      const oneOrder=(names,s)=>{const n=(entries[me][s]||[]).length; for(let k=0;k<n;k++){const v=names.map(x=>entries[x][s]?.[k]).filter(v=>v!=null); const mx=Math.max(...v); const real=v.filter(x=>x<mx); if(new Set(real).size!==real.length) return false;} return true;};
      for(const s of Object.keys(slotNames)){ const ro=rosters[s]; if(!ro) continue; const m=Object.keys(entries).filter(n=>ro.has(norm(n))&&entries[n][s]&&entries[n][s].length===entries[me][s]?.length);
        if(!oneOrder(m,s)){ members[s]=new Set([me]); note+=` For session ${s}, only your row shows judge names.`; fromPairings.push(s); continue; }
        members[s]=new Set(m); fromPairings.push(s); }
      if(fromPairings.length) note+=` For session${fromPairings.length>1?'s':''} ${fromPairings.join(', ')}, the posted pairings say who was in your chamber.`;
      for(const [g,ss0] of Object.entries(groups)){
        const ss=ss0.filter(s=>!fromPairings.includes(String(s)));
        if(!ss.length) continue;
        const r=findChamber(entries,me,ss);
        // The key is the chamber's name, or "r"+round when your ballots don't name it.
        const where='your chamber'+(/^r\d+$/.test(g)?'':` (${g})`);
        if(!r||r.error){ note+=` Couldn\u2019t tell who else was in ${where}, so only your row shows judge names.`; continue; }
        const set=new Set(r.sure); ss.forEach(s=>members[s]=set);
        // People whose ranks fit your chamber and another one too: they keep their ranks, without names.
        const more=r.maybe.length+r.unplaceable.length;
        note+=` Judge names are shown for the ${set.size===1?'one person':set.size+' people'} in ${where}.`+(more?` ${more} more ${more===1?'person':'people'} might have been in it too, but there\u2019s no way to be sure, so only their ranks are shown.`:'');
      }
    } else note+=' Could not find your row on this page, so judge names are left off.';
  } else if(!note) note='Could not find your ballots for this tournament, so judge names are left off.';
  if(jsonOnly) note='Judge names from this page.';
  // 4. draw the column
  // Big national pages: JSON with each judge's "Last,F" name, and chair:1 for the parliamentarian.
  const jsonSessions=s=>{const o=JSON.parse(s);return Object.entries(o).map(([sess,v])=>{const J=v.judges||{},R=v.results||{};
    const js=Object.keys(R).map(id=>{const full=J[id]?.name||'Judge'; return {name:cap(full.split(',')[0].trim()),first:(full.split(',')[1]||'').trim(),rank:R[id].rank,chair:!!J[id]?.chair};});
    const reg=js.filter(j=>!j.chair).sort((a,b)=>a.name.localeCompare(b.name)),par=js.filter(j=>j.chair);
    return {label:'Session '+sess, judges:reg.map(j=>({name:j.name,first:j.first,rank:j.rank})), total:reg.reduce((a,j)=>a+(+j.rank||0),0), extra:par.map(j=>({name:j.name,first:j.first,rank:j.rank}))};});};
  // Elimination pages (Semi, Final Chamber Results) list only that round in the Ballots column. When the tournament
  // posts round results pages, add each person's earlier sessions from them (prelims, then each elim up to this one),
  // so a finalist's row shows the whole tournament. A JSON session is matched to its round results page by its ranks.
  const pageLv=levelOf(resultLabel()); let combined=0;
  const rpLv=l=>Math.max(0,levelOf(l));
  const withEarlier=(ss,name)=>{
    if(pageLv<1||!RP.length) return ss;
    const sig=x=>[...x.judges,...(x.extra||[])].map(j=>j.rank).sort((a,b)=>a-b).join(',');
    const left=[...ss], out=[];
    roundResultSessions(RP.filter(pg=>rpLv(pg.label)<=pageLv),name).forEach(rs=>{
      const i=left.findIndex(x=>sig(x)===sig(rs));
      if(i>=0){ const x=left.splice(i,1)[0]; out.push({...x,label:rs.label,chamber:rs.chamber}); } else out.push(rs);
    });
    if(out.length>ss.length) combined++;
    return out.concat(left);
  };
  // First names from your own ballots ("Last, First"), for the paradigm links.
  const histFirst={}; if(hist) Object.values(hist).forEach(h=>h.judges.forEach(j=>{const [l,f]=j.name.split(','); if(f) histFirst[h.round+'|'+cap(l.trim())]=f.trim();}));
  // Number the real tables (one per chamber on some pages), not Tabroom's sticky-header copies.
  const tno=new Map(); let tk=0; tables.forEach(({t})=>{ if(t.tBodies[0]&&t.tBodies[0].rows.length) tno.set(t,tk++); });
  tables.forEach(({t,bi,ei,si})=>{ const ti=tno.get(t)??0;
    [...t.querySelectorAll('tr')].forEach(r=>{
      const c=r.cells[bi]; if(!c) return;
      c.style.setProperty('display','table-cell','important'); c.style.whiteSpace='normal'; c.style.minWidth='220px'; c.style.width='100%'; c.style.textAlign='left';
      if(r.parentNode.tagName==='THEAD'){ c.textContent='Judge ranks'; return; }
      const raw=c.dataset.raw||c.textContent.trim(); c.dataset.raw=raw;
      const name=entryText(r.cells[ei]);
      // With one person picked, other rows keep what an earlier click showed, or show their ranks without judge
      // names: Tabroom's own rank columns are hidden either way (see compactColumns below), so nothing is lost.
      if(skip(name)){ if(!c.dataset.shown){ try{ fillCell(c,raw.startsWith('{')?withEarlier(jsonSessions(raw),name):parseR(raw).map(x=>x.ranks?{label:'Session '+x.round,judges:x.ranks.map(v=>({rank:v})),total:x.total,extra:[]}:{raw:x.raw})); }catch(e){ c.textContent=''; } } return; }
      c.dataset.shown='1';
      if(opts.only) mark(r);
      const school=si>=0?entryText(r.cells[si]):'';
      if(raw.startsWith('{')){ try{ const ss=withEarlier(jsonSessions(raw),name); fillCell(c,ss); keep(r,ti,name,school,ss); }catch(e){} return; }
      const ss=parseR(raw).map(x=>{ if(!x.ranks) return {raw:x.raw};
        const rn=RR.names[x.round]&&RR.names[x.round][name];
        const nm=slotNames[x.round], inCh=name===me||(members[x.round]&&members[x.round].has(name));
        const judges=rn?labelParts(rn,x.ranks):(nm&&inCh)?labelParts(nm,x.ranks):x.ranks.map(v=>({rank:v}));
        judges.forEach(j=>{ if(plainName(j.name)) j.first=RR.first[x.round+'|'+j.name]||histFirst[x.round+'|'+j.name]||''; });
        // When the names came from your own ballots, your ballots also give the chamber's name ("Chamber 2"),
        // and who presided, when it can be worked out (see histParli above).
        const fromHist=!rn&&nm&&inCh;
        const chamberName=fromHist&&hist&&hist[x.round]?.chamber||undefined;
        if(fromHist&&histParli[x.round]) judges.forEach(j=>{ if(histParli[x.round].has(j.name)) j.parli=true; });
        const extra=rn?((RR.parli[x.round]&&RR.parli[x.round][name])||[]):fromHist&&histUncounted[x.round]?[{...histUncounted[x.round]}]:[];
        return {label:'Session '+x.round, judges, total:x.total, extra, chamber:RR.chamber[x.round]&&RR.chamber[x.round][name], chamberName}; });
      fillCell(c,ss); keep(r,ti,name,school,ss);
      if(name===me) c.style.fontWeight='bold';
    });
  });
  document.querySelectorAll('table').forEach(t=>{const head=t.tHead&&t.tHead.rows[0]; if(!head) return; [...head.cells].forEach(c=>{if(c.textContent.trim()==='Ballots'){c.style.setProperty('display','table-cell','important');c.textContent='Judge ranks';}})});
  if(combined) note=`Earlier sessions (${RP.filter(pg=>rpLv(pg.label)<pageLv).map(p=>p.label).join(', ')}) added from the round results pages. `+note;
  const rrS=Object.keys(RR.names);
  if(rrS.length) note=`Judge names for everyone in session${rrS.length>1?'s':''} ${rrS.join(', ')} come from the tournament's posted round results pages.`+(rrS.length&&Object.keys(slotNames).every(s=>rrS.includes(s))?'':' '+note.trim());
  // Every row's Judge ranks cell now holds its ranks, so Tabroom's own rank columns only repeat them: hide them,
  // or the table runs under the sidebar. "Show all Tabroom columns" in the note brings them back.
  if(!opts.only) JR.full=true;
  compactColumns(JR.compact!==false);
  showNote(tables[0].t,(note.trim()||'Done.'));
  return {note};
}
await run();
})();
