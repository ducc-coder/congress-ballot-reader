// ---- toolbar shown above Tabroom results tables ----
(function(){
  const isResults=[...document.querySelectorAll('table')].some(t=>t.tHead&&t.tHead.rows[0]&&[...t.tHead.rows[0].cells].some(c=>/^(Ballots|Entry)$/.test(c.textContent.trim())));
  if(!isResults||document.getElementById('judge-ranks-bar')) return;
  const first=[...document.querySelectorAll('table')].find(t=>t.tHead&&t.tHead.rows[0]);
  const names=[...new Set([...document.querySelectorAll('table')].flatMap(t=>{const h=t.tHead&&t.tHead.rows[0]; if(!h) return []; const i=[...h.cells].findIndex(c=>c.textContent.trim()==='Entry'); return i<0?[]:[...(t.tBodies[0]?.rows||[])].map(r=>(r.cells[i]?.textContent||'').trim()).filter(Boolean);}))].sort();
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
      '#judge-ranks-bar .jr-status{color:#555;}'
    ].join('\n');
    document.head.appendChild(st);
  }
  bar.innerHTML='<span class="jr-label">Judge ranks:</span><button type="button" class="jr-btn" data-a="all">Show for everyone</button><span class="jr-or">or one person:</span><input list="judge-ranks-names" placeholder="Type a name"><button type="button" class="jr-btn jr-light" data-a="one">Show</button><span id="judge-ranks-status" class="jr-status"></span><datalist id="judge-ranks-names"></datalist>';
  const dl=bar.querySelector('datalist'); names.forEach(n=>{const o=document.createElement('option'); o.value=n; dl.appendChild(o);});
  first.parentNode.insertBefore(bar,first);
  const status=bar.querySelector('#judge-ranks-status');
  bar.querySelector('input').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();bar.querySelector('[data-a="one"]').click();}});
  let busy=false;
  bar.addEventListener('click',async e=>{
    const a=e.target.dataset&&e.target.dataset.a; if(!a||busy) return;
    const only=a==='one'?bar.querySelector('input').value.trim():null;
    if(a==='one'&&!only){ status.textContent='Type a name first.'; return; }
    busy=true; status.textContent='Loading…';
    document.querySelectorAll('tr').forEach(r=>r.style.background='');
    try{ await run({only, say:m=>{status.textContent=m;}}); if(status.textContent==='Loading…') status.textContent='Done.'; }
    catch(err){ status.textContent='Something went wrong: '+err.message; }
    busy=false;
  });
})();
