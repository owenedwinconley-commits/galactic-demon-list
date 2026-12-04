import {
  accessToken,
  getSettings,
  getUser,
  handleAuthCallback,
  login,
  logout,
  oauthLogin,
  onAuthChange,
  signup,
} from "./auth.js";

const root = document.getElementById("gll");
const dialog = document.getElementById("gAuthDialog");
const emailForm = document.getElementById("gEmailForm");
const authMessage = document.getElementById("gAuthMessage");
const accountButton = document.getElementById("gAuthOpen");
const app = window.GLLArchive;
let currentUser = null;
let authMode = "login";
let busy = false;
let collection = emptyCollection();
let packRefreshPending = false;
let packRefreshRetryAt = 0;
let collectionRequest = 0, accountEpoch = 0;
const progressPending = new Set();

function emptyCollection() {
  return { cards: [], clearedKeys: [], totalPoints: 0, totalPulls: 0, packBalance: 0, packCapacity: 20 };
}

function setText(element, value) {
  if (element.textContent !== value) element.textContent = value;
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]);
}

function positionLabel(position) {
  return Number(position) === 0 ? "TOP 0" : `#${Number(position).toLocaleString()}`;
}

function rarityClass(rarity) {
  const value = String(rarity || "Common").toLowerCase();
  return value === "grandpa demon" ? "grandpa-demon" : ["common", "uncommon", "rare", "epic", "legendary", "mythic"].includes(value) ? value : "common";
}

function rarityMarkup(rarity) {
  const label = ["Common", "Uncommon", "Rare", "Epic", "Legendary", "Mythic", "Grandpa Demon"].find((item) => rarityClass(item) === rarityClass(rarity)) || "Common";
  return `<span class="rarity-pill rarity-${rarityClass(label)}">${label}</span>`;
}

function formatCountdown(milliseconds) {
  const seconds = Math.max(0, Math.ceil(milliseconds / 1000));
  const minutes = Math.floor(seconds / 60);
  return `${String(minutes).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
}

// Looked up once: renderPackWallet runs every second.
const packEls = {
  count: document.getElementById("gPackCount"),
  timer: document.getElementById("gPackTimer"),
  meter: document.querySelector(".pack-meter"),
  meterFill: document.getElementById("gPackMeter"),
  capacityLabel: document.getElementById("gPackCapacity"),
  artworkCount: document.getElementById("gPackCountArt"),
  artworkCapacity: document.getElementById("gPackCapacityArt"),
  drawOne: document.getElementById("gDrawOne"),
  drawAll: document.getElementById("gDrawAll"),
};

function renderPackWallet() {
  const { count, timer, meter, meterFill, capacityLabel, artworkCount, artworkCapacity, drawOne, drawAll } = packEls;
  const capacity = Number(collection.packCapacity) || 20;
  const balance = currentUser ? Math.max(0, Number(collection.packBalance) || 0) : 0;
  const countLabel = currentUser ? balance.toLocaleString() : "—";
  setText(count, countLabel);
  setText(capacityLabel, balance > capacity ? `· ${capacity} refill cap` : `of ${capacity}`);
  setText(artworkCount, countLabel);
  setText(artworkCapacity, capacity.toLocaleString());
  meter.setAttribute("aria-valuemax", String(capacity));
  meter.setAttribute("aria-valuenow", String(Math.min(balance, capacity)));
  meter.setAttribute("aria-valuetext", `${balance} packs available; normal refill cap ${capacity}`);
  meterFill.style.setProperty("--pack-fill", `${Math.min(100, (balance / capacity) * 100)}%`);

  if (!currentUser) setText(timer, "Sign in to store and open packs.");
  else if (balance > capacity) setText(timer, "Welcome bonus · refills resume below " + capacity + " packs.");
  else if (balance >= capacity) setText(timer, "Vault full · refill resumes after opening a pack.");
  else if (collection.nextPackAt) setText(timer, `Next pack in ${formatCountdown(Date.parse(collection.nextPackAt) - Date.now())}`);
  else setText(timer, "A pack is on its way.");

  drawOne.disabled = !currentUser || busy || balance < 1;
  drawAll.disabled = !currentUser || busy || balance < 1;
}

function openAuth() {
  if (typeof dialog.showModal === "function" && !dialog.open) dialog.showModal();
  else dialog.setAttribute("open", "");
}

function closeAuth() {
  if (typeof dialog.close === "function" && dialog.open) dialog.close();
  else dialog.removeAttribute("open");
}

function setMessage(target, message, error = false) {
  target.textContent = message;
  target.classList.toggle("is-error", error);
}

function setBusy(value) {
  busy = value;
  document.querySelectorAll("#gGoogleLogin,#gEmailSubmit,#gDrawOne,#gDrawAll,#gSignOut").forEach((button) => {
    if (button) button.disabled = value || button.dataset.unavailable === "true";
  });
}

function setAuthMode(nextMode) {
  authMode = nextMode;
  document.querySelectorAll("[data-auth-mode]").forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.authMode === authMode));
  });
  const signupMode = authMode === "signup";
  document.getElementById("gNameField").hidden = !signupMode;
  emailForm.elements.password.autocomplete = signupMode ? "new-password" : "current-password";
  emailForm.elements.name.required = signupMode;
  document.getElementById("gEmailSubmit").textContent = signupMode ? "Create account" : "Log in";
  setMessage(authMessage, "");
}

function top0InfoMarkup(info) {
  if (!info?.top0) return "";
  const parts = [
    info.by ? `by ${escapeHtml(info.by)}` : "",
    info.ver ? `verified by ${escapeHtml(info.ver)}` : escapeHtml(info.status || "Unverified"),
    info.id ? `ID ${escapeHtml(info.id)}` : "",
    info.len ? escapeHtml(info.len) : "",
  ].filter(Boolean);
  return `<span class="card-info">${parts.join(" · ")}</span>`;
}

function cardThumbMarkup(key, name, plain = false) {
  const html = app?.cardThumb(key, name) ?? '<span class="thumb" aria-hidden="true"></span>';
  return plain ? html.replace(/<a class="thumb"[^>]*style="([^"]*)"[^>]*>/, '<span class="thumb" style="$1">').replace(/<\/a>/g, '</span>') : html;
}

function drawCardMarkup(card) {
  const isHolo = Boolean(card.isHolo);
  const key = card.key ?? card.levelKey;
  const label = card.top0 || Number(card.position) === 0 ? "Unranked" : positionLabel(card.position);
  const name = card.name ?? card.levelName ?? "Unknown demon";
  const denominator = Number(card.cardOddsDenominator || 0);
  const odds = denominator > 0 ? `1 in ${denominator.toLocaleString()}` : "Unknown";
  const count = Math.max(1, Number(card.pullCount) || 1);
  const points = Number(card.points || 0);
  return `<article role="button" tabindex="0" data-card-detail="${escapeHtml(cardIdentity(card))}" aria-label="View ${escapeHtml(name)} card details, ${count} pulled" class="gacha-result-card pull-tier-${rarityClass(card.rarity)}${variantClass(card)}">
    <div class="pull-card-top"><small>${escapeHtml(label)} · ${variantLabel(card)}</small>${count>1?`<span class="pull-copy-badge">×${count.toLocaleString()}</span>`:""}</div>
    ${cardThumbMarkup(key, name, true)}
    <div class="pull-card-body">${rarityMarkup(card.rarity)}<b class="pull-name">${escapeHtml(name)}</b><div class="pull-card-bottom"><div><small>Points each</small><strong>+${points.toLocaleString()}</strong></div><div><small>Drop odds</small><strong>${odds}</strong></div></div>${count>1?`<span class="pull-duplicate-total">${(points*count).toLocaleString()} points total</span>`:""}</div>
  </article>`;
}

function groupPulls(draws){
  const groups=new Map();
  for(const draw of draws){
    const key=cardIdentity(draw);
    const previous=groups.get(key);
    if(previous)previous.pullCount++;
    else groups.set(key,{...draw,pullCount:1});
  }
  return [...groups.values()].sort((a,b)=>Number(b.points||0)-Number(a.points||0)||Number(b.cardOddsDenominator||0)-Number(a.cardOddsDenominator||0)||Number(b.isHolo)-Number(a.isHolo)||String(a.levelName??a.name).localeCompare(String(b.levelName??b.name)));
}

let latestPackCount = 0;
let showAllPulls = false;
function renderLatestPulls(){
  const grid=document.getElementById("gPullResults"), summary=document.getElementById("gPullSummary"), more=document.getElementById("gPullMore");
  const grouped=groupPulls(latestDraws);
  if(!grouped.length){
    grid.innerHTML='<p class="gacha-empty">Open a pack to reveal your cards.</p>';
    if(summary)summary.hidden=true;
    if(more)more.hidden=true;
    return;
  }
  const points=latestDraws.reduce((sum,c)=>sum+Number(c.points||0),0);
  const holos=latestDraws.filter(c=>c.isHolo).length;
  if(summary){
    summary.hidden=false;
    summary.innerHTML=[["Packs opened",latestPackCount],["Cards pulled",latestDraws.length],["Holo cards",holos],["Points earned","+"+points.toLocaleString()]].map(([label,value])=>`<div><small>${label}</small><b>${value}</b></div>`).join("");
  }
  grid.innerHTML=(showAllPulls?grouped:grouped.slice(0,15)).map(drawCardMarkup).join("");
  if(more){
    more.hidden=grouped.length<=15;
    more.textContent=showAllPulls?"Show top 15":`Show all ${grouped.length} card types`;
    more.setAttribute("aria-expanded",String(showAllPulls));
  }
}

let binderLimit=0;
let binderPageSize=24;
function getBinderPageSize(grid) {
  const columns=getComputedStyle(grid).gridTemplateColumns.trim().split(/\s+/).filter(value=>/^\d+(?:\.\d+)?px$/.test(value)).length;
  return columns ? columns*3 : binderPageSize;
}
function selectBinderCards(cards, query, variant, limit=binderPageSize+binderLimit) {
  const points=c=>Math.max(0,Number(c.points)||0);
  const odds=c=>Math.max(0,Number(c.cardOddsDenominator)||0);
  const q=query.trim().toLowerCase(),words=q?q.split(/\s+/):[];
  const filtered=cards.filter(c=>{
    if(variant!=="all"&&variant!==variantOf(c))return false;
    if(!words.length)return true;
    const haystack=[c.levelName,c.rarity,variantOf(c).replace("-"," "),`#${c.position}`,c.position].join(" ").toLowerCase();
    return words.every(word=>haystack.includes(word));
  }).sort((a,b)=>points(b)-points(a)||odds(b)-odds(a)||Number(a.position)-Number(b.position)||Number(b.isHolo)-Number(a.isHolo)||String(a.levelName).localeCompare(String(b.levelName)));
  return {cards:filtered.slice(0,limit),matches:filtered.length,searching:!!q};
}

function variantOf(card){return card?.isFullArt?"full-art":card?.isHolo?"holo":"standard";}
function variantLabel(card){return card?.isFullArt?"✧ Full Art":card?.isHolo?"Holo":"Standard";}
function variantClass(card){return card.isFullArt?" full-art":card.isHolo?" holo":"";}
function cardIdentity(card){return String(card.levelKey??card.key)+":"+(card.isFullArt?"full-art":String(Boolean(card.isHolo)));}
let latestDraws = [];
function binderCardMarkup(card) {
  const name = escapeHtml(card.levelName || "Unknown demon");
  const rank = card.top0 || Number(card.position) === 0 ? "UNRANKED" : escapeHtml(positionLabel(card.position));
  const odds = Number(card.cardOddsDenominator || 0);
  const points = Number(card.points || 0);
  return `<article role="button" tabindex="0" aria-label="View ${name} card details" data-card-detail="${escapeHtml(cardIdentity(card))}" class="inventory-card binder-trading-card binder-tier-${rarityClass(card.rarity)}${variantClass(card)}">
    <div class="binder-card-top"><span class="binder-card-name">${name}</span><span class="binder-card-rank">${rank}</span></div>
    ${cardThumbMarkup(card.levelKey, card.levelName, true)}
    <div class="binder-card-tags">${rarityMarkup(card.rarity)}<span class="binder-card-variant">${variantLabel(card)}</span></div>
    <div class="binder-card-stats"><div><small>${card.isFullArt?"Source":"Card odds"}</small><b>${card.isFullArt?"Craft only":odds > 0 ? "1 in " + odds.toLocaleString() : "Unknown"}</b></div><div><small>Points</small><b>${points.toLocaleString()}</b></div></div>
    <div class="binder-card-footer"><span>Galactic collection</span><span class="binder-card-copies">×${Number(card.copies || 1).toLocaleString()}</span></div>
  </article>`;
}

function renderBinder() {
  const grid = document.getElementById("gInventory");
  const search = document.getElementById("gBinderSearch");
  const variant = document.getElementById("gBinderVariant");
  const status = document.getElementById("gBinderMatches");
  const noMatches = document.getElementById("gBinderNoMatches");
  const cards = currentUser ? collection.cards ?? [] : [];
  binderPageSize=getBinderPageSize(grid);
  const result = selectBinderCards(cards, search?.value || "", variant?.value || "all");
  grid.innerHTML = result.cards.length ? result.cards.map(binderCardMarkup).join("") : cards.length ? "" :
    `<p class="gacha-empty">${currentUser ? "Your binder is empty. Open a pack to start your collection." : "Sign in to save and view your collection."}</p>`;
  if(noMatches) noMatches.hidden = !cards.length || result.cards.length > 0;
  const more=document.getElementById("gBinderMore");if(more){more.hidden=result.cards.length>=result.matches;more.textContent="Show "+Math.min(binderPageSize,Math.max(0,result.matches-result.cards.length))+" more cards";}
  if(status) status.textContent = !cards.length ? "" : result.searching
    ? `${result.cards.length.toLocaleString()} of ${result.matches.toLocaleString()} matching card types`
    : `Top ${result.cards.length} of ${result.matches.toLocaleString()} card types by points`;
}

function showCardDetails(id) {
  const saved = (collection.cards || []).find(card => cardIdentity(card) === id);
  const card = saved || latestDraws.find(card => cardIdentity(card) === id) || (collection.recentPulls || []).find(card => cardIdentity(card) === id);
  const dialog = document.getElementById("gCardDialog"), target = document.getElementById("gCardDetail");
  if(!card || !dialog || !target)return;
  const key = card.levelKey ?? card.key, name = card.levelName ?? card.name ?? "Unknown demon";
  const info = app?.cardInfo(key), isSpecial = card.top0 || Number(card.position) === 0;
  const rarity = card.rarity || "Common", odds = Number(card.cardOddsDenominator || 0);
  const description = isSpecial
    ? name + " is a special unranked collectible in the Grandpa Demon collection. It does not occupy a position on the ranked list."
    : name + " is ranked #" + card.position + " on The Galactic Demon List" + (info?.by ? ", created by " + info.by : "") + (info?.ver ? " and verified by " + info.ver : "") + ".";
  const rows = [["Rarity",rarity],["Variant",card.isFullArt?"Full Art · 100× points":card.isHolo?"Holo · 10× points":"Standard"],["Rank",isSpecial?"Unranked":positionLabel(card.position)],["Drop odds per card",card.isFullArt?"Craft only":odds>0?"≈ 1 in "+odds.toLocaleString():"Unknown"],["Drop chance",card.isFullArt?"Not available in packs":odds>0?(100/odds).toPrecision(4)+"% (approx.)":"Unknown"],["Points per copy",Number(card.points||0).toLocaleString()],["Copies owned",Number(saved?.copies??card.copies??1).toLocaleString()],["Creator",info?.by||"Not listed"],["Verifier",info?.ver||"Not listed"],["Level ID",info?.id||"Not listed"],["Length",info?.len||"Not listed"]];
  target.innerHTML = `<p class="gacha-kicker">Card details</p><h2 class="h" id="gCardDetailTitle">${escapeHtml(name)}</h2>${rarityMarkup(rarity)} ${card.isFullArt?`<div class="full-art-detail">${binderCardMarkup({...card,levelName:name,levelKey:key}).replace('role="button" tabindex="0"','role="img"')}</div>`:cardThumbMarkup(key,name)}<p class="note">${escapeHtml(description)}</p><dl class="binder-detail-stats">${rows.map(([label,value])=>`<div><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd></div>`).join("")}</dl>`;
  if(!dialog.open)dialog.showModal();
}

function renderCollection() {
  const cards = collection.cards ?? [];
  const totalCards = cards.reduce((total, card) => total + Number(card.copies || 0), 0);
  document.getElementById("gTotalPoints").textContent = currentUser ? Number(collection.totalPoints || 0).toLocaleString() : "—";
  document.getElementById("gTotalCards").textContent = currentUser ? totalCards.toLocaleString() : "—";
  document.getElementById("gTotalCleared").textContent = currentUser ? (collection.clearedKeys?.length || 0).toLocaleString() : "—";
  document.getElementById("gBinderStatus").textContent = currentUser
    ? `${totalCards.toLocaleString()} saved card${totalCards === 1 ? "" : "s"} · ${Number(collection.totalPacks || 0).toLocaleString()} packs opened`
    : "Sign in to see your cards.";
  renderPackWallet();

  renderBinder();
  renderCrafting();
  updateTradeForm();

  const recent = collection.recentPulls ?? [];
  document.getElementById("gRecentPulls").innerHTML = recent.length
    ? recent.map((pull) => drawCardMarkup({ ...pull, top0: Number(pull.position) === 0, oddsDenominator: 0 })).join("")
    : `<p class="gacha-empty">${currentUser ? "Your recent pulls will appear here." : "Sign in to keep a pull history."}</p>`;

  app?.setAccountData(collection);
}

function applyOdds(data) {
  app?.setOdds(data.levels);
  const rankedCount = Number(data.rankedCount).toLocaleString();
  const totalCount = data.levels.length.toLocaleString();
  document.getElementById("gPoolCount").textContent = `${rankedCount} ranked · ${totalCount} levels · ${(data.levels.length * 3).toLocaleString()} card variants`;
  document.getElementById("gOddsTotal").textContent = `Ranked pool ${((data.rankedProbability || 0) * 100).toFixed(4)}% · Grandpa Demon pool ${((data.top0Probability || 0) * 100).toFixed(4)}% · Holo: 10% per card · 10× points. Full Art: crafting exclusive · 100× points.`;
}

async function api(path, options = {}) {
  const headers = new Headers(options.headers || {});
  const owner=currentUser?.id,epoch=accountEpoch;
  const token = await accessToken();
  if(owner!==currentUser?.id||epoch!==accountEpoch){throw new Error("Your account changed. Please retry this request.");}
  if (token) headers.set("Authorization", `Bearer ${token}`);
  if (options.body) headers.set("Content-Type", "application/json");
  const response = await fetch(path, { credentials: "same-origin", ...options, headers });
  let body = {};
  try { body = await response.json(); } catch { /* Keep the status message below. */ }
  if (!response.ok) {
    const error = new Error(body.error || "The request could not be completed.");
    error.status = response.status;
    throw error;
  }
  return body;
}


const craftEl=id=>document.getElementById(id);
let craftBusy=false;
function craftChoices(){
  const from=craftEl("gCraftRecipe").value,q=craftEl("gCraftSearch").value.trim().toLowerCase();
  return (currentUser?collection.cards||[]:[]).filter(card=>variantOf(card)===from&&Number(card.copies)>=3&&String(card.levelName||"").toLowerCase().includes(q)).sort((a,b)=>b.points-a.points||String(a.levelName).localeCompare(String(b.levelName)));
}
function renderCrafting(){
  const select=craftEl("gCraftLevel");if(!select)return;
  const previous=select.value,choices=craftChoices();
  craftEl("gCraftSignIn").hidden=!!currentUser;craftEl("gCraftBody").hidden=!currentUser;
  select.innerHTML=choices.length?choices.map(card=>'<option value="'+escapeHtml(card.levelKey)+'">'+escapeHtml(card.levelName)+' · ×'+Number(card.copies).toLocaleString()+'</option>').join(""):'<option value="">No eligible cards</option>';
  if(choices.some(card=>card.levelKey===previous))select.value=previous;
  craftEl("gCraftCount").textContent=choices.length+" eligible card types";renderCraftPreview(choices);
}
function renderCraftPreview(choices){
  const from=craftEl("gCraftRecipe").value,card=(Array.isArray(choices)?choices:craftChoices()).find(c=>c.levelKey===craftEl("gCraftLevel").value),button=craftEl("gCraftSubmit"),preview=craftEl("gCraftPreview");
  button.disabled=craftBusy||!currentUser||!card;button.textContent=from==="holo"?"Craft Full Art":"Craft Holo";
  if(!card){preview.innerHTML='<p class="note">Collect three matching '+(from==="holo"?"Holo":"Standard")+' cards to unlock this recipe.</p>';return;}
  const output={...card,copies:1,isHolo:from==="standard",isFullArt:from==="holo",points:Number(card.points)*10,cardOddsDenominator:from==="holo"?0:Math.round(Number(card.cardOddsDenominator)*9)};
  const show=c=>binderCardMarkup(c).replace('role="button" tabindex="0"','role="img"');
  preview.innerHTML='<div class="craft-material"><small>Consume 3 copies</small>'+show({...card,copies:3})+'</div><b class="craft-arrow">→</b><div class="craft-material"><small>Receive 1 copy</small>'+show(output)+'</div><div class="craft-gain"><b>+'+(output.points-3*Number(card.points)).toLocaleString()+' points</b><small>Net collection gain · '+(Number(card.copies)-3)+' source copies remain</small></div>';
}
async function submitCraft(){
  if(craftBusy||!currentUser)return;
  const from=craftEl("gCraftRecipe").value,card=craftChoices().find(c=>c.levelKey===craftEl("gCraftLevel").value);
  if(!card)return;
  const owner=currentUser.id,epoch=accountEpoch,status=craftEl("gCraftStatus");craftBusy=true;renderCraftPreview();setMessage(status,"Crafting…");
  try{
    const result=await api("/api/gacha/craft",{method:"POST",body:JSON.stringify({levelKey:card.levelKey,from})});
    if(owner!==currentUser?.id||epoch!==accountEpoch)return;
    collectionRequest++;collection=result.collection;renderCollection();setMessage(status,"Crafted "+variantLabel(result.card)+" "+result.card.levelName+"!");
    showCardDetails(cardIdentity(result.card));await Promise.all([loadCollection(),loadLeaderboard()]);
  }catch(error){if(owner===currentUser?.id&&epoch===accountEpoch){setMessage(status,error.message,true);await loadCollection();}}
  finally{craftBusy=false;renderCrafting();}
}
craftEl("gCraftSignIn")?.addEventListener("click",openAuth);
craftEl("gCraftRecipe")?.addEventListener("change",renderCrafting);
craftEl("gCraftSearch")?.addEventListener("input",renderCrafting);
craftEl("gCraftLevel")?.addEventListener("change",renderCraftPreview);
craftEl("gCraftSubmit")?.addEventListener("click",submitCraft);
const tradeEl=id=>document.getElementById(id);
let tradeTargets=[], tradeTargetCards=[], tradeBusy=false, tradeSearchVersion=0;
function tradeStatus(text,error=false){const el=tradeEl("gTradeStatus");if(el){el.textContent=text;el.classList.toggle("trade-error",error);}}
function tradeCardLabel(c){return (c.levelName||c.name||"Unknown card")+" · "+(variantLabel(c))+" · "+Number(c.points||0).toLocaleString()+" pts"+(c.copies?" · ×"+c.copies:"");}

function tradePage(cards,query,variant,page,pageSize=12){
  const q=String(query||"").toLowerCase().trim();
  const matches=cards.filter(c=>{
    if(variant!=="all"&&variant!==variantOf(c))return false;
    const haystack=[c.levelName??c.name,c.rarity,variantOf(c).replace("-"," "),`#${c.position}`,c.position].join(" ").toLowerCase();return q.split(/\s+/).every(word=>haystack.includes(word));
  }).sort((a,b)=>Number(b.points||0)-Number(a.points||0)||Number(b.cardOddsDenominator||0)-Number(a.cardOddsDenominator||0)||String(a.levelName??a.name).localeCompare(String(b.levelName??b.name)));
  const pages=Math.max(1,Math.ceil(matches.length/pageSize)),current=Math.max(0,Math.min(pages-1,Number(page)||0));
  return {cards:matches.slice(current*pageSize,(current+1)*pageSize),total:matches.length,pages,page:current};
}
let draft={player:"",give:"",want:"",pages:{give:0,want:0},loading:false};
const keyForTrade=c=>c.tradeKey||cardIdentity(c);
const tradeDialog=()=>tradeEl("gTradeDialog");
const sidePrefix=side=>side==="give"?"gTradeGive":"gTradeWant";
const sideCards=side=>side==="give"?(currentUser?collection.cards||[]:[]):tradeTargetCards;
const selectedTradeCard=side=>sideCards(side).find(c=>keyForTrade(c)===draft[side]);
function draftStatus(message,error=false){const el=tradeEl("gTradeDraftStatus");if(el){el.textContent=message;el.classList.toggle("trade-error",error);}}
function tradeTile(card,side){
  const key=keyForTrade(card),name=card.levelName??card.name??"Unknown demon",selected=draft[side]===key;
  return `<button type="button" class="trade-tile trade-tier-${rarityClass(card.rarity)}${card.isFullArt?" full-art":card.isHolo?" is-holo":""}${selected?" is-selected":""}" data-trade-side="${side}" data-trade-key="${escapeHtml(key)}" aria-pressed="${selected}" aria-label="Select ${escapeHtml(tradeCardLabel(card))}"><span class="trade-tile-top"><span>${escapeHtml(positionLabel(card.position))}</span><span>×${Number(card.copies||1).toLocaleString()}</span></span>${cardThumbMarkup(card.levelKey??card.key,name,true)}<span class="trade-tile-name">${escapeHtml(name)}</span><span class="trade-tile-tags">${rarityMarkup(card.rarity)}<span>${variantLabel(card)}</span></span><span class="trade-tile-points">${Number(card.points||0).toLocaleString()} pts</span></button>`;
}
function renderTradeSide(side){
  const p=sidePrefix(side),grid=tradeEl(p+"Grid");if(!grid)return;
  const result=tradePage(sideCards(side),tradeEl(p+"Search").value,tradeEl(p+"Filter").value,draft.pages[side]);
  draft.pages[side]=result.page;
  grid.innerHTML=side==="want"&&draft.loading?'<p class="trade-picker-empty">Loading their cards…</p>':result.cards.length?result.cards.map(c=>tradeTile(c,side)).join(""):'<p class="trade-picker-empty">No matching cards.</p>';
  tradeEl(p+"Count").textContent=result.total.toLocaleString()+" card types";
  tradeEl(p+"Page").textContent=(result.page+1)+" / "+result.pages;
  tradeEl(p+"Prev").disabled=result.page===0;tradeEl(p+"Next").disabled=result.page>=result.pages-1;
}
function renderTradePreview(){
  const give=selectedTradeCard("give"),want=selectedTradeCard("want");
  for(const [side,card] of [["give",give],["want",want]]){
    const el=tradeEl(sidePrefix(side)+"Preview");if(!el)continue;
    el.innerHTML=card?`<div class="trade-preview-card">${cardThumbMarkup(card.levelKey??card.key,card.levelName??card.name,true)}<div><b>${escapeHtml(card.levelName??card.name)}</b><span>${variantLabel(card)} · ${escapeHtml(card.rarity||"Common")}</span><strong>${Number(card.points||0).toLocaleString()} pts</strong></div><button type="button" class="trade-clear" data-trade-clear="${side}" aria-label="Remove selected card">×</button></div>`:'<p class="trade-preview-empty">Select a card</p>';
  }
  const delta=Number(want?.points||0)-Number(give?.points||0),balance=tradeEl("gTradeDifference");
  if(balance)balance.textContent=give&&want?"Your point change: "+(delta>0?"+":"")+delta.toLocaleString():"Select one card from each side";
  const send=tradeEl("gTradeSend");
  if(send)send.disabled=tradeBusy||!currentUser||draft.loading||!give||!want||draft.give===draft.want;
}
function renderTradePicker(){renderTradeSide("give");renderTradeSide("want");renderTradePreview();}
function updateTradeForm(){
  if(!tradeEl("gTradeBody"))return;
  tradeEl("gTradeBody").hidden=!currentUser;tradeEl("gTradeSignIn").hidden=!!currentUser;
  if(tradeDialog()?.open)renderTradePicker();
}
function resetTradeUI(){
  tradeSearchVersion++;tradeTargets=[];tradeTargetCards=[];
  draft={player:"",give:"",want:"",pages:{give:0,want:0},loading:false};
  if(!tradeEl("gTradeBody"))return;
  if(tradeDialog()?.open)tradeDialog().close();
  tradeEl("gTradePlayerResults").replaceChildren();
  tradeEl("gTradeOffers").replaceChildren();tradeEl("gTradeSearch").value="";tradeStatus("");
}
async function findTradePlayers(){
  const query=tradeEl("gTradeSearch").value.trim(),version=++tradeSearchVersion,owner=currentUser?.id;
  if(!query||!owner){tradeStatus("Enter a player's display name.");return;}
  tradeStatus("Searching…");
  try{
    const data=await api("/api/trades/players?q="+encodeURIComponent(query));
    if(version!==tradeSearchVersion||owner!==currentUser?.id)return;
    tradeTargets=data.players||[];
    tradeEl("gTradePlayerResults").innerHTML=tradeTargets.map(p=>`<button type="button" class="trade-player-result" data-trade-player="${escapeHtml(p.id)}"><span>${escapeHtml(p.name)}</span><span aria-hidden="true">Trade →</span></button>`).join("");
    tradeTargetCards=[];tradeStatus(tradeTargets.length?"Select a player to open the trade window.":"No matching players with cards.");
  }catch(error){if(version===tradeSearchVersion)tradeStatus(error.message,true);}
}
async function selectTradePlayer(playerId){
  const id=playerId,version=++tradeSearchVersion,owner=currentUser?.id,dialog=tradeDialog();
  if(!id||!owner||!dialog)return;
  tradeTargetCards=[];draft={player:id,give:"",want:"",pages:{give:0,want:0},loading:true};
  const name=tradeTargets.find(p=>p.id===id)?.name||"Player";
  tradeEl("gTradeDialogTitle").textContent="Trade with "+name;tradeEl("gTradePartnerName").textContent=name+"'s cards";
  for(const side of ["give","want"]){const p=sidePrefix(side);tradeEl(p+"Search").value="";tradeEl(p+"Filter").value="all";}
  draftStatus("Loading their collection…");
  if(!dialog.open)dialog.showModal();renderTradePicker();
  try{
    const data=await api("/api/trades/cards?player="+encodeURIComponent(id));
    if(version!==tradeSearchVersion||owner!==currentUser?.id||draft.player!==id||!dialog.open)return;
    tradeTargetCards=data.cards||[];draft.loading=false;
    draftStatus(tradeTargetCards.length?"Select one card from each collection.":"This player has no available cards.");renderTradePicker();
  }catch(error){if(version===tradeSearchVersion&&dialog.open){draft.loading=false;draftStatus(error.message,true);renderTradePicker();}}
}
async function loadTrades(){
  const owner=currentUser?.id,box=tradeEl("gTradeOffers");
  if(!owner||!box)return;
  try{
    const data=await api("/api/trades");
    if(owner!==currentUser?.id)return;
    const trades=data.trades||[];
    box.innerHTML=trades.length?trades.map(t=>{
      const incoming=t.direction==="incoming", pending=t.status==="pending";
      const give=incoming?t.requested:t.offered,receive=incoming?t.offered:t.requested;
      return `<article class="trade-offer"><div class="trade-heading"><b>${escapeHtml(t.player)}</b><span>${incoming?"Incoming":"Outgoing"} · ${escapeHtml(t.status)}</span></div><div class="trade-swap"><div><small>You give</small><b>${escapeHtml(give?tradeCardLabel(give):"Unavailable card")}</b></div><div><small>You receive</small><b>${escapeHtml(receive?tradeCardLabel(receive):"Unavailable card")}</b></div></div>${pending?`<div class="trade-actions">${incoming?`<button type="button" class="pri" data-trade-action="accept" data-trade-id="${escapeHtml(t.id)}">Accept</button><button type="button" data-trade-action="decline" data-trade-id="${escapeHtml(t.id)}">Decline</button>`:`<button type="button" data-trade-action="cancel" data-trade-id="${escapeHtml(t.id)}">Cancel offer</button>`}</div>`:""}</article>`;
    }).join(""):'<p class="gacha-empty">No trade offers yet.</p>';
  }catch(error){if(owner===currentUser?.id)tradeStatus(error.message,true);}
}
async function sendTrade(){
  if(tradeBusy||!currentUser||!tradeDialog()?.open)return;
  const recipient=draft.player,offered=draft.give,requested=draft.want;
  if(!recipient||!selectedTradeCard("give")||!selectedTradeCard("want")){draftStatus("Select a player and both cards.",true);return;}
  if(offered===requested){draftStatus("Choose two different card variants.",true);return;}
  const owner=currentUser.id;tradeBusy=true;renderTradePreview();
  try{
    await api("/api/trades",{method:"POST",body:JSON.stringify({recipient,offered,requested})});
    if(owner!==currentUser?.id)return;
    tradeDialog().close();tradeStatus("Offer sent. Your cards stay yours until the other player accepts.");await loadTrades();
  }catch(error){if(owner===currentUser?.id)draftStatus(error.message,true);}
  finally{tradeBusy=false;updateTradeForm();}
}
async function actOnTrade(event){
  const button=event.target.closest("[data-trade-action]");
  if(!button||tradeBusy||!currentUser)return;
  const action=button.dataset.tradeAction,owner=currentUser.id;
  if(action==="accept"&&!window.confirm("Accept this exchange? Both cards will be transferred immediately."))return;
  tradeBusy=true;button.disabled=true;updateTradeForm();
  try{
    await api("/api/trades/"+encodeURIComponent(button.dataset.tradeId),{method:"POST",body:JSON.stringify({action})});
    if(owner!==currentUser?.id)return;
    tradeStatus(action==="accept"?"Trade completed! Your binder and points have been updated.":action==="decline"?"Offer declined.":"Offer cancelled.");
    await Promise.all([loadTrades(),loadCollection(),loadLeaderboard()]);
    if(tradeDialog()?.open&&draft.player)await selectTradePlayer(draft.player);
  }catch(error){if(owner===currentUser?.id){tradeStatus(error.message,true);await loadTrades();}}
  finally{tradeBusy=false;button.disabled=false;updateTradeForm();}
}

const leaderboardList = document.getElementById("gLeaderboard");
const leaderboardStatus = document.getElementById("gLeaderStatus");

async function loadLeaderboard() {
  try {
    const { players } = await api("/api/leaderboard");
    leaderboardList.innerHTML = players.length
      ? players.map((player) => `<li><span class="leader-rank">#${Number(player.rank)}</span><b class="leader-name">${escapeHtml(player.name)}</b><span class="leader-score">${Number(player.points).toLocaleString()} pts · ${Number(player.cards).toLocaleString()} cards</span></li>`).join("")
      : `<li class="gacha-empty">No pilots on the board yet. Open a pack to be first.</li>`;
    setText(leaderboardStatus, players.length ? `Top ${players.length} by collection points` : "No pilots yet.");
  } catch {
    setText(leaderboardStatus, "The leaderboard could not be loaded.");
  }
}

async function loadCollection() {
  const owner=currentUser?.id,epoch=accountEpoch,request=++collectionRequest;
  if (!owner) {collection=emptyCollection();renderCollection();return;}
  const isCurrent=()=>epoch===accountEpoch&&owner===currentUser?.id&&request===collectionRequest;
  try {
    const next=await api("/api/collection");
    if(!isCurrent())return false;
    collection=next;renderCollection();return true;
  } catch(error) {
    if(!isCurrent())return false;
    if(error.status===401){await syncUser(null);return false;}
    setMessage(document.getElementById("gGachaMessage"),"Your collection could not be loaded. Use Refresh collection to try again.",true);return false;
  }
}

function updateAuthView() {
  const signedIn = Boolean(currentUser);
  accountButton.textContent = signedIn ? "My account" : "Sign in";
  accountButton.setAttribute("aria-label", signedIn ? `Account: ${currentUser.user_metadata?.full_name || currentUser.name || currentUser.email}` : "Sign in or create an account");
  document.getElementById("gAuthTitle").textContent = signedIn ? "Your pilot account" : "Save your collection";
  document.getElementById("gAccountSummary").hidden = !signedIn;
  document.getElementById("gAuthOptions").hidden = signedIn;
  document.getElementById("gSignOut").hidden = !signedIn;
  document.getElementById("gAccountEmail").textContent = signedIn ? (currentUser.user_metadata?.full_name || currentUser.name || currentUser.email || "Signed in") : "";
  const signedInMessage = document.getElementById("gAuthIntro");
  signedInMessage.textContent = signedIn
    ? "Your packs, gacha collection, and cleared levels are saved to this account."
    : "Your packs, holo cards, points, and cleared levels follow your account.";
  document.getElementById("gDrawOne").disabled = !signedIn || busy;
  document.getElementById("gDrawAll").disabled = !signedIn || busy;
  renderPackWallet();
}

async function syncUser(user) {
  if(currentUser?.id!==user?.id){
    accountEpoch++;collectionRequest++;collection=emptyCollection();progressPending.clear();binderLimit=0;
    resetTradeUI();if(craftEl("gCraftStatus"))craftEl("gCraftStatus").textContent="";if(craftEl("gCraftSearch"))craftEl("gCraftSearch").value="";latestDraws=[];latestPackCount=0;showAllPulls=false;renderLatestPulls();document.getElementById("gCardDialog")?.close();
  }
  currentUser=user??null;
  const epoch=accountEpoch;
  updateAuthView();renderCollection();
  setMessage(document.getElementById("gGachaMessage"),currentUser?"Loading your saved collection…":"Sign in to store packs, save cards, and track cleared levels.");
  const loaded=await loadCollection();
  if(epoch!==accountEpoch)return;
  updateTradeForm();
  if(currentUser&&tradeEl("gTradePanel")?.open)void loadTrades();
  if(loaded)setMessage(document.getElementById("gGachaMessage"),"Packs, cards, and progress are saved to your account.");
}

async function showSettings() {
  const googleButton = document.getElementById("gGoogleLogin");
  const providerNote = document.getElementById("gGoogleStatus");
  try {
    const settings = await getSettings();
    const googleEnabled = Boolean(settings.providers?.google);
    googleButton.disabled = !googleEnabled;
    googleButton.dataset.unavailable = String(!googleEnabled);
    providerNote.textContent = googleEnabled ? "Google sign-in is ready." : "Google sign-in needs the Google provider enabled for this site.";
    const signupButton = document.querySelector('[data-auth-mode="signup"]');
    signupButton.disabled = Boolean(settings.disableSignup);
    if (settings.disableSignup && authMode === "signup") setAuthMode("login");
  } catch {
    googleButton.disabled = true;
    googleButton.dataset.unavailable = "true";
    providerNote.textContent = "Login service is not available yet.";
  }
}

async function submitEmail(event) {
  event.preventDefault();
  if (busy) return;
  const values = new FormData(emailForm);
  const email = String(values.get("email") || "").trim();
  const password = String(values.get("password") || "");
  const name = String(values.get("name") || "").trim();
  setBusy(true);
  setMessage(authMessage, authMode === "signup" ? "Creating your account…" : "Signing in…");
  try {
    if (authMode === "signup") {
      const user = await signup(email, password, { full_name: name });
      if (user.emailVerified) {
        await syncUser(user);
        closeAuth();
      } else {
        setMessage(authMessage, "Check your email to confirm your account, then sign in.");
      }
    } else {
      const user = await login(email, password);
      await syncUser(user);
      closeAuth();
    }
  } catch (error) {
    const messages = { 401: "That email or password did not match.", 403: "Signups are currently disabled.", 422: "Check the email and password fields and try again.", 429: "Please wait a little before trying again." };
    setMessage(authMessage, messages[error.status] || error.message || "Sign-in failed. Please try again.", true);
  } finally {
    setBusy(false);
    updateAuthView();
  }
}

async function pull(drawAll = false) {
  if (!currentUser) {
    openAuth();
    return;
  }
  if (busy) return;
  const message = document.getElementById("gGachaMessage");
  const owner=currentUser.id,epoch=accountEpoch;
  setBusy(true);
  setMessage(message, drawAll ? "Opening every stored pack…" : "Opening your pack…");
  try {
    const result = await api("/api/gacha/draw", { method: "POST", body: JSON.stringify(drawAll ? { all: true } : { count: 1 }) });
    if(owner!==currentUser?.id||epoch!==accountEpoch)return;
    latestDraws = result.draws;
    latestPackCount = Number(result.packsOpened) || 0;
    showAllPulls = false;
    renderLatestPulls();
    const awarded = result.draws.reduce((total, card) => total + Number(card.points), 0);
    const packs = Number(result.packsOpened) || 0;
    setMessage(message, `${packs} pack${packs === 1 ? "" : "s"} opened · ${result.draws.length} card${result.draws.length === 1 ? "" : "s"} saved · ${awarded.toLocaleString()} points added.`);
    await Promise.all([loadCollection(), loadLeaderboard()]);
  } catch (error) {
    if(owner!==currentUser?.id||epoch!==accountEpoch)return;
    setMessage(message, error.status === 401 ? "Your session expired. Sign in again to draw." : error.message, true);
    if (error.status === 401) {
      await syncUser(null);
      openAuth();
    } else if (error.status === 409) await loadCollection();
  } finally {
    setBusy(false);
    updateAuthView();
  }
}

async function toggleProgress(levelKey) {
  if(!currentUser){openAuth();return;}
  if(progressPending.has(levelKey))return;
  const owner=currentUser.id,epoch=accountEpoch;
  const cleared=!(collection.clearedKeys||[]).includes(levelKey);
  progressPending.add(levelKey);
  const notice=document.getElementById("gArchiveNotice");
  const setNotice=(text,error=false)=>{if(!notice)return;notice.hidden=false;notice.textContent=text;notice.classList.toggle("is-error",error);};
  try{
    await api("/api/progress",{method:"POST",body:JSON.stringify({levelKey,cleared})});
    if(owner!==currentUser?.id||epoch!==accountEpoch)return;
    collectionRequest++;
    const keys=new Set(collection.clearedKeys||[]);if(cleared)keys.add(levelKey);else keys.delete(levelKey);
    collection={...collection,clearedKeys:[...keys]};renderCollection();
    setNotice(cleared?"Level marked cleared.":"Level removed from cleared progress.");
    void loadCollection();
  }catch(error){if(owner===currentUser?.id&&epoch===accountEpoch)setNotice(error.message,true);}
  finally{if(epoch===accountEpoch)progressPending.delete(levelKey);}
}

document.getElementById("gGoogleLogin").addEventListener("click", async () => {
  setMessage(authMessage, "Opening Google sign-in…");
  try { await oauthLogin("google"); }
  catch (error) { setMessage(authMessage, error.message || "Google sign-in could not start.", true); }
});
emailForm.addEventListener("submit", submitEmail);
document.querySelectorAll("[data-auth-mode]").forEach((button) => button.addEventListener("click", () => setAuthMode(button.dataset.authMode)));
document.querySelectorAll("[data-close-auth]").forEach((button) => button.addEventListener("click", closeAuth));
document.getElementById("gSignOut").addEventListener("click", async () => {
  setBusy(true);
  try { await logout(); await syncUser(null); closeAuth(); }
  catch { setMessage(authMessage, "Sign-out could not be completed. Please try again.", true); }
  finally { setBusy(false); updateAuthView(); }
});
accountButton.addEventListener("click", openAuth);
tradeEl("gTradeSignIn")?.addEventListener("click",openAuth);
tradeEl("gTradeFind")?.addEventListener("click",findTradePlayers);
tradeEl("gTradeSearch")?.addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();findTradePlayers();}});
tradeEl("gTradePlayerResults")?.addEventListener("click",event=>{const button=event.target.closest("[data-trade-player]");if(button&&tradeTargets.some(p=>p.id===button.dataset.tradePlayer))void selectTradePlayer(button.dataset.tradePlayer);});
tradeEl("gTradeSearch")?.addEventListener("input",()=>{tradeSearchVersion++;tradeTargets=[];tradeEl("gTradePlayerResults").replaceChildren();tradeStatus("");});
tradeEl("gTradeClose")?.addEventListener("click",()=>{if(!tradeBusy)tradeDialog()?.close();});
tradeDialog()?.addEventListener("cancel",event=>{if(tradeBusy)event.preventDefault();});
tradeDialog()?.addEventListener("close",()=>{tradeSearchVersion++;draft.player="";draft.give="";draft.want="";tradeTargetCards=[];});
for(const side of ["give","want"]){
  const p=sidePrefix(side);
  for(const [suffix,event] of [["Search","input"],["Filter","change"]])tradeEl(p+suffix)?.addEventListener(event,()=>{draft.pages[side]=0;renderTradeSide(side);});
  tradeEl(p+"Prev")?.addEventListener("click",()=>{draft.pages[side]--;renderTradeSide(side);});
  tradeEl(p+"Next")?.addEventListener("click",()=>{draft.pages[side]++;renderTradeSide(side);});
  tradeEl(p+"Grid")?.addEventListener("click",event=>{
    const button=event.target.closest("[data-trade-key]");if(!button||tradeBusy)return;
    const key=button.dataset.tradeKey;if(!sideCards(side).some(card=>keyForTrade(card)===key))return;
    draft[side]=draft[side]===key?"":key;renderTradeSide(side);renderTradePreview();
    const same=!!(draft.give&&draft.want&&draft.give===draft.want);
    draftStatus(same?"Choose two different card variants.":"",same);
  });
}
tradeEl("gTradePreview")?.addEventListener("click",event=>{const button=event.target.closest("[data-trade-clear]");if(!button||tradeBusy)return;const side=button.dataset.tradeClear;if(side!=="give"&&side!=="want")return;draft[side]="";renderTradeSide(side);renderTradePreview();draftStatus("");});
tradeEl("gTradeSend")?.addEventListener("click",sendTrade);
tradeEl("gTradeRefresh")?.addEventListener("click",()=>{void Promise.all([loadTrades(),loadCollection(),loadLeaderboard()]);});
document.getElementById("gRefreshCollection")?.addEventListener("click",async()=>{if(!currentUser){openAuth();return;}const button=document.getElementById("gRefreshCollection");button.disabled=true;try{const [loaded]=await Promise.all([loadCollection(),loadLeaderboard()]);if(loaded)setMessage(document.getElementById("gGachaMessage"),"Collection refreshed.");}finally{button.disabled=false;}});
let lastVisibleRefresh=0;
document.addEventListener("visibilitychange",()=>{if(!document.hidden&&currentUser&&Date.now()-lastVisibleRefresh>15000){lastVisibleRefresh=Date.now();void loadCollection();if(tradeEl("gTradePanel")?.open)void loadTrades();}});
tradeEl("gTradeOffers")?.addEventListener("click",actOnTrade);
tradeEl("gTradePanel")?.addEventListener("toggle",()=>{if(tradeEl("gTradePanel").open&&currentUser){void loadTrades();updateTradeForm();}});
const binderGrid=document.getElementById("gInventory");
if(binderGrid && typeof ResizeObserver!=="undefined"){
  new ResizeObserver(()=>{if(binderGrid.clientWidth>0 && getBinderPageSize(binderGrid)!==binderPageSize)renderBinder();}).observe(binderGrid);
}
document.getElementById("gBinderSearch")?.addEventListener("input",()=>{binderLimit=0;renderBinder();});
document.getElementById("gBinderMore")?.addEventListener("click",()=>{binderLimit+=binderPageSize;renderBinder();});
document.getElementById("gPullMore")?.addEventListener("click",()=>{showAllPulls=!showAllPulls;renderLatestPulls();});
document.getElementById("gBinderVariant")?.addEventListener("change",()=>{binderLimit=0;renderBinder();});
document.getElementById("gCardClose")?.addEventListener("click",()=>document.getElementById("gCardDialog").close());
for(const id of ["gInventory","gPullResults","gRecentPulls"]){
  const grid=document.getElementById(id);
  grid?.addEventListener("click",event=>{const card=event.target.closest("[data-card-detail]");if(card)showCardDetails(card.dataset.cardDetail);});
  grid?.addEventListener("keydown",event=>{const card=event.target.closest("[data-card-detail]");if(card&&(event.key==="Enter"||event.key===" ")){event.preventDefault();showCardDetails(card.dataset.cardDetail);}});
}
document.getElementById("gDrawOne").addEventListener("click", () => pull(false));
document.getElementById("gDrawAll").addEventListener("click", () => pull(true));
root.addEventListener("click", (event) => {
  const button = event.target.closest("[data-progress-key]");
  if (!button) return;
  event.preventDefault();
  event.stopPropagation();
  toggleProgress(button.dataset.progressKey);
});

document.querySelectorAll("[data-t]").forEach((button) => {
  button.addEventListener("click", () => {
    if (button.dataset.t === "gacha" && !currentUser) setMessage(document.getElementById("gGachaMessage"), "Sign in to save cards, points, and your cleared levels.");
  });
});

setAuthMode("login");
updateAuthView();
const accountRoute = window.location.pathname.replace(/\/+$/, "");
if (accountRoute === "/signup") {
  setAuthMode("signup");
  openAuth();
} else if (accountRoute === "/login") {
  openAuth();
}
onAuthChange((_event, user) => { void syncUser(user); });

try {
  const callback = await handleAuthCallback();
  if (callback?.user) setMessage(authMessage, "Signed in successfully.");
} catch {
  setMessage(authMessage, "The sign-in callback could not be completed. Please try again.", true);
}

await app?.ready;
// These three startup requests don't depend on each other, so run them together.
await Promise.all([
  (async () => {
    try {
      const response=await fetch("/api/gacha/odds?compact=1",{credentials:"omit"});
      if(!response.ok)throw Error("Card odds unavailable");
      applyOdds(await response.json());
    } catch {
      document.getElementById("gOddsTotal").textContent = "The card odds are still loading.";
    }
  })(),
  (async () => {
    try {
      await syncUser(await getUser());
    } catch {
      await syncUser(null);
    }
  })(),
  showSettings(),
]);

let initialLeaderboardLoaded=false;
function visibleGacha(){
  if(document.getElementById("gacha").hidden)return;
  if(!initialLeaderboardLoaded){initialLeaderboardLoaded=true;void loadLeaderboard();}
  renderPackWallet();
}
window.addEventListener("gll:tab",visibleGacha);visibleGacha();
setInterval(() => {
  if (!currentUser || document.hidden) return;
  const nextPackAt = Date.parse(collection.nextPackAt || "");
  if (Number.isFinite(nextPackAt) && Date.now() >= nextPackAt && !packRefreshPending && Date.now() >= packRefreshRetryAt) {
    packRefreshPending = true;
    packRefreshRetryAt = Date.now() + 5000;
    void loadCollection().finally(() => { packRefreshPending = false; });
    return;
  }
  if(!document.getElementById("gacha").hidden)renderPackWallet();
}, 1000);

