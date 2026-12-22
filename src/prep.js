// ---- judge prep on pairings pages, and paradigm previews (extension only) ----
// Pairings pages (/index/tourn/postings/round.mhtml) list each chamber's judges by full name ("Thomas Parker"), the
// parliamentarian marked with a gavel icon, and the chamber's entries. Using what "My season" saved from results pages,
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
const shortRound=l=>l.replace(/^Session /,'S');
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
      mineR.forEach(({p,rs})=>bits.push(`${p.split(' ')[0]}: ${rs.map(x=>x.rank??'\u2013').join(', ')}`));
      if(sum&&sum.r!=null) bits.push(`${AGREE_SHORT[agreeWord(sum.r)]} (${sum.rSessions} sessions)`);
      if(sum&&sum.parli&&!parli) bits.push('parli \u00d7'+sum.parli);
      // Only judges with something to say get a line (a tracked person's ranks, or how they usually rank).
      if(!bits.length) return; known++;
      const line=document.createElement('span'); line.className='jr-prep';
      line.textContent='\u21ba '+bits.join(' \u00b7 ');
      const tip=[];
      mineR.forEach(({p,rs})=>tip.push(`${p} had ${j.name} ${rs.length} time${rs.length>1?'s':''}: `+rs.map(x=>`${tournName(s.tourns[x.tid])}${x.tid===tid?' (this tournament)':''}, ${shortRound(x.label)}: ${x.rank??'no rank'}${x.parli?' (parli)':''}`).join('; ')+'.'));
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
  st.textContent=!s||!Object.keys(s.tourns).length?'Hover a judge\u2019s name for their paradigm. Judges you\u2019ve had before get marked here once My season has saved some tournaments: open their results pages and click Show for everyone.'
    :(known?`\u21ba marks ${known} of ${judgesN} judges from tournaments you've opened: ranks they gave and how they usually rank (hover for details). `:`None of these ${judgesN} judges are in your saved season yet. `)+'Hover a judge\u2019s name for their paradigm.';
  bar.appendChild(st);
  const at=t.closest('.jr-scroll')||t; at.parentNode.insertBefore(bar,at);
}
