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
        cur={ni,ji,cols:cells.slice(ji).map(c=>{const tx=c.textContent.trim(); return {name:lastName(c.getAttribute('title')||tx.replace(/^[A-Z]+\d*\s*[–-]\s*/,'')), parli:/^P\s*[–-]/.test(tx)};}),rows:[]}; chambers.push(cur); continue; }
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
  const out={}, parli={}; const norm=t=>t.replace(/\s+/g,' ').trim().toLowerCase();
  const byNorm={}; Object.keys(entries).forEach(n=>byNorm[norm(n)]=n);
  const key=a=>a.slice().sort((x,y)=>x-y).join(',');
  for(const pg of pages) for(const ch of pg.chambers){
    const all=ch.cols.map((c,i)=>i), jc=all.filter(i=>!ch.cols[i].parli), pc=all.filter(i=>ch.cols[i].parli);
    const rows0=ch.rows.map(r=>({name:byNorm[norm(r.name)],ranks:r.ranks})).filter(r=>r.name);
    if(!rows0.length) continue;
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
    if(!hit) continue;
    const {s,rows,use}=hit; const label=j=>ch.cols[j].name+(ch.cols[j].parli?' (parli)':'');
    const extra=pc.filter(i=>!use.includes(i));
    out[s]=out[s]||{}; parli[s]=parli[s]||{};
    rows.forEach(r=>{ const left=use.slice(); out[s][r.name]=entries[r.name][s].map(v=>{const k=left.findIndex(j=>r.ranks[j]===v); return label(left.splice(k,1)[0]);});
      const pv=extra.filter(i=>r.ranks[i]!=null).map(i=>`${ch.cols[i].name} ${r.ranks[i]}`); if(pv.length) parli[s][r.name]=pv.join(', '); });
  }
  return {names:out, parli};
}
// For results pages with no Ballots column: each entry's ranks straight from the round results pages.
function roundResultText(pages,name){
  const norm=t=>t.replace(/\s+/g,' ').trim().toLowerCase(); const me=norm(name); const lines=[];
  for(const pg of pages) for(const ch of pg.chambers){ const r=ch.rows.find(x=>norm(x.name)===me); if(!r) continue;
    const js=ch.cols.map((c,i)=>({...c,rank:r.ranks[i]})).filter(j=>j.rank!=null);
    const reg=js.filter(j=>!j.parli), par=js.filter(j=>j.parli);
    lines.push(`${pg.label}: `+reg.map(j=>`${j.name} ${j.rank}`).join(', ')+(par.length?`; parli ${par.map(j=>j.name+' '+j.rank).join(', ')}`:'')); }
  return lines.join('\n');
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
async function run(opts={}){
  // opts.only: show judge names for this one person's row only (others stay blank).
  const nn=t=>(t||'').replace(/\s+/g,' ').trim().toLowerCase();
  const skip=name=>!!opts.only&&nn(name)!==nn(opts.only);
  const say=m=>{ if(opts.say) opts.say(m); else alert(m); };
  // Every Tabroom page is fetched at most once per page view, so after the first click the others are quick.
  const pc=(window.__judgeRanksPages=window.__judgeRanksPages||{});
  const P=u=>pc[u]||(pc[u]=(async()=>{const r=await fetch(u,{credentials:'include'});return {doc:new DOMParser().parseFromString(await r.text(),'text/html'),url:r.url}})().catch(e=>{delete pc[u]; throw e;}));
  const tid=new URLSearchParams(location.search).get('tourn_id');
  // 1. read the Ballots column of every results table on this page
  const tables=[];
  document.querySelectorAll('table').forEach(t=>{
    const head=t.tHead&&t.tHead.rows[0]; if(!head) return;
    const hs=[...head.cells].map(c=>c.textContent.trim());
    const bi=[...head.cells].findIndex(c=>{const x=c.textContent.trim(); return x==='Ballots'||(x==='Judge ranks'&&!c.classList.contains('judge-ranks'));}); if(bi<0) return;
    let ei=hs.indexOf('Entry'); if(ei<0) ei=1;
    tables.push({t,bi,ei});
  });
  // Round results pages are fetched once per page view, so a second click doesn't load them again.
  const cache=(window.__judgeRanksCache=window.__judgeRanksCache||{});
  let RP=cache['rp'+tid]||[]; if(!cache['rp'+tid]){ try{ RP=await fetchRoundResults(P,tid); cache['rp'+tid]=RP; }catch(e){} }
  if(!tables.length){
    // No Ballots column: build the column from the round results pages instead.
    const ets=[...document.querySelectorAll('table')].filter(t=>t.tHead&&t.tHead.rows[0]&&[...t.tHead.rows[0].cells].some(c=>c.textContent.trim()==='Entry'));
    if(!RP.length||!ets.length){ say('No Ballots column or round results pages for this tournament.'); return {note:'none'}; }
    let named=0;
    for(const t of ets){
      const hs=[...t.tHead.rows[0].cells].map(c=>c.textContent.trim()); const ei=hs.indexOf('Entry');
      if(!t.querySelector('th.judge-ranks')){ const th=document.createElement('th'); th.className='judge-ranks'; th.textContent='Judge ranks'; t.tHead.rows[0].appendChild(th); }
      for(const r of (t.tBodies[0]?[...t.tBodies[0].rows]:[])){
        let c=r.querySelector('td.judge-ranks'); if(!c){ c=document.createElement('td'); c.className='judge-ranks'; r.appendChild(c); }
        c.style.whiteSpace='pre-line'; c.style.minWidth='300px'; c.style.textAlign='left';
        const rn0=entryText(r.cells[ei]); if(skip(rn0)){ if(!c.dataset.shown) c.textContent=''; } else { c.textContent=roundResultText(RP,rn0); c.dataset.shown='1'; } if(c.textContent) named++;
        if(opts.only&&!skip(rn0)){ r.style.background='#fff3b0'; if(opts.scroll!==false) r.scrollIntoView({block:'center'}); }
      }
    }
    const box=document.getElementById('judge-names-note')||document.createElement('div'); box.id='judge-names-note';
    box.style.cssText='margin:8px 0;padding:8px 10px;background:#fff8e1;border:1px solid #e0c060;font-size:13px;';
    box.textContent=`Judge ranks: this page has no Ballots column, so the ranks for ${named} people come from the tournament's posted round results pages (${RP.map(p=>p.label).join(', ')}). Reload the page to undo.`;
    ets[0].parentNode.insertBefore(box,ets[0]);
    return;
  }
  const entries={};
  for(const {t,bi,ei} of tables) for(const r of (t.tBodies[0]?[...t.tBodies[0].rows]:[])){
    const c=r.cells[bi]; if(!c) continue; if(!c.dataset.raw) c.dataset.raw=c.textContent.trim();
    const raw=c.dataset.raw; if(!raw.startsWith('R')) continue;
    const name=entryText(r.cells[ei]); entries[name]=entries[name]||{};
    parseR(raw).forEach(x=>{ if(x.ranks) entries[name][x.round]=x.ranks; });
  }
  // 1b. named judge columns from the tournament's round results pages, when it posts them
  let RR={names:{},parli:{}}; try{ RR=roundResultNames(RP,entries); }catch(e){}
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
  const fmtJSON=s=>{const o=JSON.parse(s);return Object.entries(o).map(([sess,v])=>{const J=v.judges||{},R=v.results||{};const js=Object.keys(R).map(id=>({name:cap((J[id]?.name||'Judge').split(',')[0].trim()),rank:R[id].rank,chair:!!J[id]?.chair}));const reg=js.filter(j=>!j.chair).sort((a,b)=>a.name.localeCompare(b.name)),par=js.filter(j=>j.chair);return `Session ${sess}: `+reg.map(j=>`${j.name} ${j.rank}`).join(', ')+` (total ${reg.reduce((a,j)=>a+(+j.rank||0),0)})`+(par.length?`; parli ${par.map(j=>j.name+' '+j.rank).join(', ')}`:'')}).join('\n')};
  for(const {t,bi,ei} of tables){
    [...t.querySelectorAll('tr')].forEach(r=>{
      const c=r.cells[bi]; if(!c) return;
      c.style.setProperty('display','table-cell','important'); c.style.whiteSpace='pre-line'; c.style.minWidth='300px'; c.style.textAlign='left';
      if(r.parentNode.tagName==='THEAD'){ c.textContent='Judge ranks'; return; }
      const raw=c.dataset.raw||c.textContent.trim(); c.dataset.raw=raw;
      const name=entryText(r.cells[ei]);
      // With one person picked, other rows keep what an earlier click showed, or stay blank.
      if(skip(name)){ if(!c.dataset.shown) c.textContent=''; return; }
      c.dataset.shown='1';
      if(opts.only){ r.style.background='#fff3b0'; if(opts.scroll!==false) r.scrollIntoView({block:'center'}); }
      if(raw.startsWith('{')){ try{c.textContent=fmtJSON(raw)}catch(e){} return; }
      c.textContent=parseR(raw).map(x=>{ if(!x.ranks) return x.raw;
        const rn=RR.names[x.round]&&RR.names[x.round][name];
        const nm=slotNames[x.round], inCh=name===me||(members[x.round]&&members[x.round].has(name));
        const body=rn?labelRow(rn,x.ranks):(nm&&inCh)?labelRow(nm,x.ranks):x.ranks.join(', ');
        const pl=RR.parli[x.round]&&RR.parli[x.round][name];
        return `Session ${x.round}: ${body} (total ${x.total})`+(pl?`; parli ${pl}`:''); }).join('\n');
      if(name===me) c.style.fontWeight='bold';
    });
    // also unhide header copies in sticky header tables
  }
  document.querySelectorAll('table').forEach(t=>{const head=t.tHead&&t.tHead.rows[0]; if(!head) return; [...head.cells].forEach(c=>{if(c.textContent.trim()==='Ballots'){c.style.setProperty('display','table-cell','important');c.textContent='Judge ranks';}})});
  const rrS=Object.keys(RR.names);
  if(rrS.length) note=`Judge names for everyone in session${rrS.length>1?'s':''} ${rrS.join(', ')} come from the tournament's posted round results pages.`+(rrS.length&&Object.keys(slotNames).every(s=>rrS.includes(s))?'':' '+note.trim());
  const box=document.getElementById('judge-names-note')||document.createElement('div'); box.id='judge-names-note';
  box.style.cssText='margin:8px 0;padding:8px 10px;background:#fff8e1;border:1px solid #e0c060;font-size:13px;';
  box.textContent='Judge ranks: '+(note.trim()||'done.')+' Reload the page to undo.';
  tables[0].t.parentNode.insertBefore(box,tables[0].t);
  return {note};
}
// ---- toolbar shown above Tabroom results tables ----
(function(){
  const isResults=[...document.querySelectorAll('table')].some(t=>t.tHead&&t.tHead.rows[0]&&[...t.tHead.rows[0].cells].some(c=>/^(Ballots|Entry)$/.test(c.textContent.trim())));
  if(!isResults||document.getElementById('judge-ranks-bar')) return;
  const first=[...document.querySelectorAll('table')].find(t=>t.tHead&&t.tHead.rows[0]);
  const names=[...new Set([...document.querySelectorAll('table')].flatMap(t=>{const h=t.tHead&&t.tHead.rows[0]; if(!h) return []; const i=[...h.cells].findIndex(c=>c.textContent.trim()==='Entry'); return i<0?[]:[...(t.tBodies[0]?.rows||[])].map(r=>entryText(r.cells[i])).filter(Boolean);}))].sort();
  const bar=document.createElement('div'); bar.id='judge-ranks-bar';
  // Tabroom's own CSS restyles buttons and inputs, so reset everything inside the bar and style it here.
  if(!document.getElementById('judge-ranks-style')){
    const st=document.createElement('style'); st.id='judge-ranks-style';
    st.textContent=[
      '#judge-ranks-bar{all:initial;box-sizing:border-box;display:flex;flex-wrap:wrap;align-items:center;gap:10px;margin:10px 0;padding:10px 12px;border:1px solid #c9d6e3;border-radius:6px;background:#f4f8fb;font:14px/1.3 -apple-system,BlinkMacSystemFont,"Segoe UI",Helvetica,Arial,sans-serif;color:#1b365d;}',
      '#judge-ranks-bar *{all:revert;box-sizing:border-box;font:inherit;color:inherit;margin:0;}',
      '#judge-ranks-bar .jr-label{font-weight:600;}',
      '#judge-ranks-bar .jr-btn{display:inline-block;width:auto;min-width:0;height:auto;padding:6px 14px;border:1px solid #1b365d;border-radius:4px;background:#1b365d;color:#fff;font-weight:600;white-space:nowrap;cursor:pointer;text-transform:none;letter-spacing:normal;}',
      '#judge-ranks-bar .jr-btn:hover{background:#26497a;}',
      '#judge-ranks-bar .jr-btn.jr-light{background:#fff;color:#1b365d;}',
      '#judge-ranks-bar .jr-btn.jr-light:hover{background:#e8eef5;}',
      '#judge-ranks-bar .jr-or{color:#555;}',
      '#judge-ranks-bar input{width:220px;padding:6px 8px;border:1px solid #9aaabb;border-radius:4px;background:#fff;color:#222;}',
      '#judge-ranks-bar .jr-status{color:#555;}',
      'table td button.jr-row.jr-row{all:revert;display:inline-block;margin:0 0 0 8px;padding:1px 7px;border:1px solid #9aaabb;border-radius:10px;background:#fff;color:#1b365d;font:600 11px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",Helvetica,Arial,sans-serif;white-space:nowrap;cursor:pointer;vertical-align:middle;width:auto;height:auto;text-transform:none;}',
      'table td button.jr-row.jr-row:hover{background:#e8eef5;}'
    ].join('\n');
    document.head.appendChild(st);
  }
  bar.innerHTML='<span class="jr-label">Judge ranks:</span><button type="button" class="jr-btn" data-a="all">Show for everyone</button><span class="jr-or">or one person:</span><input list="judge-ranks-names" placeholder="Type a name"><button type="button" class="jr-btn jr-light" data-a="one">Show</button><span id="judge-ranks-status" class="jr-status"></span><datalist id="judge-ranks-names"></datalist>';
  const dl=bar.querySelector('datalist'); names.forEach(n=>{const o=document.createElement('option'); o.value=n; dl.appendChild(o);});
  first.parentNode.insertBefore(bar,first);
  const status=bar.querySelector('#judge-ranks-status');
  bar.querySelector('input').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();bar.querySelector('[data-a="one"]').click();}});
  let busy=false;
  const go=async(only,scroll)=>{
    if(busy){ status.textContent='Still loading, one moment…'; return; }
    busy=true; status.textContent=only?'Loading '+only+'…':'Loading…'; const start=status.textContent;
    document.querySelectorAll('tr').forEach(r=>r.style.background='');
    try{ await run({only, scroll, say:m=>{status.textContent=m;}}); if(status.textContent===start) status.textContent='Done.'; }
    catch(err){ status.textContent='Something went wrong: '+err.message; }
    busy=false;
  };
  bar.addEventListener('click',e=>{
    const a=e.target.dataset&&e.target.dataset.a; if(!a) return;
    const only=a==='one'?bar.querySelector('input').value.trim():null;
    if(a==='one'&&!only){ status.textContent='Type a name first.'; return; }
    go(only,true);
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
