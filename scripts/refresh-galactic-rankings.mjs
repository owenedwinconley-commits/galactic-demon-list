import {readFile, mkdir, writeFile} from 'node:fs/promises';
import {completionPoints,recordPoints,SCORING_MODEL,roundPoints} from '../public/galactic-scoring.js';
import assert from 'node:assert/strict';
const expected={1:350,2:325,3:300,4:275,5:250,6:226,7:204,8:184,9:166,10:150};
for(const [r,p] of Object.entries(expected))assert.equal(completionPoints(+r),p);
assert.equal(recordPoints(1,54),87.5);assert.equal(recordPoints(1,76),175);assert.equal(recordPoints(5,75),125);assert.equal(recordPoints(29,36,'138704906'),0);assert.ok(recordPoints(29,39,'138704906')>0);assert.equal(recordPoints(29,39,'another'),0);
for(let i=2;i<=3000;i++)assert.ok(completionPoints(i)<=completionPoints(i-1));
const archive=JSON.parse(await readFile('public/data/demon-levels.json','utf8'));
const ranks=new Map(archive.ranked.filter(x=>+x[0]>0&&x[4]).map(x=>[String(x[4]),{rank:+x[0],name:x[1]}]));
const pause=ms=>new Promise(r=>setTimeout(r,ms));
const base='https://api.demonlist.org';
async function get(path,params,field){
  const url=new URL(path,base);
  for(const [k,v] of Object.entries(params))url.searchParams.set(k,v);
  for(let attempt=0;attempt<5;attempt++){
    try{
      const response=await fetch(url,{headers:{Accept:'application/json'},signal:AbortSignal.timeout(20000)});
      if(!response.ok){if(response.status===429)await pause(Math.min(60000,1000*(Number(response.headers.get('retry-after'))||5)));throw Error('HTTP '+response.status+' '+url.pathname);}
      const body=await response.json(), data=body?.data?.[field];
      if(!Array.isArray(data))throw Error('Unexpected response: '+field);
      return data;
    }catch(e){if(attempt===4)throw e;await pause(1000*2**attempt);}
  }
}
async function pages(path,params,field){
  const out=[];let prior='';
  for(let offset=0;offset<200000;offset+=50){
    const a=await get(path,{...params,limit:50,offset},field);
    if(a.length){const key=JSON.stringify(a.map(x=>x.id));if(key===prior)throw Error('Repeated upstream page');prior=key;}
    out.push(...a);if(a.length<50)return out;
    await pause(100);
  }
  throw Error('Pagination limit exceeded');
}
const levels=(await Promise.all(['main','extended','advanced','unbounded'].map(list_type=>pages('/level/classic/list',{list_type},'levels')))).flat();
const matching=[...new Map(levels.filter(l=>ranks.has(String(l.ingame_id))).map(l=>[String(l.ingame_id),l])).values()];
if(matching.length<Math.min(300,ranks.size))throw Error('Too few exact GD ID matches: '+matching.length);
const allUsers=await pages('/leaderboard/user/list',{},'users');
const users=new Map(allUsers.filter(u=>u.id!=null&&u.username&&!u.is_banned).map(u=>[String(u.id),u]));
if(!users.size)throw Error('No eligible players');
const players=new Map();let next=0;
function add(user,level,percent,verified,video){
  const id=String(user?.id??user?.user_id??''), u=users.get(id), pos=ranks.get(String(level.ingame_id));
  if(!u||!pos||!Number.isFinite(percent)||percent<0||percent>100)return;
  const points=recordPoints(pos.rank,percent,level.ingame_id);if(!points)return;
  let p=players.get(id);if(!p){p={id,name:u.username,country:typeof u.country==='string'?u.country:'',records:new Map()};players.set(id,p);}
  const gd=String(level.ingame_id),old=p.records.get(gd);
  const safeVideo=typeof video==='string'&&/^https:\/\/(?:www\.)?(?:youtube\.com\/|youtu\.be\/|twitch\.tv\/)/i.test(video)?video:'';
  if(!old||percent>old[1]||(percent===old[1]&&verified&&!old[2]))p.records.set(gd,[gd,percent,verified?1:0,safeVideo||old?.[3]||'']);
}
await Promise.all(Array.from({length:4},async()=>{
  for(;;){const i=next++;if(i>=matching.length)return;const level=matching[i];
    const records=await pages('/level/classic/record/list',{level_id:level.id},'records');
    for(const rec of records)add(rec.user,level,Number(rec.percent),false,rec.video_url);
    if(level.verifier)add(level.verifier,level,100,true,level.verification_url);
    if(i%100===0)console.log('Levels fetched:',i,'/',matching.length);
    await pause(200);
  }
}));
if(players.size<50)throw Error('Too few players with matched records; previous snapshot preserved');
const scoredPlayers=players.size;
// Include every eligible public Global Demonlist leaderboard entry, even if none of its records map to Galactic yet.
for(const [id,u] of users){if(!players.has(id))players.set(id,{id,name:u.username,country:typeof u.country==='string'?u.country:'',records:new Map()});}
assert.equal(players.size,users.size);
const result=[...players.values()].map(p=>{
  const records=[...p.records.values()].sort((a,b)=>ranks.get(a[0]).rank-ranks.get(b[0]).rank);
  const points=roundPoints(records.reduce((s,a)=>s+recordPoints(ranks.get(a[0]).rank,a[1],a[0]),0));
  const completed=records.filter(a=>a[1]===100), hardest=completed[0]?ranks.get(completed[0][0]).rank:0;
  return {id:p.id,name:p.name,country:p.country,points,hardest,clears:completed.length,records};
}).sort((a,b)=>b.points-a.points||(a.hardest||Infinity)-(b.hardest||Infinity)||a.name.localeCompare(b.name)||a.id.localeCompare(b.id));
const buckets=Array.from({length:64},()=>({}));const bucket=id=>[...id].reduce((h,c)=>(h*31+c.charCodeAt(0))>>>0,0)%64;
const summary=result.map((p,i)=>{buckets[bucket(p.id)][p.id]=p.records;return [p.id,p.name,p.country,p.points,p.hardest,p.clears];});
const output='public/data/galactic-rankings';
await mkdir(output,{recursive:true});
const generatedAt=new Date().toISOString();
for(let i=0;i<buckets.length;i++)await writeFile(output+'/records-'+i+'.json',JSON.stringify({generatedAt,players:buckets[i]}));
await writeFile(output+'/index.json',JSON.stringify({generatedAt,scoringModel:SCORING_MODEL,source:'Global Demonlist public records',eligiblePlayers:users.size,scoredPlayers,matchedLevels:matching.length,totalLevels:ranks.size,levels:Object.fromEntries(ranks),players:summary}));
console.log('Generated',summary.length,'players across',matching.length,'matching levels.');
