// ---- judges' written feedback (extension only) ----
// Tabroom's ballots page holds every judge's comments in a hidden row under each session. records.js saves them as
// plain text (never Tabroom's HTML) with the tournament: at[tid].feedback = {label: [{name, first, rank, items}]},
// items = [{kind:'Speech 1' | 'Reason for rank' | 'Comments', points, topic, text}].

// A comment's HTML as text: one line per paragraph, list items as bullets, indented the way they were nested.
function noteText(root){
  let out=''; const nl=()=>{ if(out&&!out.endsWith('\n')) out+='\n'; };
  const walk=(n,d)=>n.childNodes.forEach(c=>{
    if(c.nodeType===3){ const t=c.nodeValue.replace(/\s+/g,' '); out+=!out||/\s$/.test(out)?t.replace(/^ /,''):t; return; }
    if(c.nodeType!==1||/^(SCRIPT|STYLE)$/.test(c.tagName)) return;
    if(c.tagName==='BR'){ out+='\n'; return; }
    if(c.tagName==='LI'){ nl(); out+='  '.repeat(Math.max(0,d-1))+'\u2022 '; walk(c,d); nl(); return; }
    const block=/^(P|DIV|UL|OL|H\d|TR|BLOCKQUOTE)$/.test(c.tagName); if(block) nl();
    walk(c,d+(/^[UO]L$/.test(c.tagName)?1:0)); if(block) nl(); });
  walk(root,0);
  const lines=out.split('\n').map(l=>l.trimEnd()).filter(l=>!/^\s*\u2022?\s*$/.test(l));
  const ind=Math.min(...lines.filter(l=>/^\s*\u2022/.test(l)).map(l=>l.match(/^ */)[0].length));
  return lines.map(l=>Number.isFinite(ind)&&/^\s*\u2022/.test(l)?l.slice(ind):l).join('\n');
}
// The hidden row under one session: a block per judge (h5 "Last, First"), and in it a part per speech or comment.
function readFeedback(tr){
  const flat=x=>(x?.textContent||'').replace(/\s+/g,' ').trim();
  return [...tr.querySelectorAll('h5')].map(h=>{ const [last,first]=flat(h).split(',').map(x=>x.trim());
    const items=[...h.closest('div').querySelectorAll('.ltbordertop')].map(d=>{
      const body=d.querySelector('.ninetenths'), text=body?noteText(body):'', heads=[...d.children].filter(x=>x!==body).map(flat);
      const n=(heads[0]||'').match(/^Speech #?(\d+)/), pts=heads.map(x=>x.match(/^([\d.]+) points?$/)).find(Boolean);
      return {kind:n?'Speech '+n[1]:/^Reason/.test(heads[0])?'Reason for rank':'Comments', points:pts?+pts[1]:null, topic:flat(d.querySelector('.threefifths')), text}; })
      // Tabroom fills an empty "Reason for Rank/Decision" with a bare number, which says nothing.
      .filter(x=>!(x.kind==='Reason for rank'&&/^\d+$/.test(x.text))&&(x.text||x.topic||x.points!=null));
    return {name:cap(last||''),first:cap(first||''),items}; }).filter(x=>x.name&&x.items.length);
}
// Feedback is saved under the ballots page's session name. Where a results page named the session differently
// ("Session 3" for "Final"), find it by a judge who gave the same rank there.
function feedbackSession(a,label,list){
  if(a.sessions[label]) return label;
  return Object.keys(a.sessions).find(l=>list.some(f=>isRank(f.rank)&&plainName(f.name)&&a.sessions[l].judges.some(j=>sameJudge(j,f)&&+j.rank===+f.rank)))||label;
}
// Every saved note of one person, newest tournament first, in round order: {tid, label, f, parli}.
function feedbackList(s,pp){
  return Object.keys(pp.at).filter(t=>pp.at[t].feedback).sort(byNewest(s)).flatMap(tid=>{ const a=pp.at[tid];
    return Object.entries(a.feedback).map(([l,list])=>[feedbackSession(a,l,list),list]).sort(([x],[y])=>roundCmp(x,y)).flatMap(([label,list])=>{ const ss=a.sessions[label];
      const isP=f=>!!ss&&(ss.judges.some(j=>j.parli&&sameJudge(j,f))||(ss.extra||[]).some(j=>sameJudge(j,f)));
      return list.map(f=>({tid,label,f,parli:isP(f)})).sort((x,y)=>x.parli-y.parli); }); });
}
const feedbackView={who:'', judge:'', q:''};
function seasonFeedback(s,box){
  const V=feedbackView, people=s.tracked.filter(n=>Object.values(s.people[normName(n)]?.at||{}).some(a=>a.feedback));
  if(!people.length){ const n=el('div','jr-pnote jr-empty','No feedback saved yet. '), a=el('a',null,'Update from your Tabroom record'); a.href=UPDATE_URL; a.target='_blank'; a.rel='noopener';
    n.append(a,' to add what every judge wrote to you.'); box.appendChild(n); return; }
  const who=people.find(n=>n===V.who)||people[0], all=feedbackList(s,s.people[normName(who)]);
  const jk=f=>f.name.toLowerCase()+'|'+f.first.toLowerCase(), judges=new Map(); all.forEach(x=>{ if(!judges.has(jk(x.f))) judges.set(jk(x.f),x.f); });
  if(!judges.has(V.judge)) V.judge='';
  const row=el('div','jr-ptop jr-pick'), opt=(sel,v,t,on)=>{ const o=el('option',null,t); o.value=v; o.selected=on; sel.appendChild(o); };
  if(people.length>1){ const sp=el('select'); sp.setAttribute('aria-label','Whose feedback'); people.forEach(n=>opt(sp,n,n,n===who)); sp.addEventListener('change',()=>{ V.who=sp.value; box.textContent=''; seasonFeedback(s,box); }); row.appendChild(sp); }
  const q=el('input'); q.type='search'; q.placeholder='Search feedback, like \u201ceye contact\u201d'; q.setAttribute('aria-label','Search feedback'); q.className='jr-wide'; q.value=V.q;
  const sj=el('select'); sj.setAttribute('aria-label','Judge'); opt(sj,'',`All judges (${judges.size})`,!V.judge);
  [...judges].sort(([a],[b])=>a.localeCompare(b)).forEach(([k,f])=>opt(sj,k,f.name+(f.first?', '+f.first:''),k===V.judge));
  const count=el('span','jr-pnote'); row.append(q,sj,count); box.appendChild(row);
  const out=el('div'); box.appendChild(out);
  const draw=()=>{ V.q=q.value; V.judge=sj.value; const w=V.q.trim().toLowerCase(), has=t=>(t||'').toLowerCase().includes(w), filtered=!!(w||V.judge);
    // A search keeps only the parts that match; a judge's or tournament's name keeps everything under it.
    const hits=all.filter(x=>!V.judge||jk(x.f)===V.judge).map(x=>({...x,items:!w||has(x.f.first+' '+x.f.name)||has(tournName(s.tourns[x.tid]))?x.f.items:x.f.items.filter(i=>has(i.text)||has(i.topic))})).filter(x=>x.items.length);
    out.textContent=''; const byT=new Map(); hits.forEach(x=>{ if(!byT.has(x.tid)) byT.set(x.tid,[]); byT.get(x.tid).push(x); });
    count.textContent=filtered?`${hits.length} ballot${hits.length===1?'':'s'} at ${byT.size} tournament${byT.size===1?'':'s'}`:'';
    if(!hits.length){ out.appendChild(el('div','jr-pnote','No feedback matches that.')); return; }
    // Everything at once is very long, so only the newest tournament starts open unless something is being looked up.
    [...byT].forEach(([tid,xs],i)=>{ const d=el('details','jr-fb'); d.open=filtered||i===0;
      const sm=el('summary',null,tournName(s.tourns[tid])); sm.appendChild(el('span','jr-when',`${xs.length} ballot${xs.length===1?'':'s'}`)); d.appendChild(sm);
      xs.forEach(x=>d.appendChild(feedbackCard(x,w))); out.appendChild(d); }); };
  q.addEventListener('input',draw); sj.addEventListener('change',draw); draw();
}
function feedbackCard({label,f,parli,items},w){
  const c=el('div','jr-fcard'), h=el('div','jr-fhead'); h.append(el('span','jr-sl',shortLabel(label)),pill({name:f.name,first:f.first,rank:f.rank,parli},false)); c.appendChild(h);
  items.forEach(i=>{ const it=el('div','jr-fitem'), t=el('div','jr-fmeta'); t.appendChild(el('b',null,i.kind)); if(i.topic){ const tp=el('span'); marked(tp,i.topic,w); t.appendChild(tp); }
    if(i.points!=null) t.appendChild(el('span','jr-when',`${i.points} point${i.points===1?'':'s'}`)); it.appendChild(t);
    if(i.text){ const x=el('div','jr-ftext'); it.appendChild(x);
      // A line each, so a wrapped bullet lines up under its own text.
      i.text.split('\n').forEach(l=>{ const m=l.match(/^( *)\u2022 /), p=el('div'); marked(p,l.trim(),w); if(m){ p.style.paddingLeft=12+m[1].length*8+'px'; p.style.textIndent='-10px'; } x.appendChild(p); }); }
    c.appendChild(it); });
  return c;
}
// Text with the searched words highlighted.
function marked(node,text,w){
  if(!w){ node.textContent=text; return; } const low=text.toLowerCase(); let i=0, k;
  while((k=low.indexOf(w,i))>=0){ node.append(text.slice(i,k),el('mark',null,text.slice(k,k+w.length))); i=k+w.length; } node.append(text.slice(i));
}
// ---- the My career page (career.html), opened from the toolbar icon ----
const UPDATE_URL='https://www.tabroom.com/user/student/index.mhtml#congress-update';
const careerPage=()=>document.getElementById('jr-career');
async function careerInit(){
  addBarStyles(); const head=careerPage().querySelector('header'); await showSeasonPanel(head);
  // Tournaments added in another tab show up when you come back to this one.
  let stale=false; chrome.storage.onChanged?.addListener(()=>{ if(document.hidden) stale=true; });
  document.addEventListener('visibilitychange',()=>{ if(!document.hidden&&stale){ stale=false; showSeasonPanel(head); } });
}
