
function normalizeAnswer(s){return String(s??"").normalize("NFKD").replace(/\p{M}/gu,"").toLowerCase().replace(/[^\p{L}\p{N}]/gu,"");}
function buildQuestionPools(rows){
  const levels=rows.filter(r=>Number(r[0])>0&&normalizeAnswer(r[1])).map(r=>({rank:Number(r[0]),name:String(r[1]),creator:String(r[2]||""),verifier:String(r[3]||""),seconds:Number(r[5])||0,id:Number(r[4])||0}));
  recognitionModel(levels);
  const pools={rank:[],initial:[],ending:[],word:[],theme:[],structure:[],duration:[],creator:[],verifier:[],connection:[]};
  function add(family,prompt,filter){
    const matches=new Map();
    for(const l of levels.filter(filter).sort((a,b)=>a.rank-b.rank)){
      const key=normalizeAnswer(l.name);if(!matches.has(key))matches.set(key,l);
    }
    const answers=[...matches.values()];
    if(answers.length<12)return;
    const familiar=answers.filter(l=>l.recognition>=.55).length;
    const obscure=answers.reduce((n,l)=>Math.min(n,l.recognition),1);
    if(familiar>=2&&obscure<=.30&&answers.some(l=>l.recognition>=.70))pools[family].push({prompt,answers,family});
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
  for(const famous of levels.filter(l=>l.recognition>=.85&&l.verifier)){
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
const CURATED_BOARDS={"2026-12-03":["Name any demon in the top 750 of our list.","Name a ranked demon beginning with B.","Name a ranked demon with \"wave\" anywhere in its name.","Name a ranked demon with a number in its name.","Name a ranked demon with a listed length at least two minutes.","Name a ranked demon with Dorami as its listed verifier.","Name a ranked demon whose name contains any of these: red, blue, black or white."],"2026-12-04":["Name a ranked demon outside the top 100.","Name a ranked demon beginning with S.","Name a ranked demon whose name contains any of these: space, star, moon or sun.","Name a ranked demon with a one-word name.","Name a ranked demon with a listed length under 90 seconds.","Name a ranked demon with Zeronium as its listed verifier.","Name a ranked demon ending with D."],"2026-12-05":["Name any demon in the top 1000 of our list.","Name a ranked demon beginning with A.","Name a ranked demon with \"hell\" anywhere in its name.","Name a ranked demon with two or more words in its name.","Name a ranked demon with a listed length at least three minutes.","Name a ranked demon ending with N.","Name a ranked demon whose name contains any of these: water, wave or ocean."],"2026-12-06":["Name a ranked demon outside the top 250.","Name a ranked demon beginning with C.","Name a ranked demon whose name contains any of these: fire, flame or heat.","Name a ranked demon with a name of seven letters or fewer (ignore spaces and punctuation).","Name a ranked demon with a listed length between one and three minutes.","Name a ranked demon with LordVadercraft as its listed verifier.","Name a ranked demon ending with R."],"2026-12-07":["Name any demon in the top 1500 of our list.","Name a ranked demon beginning with T.","Name a ranked demon with \"end\" anywhere in its name.","Name a ranked demon with the same first and last letter.","Name a ranked demon with a listed length between two minutes and 3:59.","Name a ranked demon ending with Y.","Name a ranked demon whose name contains any of these: dark, night or shadow."]};
const KNOWN_DOWNLOADS={"3979721":87371733,"19759411":29555234,"20329544":1798333,"22259203":1354849,"23262780":33083174,"25449475":1997432,"26681070":51762927,"27379546":1411292,"27580467":2076826,"27690100":55885821,"27904579":1428523,"28220417":40201457,"30219145":24699518,"32969607":1461522,"36107975":1983779,"42584142":64113219,"46763581":1443299,"48175126":1901893,"56703691":1454263,"59075347":16671475,"66291197":1443206,"68600127":1405370,"72315402":1367021,"80177488":1340165,"84325817":1951527,"86084399":22017307,"86407629":35267096,"109780665":1546596,"119544028":1856375,"126242564":1961454,"146066774":2447191};
const RECOGNIZABLE_NAMES=new Set(["Tung Tung Sahurcles","Back On Track","Gangnam Style","BRAINROT","Jesse Pinkman","Gustavo Fring","the super hotdog","my worst level","BROOKLYNBLOODPOP","FISH FISH GODMODE","ZOOOOOOOOOOOOOOOOOOM","POINTIERCRATE","Sakupen Joy","Acu","Bloodbath","Cataclysm"].map(normalizeAnswer));
const questionWinners=new WeakMap();
function assignUniqueWinner(q,used){
 const candidates=q.answers.slice().sort((a,b)=>a.recognition-b.recognition||b.rank-a.rank||a.name.localeCompare(b.name));
 const eligible=candidates.find(a=>a.recognition<.50&&!RECOGNIZABLE_NAMES.has(normalizeAnswer(a.name))&&!used.has(normalizeAnswer(a.name)));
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
function recognitionModel(levels){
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
const rarityCache=new WeakMap();
function rarityTier(points){return points===100?"Galactigillion":points>=85?"Deep cut":points>=65?"Rare":points>=40?"Explorer":points>=20?"Uncommon":"Common";}
function scorePool(answers){
  if(rarityCache.has(answers))return rarityCache.get(answers);
  const sorted=[...answers].sort((a,b)=>b.recognition-a.recognition||a.rank-b.rank),lookup=new Map();
  for(let i=0;i<sorted.length;i++){
    const a=sorted[i],relative=i/Math.max(1,sorted.length-1),absolute=1-a.recognition;
    const combined=.75*absolute+.25*relative;
    const raw=10+90*Math.pow(combined,1.22);
    // Exactly one highest-scoring answer per curated, accessibility-checked pool.
    const isWinner=questionWinners.get(answers)===normalizeAnswer(a.name);
    const points=isWinner?100:Math.max(10,Math.min(a.recognition>=.75?35:99,Math.round(raw)));
    lookup.set(normalizeAnswer(a.name),{answer:a.name,points,tier:rarityTier(points),rank:a.rank,recognition:a.recognition});
  }
  rarityCache.set(answers,lookup);return lookup;
}
function rarityScore(answers,answer){return scorePool(answers).get(normalizeAnswer(answer))||null;}
const root=document.getElementById("galactigillion"),el=id=>document.getElementById(id);
const rows=JSON.parse(el("gEmbeddedArchive").textContent).ranked;
const RESET=3*60*60*1000,LIMIT=30000,KEY="galactigillion-daily-v1",currentDay=()=>new Date(Date.now()-RESET).toISOString().slice(0,10);
let day=currentDay(),board=dailyBoard(rows,day),state;
function boardRevision(date){return date>="2026-12-03"?4:3;}
function fresh(){return {day,revision:boardRevision(day),index:0,results:[],phase:"ready",deadline:0};}
function restore(){try{const s=JSON.parse(localStorage.getItem(KEY)||"null");if(s?.day===day&&(s.revision??1)===boardRevision(day)&&Array.isArray(s.results)&&Number.isInteger(s.index)&&s.index>=0&&s.index<=7&&["ready","question","review","finished"].includes(s.phase))return s;}catch{}return fresh();}
function save(){try{localStorage.setItem(KEY,JSON.stringify(state));}catch{}}
state=restore();
function rescoreSaved(){
  state.results=state.results.map((r,i)=>r.answer&&board[i]?rarityScore(board[i].answers,r.answer)||{answer:r.answer,points:0,tier:"Missed"}:r);
  save();
}
rescoreSaved();
const escape=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
const total=()=>state.results.reduce((sum,r)=>sum+Number(r.points||0),0);
function finishAnswer(result){if(state.phase!=="question")return;state.results.push(result);state.phase="review";state.deadline=0;save();render();}
function startQuestion(){if(state.index>=7){state.phase="finished";save();render();return;}state.phase="question";state.deadline=Date.now()+LIMIT;save();render();if(!root.hidden)el("ggAnswer").focus({preventScroll:true});}
function launchShip(points){
  const score=Math.max(0,Math.min(100,Number(points)||0));
  const scene=el("ggLaunchScene"),ship=el("ggShip");
  if(!scene||!ship)return;
  const tier=score===100?"Galactigillion":score>=85?"Deep cut":score>=65?"Rare":score>=40?"Explorer":score>=20?"Uncommon":score>0?"Common":"No launch";
  const color=score===100?"#ff9ed3":score>=85?"#f5ca75":score>=65?"#c4a0ff":score>=40?"#6cc9ff":score>=20?"#79dfb3":"#b0c3d6";
  scene.style.setProperty("--launch-color",color);
  scene.style.setProperty("--launch-height",(4+score*.70)+"%");
  scene.style.setProperty("--launch-duration",(score===0?0:1.45-score*.007)+"s");
  scene.style.setProperty("--launch-power",String(.4+score*.012));
  scene.dataset.launchTier=tier;
  scene.dataset.launchActive=score>0?"true":"false";
  el("ggLaunchAltitude").textContent=score+"% launch power";
  el("ggLaunchTier").textContent=score===100?"GALACTIC BREAKTHROUGH":score>=85?"Deep space":score>=65?"Outer orbit":score>=40?"Upper atmosphere":score>=20?"Lift-off":score>0?"Low altitude":"Launch aborted";
  ship.classList.remove("gg-ship-launch");
  void ship.offsetWidth;
  ship.classList.add("gg-ship-launch");
}

function render(){
 const phase=state.phase;el("ggIntro").hidden=phase!=="ready";el("ggPlay").hidden=phase!=="question";el("ggReview").hidden=phase!=="review";el("ggResults").hidden=phase!=="finished";
 el("ggDate").textContent=day+" UTC daily board";el("ggScore").textContent=total()+" / 700";
 el("ggProgress").innerHTML=Array.from({length:7},(_,i)=>`<span class="${i<state.results.length?"gg-done":i===state.index&&phase==="question"?"gg-current":""}">${i<state.results.length?state.results[i].points:i+1}</span>`).join("");
 if(phase==="question"){const q=board[state.index];if(!q){state.phase="finished";save();render();return;}el("ggRound").textContent="Question "+(state.index+1)+" of 7";el("ggPrompt").textContent=q.prompt;el("ggAnswer").value="";el("ggFeedback").textContent="";tick();}
 else if(phase==="review"){const r=state.results.at(-1);el("ggReviewTitle").textContent=r.points?r.tier:"No points";el("ggReviewPoints").textContent="+"+r.points;el("ggReviewAnswer").textContent=r.points?"Accepted: "+r.answer+" · "+r.points+" / 100 points":"Time expired or skipped.";el("ggNext").textContent=state.index===6?"See results":"Next question";launchShip(r.points);}
 else if(phase==="finished"){el("ggFinal").textContent=total()+" / 700";renderExplorer();}
}
function tick(){const today=currentDay();if(today!==day){day=today;board=dailyBoard(rows,day);state=restore();rescoreSaved();explorerIndex=0;explorerPage=0;el("ggExplorerSearch").value="";el("ggShare").textContent="Share result";el("ggShareText").hidden=true;render();return;}
 const next=Date.parse(day+"T00:00:00Z")+86400000+RESET,seconds=Math.max(0,Math.floor((next-Date.now())/1000));
 el("ggReset").textContent="Next board in "+[Math.floor(seconds/3600),Math.floor(seconds%3600/60),seconds%60].map(n=>String(n).padStart(2,"0")).join(":");
 if(state.phase!=="question")return;const left=Math.max(0,state.deadline-Date.now());el("ggSeconds").textContent=Math.ceil(left/1000)+"s";el("ggTimerFill").style.width=(left/LIMIT*100)+"%";if(left<=0)finishAnswer({answer:"",points:0,tier:"Missed"});
}

let explorerIndex=0,explorerPage=0;
const EXPLORER_PAGE_SIZE=18;
function explorerRows(question,query,order){
  const q=normalizeAnswer(query),rankQuery=String(query).trim().match(/^#(\d+)$/);
  const rows=[...scorePool(question.answers).values()].filter(r=>!q||(rankQuery?r.rank===Number(rankQuery[1]):normalizeAnswer(r.answer).includes(q)));
  const cmp=order==="common"?(a,b)=>a.points-b.points||a.rank-b.rank:order==="rank"?(a,b)=>a.rank-b.rank:order==="name"?(a,b)=>a.answer.localeCompare(b.answer):(a,b)=>b.points-a.points||b.recognition-a.recognition||a.rank-b.rank;
  return rows.sort(cmp);
}
function renderExplorer(){
  if(state.phase!=="finished")return;
  const q=board[explorerIndex];if(!q)return;
  el("ggQuestionTabs").innerHTML=board.map((question,i)=>`<span class="gg-question-tab" aria-current="${i===explorerIndex?"step":"false"}"><span>Q${i+1}</span><b>${state.results[i]?.points||0}</b><small>/ 100</small></span>`).join("");
  el("ggExplorerStep").textContent="Question "+(explorerIndex+1)+" of "+board.length;
  el("ggExplorerAdvance").hidden=explorerIndex>=board.length-1;
  el("ggExplorerAdvance").textContent="Review question "+(explorerIndex+2)+" →";
  el("ggExplorerPrompt").textContent=q.prompt;
  const result=state.results[explorerIndex];
  el("ggExplorerMine").textContent=result?.answer?"Your answer: "+result.answer+" · "+result.points+" pts":"You did not answer this question.";
  const all=[...scorePool(q.answers).values()],max=Math.max(...all.map(r=>r.points));
  el("ggExplorerStats").textContent=all.length.toLocaleString()+" valid answers · Highest available score: "+max;
  const matching=explorerRows(q,el("ggExplorerSearch").value,el("ggExplorerSort").value);
  const pages=Math.max(1,Math.ceil(matching.length/EXPLORER_PAGE_SIZE));explorerPage=Math.max(0,Math.min(pages-1,explorerPage));
  const visible=matching.slice(explorerPage*EXPLORER_PAGE_SIZE,(explorerPage+1)*EXPLORER_PAGE_SIZE);
  el("ggExplorerRows").innerHTML=visible.length?visible.map(r=>`<tr class="${normalizeAnswer(result?.answer)===normalizeAnswer(r.answer)?"gg-own-answer":""}"><td><b>${escape(r.answer)}</b>${normalizeAnswer(result?.answer)===normalizeAnswer(r.answer)?'<small class="gg-own-tag">Your answer</small>':""}</td><td>#${r.rank.toLocaleString()}</td><td><span class="gg-score-chip" data-tier="${escape(r.tier)}">${r.points}</span><small class="gg-row-tier">${escape(r.tier)}</small></td></tr>`).join(""):'<tr><td colspan="3" class="gg-no-answers">No matching answers.</td></tr>';
  el("ggExplorerCount").textContent=matching.length?`${explorerPage*EXPLORER_PAGE_SIZE+1}–${Math.min(matching.length,(explorerPage+1)*EXPLORER_PAGE_SIZE)} of ${matching.length.toLocaleString()} answers`:"0 answers";
  el("ggExplorerPage").textContent=(explorerPage+1)+" / "+pages;
  el("ggExplorerPrev").disabled=explorerPage===0;el("ggExplorerNext").disabled=explorerPage>=pages-1;
}
el("ggExplorerAdvance").addEventListener("click",()=>{if(state.phase!=="finished"||explorerIndex>=board.length-1)return;explorerIndex++;explorerPage=0;el("ggExplorerSearch").value="";renderExplorer();el("ggExplorerPrompt").scrollIntoView({block:"nearest",behavior:"auto"});});
for(const [id,event] of [["ggExplorerSearch","input"],["ggExplorerSort","change"]])el(id).addEventListener(event,()=>{explorerPage=0;renderExplorer();});
el("ggExplorerPrev").addEventListener("click",()=>{explorerPage--;renderExplorer();});
el("ggExplorerNext").addEventListener("click",()=>{explorerPage++;renderExplorer();});

el("ggStart").addEventListener("click",()=>{if(state.phase==="ready"&&board.length===7)startQuestion();});
el("ggForm").addEventListener("submit",e=>{e.preventDefault();if(state.phase!=="question")return;if(Date.now()>=state.deadline){tick();return;}const input=el("ggAnswer").value.trim();if(!normalizeAnswer(input)){el("ggFeedback").textContent="Type an answer first.";return;}const result=rarityScore(board[state.index].answers,input);if(!result){el("ggFeedback").textContent="Not recognized for this prompt. Try another answer.";return;}finishAnswer(result);});
el("ggSkip").addEventListener("click",()=>{if(state.phase==="question")finishAnswer({answer:"",points:0,tier:"Skipped"});});
el("ggNext").addEventListener("click",()=>{if(state.phase!=="review")return;state.index++;startQuestion();});
el("ggShare").addEventListener("click",async()=>{const message="Galactigillion "+day+" · "+total()+"/700\n"+state.results.map(r=>r.points===100?"🌟":r.points>=60?"🟪":r.points>0?"🟦":"⬛").join("")+"\n"+location.origin+"/galactigillion";try{await navigator.clipboard.writeText(message);el("ggShare").textContent="Copied!";}catch{el("ggShareText").textContent=message;el("ggShareText").hidden=false;}});
if(board.length!==7)el("ggStart").disabled=true;render();setInterval(tick,250);
