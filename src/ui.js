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
