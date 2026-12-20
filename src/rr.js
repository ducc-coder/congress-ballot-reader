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
