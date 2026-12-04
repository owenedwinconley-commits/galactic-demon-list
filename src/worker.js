import archive from "../public/data/demon-levels.json" with { type: "json" };
import {dailyBoard, normalizeAnswer, boardRevision} from "./galactigillion.js";
const topZero = archive.topZero;
const ranked = (archive.ranked ?? []).filter((level) => Number(level[0]) > 0);
const maxRank = Math.max(0, ...ranked.map((level) => Number(level[0]) || 0));
const topZeroMass = topZero.reduce((total, level) => total + 1 / level.denominator, 0);
const rankedBudget = 1 - topZeroMass;
const rankedWeights = ranked.map((level) => {
  const position = Number(level[0]);
  return Math.pow(2.2, maxRank > 1 ? (position - 1) / (maxRank - 1) : 0);
});
const weightTotal = rankedWeights.reduce((total, weight) => total + weight, 0);
const PACK_CAPACITY = 20;
const STARTER_BONUS_PACKS = 50;
const PACK_REFILL_MS = 5 * 60 * 1000;
const CARDS_PER_PACK = 5;
const LEADERBOARD_SIZE = 25;

function slugify(value) {
  return String(value)
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function rankedPoints(position){
  const rank=Math.max(1,Number(position)||1);
  const anchors=[[1,10000],[2,5000],[3,4500],[5,3800],[10,2500],[25,1500],[100,750],[500,150],[1000,25],[1865,1]];
  for(let i=1;i<anchors.length;i++){
    const [start,high]=anchors[i-1], [end,low]=anchors[i];
    if(rank<=end)return Math.max(1,Math.round(high*Math.pow(low/high,(rank-start)/(end-start))));
  }
  return 1;
}

function makeLevel(data, index) {
  const position = Number(data[0]);
  const id = String(data[4] ?? "");
  const name = String(data[1] ?? "Unknown level");
  return {
    key: id ? `gd:${id}` : `rank:${position}:${slugify(name)}`,
    name,
    position,
    creator: String(data[2] || archive.metadata?.[id]?.creator || ""),
    verifier: String(data[3] ?? ""),
    id,
    points: rankedPoints(position),
    probability: rankedBudget * rankedWeights[index] / weightTotal,
    oddsDenominator: Math.round(weightTotal / (rankedBudget * rankedWeights[index])),
    top0: false,
  };
}

const rankedLevels = ranked.map(makeLevel);
const zeroLevels = topZero.map((level) => ({
  key: level.key,
  name: level.name,
  position: 0,
  creator: level.creator || "",
  verifier: "",
  id: level.id || "",
  points: level.points,
  probability: 1 / level.denominator,
  oddsDenominator: level.denominator,
  top0: true,
}));
const allLevels = [...zeroLevels, ...rankedLevels];
const levelsByKey = new Map(allLevels.map((level) => [level.key, level]));
const POINTS_MODEL = "exponential-v4-full-art";
const HOLO_MULTIPLIER = 10;
const FULL_ART_MULTIPLIER=100;
function variantKey(v){return v==="full-art"?"full-art":v==="holo"?"true":"false";}
function collectionKey(c){return c.levelKey+":"+variantKey(c.isFullArt?"full-art":c.isHolo?"holo":"standard");}
function pointsForCard(level,isHolo,isFullArt=false){return level.points*(isFullArt?FULL_ART_MULTIPLIER:isHolo?HOLO_MULTIPLIER:1);}
function savedPoints(card){const level=levelsByKey.get(card.levelKey);return level?pointsForCard(level,card.isHolo,card.isFullArt):Number(card.points||0);}
const pointsByKeyJson = JSON.stringify(Object.fromEntries(allLevels.map(level=>[level.key,level.points])));

function refreshPointValues(state){
  if(state.pointsModel===POINTS_MODEL)return;
  let total=0;
  for(const card of Object.values(state.cards||{})){
    card.points=savedPoints(card);
    total+=card.points*Number(card.copies??1);
  }
  for(const card of state.recentPulls||[])card.points=savedPoints(card);
  state.totalPoints=total;
  state.pointsModel=POINTS_MODEL;
}

// The odds payload depends only on the static archive, so build it once instead of on every request.
const oddsLevels = allLevels.map((level) => ({
  key: level.key,
  name: level.name,
  position: level.position,
  points: level.points,
  top0: level.top0,
  probability: level.probability,
  oddsDenominator: level.oddsDenominator,
}));
const oddsData = {
  levels: oddsLevels,
  rankedCount: rankedLevels.length,
  top0Probability: topZeroMass,
  rankedProbability: rankedBudget,
  probabilityTotal: oddsLevels.reduce((total, level) => total + level.probability, 0),
  holoProbability: 0.1,
  fullArtProbability:0,
  fullArtMultiplier:100,
  crafting:{standardToHolo:3,holoToFullArt:3},
};
const oddsBody=JSON.stringify(oddsData);
const compactOddsBody=JSON.stringify({...oddsData,levels:oddsLevels.map(({key,probability})=>({key,probability}))});
const oddsHeaders = {
  "Content-Type": "application/json",
  "Cache-Control": "public, max-age=300",
};

function json(body, status = 200, headers = {}) {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store", ...headers },
  });
}

function displayNameOf(user) {
  const meta = user.user_metadata ?? {};
  const name = String(meta.full_name ?? meta.name ?? "").replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 32);
  return name || "Anonymous pilot";
}

function randomUnit() { return crypto.getRandomValues(new Uint32Array(1))[0] / 0x100000000; }
function selectLevel() {
  let needle = randomUnit();
  for (const level of zeroLevels) {
    if (needle < level.probability) return level;
    needle -= level.probability;
  }
  for (const level of rankedLevels) {
    if (needle < level.probability) return level;
    needle -= level.probability;
  }
  return rankedLevels.at(-1) ?? zeroLevels.at(-1);
}

function rarityFor(level){const p=Number(level.position);return level.top0||p===0?"Grandpa Demon":p===1?"Mythic":p<=5?"Legendary":p<=25?"Epic":p<=100?"Rare":p<=500?"Uncommon":"Common";}

function cardRarity(level, isHolo, isFullArt=false) {
  if(isFullArt)return {rarity:rarityFor(level),cardOddsDenominator:0,craftOnly:true};
  const probability = level.probability * (isHolo ? 0.1 : 0.9);
  const cardOddsDenominator = Math.round(1 / probability);
  const rarity = rarityFor(level);
  return { rarity, cardOddsDenominator };
}

function decorateSavedCard(card) {
  const level = levelsByKey.get(card.levelKey);
  return {
    ...card,
    points: savedPoints(card),
    copies: Number(card.copies ?? 1),
    top0: Number(card.position) === 0,
    isFullArt:card.isFullArt===true,
    ...(level ? cardRarity(level, card.isHolo,card.isFullArt) : { rarity: "Common", cardOddsDenominator: 0 }),
  };
}


const settings = env => ({ url: env.SUPABASE_URL || '', key: env.SUPABASE_PUBLISHABLE_KEY || '', google: env.GOOGLE_ENABLED === 'true' });
async function identity(request, env) {
  const {url,key} = settings(env);
  const token = request.headers.get('Authorization');
  if (!token || !/^Bearer [^\s]+$/.test(token)) return null;
  if (!url || !key) throw new Error('Authentication not configured');
  const r = await fetch(new URL('/auth/v1/user',url), {headers:{apikey:key,Authorization:token}, signal:AbortSignal.timeout(8000)});
  if (r.status === 401 || r.status === 403) return null;
  if (!r.ok) throw new Error('Authentication service unavailable');
  const user = await r.json();
  return typeof user.id === 'string' && user.email_confirmed_at ? user : null;
}
function newState(now) {return {packs:PACK_CAPACITY+STARTER_BONUS_PACKS,lastRefillAt:now,cards:{},clearedKeys:[],recentPulls:[],totalPoints:0,totalPulls:0,pointsModel:POINTS_MODEL};}
function refresh(s, now) {
  if(s.packs>=PACK_CAPACITY) { s.lastRefillAt=now; return; }
  const intervals=Math.max(0,Math.floor((now-s.lastRefillAt)/PACK_REFILL_MS));
  if(intervals) {s.packs=Math.min(PACK_CAPACITY,s.packs+intervals); s.lastRefillAt=s.packs===PACK_CAPACITY?now:s.lastRefillAt+intervals*PACK_REFILL_MS;}
}
function wallet(s) {return {packBalance:s.packs,packCapacity:PACK_CAPACITY,nextPackAt:s.packs>=PACK_CAPACITY?null:new Date(s.lastRefillAt+PACK_REFILL_MS).toISOString()};}
function view(s) {return {cards:Object.values(s.cards).map(decorateSavedCard),clearedKeys:s.clearedKeys,recentPulls:s.recentPulls.map(decorateSavedCard),totalPoints:s.totalPoints,totalPulls:s.totalPulls,totalPacks:Math.floor(s.totalPulls/CARDS_PER_PACK),...wallet(s)};}
// Atomic compare-and-swap: every change updates the wallet, cards, history and score together.
async function mutate(db,user,operation) {
  for(let attempt=0;attempt<8;attempt++) {
    const now=Date.now();
    const row=await db.prepare('SELECT state, version FROM players WHERE user_id=?').bind(user.id).first();
    const s=row?JSON.parse(row.state):newState(now);
    refresh(s,now);
    refreshPointValues(s);
    const result=operation(s,now);
    const values=[JSON.stringify(s),s.totalPoints,s.totalPulls,displayNameOf(user)];
    const q=row?db.prepare('UPDATE players SET state=?,points=?,pulls=?,display_name=?,version=version+1 WHERE user_id=? AND version=?').bind(...values,user.id,row.version):db.prepare('INSERT INTO players (state,points,pulls,display_name,user_id,version) VALUES (?,?,?,?,?,1) ON CONFLICT(user_id) DO NOTHING').bind(...values,user.id);
    const write=await q.run();
    if(write.meta.changes===1) return result;
  }
  return json({error:'Collection busy. Please try again.'},409);
}

const TRADE_TTL = 7*24*60*60*1000;
async function ensureTrades(db){
  await db.prepare(`CREATE TABLE IF NOT EXISTS card_trades (
    id TEXT PRIMARY KEY, sender TEXT NOT NULL REFERENCES players(user_id) ON DELETE CASCADE,
    recipient TEXT NOT NULL REFERENCES players(user_id) ON DELETE CASCADE,
    offered TEXT NOT NULL, requested TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending', created INTEGER NOT NULL, expires INTEGER NOT NULL,
    accept_token TEXT, CHECK(sender<>recipient)
  )`).run();
  await db.prepare("CREATE INDEX IF NOT EXISTS card_trades_sender ON card_trades(sender, created DESC)").run();
  await db.prepare("CREATE INDEX IF NOT EXISTS card_trades_recipient ON card_trades(recipient, created DESC)").run();
}
function tradeCard(state,key){
  if(typeof key!=="string"||key.length>180||!Object.hasOwn(state.cards||{},key))return null;
  const card=state.cards[key];
  if(!card||!Number.isSafeInteger(Number(card.copies))||Number(card.copies)<1||!levelsByKey.has(card.levelKey))return null;
  if(key!==collectionKey(card))return null;
  return card;
}
function tradeCardSummary(key){
  if(typeof key!=="string")return null;
  const split=key.lastIndexOf(":"),level=levelsByKey.get(key.slice(0,split)),variant=key.slice(split+1);
  if(!level||!["true","false","full-art"].includes(variant))return null;
  const isHolo=variant==="true",isFullArt=variant==="full-art";
  return {key,levelKey:level.key,levelName:level.name,position:level.position,isHolo,isFullArt,points:pointsForCard(level,isHolo,isFullArt),...cardRarity(level,isHolo,isFullArt)};
}
function craftCard(s,levelKey,from,now){
  const level=levelsByKey.get(levelKey);
  if(!level||!["standard","holo"].includes(from))return null;
  const sourceKey=levelKey+":"+variantKey(from),source=tradeCard(s,sourceKey);
  if(!source||Number(source.copies)<3)return null;
  const isFullArt=from==="holo",isHolo=!isFullArt;
  const card={levelKey:level.key,levelName:level.name,position:level.position,isHolo,isFullArt,points:pointsForCard(level,isHolo,isFullArt),createdAt:new Date(now).toISOString(),crafted:true};
  const key=collectionKey(card),remaining=Number(source.copies)-3;
  if(!remaining)delete s.cards[sourceKey];else source.copies=remaining;
  s.cards[key]={...card,copies:Number(s.cards[key]?.copies||0)+1};
  s.totalPoints+=card.points-3*savedPoints(source);
  return decorateSavedCard(s.cards[key]);
}
function swapOne(sender,recipient,offered,requested){
  const a=tradeCard(sender,offered),b=tradeCard(recipient,requested);
  if(!a||!b||offered===requested)return false;
  function move(from,to,key,card){
    const next={...card,points:savedPoints(card),copies:1};
    if(Number(from.cards[key].copies)===1)delete from.cards[key];
    else from.cards[key].copies=Number(from.cards[key].copies)-1;
    next.copies=Number(to.cards[key]?.copies||0)+1;
    to.cards[key]=next;
    from.totalPoints-=savedPoints(card);
    to.totalPoints+=savedPoints(card);
  }
  move(sender,recipient,offered,a);
  move(recipient,sender,requested,b);
  return true;
}
async function playerRow(db,id){return db.prepare("SELECT user_id,display_name,state,version FROM players WHERE user_id=?").bind(id).first();}
function cardList(state){
  return Object.entries(state.cards||{}).filter(([key])=>tradeCard(state,key)).map(([key,card])=>({...decorateSavedCard(card),tradeKey:key})).sort((a,b)=>b.points-a.points||b.cardOddsDenominator-a.cardOddsDenominator);
}
async function handleTrades(request,env,user,url){
  const db=env.DB,path=url.pathname,method=request.method;
  await ensureTrades(db);
  const now=Date.now();
  if(method==="GET"&&path==="/api/trades/players"){
    const query=(url.searchParams.get("q")||"").trim().slice(0,32);
    if(!query)return json({players:[]});
    const {results}=await db.prepare("SELECT user_id,display_name FROM players WHERE user_id<>? AND pulls>0 AND instr(lower(display_name),lower(?))>0 ORDER BY display_name,user_id LIMIT 30").bind(user.id,query).all();
    return json({players:results.map(p=>({id:p.user_id,name:p.display_name}))});
  }
  if(method==="GET"&&path==="/api/trades/cards"){
    const target=url.searchParams.get("player");
    if(!target||target===user.id)return json({error:"Choose another player."},400);
    const row=await playerRow(db,target);
    if(!row)return json({error:"Player not found."},404);
    return json({name:row.display_name,cards:cardList(JSON.parse(row.state))});
  }
  if(method==="GET"&&path==="/api/trades"){
    const {results}=await db.prepare(`SELECT t.*,a.display_name AS sender_name,b.display_name AS recipient_name FROM card_trades t JOIN players a ON a.user_id=t.sender JOIN players b ON b.user_id=t.recipient WHERE t.sender=? OR t.recipient=? ORDER BY (t.status='pending' AND t.expires>?) DESC,t.created DESC LIMIT 100`).bind(user.id,user.id,now).all();
    return json({trades:results.map(t=>({id:t.id,direction:t.sender===user.id?"outgoing":"incoming",player:t.sender===user.id?t.recipient_name:t.sender_name,offered:tradeCardSummary(t.offered),requested:tradeCardSummary(t.requested),status:t.status==="pending"&&t.expires<=now?"expired":t.status,created:t.created,expires:t.expires}))});
  }
  if(method==="POST"&&path==="/api/trades"){
    const body=await request.json().catch(()=>null);
    if(!body||typeof body.recipient!=="string"||body.recipient===user.id||typeof body.offered!=="string"||typeof body.requested!=="string"||body.offered===body.requested)return json({error:"Choose another player and two different card variants."},400);
    const [sender,recipient]=await Promise.all([playerRow(db,user.id),playerRow(db,body.recipient)]);
    if(!sender||!recipient||!tradeCard(JSON.parse(sender.state),body.offered)||!tradeCard(JSON.parse(recipient.state),body.requested))return json({error:"One of the cards is no longer available."},409);
    const id=crypto.randomUUID();
    const result=await db.prepare(`INSERT INTO card_trades(id,sender,recipient,offered,requested,status,created,expires)
      SELECT ?,?,?,?,?,'pending',?,? WHERE (SELECT COUNT(*) FROM card_trades WHERE sender=? AND status='pending' AND expires>?)<25
      AND EXISTS(SELECT 1 FROM players WHERE user_id=? AND version=?) AND EXISTS(SELECT 1 FROM players WHERE user_id=? AND version=?)`).bind(id,user.id,recipient.user_id,body.offered,body.requested,now,now+TRADE_TTL,user.id,now,user.id,sender.version,recipient.user_id,recipient.version).run();
    if(!result.meta.changes)return json({error:"Too many pending offers, or a collection changed. Refresh and try again."},409);
    return json({id},201);
  }
  const match=path.match(/^\/api\/trades\/([a-f0-9-]{36})$/);
  if(method==="POST"&&match){
    const body=await request.json().catch(()=>null),id=match[1],action=body?.action;
    if(!["accept","decline","cancel"].includes(action))return json({error:"Invalid trade action."},400);
    const trade=await db.prepare("SELECT * FROM card_trades WHERE id=? AND (sender=? OR recipient=?)").bind(id,user.id,user.id).first();
    if(!trade)return json({error:"Trade not found."},404);
    if((action==="cancel"?trade.sender:trade.recipient)!==user.id)return json({error:"You cannot perform this action."},403);
    if(trade.status!=="pending"||trade.expires<=now)return json({error:"This offer is no longer pending."},409);
    if(action!=="accept"){
      const status=action==="cancel"?"cancelled":"declined";
      const result=await db.prepare("UPDATE card_trades SET status=? WHERE id=? AND status='pending' AND expires>?").bind(status,id,now).run();
      return result.meta.changes?json({status}):json({error:"Offer already changed."},409);
    }
    const [sender,recipient]=await Promise.all([playerRow(db,trade.sender),playerRow(db,trade.recipient)]);
    if(!sender||!recipient)return json({error:"Player no longer available."},409);
    const a=JSON.parse(sender.state),b=JSON.parse(recipient.state);
    refreshPointValues(a);refreshPointValues(b);
    if(!swapOne(a,b,trade.offered,trade.requested))return json({error:"A card is no longer owned. Decline or cancel this offer."},409);
    const token=crypto.randomUUID();
    // D1 batch is atomic. Claim the trade only if both player versions still match;
    // both subsequent writes are gated by this unique claim token.
    const result=await db.batch([
      db.prepare(`UPDATE card_trades SET status='accepted',accept_token=? WHERE id=? AND recipient=? AND status='pending' AND expires>? AND EXISTS(SELECT 1 FROM players WHERE user_id=? AND version=?) AND EXISTS(SELECT 1 FROM players WHERE user_id=? AND version=?)`).bind(token,id,user.id,Date.now(),sender.user_id,sender.version,recipient.user_id,recipient.version),
      db.prepare("UPDATE players SET state=?,points=?,version=version+1 WHERE user_id=? AND version=? AND EXISTS(SELECT 1 FROM card_trades WHERE id=? AND accept_token=?)").bind(JSON.stringify(a),a.totalPoints,sender.user_id,sender.version,id,token),
      db.prepare("UPDATE players SET state=?,points=?,version=version+1 WHERE user_id=? AND version=? AND EXISTS(SELECT 1 FROM card_trades WHERE id=? AND accept_token=?)").bind(JSON.stringify(b),b.totalPoints,recipient.user_id,recipient.version,id,token)
    ]);
    return result.every(r=>r.meta.changes===1)?json({status:"accepted"}):json({error:"The offer or collection changed. Refresh and try again."},409);
  }
  return json({error:"Trade route not found."},404);
}


async function handleGalactigillionCensus(request,env,user){
  const body=await request.json().catch(()=>null);
  const day=new Date(Date.now()-3*60*60*1000).toISOString().slice(0,10);
  if(!body||body.day!==day||body.revision!==boardRevision(day)||!Array.isArray(body.answers)||body.answers.length!==7)return json({error:"Only the current completed daily board can be contributed."},400);
  const board=dailyBoard(archive.ranked,day);
  if(board.length!==7)return json({error:"Daily board unavailable."},503);
  const answers=[];
  for(let i=0;i<7;i++){
    const raw=body.answers[i];
    if(raw===null||raw===""){answers.push(null);continue;}
    if(typeof raw!=="string"||raw.length>120)return json({error:"Invalid census answer."},400);
    const key=normalizeAnswer(raw),match=board[i].answers.find(a=>normalizeAnswer(a.name)===key);
    if(!match)return json({error:"An answer does not belong to the current question."},400);
    answers.push(normalizeAnswer(match.name));
  }
  const hash=await crypto.subtle.digest("SHA-256",new TextEncoder().encode("galactigillion-census-v1:"+user.id));
  const voter=Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,"0")).join("");
  const db=env.DB;
  await db.prepare(`CREATE TABLE IF NOT EXISTS gg_census_runs (
    day TEXT NOT NULL, revision INTEGER NOT NULL, voter TEXT NOT NULL,
    answers TEXT NOT NULL, PRIMARY KEY(day,revision,voter)
  )`).run();
  await db.prepare("INSERT INTO gg_census_runs(day,revision,voter,answers) VALUES (?,?,?,?) ON CONFLICT(day,revision,voter) DO NOTHING").bind(day,boardRevision(day),voter,JSON.stringify(answers)).run();
  const total=await db.prepare("SELECT COUNT(*) AS n FROM gg_census_runs WHERE day=? AND revision=?").bind(day,boardRevision(day)).first();
  const participants=Number(total?.n||0);
  if(participants<10)return json({participants,minimum:10,rounds:[]});
  const {results}=await db.prepare(`SELECT CAST(a.key AS INTEGER) AS round,a.value AS answer,COUNT(*) AS n FROM gg_census_runs r,json_each(r.answers) a WHERE r.day=? AND r.revision=? AND a.type='text' GROUP BY a.key,a.value`).bind(day,boardRevision(day)).all();
  const rounds=Array.from({length:7},()=>({total:0,answers:[]}));
  for(const r of results){const round=rounds[r.round];if(!round)continue;round.total+=Number(r.n);round.answers.push({key:r.answer,count:Number(r.n)});}
  // Suppress small samples per round; no individual identifiers or raw responses are returned.
  return json({participants,minimum:10,rounds:rounds.map(r=>r.total>=10?r:{total:r.total,answers:[]})});
}


const metadataById=new Map(archive.ranked.map(row=>[String(row[4]),row]));
const liveMetadataPending=new Map();
const sourceName=value=>String(value||"").normalize("NFKD").toLowerCase().replace(/[^\p{L}\p{N}]/gu,"");
function sourceVideo(value){
  const m=String(value||"").match(/(?:https:\/\/(?:www\.)?youtube\.com\/watch\?[^#]*?\bv=|https:\/\/youtu\.be\/)([A-Za-z0-9_-]{11})(?:[^A-Za-z0-9_-]|$)/);
  return m?.[1]||null;
}
async function fetchSourceJson(url){
  const response=await fetch(url,{headers:{Accept:"application/json"},signal:AbortSignal.timeout(6500),redirect:"error"});
  if(response.status===404)return null;
  if(!response.ok)throw Error("Metadata source unavailable");
  return response.json();
}
async function fetchLevelSource(id,row){
  const base="https://api.aredl.net/v2/api/aredl/levels/"+id;
  const detail=await fetchSourceJson(base);
  if(!detail||String(detail.level_id)!==id||sourceName(detail.name)!==sourceName(row[1]))return {error:"No exact matching AREDL level was found.",status:404};
  const credits=await fetchSourceJson(base+"/creators").catch(()=>null);
  const creators=Array.isArray(credits)?[...new Set(credits.map(p=>String(p?.global_name||"").trim().slice(0,100)).filter(Boolean))].slice(0,100):[];
  const verification=(Array.isArray(detail.verifications)?detail.verifications:[]).find(v=>!v.hide_video&&sourceVideo(v.video_url));
  return {status:200,levelId:id,name:String(detail.name),creators,publisher:String(detail.publisher?.global_name||"").slice(0,100),verifier:String(verification?.submitted_by?.global_name||"").slice(0,100),video:sourceVideo(verification?.video_url),source:"https://aredl.net/list/"+id,checkedAt:new Date().toISOString()};
}
async function handleLevelSource(url){
  const id=url.searchParams.get("id")||"",row=metadataById.get(id);
  if(!/^\d{1,12}$/.test(id)||!row)return json({error:"Unknown ranked level."},404);
  // Only known archive IDs can be looked up. Never forward arbitrary URLs or user credentials.
  const key=new Request(url.origin+"/api/level-source?id="+id);
  const cache=globalThis.caches?.default;
  if(cache){try{const hit=await cache.match(key);if(hit)return hit;}catch{}}
  if(!liveMetadataPending.has(id)){
    if(liveMetadataPending.size>=8)return json({error:"Metadata scanner is busy. Try again shortly."},503);
    liveMetadataPending.set(id,fetchLevelSource(id,row).finally(()=>liveMetadataPending.delete(id)));
  }
  try{
    const result=await liveMetadataPending.get(id),{status,...body}=result;
    const response=Response.json(body,{status,headers:{"Cache-Control":status===200?"public, max-age=86400":"public, max-age=900","X-Content-Type-Options":"nosniff"}});
    if(cache)try{await cache.put(key,response.clone());}catch{}
    return response;
  }catch{return json({error:"The external level source is unavailable. Existing archive data has not been changed."},503);}
}

async function handle(request,env) {
  const url=new URL(request.url), path=url.pathname, method=request.method;
  if(!path.startsWith('/api/')) {
    if(['/login','/signup','/gacha','/galactigillion'].includes(path.replace(/\/+$/, ''))) {
      const page = new URL('/', url);
      page.search = url.search;
      const response=await env.ASSETS.fetch(new Request(page, request));
      if(path.replace(/\/+$/, '')==='/galactigillion'){const headers=new Headers(response.headers);headers.set('Cache-Control','no-store, max-age=0');return new Response(response.body,{status:response.status,statusText:response.statusText,headers});}
      return response;
    }
    return env.ASSETS.fetch(request);
  }
  if(method==='POST' && request.headers.get('Origin')!==url.origin) return json({error:'Request origin rejected.'},403);
  if(method==='GET' && path==='/api/galactigillion/version'){const day=new Date(Date.now()-3*60*60*1000).toISOString().slice(0,10);return json({day,revision:boardRevision(day)});}
  if(method==='GET' && path==='/api/config') return json(settings(env));
  if(method==='GET' && path==='/api/level-source') return handleLevelSource(url);
  if(method==='GET' && path==='/api/gacha/odds') return new Response(url.searchParams.get('compact')==='1'?compactOddsBody:oddsBody,{headers:oddsHeaders});
  if(!env.DB) return json({error:'Game database is not configured yet.'},503);
  if(method==='GET' && path==='/api/leaderboard') {
    const {results}=await env.DB.prepare(`SELECT display_name, pulls,
      CASE WHEN json_extract(state,'$.pointsModel') = ? THEN points
      ELSE COALESCE((SELECT SUM(COALESCE(json_extract(?, '$."' || json_extract(c.value,'$.levelKey') || '"') * CASE WHEN json_extract(c.value,'$.isFullArt')=1 THEN 100 WHEN json_extract(c.value,'$.isHolo')=1 THEN 10 ELSE 1 END,json_extract(c.value,'$.points'),0) * COALESCE(json_extract(c.value,'$.copies'),1)) FROM json_each(players.state,'$.cards') AS c),0)
      END AS current_points
       , COALESCE((SELECT SUM(COALESCE(json_extract(c.value,'$.copies'),1)) FROM json_each(players.state,'$.cards') AS c),0) AS current_cards
      FROM players WHERE pulls>0 AND lower(trim(COALESCE(display_name,''))) <> CAST(X'6f77656e20636f6e6c6579' AS TEXT) ORDER BY current_points DESC,user_id ASC LIMIT 25`).bind(POINTS_MODEL,pointsByKeyJson).all();
    return json({players:results.map((r,i)=>({rank:i+1,name:r.display_name,points:r.current_points,cards:r.current_cards}))});
  }
  const user=await identity(request,env);
  if(!user) return json({error:'Sign in to use your saved collection.'},401);
  if(method==='POST'&&path==='/api/galactigillion/census') return handleGalactigillionCensus(request,env,user);
  if(path==='/api/trades'||path.startsWith('/api/trades/')) return handleTrades(request,env,user,url);
  if(method==='GET' && path==='/api/collection') {
    // A read of an existing wallet must not bump its version and invalidate an in-flight trade.
    // The same refill and point calculations are applied again on every actual write.
    const row=await env.DB.prepare('SELECT state FROM players WHERE user_id=?').bind(user.id).first();
    if(!row)return mutate(env.DB,user,s=>json(view(s)));
    const state=JSON.parse(row.state);refresh(state,Date.now());refreshPointValues(state);return json(view(state));
  }
  if(method==='POST' && path==='/api/gacha/craft') {
    const body=await request.json().catch(()=>null);
    if(!body||typeof body.levelKey!=="string"||!levelsByKey.has(body.levelKey)||!["standard","holo"].includes(body.from))return json({error:"Choose a valid recipe."},400);
    return mutate(env.DB,user,(s,now)=>{
      const card=craftCard(s,body.levelKey,body.from,now);
      if(!card)return json({error:"You need three matching cards of that variant."},409);
      return json({card,collection:view(s)},201);
    });
  }
  if(method==='POST' && path==='/api/gacha/draw') {
    const body=await request.json().catch(()=>null);
    if(!body || (body.all!==true && body.count!==1)) return json({error:'Open one pack or all stored packs.'},400);
    return mutate(env.DB,user,(s,now)=>{
      const packsOpened=body.all===true?s.packs:Math.min(s.packs,1);
      if(!packsOpened) return json({error:'No packs are ready yet.',...wallet(s)},409);
      s.packs-=packsOpened;
      const draws=[];
      for(let i=0;i<packsOpened*CARDS_PER_PACK;i++) {
        const level=selectLevel(),isHolo=randomUnit()<0.1;
        const odds=cardRarity(level,isHolo),points=pointsForCard(level,isHolo);
        const card={levelKey:level.key,levelName:level.name,position:level.position,isHolo,points,createdAt:new Date(now).toISOString()};
        const k=level.key+':'+isHolo;
        s.cards[k]={...card,copies:(s.cards[k]?.copies||0)+1};
        s.recentPulls.unshift(card);
        s.totalPoints+=points; s.totalPulls++;
        draws.push({key:level.key,name:level.name,position:level.position,points,isHolo,top0:level.top0,oddsDenominator:level.oddsDenominator,...odds});
      }
      s.recentPulls=s.recentPulls.slice(0,20);
      return json({draws,packsOpened,...wallet(s)},201);
    });
  }
  if(method==='POST' && path==='/api/progress') {
    const body=await request.json().catch(()=>null);
    if(!levelsByKey.has(body?.levelKey)||typeof body?.cleared!=='boolean') return json({error:'Invalid level progress.'},400);
    return mutate(env.DB,user,s=>{const keys=new Set(s.clearedKeys);if(body.cleared)keys.add(body.levelKey);else keys.delete(body.levelKey);s.clearedKeys=[...keys];return json({levelKey:body.levelKey,cleared:body.cleared});});
  }
  return json({error:'Not found.'},404);
}
export default {async fetch(request,env){try{return await handle(request,env);}catch(error){console.error('Request failed',error.message);return json({error:'Service unavailable. Try again later.'},503);}}};
