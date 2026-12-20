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
  }catch(e){} }
  const seen=new Set(); links=links.filter(l=>{const k=l.url.searchParams.get('round_id'); if(!k||seen.has(k)) return false; seen.add(k); return true;}).slice(0,30);
  const lastName=t=>{const w=t.trim().split(/\s+/); const n=(w.length>1?w.slice(1):w).join(' '); return /[a-z]/.test(n)&&/[A-Z]/.test(n)?n:cap(n.toLowerCase());};
  const pages=[];
  for(const l of links){
    let d; try{ d=(await P(l.url.pathname+l.url.search)).doc; }catch(e){ continue; }
    const chambers=[]; let cur=null;
    for(const tr of d.querySelectorAll('table tr')){
      const cells=[...tr.cells]; if(cells.length<4) continue;
      if(cells[0].tagName==='TH'){ const hs=cells.map(c=>c.textContent.trim()); const ni=['Name','Entry','Code'].map(h=>hs.indexOf(h)).find(i=>i>=0)??-1; const ji=hs.indexOf('Institution')+1; if(ni<0||ji<1){ cur=null; continue; }
        cur={ni,ji,cols:cells.slice(ji).map(c=>{const tx=c.textContent.trim(), full=c.getAttribute('title')||tx.replace(/^[A-Z]+\d*\s*[–-]\s*/,''); const w=full.trim().split(/\s+/); return {name:lastName(full), first:w.length>1?w[0]:'', parli:/^P\s*[–-]/.test(tx)};}),rows:[]}; chambers.push(cur); continue; }
      if(!cur) continue;
      cur.rows.push({name:(cells[cur.ni]?.textContent||'').replace(/\s+/g,' ').trim().replace(/^[A-Z0-9]{1,4} (?=[A-Z][a-z])/,''), ranks:cells.slice(cur.ji).map(c=>{const m=c.textContent.trim().match(/^\d+/); return m?+m[0]:null;})});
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
function paradigmURL(j){ return '/index/paradigm.mhtml?search_first='+encodeURIComponent((j.first||'').replace(/\.$/,''))+'&search_last='+encodeURIComponent(j.name); }
function judgeText(j){ return j.name?`${j.name}${j.parli?' (parli)':''} ${j.rank}`:String(j.rank); }
function sessionText(s){
  if(s.raw) return s.raw;
  return `${s.label}: ${s.judges.map(judgeText).join(', ')}`+(s.total!=null?` (total ${s.total})`:'')+(s.extra&&s.extra.length?`; parli ${s.extra.map(j=>j.name+' '+j.rank).join(', ')}`:'');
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
function chip(r){ const b=document.createElement('span'); b.className='jr-rk'; b.textContent=r; b.style.background=rankColor(r); return b; }
function fillCell(c, sessions){
  c.textContent=''; c.dataset.jrText=sessions.map(sessionText).join('\n');
  for(const s of sessions){
    const line=document.createElement('div'); line.className='jr-line';
    if(s.raw){ line.textContent=s.raw; c.appendChild(line); continue; }
    line.append(s.label+': ');
    s.judges.forEach((j,k)=>{ if(k) line.append(', '); if(j.name){ line.append(judgeNode(j)); line.append(j.parli?' (parli) ':' '); } line.append(chip(j.rank)); });
    if(s.total!=null) line.append(` (total ${s.total})`);
    if(s.extra&&s.extra.length){ line.append('; parli '); s.extra.forEach((j,k)=>{ if(k) line.append(', '); line.append(judgeNode(j),' ',chip(j.rank)); }); }
    const sp=splitInfo(s);
    if(sp){ const b=document.createElement('span'); b.className='jr-split'; b.textContent='split'; b.title=`Judges disagreed: ranks from ${sp.lo} to ${sp.hi}`; line.append(' ',b); }
    c.appendChild(line);
  }
}
// Every Judge ranks cell is styled here, since Tabroom's CSS would restyle links and spans.
function addCellStyles(){
  if(document.getElementById('judge-ranks-cell-style')) return;
  const st=document.createElement('style'); st.id='judge-ranks-cell-style';
  st.textContent=[
    'td .jr-line{margin:1px 0;line-height:1.7;}',
    'td .jr-rk{display:inline-block;min-width:1.6em;padding:0 4px;border-radius:3px;color:#1b1b1b;font-weight:600;text-align:center;line-height:1.4;}',
    'td a.jr-judge{color:#1b365d;text-decoration:underline dotted;}',
    'td a.jr-judge:hover{text-decoration:underline;}',
    'td .jr-split{display:inline-block;padding:0 5px;border-radius:8px;background:#7a1f1f;color:#fff;font-size:11px;font-weight:600;line-height:1.5;}',
    'td.jr-break{white-space:normal;min-width:140px;text-align:left;font-size:12px;}',
    'td .jr-adv{display:inline-block;padding:1px 6px;border-radius:8px;background:#d6f0d6;color:#1d5a1d;font-weight:600;}',
    'td .jr-miss{display:inline-block;padding:1px 6px;border-radius:8px;background:#fbe3c8;color:#7a3e00;font-weight:600;}'
  ].join('\n');
  document.head.appendChild(st);
}
function legendText(){ return 'Colors: green is a 1, red is a 9 or worse. "split" marks a session where judges were 5 or more ranks apart. Judge names link to their Tabroom paradigms.'; }

// ---- export: one line per judge's rank ----
function exportRows(){
  const out=[['Entry','School','Session','Judge','Rank','Role','Session total','Split']];
  // In page order, whatever order the rows were filled in.
  const recs=[...JR.byRow.entries()].filter(([r])=>r.isConnected).sort(([a],[b])=>a.compareDocumentPosition(b)&Node.DOCUMENT_POSITION_FOLLOWING?-1:1).map(([,v])=>v);
  for(const rec of recs) for(const s of rec.sessions){
    if(s.raw) continue; const sp=splitInfo(s)?'yes':'';
    s.judges.forEach(j=>out.push([rec.entry,rec.school,s.label,j.name&&j.name!=='?'?j.name:'',j.rank,j.parli?'parliamentarian':'judge',s.total??'',sp]));
    (s.extra||[]).forEach(j=>out.push([rec.entry,rec.school,s.label,j.name,j.rank,'parliamentarian (not counted)',s.total??'',sp]));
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
function judgeIndex(){
  const multi=new Set([...JR.byRow.values()].map(r=>r.table)).size>1, idx={};
  for(const [row,rec] of JR.byRow){ if(!row.isConnected) continue;
    for(const s of rec.sessions){ if(s.raw) continue;
      const all=[...s.judges.map(j=>({...j})),...(s.extra||[]).map(j=>({...j,parli:true,uncounted:true}))];
      all.forEach((j,k)=>{ if(!plainName(j.name)) return;
        // The round results pages say which chamber each row was in; otherwise one table per chamber.
        const ch=s.chamber?'c'+s.chamber:multi?'t'+rec.table:'';
        const no=s.chamber?+s.chamber.split('-')[1]+1:multi?rec.table+1:null;
        const key=[s.label,j.name,j.parli?'P':'',ch].join('|');
        const e=idx[key]||(idx[key]={key,name:j.name,first:j.first,parli:j.parli,uncounted:!!j.uncounted,label:s.label,chamber:ch,chamberNo:no,rows:[]});
        e.rows.push({entry:rec.entry,school:rec.school,rank:j.rank,total:s.total,others:all.filter((o,m)=>m!==k).map(o=>(o.name&&o.name!=='?'?o.name+' ':'')+o.rank)});
      }); }
  }
  const order=l=>{const n=+(l.match(/\d+/)||[0])[0]; return /final/i.test(l)?999:/sem/i.test(l)?998:/qtr|quarter/i.test(l)?997:/octo/i.test(l)?996:n;};
  return Object.values(idx).sort((a,b)=>order(a.label)-order(b.label)||(a.chamberNo||0)-(b.chamberNo||0)||a.name.localeCompare(b.name));
}
function judgeLabel(e){ return `${e.name}${e.parli?' (parli)':''}, ${e.label}${e.chamberNo?', chamber '+e.chamberNo:''}`; }
function showJudgePanel(anchor){
  const list=judgeIndex();
  let p=document.getElementById('judge-ranks-panel');
  if(!p){ p=document.createElement('div'); p.id='judge-ranks-panel'; anchor.parentNode.insertBefore(p,anchor.nextSibling); }
  if(!list.length){ p.innerHTML=''; const m=document.createElement('div'); m.textContent='No judge names on this page yet, so there is nothing to show by judge.'; p.appendChild(m); return; }
  p.innerHTML='<div class="jr-ptop"><span class="jr-label">How one judge ranked their chamber:</span><select></select><button type="button" class="jr-btn jr-light" data-a="close">Close</button></div><div class="jr-pbody"></div>';
  const sel=p.querySelector('select'), body=p.querySelector('.jr-pbody');
  let lastGroup=null, og=null;
  list.forEach((e,i)=>{ const g=e.label+(e.chamberNo?', chamber '+e.chamberNo:''); if(g!==lastGroup){ og=document.createElement('optgroup'); og.label=g; sel.appendChild(og); lastGroup=g; }
    const o=document.createElement('option'); o.value=i; o.textContent=e.name+(e.parli?' (parli)':'')+' ('+e.rows.length+' ranked)'; og.appendChild(o); });
  const draw=()=>{ const e=list[+sel.value]; body.textContent='';
    const h=document.createElement('div'); h.className='jr-phead'; h.append(judgeLabel(e)+'. ');
    const a=judgeNode(e); a.textContent='Paradigm'; h.append(a); body.appendChild(h);
    const t=document.createElement('table'); t.className='jr-ptable';
    t.innerHTML='<thead><tr><th>Rank</th><th>Entry</th><th>School</th><th>Other judges</th><th>Session total</th></tr></thead><tbody></tbody>';
    e.rows.slice().sort((x,y)=>x.rank-y.rank||x.entry.localeCompare(y.entry)).forEach(r=>{
      const tr=document.createElement('tr'); const td=v=>{const c=document.createElement('td'); if(v instanceof Node) c.appendChild(v); else c.textContent=v??''; tr.appendChild(c);};
      td(chip(r.rank)); td(r.entry); td(r.school); td(r.others.join(', ')); td(r.total); t.tBodies[0].appendChild(tr); });
    body.appendChild(t);
    const n=document.createElement('div'); n.className='jr-pnote'; n.textContent=e.uncounted?'This parliamentarian\u2019s ranks aren\u2019t counted in the session totals.':'Only people whose ranks from this judge could be named are listed.'; body.appendChild(n); };
  sel.addEventListener('change',draw);
  p.querySelector('[data-a="close"]').addEventListener('click',()=>p.remove());
  draw(); p.scrollIntoView({block:'nearest'});
}

// ---- who advanced: compares this results page with the next round's results ----
const LEVELS=[[/octo/i,1],[/quarter|qtr/i,2],[/semi/i,3],[/final/i,4]];
function levelOf(label){ if(/place|bid|speaker|award|qualif/i.test(label)) return -1; for(const [re,n] of LEVELS) if(re.test(label)) return n; return /prelim|session|round|chamber/i.test(label)?0:-1; }
async function breakInfo(P,tid){
  const nn=t=>(t||'').replace(/\s+/g,' ').trim().toLowerCase();
  let links=[...document.querySelectorAll('a[href*="event_results.mhtml"]')].map(a=>({label:a.textContent.replace(/\s+/g,' ').trim(),url:new URL(a.getAttribute('href'),location.href)}));
  const here=new URLSearchParams(location.search).get('result_id');
  const cur=links.find(l=>l.url.searchParams.get('result_id')===here)?.label||[...document.querySelectorAll('h4,h5')].map(h=>h.textContent.trim()).find(t=>/results/i.test(t))||'';
  const lv=levelOf(cur);
  if(lv<0) return {error:`This page (${cur||'unknown results'}) isn't a round of chambers, so there's no next round to compare with.`};
  const next=links.filter(l=>levelOf(l.label)>lv).sort((a,b)=>levelOf(a.label)-levelOf(b.label))[0];
  if(!next) return {error:lv===4?'These are the finals, so nobody advances from here.':'This tournament hasn\u2019t posted results for the next round, so I can\u2019t tell who advanced.'};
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
function entryText(c){ if(!c) return ''; return [...c.childNodes].filter(n=>!(n.classList&&n.classList.contains('jr-row'))).map(n=>n.textContent).join('').replace(/\s+/g,' ').trim(); }
async function pairingRosters(P,tid,myName){
  // Reads the tournament's posted pairings and returns {round: Set(names in your chamber)}.
  const norm=t=>t.replace(/\s+/g,' ').trim().toLowerCase();
  const me=norm(myName); const out={};
  let idx; try{ idx=await P('/index/tourn/postings/index.mhtml?tourn_id='+tid); }catch(e){ return out; }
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
function pageGetter(){
  const pc=(window.__judgeRanksPages=window.__judgeRanksPages||{});
  return u=>pc[u]||(pc[u]=(async()=>{const r=await fetch(u,{credentials:'include'});return {doc:new DOMParser().parseFromString(await r.text(),'text/html'),url:r.url}})().catch(e=>{delete pc[u]; throw e;}));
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
  let RP=cache['rp'+tid]||[]; if(!cache['rp'+tid]){ try{ RP=await fetchRoundResults(P,tid); cache['rp'+tid]=RP; }catch(e){} }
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
        c.style.whiteSpace='pre-line'; c.style.minWidth='300px'; c.style.textAlign='left';
        const rn0=entryText(r.cells[ei]); if(skip(rn0)){ if(!c.dataset.shown) c.textContent=''; } else { const ss=roundResultSessions(RP,rn0); fillCell(c,ss); keep(r,ti,rn0,si>=0?entryText(r.cells[si]):'',ss); c.dataset.shown='1'; } if(c.textContent) named++;
        if(opts.only&&!skip(rn0)) mark(r);
      }
    }
    const box=document.getElementById('judge-names-note')||document.createElement('div'); box.id='judge-names-note';
    box.style.cssText='margin:8px 0;padding:8px 10px;background:#fff8e1;border:1px solid #e0c060;font-size:13px;';
    box.textContent=`Judge ranks: this page has no Ballots column, so the ranks for ${named} people come from the tournament's posted round results pages (${RP.map(p=>p.label).join(', ')}). ${legendText()} Reload the page to undo.`;
    ets[0].parentNode.insertBefore(box,ets[0]);
    if(!opts.only) JR.full=true;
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
  }catch(e){ note='Could not read your ballots ('+e.message+').'; }
  // 3. find which row is you, name the judge slots, and work out your chamber
  let me=null, slotNames={}, groups={}, members={};
  if(hist){
    const key=a=>a.slice().sort((x,y)=>x-y).join(',');
    me=Object.keys(entries).find(n=>Object.values(hist).every(h=>{const mine=h.judges.filter(j=>j.rank!=null).map(j=>j.rank); return !mine.length||entries[n][h.round]&&key(entries[n][h.round])===key(mine);}));
    if(me){
      slotNames=nameSlots(entries[me],hist);
      Object.values(hist).forEach(h=>{if(entries[me][h.round]) (groups[h.chamber||('r'+h.round)]=groups[h.chamber||('r'+h.round)]||[]).push(h.round)});
      let rosters={}; try{ rosters=await pairingRosters(P,tid,me); }catch(e){}
      const norm=t=>t.replace(/\s+/g,' ').trim().toLowerCase();
      const fromPairings=[];
      // Only trust the shared slot order if every slot reads as one judge's ballot (no rank 1-10 given twice).
      const oneOrder=(names,s)=>{const n=(entries[me][s]||[]).length; for(let k=0;k<n;k++){const v=names.map(x=>entries[x][s]?.[k]).filter(v=>v!=null); const mx=Math.max(...v); const real=v.filter(x=>x<mx); if(new Set(real).size!==real.length) return false;} return true;};
      for(const s of Object.keys(slotNames)){ const ro=rosters[s]; if(!ro) continue; const m=Object.keys(entries).filter(n=>ro.has(norm(n))&&entries[n][s]&&entries[n][s].length===entries[me][s]?.length);
        if(!oneOrder(m,s)){ members[s]=new Set([me]); note+=` In session ${s} the Ballots column doesn't list judges in the same order for everyone, so only your own row gets judge names there.`; fromPairings.push(s); continue; }
        members[s]=new Set(m); fromPairings.push(s); }
      if(fromPairings.length) note+=` Chamber rosters for session${fromPairings.length>1?'s':''} ${fromPairings.join(', ')} come from the posted pairings.`;
      for(const [g,ss0] of Object.entries(groups)){
        const ss=ss0.filter(s=>!fromPairings.includes(String(s)));
        if(!ss.length) continue;
        const r=findChamber(entries,me,ss);
        if(!r||r.error){ note+=` Couldn't tell who else was in ${g||'your chamber'}, probably because this page doesn't list everyone, so only your own row gets judge names.`; continue; }
        const set=new Set(r.sure); ss.forEach(s=>members[s]=set);
        note+=` ${g||'Your chamber'}: judge names shown for the ${set.size} people who must have been in it.`+(r.solutions>1?` ${r.maybe.length} more might have been, so they get numbers only.`:'')+(r.unplaceable.length?` People with no rank better than 11 can't be placed from ranks alone, so they get numbers only.`:'');
      }
    } else note+=' Could not find your row on this page, so judge names are left off.';
  } else if(!note) note='Could not find your ballots for this tournament, so judge names are left off.';
  if(jsonOnly) note='Judge names come straight from this page.';
  // 4. draw the column
  // Big national pages: JSON with each judge's "Last,F" name, and chair:1 for the parliamentarian.
  const jsonSessions=s=>{const o=JSON.parse(s);return Object.entries(o).map(([sess,v])=>{const J=v.judges||{},R=v.results||{};
    const js=Object.keys(R).map(id=>{const full=J[id]?.name||'Judge'; return {name:cap(full.split(',')[0].trim()),first:(full.split(',')[1]||'').trim(),rank:R[id].rank,chair:!!J[id]?.chair};});
    const reg=js.filter(j=>!j.chair).sort((a,b)=>a.name.localeCompare(b.name)),par=js.filter(j=>j.chair);
    return {label:'Session '+sess, judges:reg.map(j=>({name:j.name,first:j.first,rank:j.rank})), total:reg.reduce((a,j)=>a+(+j.rank||0),0), extra:par.map(j=>({name:j.name,first:j.first,rank:j.rank}))};});};
  // First names from your own ballots ("Last, First"), for the paradigm links.
  const histFirst={}; if(hist) Object.values(hist).forEach(h=>h.judges.forEach(j=>{const [l,f]=j.name.split(','); if(f) histFirst[h.round+'|'+cap(l.trim())]=f.trim();}));
  // Number the real tables (one per chamber on some pages), not Tabroom's sticky-header copies.
  const tno=new Map(); let tk=0; tables.forEach(({t})=>{ if(t.tBodies[0]&&t.tBodies[0].rows.length) tno.set(t,tk++); });
  tables.forEach(({t,bi,ei,si})=>{ const ti=tno.get(t)??0;
    [...t.querySelectorAll('tr')].forEach(r=>{
      const c=r.cells[bi]; if(!c) return;
      c.style.setProperty('display','table-cell','important'); c.style.whiteSpace='pre-line'; c.style.minWidth='300px'; c.style.textAlign='left';
      if(r.parentNode.tagName==='THEAD'){ c.textContent='Judge ranks'; return; }
      const raw=c.dataset.raw||c.textContent.trim(); c.dataset.raw=raw;
      const name=entryText(r.cells[ei]);
      // With one person picked, other rows keep what an earlier click showed, or stay blank.
      if(skip(name)){ if(!c.dataset.shown) c.textContent=''; return; }
      c.dataset.shown='1';
      if(opts.only) mark(r);
      const school=si>=0?entryText(r.cells[si]):'';
      if(raw.startsWith('{')){ try{ const ss=jsonSessions(raw); fillCell(c,ss); keep(r,ti,name,school,ss); }catch(e){} return; }
      const ss=parseR(raw).map(x=>{ if(!x.ranks) return {raw:x.raw};
        const rn=RR.names[x.round]&&RR.names[x.round][name];
        const nm=slotNames[x.round], inCh=name===me||(members[x.round]&&members[x.round].has(name));
        const judges=rn?labelParts(rn,x.ranks):(nm&&inCh)?labelParts(nm,x.ranks):x.ranks.map(v=>({rank:v}));
        judges.forEach(j=>{ if(plainName(j.name)) j.first=RR.first[x.round+'|'+j.name]||histFirst[x.round+'|'+j.name]||''; });
        return {label:'Session '+x.round, judges, total:x.total, extra:(RR.parli[x.round]&&RR.parli[x.round][name])||[], chamber:RR.chamber[x.round]&&RR.chamber[x.round][name]}; });
      fillCell(c,ss); keep(r,ti,name,school,ss);
      if(name===me) c.style.fontWeight='bold';
    });
  });
  document.querySelectorAll('table').forEach(t=>{const head=t.tHead&&t.tHead.rows[0]; if(!head) return; [...head.cells].forEach(c=>{if(c.textContent.trim()==='Ballots'){c.style.setProperty('display','table-cell','important');c.textContent='Judge ranks';}})});
  const rrS=Object.keys(RR.names);
  if(rrS.length) note=`Judge names for everyone in session${rrS.length>1?'s':''} ${rrS.join(', ')} come from the tournament's posted round results pages.`+(rrS.length&&Object.keys(slotNames).every(s=>rrS.includes(s))?'':' '+note.trim());
  const box=document.getElementById('judge-names-note')||document.createElement('div'); box.id='judge-names-note';
  box.style.cssText='margin:8px 0;padding:8px 10px;background:#fff8e1;border:1px solid #e0c060;font-size:13px;';
  box.textContent='Judge ranks: '+(note.trim()||'done.')+' '+legendText()+' Reload the page to undo.';
  tables[0].t.parentNode.insertBefore(box,tables[0].t);
  if(!opts.only) JR.full=true;
  return {note};
}
// ---- toolbar shown above Tabroom results tables ----
(function(){
  const isResults=[...document.querySelectorAll('table')].some(t=>t.tHead&&t.tHead.rows[0]&&[...t.tHead.rows[0].cells].some(c=>/^(Ballots|Entry)$/.test(c.textContent.trim())));
  if(!isResults||document.getElementById('judge-ranks-bar')) return;
  const first=[...document.querySelectorAll('table')].find(t=>t.tHead&&t.tHead.rows[0]);
  // Every name on the page, and each school's names, read from the Entry and School columns.
  const people=[]; document.querySelectorAll('table').forEach(t=>{const h=t.tHead&&t.tHead.rows[0]; if(!h||/-sticky$/.test(t.id)) return; const hs=[...h.cells].map(c=>c.textContent.trim());
    const i=hs.indexOf('Entry'), si=hs.findIndex(x=>/^(School|Institution)$/.test(x)); if(i<0) return;
    [...(t.tBodies[0]?.rows||[])].forEach(r=>{const n=entryText(r.cells[i]); if(n) people.push({name:n,school:si>=0?entryText(r.cells[si]):''});});});
  const names=[...new Set(people.map(p=>p.name))].sort();
  const schools=[...new Set(people.map(p=>p.school).filter(Boolean))].sort();
  const bar=document.createElement('div'); bar.id='judge-ranks-bar';
  // Tabroom's own CSS restyles buttons and inputs, so reset everything inside the bar and style it here.
  if(!document.getElementById('judge-ranks-style')){
    const st=document.createElement('style'); st.id='judge-ranks-style';
    st.textContent=[
      '#judge-ranks-bar,#judge-ranks-panel{all:initial;box-sizing:border-box;display:flex;flex-wrap:wrap;align-items:center;gap:10px;margin:10px 0;padding:10px 12px;border:1px solid #c9d6e3;border-radius:6px;background:#f4f8fb;font:14px/1.3 -apple-system,BlinkMacSystemFont,"Segoe UI",Helvetica,Arial,sans-serif;color:#1b365d;}',
      // Tabroom's column-resize handles are placed before the bar is added, so they overlap it; stay on top of them.
      '#judge-ranks-bar,#judge-ranks-panel{position:relative;z-index:20;}',
      '#judge-ranks-bar *,#judge-ranks-panel *{all:revert;box-sizing:border-box;font:inherit;color:inherit;margin:0;}',
      '#judge-ranks-bar .jr-label,#judge-ranks-panel .jr-label{font-weight:600;}',
      '#judge-ranks-bar .jr-btn,#judge-ranks-panel .jr-btn{display:inline-block;width:auto;min-width:0;height:auto;padding:6px 14px;border:1px solid #1b365d;border-radius:4px;background:#1b365d;color:#fff;font-weight:600;white-space:nowrap;cursor:pointer;text-transform:none;letter-spacing:normal;}',
      '#judge-ranks-bar .jr-btn:hover{background:#26497a;}',
      '#judge-ranks-bar .jr-btn.jr-light,#judge-ranks-panel .jr-btn.jr-light{background:#fff;color:#1b365d;}',
      '#judge-ranks-bar .jr-btn.jr-light:hover,#judge-ranks-panel .jr-btn.jr-light:hover{background:#e8eef5;}',
      '#judge-ranks-bar .jr-or{color:#555;}',
      '#judge-ranks-bar .jr-break-row{flex-basis:100%;height:0;}',
      '#judge-ranks-bar input{width:220px;padding:6px 8px;border:1px solid #9aaabb;border-radius:4px;background:#fff;color:#222;}',
      '#judge-ranks-bar select,#judge-ranks-panel select{max-width:280px;padding:5px 6px;border:1px solid #9aaabb;border-radius:4px;background:#fff;color:#222;}',
      '#judge-ranks-bar .jr-status{color:#555;}',
      '#judge-ranks-panel{display:block;}',
      '#judge-ranks-panel .jr-ptop{display:flex;flex-wrap:wrap;align-items:center;gap:10px;}',
      '#judge-ranks-panel .jr-phead{margin:10px 0 6px;font-weight:600;}',
      '#judge-ranks-panel a{color:#1b365d;text-decoration:underline;}',
      '#judge-ranks-panel table{border-collapse:collapse;background:#fff;}',
      '#judge-ranks-panel th,#judge-ranks-panel td{padding:4px 10px;border:1px solid #d5dee8;text-align:left;}',
      '#judge-ranks-panel th{background:#e8eef5;font-weight:600;}',
      '#judge-ranks-panel .jr-rk{display:inline-block;min-width:1.6em;padding:0 4px;border-radius:3px;color:#1b1b1b;font-weight:600;text-align:center;}',
      '#judge-ranks-panel .jr-pnote{margin-top:6px;color:#555;font-size:12px;}',
      'table td button.jr-row.jr-row{all:revert;display:inline-block;margin:0 0 0 8px;padding:1px 7px;border:1px solid #9aaabb;border-radius:10px;background:#fff;color:#1b365d;font:600 11px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",Helvetica,Arial,sans-serif;white-space:nowrap;cursor:pointer;vertical-align:middle;width:auto;height:auto;text-transform:none;}',
      'table td button.jr-row.jr-row:hover{background:#e8eef5;}'
    ].join('\n');
    document.head.appendChild(st);
  }
  bar.innerHTML='<span class="jr-label">Judge ranks:</span><button type="button" class="jr-btn" data-a="all">Show for everyone</button>'
    +'<span class="jr-or">or one person:</span><input list="judge-ranks-names" placeholder="Type a name"><button type="button" class="jr-btn jr-light" data-a="one">Show</button>'
    +(schools.length?'<span class="jr-or">or a team:</span><select data-r="team"><option value="">Pick a school</option></select><button type="button" class="jr-btn jr-light" data-a="team">Show team</button>':'')
    +'<span class="jr-break-row"></span><span class="jr-label">More:</span>'
    +'<button type="button" class="jr-btn jr-light" data-a="judge" title="Pick a judge and see the order they ranked their chamber in">By judge</button>'
    +'<button type="button" class="jr-btn jr-light" data-a="break" title="Mark who advanced to the next round, and how far everyone else was from the break">Who advanced?</button>'
    +'<button type="button" class="jr-btn jr-light" data-a="copy" title="Copy every judge\u2019s rank, one per line, to paste into Google Sheets or Excel">Copy for Sheets</button>'
    +'<button type="button" class="jr-btn jr-light" data-a="csv" title="Download every judge\u2019s rank as a CSV file">Download CSV</button>'
    +'<span id="judge-ranks-status" class="jr-status"></span><datalist id="judge-ranks-names"></datalist>';
  const dl=bar.querySelector('datalist'); names.forEach(n=>{const o=document.createElement('option'); o.value=n; dl.appendChild(o);});
  const ts=bar.querySelector('[data-r="team"]'); if(ts) schools.forEach(s=>{const o=document.createElement('option'); o.value=s; o.textContent=s+' ('+people.filter(p=>p.school===s).length+')'; ts.appendChild(o);});
  first.parentNode.insertBefore(bar,first);
  const status=bar.querySelector('#judge-ranks-status');
  bar.querySelector('input').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();bar.querySelector('[data-a="one"]').click();}});
  let busy=false;
  // Runs one task at a time and reports in the status line.
  const task=async(start,fn)=>{
    if(busy){ status.textContent='Still loading, one moment…'; return; }
    busy=true; status.textContent=start;
    try{ const m=await fn(); status.textContent=m||(status.textContent===start?'Done.':status.textContent); }
    catch(err){ status.textContent='Something went wrong: '+err.message; }
    busy=false;
  };
  const say=m=>{status.textContent=m;};
  const go=(only,scroll)=>task(only?'Loading '+(only instanceof Set?'the team':only)+'…':'Loading…',async()=>{
    document.querySelectorAll('tr').forEach(r=>r.style.background='');
    await run({only, scroll, say});
  });
  // Export and the judge view need every row filled in first.
  const ensureAll=async()=>{ if(!JR.full){ status.textContent='Filling in everyone first…'; await run({say:()=>{}}); } };
  bar.addEventListener('click',e=>{
    const a=e.target.dataset&&e.target.dataset.a; if(!a) return;
    if(a==='all') return go(null,true);
    if(a==='one'){ const only=bar.querySelector('input').value.trim(); if(!only){ status.textContent='Type a name first.'; return; } return go(only,true); }
    if(a==='team'){ const s=ts.value; if(!s){ status.textContent='Pick a school first.'; return; } return go(new Set(people.filter(p=>p.school===s).map(p=>p.name)),true); }
    if(a==='judge') return task('Loading…',async()=>{ await ensureAll(); showJudgePanel(bar); return 'Pick a judge in the box below.'; });
    if(a==='break') return task('Checking who advanced…',async()=>{
      const info=await breakInfo(pageGetter(),new URLSearchParams(location.search).get('tourn_id'));
      if(info.error) return info.error;
      addCellStyles(); const r=drawBreak(info);
      return r.shown?`Added a Break column by comparing with the ${info.next} page`+(r.tbName&&r.tbName!=='Place'?`, measured in ${r.tbName} (the tournament\u2019s first tiebreaker).`:'.'):'Couldn\u2019t find the Place or tiebreaker columns on this page.'; });
    if(a==='copy') return task('Loading…',async()=>{ await ensureAll(); const rows=exportRows();
      if(rows.length<2) return 'Nothing to copy yet.';
      if(await copyText(toTSV(rows))) return `Copied ${rows.length-1} ranks. Paste into Google Sheets or Excel.`;
      return `Your browser blocked copying, so I downloaded ${downloadCSV(rows)} instead.`; });
    if(a==='csv') return task('Loading…',async()=>{ await ensureAll(); const rows=exportRows(); if(rows.length<2) return 'Nothing to export yet.'; return `Downloaded ${downloadCSV(rows)} (${rows.length-1} ranks).`; });
  });
  // A small button next to every name shows that one person's judge ranks.
  document.querySelectorAll('table').forEach(t=>{
    const h=t.tHead&&t.tHead.rows[0]; if(!h) return;
    const i=[...h.cells].findIndex(c=>c.textContent.trim()==='Entry'); if(i<0) return;
    [...(t.tBodies[0]?.rows||[])].forEach(r=>{
      const c=r.cells[i]; const n=entryText(c); if(!n||c.querySelector('.jr-row')) return;
      const b=document.createElement('button'); b.type='button'; b.className='jr-row'; b.textContent='Judge ranks'; b.title='Show '+n+'\u2019s judge ranks';
      b.addEventListener('click',e=>{ e.preventDefault(); e.stopPropagation(); go(n,false); });
      c.appendChild(b);
    });
  });
})();
})();
