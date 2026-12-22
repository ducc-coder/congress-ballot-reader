// Congress Ballot Reader for Tabroom. Everything runs in your browser; nothing is sent anywhere.
(() => {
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
// ---- season tracker and judge history (extension only) ----
// Saved in chrome.storage.local, which belongs to the extension and stays on this computer; nothing is sent anywhere.
// season = {tracked:[names], untracked:[names], auto, tourns:{tid:{name,year,seen}},
//   people:{normName:{name, at:{tid:{school, place, sessions:{label:{judges,extra,total}}, feedback (feedback.js)}}}},
//   judges:{"last|F":{name, first, at:{tid:{"Session 1" or "Session 1 P":{n, r, diff, parli, uncounted}}}}}}
const SEASON_KEY='season';
const normName=n=>(n||'').replace(/\s+/g,' ').trim().toLowerCase();
// One session can be saved under two names: Tabroom's ballots page says "Rd1" where a results page of the same
// tournament says "Session 1". Two sessions with different kinds of name and the same judges giving the same ranks
// are the same session; keep the results page's copy, which marks the parliamentarian.
// Judges with no name (ranks only) say nothing about which session it was, so only named judges count.
const sessSig=ss=>(ss.judges||[]).filter(j=>j.rank!=null&&plainName(j.name)).map(j=>j.name.toLowerCase()+':'+j.rank).sort().join(',');
const labKind=l=>l.replace(/\s*\d+$/,'').toLowerCase();
const sessKeep=ss=>(ss.src==='ballots'?0:4)+((ss.judges||[]).some(j=>j.parli)?2:0)+(ss.total!=null?1:0);
function dupSession(sessions,label,ss){
  const g=sessSig(ss); if(!g) return null;
  return Object.keys(sessions).find(l=>l!==label&&labKind(l)!==labKind(label)&&sessSig(sessions[l])===g)||null;
}
const sameJudge=(a,b)=>{ const x=(a.first||'').charAt(0).toUpperCase(), y=(b.first||'').charAt(0).toUpperCase(); return (a.name||'').toLowerCase()===(b.name||'').toLowerCase()&&(!x||!y||x===y); };
// Many results pages leave the parliamentarian out of sessions where they gave no rank, or don't mark them; the
// ballots page lists them in every session. So when two copies of a session meet, keep who presided from both.
function addPresiders(ss,from){
  let n=0; if(!from) return n; ss.extra=ss.extra||[];
  (from.extra||[]).forEach(o=>{ if(!plainName(o.name)||[...ss.judges,...ss.extra].some(j=>sameJudge(j,o))) return; ss.extra.push({name:o.name,first:o.first||'',rank:o.rank}); n++; });
  (from.judges||[]).forEach(o=>{ const j=o.parli&&plainName(o.name)&&ss.judges.find(x=>!x.parli&&sameJudge(x,o)&&x.rank===o.rank); if(j){ j.parli=true; n++; } });
  return n;
}
function dedupeSessions(a){
  let n=0;
  Object.keys(a.sessions).forEach(l=>{ const ss=a.sessions[l]; if(!ss) return; const d=dupSession(a.sessions,l,ss); if(!d) return;
    const drop=sessKeep(ss)>=sessKeep(a.sessions[d])?d:l; addPresiders(a.sessions[drop===d?l:d],a.sessions[drop]); delete a.sessions[drop]; n++; });
  return n;
}
// Your ballots page never says who presided: the parliamentarian is listed with no rank in the sessions they sat
// through, and with their one rank in the last of them (Princeton 2025: no rank in Sessions 1 and 2, 11 in Session 3).
// So a judge with no rank in one session and an unmarked rank in another session of the same kind is the
// parliamentarian there too. Results pages already mark this (glue.js); this fixes ballots imports.
function markParli(a){
  const ents=Object.entries(a.sessions);
  ents.forEach(([l,ss])=>(ss.judges||[]).forEach(j=>{ if(j.parli||j.rank==null||!plainName(j.name)) return;
    const k=j.name.toLowerCase(), fi=(j.first||'').charAt(0).toUpperCase();
    if(ents.some(([l2,s2])=>l2!==l&&labKind(l2)===labKind(l)&&(s2.extra||[]).some(o=>o.rank==null&&(o.name||'').toLowerCase()===k&&(!fi||!o.first||o.first.charAt(0).toUpperCase()===fi)))) j.parli=true; }));
}
async function seasonLoad(){
  const o=await chrome.storage.local.get(SEASON_KEY); const s=o[SEASON_KEY]||{};
  s.tracked=s.tracked||[]; s.untracked=s.untracked||[]; s.auto=s.auto!==false; s.tourns=s.tourns||{}; s.people=s.people||{}; s.judges=s.judges||{};
  Object.values(s.people).forEach(p=>Object.values(p.at||{}).forEach(a=>{ dedupeSessions(a); markParli(a); }));
  return s;
}
const seasonStore=s=>chrome.storage.local.set({[SEASON_KEY]:s});
function tournInfo(){
  const tid=new URLSearchParams(location.search).get('tourn_id');
  const name=(document.querySelector('h2')?.textContent||'').replace(/\s+/g,' ').trim()||'Tournament '+tid;
  const year=([...document.querySelectorAll('h5')].map(h=>h.textContent).join(' ').match(/\b(20\d\d)\b/)||[])[1]||'';
  return {tid,name,year,result:resultLabel()};
}
// Newest first. Dates come from the signed-in person's own record page (records.js); a results page gives only the
// year, so without a date a tournament goes by its year and then by when it was last opened.
const tournYear=t=>t?.date?new Date(t.date).getFullYear():+t?.year||0;
const byNewest=s=>(a,b)=>{ const x=s.tourns[a]||{}, y=s.tourns[b]||{};
  return tournYear(y)-tournYear(x)||(x.date&&y.date?y.date-x.date:0)||(y.seen||0)-(x.seen||0); };
const tournName=t=>t?t.name+(t.year&&!t.name.includes(t.year)?' '+t.year:''):'another tournament';
function placeOf(row){
  const t=row.closest('table'), h=t&&t.tHead&&t.tHead.rows[0]; if(!h) return '';
  const i=[...h.cells].findIndex(c=>/^Place$/i.test(c.textContent.trim())); return i>=0?(row.cells[i]?.textContent||'').trim():'';
}
const namedCount=x=>(x.judges||[]).filter(j=>plainName(j.name)).length;
// Every saved session of one judge. A judge is "last name|first initial"; one saved with no initial is merged in
// only when that can't mix up two different judges.
function judgeAt(s,j){
  const last=j.name.toLowerCase(), fi=(j.first||'').charAt(0).toUpperCase();
  const all=Object.keys(s.judges).filter(k=>k.split('|')[0]===last);
  const inits=new Set(all.map(k=>k.split('|')[1]).filter(Boolean));
  const keys=fi?all.filter(k=>{const f=k.split('|')[1]; return f===fi||(!f&&inits.size<=1);}):inits.size<=1?all:all.filter(k=>!k.split('|')[1]);
  const out=[]; keys.forEach(k=>Object.entries(s.judges[k].at).forEach(([tid,ss])=>Object.entries(ss).forEach(([label,v])=>out.push({tid,label:label.replace(/ P$/,''),...v}))));
  return out;
}
// How a judge usually ranks is only said once there are AGREE_MIN sessions to go on: one chamber is too few
// to describe a judge by.
const AGREE_MIN=3;
function judgeSummary(s,j,exceptTid){
  const at=judgeAt(s,j).filter(x=>x.tid!==exceptTid); if(!at.length) return null;
  const withR=at.filter(x=>x.r!=null), w=withR.reduce((a,x)=>a+x.n,0);
  return {tourns:[...new Set(at.map(x=>x.tid))], sessions:at.length, people:at.reduce((a,x)=>a+x.n,0),
    r:w&&withR.length>=AGREE_MIN?withR.reduce((a,x)=>a+x.r*x.n,0)/w:null, rSessions:withR.length, parli:at.filter(x=>x.parli).length};
}
// Saves what this page shows: tracked people's sessions, and (once everyone is filled in) every judge's numbers.
async function seasonSave(){
  const t=tournInfo(); if(!t.tid||!JR.byRow.size) return null;
  const s=await seasonLoad();
  if(JR.me&&!s.tracked.some(n=>normName(n)===normName(JR.me))&&!s.untracked.includes(normName(JR.me))) s.tracked.push(JR.me);
  const tracked=new Set(s.tracked.map(normName)); const saved=[];
  for(const [row,rec] of JR.byRow){ if(!row.isConnected||!tracked.has(normName(rec.entry))) continue;
    const p=s.people[normName(rec.entry)]||(s.people[normName(rec.entry)]={name:rec.entry,at:{}});
    const a=p.at[t.tid]||(p.at[t.tid]={school:rec.school,sessions:{}});
    rec.sessions.forEach(x=>{ if(x.raw) return; const old=a.sessions[x.label];
      // Don't swap judge names for bare numbers when another page of the same tournament named them.
      if(old&&namedCount(old)>namedCount(x)) return;
      a.sessions[x.label]={judges:x.judges.map(j=>({name:j.name,first:j.first||'',rank:j.rank,parli:!!j.parli})),extra:(x.extra||[]).map(j=>({name:j.name,first:j.first||'',rank:j.rank})),total:x.total??null}; addPresiders(a.sessions[x.label],old); });
    if(/final places/i.test(t.result)){ const pl=placeOf(row); if(pl) a.place=pl; }
    dedupeSessions(a);
    delete a.from;   // saved from a results page now, so a later ballots import won't overwrite it (records.js)
    if(!a.school) a.school=rec.school;
    saved.push(rec.entry); }
  let judges=0;
  if(JR.full) for(const e of judgeIndex()){
    const k=e.name.toLowerCase()+'|'+(e.first||'').charAt(0).toUpperCase();
    const J=s.judges[k]||(s.judges[k]={name:e.name,first:e.first||'',at:{}}); if(e.first&&!J.first) J.first=e.first;
    (J.at[t.tid]=J.at[t.tid]||{})[e.label+(e.parli?' P':'')]={n:e.rows.length,r:e.agree?.r??null,diff:e.agree?.diff??null,parli:!!e.parli,uncounted:!!e.uncounted};
    judges++; }
  if(!saved.length&&!judges) return null;
  s.tourns[t.tid]={...s.tourns[t.tid],name:t.name,year:t.year,seen:Date.now()};
  await seasonStore(s);
  return {s,saved:[...new Set(saved)],judges,t};
}
// A parliamentarian gives one rank for all the sessions they presided over, so a session where they have no rank
// isn't a missing rank. Folds those sessions into the rank they gave: "S1\u2013S2: 7 (parli)", or "no rank" once if
// they never gave one. list: [{tid,label,rank,parli}]; returns one entry per rank, in tournament order.
const byLabel=roundCmp;
function foldParli(list){
  const byT=new Map(); list.forEach(x=>{ if(!byT.has(x.tid)) byT.set(x.tid,[]); byT.get(x.tid).push(x); });
  const out=[];
  byT.forEach((es,tid)=>{ es=[...es].sort((a,b)=>byLabel(a.label,b.label));
    const un=es.filter(x=>x.rank==null), rk=es.filter(x=>x.rank!=null);
    const pr=rk.filter(x=>x.parli), one=pr.length===1?pr[0]:!pr.length&&rk.length===1&&un.length?rk[0]:null;
    rk.forEach(x=>{ if(x===one) return; out.push({tid,labels:[x.label],rank:x.rank,parli:x.parli}); });
    if(one) out.push({tid,labels:[...un,one].map(x=>x.label).sort(byLabel),rank:one.rank,parli:true});
    else if(un.length&&!rk.length) out.push({tid,labels:un.map(x=>x.label),rank:null,parli:true}); });
  return out;
}
// One line per tournament: "Holly Festival 2026, S1: 3, S2\u2013S3: 5 (parli)".
function rankLines(s,list,here){
  const byT=new Map(); foldParli(list).forEach(x=>{ if(!byT.has(x.tid)) byT.set(x.tid,[]); byT.get(x.tid).push(x); });
  const sh=l=>l.replace(/^Session /,'S');
  return [...byT].map(([tid,xs])=>`${tournName(s.tourns[tid])}${tid===here?' (this tournament)':''}, `+xs.sort((a,b)=>byLabel(a.labels[0],b.labels[0])).map(x=>
    (x.labels.length>1?sh(x.labels[0])+'\u2013'+sh(x.labels[x.labels.length-1]):sh(x.labels[0]))+': '+(x.rank??'no rank')+(x.parli?' (parli)':'')).join(', '));
}
// The same history as a list, for tables: each rank's color, the tournament, then the sessions.
function rankList(s,list){
  const box=el('div'), sh=l=>l.replace(/^Session /,'S');
  foldParli(list).forEach(x=>{ const r=el('div','jr-hl'); r.appendChild(chip(x.rank??'\u2013')); r.append(tournName(s.tourns[x.tid]));
    const w=el('span','jr-when',x.labels.length>1?sh(x.labels[0])+'\u2013'+sh(x.labels[x.labels.length-1]):sh(x.labels[0])); r.appendChild(w);
    if(x.parli){ const m=el('span','jr-p','P'); m.title='Parliamentarian'; r.appendChild(m); }
    box.appendChild(r); });
  return box;
}
// The "had before" mark, drawn instead of typed: fonts place the \u21ba character at different heights.
function againMark(){
  const m=el('span','jr-seen'), NS='http://www.w3.org/2000/svg', g=document.createElementNS(NS,'svg'), d=document.createElementNS(NS,'path');
  g.setAttribute('viewBox','0 0 16 16'); g.setAttribute('aria-hidden','true');
  d.setAttribute('d','M2.8 9.2a5.3 5.3 0 1 0 1.4-4.9L2 6.4M2 2.6v3.8h3.8'); g.appendChild(d); m.appendChild(g); return m;
}
// Marks, on tracked people's rows, each judge they've had at another tournament.
function seasonMark(s,tid){
  let any=false;
  for(const [row,rec] of JR.byRow){ const p=s.people[normName(rec.entry)]; if(!row.isConnected||!p) continue;
    const cell=[...row.cells].find(c=>c.dataset.jrText!=null); if(!cell) continue;
    const lines=cell.querySelectorAll('.jr-sessions > .jr-line');
    rec.sessions.forEach((x,i)=>{ if(x.raw||!lines[i]) return; const pills=lines[i].querySelectorAll('.jr-pill');
      sessionOrder(x).forEach(({j},k)=>{ const pill=pills[k]; if(!pill||!plainName(j.name)||pill.querySelector('.jr-seen')) return;
        const fi=(j.first||'').charAt(0).toUpperCase(), had=[];
        Object.entries(p.at).forEach(([t2,a])=>{ if(t2===tid) return; Object.entries(a.sessions).forEach(([lab,ss])=>[...ss.judges,...ss.extra].forEach(o=>{
          if(o.name===j.name&&(!fi||!o.first||o.first.charAt(0).toUpperCase()===fi)) had.push({tid:t2,label:lab,rank:o.rank,parli:!!o.parli}); })); });
        if(!had.length) return; const before=rankLines(s,had);
        const m=againMark();
        m.title=`${rec.entry.split(' ')[0]} had ${j.name} before: ${before.join('; ')}`; pill.querySelector('.jr-nm').appendChild(m); any=true; }); }); }
  const lg=any&&document.querySelector('#judge-names-note .jr-legend');
  if(lg&&!lg.querySelector('.jr-seen')){ lg.insertBefore(legendItem(againMark(),'had before'),lg.querySelector('button')); }
}
// Called after every fill: save, mark, and say what was saved.
async function seasonAfter(){
  const r=await seasonSave(); if(!r) return '';
  seasonMark(r.s,r.t.tid);
  return r.saved.length?`Saved ${r.saved.join(', ')} to My career.`:'';
}
// Judge history across tournaments, under the judge's name in the "By judge" panel.
JR.judgeExtra=async(e,box)=>{
  const s=await seasonLoad(), tid=new URLSearchParams(location.search).get('tourn_id'), sm=judgeSummary(s,e,tid);
  if(!sm){ box.remove(); return; }
  box.textContent=`At ${sm.tourns.length} other tournament${sm.tourns.length>1?'s':''} you\u2019ve opened (${sm.tourns.map(t=>tournName(s.tourns[t])).join(', ')}): ${sm.sessions} session${sm.sessions>1?'s':''}, ${sm.people} people ranked`+(sm.r!=null?`; ${agreePhrase(sm.r)}`:`; fewer than ${AGREE_MIN} sessions, so nothing yet on how they usually rank`)+(sm.parli?`, parliamentarian in ${sm.parli}`:'')+'.';
};
function el(tag,cls,text){ const x=document.createElement(tag); if(cls) x.className=cls; if(text!=null) x.textContent=text; return x; }
function seasonTable(head,rows){ const t=el('table','jr-ptable'); const tr=el('tr'); head.forEach(h=>tr.appendChild(el('th',null,h))); t.appendChild(el('thead')).appendChild(tr);
  const tb=t.appendChild(el('tbody')); rows.forEach(r=>{ const x=el('tr'); r.forEach(v=>{ const c=el('td'); if(v instanceof Node) c.appendChild(v); else c.textContent=v??''; x.appendChild(c); }); tb.appendChild(x); }); return t; }
// A missing rank is null, and +null is 0, so it has to be ruled out before the number check.
const isRank=r=>r!=null&&r!==''&&Number.isFinite(+r);
// The same table cut to its first rows, with a button for the rest.
function cutTable(head,rows,limit,what){
  const box=el('div','jr-cut'), t=seasonTable(head,rows); box.appendChild(t);
  if(rows.length>limit+1){ const extra=[...t.tBodies[0].rows].slice(limit), b=el('button','jr-btn jr-quiet jr-more'); b.type='button';
    const set=open=>{ extra.forEach(r=>{ r.style.display=open?'':'none'; }); b.textContent=open?'Show fewer':`Show all ${rows.length} ${what}`; b.setAttribute('aria-expanded',open); };
    b.addEventListener('click',()=>set(b.getAttribute('aria-expanded')!=='true')); set(false); box.appendChild(b); }
  return box;
}
const avg=a=>a.length?a.reduce((x,y)=>x+y,0)/a.length:null;
// Two tracked people side by side, from their saved sessions: overall numbers, tournaments both went to, sessions
// in the same chamber (same tournament and session, with a judge in common) and who each judge ranked higher there,
// and judges both have had anywhere.
function compareSection(s,A,B){
  const box=el('div'), pa=s.people[normName(A)], pb=s.people[normName(B)];
  const fa=A.split(' ')[0], fb=B.split(' ')[0]===fa?B:B.split(' ')[0];
  const jkey=j=>j.name.toLowerCase()+'|'+(j.first||'').charAt(0).toUpperCase();
  const stats=pp=>{ const rs=[], places=[]; let sessions=0;
    Object.values(pp.at).forEach(a=>{ if(a.place) places.push(a.place); Object.values(a.sessions).forEach(ss=>{ sessions++; ss.judges.forEach(j=>{ if(isRank(j.rank)) rs.push(+j.rank); }); }); });
    const best=places.map(x=>({x,n:parseInt(x,10)})).filter(x=>!isNaN(x.n)).sort((a,b)=>a.n-b.n)[0];
    return {tourns:Object.keys(pp.at).length, sessions, avg:avg(rs), ones:rs.filter(r=>r===1).length, best:best?best.x:''}; };
  const sa=stats(pa), sb=stats(pb);
  const f1=x=>x==null?'':x.toFixed(1);
  // Places are saved only from Final Places pages, so leave place rows and columns out when none were saved.
  box.appendChild(seasonTable(['',A,B],[
    ['Tournaments saved',String(sa.tourns),String(sb.tourns)],
    ['Sessions',String(sa.sessions),String(sb.sessions)],
    ['Average rank',f1(sa.avg),f1(sb.avg)],
    ['1st-place ranks',String(sa.ones),String(sb.ones)],
    ...(sa.best||sb.best?[['Best final place',sa.best,sb.best]]:[])]));
  // Tournaments both went to
  const both=Object.keys(pa.at).filter(t=>pb.at[t]).sort(byNewest(s));
  const tavg=a=>{ const rs=[]; Object.values(a.sessions).forEach(ss=>ss.judges.forEach(j=>{ if(isRank(j.rank)) rs.push(+j.rank); })); return avg(rs); };
  if(both.length){ box.appendChild(el('div','jr-psub',`Tournaments both went to (${both.length})`));
    const pl=both.some(t=>pa.at[t].place||pb.at[t].place);
    box.appendChild(cutTable(['Tournament',...(pl?[fa+' place']:[]),fa+' average',...(pl?[fb+' place']:[]),fb+' average'],both.map(t=>[tournName(s.tourns[t]),...(pl?[pa.at[t].place||'']:[]),f1(tavg(pa.at[t])),...(pl?[pb.at[t].place||'']:[]),f1(tavg(pb.at[t]))]),5,'tournaments')); }
  else box.appendChild(el('div','jr-pnote','No saved tournament has both of them.'));
  // Same chamber: same tournament and session, and at least one judge in common.
  const rows=[]; let aw=0, bw=0, ties=0;
  both.forEach(t=>Object.entries(pa.at[t].sessions).sort(([x],[y])=>roundCmp(x,y)).forEach(([lab,x])=>{ const y=pb.at[t].sessions[lab]; if(!y) return;
    const ym=new Map([...y.judges,...(y.extra||[])].filter(j=>plainName(j.name)).map(j=>[jkey(j),j]));
    const shared=[...x.judges,...(x.extra||[]).map(j=>({...j,parli:true}))].filter(j=>plainName(j.name)&&ym.has(jkey(j)));
    if(!shared.length) return;
    let a1=0,b1=0;
    // The parliamentarian last, and only where they ranked: in their other sessions there is nothing to compare.
    const per=el('span','jr-tags'); shared.sort((p,q)=>(p.parli?1:0)-(q.parli?1:0)).forEach(j=>{ const ra=j.rank, rb=ym.get(jkey(j)).rank;
      if(isRank(ra)&&isRank(rb)){ if(+ra<+rb) a1++; else if(+rb<+ra) b1++; else ties++; }
      if(ra==null&&rb==null) return;
      const v=el('span','jr-vs'); if(j.parli){ const m=el('span','jr-p','P'); m.title='Parliamentarian'; v.appendChild(m); }
      v.append(j.name,chip(ra??'\u2013'),chip(rb??'\u2013')); per.appendChild(v); });
    aw+=a1; bw+=b1;
    rows.push([tournName(s.tourns[t]),lab.replace(/^Session /,'S'),per,a1>b1?fa:b1>a1?fb:'even']); }));
  if(rows.length){
    box.appendChild(el('div','jr-psub',`In the same chamber ${rows.length} time${rows.length>1?'s':''}: judges ranked ${fa} higher ${aw} time${aw===1?'':'s'}, ${fb} higher ${bw} time${bw===1?'':'s'}`+(ties?`, the same ${ties} time${ties===1?'':'s'}`:'')+'.'));
    box.appendChild(cutTable(['Tournament','Session',`Each judge: ${fa}, then ${fb}`,'Ahead'],rows,5,'sessions')); }
  else if(both.length) box.appendChild(el('div','jr-pnote','They were never in the same chamber in the saved sessions (or the judges weren\u2019t named).'));
  // Judges both have had, anywhere
  const ranksBy=pp=>{ const m=new Map(); Object.entries(pp.at).forEach(([t,a])=>Object.entries(a.sessions).forEach(([lab,ss])=>[...ss.judges,...(ss.extra||[])].forEach(j=>{ if(!plainName(j.name)) return;
    const k=jkey(j); (m.get(k)||m.set(k,{name:j.name,first:j.first,list:[]}).get(k)).list.push({tid:t,label:lab,rank:j.rank,parli:!!j.parli||(ss.extra||[]).includes(j)}); }))); return m; };
  const ma=ranksBy(pa), mb=ranksBy(pb);
  const common=[...ma.keys()].filter(k=>mb.has(k)).map(k=>({J:ma.get(k),a:ma.get(k).list,b:mb.get(k).list})).sort((x,y)=>(y.a.length+y.b.length)-(x.a.length+x.b.length));
  if(common.length){
    const fmt=l=>{ const w=el('span','jr-tags'); foldParli(l).forEach(x=>w.appendChild(chip(x.rank??'\u2013'))); return w; };
    const mean=l=>avg(l.filter(x=>isRank(x.rank)).map(x=>+x.rank));
    box.appendChild(el('div','jr-psub',`Judges both have had (${common.length})`));
    box.appendChild(cutTable(['Judge',fa+'\u2019s ranks',fb+'\u2019s ranks','Ranked higher on average'],common.map(({J,a,b})=>{ const x=mean(a), y=mean(b);
      return [J.name,fmt(a),fmt(b),x==null||y==null?'':x<y?fa:y<x?fb:'even']; }),6,'judges'));
  }
  return box;
}
// The panel shows one thing at a time: one person's results, Compare, or the judges. Which one is kept while the page is open.
const seasonView={tab:'results', who:''};
async function showSeasonPanel(anchor){
  addCellStyles(); const s=await seasonLoad();
  let p=document.getElementById('judge-ranks-panel');
  if(!p){ p=document.createElement('div'); p.id='judge-ranks-panel'; anchor.parentNode.insertBefore(p,anchor.nextSibling); }
  p.innerHTML=''; const redraw=()=>showSeasonPanel(anchor);
  const full=careerPage(), top=el('div','jr-ptop'); if(!full) top.append(el('span','jr-label','My career'));
  const tabs=el('span','jr-tabs'), body=el('div','jr-pbody');
  const VIEWS={results:['Results',seasonResults], feedback:['Feedback',seasonFeedback], compare:['Compare',seasonCompare], judges:['Judges',seasonJudges]};
  const show=k=>{ seasonView.tab=k; [...tabs.children].forEach(b=>b.setAttribute('aria-pressed',b.dataset.v===k)); body.textContent=''; VIEWS[k][1](s,body,redraw); };
  Object.entries(VIEWS).forEach(([k,[label]])=>{ const b=el('button','jr-tab',label); b.type='button'; b.dataset.v=k; b.addEventListener('click',()=>show(k)); tabs.appendChild(b); });
  const close=el('button','jr-btn jr-light jr-close','Close'); close.type='button'; close.addEventListener('click',()=>p.remove());
  const pop=el('button','jr-btn jr-quiet jr-close','Open in its own tab'); pop.type='button'; pop.title='You can also click the extension\u2019s icon in your toolbar';
  pop.addEventListener('click',()=>chrome.runtime.sendMessage('open-career')); close.classList.remove('jr-close');
  top.append(tabs); if(!full) top.append(pop,close); p.append(top,body); show(seasonView.tab);
  // Settings
  const auto=el('label','jr-auto'); const cb=el('input'); cb.type='checkbox'; cb.checked=s.auto;
  cb.addEventListener('change',async()=>{ const t=await seasonLoad(); t.auto=cb.checked; await seasonStore(t); });
  auto.append(cb,'Fill in and save automatically when I open a tracked person\u2019s results or my own Tabroom record');
  const n=Object.keys(s.tourns).length;
  const foot=el('div','jr-ptop jr-foot'); foot.append(auto,el('span','jr-pnote',`${n} tournament${n===1?'':'s'} saved, only in this browser. Nothing is sent anywhere.`));
  if(n){ const rv=el('span','jr-pnote'); const a=el('a',null,'Leave a review'); a.href='https://chromewebstore.google.com/detail/llanbjkcchojpnklenejdmanliefojbl/reviews'; a.target='_blank'; a.rel='noopener'; rv.append('Finding it useful? ',a); foot.appendChild(rv); }
  const del=el('button','jr-btn jr-quiet jr-danger','Delete saved data'); del.type='button';
  del.addEventListener('click',async()=>{ if(!confirm('Delete every saved tournament, tracked person and judge from this browser? This can\u2019t be undone.')) return; await chrome.storage.local.remove(SEASON_KEY); redraw(); });
  foot.appendChild(del); p.appendChild(foot);
  if(!full) p.scrollIntoView({block:'nearest'});
}
// Results: the people tracked (click one to see them), then that person's tournaments and the judges they've had again.
function seasonResults(s,box,redraw){
  const same=(a,b)=>normName(a)===normName(b), has=n=>Object.keys(s.people[normName(n)]?.at||{}).length>0;
  const who=s.tracked.find(n=>same(n,seasonView.who))||s.tracked.find(n=>JR.me&&same(n,JR.me)&&has(n))||s.tracked.find(has)||s.tracked[0];
  const tr=el('div','jr-ptop jr-tracked');
  s.tracked.forEach(n=>{ const c=el('span','jr-chip'+(n===who?' jr-on':'')); const b=el('button','jr-who',n); b.type='button'; b.setAttribute('aria-pressed',n===who);
    b.addEventListener('click',()=>{ seasonView.who=n; box.textContent=''; seasonResults(s,box,redraw); });
    const x=el('button','jr-x','\u00d7'); x.type='button'; x.title='Stop tracking '+n+' (their saved results stay until you delete saved data)'; x.setAttribute('aria-label','Stop tracking '+n);
    x.addEventListener('click',async()=>{ const t=await seasonLoad(); t.tracked=t.tracked.filter(m=>!same(m,n)); if(!t.untracked.includes(normName(n))) t.untracked.push(normName(n)); await seasonStore(t); redraw(); });
    c.append(b,x); tr.appendChild(c); });
  const inp=el('input'); inp.setAttribute('list','judge-ranks-names'); inp.placeholder='Track another person\u2026'; inp.setAttribute('aria-label','Track another person');
  const add=el('button','jr-btn jr-light','Track'); add.type='button';
  add.addEventListener('click',async()=>{ const n=inp.value.trim(); if(!n) return; const t=await seasonLoad(); if(!t.tracked.some(m=>same(m,n))) t.tracked.push(n); t.untracked=t.untracked.filter(m=>m!==normName(n)); seasonView.who=n; await seasonStore(t); redraw(); });
  inp.addEventListener('keydown',e=>{ if(e.key==='Enter'){ e.preventDefault(); add.click(); } });
  const grp=el('span','jr-grp'); grp.append(inp,add); tr.append(grp); box.appendChild(tr);
  if(!who&&careerPage()){ box.appendChild(el('div','jr-pnote jr-empty','Nothing saved yet. Click \u201cUpdate from Tabroom\u201d above to add every Congress tournament on your record.')); return; }
  if(!who){ box.appendChild(el('div','jr-pnote','Nobody is tracked yet. Track yourself or a teammate to save their results here.')); return; }
  if(!has(who)){ box.appendChild(el('div','jr-pnote',`Nothing saved for ${who} yet. Open a results page they\u2019re on and click \u201cShow everyone\u201d.`)); return; }
  const pp=s.people[normName(who)], tids=Object.keys(pp.at).sort(byNewest(s));
  const st=cutTable(['Tournament','Ranks','Average'],tids.map(tid=>{ const a=pp.at[tid];
    const cell=el('div','jr-sessions'); const ranks=[];
    Object.entries(a.sessions).sort(([x],[y])=>roundCmp(x,y)).forEach(([lab,ss])=>{
      cell.appendChild(sessionLine({label:lab,judges:ss.judges,extra:ss.extra,total:ss.total}));
      ss.judges.forEach(j=>{ if(isRank(j.rank)) ranks.push(+j.rank); }); });
    const m=avg(ranks);
    // Places are only saved from Final Places pages, so they sit under the name instead of in a mostly empty column.
    const name=el('span',null,tournName(s.tourns[tid])); if(a.place) name.appendChild(el('span','jr-sub',/^\d+$/.test(a.place)?'Place '+a.place:/^\d/.test(a.place)?a.place+' place':a.place));
    return [name,cell,m==null?'':m.toFixed(1)]; }),careerPage()?10:5,'tournaments'); st.firstChild.classList.add('jr-last-r'); box.appendChild(st);
  // Judges they've had at more than one tournament
  const by={}; tids.forEach(tid=>Object.entries(pp.at[tid].sessions).forEach(([lab,ss])=>[...ss.judges,...ss.extra].forEach(j=>{ if(!plainName(j.name)) return;
    const k=j.name+'|'+(j.first||'').charAt(0).toUpperCase(); (by[k]=by[k]||{name:j.name,tids:new Set(),list:[]}).tids.add(tid); by[k].list.push({tid,label:lab,rank:j.rank,parli:!!j.parli}); })));
  const again=Object.values(by).filter(x=>x.tids.size>1).sort((a,b)=>b.tids.size-a.tids.size||b.list.length-a.list.length);
  if(again.length){ box.appendChild(el('div','jr-phead',`Judges ${who.split(' ')[0]} has had at more than one tournament`)); box.appendChild(cutTable(['Judge','Ranks'],again.map(x=>[x.name,rankList(s,x.list)]),4,'judges')); }
}
function seasonCompare(s,box){
  const withData=s.tracked.filter(n=>Object.keys(s.people[normName(n)]?.at||{}).length);
  if(withData.length<2){ box.appendChild(el('div','jr-pnote','Comparing needs two tracked people with saved results. Track a second person under Results, then open a results page they\u2019re on and click \u201cShow everyone\u201d.')); return; }
  const row=el('div','jr-ptop jr-pick'); const pick=(i,l)=>{ const sel=el('select'); sel.setAttribute('aria-label',l); withData.forEach((n,k)=>{ const o=el('option',null,n); o.value=n; if(k===i) o.selected=true; sel.appendChild(o); }); return sel; };
  const sa=pick(0,'First person'), sb=pick(1,'Second person'); row.append(sa,el('span',null,'vs'),sb); box.appendChild(row);
  const out=el('div'); box.appendChild(out);
  const draw=()=>{ out.textContent=''; if(sa.value===sb.value){ out.appendChild(el('div','jr-pnote','Pick two different people.')); return; } out.appendChild(compareSection(s,sa.value,sb.value)); };
  sa.addEventListener('change',draw); sb.addEventListener('change',draw); draw();
}
// Every judge seen, across tournaments
function seasonJudges(s,box){
  const js=Object.values(s.judges).map(J=>({J,sm:judgeSummary(s,J,null)})).filter(x=>x.sm).sort((a,b)=>b.sm.tourns.length-a.sm.tourns.length||b.sm.sessions-a.sm.sessions||a.J.name.localeCompare(b.J.name));
  if(!js.length){ box.appendChild(el('div','jr-pnote','No judges saved yet. Click \u201cShow everyone\u201d on a few results pages to see how each judge usually ranks.')); return; }
  const f=el('input'); f.placeholder=`Find one of ${js.length} judges\u2026`; f.setAttribute('aria-label','Find a judge'); const row=el('div','jr-ptop jr-pick'); row.appendChild(f); if(js.length>10) box.appendChild(row);
  const holder=el('div'); box.appendChild(holder);
  const draw=()=>{ const q=f.value.trim().toLowerCase(), hit=js.filter(x=>!q||x.J.name.toLowerCase().includes(q)); holder.textContent='';
    if(!hit.length){ holder.appendChild(el('div','jr-pnote','No saved judge matches that name.')); return; }
    holder.appendChild(cutTable(['Judge','Tournaments','Sessions','People ranked','Ranks like the others?','As parliamentarian'],hit.map(({J,sm})=>[(J.first?J.first.charAt(0).toUpperCase()+J.first.slice(1)+' ':'')+J.name,String(sm.tourns.length),String(sm.sessions),String(sm.people),sm.r==null?`Needs ${AGREE_MIN} sessions (${sm.rSessions} so far)`:`${capFirst(agreeWord(sm.r))} (${sm.r.toFixed(2)})`,sm.parli?String(sm.parli):'']),10,'judges')); };
  f.addEventListener('input',draw); draw();
}
// On page open: fill in tracked people who are on this page, so their results are saved without a click.
async function seasonAutoFill(say){
  const s=await seasonLoad(); if(!s.auto||!s.tracked.length) return;
  const here=new Set(); document.querySelectorAll('table').forEach(t=>{ const h=t.tHead&&t.tHead.rows[0]; if(!h||/-sticky$/.test(t.id)) return; const i=[...h.cells].findIndex(c=>c.textContent.trim()==='Entry'); if(i<0) return;
    [...(t.tBodies[0]?.rows||[])].forEach(r=>{ const n=entryText(r.cells[i]); if(n&&s.tracked.some(m=>normName(m)===normName(n))) here.add(n); }); });
  return here.size?here:null;
}
// ---- judges' written feedback (extension only) ----
// Tabroom's ballots page holds every judge's comments in a hidden row under each session. records.js saves them as
// plain text (never Tabroom's HTML) with the tournament: at[tid].feedback = {label: [{name, first, rank, items}]},
// items = [{kind:'Speech 1' | 'Reason for rank' | 'Comments', points, topic, text}].

// A comment's HTML as text: one line per paragraph, list items as bullets, indented the way they were nested.
function noteText(root){
  let out=''; const nl=()=>{ if(out&&!out.endsWith('\n')) out+='\n'; };
  const walk=(n,d)=>n.childNodes.forEach(c=>{
    if(c.nodeType===3){ const t=c.nodeValue.replace(/\s+/g,' '); out+=!out||/\s$/.test(out)?t.replace(/^ /,''):t; return; }
    if(c.nodeType!==1||/^(SCRIPT|STYLE)$/.test(c.tagName)) return;
    if(c.tagName==='BR'){ out+='\n'; return; }
    if(c.tagName==='LI'){ nl(); out+='  '.repeat(Math.max(0,d-1))+'\u2022 '; walk(c,d); nl(); return; }
    const block=/^(P|DIV|UL|OL|H\d|TR|BLOCKQUOTE)$/.test(c.tagName); if(block) nl();
    walk(c,d+(/^[UO]L$/.test(c.tagName)?1:0)); if(block) nl(); });
  walk(root,0);
  const lines=out.split('\n').map(l=>l.trimEnd()).filter(l=>!/^\s*\u2022?\s*$/.test(l));
  const ind=Math.min(...lines.filter(l=>/^\s*\u2022/.test(l)).map(l=>l.match(/^ */)[0].length));
  return lines.map(l=>Number.isFinite(ind)&&/^\s*\u2022/.test(l)?l.slice(ind):l).join('\n');
}
// The hidden row under one session: a block per judge (h5 "Last, First"), and in it a part per speech or comment.
function readFeedback(tr){
  const flat=x=>(x?.textContent||'').replace(/\s+/g,' ').trim();
  return [...tr.querySelectorAll('h5')].map(h=>{ const [last,first]=flat(h).split(',').map(x=>x.trim());
    const items=[...h.closest('div').querySelectorAll('.ltbordertop')].map(d=>{
      const body=d.querySelector('.ninetenths'), text=body?noteText(body):'', heads=[...d.children].filter(x=>x!==body).map(flat);
      const n=(heads[0]||'').match(/^Speech #?(\d+)/), pts=heads.map(x=>x.match(/^([\d.]+) points?$/)).find(Boolean);
      return {kind:n?'Speech '+n[1]:/^Reason/.test(heads[0])?'Reason for rank':'Comments', points:pts?+pts[1]:null, topic:flat(d.querySelector('.threefifths')), text}; })
      // Tabroom fills an empty "Reason for Rank/Decision" with a bare number, which says nothing.
      .filter(x=>!(x.kind==='Reason for rank'&&/^\d+$/.test(x.text))&&(x.text||x.topic||x.points!=null));
    return {name:cap(last||''),first:cap(first||''),items}; }).filter(x=>x.name&&x.items.length);
}
// Feedback is saved under the ballots page's session name. Where a results page named the session differently
// ("Session 3" for "Final"), find it by a judge who gave the same rank there.
function feedbackSession(a,label,list){
  if(a.sessions[label]) return label;
  return Object.keys(a.sessions).find(l=>list.some(f=>isRank(f.rank)&&plainName(f.name)&&a.sessions[l].judges.some(j=>sameJudge(j,f)&&+j.rank===+f.rank)))||label;
}
// Every saved note of one person, newest tournament first, in round order: {tid, label, f, parli}.
function feedbackList(s,pp){
  return Object.keys(pp.at).filter(t=>pp.at[t].feedback).sort(byNewest(s)).flatMap(tid=>{ const a=pp.at[tid];
    return Object.entries(a.feedback).map(([l,list])=>[feedbackSession(a,l,list),list]).sort(([x],[y])=>roundCmp(x,y)).flatMap(([label,list])=>{ const ss=a.sessions[label];
      const isP=f=>!!ss&&(ss.judges.some(j=>j.parli&&sameJudge(j,f))||(ss.extra||[]).some(j=>sameJudge(j,f)));
      return list.map(f=>({tid,label,f,parli:isP(f)})).sort((x,y)=>x.parli-y.parli); }); });
}
const feedbackView={who:'', judge:'', q:''};
function seasonFeedback(s,box){
  const V=feedbackView, people=s.tracked.filter(n=>Object.values(s.people[normName(n)]?.at||{}).some(a=>a.feedback));
  if(!people.length){ const n=el('div','jr-pnote jr-empty','No feedback saved yet. '), a=el('a',null,'Update from your Tabroom record'); a.href=UPDATE_URL; a.target='_blank'; a.rel='noopener';
    n.append(a,' to add what every judge wrote to you.'); box.appendChild(n); return; }
  const who=people.find(n=>n===V.who)||people[0], all=feedbackList(s,s.people[normName(who)]);
  const jk=f=>f.name.toLowerCase()+'|'+f.first.toLowerCase(), judges=new Map(); all.forEach(x=>{ if(!judges.has(jk(x.f))) judges.set(jk(x.f),x.f); });
  if(!judges.has(V.judge)) V.judge='';
  const row=el('div','jr-ptop jr-pick'), opt=(sel,v,t,on)=>{ const o=el('option',null,t); o.value=v; o.selected=on; sel.appendChild(o); };
  if(people.length>1){ const sp=el('select'); sp.setAttribute('aria-label','Whose feedback'); people.forEach(n=>opt(sp,n,n,n===who)); sp.addEventListener('change',()=>{ V.who=sp.value; box.textContent=''; seasonFeedback(s,box); }); row.appendChild(sp); }
  const q=el('input'); q.type='search'; q.placeholder='Search feedback, like \u201ceye contact\u201d'; q.setAttribute('aria-label','Search feedback'); q.className='jr-wide'; q.value=V.q;
  const sj=el('select'); sj.setAttribute('aria-label','Judge'); opt(sj,'',`All judges (${judges.size})`,!V.judge);
  [...judges].sort(([a],[b])=>a.localeCompare(b)).forEach(([k,f])=>opt(sj,k,f.name+(f.first?', '+f.first:''),k===V.judge));
  const count=el('span','jr-pnote'); row.append(q,sj,count); box.appendChild(row);
  const out=el('div'); box.appendChild(out);
  const draw=()=>{ V.q=q.value; V.judge=sj.value; const w=V.q.trim().toLowerCase(), has=t=>(t||'').toLowerCase().includes(w), filtered=!!(w||V.judge);
    // A search keeps only the parts that match; a judge's or tournament's name keeps everything under it.
    const hits=all.filter(x=>!V.judge||jk(x.f)===V.judge).map(x=>({...x,items:!w||has(x.f.first+' '+x.f.name)||has(tournName(s.tourns[x.tid]))?x.f.items:x.f.items.filter(i=>has(i.text)||has(i.topic))})).filter(x=>x.items.length);
    out.textContent=''; const byT=new Map(); hits.forEach(x=>{ if(!byT.has(x.tid)) byT.set(x.tid,[]); byT.get(x.tid).push(x); });
    count.textContent=filtered?`${hits.length} ballot${hits.length===1?'':'s'} at ${byT.size} tournament${byT.size===1?'':'s'}`:'';
    if(!hits.length){ out.appendChild(el('div','jr-pnote','No feedback matches that.')); return; }
    // Everything at once is very long, so only the newest tournament starts open unless something is being looked up.
    [...byT].forEach(([tid,xs],i)=>{ const d=el('details','jr-fb'); d.open=filtered||i===0;
      const sm=el('summary',null,tournName(s.tourns[tid])); sm.appendChild(el('span','jr-when',`${xs.length} ballot${xs.length===1?'':'s'}`)); d.appendChild(sm);
      xs.forEach(x=>d.appendChild(feedbackCard(x,w))); out.appendChild(d); }); };
  q.addEventListener('input',draw); sj.addEventListener('change',draw); draw();
}
function feedbackCard({label,f,parli,items},w){
  const c=el('div','jr-fcard'), h=el('div','jr-fhead'); h.append(el('span','jr-sl',shortLabel(label)),pill({name:f.name,first:f.first,rank:f.rank,parli},false)); c.appendChild(h);
  items.forEach(i=>{ const it=el('div','jr-fitem'), t=el('div','jr-fmeta'); t.appendChild(el('b',null,i.kind)); if(i.topic){ const tp=el('span'); marked(tp,i.topic,w); t.appendChild(tp); }
    if(i.points!=null) t.appendChild(el('span','jr-when',`${i.points} point${i.points===1?'':'s'}`)); it.appendChild(t);
    if(i.text){ const x=el('div','jr-ftext'); it.appendChild(x);
      // A line each, so a wrapped bullet lines up under its own text.
      i.text.split('\n').forEach(l=>{ const m=l.match(/^( *)\u2022 /), p=el('div'); marked(p,l.trim(),w); if(m){ p.style.paddingLeft=12+m[1].length*8+'px'; p.style.textIndent='-10px'; } x.appendChild(p); }); }
    c.appendChild(it); });
  return c;
}
// Text with the searched words highlighted.
function marked(node,text,w){
  if(!w){ node.textContent=text; return; } const low=text.toLowerCase(); let i=0, k;
  while((k=low.indexOf(w,i))>=0){ node.append(text.slice(i,k),el('mark',null,text.slice(k,k+w.length))); i=k+w.length; } node.append(text.slice(i));
}
// ---- the My career page (career.html), opened from the toolbar icon ----
const UPDATE_URL='https://www.tabroom.com/user/student/index.mhtml#congress-update';
const careerPage=()=>document.getElementById('jr-career');
async function careerInit(){
  addBarStyles(); const head=careerPage().querySelector('header'); await showSeasonPanel(head);
  // Tournaments added in another tab show up when you come back to this one.
  let stale=false; chrome.storage.onChanged?.addListener(()=>{ if(document.hidden) stale=true; });
  document.addEventListener('visibilitychange',()=>{ if(!document.hidden&&stale){ stale=false; showSeasonPanel(head); } });
}
// ---- judge prep on pairings pages, and paradigm previews (extension only) ----
// Pairings pages (/index/tourn/postings/round.mhtml) list each chamber's judges by full name ("Thomas Parker"), the
// parliamentarian marked with a gavel icon, and the chamber's entries. Using what "My career" saved from results pages,
// each judge a tracked person has had before gets a line with their ranks from that judge and the judge's usual
// agreement, and the tracked people's chambers are highlighted.

// Paradigm preview: hovering any judge link the extension draws (a.jr-judge) shows the start of that judge's paradigm.
// It loads the paradigm search (with a first name or initial it usually opens the judge directly), through
// pageGetter, so it's cached, paced and stops cleanly on an expired sign-in.
const PARADIGM_CHARS=900;
async function paradigmPreview(href){
  const P=pageGetter(); const u=new URL(href,location.href);
  let pg=await P(u.pathname+u.search);
  const who=[u.searchParams.get('search_first'),u.searchParams.get('search_last')].filter(Boolean).join(' ');
  const found=d=>d.querySelector('div.paradigm');
  if(!found(pg.doc)&&!pg.doc.querySelector('.screens.paradigm')){
    // A search page: one match can be opened; several can't be told apart from here.
    const hits=[...new Set([...pg.doc.querySelectorAll('a[href*="paradigm.mhtml?judge_person_id="]')].map(a=>a.getAttribute('href')))];
    if(!hits.length) return {title:who, text:'No paradigm on Tabroom under this name.'};
    if(hits.length>1) return {title:who, text:`${hits.length} judges on Tabroom match this name. Click to pick the right one.`};
    const v=new URL(hits[0],pg.url); pg=await P(v.pathname+v.search);
  }
  const d=pg.doc, box=found(d);
  const title=(d.querySelector('.main h2, .main h3, h2, h3')?.textContent||who).replace(/\s+/g,' ').trim()||who;
  // "Last reviewed on Sat December 5, 2026 at 2:10 AM CST": keep the date.
  const reviewed=((d.querySelector('.screens.paradigm')?.textContent||'').replace(/\s+/g,' ').match(/Last (?:reviewed|changed) on \w+ (\w+ \d{1,2}, \d{4})/)||[])[1]||'';
  if(!box||!box.textContent.trim()) return {title, text:'This judge hasn\u2019t written a paradigm.', url:pg.url};
  // Keep paragraph breaks: one line per paragraph or list item, as plain text (never Tabroom's HTML).
  const parts=[...box.querySelectorAll('p,li,h1,h2,h3,h4,h5,h6')].filter(e=>!e.querySelector('p,li')).map(e=>e.textContent.replace(/\s+/g,' ').trim()).filter(x=>x&&!/^Paradigm Statement$/i.test(x));
  let text=(parts.length?parts.join('\n'):box.textContent.replace(/\s+/g,' ').trim());
  const cut=text.length>PARADIGM_CHARS; if(cut) text=text.slice(0,PARADIGM_CHARS).replace(/\s+\S*$/,'')+'\u2026';
  return {title, text, url:pg.url, reviewed, cut};
}
function initParadigmHover(){
  if(window.__jrParadigmHover) return; window.__jrParadigmHover=true;
  const pop=document.createElement('div'); pop.id='jr-paradigm'; pop.hidden=true; document.body.appendChild(pop);
  let showT=null, hideT=null, cur=null;
  const hide=()=>{ clearTimeout(showT); hideT=setTimeout(()=>{ pop.hidden=true; cur=null; },250); };
  const place=a=>{ const r=a.getBoundingClientRect(); const w=Math.min(420,innerWidth-24);
    pop.style.width=w+'px'; pop.style.left=Math.max(12,Math.min(r.left,innerWidth-w-12))+'px';
    const below=innerHeight-r.bottom>260||r.top<260; pop.style.top=(below?r.bottom+6:Math.max(12,r.top-6-Math.min(320,pop.offsetHeight||320)))+'px'; };
  const show=async a=>{
    cur=a; pop.textContent=''; const h=document.createElement('div'); h.className='jr-pt'; h.textContent=a.textContent.trim();
    const b=document.createElement('div'); b.className='jr-pb'; b.textContent='Loading paradigm\u2026'; pop.append(h,b); pop.hidden=false; place(a);
    try{
      const p=await paradigmPreview(a.href); if(cur!==a) return;
      h.textContent=p.title; b.textContent=p.text;
      if(p.url){ const f=document.createElement('div'); f.className='jr-pf';
        f.textContent=(p.reviewed?'Last reviewed '+p.reviewed+'. ':'')+(p.cut?'Click the name for the full paradigm.':'');
        if(f.textContent) pop.appendChild(f); }
      place(a);
    }catch(e){ if(cur===a) b.textContent=isSignedOut(e)?e.message:'Couldn\u2019t load the paradigm.'; }
  };
  document.addEventListener('mouseover',e=>{
    const a=e.target.closest&&e.target.closest('a.jr-judge');
    if(e.target.closest&&e.target.closest('#jr-paradigm')){ clearTimeout(hideT); return; }
    if(!a){ if(cur) hide(); return; }
    clearTimeout(hideT); if(a===cur) return;
    clearTimeout(showT); showT=setTimeout(()=>show(a),350);
  });
  document.addEventListener('keydown',e=>{ if(e.key==='Escape'){ pop.hidden=true; cur=null; } });
  window.addEventListener('scroll',()=>{ if(cur) place(cur); },{passive:true});
}

// A tracked person's ranks from one judge, from every saved tournament: [{tid,label,rank,parli}].
function ranksFrom(s,person,j){
  const p=s.people[normName(person)]; if(!p) return [];
  const last=j.name.toLowerCase(), fi=(j.first||'').charAt(0).toUpperCase(), out=[];
  Object.entries(p.at).forEach(([tid,a])=>Object.entries(a.sessions).forEach(([label,ss])=>[...(ss.judges||[]),...(ss.extra||[])].forEach(o=>{
    if((o.name||'').toLowerCase()===last&&(!fi||!o.first||o.first.charAt(0).toUpperCase()===fi)) out.push({tid,label,rank:o.rank,parli:!!o.parli}); })));
  return out;
}
// How a judge's ranks usually line up with the other judges' in the same chamber (agreement, see view.js).
// Shown only from AGREE_MIN sessions on (season.js), with how many sessions it's based on.
const AGREE_SHORT={'very similar':'ranks like the other judges', similar:'ranks mostly like the others', 'somewhat different':'ranks somewhat differently', 'very different':'ranks very differently'};
async function prepInit(){
  if(document.getElementById('judge-ranks-bar')) return;
  const t=[...document.querySelectorAll('table')].find(t=>!/-sticky$/.test(t.id)&&t.tHead&&t.tHead.rows[0]&&(()=>{const hs=headTexts(t); return hs.includes('Judges')&&hs.includes('Entries');})());
  if(!t) return;   // not a Congress chamber pairing (debate pairings look different)
  const hs=headTexts(t), ji=hs.indexOf('Judges'), ei=hs.indexOf('Entries');
  addBarStyles(); addCellStyles(); initParadigmHover();
  let s; try{ s=await seasonLoad(); }catch(e){ s=null; }
  const tracked=s?s.tracked:[];
  const trackedSet=new Set(tracked.map(normName));
  const tid=new URLSearchParams(location.search).get('tourn_id');
  const mine=[]; let known=0, judgesN=0;
  for(const r of t.tBodies[0]?.rows||[]){
    const jc=r.cells[ji], ec=r.cells[ei]; if(!jc||!ec) continue;
    const entries=[...ec.querySelectorAll('span')].filter(x=>!x.children.length).map(x=>x.textContent.replace(/\s+/g,' ').trim()).filter(Boolean);
    const here=entries.filter(n=>trackedSet.has(normName(n)));
    if(here.length){ r.classList.add('jr-mine'); mine.push({row:r,names:here,ch:(r.cells[0]?.textContent||'').trim()});
      [...ec.querySelectorAll('span')].forEach(x=>{ if(trackedSet.has(normName(x.textContent))) x.classList.add('jr-me'); }); }
    // Judges: one span each, the parliamentarian's with a gavel icon.
    [...jc.children].filter(x=>x.textContent.trim()).forEach(sp=>{
      if(sp.querySelector('a.jr-judge')) return;
      const full=sp.textContent.replace(/\s+/g,' ').trim(), w=full.split(' ');
      const j={name:w.length>1?w.slice(1).join(' '):full, first:w.length>1?w[0]:''}; judgesN++;
      const parli=!!sp.querySelector('.fa-gavel');
      // Turn the name into a paradigm link (the gavel icon stays in front of it).
      const a=document.createElement('a'); a.className='jr-judge'; a.href=paradigmURL(j); a.target='_blank'; a.rel='noopener'; a.textContent=full;
      [...sp.childNodes].filter(n=>n.nodeType===3&&n.textContent.trim()).forEach(n=>n.remove()); sp.appendChild(a);
      if(!s) return;
      const sum=judgeSummary(s,j,null), mineR=tracked.map(p=>({p,rs:ranksFrom(s,p,j)})).filter(x=>x.rs.length);
      const bits=[];
      mineR.forEach(({p,rs})=>bits.push([p.split(' ')[0]+' ',...foldParli(rs).flatMap((x,i)=>[...(i?[' ']:[]),chip(x.rank??'\u2013')])]));
      if(sum&&sum.r!=null) bits.push(`${AGREE_SHORT[agreeWord(sum.r)]} (${sum.rSessions} sessions)`);
      if(sum&&sum.parli&&!parli) bits.push('parli \u00d7'+sum.parli);
      // Only judges with something to say get a line (a tracked person's ranks, or how they usually rank).
      if(!bits.length) return; known++;
      const line=document.createElement('span'); line.className='jr-prep';
      line.append(againMark(),' '); bits.forEach((b,i)=>line.append(...(i?[', ']:[]),...[].concat(b)));
      const tip=[];
      mineR.forEach(({p,rs})=>{ const n=foldParli(rs).length; tip.push(`${p} had ${j.name} ${n} time${n>1?'s':''}: `+rankLines(s,rs,tid).join('; ')+'.'); });
      if(sum) tip.push(`Seen at ${sum.tourns.length} tournament${sum.tourns.length>1?'s':''} you've opened: ${sum.sessions} session${sum.sessions>1?'s':''}, ${sum.people} people ranked`+(sum.r!=null?`; ${agreePhrase(sum.r)}`:`; fewer than ${AGREE_MIN} sessions, so nothing yet on how they usually rank`)+(sum.parli?`, parliamentarian ${sum.parli} time${sum.parli>1?'s':''}`:'')+'.');
      line.title=tip.join('\n');
      sp.appendChild(line);
    });
  }
  // The bar: where your chamber is, and what the marks mean.
  const bar=document.createElement('div'); bar.id='judge-ranks-bar';
  const lab=document.createElement('span'); lab.className='jr-label'; lab.textContent='Judge prep:';
  bar.appendChild(lab);
  mine.forEach(m=>{ const b=document.createElement('button'); b.type='button'; b.className='jr-btn';
    b.textContent=(tracked.length>1?m.names.join(', ')+': ':'')+'Go to chamber '+m.ch;
    b.addEventListener('click',()=>m.row.scrollIntoView({block:'center',behavior:'smooth'})); bar.appendChild(b); });
  const st=document.createElement('span'); st.className='jr-status';
  st.textContent=!s||!Object.keys(s.tourns).length?'Hover a judge\u2019s name for their paradigm. Judges you\u2019ve had before get marked here once My career has saved some tournaments: open their results pages and click Show everyone.'
    :(known?` marks ${known} of these ${judgesN} judges: you\u2019ve seen their ranks before (hover for details). `:`None of these ${judgesN} judges are in My career yet. `)+'Hover a judge\u2019s name for their paradigm.';
  if(known) st.prepend(againMark());
  bar.appendChild(st);
  const at=t.closest('.jr-scroll')||t; at.parentNode.insertBefore(bar,at);
}
// ---- My career from your own Tabroom record (extension only) ----
// Two of the signed-in competitor's own pages: one tournament's ballots (/user/student/history.mhtml, every session
// with each judge's full name and rank) and the list of every tournament entered (/user/student/index.mhtml, linking
// to those). Saving them fills My career without opening results pages. They don't say how a judge ranked the rest of
// the chamber, so no judge statistics are saved from them, and a results page opened later adds those.

const CONGRESS_DIVISION=/congress|house|senate|legislat/i;
// Each Congress event's table on a ballots page: "Round | Start | Room | Chamber | Chart | Judges & Results".
// A judge's name is in a title ("Last, First") followed by a title="Rank" element; a judge with no rank presided.
function readHistory(doc){
  const main=doc.querySelector('.main')||doc.body;   // the sidebar has h4s of its own
  const person=(main.querySelector('h4')?.textContent||'').replace(/\s+/g,' ').trim();
  const tourn=(main.querySelector('h6')?.textContent||'').replace(/\s+/g,' ').trim();
  const sessions={}, feedback={};
  [...doc.querySelectorAll('table')].filter(t=>{ const h=t.tHead?.textContent||''; return /Chamber/.test(h)&&/Judges/.test(h); }).forEach(t=>
    [...(t.tBodies[0]?.rows||[])].filter(tr=>tr.cells.length>3).forEach(tr=>{
      const label=tr.cells[0].textContent.replace(/\s+/g,' ').trim(); if(!label) return;
      const list=[]; let cur=null;
      tr.querySelectorAll('[title]').forEach(el=>{ const ti=el.getAttribute('title').replace(/\s+/g,' ').trim();
        if(ti==='Rank'){ if(cur){ const v=parseInt(el.textContent.trim(),10); cur.rank=isNaN(v)?null:v; } }
        else if(ti.includes(',')&&!/RFD|Comment|Feedback|Points/i.test(ti)){ if(!cur||cur.full!==ti){ cur={full:ti,rank:null}; list.push(cur); } } });
      const fr=tr.nextElementSibling, fb=fr?.classList.contains('feedback')?readFeedback(fr):[];
      if(fb.length) feedback[label]=fb.map(f=>({...f,rank:list.find(x=>{ const [l,g]=x.full.split(','); return cap(l.trim())===f.name&&cap((g||'').trim())===f.first; })?.rank??null}));
      if(!list.length) return;
      const j=x=>({name:cap(x.full.split(',')[0].trim()), first:cap((x.full.split(',')[1]||'').trim()), rank:x.rank});
      const ranked=list.filter(x=>x.rank!=null);
      if(!ranked.length) return;   // results not posted yet
      sessions[label]={judges:ranked.map(x=>({...j(x),parli:false})), extra:list.filter(x=>x.rank==null).map(j), total:null,
        chamber:(tr.cells[3]?.textContent||'').replace(/\s+/g,' ').trim()};
    }));
  return {person, tourn, sessions, feedback};
}
// Adds one tournament's sessions and feedback to a person. A session already saved from a results page keeps its ranks
// and only gains the parliamentarian. Returns {n: sessions added or completed, fb: judges whose feedback is new}.
function addHistory(s,tid,h,meta){
  if(!h.person||!Object.keys(h.sessions).length) return {n:0,fb:0};
  const key=normName(h.person);
  if(s.untracked.includes(key)) return {n:0,fb:0};
  if(!s.tracked.some(n=>normName(n)===key)) s.tracked.push(h.person);
  const p=s.people[key]||(s.people[key]={name:h.person,at:{}});
  const a=p.at[tid]||(p.at[tid]={school:'',sessions:{},from:'ballots'});
  // markParli may have marked the saved copy since, which doesn't make it a different session.
  const plain=x=>JSON.stringify([x.judges.map(j=>[j.name,j.first,j.rank]),(x.extra||[]).map(j=>[j.name,j.first,j.rank])]);
  let n=0;
  Object.entries(h.sessions).forEach(([label,ss])=>{ const old=a.sessions[label];
    const v={judges:ss.judges,extra:ss.extra,total:null,src:'ballots'};
    const dup=!old&&dupSession(a.sessions,label,v);
    if(dup){ if(addPresiders(a.sessions[dup],v)) n++; return; }   // already saved from a results page under another name
    if(old&&(a.from?plain(old)===plain(v):namedCount(old)>=namedCount(ss))){ if(!a.from&&addPresiders(old,v)) n++; return; }
    a.sessions[label]=v; n++; });
  let fb=0; Object.entries(h.feedback).forEach(([label,list])=>{ const had=JSON.stringify(a.feedback?.[label]||[]); fb+=list.filter(f=>!had.includes(JSON.stringify(f))).length; });
  if(fb) a.feedback={...a.feedback,...h.feedback};
  const t=s.tourns[tid]||{};
  s.tourns[tid]={name:t.name||h.tourn||meta.name||'Tournament '+tid, year:t.year||meta.year||'', seen:t.seen||Date.now(), ...(t.date||meta.date?{date:t.date||meta.date}:{})};
  return {n,fb};
}
// "3 sessions and 8 ballots of feedback"
const addedText=(n,fb)=>[n?`${n} session${n>1?'s':''}`:'',fb?`${fb} ballot${fb>1?'s':''} of feedback`:''].filter(Boolean).join(' and ');
function recordsBar(at,label){
  addBarStyles();
  const bar=document.createElement('div'); bar.id='judge-ranks-bar';
  const lab=document.createElement('span'); lab.className='jr-label'; lab.textContent=label; bar.appendChild(lab);
  const st=document.createElement('span'); st.className='jr-status';
  const open=document.createElement('button'); open.type='button'; open.className='jr-btn jr-light'; open.textContent='My career';
  open.addEventListener('click',async()=>{ try{ await showSeasonPanel(bar); }catch(e){ st.textContent='Something went wrong: '+e.message; } });
  at.parentNode.insertBefore(bar,at);
  return {bar,st,open};
}
// One tournament's ballots page: save it (when "fill in automatically" is on), or offer a button.
async function historyInit(){
  const h=readHistory(document); if(!Object.keys(h.sessions).length) return;
  const first=[...document.querySelectorAll('table')].find(t=>/Chamber/.test(t.tHead?.textContent||'')&&t.tBodies[0]);
  const {bar,st,open}=recordsBar(first,'Congress ballots:');
  const tid=new URLSearchParams(location.search).get('tourn_id');
  // This page gives no date (only "Sat 9:15 AM"), so the year is left for the records page to fill in.
  const save=async()=>{ const s=await seasonLoad(); const {n,fb}=addHistory(s,tid,h,{});
    if(!n&&!fb){ st.textContent=s.untracked.includes(normName(h.person))?`${h.person} isn\u2019t tracked (you turned that off in My career).`:'Already in My career.'; return; }
    await seasonStore(s); st.textContent=`Saved ${addedText(n,fb)} to My career.`; };
  const s=await seasonLoad();
  if(s.auto) await save();
  else { const b=document.createElement('button'); b.type='button'; b.className='jr-btn'; b.textContent='Save to My career';
    b.addEventListener('click',async()=>{ b.disabled=true; try{ await save(); }catch(e){ st.textContent='Something went wrong: '+e.message; } }); bar.appendChild(b); }
  bar.append(open,st);
}
// The list of every tournament entered: add all the Congress ones at once, one page at a time.
function recordsInit(){
  const rows=[]; const seen=new Set();
  // Skip the table sorter's sticky-header copies, which have a header and no body.
  const tables=[...document.querySelectorAll('table')].filter(t=>/Division/.test(t.tHead?.textContent||'')&&t.tBodies[0]);
  tables.forEach(t=>{ const hd=[...t.tHead.rows[0].cells].map(c=>c.textContent.trim());
    const di=hd.indexOf('Division'), da=hd.indexOf('Date');
    [...t.tBodies[0].rows].forEach(tr=>{ const a=tr.querySelector('a[href*="history.mhtml"]'); if(!a) return;
      if(!CONGRESS_DIVISION.test(tr.cells[di]?.textContent||'')) return;
      const u=new URL(a.getAttribute('href'),location.href); const k=u.searchParams.get('tourn_id')+'|'+u.searchParams.get('student_id');
      if(seen.has(k)) return; seen.add(k);
      const date=(tr.cells[da]?.textContent||'').replace(/\s+/g,' ').trim();
      rows.push({url:u.pathname+u.search, tid:u.searchParams.get('tourn_id'), name:tr.cells[0].textContent.replace(/\s+/g,' ').trim(),
        year:(date.match(/\b(20\d\d)\b/)||[])[1]||'', date:Date.parse(date)||null}); }); });
  if(!rows.length) return;
  // This is the only page with tournament dates, so give them to the ones already saved.
  seasonLoad().then(s=>{ let n=0; rows.forEach(r=>{ const t=s.tourns[r.tid]; if(t&&r.date&&t.date!==r.date){ t.date=r.date; n++; } }); if(n) return seasonStore(s); }).catch(()=>{});
  const {bar,st,open}=recordsBar(tables[0],'Congress ballots:');
  const b=document.createElement('button'); b.type='button'; b.className='jr-btn';
  b.textContent=`Add all ${rows.length} Congress tournament${rows.length>1?'s':''}`;
  b.title='Reads your ballots for each one (one page at a time) and saves which judge gave you which rank, and their feedback. Saved in this browser only.';
  bar.append(b,open,st);
  b.addEventListener('click',async()=>{ b.disabled=true;
    try{ const P=pageGetter(); let tn=0, sn=0, fn=0, none=0;
      for(const [i,r] of rows.entries()){ st.textContent=`Reading ${i+1} of ${rows.length}: ${r.name}\u2026`;
        const {doc}=await P(r.url); const h=readHistory(doc);
        if(!Object.keys(h.sessions).length){ none++; continue; }
        const s=await seasonLoad(); const {n,fb}=addHistory(s,r.tid,h,r); if(n||fb){ await seasonStore(s); tn++; sn+=n; fn+=fb; } }
      st.textContent=(tn?`Added ${addedText(sn,fn)} from ${tn} tournament${tn>1?'s':''} to My career.`:'Everything here is already in My career.')
        +(none?` ${none} had no ranks posted.`:'');
      await showSeasonPanel(bar);
    }catch(e){ st.textContent=isSignedOut(e)?e.message:'Something went wrong: '+e.message; b.disabled=false; } });
  // "Update from Tabroom" on the career page opens this page with this at the end of the address.
  if(location.hash==='#congress-update'){ history.replaceState(null,'',location.pathname+location.search); b.click(); }
}
// ---- toolbar shown above Tabroom results tables ----
// Tabroom's own CSS restyles buttons and inputs, so everything inside the bar and its panels is reset and styled here.
function addBarStyles(){
  if(!document.getElementById('judge-ranks-style')){
    const st=document.createElement('style'); st.id='judge-ranks-style';
    st.textContent=[
      '#judge-ranks-bar,#judge-ranks-panel{all:initial;box-sizing:border-box;display:flex;flex-wrap:wrap;align-items:center;gap:8px 10px;margin:10px 0;padding:12px 14px;border:1px solid #c9d6e3;border-radius:6px;background:#f4f8fb;font:14px/1.3 -apple-system,BlinkMacSystemFont,"Segoe UI",Helvetica,Arial,sans-serif;color:#1b365d;}',
      // Tabroom's column-resize handles are placed before the bar is added, so they overlap it; stay on top of them.
      '#judge-ranks-bar,#judge-ranks-panel{position:relative;z-index:20;}',
      // Not inside icons: the reset would wipe an svg path's shape, which counts as a style.
      '#judge-ranks-bar *:not(:where(svg,svg *)),#judge-ranks-panel *:not(:where(svg,svg *)){all:revert;box-sizing:border-box;font:inherit;color:inherit;margin:0;}',
      // Tabroom puts an empty ::after on every div (a clearfix); in a flex row it takes a slot and a gap of its own.
      '#judge-ranks-bar::after,#judge-ranks-bar div::after,#judge-ranks-panel::after,#judge-ranks-panel div::after{content:none !important;display:none !important;}',
      '#judge-ranks-bar .jr-label,#judge-ranks-panel .jr-label{font-weight:600;}',
      '#judge-ranks-bar .jr-btn,#judge-ranks-panel .jr-btn{display:inline-block;width:auto;min-width:0;height:auto;padding:0 12px;border:1px solid #1b365d;border-radius:4px;background:#1b365d;color:#fff;font-size:13px;font-weight:600;line-height:28px;white-space:nowrap;cursor:pointer;text-transform:none;letter-spacing:normal;}',
      '#judge-ranks-bar .jr-btn:hover{background:#26497a;}',
      '#judge-ranks-bar .jr-btn.jr-light,#judge-ranks-panel .jr-btn.jr-light{background:#fff;color:#1b365d;}',
      '#judge-ranks-bar .jr-btn.jr-light,#judge-ranks-panel .jr-btn.jr-light{border-color:#9aaabb;}',
      '#judge-ranks-bar .jr-btn.jr-light:hover,#judge-ranks-panel .jr-btn.jr-light:hover{background:#e8eef5;}',
      // Things you do with the ranks once they're there (copy, download, delete) are quieter than the views.
      '#judge-ranks-bar .jr-btn.jr-quiet,#judge-ranks-panel .jr-btn.jr-quiet{padding:0 4px;border-color:transparent;background:none;color:#1b365d;}',
      '#judge-ranks-bar .jr-btn.jr-quiet:hover,#judge-ranks-panel .jr-btn.jr-quiet:hover{background:none;text-decoration:underline;}',
      '#judge-ranks-panel .jr-btn.jr-danger{color:#8b2323;}',
      '#judge-ranks-bar .jr-btn:disabled,#judge-ranks-panel .jr-btn:disabled{opacity:.5;cursor:default;}',
      '#judge-ranks-bar :focus-visible,#judge-ranks-panel :focus-visible{outline:2px solid #4a7fc1;outline-offset:1px;}',
      '#judge-ranks-bar .jr-break-row{flex-basis:100%;height:0;}',
      '#judge-ranks-bar input,#judge-ranks-bar select,#judge-ranks-panel input,#judge-ranks-panel select{height:30px;padding:0 8px;border:1px solid #9aaabb;border-radius:4px;background:#fff;color:#222;font-size:13px;}',
      '#judge-ranks-bar input{width:170px;}',
      '#judge-ranks-bar select{width:180px;}',
      '#judge-ranks-panel select{flex:0 1 340px;min-width:0;}',
      '#judge-ranks-panel .jr-pick select{flex-basis:200px;}',
      // A box and its button are one control: joined, and kept together when the bar wraps.
      '#judge-ranks-bar .jr-grp,#judge-ranks-panel .jr-grp{display:inline-flex;align-items:stretch;}',
      '#judge-ranks-bar .jr-grp > :first-child,#judge-ranks-panel .jr-grp > :first-child{border-right:0;border-radius:4px 0 0 4px;}',
      '#judge-ranks-bar .jr-grp > .jr-btn,#judge-ranks-panel .jr-grp > .jr-btn{border-radius:0 4px 4px 0;}',
      '#judge-ranks-bar .jr-share{display:inline-flex;flex-wrap:wrap;align-items:center;gap:4px 10px;margin-left:auto;}',
      '#judge-ranks-bar .jr-status{flex-basis:100%;color:#555;font-size:13px;}',
      '#judge-ranks-bar .jr-status:empty{display:none;}',
      '#judge-ranks-bar .jr-anon{display:inline-flex;align-items:center;gap:6px;cursor:pointer;color:#1b365d;font-size:13px;}',
      '#judge-ranks-bar .jr-anon input{width:auto;height:auto;margin:0;padding:0;cursor:pointer;}',
      '#judge-ranks-panel{display:block;}',
      '#judge-ranks-panel .jr-ptop{display:flex;flex-wrap:wrap;align-items:center;gap:10px;}',
      '#judge-ranks-panel .jr-ptop .jr-label{font-size:15px;}',
      '#judge-ranks-panel .jr-close{margin-left:auto;}',
      '#judge-ranks-panel .jr-phead{margin:18px 0 6px;font-size:14px;font-weight:600;}',
      '#judge-ranks-panel a{color:#1b365d;text-decoration:underline;}',
      '#judge-ranks-panel .jr-phead a{margin-left:8px;font-weight:400;}',
      // Lines between rows only; every table is as wide as the panel, so their edges line up.
      '#judge-ranks-panel table{width:100%;border-collapse:collapse;border:1px solid #d5dee8;background:#fff;font-size:13px;}',
      '#judge-ranks-panel th,#judge-ranks-panel td{padding:7px 10px;border:0;border-bottom:1px solid #e3e9f0;text-align:left;vertical-align:baseline;}',
      '#judge-ranks-panel tbody tr:last-child td{border-bottom:0;}',
      '#judge-ranks-panel th{padding:5px 10px;background:#e8eef5;color:#46586c;font-size:12px;font-weight:600;vertical-align:bottom;}',
      '#judge-ranks-panel .jr-ptop + div{margin-top:8px;}',
      '#judge-ranks-panel .jr-tags{display:flex;flex-wrap:wrap;gap:4px;}',
      '#judge-ranks-panel .jr-vs{display:inline-flex;align-items:center;gap:4px;margin-right:8px;white-space:nowrap;}',
      '#judge-ranks-panel .jr-last-r th:last-child,#judge-ranks-panel .jr-last-r td:last-child{width:1%;text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums;}',
      '#judge-ranks-panel .jr-last-r td:first-child{width:36%;}',
      '#judge-ranks-panel td .jr-sessions{max-width:none;margin:0;}',
      '#judge-ranks-panel td .jr-sub{display:block;margin-top:2px;color:#5a6b7d;font-size:12px;}',
      // A judge's ranks at each tournament, one per line: rank, tournament, sessions.
      '#judge-ranks-panel .jr-hl{display:flex;align-items:baseline;gap:8px;}',
      '#judge-ranks-panel .jr-hl + .jr-hl{margin-top:4px;}',
      '#judge-ranks-panel .jr-hl .jr-rk{flex:none;min-width:2.2em;}',
      '#judge-ranks-panel .jr-hl .jr-when{color:#5a6b7d;font-size:12px;white-space:nowrap;}',
      '#judge-ranks-panel .jr-pnote{margin-top:6px;color:#5a6b7d;font-size:12px;}',
      '#judge-ranks-panel .jr-psub{margin:12px 0 5px;color:#333;font-size:13px;}',
      '#judge-ranks-panel tr.jr-sel td{background:#fff3c4;font-weight:600;}',
      '#judge-ranks-panel .jr-tracked{margin-top:10px;gap:6px 8px;font-size:13px;}',
      '#judge-ranks-panel .jr-chip{display:inline-flex;align-items:center;gap:2px;height:30px;padding:0 4px 0 10px;border:1px solid #b9c7d6;border-radius:15px;background:#fff;}',
      '#judge-ranks-panel .jr-chip.jr-on{border-color:#1b365d;box-shadow:inset 0 0 0 1px #1b365d;}',
      '#judge-ranks-panel .jr-who{padding:0;border:0;background:none;color:#1b365d;cursor:pointer;}',
      '#judge-ranks-panel .jr-on .jr-who{font-weight:600;}',
      // Results, Compare, Judges
      '#judge-ranks-panel .jr-tabs{display:inline-flex;gap:4px;margin-left:6px;}',
      '#judge-ranks-panel .jr-tab{padding:0 12px;border:0;border-radius:4px;background:none;color:#46586c;font-size:13px;font-weight:600;line-height:30px;cursor:pointer;}',
      '#judge-ranks-panel .jr-tab:hover{background:#e8eef5;}',
      '#judge-ranks-panel .jr-tab[aria-pressed="true"]{background:#dde7f2;color:#1b365d;}',
      '#judge-ranks-panel .jr-pbody > .jr-ptop{margin:12px 0;}',
      '#judge-ranks-panel .jr-more{margin-top:4px;}',
      '#jr-career #judge-ranks-panel{margin:0;padding:16px 18px;background:#fff;}',
      '#jr-career #judge-ranks-panel .jr-tabs{margin-left:0;}',
      '#judge-ranks-panel input.jr-wide{flex:0 1 280px;width:auto;}',
      '#judge-ranks-panel .jr-empty{margin:14px 0;font-size:13px;}',
      // Feedback: a fold per tournament, then a block per judge.
      '#judge-ranks-panel .jr-when{color:#5a6b7d;font-size:12px;font-weight:400;white-space:nowrap;}',
      '#judge-ranks-panel .jr-fb{border-top:1px solid #d5dee8;}',
      '#judge-ranks-panel .jr-fb > summary{padding:10px 2px;font-weight:600;cursor:pointer;}',
      '#judge-ranks-panel .jr-fb > summary .jr-when{margin-left:10px;}',
      '#judge-ranks-panel .jr-fcard{margin:0 0 20px 18px;}',
      '#judge-ranks-panel .jr-fhead{display:flex;align-items:center;gap:6px;}',
      '#judge-ranks-panel .jr-fhead .jr-sl{min-width:42px;}',
      '#judge-ranks-panel .jr-fitem{margin:8px 0 0 48px;}',
      '#judge-ranks-panel .jr-fmeta{display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 10px;font-size:13px;}',
      '#judge-ranks-panel .jr-fmeta b{font-weight:600;}',
      '#judge-ranks-panel .jr-ftext{max-width:72ch;margin-top:2px;color:#2b3b4d;font-size:13.5px;line-height:1.5;white-space:pre-wrap;overflow-wrap:anywhere;}',
      '#judge-ranks-panel mark{background:#ffe58a;}',
      '#judge-ranks-panel .jr-x{padding:0 6px;border:0;background:none;color:#5a6b7d;font-weight:700;cursor:pointer;}',
      '#judge-ranks-panel .jr-x:hover{color:#8b2323;}',
      '#judge-ranks-panel input{width:190px;}',
      '#judge-ranks-panel input[type=checkbox]{flex:none;width:auto;height:auto;margin:0;}',
      '#judge-ranks-panel .jr-auto{display:flex;align-items:center;gap:7px;font-size:13px;}',
      '#judge-ranks-panel .jr-foot{margin-top:18px;padding-top:12px;border-top:1px solid #d5dee8;gap:6px 14px;}',
      '#judge-ranks-panel .jr-foot .jr-auto{flex-basis:100%;}',
      '#judge-ranks-panel .jr-foot .jr-pnote{margin-top:0;}',
      '#judge-ranks-panel .jr-foot .jr-danger{margin-left:auto;}',
      'table td button.jr-row.jr-row{all:revert;display:block;width:fit-content;margin:4px 0 0;padding:1px 8px;border:1px solid #9aaabb;border-radius:10px;background:#fff;color:#1b365d;font:600 11px/1.3 -apple-system,BlinkMacSystemFont,"Segoe UI",Helvetica,Arial,sans-serif;white-space:normal;word-break:normal;overflow-wrap:normal;text-align:center;cursor:pointer;vertical-align:middle;width:auto;height:auto;text-transform:none;}',
      // The button may wrap to "Judge / ranks": Tabroom fits wide tables (10 judge columns) by squeezing every column,
      // and a button that can't wrap would stop the Entry column squeezing and push the table under the sidebar.
      'table td button.jr-row.jr-row:hover{background:#e8eef5;}',
      // Judge prep on pairings pages (prep.js): the tracked person's chamber, their name, and the line under known judges.
      'tr.jr-mine > td{background:#fff3b0 !important;}',
      'span.jr-me{font-weight:700;}',
      '.jr-prep{display:block;margin-top:2px;color:#5b41a8;font-size:12px;font-weight:600;line-height:1.5;white-space:normal;cursor:default;}',
      // Paradigm preview (prep.js), shown on hover over any judge link the extension draws.
      '#jr-paradigm{all:initial;position:fixed;z-index:2147483000;box-sizing:border-box;max-height:320px;overflow:auto;padding:10px 12px;border:1px solid #b9c7d6;border-radius:6px;background:#fff;box-shadow:0 4px 18px rgba(0,0,0,.18);font:13px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",Helvetica,Arial,sans-serif;color:#1b2b3c;}',
      '#jr-paradigm[hidden]{display:none;}',
      '#jr-paradigm .jr-pt{display:block;margin-bottom:4px;font-weight:700;color:#1b365d;}',
      '#jr-paradigm .jr-pb{display:block;white-space:pre-line;}',
      '#jr-paradigm .jr-pf{display:block;margin-top:6px;color:#6a7a8c;font-size:11.5px;}',
      // The all-sessions table built on round results pages, styled like Tabroom's results tables.
      // Tabroom makes every table fixed-layout (equal columns); this one sizes columns to their content.
      '#judge-ranks-combined{width:100%;table-layout:auto !important;margin:4px 0 18px;border-collapse:collapse;font-size:14px;}',
      '#judge-ranks-combined tbody tr{background:#fff;}',
      '#judge-ranks-combined th{padding:8px;border-bottom:2px solid #f0a830;background:#fbebcc;text-align:left;font-weight:600;}',
      '#judge-ranks-combined td{padding:8px;border-bottom:1px solid #e4e4e4;vertical-align:middle;}',
      '#judge-ranks-combined tbody tr:nth-child(even){background:#f6f6f6;}',
      '#judge-ranks-combined td:first-child,#judge-ranks-combined th:first-child{text-align:right;white-space:nowrap;}',
      '.jr-combined-head{margin:14px 0 4px;font:600 14px/1.4 -apple-system,BlinkMacSystemFont,"Segoe UI",Helvetica,Arial,sans-serif;color:#1b365d;}'
    ].join('\n');
    document.head.appendChild(st);
  }
}
function initBar(){
  const isResults=[...document.querySelectorAll('table')].some(t=>t.tHead&&t.tHead.rows[0]&&[...t.tHead.rows[0].cells].some(c=>/^(Ballots|Entry)$/.test(c.textContent.trim())));
  if(!isResults||document.getElementById('judge-ranks-bar')) return;
  const first=[...document.querySelectorAll('table')].find(t=>t.tHead&&t.tHead.rows[0]);
  // Every name on the page, and each school's names, read from the Entry and School columns.
  const people=[]; document.querySelectorAll('table').forEach(t=>{const h=t.tHead&&t.tHead.rows[0]; if(!h||/-sticky$/.test(t.id)) return; const hs=[...h.cells].map(c=>c.textContent.trim());
    const i=hs.indexOf('Entry'), si=hs.findIndex(x=>/^(School|Institution)$/.test(x)); if(i<0) return;
    [...(t.tBodies[0]?.rows||[])].forEach(r=>{const n=entryText(r.cells[i]); if(n) people.push({name:n,school:si>=0?entryText(r.cells[si]):''});});});
  const names=[...new Set(people.map(p=>p.name))].sort();
  const schools=[...new Set(people.map(p=>p.school).filter(Boolean))].sort();
  addBarStyles();
  const bar=document.createElement('div'); bar.id='judge-ranks-bar';
  bar.innerHTML='<span class="jr-label">Judge ranks:</span><button type="button" class="jr-btn" data-a="all">Show everyone</button>'
    +'<span class="jr-grp"><input list="judge-ranks-names" placeholder="or one person\u2026" aria-label="One person"><button type="button" class="jr-btn jr-light" data-a="one">Show</button></span>'
    +(schools.length?'<span class="jr-grp"><select data-r="team" aria-label="One team"><option value="">or a team\u2026</option></select><button type="button" class="jr-btn jr-light" data-a="team">Show</button></span>':'')
    +'<span class="jr-break-row"></span>'
    +'<button type="button" class="jr-btn jr-light" data-a="judge" title="Pick a judge and see the order they ranked their chamber in">By judge</button>'
    // Only offered when the sidebar has a next round to compare with.
    +(breakCheck().error?'':'<button type="button" class="jr-btn jr-light" data-a="break" title="Mark who advanced to the next round, and how far everyone else was from the break">Who advanced?</button>')
    +'<button type="button" class="jr-btn jr-light" data-a="season" title="Your results across tournaments, and every judge\u2019s record, saved in this browser only">My career</button>'
    +'<span class="jr-share"><label class="jr-anon" title="Share a chamber without showing who everyone else is: other people become Competitor 1, 2\u2026 here and in copies. You and the people you track keep your names."><input type="checkbox" data-r="hide">Hide other names</label>'
    +'<button type="button" class="jr-btn jr-quiet" data-a="copy" title="Copy every judge\u2019s rank, one per line, to paste into Google Sheets or Excel">Copy for Sheets</button>'
    +'<button type="button" class="jr-btn jr-quiet" data-a="csv" title="Download every judge\u2019s rank as a CSV file">Download CSV</button></span>'
    +'<span id="judge-ranks-status" class="jr-status" role="status"></span><datalist id="judge-ranks-names"></datalist>';
  const dl=bar.querySelector('datalist'); names.forEach(n=>{const o=document.createElement('option'); o.value=n; dl.appendChild(o);});
  const ts=bar.querySelector('[data-r="team"]'); if(ts) schools.forEach(s=>{const o=document.createElement('option'); o.value=s; o.textContent=s+' ('+people.filter(p=>p.school===s).length+')'; ts.appendChild(o);});
  first.parentNode.insertBefore(bar,first);
  const status=bar.querySelector('#judge-ranks-status');
  bar.querySelector('[data-r="hide"]').addEventListener('change',async e=>{ await applyHide(e.target.checked);
    status.textContent=e.target.checked?'Names hidden, here and in copies.':'Names shown.'; });
  bar.querySelector('input').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();bar.querySelector('[data-a="one"]').click();}});
  // Runs one task at a time and reports in the status line. A click made while another task is loading
  // (such as the automatic fill when the page opens) waits its turn instead of being dropped.
  let queue=Promise.resolve();
  const task=(start,fn)=>(queue=queue.then(()=>runTask(start,fn)));
  const runTask=async(start,fn)=>{
    status.textContent=start;
    try{ const m=await fn(); status.textContent=m||(status.textContent===start?'Done.':status.textContent);
      // Save tracked people and judges to the season (season.js), and say so.
      try{ const x=await seasonAfter(); if(x) status.textContent=status.textContent+' '+x; }catch(e){}
      status.textContent=status.textContent.trim(); }
    catch(err){ status.textContent=isSignedOut(err)?err.message:'Something went wrong: '+err.message; }
  };
  const say=m=>{status.textContent=m;};
  const go=(only,scroll)=>task(only?'Loading '+(only instanceof Set?'the team':only)+'…':'Loading…',async()=>{
    document.querySelectorAll('tr').forEach(r=>r.style.background='');
    JR.hide.focus=only instanceof Set?[...only]:only?[only]:[];
    await run({only, scroll, say});
    if(JR.hide.on) await applyHide(true);
  });
  // Export and the judge view need every row filled in first.
  const ensureAll=async()=>{ if(!JR.full){ status.textContent='Filling in everyone first…'; await run({say:()=>{}}); } };
  bar.addEventListener('click',e=>{
    const a=e.target.dataset&&e.target.dataset.a; if(!a) return;
    if(a==='all') return go(null,true);
    if(a==='one'){ const only=bar.querySelector('input').value.trim(); if(!only){ status.textContent='Type a name first.'; return; } return go(only,true); }
    if(a==='team'){ const s=ts.value; if(!s){ status.textContent='Pick a school first.'; return; } return go(new Set(people.filter(p=>p.school===s).map(p=>p.name)),true); }
    if(a==='judge') return task('Loading…',async()=>{ await ensureAll(); showJudgePanel(bar); return ' '; });
    if(a==='break') return task('Checking who advanced…',async()=>{
      const info=await breakInfo(pageGetter(),new URLSearchParams(location.search).get('tourn_id'));
      if(info.error) return info.error;
      addCellStyles(); const r=drawBreak(info);
      return r.shown?`Added a Break column by comparing with the ${info.next} page`+(r.tbName&&r.tbName!=='Place'?`, measured in ${r.tbName} (the tournament\u2019s first tiebreaker).`:'.'):'Couldn\u2019t find the Place or tiebreaker columns on this page.'; });
    if(a==='copy') return task('Loading…',async()=>{ await ensureAll(); const rows=exportRows();
      if(rows.length<2) return 'Nothing to copy yet.';
      if(await copyText(toTSV(rows))) return `Copied ${rows.length-1} ranks for Sheets or Excel.`;
      return `Your browser blocked copying, so I downloaded ${downloadCSV(rows)} instead.`; });
    if(a==='season') return task('Opening My career\u2026',async()=>{ await showSeasonPanel(bar); return ' '; });
    if(a==='csv') return task('Loading…',async()=>{ await ensureAll(); const rows=exportRows(); if(rows.length<2) return 'Nothing to export yet.'; return `Downloaded ${downloadCSV(rows)} (${rows.length-1} ranks).`; });
  });
  // A small button next to every name shows that one person's judge ranks.
  document.querySelectorAll('table').forEach(t=>{
    const h=t.tHead&&t.tHead.rows[0]; if(!h) return;
    const i=[...h.cells].findIndex(c=>c.textContent.trim()==='Entry'); if(i<0) return;
    [...(t.tBodies[0]?.rows||[])].forEach(r=>{
      const c=r.cells[i]; const n=entryText(c); if(!n||c.querySelector('.jr-row')) return;
      const b=document.createElement('button'); b.type='button'; b.className='jr-row'; b.textContent='Ranks'; b.title='Show '+n+'\u2019s judge ranks';
      b.addEventListener('click',e=>{ e.preventDefault(); e.stopPropagation(); go(n,false); });
      c.appendChild(b);
    });
  });
  // Tracked people on this page are filled in (and saved) without a click.
  seasonAutoFill().then(here=>{ if(here) go(here,false); }).catch(()=>{});
}
// ---- "Hide other names", for screenshots and shared copies ----
// Everyone except you and the people you track becomes "Competitor 1", "Competitor 2"… (numbered in page order) and
// their school "School A", "School B"…, in the table, the By judge panel and copies/downloads. The real text stays on
// each cell (data-jr-name) so everything that reads names keeps working, and unticking puts it back.
// Puts text into a cell's first piece of text (outside the row's own button) and empties the rest; null restores it.
function swapCellText(c,text){
  if(!c.jrOrig){ c.jrOrig=[]; const w=document.createTreeWalker(c,NodeFilter.SHOW_TEXT);
    while(w.nextNode()) if(!w.currentNode.parentElement.closest('.jr-row')) c.jrOrig.push([w.currentNode,w.currentNode.nodeValue]); }
  let done=false;
  c.jrOrig.forEach(([n,v])=>{ if(text==null){ n.nodeValue=v; return; } if(!v.trim()) return;
    n.nodeValue=done?'':v.replace(v.trim(),text); done=true; });
}
async function applyHide(on){
  const h=JR.hide; h.on=on;
  if(on){ let tracked=[]; if(typeof seasonLoad==='function'){ try{ tracked=(await seasonLoad()).tracked||[]; }catch(e){} }
    // You, the people you track, and whoever you just looked up (one person or a team) keep their names.
    h.keep=new Set([JR.me,...tracked,...h.focus].filter(Boolean).map(hideKey)); }
  // Numbered in page order, so the winner is Competitor 1 on a Final Places page.
  h.names.clear(); h.schools.clear(); h.keepSchools.clear();
  const rows=[];
  document.querySelectorAll('table').forEach(t=>{ const hr=t.tHead&&t.tHead.rows[0]; if(!hr||/-sticky$/.test(t.id)) return;
    const hs=[...hr.cells].map(c=>c.textContent.trim()), i=hs.indexOf('Entry'), si=hs.findIndex(x=>/^(School|Institution)$/.test(x)); if(i<0) return;
    [...(t.tBodies[0]?.rows||[])].forEach(r=>{ const c=r.cells[i], sc=si>=0?r.cells[si]:null; if(!c) return; const n=entryText(c); if(!n) return;
      c.dataset.jrName=n; if(sc) sc.dataset.jrName=entryText(sc); rows.push({c,sc,n});
      if(sc&&h.keep.has(hideKey(n))) h.keepSchools.add(sc.dataset.jrName); }); });
  // Numbered by row, counting the people who keep their names, so 2nd place is Competitor 2 whoever is named above.
  const seen=new Set(); rows.forEach(({n})=>{ if(seen.has(n)) return; seen.add(n); const k=seen.size; if(!h.keep.has(hideKey(n))) h.names.set(n,'Competitor\u00a0'+k); });
  rows.forEach(({c,sc,n})=>{ swapCellText(c,on?shownName(n):null); if(sc) swapCellText(sc,on?shownSchool(sc.dataset.jrName,n):null); });
  // The By judge panel redraws with the new names.
  const sel=document.querySelector('#judge-ranks-panel select'); if(sel) sel.dispatchEvent(new Event('change'));
}
// Round results pages (one session, chamber by chamber) get one button: build a table of everyone across every
// session posted, then the usual bar on it. MSDL States posts its Congress results only this way.
function roundsInit(){
  if(document.getElementById('judge-ranks-bar')) return;
  const t0=[...document.querySelectorAll('table')].find(t=>!/-sticky$/.test(t.id)&&/Institution/.test(t.rows[0]?.textContent||'')&&/\b[SP]\d*\s*[\u2013-]/.test(t.rows[0]?.textContent||''));
  if(!t0) return;
  addBarStyles();
  const bar=document.createElement('div'); bar.id='judge-ranks-bar';
  bar.innerHTML='<span class="jr-label">Judge ranks:</span><button type="button" class="jr-btn" data-a="combine">Show every session in one table</button><span id="judge-ranks-status" class="jr-status">One row per person, with every judge\u2019s rank from every session this tournament posted.</span>';
  t0.parentNode.insertBefore(bar,t0);
  const status=bar.querySelector('#judge-ranks-status');
  bar.querySelector('[data-a="combine"]').addEventListener('click',async e=>{
    e.target.disabled=true; status.textContent='Loading the round results pages\u2026';
    try{
      const tid=new URLSearchParams(location.search).get('tourn_id');
      const cache=(window.__judgeRanksCache=window.__judgeRanksCache||{});
      const RP=cache['rp'+tid]||(cache['rp'+tid]=await fetchRoundResults(pageGetter(),tid));
      const people=new Map();
      RP.forEach(pg=>pg.chambers.forEach(ch=>ch.rows.forEach(r=>{ if(!r.name) return; const k=r.name.toLowerCase();
        const p=people.get(k)||{name:r.name,school:r.school,ranks:[]}; ch.cols.forEach((c,i)=>{ if(!c.parli&&r.ranks[i]!=null) p.ranks.push(r.ranks[i]); }); people.set(k,p); })));
      if(!people.size){ status.textContent='Couldn\u2019t read anyone from the round results pages.'; e.target.disabled=false; return; }
      const avg=p=>p.ranks.length?p.ranks.reduce((a,b)=>a+b,0)/p.ranks.length:99;
      const list=[...people.values()].sort((a,b)=>avg(a)-avg(b)||a.name.localeCompare(b.name));
      const t=document.createElement('table'); t.id='judge-ranks-combined';
      t.innerHTML='<thead><tr><th title="Average of every judge\u2019s rank (parliamentarians not counted), across every session posted">Avg. rank</th><th>Entry</th><th>School</th></tr></thead><tbody></tbody>';
      list.forEach(p=>{ const r=document.createElement('tr'); [avg(p)===99?'':avg(p).toFixed(1),p.name,p.school].forEach(v=>{ const c=document.createElement('td'); c.textContent=v; r.appendChild(c); }); t.tBodies[0].appendChild(r); });
      const h=document.createElement('div'); h.className='jr-combined-head'; h.textContent=`Everyone across ${RP.map(p=>p.label).join(', ')} (${list.length} people), by average rank. Tabroom\u2019s own table for this session is below.`;
      bar.replaceWith(h); h.after(t);
      initBar();
      document.querySelector('#judge-ranks-bar [data-a="all"]').click();
    }catch(err){ status.textContent=isSignedOut(err)?err.message:'Something went wrong: '+err.message; e.target.disabled=false; }
  });
}
if(careerPage()) careerInit();
else if(/\/user\/student\/history\.mhtml/.test(location.pathname)) historyInit();
else if(/\/user\/student\/index\.mhtml/.test(location.pathname)) recordsInit();
else if(/\/postings\/round\.mhtml/.test(location.pathname)) prepInit();
else if(/round_results\.mhtml/.test(location.pathname)){ roundsInit(); initParadigmHover(); }
else { initBar(); if(document.getElementById('judge-ranks-bar')){ addCellStyles(); fitTables(); initParadigmHover(); } }
})();
