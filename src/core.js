// ---- core logic (no DOM) ----
function parseR(s){
  const segs=s.replace(/\s+/g,'').split(')').filter(x=>x.startsWith('R'));
  const out=[]; let expect=1;
  for(const seg of segs){
    const m=seg.match(/^R(\d+)\|(.*)\|\((\d+)$/); if(!m){out.push({raw:seg+')'});continue;}
    const head=m[1], rest=m[2]===''?[]:m[2].split('|').map(Number), total=+m[3];
    let best=null;
    for(let k=1;k<head.length;k++){
      const rd=+head.slice(0,k), first=+head.slice(k);
      const ranks=[first,...rest]; const sum=ranks.reduce((a,b)=>a+b,0);
      const score=(sum===total?2:0)+(rd===expect?1:0);
      if(!best||score>best.score) best={score,round:rd,ranks,total};
    }
    out.push(best); expect=best.round+1;
  }
  return out;
}
// Name each slot of each session using the user's own ballots.
// userSess: {s:[ranks]}, hist: {s:{chamber, judges:[{name,rank}]}}
function cap(n){return n.replace(/(^|[\s'-])([a-z])/g,(m,a,b)=>a+b.toUpperCase());}
// Label one row: a tied pair of judges is ambiguous only when this row's ranks from them differ.
function labelRow(nm, ranks){
  const out=ranks.map(String); const done=new Set();
  nm.forEach((x,k)=>{ if(done.has(k)) return; if(Array.isArray(x)){ const grp=nm.map((y,i)=>Array.isArray(y)&&y.join()===x.join()?i:-1).filter(i=>i>=0); grp.forEach(i=>done.add(i));
      const same=grp.every(i=>ranks[i]===ranks[grp[0]]);
      grp.forEach((i,j)=>{ out[i]=same?`${x[j]} ${ranks[i]}`:`${x.join(' or ')} ${ranks[i]}`; }); }
    else out[k]=x?`${x} ${ranks[k]}`:`? ${ranks[k]}`; });
  return out.join(', ');
}
// The same labels as data: [{name, rank, parli}], name '?' for an unknown judge, "A or B" when it can't tell.
function labelParts(nm, ranks){
  return labelRow(nm, ranks).split(', ').map((t,i)=>{ const m=t.match(/^(.*) (\d+)$/); const name=m?m[1]:t;
    const parli=/ \(parli\)$/.test(name); return {name:parli?name.replace(/ \(parli\)$/,''):name, rank:ranks[i], parli}; });
}
// Tabroom orders each session's judges by internal judge ID. A judge who appears in more than one
// of your sessions links those sessions' orders, which can settle a tie.
function resolveTies(names){
  for(let pass=0;pass<5;pass++){
    const edges={}; const add=(a,b)=>{(edges[a]=edges[a]||new Set()).add(b)};
    for(const nm of Object.values(names)) nm.forEach((x,i)=>nm.forEach((y,j)=>{ if(i>=j||!x||!y) return;
      const A=Array.isArray(x)?x:[x], B=Array.isArray(y)?y:[y];
      if(Array.isArray(x)&&Array.isArray(y)&&x.join()===y.join()) return;
      A.forEach(a=>B.forEach(b=>{ if(a===b) return;
        const ai=nm.map((z,k)=>(Array.isArray(z)?z:[z]).includes(a)?k:-1).filter(k=>k>=0), bi=nm.map((z,k)=>(Array.isArray(z)?z:[z]).includes(b)?k:-1).filter(k=>k>=0);
        if(Math.max(...ai)<Math.min(...bi)) add(a,b); }));
    }));
    const below=(a,b)=>{const seen=new Set([a]),st=[a];while(st.length){const u=st.pop();for(const v of (edges[u]||[])){if(v===b)return true;if(!seen.has(v)){seen.add(v);st.push(v);}}}return false;};
    let changed=false;
    for(const nm of Object.values(names)){ const done=new Set();
      nm.forEach((x,k)=>{ if(!Array.isArray(x)||done.has(k)) return;
        const slots=nm.map((y,i)=>Array.isArray(y)&&y.join()===x.join()?i:-1).filter(i=>i>=0); slots.forEach(i=>done.add(i));
        const order=x.slice().sort((a,b)=>below(a,b)?-1:below(b,a)?1:0);
        const total=order.every((a,i)=>i===0||below(order[i-1],a));
        if(total){ slots.forEach((i,j)=>nm[i]=order[j]); changed=true; } });
    }
    if(!changed) break;
  }
  return names;
}
function nameSlots(userSess, hist){
  const names={};
  for(const s of Object.keys(hist)){
    const ranks=userSess[s]; if(!ranks) continue;
    const js=hist[s].judges.filter(j=>j.rank!=null);
    names[s]=ranks.map(v=>{const c=js.filter(j=>j.rank===v).map(j=>cap(j.name.split(',')[0].trim())); return c.length===1?c[0]:c.length?c:null;});
  }
  return resolveTies(names);
}
// Find who was in the user's chamber for a group of sessions, by exact cover:
// in every judge slot, ranks 1-10 appear exactly once and ranks 12+ at most once.
function findChamber(entries, userName, sessions, cap=300){
  const slots=[]; for(const s of sessions){const r=entries[userName]?.[s]; if(!r) return null; r.forEach((_,k)=>slots.push([s,k]));}
  const cand=Object.keys(entries).filter(n=>sessions.every(s=>entries[n][s]&&entries[n][s].length===entries[userName][s].length));
  const items=n=>{const p=[],q=[];slots.forEach(([s,k],i)=>{const v=entries[n][s][k]; if(v<=10)p.push(i+':'+v); else if(v>=12)q.push(i+':'+v);});return{p,q};};
  const I={}; cand.forEach(n=>I[n]=items(n));
  const primary=new Set(); slots.forEach((_,i)=>{for(let v=1;v<=10;v++)primary.add(i+':'+v)});
  const coverers={}; for(const it of primary) coverers[it]=[];
  cand.forEach(n=>I[n].p.forEach(it=>coverers[it]&&coverers[it].push(n)));
  const optional=cand.filter(n=>I[n].p.length===0);
  const covered=new Set(), usedSec=new Set(), chosen=[]; const sols=[];
  const fits=n=>I[n].p.every(it=>primary.has(it)&&!covered.has(it))&&I[n].q.every(it=>!usedSec.has(it));
  const take=n=>{I[n].p.forEach(it=>covered.add(it));I[n].q.forEach(it=>usedSec.add(it));chosen.push(n)};
  const drop=n=>{I[n].p.forEach(it=>covered.delete(it));I[n].q.forEach(it=>usedSec.delete(it));chosen.pop()};
  if(!fits(userName)) return {error:'your own ranks do not fit a single chamber'};
  take(userName);
  (function rec(){
    if(sols.length>=cap) return;
    let best=null,bc=null;
    for(const it of primary){ if(covered.has(it)) continue; const c=coverers[it].filter(n=>!chosen.includes(n)&&fits(n)); if(!best||c.length<bc.length){best=it;bc=c;} if(!c.length) return; }
    if(!best){sols.push(chosen.slice());return;}
    for(const n of bc){take(n);rec();drop(n);}
  })();
  if(!sols.length) return {error:'no consistent chamber found'};
  const cnt={}; sols.forEach(s=>s.forEach(n=>cnt[n]=(cnt[n]||0)+1));
  const sure=Object.keys(cnt).filter(n=>cnt[n]===sols.length), maybe=Object.keys(cnt).filter(n=>cnt[n]<sols.length);
  return {sure, maybe, unplaceable:optional.filter(n=>n!==userName), solutions:sols.length, capped:sols.length>=cap};
}
if(typeof module!=='undefined') module.exports={parseR,nameSlots,findChamber,labelRow,labelParts,cap};
