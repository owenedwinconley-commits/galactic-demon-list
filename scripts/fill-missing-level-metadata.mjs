// Fill blank metadata only, by exact Geometry Dash level ID and name.
import {readFile,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const file='public/data/demon-levels.json', htmlFile='public/index.html';
const archive=JSON.parse(await readFile(file,'utf8'));
const before=archive.ranked.map(r=>[r[0],r[1],r[4],r[5]]);
const miss=v=>v==null||!String(v).trim()||/^(unknown|n\/a|tbd|\?|-)$/i.test(String(v).trim());
const counts=()=>[2,3,6].map(i=>archive.ranked.filter(r=>miss(r[i])).length);
const prior=counts();
const base='https://api.aredl.net/v2/api/aredl';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function get(path){
 for(let attempt=0;attempt<4;attempt++){
  try{
   const r=await fetch(base+path,{headers:{Accept:'application/json'},signal:AbortSignal.timeout(25000)});
   if(r.status===429){await sleep(Math.max(5000,Math.min(60000,(Number(r.headers.get('retry-after'))||5)*1000)));throw Error('429');}
   if(!r.ok)throw Error('HTTP '+r.status);
   const j=await r.json();return j.data??j;
  }catch(e){if(attempt===3)throw e;await sleep(1000*2**attempt);}
 }
}
const list=await get('/levels');const arr=Array.isArray(list)?list:list.levels;
assert.ok(Array.isArray(arr)&&arr.length>500,'Unexpected AREDL list');
const byId=new Map(arr.map(l=>[String(l.level_id),l]));
const norm=s=>String(s??'').trim().toLowerCase();
const user=x=>x?.global_name||x?.username||'';
function videoId(value){try{const u=new URL(value);const h=u.hostname.toLowerCase();const id=h==='youtu.be'?u.pathname.slice(1):['youtube.com','www.youtube.com','m.youtube.com'].includes(h)?u.searchParams.get('v'):'';return /^[A-Za-z0-9_-]{11}$/.test(id||'')?id:'';}catch{return '';}}
const work=archive.ranked.filter(r=>[2,3,6].some(i=>miss(r[i]))&&byId.has(String(r[4])));
let next=0,changed=0,errors=0;
await Promise.all(Array.from({length:3},async()=>{for(;;){
 const i=next++;if(i>=work.length)return;const r=work[i], l=byId.get(String(r[4]));
 if(norm(l.name)!==norm(r[1]))continue;
 try{
  const d=await get('/levels/'+l.id);
  if(d.level_id!=null&&String(d.level_id)!==String(r[4]))throw Error('ID mismatch');
  if(d.name&&norm(d.name)!==norm(r[1]))throw Error('name mismatch');
  const m=archive.metadata[r[4]]??={};let edit=false;
  if(miss(r[2])){
   const c=await get('/levels/'+l.id+'/creators');const creators=(Array.isArray(c)?c:[]).map(user).filter(n=>!miss(n));
   if(creators.length){r[2]=creators.join(', ');m.fullCreators=creators;edit=true;}
   else if(user(d.publisher)){m.publisher=user(d.publisher);m.creditNote='Publisher from AREDL; creator credits unavailable.';}
  }
  const vs=Array.isArray(d.verifications)?d.verifications:d.verification?[d.verification]:[];
  const v=vs.find(x=>!x.hide_video&&!miss(user(x.submitted_by)));
  if(v&&miss(r[3])){r[3]=user(v.submitted_by);edit=true;}
  if(miss(r[6])){
   const match=vs.find(x=>!x.hide_video&&norm(user(x.submitted_by))===norm(r[3])&&videoId(x.video_url));
   if(match){r[6]=videoId(match.video_url);edit=true;}
  }
  if(edit){m.aredlId=l.id;m.aredlSource='https://aredl.net/list/'+l.id;changed++;}
 }catch(e){errors++;console.warn(r[4],r[1],e.message);}
 if(i%100===0)console.log(i,'/',work.length,'checked');
 await sleep(250);
}}));
assert.deepEqual(archive.ranked.map(r=>[r[0],r[1],r[4],r[5]]),before);
const data=JSON.stringify(archive), html=await readFile(htmlFile,'utf8');
const pattern=/(<script type="application\/json" id="gEmbeddedArchive">)[\s\S]*?(<\/script>)/;
assert.ok(pattern.test(html));
if(changed){await writeFile(file,data);await writeFile(htmlFile,html.replace(pattern,(_,p,s)=>p+data.replace(/</g,'\\u003c')+s));}
console.log(JSON.stringify({checked:work.length,changed,errors,missingBefore:prior,missingAfter:counts()}));
if(errors===work.length&&work.length)throw Error('All metadata requests failed');
