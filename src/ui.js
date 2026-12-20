// ---- toolbar shown above Tabroom results tables ----
(function(){
  const isResults=[...document.querySelectorAll('table')].some(t=>t.tHead&&t.tHead.rows[0]&&[...t.tHead.rows[0].cells].some(c=>/^(Ballots|Entry)$/.test(c.textContent.trim())));
  if(!isResults||document.getElementById('judge-ranks-bar')) return;
  const first=[...document.querySelectorAll('table')].find(t=>t.tHead&&t.tHead.rows[0]);
  const names=[...new Set([...document.querySelectorAll('table')].flatMap(t=>{const h=t.tHead&&t.tHead.rows[0]; if(!h) return []; const i=[...h.cells].findIndex(c=>c.textContent.trim()==='Entry'); return i<0?[]:[...(t.tBodies[0]?.rows||[])].map(r=>(r.cells[i]?.textContent||'').trim()).filter(Boolean);}))].sort();
  const bar=document.createElement('div'); bar.id='judge-ranks-bar';
  bar.style.cssText='margin:8px 0;padding:8px 10px;border:1px solid #9ab;background:#f4f8fb;font-size:13px;display:flex;gap:8px;align-items:center;flex-wrap:wrap;';
  bar.innerHTML='<b>Judge ranks:</b> <button type="button" data-a="all">Show for everyone</button> <span>or one person:</span> <input list="judge-ranks-names" placeholder="Type a name" style="width:200px"> <button type="button" data-a="one">Show</button> <span id="judge-ranks-status" style="color:#555"></span><datalist id="judge-ranks-names"></datalist>';
  const dl=bar.querySelector('datalist'); names.forEach(n=>{const o=document.createElement('option'); o.value=n; dl.appendChild(o);});
  first.parentNode.insertBefore(bar,first);
  const status=bar.querySelector('#judge-ranks-status');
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
