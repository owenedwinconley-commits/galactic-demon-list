function normalizeAnswer(s){return String(s??"").normalize("NFKD").replace(/\p{M}/gu,"").toLowerCase().replace(/[^\p{L}\p{N}]/gu,"");}
function buildQuestionPools(rows){
  const levels=rows.filter(r=>Number(r[0])>0&&normalizeAnswer(r[1])).map(r=>({rank:Number(r[0]),name:String(r[1]),creator:String(r[2]||""),verifier:String(r[3]||""),seconds:Number(r[5])||0,id:Number(r[4])||0}));
  legacyRecognitionModel(levels);
  for(const l of levels)l.poolRecognition=l.recognition;
  recognitionModel(levels);
  const pools={rank:[],initial:[],ending:[],word:[],theme:[],structure:[],duration:[],creator:[],verifier:[],connection:[]};
  function add(family,prompt,filter){
    const matches=new Map();
    for(const l of levels.filter(filter).sort((a,b)=>a.rank-b.rank)){
      const key=normalizeAnswer(l.name);if(!matches.has(key))matches.set(key,l);
    }
    const answers=[...matches.values()];
    if(answers.length<12)return;
    const familiar=answers.filter(l=>l.poolRecognition>=.55).length;
    const obscure=answers.reduce((n,l)=>Math.min(n,l.poolRecognition),1);
    if(familiar>=2&&obscure<=.30&&answers.some(l=>l.poolRecognition>=.70))pools[family].push({prompt,answers,family});
  }
  for(const n of [300,500,750,1000,1500])add("rank",`Name any demon in the top ${n} of our list.`,l=>l.rank<=n);
  for(const n of [50,100,150,250,500,750,1000])add("rank",`Name a ranked demon outside the top ${n}.`,l=>l.rank>n);
  for(const c of "ABCDEFGHIJKLMNOPQRSTUVWXYZ"){
    add("initial",`Name a ranked demon beginning with ${c}.`,l=>l.name.trim().toUpperCase().startsWith(c));
    add("ending",`Name a ranked demon ending with ${c}.`,l=>l.name.trim().toUpperCase().endsWith(c));
  }
  for(const word of ["blood","wave","space","hell","fire","dark","light","night","black","red","blue","time","world","death","the","fall","end","sky","dream","void","storm","silent","moon","sun","star","club","step","sonic","cat","demon","extreme"]){
    add("word",`Name a ranked demon with "${word}" anywhere in its name.`,l=>l.name.toLowerCase().includes(word));
  }
  const themes=[
    ["blood, death or hell",["blood","death","hell"]],
    ["space, star, moon or sun",["space","star","moon","sun"]],
    ["fire, flame or heat",["fire","flame","heat"]],
    ["water, wave or ocean",["water","wave","ocean"]],
    ["dark, night or shadow",["dark","night","shadow"]],
    ["light, bright or glow",["light","bright","glow"]],
    ["red, blue, black or white",["red","blue","black","white"]],
    ["dream, sleep or nightmare",["dream","sleep","nightmare"]],
    ["sky, cloud or air",["sky","cloud","air"]],
    ["world, earth or planet",["world","earth","planet"]],
    ["time, clock or hour",["time","clock","hour"]],
    ["fall, up or down",["fall","up","down"]],
    ["storm, wind or rain",["storm","wind","rain"]],
    ["sonic, sound or music",["sonic","sound","music"]]
  ];
  for(const [label,words] of themes)add("theme",`Name a ranked demon whose name contains any of these: ${label}.`,l=>words.some(w=>l.name.toLowerCase().includes(w)));
  add("structure","Name a ranked demon with a one-word name.",l=>l.name.trim().split(/\s+/).length===1);
  add("structure","Name a ranked demon with two or more words in its name.",l=>l.name.trim().split(/\s+/).length>=2);
  add("structure","Name a ranked demon with a number in its name.",l=>/\d/.test(l.name));
  add("structure","Name a ranked demon with no numbers in its name.",l=>!/\d/.test(l.name));
  add("structure","Name a ranked demon with a name of seven letters or fewer (ignore spaces and punctuation).",l=>Array.from(normalizeAnswer(l.name)).length<=7&&!/\d/.test(l.name));
  add("structure","Name a ranked demon with a name of at least ten letters (ignore spaces and punctuation).",l=>Array.from(normalizeAnswer(l.name)).length>=10&&!/\d/.test(l.name));
  add("structure","Name a ranked demon with the same first and last letter.",l=>{const n=normalizeAnswer(l.name);return n.length>1&&/^\p{L}$/u.test(n[0])&&n[0]===n.at(-1);});
  for(const [lo,hi,label] of [[1,119,"under two minutes"],[120,Infinity,"at least two minutes"],[1,89,"under 90 seconds"],[90,Infinity,"at least 90 seconds"],[60,180,"between one and three minutes"],[1,179,"under three minutes"],[180,Infinity,"at least three minutes"],[60,119,"between one minute and 1:59"],[120,239,"between two minutes and 3:59"]]){
    add("duration",`Name a ranked demon with a listed length ${label}.`,l=>l.seconds>=lo&&l.seconds<=hi);
  }
  const creatorNames=l=>l.creator.split(/\s*(?:,|&|;|\band\b)\s*/i).map(s=>s.trim()).filter(s=>s&&!/^more$/i.test(s));
  const names=new Map();
  for(const l of levels)for(const name of creatorNames(l))if(name.length<=35)names.set(name.toLowerCase(),name);
  for(const name of [...names.values()].sort())add("creator",`Name a ranked demon with ${name} listed as a creator or co-creator.`,l=>creatorNames(l).some(n=>n.toLowerCase()===name.toLowerCase()));
  const verifiers=[...new Set(levels.map(l=>l.verifier.trim()).filter(Boolean))].sort();
  for(const name of verifiers)add("verifier",`Name a ranked demon with ${name} as its listed verifier.`,l=>l.verifier.toLowerCase()===name.toLowerCase());
  for(const famous of levels.filter(l=>l.poolRecognition>=.85&&l.verifier)){
    add("connection",`Name a different ranked demon with the same listed verifier as ${famous.name}.`,l=>normalizeAnswer(l.name)!==normalizeAnswer(famous.name)&&l.verifier.toLowerCase()===famous.verifier.toLowerCase());
  }
  return pools;
}
function selectDailyQuestions(pools,day){
  const dayIndex=Math.floor(Date.parse(day+"T00:00:00Z")/86400000);
  const mod=(n,m)=>((n%m)+m)%m;
  const groups=[["rank"],["initial","ending"],["word","theme"],["structure"],["duration"],["creator","verifier","connection"]];
  const taken=new Set(),questions=[];
  function take(family,slot){
    const pool=pools[family];if(!pool?.length||taken.has(family))return;
    const offset=family.split("").reduce((n,c)=>n+c.charCodeAt(0),0);
    questions.push(pool[mod(dayIndex+offset+slot*3,pool.length)]);taken.add(family);
  }
  for(let i=0;i<groups.length;i++){
    const group=groups[i].filter(k=>pools[k].length);if(group.length)take(group[mod(dayIndex+i,group.length)],i);
  }
  const remaining=Object.keys(pools).filter(k=>pools[k].length&&!taken.has(k));
  for(let i=0;questions.length<7&&i<remaining.length;i++)take(remaining[mod(dayIndex+i,remaining.length)],6+i);
  return questions;
}
const CURATED_BOARDS={"2026-12-03":["Name any demon in the top 500 of our list.","Name a ranked demon beginning with M.","Name a ranked demon whose name contains any of these: blood, death or hell.","Name a ranked demon with a name of seven letters or fewer (ignore spaces and punctuation).","Name a ranked demon with a listed length at least 90 seconds.","Name a ranked demon with Technical as its listed verifier.","Name a ranked demon whose name contains any of these: sky, cloud or air."],"2026-12-04":["Name a ranked demon outside the top 100.","Name a ranked demon beginning with S.","Name a ranked demon whose name contains any of these: space, star, moon or sun.","Name a ranked demon with a one-word name.","Name a ranked demon with a listed length under 90 seconds.","Name a ranked demon with Zeronium as its listed verifier.","Name a ranked demon ending with D."],"2026-12-05":["Name any demon in the top 1000 of our list.","Name a ranked demon beginning with A.","Name a ranked demon with \"hell\" anywhere in its name.","Name a ranked demon with two or more words in its name.","Name a ranked demon with a listed length at least three minutes.","Name a ranked demon ending with N.","Name a ranked demon whose name contains any of these: water, wave or ocean."],"2026-12-06":["Name a ranked demon outside the top 250.","Name a ranked demon beginning with C.","Name a ranked demon whose name contains any of these: fire, flame or heat.","Name a ranked demon with a name of seven letters or fewer (ignore spaces and punctuation).","Name a ranked demon with a listed length between one and three minutes.","Name a ranked demon with LordVadercraft as its listed verifier.","Name a ranked demon ending with R."],"2026-12-07":["Name any demon in the top 1500 of our list.","Name a ranked demon beginning with T.","Name a ranked demon with \"end\" anywhere in its name.","Name a ranked demon with the same first and last letter.","Name a ranked demon with a listed length between two minutes and 3:59.","Name a ranked demon ending with Y.","Name a ranked demon whose name contains any of these: dark, night or shadow."],"2026-12-08":["Name a ranked demon outside the top 1000.","Name a ranked demon beginning with D.","Name a ranked demon with \"the\" anywhere in its name.","Name a ranked demon with a number in its name.","Name a ranked demon with a listed length at least two minutes.","Name a ranked demon with Dorami as its listed verifier.","Name a ranked demon beginning with P."],"2026-12-09":["Name a ranked demon outside the top 750.","Name a ranked demon ending with A.","Name a ranked demon whose name contains any of these: fall, up or down.","Name a ranked demon with a name of at least ten letters (ignore spaces and punctuation).","Name a ranked demon with a listed length between one minute and 1:59.","Name a ranked demon with skzyl as its listed verifier.","Name a ranked demon beginning with E."],"2026-12-10":["Name a ranked demon outside the top 500.","Name a ranked demon beginning with F.","Name a ranked demon whose name contains any of these: red, blue, black or white.","Name a ranked demon with no numbers in its name.","Name a ranked demon with a listed length under two minutes.","Name a ranked demon with Technical as its listed verifier.","Name a ranked demon ending with T."],"2026-12-11":["Name a ranked demon outside the top 150.","Name a ranked demon beginning with B.","Name a ranked demon with \"cat\" anywhere in its name.","Name a ranked demon with a one-word name.","Name a ranked demon with a listed length under three minutes.","Name a ranked demon with Zeronium as its listed verifier.","Name a ranked demon ending with M."],"2026-12-12":["Name a ranked demon outside the top 50.","Name a ranked demon ending with L.","Name a ranked demon whose name contains any of these: sonic, sound or music.","Name a ranked demon with two or more words in its name.","Name a ranked demon with a listed length at least 90 seconds.","Name a ranked demon with Dorami as its listed verifier.","Name a ranked demon beginning with I."],"2026-12-13":["Name any demon in the top 750 of our list.","Name a ranked demon beginning with G.","Name a ranked demon with \"wave\" anywhere in its name.","Name a ranked demon with a name of seven letters or fewer (ignore spaces and punctuation).","Name a ranked demon with a listed length at least three minutes.","Name a ranked demon with skzyl as its listed verifier.","Name a ranked demon beginning with L."],"2026-12-14":["Name any demon in the top 1000 of our list.","Name a ranked demon beginning with N.","Name a ranked demon whose name contains any of these: space, star, moon or sun.","Name a ranked demon with the same first and last letter.","Name a ranked demon with a listed length under 90 seconds.","Name a ranked demon with Technical as its listed verifier.","Name a ranked demon ending with X."]};
const KNOWN_DOWNLOADS={"3979721":87371733,"19759411":29555234,"20329544":1798333,"22259203":1354849,"23262780":33083174,"25449475":1997432,"26681070":51762927,"27379546":1411292,"27580467":2076826,"27690100":55885821,"27904579":1428523,"28220417":40201457,"30219145":24699518,"32969607":1461522,"36107975":1983779,"42584142":64113219,"46763581":1443299,"48175126":1901893,"56703691":1454263,"59075347":16671475,"66291197":1443206,"68600127":1405370,"72315402":1367021,"80177488":1340165,"84325817":1951527,"86084399":22017307,"86407629":35267096,"109780665":1546596,"119544028":1856375,"126242564":1961454,"146066774":2447191};
const RECOGNIZABLE_NAMES=new Set(["Tung Tung Sahurcles","Back On Track","Gangnam Style","BRAINROT","Jesse Pinkman","Gustavo Fring","the super hotdog","my worst level","BROOKLYNBLOODPOP","FISH FISH GODMODE","ZOOOOOOOOOOOOOOOOOOM","POINTIERCRATE","Sakupen Joy","Acu","Bloodbath","Cataclysm"].map(normalizeAnswer));
const questionWinners=new WeakMap();
function assignUniqueWinner(q,used){
 const candidates=q.answers.slice().sort((a,b)=>a.recognition-b.recognition||b.rank-a.rank||a.name.localeCompare(b.name));
 const eligiblePool=candidates.filter(a=>a.recognition<.50&&!RECOGNIZABLE_NAMES.has(normalizeAnswer(a.name))&&!used.has(normalizeAnswer(a.name)));
 const eligible=eligiblePool.find(a=>a.aredlRecords!==null&&a.recognition<.30)||eligiblePool[0]
   // Narrow verifier pools may contain only well-known levels.
   ||candidates.find(a=>!used.has(normalizeAnswer(a.name)));
 if(!eligible)throw new Error("No distinct rare answer for "+q.prompt);
 const key=normalizeAnswer(eligible.name);used.add(key);questionWinners.set(q.answers,key);return q;
}
function dailyBoard(rows,day){
 const pools=buildQuestionPools(rows),byPrompt=new Map(Object.values(pools).flat().map(q=>[q.prompt,q]));
 if(CURATED_BOARDS[day]){
   const used=new Set();let selected=[];
   for(const date of Object.keys(CURATED_BOARDS).sort()){
     const questions=CURATED_BOARDS[date].map(prompt=>{const q=byPrompt.get(prompt);if(!q)throw new Error("Curated prompt missing: "+prompt);return assignUniqueWinner(q,used);});
     if(date===day){selected=questions;break;}
   }
   return selected;
 }
 const used=new Set();return selectDailyQuestions(pools,day).map(q=>assignUniqueWinner(q,used));
}
function legacyRecognitionModel(levels){
  // Curated recognition estimates, not measured download counts or player votes.
  const iconic=new Set(["Bloodbath","Cataclysm","Acu","Sonic Wave","Bloodlust","Slaughterhouse","Tidal Wave","LIMBO","Silent Clubstep","Sakupen Circles","Tartarus","Acheron","Avernus","Zodiac","Yatagarasu","Congregation","Ice Carbon Diablo X","Nine Circles"].map(normalizeAnswer));
  const familiar=new Set(["The Golden","Kenos","Firework","Kyouki","Crimson Planet","Artificial Ascent","Digital Descent","Black Blizzard","Falling Up","Killbot","Requiem","Sakupen Hell","Phobos","Erebus","Freedom08","Cognition","The Yandere","The Ultimate Phase","Deception Dive","Bausha Vortex"].map(normalizeAnswer));
  const frequencies={creator:new Map(),verifier:new Map()};
  for(const l of levels)for(const field of ["creator","verifier"]){const name=normalizeAnswer(l[field]);if(name)frequencies[field].set(name,(frequencies[field].get(name)||0)+1);}
  for(const l of levels){
    const key=normalizeAnswer(l.name);
    const rankSignal=Math.exp(-(Math.max(1,l.rank)-1)/420);
    const creatorSignal=Math.min(1,Math.log1p(frequencies.creator.get(normalizeAnswer(l.creator))||0)/Math.log(31));
    const verifierSignal=Math.min(1,Math.log1p(frequencies.verifier.get(normalizeAnswer(l.verifier))||0)/Math.log(61));
    const ageSignal=l.id>0?Math.max(0,1-Math.min(1,l.id/150000000)):0;
    const titleSignal=Math.max(0,1-(Array.from(key).length/14));
    const estimated=.68*rankSignal+.08*creatorSignal+.10*verifierSignal+.09*ageSignal+.05*titleSignal;
    const downloads=KNOWN_DOWNLOADS[String(l.id)]||0;
    // Verified download totals are recognition signals, not answer frequency.
    const downloadSignal=downloads?Math.min(.98,.35+.16*Math.log10(Math.max(1,downloads/10000))):0;
    const memeFloor=RECOGNIZABLE_NAMES.has(key)||/sahur|skibidi|brainrot/.test(key)?.80:0;
    l.recognition=Math.min(.99,Math.max(estimated,iconic.has(key)?.96:familiar.has(key)?.77:0,downloadSignal,memeFloor));
  }
}
// AREDL ordinary accepted records (excludes verification). Snapshot: 2026-12-03T19:15:01.807Z.
 // Top-list coverage from https://github.com/potatdesigns/demonlist/blob/cache/data/records-index.json
 // joined by internal UUID to exact Geometry Dash ID; direct checks: https://aredl.net/list/<GD ID>.
 // Missing data is unknown, never assumed to be zero.
const AREDL_RECORD_COUNTS={"3979721":11943,"4125776":39,"10565740":9649,"24301797":1056,"25241513":431,"26681070":1581,"27690100":216,"34057654":1912,"39832454":167,"42584142":929,"48991380":2,"49072489":19,"49896559":28,"51657783":115,"52374843":601,"55624478":173,"56703691":211,"59075347":462,"60978746":500,"61079355":13665,"62419473":399,"62419475":361,"62419638":595,"62551239":1015,"62912799":3,"63045458":98,"64051003":46,"66291197":312,"68668045":235,"69685815":181,"71025973":423,"71885708":20,"72315402":88,"73214186":12,"73667628":66,"75206202":144,"75286957":256,"75870303":5,"76543324":153,"76962930":96,"79665466":117,"79771070":169,"81011195":66,"81139702":62,"82249742":55,"82544060":44,"83244159":10,"83421663":19,"85133223":141,"86018142":67,"86084399":146,"86407629":7,"87071894":62,"87072454":290,"87665224":52,"88203501":337,"88442157":103,"89187968":103,"89414220":74,"89496627":17,"90057148":66,"90390075":199,"90477539":137,"91351939":22,"92844445":18,"93091893":68,"93267614":22,"93339534":31,"93340783":13,"93917076":12,"93917362":110,"94359172":77,"94858072":47,"94969889":31,"95031870":49,"95049815":75,"95176417":51,"95719795":16,"95851008":24,"95998005":40,"96083028":94,"96314787":23,"97086864":22,"99703915":9,"99800205":24,"103925676":17,"104232191":9,"104672501":33,"105593215":79,"105748155":20,"107238250":36,"107741051":76,"107805281":8,"108708033":33,"109439644":39,"109780665":6,"109947627":55,"110500920":92,"110534288":1,"110705712":16,"110815379":15,"110816181":3,"110991117":72,"112242564":27,"112313819":17,"113045735":4,"113220284":107,"113256247":44,"113322063":11,"113364415":90,"113443235":19,"113599729":22,"113959291":5,"114281093":46,"114283297":18,"114990369":53,"114999625":15,"115077305":36,"115380769":29,"115860808":10,"116174063":10,"117692518":3,"118515795":18,"119544028":1,"119550490":1,"119689515":11,"120012581":11,"120060187":8,"120255728":120,"120289520":23,"120617540":82,"122941596":5,"123467310":34,"123674931":2,"125317359":11,"125788781":13,"126242564":3,"126571887":7,"127023313":6,"127323087":1,"127997391":5,"128093374":13,"129235528":9,"130327668":11,"131497860":13,"131599104":17,"132751236":2,"133175713":2,"133591114":50,"134541844":6,"134942736":4,"135148907":0,"135547923":49,"135661111":1,"136135870":87,"136396693":3,"136981369":39,"137334994":6,"137757402":16,"138704906":7,"138781722":2,"139508889":0,"141052363":0,"142896409":0,"143523624":12,"143718114":12,"143757358":0,"144012996":2,"144560194":0,"144988390":1,"145709435":0,"146066774":1168,"148183384":1,"148598469":0,"149992717":0};
const GG_REVISION=6;
function boardRevision(date){return date>="2026-12-08"?7:date>="2026-12-03"?GG_REVISION:3;}
function recognitionModel(levels){
  const famous=new Set(["Artemis 13","GRIEF","Society","Amethyst","Thinking Space II","Flamewall","Tidal Wave","LIMBO","Silent Clubstep","Slaughterhouse","Sakupen Circles","Tartarus","Acheron","Avernus","Bloodbath","Cataclysm","Acu","Sonic Wave","Bloodlust","Zodiac","Yatagarasu","Congregation","Nine Circles","Ice Carbon Diablo X","The Golden","Kenos","Firework","Kyouki","Black Blizzard","Falling Up","Artificial Ascent","Digital Descent","Killbot","Requiem","Sakupen Hell","Phobos","Erebus","Freedom08","Tung Tung Sahurcles","xo","New Record","The Yandere","Every End","Nullscapes","Abyss of Darkness","Arcturus","KOCMOC","The Yangire","Sonic Wave Infinity","HyperSonic","Windy Landscape","Dark Odyssey","Leyak"].map(normalizeAnswer));
  const known=new Set(["Cognition","The Ultimate Phase","Deception Dive","Crimson Planet","Bausha Vortex","Prismatic Haze","Allegiance","The Lost Existence","Red World","Red World Rebirth","Niwa","Misty Mountains","Retention","Heartbeat","Freedom19","Freedom16","Rust","Cold Sweat","Renevant","Nhelv","Ocular Miracle","Athanatos","Napalm"].map(normalizeAnswer));
  for(const l of levels){
    const key=normalizeAnswer(l.name),id=String(l.id),n=Object.hasOwn(AREDL_RECORD_COUNTS,id)?AREDL_RECORD_COUNTS[id]:null;
    l.aredlRecords=n;
    const rankVisibility=.97*Math.exp(-(l.rank-1)/230);
    const expected=12+1100*Math.pow((l.rank-1)/Math.max(1,levels.length-1),2.6);
    // Raw record totals and unusually high completion rates for the difficulty are distinct signals.
    // Unknown completion counts use a conservative recognition prior, not an invented count.
    const volume=n===null?.33+.22*l.poolRecognition+(l.rank<900?.06:0):Math.min(.94,.09+.15*Math.log10(1+n));
    const relative=n===null?0:Math.min(.24,.12*Math.log2(1+n/expected));
    const recordsVisibility=Math.min(.96,volume+relative);
    const recognitionFloor=famous.has(key)||RECOGNIZABLE_NAMES.has(key)||/sahur|skibidi|brainrot/.test(key)?.94:known.has(key)?.65:0;
    l.recognition=Math.min(.99,Math.max(rankVisibility,recordsVisibility,recognitionFloor));
    // The middle and lower list are not famous merely because a handful of elite players cleared a level.
    if(n!==null&&n<100&&l.rank>450&&!recognitionFloor)l.recognition=Math.min(l.recognition,.36);
  }
}
const rarityCache=new WeakMap();
function rarityTier(points){return points===100?"Galactigillion":points===85?"Deep cut":points===60?"Rare":points===30?"Uncommon":points===10?"Common":"Missed";}
function scorePool(answers){
  if(rarityCache.has(answers))return rarityCache.get(answers);
  const sorted=[...answers].sort((a,b)=>b.recognition-a.recognition||a.rank-b.rank),lookup=new Map();
  for(let i=0;i<sorted.length;i++){
    const a=sorted[i];
    const isWinner=questionWinners.get(answers)===normalizeAnswer(a.name);
    const points=isWinner?100:a.recognition>=.82?10:a.recognition>=.55?30:a.recognition>=.38?60:85;
    lookup.set(normalizeAnswer(a.name),{answer:a.name,points,tier:rarityTier(points),rank:a.rank,recognition:a.recognition});
  }
  rarityCache.set(answers,lookup);return lookup;
}
function rarityScore(answers,answer){return scorePool(answers).get(normalizeAnswer(answer))||null;}

export {dailyBoard,normalizeAnswer,boardRevision,scorePool,rarityScore};
