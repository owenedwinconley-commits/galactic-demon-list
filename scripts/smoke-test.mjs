import fs from "node:fs";
import assert from "node:assert/strict";
import vm from "node:vm";

const html=fs.readFileSync("public/index.html","utf8");
const archive=JSON.parse(fs.readFileSync("public/data/demon-levels.json","utf8"));
const embedded=JSON.parse(html.match(/<script type="application\/json" id="gEmbeddedArchive">([\s\S]*?)<\/script>/)[1]);
assert.deepEqual(archive.ranked,embedded.ranked,"Ranked copies diverged");
assert.deepEqual(archive.metadata,embedded.metadata,"Metadata copies diverged");
assert.deepEqual(archive.topZero,embedded.topZero,"Special-card copies diverged");
assert.ok(archive.ranked.length>0);
const ranks=archive.ranked.map(r=>r[0]),ids=archive.ranked.map(r=>String(r[4]));
assert.equal(new Set(ranks).size,ranks.length);
assert.equal(new Set(ids).size,ids.length);
assert.ok(archive.ranked.every((r,i)=>r[0]===i+1&&/^\d+$/.test(String(r[4]))));
assert.ok(archive.ranked.every(r=>!r[6]||/^[A-Za-z0-9_-]{11}$/.test(r[6])));
const markupIds=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
assert.equal(new Set(markupIds).size,markupIds.length,"Duplicate element ID");
for(const m of html.matchAll(/<script(?: id="[^"]+")?>([\s\S]*?)<\/script>/g))new vm.Script(m[1]);

const inline=html.match(/<script id="ggInlineGame">([\s\S]*?)<\/script>/)[1];
const code=inline.slice(inline.indexOf("function normalizeAnswer"),inline.indexOf("const root="));
const client=new Function(code+"\nreturn {dailyBoard,scorePool};")();
const serverText=fs.readFileSync("src/galactigillion.js","utf8");
const server=new Function(serverText.replace(/export\s*\{[^}]+\}\s*;?/g,"")+"\nreturn {dailyBoard,scorePool};")();
const winners=new Set();
for(let i=3;i<38;i++){
  const day=new Date(Date.UTC(2026,11,i)).toISOString().slice(0,10);
  const board=client.dailyBoard(archive.ranked,day),backend=server.dailyBoard(archive.ranked,day);
  assert.equal(board.length,7,"Missing question: "+day);
  assert.deepEqual(board.map(q=>q.prompt),backend.map(q=>q.prompt),"Client/server board mismatch: "+day);
  const roundWinners=[];
  for(let j=0;j<7;j++){
    const q=board[j],correct=[...client.scorePool(q.answers).values()].filter(r=>r.points===100);
    assert.equal(correct.length,1,"No unique perfect answer: "+day);
    assert.ok([...client.scorePool(q.answers).values()].every(r=>[10,30,60,85,100].includes(r.points)),"Unexpected rarity score: "+day);
    assert.deepEqual([...client.scorePool(q.answers).values()].map(r=>[r.answer,r.points]),[...server.scorePool(backend[j].answers).values()].map(r=>[r.answer,r.points]),"Client/server scores mismatch");
    roundWinners.push(correct[0].answer);
    if(i<=7)winners.add(correct[0].answer);
  }
  assert.equal(new Set(roundWinners).size,7,"Repeated jackpot: "+day);
}
assert.equal(winners.size,35,"Repeated curated jackpot");
const worker=fs.readFileSync("src/worker.js","utf8");
const dataCode=worker.slice(worker.indexOf("const topZero ="),worker.indexOf("function json("));
const odds=new Function("archive",dataCode+"\nreturn JSON.parse(oddsBody);")(archive);
assert.equal(odds.levels.length,archive.ranked.length+archive.topZero.length);
assert.ok(Math.abs(odds.probabilityTotal-1)<1e-9);
for(const [id,points] of [["top0:angelicide",20000],["top0:aeternus",125000],["top0:heliopolis",140000],["top0:tsunami",50000]]){
  assert.equal(odds.levels.find(l=>l.key===id)?.points,points,"Grandpa Demon points changed");
}
console.log("Archive consistency, 35 daily boards, client/server scores, unique IDs and gacha probability checks passed.");
