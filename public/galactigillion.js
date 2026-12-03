
function normalizeAnswer(s){return String(s??"").normalize("NFKD").replace(/\p{M}/gu,"").toLowerCase().replace(/[^\p{L}\p{N}]/gu,"");}
function dailyBoard(rows,day){
  const levels=rows.filter(r=>Number(r[0])>0&&normalizeAnswer(r[1])).map(r=>({rank:Number(r[0]),name:String(r[1]),creator:String(r[2]||""),verifier:String(r[3]||""),seconds:Number(r[5])||0}));
  const pools={rank:[],start:[],end:[],length:[],creator:[],verifier:[],words:[],letters:[],contains:[]};
  function add(family,prompt,filter){
    const matches=new Map();
    for(const l of levels.filter(filter).sort((a,b)=>a.rank-b.rank)){const key=normalizeAnswer(l.name);if(!matches.has(key))matches.set(key,l);}
    const answers=[...matches.values()];if(answers.length>=8)pools[family].push({prompt,answers});
  }
  for(const [lo,hi] of [[1,25],[26,75],[76,150],[151,300],[301,500],[501,750],[751,1000],[1001,1250],[1251,1500],[1501,1865],[1,100],[101,250],[251,600],[601,900],[901,1200],[1201,1600]])add("rank",`Name a ranked demon between #${lo} and #${hi}.`,l=>l.rank>=lo&&l.rank<=hi);
  for(const letter of "ABCDEFGHIJKLMNOPQRSTUVWXYZ"){
    add("start",`Name a ranked demon whose title starts with ${letter}.`,l=>l.name.toUpperCase().startsWith(letter));
    add("end",`Name a ranked demon whose title ends with ${letter}.`,l=>l.name.toUpperCase().endsWith(letter));
  }
  for(const [lo,hi] of [[1,59],[60,89],[90,119],[120,149],[150,179],[180,239],[240,359],[360,599],[60,120],[121,240],[241,600]]){
    const fmt=n=>Math.floor(n/60)+":"+String(n%60).padStart(2,"0");
    add("length",`Name a ranked demon with a listed duration between ${fmt(lo)} and ${fmt(hi)}.`,l=>l.seconds>=lo&&l.seconds<=hi);
  }
  for(const field of ["creator","verifier"]){
    const people=[...new Set(levels.map(l=>l[field].trim()).filter(n=>n&&n.length<35&&!/[,;&]|\band\b|\bmore\b/i.test(n)))].sort();
    for(const n of people)add(field,`Name a ranked demon whose listed ${field} is ${n}.`,l=>l[field].toLowerCase()===n.toLowerCase());
  }
  for(const n of [1,2,3,4,5])add("words",`Name a ranked demon with exactly ${n} word${n===1?"":"s"} in its title.`,l=>l.name.trim().split(/\s+/).length===n);
  for(const n of [4,5,6,7,8,9,10,11,12,13,14,15])add("letters",`Name a ranked demon with exactly ${n} letters or digits in its title (ignore punctuation and spaces).`,l=>Array.from(normalizeAnswer(l.name)).length===n);
  for(const token of ["wave","space","blood","night","dark","light","dead","the","hell","fire","time","storm","black","red","blue","world","death","fall","end","sky","dream","void","s","x","z","2"])add("contains",`Name a ranked demon with "${token}" in its title.`,l=>l.name.toLowerCase().includes(token));
  const families=Object.keys(pools).filter(k=>pools[k].length),dayIndex=Math.floor(Date.parse(day+"T00:00:00Z")/86400000),mod=(n,m)=>((n%m)+m)%m;
  const chosen=Array.from({length:Math.min(7,families.length)},(_,i)=>families[mod(dayIndex+i,families.length)]);
  return chosen.map(family=>{const pool=pools[family],offset=family.split("").reduce((n,c)=>n+c.charCodeAt(0),0);return {...pool[mod(dayIndex+offset,pool.length)],family};});
}
function rarityScore(answers,answer){
  const i=answers.findIndex(a=>normalizeAnswer(a.name)===normalizeAnswer(answer));if(i<0)return null;
  const fraction=i/Math.max(1,answers.length-1);
  const [points,tier]=fraction>=.95?[100,"Galactigillion"]:fraction>=.85?[85,"Deep cut"]:fraction>=.65?[60,"Rare"]:fraction>=.35?[30,"Explorer"]:fraction>=.15?[15,"Uncommon"]:[10,"Common"];
  return {answer:answers[i].name,points,tier};
}
const root=document.getElementById("galactigillion"),el=id=>document.getElementById(id);
const rows=JSON.parse(el("gEmbeddedArchive").textContent).ranked;
const RESET=3*60*60*1000,LIMIT=30000,KEY="galactigillion-daily-v1",currentDay=()=>new Date(Date.now()-RESET).toISOString().slice(0,10);
let day=currentDay(),board=dailyBoard(rows,day),state;
function fresh(){return {day,index:0,results:[],phase:"ready",deadline:0};}
function restore(){try{const s=JSON.parse(localStorage.getItem(KEY)||"null");if(s?.day===day&&Array.isArray(s.results)&&Number.isInteger(s.index)&&s.index>=0&&s.index<=7&&["ready","question","review","finished"].includes(s.phase))return s;}catch{}return fresh();}
function save(){try{localStorage.setItem(KEY,JSON.stringify(state));}catch{}}
state=restore();
const escape=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
const total=()=>state.results.reduce((sum,r)=>sum+Number(r.points||0),0);
function finishAnswer(result){if(state.phase!=="question")return;state.results.push(result);state.phase="review";state.deadline=0;save();render();}
function startQuestion(){if(state.index>=7){state.phase="finished";save();render();return;}state.phase="question";state.deadline=Date.now()+LIMIT;save();render();if(!root.hidden)el("ggAnswer").focus({preventScroll:true});}
function render(){
 const phase=state.phase;el("ggIntro").hidden=phase!=="ready";el("ggPlay").hidden=phase!=="question";el("ggReview").hidden=phase!=="review";el("ggResults").hidden=phase!=="finished";
 el("ggDate").textContent=day+" UTC daily board";el("ggScore").textContent=total()+" / 700";
 el("ggProgress").innerHTML=Array.from({length:7},(_,i)=>`<span class="${i<state.results.length?"gg-done":i===state.index&&phase==="question"?"gg-current":""}">${i<state.results.length?state.results[i].points:i+1}</span>`).join("");
 if(phase==="question"){const q=board[state.index];if(!q){state.phase="finished";save();render();return;}el("ggRound").textContent="Question "+(state.index+1)+" of 7";el("ggPrompt").textContent=q.prompt;el("ggAnswer").value="";el("ggFeedback").textContent="";tick();}
 else if(phase==="review"){const r=state.results.at(-1);el("ggReviewTitle").textContent=r.points?r.tier:"No points";el("ggReviewPoints").textContent="+"+r.points;el("ggReviewAnswer").textContent=r.points?"Accepted: "+r.answer:"Time expired or skipped.";el("ggNext").textContent=state.index===6?"See results":"Next question";}
 else if(phase==="finished"){el("ggFinal").textContent=total()+" / 700";el("ggBreakdown").innerHTML=board.map((q,i)=>{const r=state.results[i]||{points:0,answer:""};return `<details class="gg-result"><summary><span>${i+1}. ${escape(q.prompt)}</span><b>+${r.points}</b></summary><p>Your answer: ${escape(r.answer||"No answer")}</p><p>${q.answers.length} valid answers, rarest first:</p><div class="gg-answers">${q.answers.slice().reverse().map(a=>`<span>${escape(a.name)} <small>${rarityScore(q.answers,a.name).points}</small></span>`).join("")}</div></details>`;}).join("");}
}
function tick(){const today=currentDay();if(today!==day){day=today;board=dailyBoard(rows,day);state=restore();render();return;}
 const next=Date.parse(day+"T00:00:00Z")+86400000+RESET,seconds=Math.max(0,Math.floor((next-Date.now())/1000));
 el("ggReset").textContent="Next board in "+[Math.floor(seconds/3600),Math.floor(seconds%3600/60),seconds%60].map(n=>String(n).padStart(2,"0")).join(":");
 if(state.phase!=="question")return;const left=Math.max(0,state.deadline-Date.now());el("ggSeconds").textContent=Math.ceil(left/1000)+"s";el("ggTimerFill").style.width=(left/LIMIT*100)+"%";if(left<=0)finishAnswer({answer:"",points:0,tier:"Missed"});
}
el("ggStart").addEventListener("click",()=>{if(state.phase==="ready"&&board.length===7)startQuestion();});
el("ggForm").addEventListener("submit",e=>{e.preventDefault();if(state.phase!=="question")return;if(Date.now()>=state.deadline){tick();return;}const input=el("ggAnswer").value.trim();if(!normalizeAnswer(input)){el("ggFeedback").textContent="Type an answer first.";return;}const result=rarityScore(board[state.index].answers,input);if(!result){el("ggFeedback").textContent="Not recognized for this prompt. Try another answer.";return;}finishAnswer(result);});
el("ggSkip").addEventListener("click",()=>{if(state.phase==="question")finishAnswer({answer:"",points:0,tier:"Skipped"});});
el("ggNext").addEventListener("click",()=>{if(state.phase!=="review")return;state.index++;startQuestion();});
el("ggShare").addEventListener("click",async()=>{const message="Galactigillion "+day+" · "+total()+"/700\n"+state.results.map(r=>r.points===100?"🌟":r.points>=60?"🟪":r.points>0?"🟦":"⬛").join("")+"\n"+location.origin+"/galactigillion";try{await navigator.clipboard.writeText(message);el("ggShare").textContent="Copied!";}catch{el("ggShareText").textContent=message;el("ggShareText").hidden=false;}});
if(board.length!==7)el("ggStart").disabled=true;render();setInterval(tick,250);
