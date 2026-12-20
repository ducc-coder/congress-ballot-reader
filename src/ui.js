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
      '#judge-ranks-panel .jr-psub{margin:10px 0 4px;color:#333;font-size:12.5px;}',
      '#judge-ranks-panel tr.jr-sel td{background:#fff3c4;font-weight:600;}',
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
    // Only offered when the sidebar has a next round to compare with.
    +(breakCheck().error?'':'<button type="button" class="jr-btn jr-light" data-a="break" title="Mark who advanced to the next round, and how far everyone else was from the break">Who advanced?</button>')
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
