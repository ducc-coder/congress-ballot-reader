// ---- toolbar shown above Tabroom results tables ----
// Tabroom's own CSS restyles buttons and inputs, so everything inside the bar and its panels is reset and styled here.
function addBarStyles(){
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
      // A box and its Show button stay together when the bar wraps.
      '#judge-ranks-bar .jr-grp{display:inline-flex;align-items:center;gap:6px;}',
      '#judge-ranks-bar input{width:170px;padding:6px 8px;border:1px solid #9aaabb;border-radius:4px;background:#fff;color:#222;}',
      '#judge-ranks-bar select{width:180px;}',
      '#judge-ranks-bar select,#judge-ranks-panel select{max-width:280px;padding:5px 6px;border:1px solid #9aaabb;border-radius:4px;background:#fff;color:#222;}',
      '#judge-ranks-bar .jr-status{color:#555;}',
      '#judge-ranks-bar .jr-anon{display:inline-flex;align-items:center;gap:6px;cursor:pointer;color:#1b365d;}',
      '#judge-ranks-bar .jr-anon input{width:auto;height:auto;margin:0;padding:0;cursor:pointer;}',
      '#judge-ranks-panel{display:block;}',
      '#judge-ranks-panel .jr-ptop{display:flex;flex-wrap:wrap;align-items:center;gap:10px;}',
      '#judge-ranks-panel .jr-phead{margin:10px 0 6px;font-weight:600;}',
      '#judge-ranks-panel a{color:#1b365d;text-decoration:underline;}',
      '#judge-ranks-panel table{border-collapse:collapse;background:#fff;}',
      '#judge-ranks-panel th,#judge-ranks-panel td{padding:4px 10px;border:1px solid #d5dee8;text-align:left;}',
      '#judge-ranks-panel th{background:#e8eef5;font-weight:600;}',
      '#judge-ranks-panel .jr-rk{display:inline-block;min-width:1.6em;padding:0 4px;border-radius:3px;color:#1b1b1b;font-weight:600;text-align:center;}',
      '#judge-ranks-panel .jr-pnote{margin-top:6px;color:#555;font-size:12px;}',
      '#judge-ranks-panel .jr-psub{margin:10px 0 4px;color:#333;font-size:12.5px;}',
      '#judge-ranks-panel tr.jr-sel td{background:#fff3c4;font-weight:600;}',
      '#judge-ranks-panel .jr-tracked{margin-top:10px;gap:6px;}',
      '#judge-ranks-panel .jr-chip{display:inline-flex;align-items:center;gap:2px;padding:2px 4px 2px 10px;border:1px solid #b9c7d6;border-radius:12px;background:#fff;}',
      '#judge-ranks-panel .jr-x{padding:0 6px;border:0;background:none;color:#7a1f1f;font-weight:700;cursor:pointer;}',
      '#judge-ranks-panel input{width:220px;padding:5px 8px;border:1px solid #9aaabb;border-radius:4px;background:#fff;color:#222;}',
      '#judge-ranks-panel input[type=checkbox]{width:auto;margin-right:6px;vertical-align:middle;}',
      '#judge-ranks-panel .jr-auto{display:block;margin-top:8px;font-size:13px;}',
      '#judge-ranks-panel .jr-foot{margin-top:12px;}',
      'table td button.jr-row.jr-row{all:revert;display:block;width:fit-content;margin:4px 0 0;padding:1px 8px;border:1px solid #9aaabb;border-radius:10px;background:#fff;color:#1b365d;font:600 11px/1.3 -apple-system,BlinkMacSystemFont,"Segoe UI",Helvetica,Arial,sans-serif;white-space:normal;word-break:normal;overflow-wrap:normal;text-align:center;cursor:pointer;vertical-align:middle;width:auto;height:auto;text-transform:none;}',
      // The button may wrap to "Judge / ranks": Tabroom fits wide tables (10 judge columns) by squeezing every column,
      // and a button that can't wrap would stop the Entry column squeezing and push the table under the sidebar.
      'table td button.jr-row.jr-row:hover{background:#e8eef5;}',
      // Judge prep on pairings pages (prep.js): the tracked person's chamber, their name, and the line under known judges.
      'tr.jr-mine > td{background:#fff3b0 !important;}',
      'span.jr-me{font-weight:700;}',
      '.jr-prep{display:block;margin-top:1px;color:#6b4fbf;font-size:11.5px;font-weight:600;white-space:normal;cursor:default;}',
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
    +'<span class="jr-grp"><input list="judge-ranks-names" placeholder="or one person\u2026"><button type="button" class="jr-btn jr-light" data-a="one">Show</button></span>'
    +(schools.length?'<span class="jr-grp"><select data-r="team"><option value="">or a team\u2026</option></select><button type="button" class="jr-btn jr-light" data-a="team">Show</button></span>':'')
    +'<span class="jr-break-row"></span>'
    +'<button type="button" class="jr-btn jr-light" data-a="judge" title="Pick a judge and see the order they ranked their chamber in">By judge</button>'
    // Only offered when the sidebar has a next round to compare with.
    +(breakCheck().error?'':'<button type="button" class="jr-btn jr-light" data-a="break" title="Mark who advanced to the next round, and how far everyone else was from the break">Who advanced?</button>')
    +'<button type="button" class="jr-btn jr-light" data-a="copy" title="Copy every judge\u2019s rank, one per line, to paste into Google Sheets or Excel">Copy for Sheets</button>'
    +'<button type="button" class="jr-btn jr-light" data-a="csv" title="Download every judge\u2019s rank as a CSV file">Download CSV</button>'
    +'<button type="button" class="jr-btn jr-light" data-a="season" title="Your results across tournaments, and every judge\u2019s record, saved in this browser only">My season</button>'
    +'<label class="jr-anon" title="Share a chamber without showing who everyone else is: other people become Competitor 1, 2\u2026 here and in copies. You and the people you track keep your names."><input type="checkbox" data-r="hide">Hide other names</label>'
    +'<span id="judge-ranks-status" class="jr-status"></span><datalist id="judge-ranks-names"></datalist>';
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
      try{ const x=await seasonAfter(); if(x) status.textContent=(status.textContent+' '+x).trim(); }catch(e){} }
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
    if(a==='season') return task('Opening your season\u2026',async()=>{ await showSeasonPanel(bar); return ' '; });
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
if(/\/user\/student\/history\.mhtml/.test(location.pathname)) historyInit();
else if(/\/user\/student\/index\.mhtml/.test(location.pathname)) recordsInit();
else if(/\/postings\/round\.mhtml/.test(location.pathname)) prepInit();
else if(/round_results\.mhtml/.test(location.pathname)){ roundsInit(); initParadigmHover(); }
else { initBar(); if(document.getElementById('judge-ranks-bar')){ addCellStyles(); fitTables(); initParadigmHover(); } }
