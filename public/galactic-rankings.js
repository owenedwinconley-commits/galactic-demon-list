import {recordPoints,SCORING_MODEL,roundPoints} from './galactic-scoring.js?v=6';
const el=id=>document.getElementById(id),root=el('galacticRankings');
const list=el('grList'),profile=el('grProfile'),status=el('grStatus');
const raw='https://raw.githubusercontent.com/owenedwinconley-commits/galactic-demon-list/main/public/data/galactic-rankings/';
const local='/data/galactic-rankings/';
let snapshot=null,source=local,loading=false,filtered=[],page=0,mode='players',selected=null,serial=0;
const starterDirectory=[["Zoink","United States"],["wPopoff","United States"],["Netermind","United States"],["Trick","United States"],["zLevii","New Zealand"],["Vorten","Russia"],["SerVax","Ukraine"],["Sharkified","United States"],["Andreya6","Russia"],["Nickname","Russia"],["kloone","Finland"],["w3rty","Russia"],["weyolll3","Spain"],["eastshark","Spain"],["dovvin_","Poland"],["Thnnder","United States"],["Rediio","South Korea"],["Bacon","Kazakhstan"],["Cookie","United States"],["roze [GD]","Russia"],["Doggie","United States"],["xmercurylamp","Brazil"],["pizi","Chile"],["Taiago","Portugal"],["loliklee","Moldova"],["Slaughter","Canada"],["Serpentical",""],["ChopBlox","Germany"],["turtle","United States"],["PoCle","South Korea"],["Mizukii","Germany"],["ProudGiraffe311","United States"],["LAMINGTON","Australia"],["Cryostazz","France"],["Albert","United States"],["Laniakea","South Korea"],["Axinity","Denmark"],["Hqmy","United States"],["Abdieldevil","Peru"],["Laysah","United Kingdom"],["XaLVaL","Russia"],["Kaza","Romania"],["Tunax","Norway"],["donley","Canada"],["Cursed","United Kingdom"],["ItzDexii","Ukraine"],["MeQ8cNv43s6A","Japan"],["Johnlikesdiamond","United States"],["Whizkid05","United Kingdom"],["Syrcx","Israel"]];
function starterSnapshot(){return {provisional:true,generatedAt:null,levels:{},players:starterDirectory.map(([name,country],i)=>['starter-'+i,name,country,null,0,null])};}
let pageSize=100;
const fmt=n=>Number(n).toLocaleString('en-US');
const knownCountry=c=>typeof c==='string'&&!!c.trim()&&!/^(unknown(?:[\s_-]+country)?|n\/?a|none|unspecified)$/i.test(c.trim());
const countryLabel=c=>knownCountry(c)?c.replaceAll('-',' '):'';
const node=(tag,text,cls)=>{const x=document.createElement(tag);if(text!=null)x.textContent=text;if(cls)x.className=cls;return x;};
const bucket=id=>[...id].reduce((h,c)=>(h*31+c.charCodeAt(0))>>>0,0)%64;
async function json(base,name){const res=await fetch(base+name,{cache:'no-cache',signal:AbortSignal.timeout(15000)});if(!res.ok)throw Error('Unavailable');return res.json();}
function valid(s){return Array.isArray(s?.players)&&s.players.length>0&&s.levels&&s.generatedAt&&s.scoringModel===SCORING_MODEL;}
async function load(force=false){
 if(loading||snapshot&&!snapshot.provisional&&!snapshot.partial&&!force&&Date.now()-Date.parse(snapshot.generatedAt)<6*3600000)return;
 loading=true;status.textContent='Loading the full player database…';
 try{
   let s=await json(local,'index.json').catch(()=>null), origin=local;
   if(force||!valid(s)||s.scoringModel!==SCORING_MODEL||s.partial||Date.now()-Date.parse(s.generatedAt)>6*3600000){
     const remote=await json(raw,'index.json').catch(()=>null);
     if(valid(remote)&&!remote.partial&&(!valid(s)||s.partial||Date.parse(remote.scoredAt||remote.generatedAt)>Date.parse(s.scoredAt||s.generatedAt))){s=remote;origin=raw;}
   }
   if(valid(snapshot)&&!snapshot.partial&&(!valid(s)||s.partial||Date.parse(snapshot.scoredAt||snapshot.generatedAt)>Date.parse(s.scoredAt||s.generatedAt))){s=snapshot;origin=source;}
   if(!valid(s)||s.partial){
     const paths=[local.replace('galactic-rankings/','galactic-rankings-bootstrap/'),raw.replace('galactic-rankings/','galactic-rankings-bootstrap/')];
     const candidates=await Promise.all(paths.map(async path=>({path,data:await json(path,'index.json').catch(()=>null)})));
     const best=candidates.filter(x=>valid(x.data)).sort((a,b)=>Date.parse(b.data.generatedAt)-Date.parse(a.data.generatedAt))[0];
     if(best){s=best.data;origin=best.path;}
   }
   if(!valid(s))throw Error('No published snapshot');
   snapshot=mergeManual(s);source=origin;setupSnapshot();
 }catch(e){if(!snapshot){snapshot=starterSnapshot();setupSnapshot();}status.textContent=snapshot?.provisional?'50 real Global Demonlist players · Galactic scores pending recalculation. Directory order is not Galactic ranking.':'Refresh failed. Showing last loaded snapshot.';}
 finally{loading=false;}
}
// Local Galactic submissions are independent of imported Global Demonlist records.
const manualPlayer={id:'galactic-expobino',name:'expobino',country:'United-Kingdom',records:[["73667628",100,0,""],["114281093",100,0,""],["109439644",100,0,""],["75206202",100,0,""],["114990369",100,0,""],["27690100",100,0,""],["76962930",100,0,""],["113443235",100,0,""],["128093374",100,0,""],["90477539",100,0,""],["119689515",100,0,""],["120255728",100,0,""],["82249742",100,0,""],["129235528",100,0,""],["136135870",100,0,""],["105593215",100,0,""],["59075347",100,0,""],["69685815",100,0,""],["94858072",100,0,""],["146392813",100,0,""],["71025973",100,0,""],["60978746",100,0,""],["72315402",100,0,""],["76543324",100,0,""],["88203501",100,0,""],["109947627",100,0,""],["71885708",100,0,""],["75286957",100,0,""],["112242564",100,0,""],["58673581",100,0,""],["79771070",100,0,""],["71434979",100,0,""],["88611404",100,0,""],["95524621",100,0,""],["78435955",100,0,""],["52374843",100,0,""],["123853954",100,0,""],["95767653",100,0,""],["69333212",100,0,""],["58161496",100,0,""],["94578424",100,0,""],["94156085",100,0,""],["45866767",100,0,""],["57600307",100,0,""],["57571983",100,0,""],["76159410",100,0,""],["71912451",100,0,""],["58150142",100,0,""],["93155813",100,0,""],["90193093",100,0,""],["82172844",100,0,""],["108514663",100,0,""],["119829177",100,0,""],["42584142",100,0,""],["68668045",100,0,""],["86787878",100,0,""],["91816388",100,0,""],["76865589",100,0,""],["123730441",100,0,""],["77681476",100,0,""],["86412942",100,0,""],["61603616",100,0,""],["56703691",100,0,""],["54615662",100,0,""],["46763581",100,0,""],["52919433",100,0,""],["97183213",100,0,""],["88421468",100,0,""],["38403655",100,0,""],["60740290",100,0,""],["83914474",100,0,""],["64658786",100,0,""],["66291197",100,0,""],["79997992",100,0,""],["116730903",100,0,""],["56782662",100,0,""],["77255632",100,0,""],["28220417",100,0,""],["68688849",100,0,""],["26681070",100,0,""],["69871779",100,0,""],["124249691",100,0,""],["58825144",100,0,""],["49576382",100,0,""],["88611805",100,0,""],["62869408",100,0,""],["71216292",100,0,""],["31462941",100,0,""],["95255152",100,0,""],["55547703",100,0,""],["60698989",100,0,""],["32969607",100,0,""],["42631377",100,0,""],["63858842",100,0,""],["77134293",100,0,""],["37255449",100,0,""],["37456092",100,0,""],["126084216",100,0,""],["36329434",100,0,""],["37398911",100,0,""],["59270436",100,0,""],["45094581",100,0,""],["79242390",100,0,""],["111368620",100,0,""],["88913586",100,0,""],["117862884",100,0,""],["47043002",100,0,""],["79006927",100,0,""],["38235367",100,0,""],["27122654",100,0,""],["47446042",100,0,""],["84140347",100,0,""],["73645039",100,0,""],["59620684",100,0,""],["72308725",100,0,""],["34057654",100,0,""],["12437428",100,0,""],["88244926",100,0,""],["58252259",100,0,""],["78051190",100,0,""],["44773500",100,0,""],["116373766",100,0,""],["58811846",100,0,""],["55385816",100,0,""],["27580467",100,0,""],["60130895",100,0,""],["61531210",100,0,""],["76760593",100,0,""],["57433866",100,0,""],["125025200",100,0,""],["30380566",100,0,""],["58417850",100,0,""],["110227780",100,0,""],["58578389",100,0,""],["130733081",100,0,""],["69507105",100,0,""],["95355264",100,0,""],["26133601",100,0,""],["58507437",100,0,""],["91509581",100,0,""],["41149984",100,0,""],["83676299",100,0,""],["36107975",100,0,""],["52113279",100,0,""],["125034264",100,0,""],["19759411",100,0,""],["35448603",100,0,""],["62592746",100,0,""],["57520174",100,0,""],["133591114",100,0,""],["23262780",100,0,""],["64148732",100,0,""],["77008332",100,0,""],["22183448",100,0,""],["44706787",100,0,""],["102807047",100,0,""],["57390800",100,0,""],["79054135",100,0,""],["83340498",100,0,""],["68848817",100,0,""],["48175126",100,0,""],["78277793",100,0,""],["59899374",100,0,""],["10565740",100,0,""],["35112531",100,0,""],["91204586",100,0,""],["80177488",100,0,""],["25610878",100,0,""],["83825373",100,0,""],["93752979",100,0,""],["48008831",100,0,""],["84766628",100,0,""],["92788300",100,0,""],["59141478",100,0,""],["86263198",100,0,""],["82148336",100,0,""],["73005068",100,0,""],["63377357",100,0,""],["87072454",100,0,""],["132904827",100,0,""],["25449475",100,0,""],["20077821",100,0,""],["90064781",100,0,""],["115169829",100,0,""],["84325817",100,0,""],["123066284",100,0,""],["93916671",100,0,""],["114231424",100,0,""],["63433024",100,0,""],["146066774",100,0,""],["91701349",100,0,""],["69491632",100,0,""],["18697406",100,0,""],["69108628",100,0,""],["82598548",100,0,""],["21280210",100,0,""],["66851981",100,0,""],["20761188",100,0,""],["127135884",100,0,""],["39242117",100,0,""],["81148582",100,0,""],["90197147",100,0,""],["112515547",100,0,""],["69010770",100,0,""],["3979721",100,0,""],["138356396",100,0,""],["87425029",100,0,""],["62214792",100,0,""],["95764848",100,0,""],["114933189",100,0,""],["60708767",100,0,""],["118613010",100,0,""],["118697760",100,0,""],["107341811",100,0,""],["76196489",100,0,""],["2374518",100,0,""],["61079355",100,0,""],["146399247",100,0,""],["130119849",100,0,""],["86407629",65,0,""],["114283297",73,0,""],["110913375",100,0,""],["138704906",47,0,""],["90390075",100,0,""]]};
function mergeManual(s){
 if(!s.levels['146392813']){s={...s,levels:{...s.levels,'146392813':{rank:160,name:'blight'}}};}
 const rankOf=id=>s.levels[id]?.rank||0;
 const entries=manualPlayer.records.filter(r=>rankOf(r[0])).sort((a,b)=>rankOf(a[0])-rankOf(b[0]));
 const clears=entries.filter(r=>r[1]===100);
 const points=roundPoints(entries.reduce((sum,r)=>sum+recordPoints(rankOf(r[0]),r[1],r[0]),0));
 const players=s.players.filter(p=>p[0]!==manualPlayer.id);
 if(!s.provisional){players.push([manualPlayer.id,manualPlayer.name,manualPlayer.country,points,clears.length?rankOf(clears[0][0]):0,clears.length]);players.sort((a,b)=>b[3]-a[3]||(a[4]||Infinity)-(b[4]||Infinity)||a[1].localeCompare(b[1])||a[0].localeCompare(b[0]));}
 return {...s,players};
}

function setupSnapshot(){const s=snapshot;selected=null;serial++;profile.replaceChildren(node('p','Select a player to see their records.','note'));
   const country=el('grCountry'),previous=country.value;
   country.replaceChildren(new Option('All countries',''),...Array.from(new Set(s.players.map(p=>p[2]).filter(knownCountry))).sort().map(c=>new Option(c.replaceAll('-',' '),c)));
   if([...country.options].some(o=>o.value===previous))country.value=previous;
   status.textContent=s.provisional?'50 real Global Demonlist players · Galactic scores pending full record import. Directory order is not Galactic ranking.':(s.partial?'Preliminary top-50 GDL player sample · Not global ranks · ':'')+fmt(s.players.length)+' total players · '+fmt(s.matchedLevels)+' / '+fmt(s.totalLevels)+' matched levels · Updated '+new Date(s.generatedAt).toLocaleString();
   apply();
}
function apply(){
 if(!snapshot)return;page=0;
 const q=el('grSearch').value.trim().toLowerCase(),country=el('grCountry').value;
 if(mode==='players')filtered=snapshot.players.map((p,i)=>({p,rank:i+1})).filter(({p})=> (!country||p[2]===country)&&(!q||p[1].toLowerCase().includes(q)||String(p[0])===q));
 else{
   const m=new Map();
   for(const p of snapshot.players){if(!knownCountry(p[2]))continue;const c=m.get(p[2])||{name:p[2],points:0,count:0};c.points=roundPoints(c.points+p[3]);c.count++;m.set(p[2],c);}
   filtered=[...m.values()].sort((a,b)=>b.points-a.points||a.name.localeCompare(b.name)).map((c,i)=>({c,rank:i+1})).filter(({c})=>(!country||country===c.name)&&(!q||c.name.toLowerCase().includes(q)));
 }
 render();
}
function render(){
 list.replaceChildren();
 const heading=node('div',null,'gr-row gr-label');
 heading.append(node('span',snapshot.provisional?'Directory':snapshot.partial?'Sample rank':'Rank'),node('span',mode==='players'?'Player / Country':'Country / Players'),node('span','Points'));
 list.append(heading);
 for(const item of filtered.slice(page*pageSize,(page+1)*pageSize)){
   const p=item.p,c=item.c;
   const b=node('button',null,'gr-row'+(!snapshot.provisional&&item.rank<=3?' gr-podium':''));
   b.type='button';
   const who=node('span',null,'gr-name');
   who.append(node('b',p?p[1]:c.name.replaceAll('-',' ')),node('small',p?([countryLabel(p[2]),snapshot.provisional?'Import pending':fmt(p[5])+' clears'].filter(Boolean).join(' · ')):fmt(c.count)+' players'));
   b.append(node('span',snapshot.provisional?'—':'#'+item.rank,'gr-position'),who,node('strong',snapshot.provisional?'Pending':fmt(p?p[3]:c.points),'gr-points'));
   if(p){b.setAttribute('aria-pressed',String(selected===p[0]));b.addEventListener('click',()=>showPlayer(p,item.rank,b));}
   else b.addEventListener('click',()=>{el('grCountry').value=c.name;el('grSearch').value='';setMode('players');});
   list.append(b);
 }
 if(!filtered.length)list.append(node('p','No matching rankings.','note'));
 const max=Math.max(1,Math.ceil(filtered.length/pageSize));
 el('grPage').textContent=fmt(filtered.length? page*pageSize+1:0)+'–'+fmt(Math.min((page+1)*pageSize,filtered.length))+' of '+fmt(filtered.length)+' · Page '+(page+1)+' / '+max;
 const jump=el('grJump');jump.max=String(max);jump.value=String(page+1);
 el('grPrev').disabled=page===0;el('grNext').disabled=page+1>=max;
}
async function showPlayer(p,rank,button){
 selected=p[0];const token=++serial;
 if(snapshot.provisional){profile.replaceChildren(node('p','GLOBAL DEMONLIST PLAYER','gacha-kicker'),node('h2',p[1],'h'),...(knownCountry(p[2])?[node('p',countryLabel(p[2]),'note')]:[]),node('p','Galactic score, completions and rank are pending the accepted-record import. No estimated or fake points are assigned.','note'));const a=node('a','View Global Demonlist rankings ↗');a.href='https://demonlist.org/leaderboard/players';a.target='_blank';a.rel='noopener noreferrer';profile.append(a);if(innerWidth<=880)profile.scrollIntoView({block:'start'});return;}
 for(const b of list.querySelectorAll('button[aria-pressed]'))b.setAttribute('aria-pressed',String(b===button));
 profile.replaceChildren(node('p','PLAYER PROFILE','gacha-kicker'),node('h2',p[1],'h'),node('p','#'+rank+(snapshot.partial?' in imported sample':' globally')+(knownCountry(p[2])?' · '+countryLabel(p[2]):''),'note'));
 const stats=node('div',null,'gr-stats');
 for(const [label,value] of [['List points',fmt(p[3])],['Completed',fmt(p[5])],['Hardest',p[4]?'#'+p[4]:'Progress only']]){const box=node('div');box.append(node('small',label),node('strong',value));stats.append(box);}
 profile.append(stats,node('h3',p[0]===manualPlayer.id?'Local Galactic submissions (not independently verified)':'Accepted records','h'));
 const records=node('div',null,'gr-records');records.append(node('p','Loading records…','note'));profile.append(records);
 if(innerWidth<=880)profile.scrollIntoView({block:'start',behavior:'smooth'});
 try{
   const data=p[0]===manualPlayer.id?{generatedAt:snapshot.generatedAt,players:{[p[0]]:manualPlayer.records.filter(r=>snapshot.levels[r[0]]).sort((a,b)=>snapshot.levels[a[0]].rank-snapshot.levels[b[0]].rank)}}:await json(source,'records-'+bucket(p[0])+'.json');
   if(token!==serial)return;
   if(data.generatedAt!==snapshot.generatedAt)throw Error('Snapshot changed');
   const entries=data.players?.[p[0]];
   if(!Array.isArray(entries))throw Error('Records missing');
   records.replaceChildren();
   if(!entries.length)records.append(node('p','No accepted records match Galactic levels yet.','note'));
   for(const [id,percent,verified,video] of entries){
     const level=snapshot.levels[id];if(!level)continue;
     const row=node('div',null,'gr-record');
     const label=node('div');const a=node('a','#'+level.rank+' '+level.name);
     a.href='/#level-'+encodeURIComponent(id);
     a.addEventListener('click',()=>{document.querySelector('[data-t="list"]')?.click();});
     label.append(a,node('small',p[0]===manualPlayer.id?(percent===100?'Local completion':'Local progress'):verified?'Verifier':percent===100?'Completion':'Progress'));
     const right=node('div');right.append(node('strong',fmt(recordPoints(level.rank,percent,id))+'p'),node('small',percent+'%'));
     if(typeof video==='string'&&/^https:\/\/(?:www\.)?(?:youtube\.com\/|youtu\.be\/|twitch\.tv\/)/i.test(video)){const link=node('a','Proof ↗');link.href=video;link.target='_blank';link.rel='noopener noreferrer';label.append(link);}
     row.append(label,right);records.append(row);
   }
 }catch(e){if(token===serial)records.replaceChildren(node('p','Records unavailable or snapshot changed. Refresh and select the player again.','note'));}
}
function setMode(m){mode=m;el('grPlayers').setAttribute('aria-pressed',String(m==='players'));el('grCountries').setAttribute('aria-pressed',String(m==='countries'));el('grSearch').placeholder=m==='players'?'Search player…':'Search country…';selected=null;serial++;profile.replaceChildren(node('p',m==='players'?'Select a player to see their records.':'Select a country to view its players.','note'));apply();}
el('grSearch').addEventListener('input',apply);
el('grCountry').addEventListener('change',apply);
el('grPlayers').addEventListener('click',()=>setMode('players'));
el('grCountries').addEventListener('click',()=>setMode('countries'));
el('grRefresh').addEventListener('click',()=>load(true));
el('grPageSize').addEventListener('change',()=>{pageSize=Number(el('grPageSize').value)||100;page=0;if(snapshot)render();});
el('grJump').addEventListener('change',()=>{if(!snapshot)return;const max=Math.max(1,Math.ceil(filtered.length/pageSize));page=Math.max(0,Math.min(max-1,Math.floor(Number(el('grJump').value)||1)-1));render();});
setInterval(()=>{if(!root.hidden&&!document.hidden&&(!snapshot||snapshot.partial||snapshot.provisional))load(true);},60000);
el('grPrev').addEventListener('click',()=>{if(page>0){page--;render();}});
el('grNext').addEventListener('click',()=>{if((page+1)*pageSize<filtered.length){page++;render();}});
window.addEventListener('gll:tab',()=>{if(!root.hidden)load();});
if(!root.hidden)load();
