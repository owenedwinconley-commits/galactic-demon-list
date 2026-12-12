import {readFile,writeFile} from 'node:fs/promises';
import {completionPoints,recordPoints,SCORING_MODEL} from '../public/galactic-scoring.js';
import assert from 'node:assert/strict';
const expected=[350,325,300,275,250,226,204,184,166,150];
expected.forEach((n,i)=>assert.equal(completionPoints(i+1),n));
assert.equal(recordPoints(1,76),175);
assert.equal(recordPoints(10,100),150);assert.ok(recordPoints(29,39,'138704906')>0);
assert.equal(completionPoints(25),63.32);
assert.equal(completionPoints(100),10.45);
assert.equal(completionPoints(500),0.91);
let drop=Infinity;
for(let i=2;i<=3000;i++){
 const d=completionPoints(i-1)-completionPoints(i);
 assert.ok(d>=0 && d<=drop+.020001);
 drop=d;
}
const archive=JSON.parse(await readFile('public/data/demon-levels.json','utf8'));
const levels=Object.fromEntries(archive.ranked.filter(x=>+x[0]>0&&x[4]).map(x=>[String(x[4]),{rank:+x[0],name:x[1]}]));
for(const suffix of ['', '-bootstrap']){
 const dir='public/data/galactic-rankings'+suffix;
 let index;try{index=JSON.parse(await readFile(dir+'/index.json','utf8'));}catch(e){if(e.code==='ENOENT')continue;throw e;}
 const old=new Map(index.players.map(p=>[String(p[0]),p])),rows=[];
 if(index.scoringModel===SCORING_MODEL&&index.levels&&Object.keys(index.levels).length===Object.keys(levels).length&&Object.entries(levels).every(([id,l])=>index.levels[id]?.rank===l.rank))continue;
 for(let i=0;i<64;i++){
  const data=JSON.parse(await readFile(dir+'/records-'+i+'.json','utf8'));
  assert.equal(data.generatedAt,index.generatedAt);
  for(const [id,records] of Object.entries(data.players)){
   const p=old.get(id);if(!p)continue;
   let cents=0,clears=0,hardest=Infinity;
   for(const [gd,pct] of records){const l=levels[gd];if(!l)continue;cents+=Math.round(recordPoints(l.rank,pct,gd)*100);if(pct===100){clears++;hardest=Math.min(hardest,l.rank);}}
   rows.push([id,p[1],p[2],cents/100,Number.isFinite(hardest)?hardest:0,clears]);
  }
 }
 assert.equal(rows.length,old.size);
 rows.sort((a,b)=>b[3]-a[3]||(a[4]||Infinity)-(b[4]||Infinity)||a[1].localeCompare(b[1])||a[0].localeCompare(b[0]));
 await writeFile(dir+'/index.json',JSON.stringify({...index,scoringModel:SCORING_MODEL,scoredAt:new Date().toISOString(),recalculated:true,levels,players:rows}));
 console.log('Rescored',rows.length,'players in',dir);
}
