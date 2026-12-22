// ---- season tracker and judge history (extension only) ----
// Saved in chrome.storage.local, which belongs to the extension and stays on this computer; nothing is sent anywhere.
// season = {tracked:[names], untracked:[names], auto, tourns:{tid:{name,year,seen}},
//   people:{normName:{name, at:{tid:{school, place, sessions:{label:{judges,extra,total}}}}}},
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
function dedupeSessions(a){
  let n=0;
  Object.keys(a.sessions).forEach(l=>{ const ss=a.sessions[l]; if(!ss) return; const d=dupSession(a.sessions,l,ss); if(!d) return;
    delete a.sessions[sessKeep(ss)>=sessKeep(a.sessions[d])?d:l]; n++; });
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
  Object.values(s.people).forEach(p=>Object.values(p.at||{}).forEach(a=>{ markParli(a); dedupeSessions(a); }));
  return s;
}
const seasonStore=s=>chrome.storage.local.set({[SEASON_KEY]:s});
function tournInfo(){
  const tid=new URLSearchParams(location.search).get('tourn_id');
  const name=(document.querySelector('h2')?.textContent||'').replace(/\s+/g,' ').trim()||'Tournament '+tid;
  const year=([...document.querySelectorAll('h5')].map(h=>h.textContent).join(' ').match(/\b(20\d\d)\b/)||[])[1]||'';
  return {tid,name,year,result:resultLabel()};
}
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
      a.sessions[x.label]={judges:x.judges.map(j=>({name:j.name,first:j.first||'',rank:j.rank,parli:!!j.parli})),extra:(x.extra||[]).map(j=>({name:j.name,first:j.first||'',rank:j.rank})),total:x.total??null}; });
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
  s.tourns[t.tid]={name:t.name,year:t.year,seen:Date.now()};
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
        const m=document.createElement('span'); m.className='jr-seen'; m.textContent='\u21ba';
        m.title=`${rec.entry.split(' ')[0]} had ${j.name} before: ${before.join('; ')}`; pill.appendChild(m); any=true; }); }); }
  const lg=any&&document.querySelector('#judge-names-note .jr-legend');
  if(lg&&!lg.querySelector('.jr-seen')){ const m=el('span','jr-seen','\u21ba'); lg.insertBefore(legendItem(m,'had before'),lg.querySelector('button')); }
}
// Called after every fill: save, mark, and say what was saved.
async function seasonAfter(){
  const r=await seasonSave(); if(!r) return '';
  seasonMark(r.s,r.t.tid);
  return r.saved.length?`Saved ${r.saved.join(', ')} to your season.`:'';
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
  const both=Object.keys(pa.at).filter(t=>pb.at[t]).sort((x,y)=>(s.tourns[y]?.seen||0)-(s.tourns[x]?.seen||0));
  const tavg=a=>{ const rs=[]; Object.values(a.sessions).forEach(ss=>ss.judges.forEach(j=>{ if(isRank(j.rank)) rs.push(+j.rank); })); return avg(rs); };
  if(both.length){ box.appendChild(el('div','jr-psub',`Tournaments both went to (${both.length})`));
    const pl=both.some(t=>pa.at[t].place||pb.at[t].place);
    box.appendChild(seasonTable(['Tournament',...(pl?[fa+' place']:[]),fa+' average',...(pl?[fb+' place']:[]),fb+' average'],both.map(t=>[tournName(s.tourns[t]),...(pl?[pa.at[t].place||'']:[]),f1(tavg(pa.at[t])),...(pl?[pb.at[t].place||'']:[]),f1(tavg(pb.at[t]))]))); }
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
    box.appendChild(seasonTable(['Tournament','Session',`Each judge: ${fa}, then ${fb}`,'Ahead'],rows)); }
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
    box.appendChild(seasonTable(['Judge',fa+'\u2019s ranks',fb+'\u2019s ranks','Ranked higher on average'],common.slice(0,40).map(({J,a,b})=>{ const x=mean(a), y=mean(b);
      return [J.name,fmt(a),fmt(b),x==null||y==null?'':x<y?fa:y<x?fb:'even']; })));
  }
  return box;
}
async function showSeasonPanel(anchor){
  addCellStyles(); const s=await seasonLoad();
  let p=document.getElementById('judge-ranks-panel');
  if(!p){ p=document.createElement('div'); p.id='judge-ranks-panel'; anchor.parentNode.insertBefore(p,anchor.nextSibling); }
  p.innerHTML=''; const redraw=()=>showSeasonPanel(anchor);
  const top=el('div','jr-ptop'); top.append(el('span','jr-label','My season'));
  const close=el('button','jr-btn jr-light jr-close','Close'); close.type='button'; close.addEventListener('click',()=>p.remove()); top.appendChild(close); p.appendChild(top);
  // Who is tracked
  const tr=el('div','jr-ptop jr-tracked'); tr.append(el('span',null,'Tracking:'));
  if(!s.tracked.length) tr.append(el('span','jr-pnote','nobody yet'));
  s.tracked.forEach(n=>{ const c=el('span','jr-chip',n+' '); const x=el('button','jr-x','\u00d7'); x.type='button'; x.title='Stop tracking '+n+' (their saved results stay until you delete saved data)';
    x.addEventListener('click',async()=>{ const t=await seasonLoad(); t.tracked=t.tracked.filter(m=>normName(m)!==normName(n)); if(!t.untracked.includes(normName(n))) t.untracked.push(normName(n)); await seasonStore(t); redraw(); }); c.appendChild(x); tr.appendChild(c); });
  const inp=el('input'); inp.setAttribute('list','judge-ranks-names'); inp.placeholder='Track another person\u2026'; inp.setAttribute('aria-label','Track another person');
  const add=el('button','jr-btn jr-light','Track'); add.type='button';
  add.addEventListener('click',async()=>{ const n=inp.value.trim(); if(!n) return; const t=await seasonLoad(); if(!t.tracked.some(m=>normName(m)===normName(n))) t.tracked.push(n); t.untracked=t.untracked.filter(m=>m!==normName(n)); await seasonStore(t); redraw(); });
  inp.addEventListener('keydown',e=>{ if(e.key==='Enter'){ e.preventDefault(); add.click(); } });
  const grp=el('span','jr-grp'); grp.append(inp,add); tr.append(grp); p.appendChild(tr);
  const auto=el('label','jr-auto'); const cb=el('input'); cb.type='checkbox'; cb.checked=s.auto;
  cb.addEventListener('change',async()=>{ const t=await seasonLoad(); t.auto=cb.checked; await seasonStore(t); });
  auto.append(cb,'Fill in and save automatically when I open a tracked person\u2019s results or my own Tabroom record');
  // Each tracked person's tournaments
  s.tracked.forEach(n=>{ const pp=s.people[normName(n)];
    p.appendChild(el('div','jr-phead',n));
    if(!pp||!Object.keys(pp.at).length){ p.appendChild(el('div','jr-pnote','Nothing saved yet. Open a results page they\u2019re on.')); return; }
    const tids=Object.keys(pp.at).sort((a,b)=>(s.tourns[b]?.seen||0)-(s.tourns[a]?.seen||0));
    const st=seasonTable(['Tournament','Ranks','Average'],tids.map(tid=>{ const a=pp.at[tid];
      const box=el('div','jr-sessions'); const ranks=[];
      Object.entries(a.sessions).sort(([x],[y])=>roundCmp(x,y)).forEach(([lab,ss])=>{
        box.appendChild(sessionLine({label:lab,judges:ss.judges,extra:ss.extra,total:ss.total}));
        ss.judges.forEach(j=>{ if(isRank(j.rank)) ranks.push(+j.rank); }); });
      const m=avg(ranks);
      // Places are only saved from Final Places pages, so they sit under the name instead of in a mostly empty column.
      const who=el('span',null,tournName(s.tourns[tid])); if(a.place) who.appendChild(el('span','jr-sub',/^\d+$/.test(a.place)?'Place '+a.place:/^\d/.test(a.place)?a.place+' place':a.place));
      return [who,box,m==null?'':m.toFixed(1)]; })); st.classList.add('jr-last-r'); p.appendChild(st);
    // Judges they've had at more than one tournament
    const by={}; tids.forEach(tid=>Object.entries(pp.at[tid].sessions).forEach(([lab,ss])=>[...ss.judges,...ss.extra].forEach(j=>{ if(!plainName(j.name)) return;
      const k=j.name+'|'+(j.first||'').charAt(0).toUpperCase(); (by[k]=by[k]||{name:j.name,tids:new Set(),list:[]}).tids.add(tid); by[k].list.push({tid,label:lab,rank:j.rank,parli:!!j.parli}); })));
    const again=Object.values(by).filter(x=>x.tids.size>1).sort((a,b)=>b.tids.size-a.tids.size||b.list.length-a.list.length);
    if(again.length){ p.appendChild(el('div','jr-phead','Judges '+n.split(' ')[0]+' has had at more than one tournament')); p.appendChild(seasonTable(['Judge','Ranks'],again.map(x=>[x.name,rankList(s,x.list)]))); }
  });
  // Compare two tracked people
  const withData=s.tracked.filter(n=>Object.keys(s.people[normName(n)]?.at||{}).length);
  if(withData.length>=2){
    p.appendChild(el('div','jr-phead','Compare'));
    const row=el('div','jr-ptop jr-pick'); const pick=i=>{ const sel=el('select'); withData.forEach((n,k)=>{ const o=el('option',null,n); o.value=n; if(k===i) o.selected=true; sel.appendChild(o); }); return sel; };
    const sa=pick(0), sb=pick(1); row.append(sa,el('span',null,'vs'),sb); p.appendChild(row);
    const out=el('div'); p.appendChild(out);
    const draw=()=>{ out.textContent=''; if(sa.value===sb.value){ out.appendChild(el('div','jr-pnote','Pick two different people.')); return; } out.appendChild(compareSection(s,sa.value,sb.value)); };
    sa.addEventListener('change',draw); sb.addEventListener('change',draw); draw();
  } else if(s.tracked.length) p.appendChild(el('div','jr-pnote','Track a second person (and open a results page they\u2019re on) to compare two people side by side.'));
  // Every judge seen, across tournaments
  const js=Object.values(s.judges).map(J=>({J,sm:judgeSummary(s,J,null)})).filter(x=>x.sm).sort((a,b)=>b.sm.tourns.length-a.sm.tourns.length||b.sm.sessions-a.sm.sessions||a.J.name.localeCompare(b.J.name));
  if(!js.length) p.appendChild(el('div','jr-pnote','To see how judges usually rank, use \u201cShow everyone\u201d on a few results pages. They\u2019ll be listed here.'));
  else{ p.appendChild(el('div','jr-phead',`Judges across tournaments (${js.length})`));
    const f=el('input'); f.placeholder='Find a judge\u2026'; f.setAttribute('aria-label','Find a judge'); if(js.length>10) p.appendChild(f); const holder=el('div'); if(js.length>10) holder.style.marginTop='8px'; p.appendChild(holder);
    const draw=()=>{ const q=f.value.trim().toLowerCase(); const rows=js.filter(x=>!q||x.J.name.toLowerCase().includes(q)).slice(0,40);
      holder.textContent=''; holder.appendChild(seasonTable(['Judge','Tournaments','Sessions','People ranked','Ranks like the others?','As parliamentarian'],rows.map(({J,sm})=>[(J.first?J.first.charAt(0).toUpperCase()+J.first.slice(1)+' ':'')+J.name,String(sm.tourns.length),String(sm.sessions),String(sm.people),sm.r==null?`Needs ${AGREE_MIN} sessions (${sm.rSessions} so far)`:`${capFirst(agreeWord(sm.r))} (${sm.r.toFixed(2)})`,sm.parli?String(sm.parli):''])));
      if(js.length>rows.length&&!q) holder.appendChild(el('div','jr-pnote',`Showing the first ${rows.length}. Type a name to find others.`)); };
    f.addEventListener('input',draw); draw(); }
  const n=Object.keys(s.tourns).length;
  const foot=el('div','jr-ptop jr-foot'); foot.append(auto,el('span','jr-pnote',`${n} tournament${n===1?'':'s'} saved, only in this browser. Nothing is sent anywhere.`));
  if(n){ const rv=el('span','jr-pnote'); const a=el('a',null,'Leave a review'); a.href='https://chromewebstore.google.com/detail/llanbjkcchojpnklenejdmanliefojbl/reviews'; a.target='_blank'; a.rel='noopener'; rv.append('Finding it useful? ',a); foot.appendChild(rv); }
  const del=el('button','jr-btn jr-quiet jr-danger','Delete saved data'); del.type='button';
  del.addEventListener('click',async()=>{ if(!confirm('Delete every saved tournament, tracked person and judge from this browser? This can\u2019t be undone.')) return; await chrome.storage.local.remove(SEASON_KEY); redraw(); });
  foot.appendChild(del); p.appendChild(foot);
  p.scrollIntoView({block:'nearest'});
}
// On page open: fill in tracked people who are on this page, so their results are saved without a click.
async function seasonAutoFill(say){
  const s=await seasonLoad(); if(!s.auto||!s.tracked.length) return;
  const here=new Set(); document.querySelectorAll('table').forEach(t=>{ const h=t.tHead&&t.tHead.rows[0]; if(!h||/-sticky$/.test(t.id)) return; const i=[...h.cells].findIndex(c=>c.textContent.trim()==='Entry'); if(i<0) return;
    [...(t.tBodies[0]?.rows||[])].forEach(r=>{ const n=entryText(r.cells[i]); if(n&&s.tracked.some(m=>normName(m)===normName(n))) here.add(n); }); });
  return here.size?here:null;
}
