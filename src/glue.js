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
        if(!oneOrder(m,s)){ members[s]=new Set([me]); note+=` In session ${s} the Ballots column doesn't list judges in the same order for everyone, so only your own row gets judge names there.`; fromPairings.push(s); continue; }
        members[s]=new Set(m); fromPairings.push(s); }
      if(fromPairings.length) note+=` Chamber rosters for session${fromPairings.length>1?'s':''} ${fromPairings.join(', ')} come from the posted pairings.`;
      for(const [g,ss0] of Object.entries(groups)){
        const ss=ss0.filter(s=>!fromPairings.includes(String(s)));
        if(!ss.length) continue;
        const r=findChamber(entries,me,ss);
        if(!r||r.error){ note+=` Couldn't tell who else was in ${g||'your chamber'}, probably because this page doesn't list everyone, so only your own row gets judge names.`; continue; }
        const set=new Set(r.sure); ss.forEach(s=>members[s]=set);
        note+=` ${g||'Your chamber'}: judge names shown for the ${set.size} people who must have been in it.`+(r.solutions>1?` ${r.maybe.length} more might have been, so they get numbers only.`:'')+(r.unplaceable.length?` ${r.unplaceable.length} ${r.unplaceable.length>1?'people weren\u2019t':'person wasn\u2019t'} in any judge\u2019s top 10, which leaves no way to tell which chamber they were in, so their ranks show without judge names.`:'');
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
  if(combined) note=`Each row also shows the earlier sessions (${RP.filter(pg=>rpLv(pg.label)<pageLv).map(p=>p.label).join(', ')}), from the tournament's posted round results pages. `+note;
  const rrS=Object.keys(RR.names);
  if(rrS.length) note=`Judge names for everyone in session${rrS.length>1?'s':''} ${rrS.join(', ')} come from the tournament's posted round results pages.`+(rrS.length&&Object.keys(slotNames).every(s=>rrS.includes(s))?'':' '+note.trim());
  // Every row's Judge ranks cell now holds its ranks, so Tabroom's own rank columns only repeat them: hide them,
  // or the table runs under the sidebar. "Show all Tabroom columns" in the note brings them back.
  if(!opts.only) JR.full=true;
  compactColumns(JR.compact!==false);
  showNote(tables[0].t,(note.trim()||'Done.'));
  return {note};
}
