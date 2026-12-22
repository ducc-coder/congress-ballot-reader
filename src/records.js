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
