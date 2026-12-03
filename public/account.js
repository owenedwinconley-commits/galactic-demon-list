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
  return ["common", "uncommon", "rare", "epic", "legendary", "mythic"].includes(value) ? value : "common";
}

function rarityMarkup(rarity) {
  const label = ["Common", "Uncommon", "Rare", "Epic", "Legendary", "Mythic"].find((item) => item.toLowerCase() === rarityClass(rarity)) || "Common";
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
  const balance = currentUser ? Math.max(0, Math.min(capacity, Number(collection.packBalance) || 0)) : 0;
  const countLabel = currentUser ? balance.toLocaleString() : "—";
  setText(count, countLabel);
  setText(capacityLabel, `of ${capacity}`);
  setText(artworkCount, countLabel);
  setText(artworkCapacity, capacity.toLocaleString());
  meter.setAttribute("aria-valuemax", String(capacity));
  meter.setAttribute("aria-valuenow", String(balance));
  meterFill.style.setProperty("--pack-fill", `${(balance / capacity) * 100}%`);

  if (!currentUser) setText(timer, "Sign in to store and open packs.");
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

function cardThumbMarkup(key, name) {
  return app?.cardThumb(key, name) ?? `<span class="thumb" aria-hidden="true"></span>`;
}

function drawCardMarkup(card) {
  const isHolo = Boolean(card.isHolo);
  const key = card.key ?? card.levelKey;
  const label = card.top0 ? "TOP 0" : positionLabel(card.position);
  const name = card.name ?? card.levelName ?? "Unknown demon";
  const denominator = Number(card.cardOddsDenominator || card.oddsDenominator || 0);
  const odds = denominator > 0 ? `1 in ${denominator.toLocaleString()} card odds` : "saved pull";
  return `<article class="gacha-result-card${isHolo ? " holo" : ""}">
    ${cardThumbMarkup(key, name)}
    <div><small>${isHolo ? "Holo card" : "Demon card"} · ${label}</small>${rarityMarkup(card.rarity)}<b>${escapeHtml(name)}</b><span>${Number(card.points).toLocaleString()} points · ${odds}</span>${top0InfoMarkup(app?.cardInfo(key))}</div>
  </article>`;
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

  const inventory = [...cards].sort((a, b) => Number(a.position) - Number(b.position) || Number(a.isHolo) - Number(b.isHolo));
  document.getElementById("gInventory").innerHTML = inventory.length
    ? inventory.map((card) => `<article class="inventory-card${card.isHolo ? " holo" : ""}">${cardThumbMarkup(card.levelKey, card.levelName)}<div class="inv-body"><b>${escapeHtml(card.levelName)}</b><strong>×${Number(card.copies).toLocaleString()}</strong>${rarityMarkup(card.rarity)}<span>${card.isHolo ? "Holo" : "Standard"} · ${positionLabel(card.position)}</span>${top0InfoMarkup(app?.cardInfo(card.levelKey))}</div></article>`).join("")
    : `<p class="gacha-empty">${currentUser ? "Your binder is empty. Open a pack to start your collection." : "Sign in to save and view your collection."}</p>`;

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
  document.getElementById("gPoolCount").textContent = `${rankedCount} ranked · ${totalCount} levels · ${(data.levels.length * 2).toLocaleString()} card variants`;
  document.getElementById("gOddsTotal").textContent = `Ranked pool ${((data.rankedProbability || 0) * 100).toFixed(4)}% = ${(data.probabilityTotal * 100).toFixed(5)}% total chance. Holo: 10% of each level’s odds.`;
}

async function api(path, options = {}) {
  const headers = new Headers(options.headers || {});
  const token = await accessToken();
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
  if (!currentUser) {
    collection = emptyCollection();
    renderCollection();
    return;
  }
  try {
    collection = await api("/api/collection");
    renderCollection();
  } catch (error) {
    if (error.status === 401) {
      currentUser = null;
      collection = emptyCollection();
      updateAuthView();
      renderCollection();
      return;
    }
    setMessage(authMessage, "Your collection could not be loaded. Please try again.", true);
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
  currentUser = user ?? null;
  updateAuthView();
  await loadCollection();
  setMessage(document.getElementById("gGachaMessage"), currentUser
    ? "Packs, cards, and progress are saved to your account."
    : "Sign in to store packs, save cards, and track cleared levels.");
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
  setBusy(true);
  setMessage(message, drawAll ? "Opening every stored pack…" : "Opening your pack…");
  try {
    const result = await api("/api/gacha/draw", { method: "POST", body: JSON.stringify(drawAll ? { all: true } : { count: 1 }) });
    document.getElementById("gPullResults").innerHTML = result.draws.map(drawCardMarkup).join("");
    const awarded = result.draws.reduce((total, card) => total + Number(card.points), 0);
    const packs = Number(result.packsOpened) || 0;
    setMessage(message, `${packs} pack${packs === 1 ? "" : "s"} opened · ${result.draws.length} card${result.draws.length === 1 ? "" : "s"} saved · ${awarded.toLocaleString()} points added.`);
    await Promise.all([loadCollection(), loadLeaderboard()]);
  } catch (error) {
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
  if (!currentUser) {
    openAuth();
    return;
  }
  const cleared = !(collection.clearedKeys || []).includes(levelKey);
  try {
    await api("/api/progress", { method: "POST", body: JSON.stringify({ levelKey, cleared }) });
    const keys = new Set(collection.clearedKeys || []);
    if (cleared) keys.add(levelKey);
    else keys.delete(levelKey);
    collection = { ...collection, clearedKeys: [...keys] };
    renderCollection();
  } catch (error) {
    setMessage(document.getElementById("gGachaMessage"), error.message, true);
  }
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
      applyOdds(await api("/api/gacha/odds"));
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
  loadLeaderboard(),
  showSettings(),
]);

setInterval(() => {
  if (!currentUser) return;
  const nextPackAt = Date.parse(collection.nextPackAt || "");
  if (Number.isFinite(nextPackAt) && Date.now() >= nextPackAt && !packRefreshPending && Date.now() >= packRefreshRetryAt) {
    packRefreshPending = true;
    packRefreshRetryAt = Date.now() + 5000;
    void loadCollection().finally(() => { packRefreshPending = false; });
    return;
  }
  renderPackWallet();
}, 1000);

