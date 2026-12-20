// ---- drawing the Judge ranks cells, and the views built on them ----
// A session is {label, judges:[{name, first, rank, parli}], total, extra:[{name, first, rank}], chamber}.
// name: a judge's last name, '?' when unknown, "A or B" when two are possible, undefined for numbers only.
// extra: parliamentarians whose rank isn't counted in the total.
const JR=(window.__judgeRanksData=window.__judgeRanksData||{byRow:new Map(), full:false});
// 1 green, 9 and past red. Rank caps differ, so everything past 9 gets the same red.
function rankColor(r){ const v=Math.max(1,Math.min(9,+r||9)); return `hsl(${120-(v-1)*15},65%,84%)`; }
const plainName=n=>!!n&&n!=='?'&&!/ or /.test(n);
// Tabroom's paradigm search takes a first name or initial; one match opens that judge's paradigm.
function paradigmURL(j){ return '/index/paradigm.mhtml?search_first='+encodeURIComponent((j.first||'').replace(/\.$/,''))+'&search_last='+encodeURIComponent(j.name); }
function judgeText(j){ return j.name?`${j.name}${j.parli?' (parli)':''} ${j.rank}`:String(j.rank); }
function sessionText(s){
  if(s.raw) return s.raw;
  return `${s.label}: ${s.judges.map(judgeText).join(', ')}`+(s.total!=null?` (total ${s.total})`:'')+(s.extra&&s.extra.length?`; parli ${s.extra.map(j=>j.name+' '+j.rank).join(', ')}`:'');
}
// Judges more than 4 ranks apart in one session (not counting the parliamentarian).
function splitInfo(s){
  const rs=(s.judges||[]).filter(j=>!j.parli).map(j=>+j.rank).filter(Number.isFinite);
  if(rs.length<2) return null; const lo=Math.min(...rs), hi=Math.max(...rs); return hi-lo>=5?{lo,hi}:null;
}
function judgeNode(j){
  if(!plainName(j.name)) return document.createTextNode(j.name);
  const a=document.createElement('a'); a.className='jr-judge'; a.href=paradigmURL(j); a.target='_blank'; a.rel='noopener';
  a.title='Open '+(j.first?j.first+' ':'')+j.name+'\u2019s paradigm on Tabroom'; a.textContent=j.name; return a;
}
function chip(r){ const b=document.createElement('span'); b.className='jr-rk'; b.textContent=r; b.style.background=rankColor(r); return b; }
function fillCell(c, sessions){
  c.textContent=''; c.dataset.jrText=sessions.map(sessionText).join('\n');
  for(const s of sessions){
    const line=document.createElement('div'); line.className='jr-line';
    if(s.raw){ line.textContent=s.raw; c.appendChild(line); continue; }
    line.append(s.label+': ');
    s.judges.forEach((j,k)=>{ if(k) line.append(', '); if(j.name){ line.append(judgeNode(j)); line.append(j.parli?' (parli) ':' '); } line.append(chip(j.rank)); });
    if(s.total!=null) line.append(` (total ${s.total})`);
    if(s.extra&&s.extra.length){ line.append('; parli '); s.extra.forEach((j,k)=>{ if(k) line.append(', '); line.append(judgeNode(j),' ',chip(j.rank)); }); }
    const sp=splitInfo(s);
    if(sp){ const b=document.createElement('span'); b.className='jr-split'; b.textContent='split'; b.title=`Judges disagreed: ranks from ${sp.lo} to ${sp.hi}`; line.append(' ',b); }
    c.appendChild(line);
  }
}
// Every Judge ranks cell is styled here, since Tabroom's CSS would restyle links and spans.
function addCellStyles(){
  if(document.getElementById('judge-ranks-cell-style')) return;
  const st=document.createElement('style'); st.id='judge-ranks-cell-style';
  st.textContent=[
    'td .jr-line{margin:1px 0;line-height:1.7;}',
    'td .jr-rk{display:inline-block;min-width:1.6em;padding:0 4px;border-radius:3px;color:#1b1b1b;font-weight:600;text-align:center;line-height:1.4;}',
    'td a.jr-judge{color:#1b365d;text-decoration:underline dotted;}',
    'td a.jr-judge:hover{text-decoration:underline;}',
    'td .jr-split{display:inline-block;padding:0 5px;border-radius:8px;background:#7a1f1f;color:#fff;font-size:11px;font-weight:600;line-height:1.5;}',
    'td.jr-break{white-space:normal;min-width:140px;text-align:left;font-size:12px;}',
    'td .jr-adv{display:inline-block;padding:1px 6px;border-radius:8px;background:#d6f0d6;color:#1d5a1d;font-weight:600;}',
    'td .jr-miss{display:inline-block;padding:1px 6px;border-radius:8px;background:#fbe3c8;color:#7a3e00;font-weight:600;}'
  ].join('\n');
  document.head.appendChild(st);
}
function legendText(){ return 'Colors: green is a 1, red is a 9 or worse. "split" marks a session where judges were 5 or more ranks apart. Judge names link to their Tabroom paradigms.'; }

// ---- export: one line per judge's rank ----
function exportRows(){
  const out=[['Entry','School','Session','Judge','Rank','Role','Session total','Split']];
  // In page order, whatever order the rows were filled in.
  const recs=[...JR.byRow.entries()].filter(([r])=>r.isConnected).sort(([a],[b])=>a.compareDocumentPosition(b)&Node.DOCUMENT_POSITION_FOLLOWING?-1:1).map(([,v])=>v);
  for(const rec of recs) for(const s of rec.sessions){
    if(s.raw) continue; const sp=splitInfo(s)?'yes':'';
    s.judges.forEach(j=>out.push([rec.entry,rec.school,s.label,j.name&&j.name!=='?'?j.name:'',j.rank,j.parli?'parliamentarian':'judge',s.total??'',sp]));
    (s.extra||[]).forEach(j=>out.push([rec.entry,rec.school,s.label,j.name,j.rank,'parliamentarian (not counted)',s.total??'',sp]));
  }
  return out;
}
const toCSV=rows=>rows.map(r=>r.map(v=>{const t=String(v??''); return /[",\n]/.test(t)?'"'+t.replace(/"/g,'""')+'"':t;}).join(',')).join('\r\n');
const toTSV=rows=>rows.map(r=>r.map(v=>String(v??'').replace(/[\t\n]/g,' ')).join('\t')).join('\n');
function downloadCSV(rows){
  const name=((document.querySelector('h2,h3')?.textContent||'judge-ranks').trim()+' judge ranks').replace(/[^\w -]+/g,'').trim().replace(/\s+/g,'-')+'.csv';
  const a=document.createElement('a'); a.href=URL.createObjectURL(new Blob([toCSV(rows)],{type:'text/csv'})); a.download=name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(()=>URL.revokeObjectURL(a.href),5000); return name;
}
async function copyText(t){
  try{ await navigator.clipboard.writeText(t); return true; }catch(e){}
  const ta=document.createElement('textarea'); ta.value=t; ta.style.cssText='position:fixed;left:-9999px;top:0;'; document.body.appendChild(ta); ta.select();
  let ok=false; try{ ok=document.execCommand('copy'); }catch(e){} ta.remove(); return ok;
}

// ---- judge view: how one judge ranked their chamber ----
function judgeIndex(){
  const multi=new Set([...JR.byRow.values()].map(r=>r.table)).size>1, idx={};
  for(const [row,rec] of JR.byRow){ if(!row.isConnected) continue;
    for(const s of rec.sessions){ if(s.raw) continue;
      const all=[...s.judges.map(j=>({...j})),...(s.extra||[]).map(j=>({...j,parli:true,uncounted:true}))];
      all.forEach((j,k)=>{ if(!plainName(j.name)) return;
        // The round results pages say which chamber each row was in; otherwise one table per chamber.
        const ch=s.chamber?'c'+s.chamber:multi?'t'+rec.table:'';
        const no=s.chamber?+s.chamber.split('-')[1]+1:multi?rec.table+1:null;
        const key=[s.label,j.name,j.parli?'P':'',ch].join('|');
        const e=idx[key]||(idx[key]={key,name:j.name,first:j.first,parli:j.parli,uncounted:!!j.uncounted,label:s.label,chamber:ch,chamberNo:no,rows:[]});
        e.rows.push({entry:rec.entry,school:rec.school,rank:j.rank,total:s.total,others:all.filter((o,m)=>m!==k).map(o=>(o.name&&o.name!=='?'?o.name+' ':'')+o.rank)});
      }); }
  }
  const order=l=>{const n=+(l.match(/\d+/)||[0])[0]; return /final/i.test(l)?999:/sem/i.test(l)?998:/qtr|quarter/i.test(l)?997:/octo/i.test(l)?996:n;};
  return Object.values(idx).sort((a,b)=>order(a.label)-order(b.label)||(a.chamberNo||0)-(b.chamberNo||0)||a.name.localeCompare(b.name));
}
function judgeLabel(e){ return `${e.name}${e.parli?' (parli)':''}, ${e.label}${e.chamberNo?', chamber '+e.chamberNo:''}`; }
function showJudgePanel(anchor){
  const list=judgeIndex();
  let p=document.getElementById('judge-ranks-panel');
  if(!p){ p=document.createElement('div'); p.id='judge-ranks-panel'; anchor.parentNode.insertBefore(p,anchor.nextSibling); }
  if(!list.length){ p.innerHTML=''; const m=document.createElement('div'); m.textContent='No judge names on this page yet, so there is nothing to show by judge.'; p.appendChild(m); return; }
  p.innerHTML='<div class="jr-ptop"><span class="jr-label">How one judge ranked their chamber:</span><select></select><button type="button" class="jr-btn jr-light" data-a="close">Close</button></div><div class="jr-pbody"></div>';
  const sel=p.querySelector('select'), body=p.querySelector('.jr-pbody');
  let lastGroup=null, og=null;
  list.forEach((e,i)=>{ const g=e.label+(e.chamberNo?', chamber '+e.chamberNo:''); if(g!==lastGroup){ og=document.createElement('optgroup'); og.label=g; sel.appendChild(og); lastGroup=g; }
    const o=document.createElement('option'); o.value=i; o.textContent=e.name+(e.parli?' (parli)':'')+' ('+e.rows.length+' ranked)'; og.appendChild(o); });
  const draw=()=>{ const e=list[+sel.value]; body.textContent='';
    const h=document.createElement('div'); h.className='jr-phead'; h.append(judgeLabel(e)+'. ');
    const a=judgeNode(e); a.textContent='Paradigm'; h.append(a); body.appendChild(h);
    const t=document.createElement('table'); t.className='jr-ptable';
    t.innerHTML='<thead><tr><th>Rank</th><th>Entry</th><th>School</th><th>Other judges</th><th>Session total</th></tr></thead><tbody></tbody>';
    e.rows.slice().sort((x,y)=>x.rank-y.rank||x.entry.localeCompare(y.entry)).forEach(r=>{
      const tr=document.createElement('tr'); const td=v=>{const c=document.createElement('td'); if(v instanceof Node) c.appendChild(v); else c.textContent=v??''; tr.appendChild(c);};
      td(chip(r.rank)); td(r.entry); td(r.school); td(r.others.join(', ')); td(r.total); t.tBodies[0].appendChild(tr); });
    body.appendChild(t);
    const n=document.createElement('div'); n.className='jr-pnote'; n.textContent=e.uncounted?'This parliamentarian\u2019s ranks aren\u2019t counted in the session totals.':'Only people whose ranks from this judge could be named are listed.'; body.appendChild(n); };
  sel.addEventListener('change',draw);
  p.querySelector('[data-a="close"]').addEventListener('click',()=>p.remove());
  draw(); p.scrollIntoView({block:'nearest'});
}

// ---- who advanced: compares this results page with the next round's results ----
const LEVELS=[[/octo/i,1],[/quarter|qtr/i,2],[/semi/i,3],[/final/i,4]];
function levelOf(label){ if(/place|bid|speaker|award|qualif/i.test(label)) return -1; for(const [re,n] of LEVELS) if(re.test(label)) return n; return /prelim|session|round|chamber/i.test(label)?0:-1; }
async function breakInfo(P,tid){
  const nn=t=>(t||'').replace(/\s+/g,' ').trim().toLowerCase();
  let links=[...document.querySelectorAll('a[href*="event_results.mhtml"]')].map(a=>({label:a.textContent.replace(/\s+/g,' ').trim(),url:new URL(a.getAttribute('href'),location.href)}));
  const here=new URLSearchParams(location.search).get('result_id');
  const cur=links.find(l=>l.url.searchParams.get('result_id')===here)?.label||[...document.querySelectorAll('h4,h5')].map(h=>h.textContent.trim()).find(t=>/results/i.test(t))||'';
  const lv=levelOf(cur);
  if(lv<0) return {error:`This page (${cur||'unknown results'}) isn't a round of chambers, so there's no next round to compare with.`};
  const next=links.filter(l=>levelOf(l.label)>lv).sort((a,b)=>levelOf(a.label)-levelOf(b.label))[0];
  if(!next) return {error:lv===4?'These are the finals, so nobody advances from here.':'This tournament hasn\u2019t posted results for the next round, so I can\u2019t tell who advanced.'};
  const d=(await P(next.url.pathname+next.url.search)).doc;
  const adv=new Set();
  d.querySelectorAll('table').forEach(t=>{ const h=t.tHead&&t.tHead.rows[0]; if(!h) return; const i=[...h.cells].findIndex(c=>c.textContent.trim()==='Entry'); if(i<0) return;
    [...(t.tBodies[0]?.rows||[])].forEach(r=>{ const n=nn(r.cells[i]?.textContent); if(n) adv.add(n); }); });
  if(!adv.size) return {error:`Couldn\u2019t read the entries on the ${next.label} page.`};
  return {adv, cur, next:next.label};
}
// Adds a "Break" column: who advanced, and for everyone else how far they were from the last person in
// their chamber who did, using the tournament's own first tiebreaker column (e.g. RkPm).
function drawBreak(info){
  const nn=t=>(t||'').replace(/\s+/g,' ').trim().toLowerCase();
  let shown=0, tbName='';
  document.querySelectorAll('table').forEach(t=>{
    if(/-sticky$/.test(t.id)) return; const h=t.tHead&&t.tHead.rows[0]; if(!h||!t.tBodies[0]) return;
    const hs=[...h.cells].map(c=>c.classList.contains('jr-break')?'':c.textContent.trim());
    const ei=hs.indexOf('Entry'); if(ei<0) return;
    const pi=hs.indexOf('Place'); const lastJ=Math.max(-1,...hs.map((x,i)=>/^(S\d+\s*J\d+|PARL|Parli|P)$/i.test(x)?i:-1));
    const rows=[...t.tBodies[0].rows]; const num=(r,i)=>{const m=(r.cells[i]?.textContent||'').trim().match(/^-?\d+(\.\d+)?$/); return m?+m[0]:null;};
    let ti=hs.findIndex((x,i)=>i>lastJ&&lastJ>=0&&x&&!/^(Ballots|Judge ranks|Place|Entry|School|State|Institution)$/i.test(x)&&rows.every(r=>num(r,i)!=null));
    if(ti<0) ti=pi; if(ti<0) return; tbName=hs[ti];
    // Lower is better unless the column falls as Place rises.
    let lower=true; if(pi>=0&&ti!==pi){ const s=rows.filter(r=>num(r,pi)!=null&&num(r,ti)!=null).sort((a,b)=>num(a,pi)-num(b,pi)); if(s.length>1&&num(s[0],ti)>num(s[s.length-1],ti)) lower=false; }
    const better=(a,b)=>lower?a<b:a>b;
    // Group by a Chamber column when one table holds several chambers.
    const ci=hs.findIndex(x=>/^(Chamber|Section|Room)$/i.test(x));
    const groups={}; rows.forEach(r=>{const g=ci>=0?(r.cells[ci]?.textContent||'').trim():'all'; (groups[g]=groups[g]||[]).push(r);});
    if(!h.querySelector('th.jr-break')){ const th=document.createElement('th'); th.className='jr-break'; th.textContent='Break'; h.appendChild(th);
      const sticky=document.getElementById(t.id+'-sticky'); const sh=sticky?.tHead?.rows[0]; if(sh&&!sh.querySelector('th.jr-break')){ sh.appendChild(th.cloneNode(true)); } }
    const fmt=v=>Number.isInteger(v)?String(v):v.toFixed(2).replace(/\.?0+$/,'');
    for(const g of Object.values(groups)){
      const advRows=g.filter(r=>info.adv.has(nn(entryText(r.cells[ei]))));
      const vals=advRows.map(r=>num(r,ti)).filter(v=>v!=null);
      const cut=vals.length?vals.reduce((a,b)=>better(a,b)?b:a):null; // the last person in who advanced
      g.forEach(r=>{
        let c=r.querySelector('td.jr-break'); if(!c){ c=document.createElement('td'); c.className='jr-break'; r.appendChild(c); }
        c.textContent=''; const v=num(r,ti); const b=document.createElement('span');
        if(advRows.includes(r)){ b.className='jr-adv'; b.textContent='Advanced'; c.appendChild(b); }
        else if(cut==null||v==null){ c.textContent='Didn\u2019t advance'; }
        else { const gap=Math.abs(v-cut);
          b.className='jr-miss';
          if(v===cut){ b.textContent='Tied on '+hs[ti]; b.title=`Same ${hs[ti]} as the last person in this chamber who advanced; lost on a later tiebreaker.`; }
          else if(better(v,cut)){ b.textContent='Didn\u2019t advance'; b.title=`Better ${hs[ti]} than someone who advanced; the tournament may use other rules.`; }
          else { b.textContent=`Missed by ${fmt(gap)}`; b.title=`${hs[ti]} ${fmt(v)}; the last person in this chamber to advance had ${fmt(cut)}.`; }
          c.appendChild(b); }
        shown++; });
    }
  });
  return {shown, tbName};
}
