import * as THREE from 'three';
// Avvio del gioco: menu, scelta del mazzo, allenamento contro il computer e partite online su invito.
import { Game, DT, REG_TIME } from './game/engine.js';
import { createAI } from './game/ai.js';
import { CARDS, CARD_IDS, DEFAULT_DECKS } from './game/cards.js';
import { createScene, buildTower } from './render/scene.js';
import { Actors } from './render/actors.js';
import { ModelLibrary } from './render/models.js';
import { NetSession, cleanCode, shareLink, DEFAULT_DELAY, DELAY_2V2 } from './net/net.js';
import { unlockAudio, play as sfx, audioSettings, setSfx, setMusic } from './audio/sfx.js';
import { SoundDirector } from './audio/director.js';
import { playMusic, resumeMusic } from './audio/music.js';
import { DOUBLE_AT } from './game/engine.js';
import { loadProfile, saveProfile, sanitize, avatarUrl, photoToAvatar, FRIENDS } from './profile.js';
import { acct, configured, loggedIn, ready, myName, initAccount, loginGoogle, logout, rpc, errText, onAccount, refreshAccount, suggestedName } from './account/account.js';

// al ritorno dalla pagina di Google l'indirizzo contiene l'accesso: va letto prima di tutto il resto
initAccount();

const $ = (s) => document.querySelector(s);
let myTeam = 0; // squadra (0 in basso, 1 in alto)
let mySeat = 0; // posto in partita: nell'1v1 coincide con la squadra, nel 2v2 va da 0 a 3
// sfida ranked in corso (vedi la sezione "ranked" piu' sotto): dichiarate qui perche' servono gia' all'avvio
let rk = null;
let lastRanked = false;
const rkDismissed = new Set();
let menuCastles = null; // castelli finti dietro al menu (vedi la sezione "menu" in fondo)
let menuAngle = 0.35;

// ---------------------------------------------------------------- mazzo salvato
const DECK_KEY = 'arena-amici-mazzo';
function loadDeck() {
  try {
    const d = JSON.parse(localStorage.getItem(DECK_KEY));
    if (Array.isArray(d) && d.length === 8 && d.every((k) => CARDS[k])) return d;
  } catch { /* nessun mazzo salvato */ }
  return [...DEFAULT_DECKS[0]];
}
function saveDeck(d) {
  try { localStorage.setItem(DECK_KEY, JSON.stringify(d)); } catch { /* memoria non disponibile */ }
}
let myDeck = loadDeck();

// ---------------------------------------------------------------- carte (HTML)
function cardEl(key, { mini = false, desc = false } = {}) {
  const c = CARDS[key];
  const el = document.createElement('div');
  el.className = 'card' + (mini ? ' mini' : '');
  el.style.setProperty('--c', c.color);
  el.dataset.key = key;
  el.innerHTML = `<div class="pic" style="background-image:url('${c.pic}')"></div><div class="cost"><b>${c.cost}</b></div><div class="name">${c.name}</div><div class="role">${c.role}</div>` +
    (desc ? `<span class="desc">${c.desc}</span>` : '');
  return el;
}

// ---------------------------------------------------------------- schermate
function show(id) {
  for (const s of ['#menu', '#deck', '#profile', '#online', '#ranked', '#board', '#result']) $(s).classList.toggle('hidden', s !== id);
  if (id === '#menu') { renderDeckStrip(); buildMenuCastles(); }
  syncToast();
  $('#game-ui').classList.toggle('hidden', id !== '#game');
  if (id !== '#game' && id !== '#result') playMusic('menu', { restart: false });
}

function renderDeckScreen() {
  const grid = $('#deck-grid');
  grid.innerHTML = '';
  for (const key of CARD_IDS) {
    const el = cardEl(key, { desc: true });
    el.classList.toggle('in', myDeck.includes(key));
    el.addEventListener('click', () => {
      if (myDeck.includes(key)) myDeck = myDeck.filter((k) => k !== key);
      else if (myDeck.length < 8) myDeck.push(key);
      if (myDeck.length === 8) saveDeck(myDeck);
      renderDeckScreen();
    });
    grid.appendChild(el);
  }
  $('#deck-count').textContent = `${myDeck.length}/8`;
  $('#deck-count').classList.toggle('full', myDeck.length === 8);
  const avg = myDeck.reduce((s, k) => s + CARDS[k].cost, 0) / Math.max(1, myDeck.length);
  $('#deck-avg').innerHTML = `<b>${avg.toFixed(1).replace('.', ',')}</b> elisir medio`;
  // le 8 caselle del mazzo: le carte scelte, poi i posti vuoti (si tocca per togliere)
  const slots = $('#deck-slots');
  slots.innerHTML = '';
  for (let i = 0; i < 8; i++) {
    const key = myDeck[i];
    if (!key) { const e = document.createElement('div'); e.className = 'slot-empty'; slots.appendChild(e); continue; }
    const el = cardEl(key, { mini: true });
    el.addEventListener('click', () => { myDeck = myDeck.filter((k) => k !== key); renderDeckScreen(); });
    slots.appendChild(el);
  }
}

$('#btn-deck').onclick = () => { renderDeckScreen(); show('#deck'); };
$('#deck-back').onclick = () => {
  if (myDeck.length !== 8) { alertBanner('Il mazzo deve avere 8 carte'); return; }
  show('#menu');
};
$('#btn-train').onclick = () => startTraining();
$('#btn-again').onclick = () => {
  if (lastRanked) { endGame(); openRanked(); startSearch(); } else if (mode === 'online') { endGame(); openOnline(); } else startTraining();
};
$('#btn-menu').onclick = () => { endGame(); rk = null; show('#menu'); };
$('#btn-quit').onclick = () => {
  if (mode === 'online' && game && !game.over && !confirmQuit()) return;
  // ranked: chi si arrende perde
  if (rk && rk.matchId && game && !game.over) reportRanked(1 - myTeam);
  rk = null;
  endGame(); show('#menu');
};

let quitArmed = 0;
function confirmQuit() {
  // nessuna finestra di conferma: un secondo tocco entro 2 secondi conferma l'uscita
  if (performance.now() - quitArmed < 2000) return true;
  quitArmed = performance.now();
  banner('Tocca di nuovo "Esci" per arrenderti', 1800);
  return false;
}

function alertBanner(text) {
  const b = document.createElement('div');
  b.textContent = text;
  Object.assign(b.style, { position: 'fixed', bottom: '20px', left: '50%', transform: 'translateX(-50%)', background: '#c92a2a', padding: '8px 14px', borderRadius: '10px', zIndex: 50 });
  document.body.appendChild(b);
  setTimeout(() => b.remove(), 1800);
}

// ---------------------------------------------------------------- profilo
let profile = loadProfile();
let draft = null; // profilo in modifica

function refreshProfileButton() {
  $('#btn-profile img').src = avatarUrl(profile.avatar);
  $('#btn-profile .pn').textContent = profile.name;
}
refreshProfileButton();

function renderProfileScreen() {
  $('#profile-pic').src = avatarUrl(draft.avatar);
  const grid = $('#avatar-grid');
  grid.innerHTML = '';
  for (const k of FRIENDS) {
    const img = document.createElement('img');
    img.src = avatarUrl('card:' + k);
    img.alt = img.title = CARDS[k].name;
    img.classList.toggle('on', draft.avatar === 'card:' + k);
    img.onclick = () => { draft.avatar = 'card:' + k; renderProfileScreen(); };
    grid.appendChild(img);
  }
}

function openProfile() {
  draft = { ...profile };
  $('#profile-name').value = profile.name;
  renderProfileScreen();
  renderProfileAccount();
  show('#profile');
}
$('#btn-profile').onclick = () => openProfile();

/** Riquadro dell'account Google nel profilo: accesso, chi sei, coppe, uscita. */
function renderProfileAccount() {
  const box = $('#profile-account');
  box.classList.toggle('hidden', !configured());
  if (!configured()) return;
  const p = acct.profile;
  if (!loggedIn()) {
    box.innerHTML = `<p class="pa-text">Accedi per avere le coppe, gli amici e un posto in classifica.</p>
      <button class="rk-google" data-pa="google"><b>G</b> Accedi con Google</button>`;
  } else if (!p) {
    box.innerHTML = '<p class="pa-text">Carico l\'account…</p>';
  } else if (!p.username) {
    box.innerHTML = `<p class="pa-text">Accesso fatto! Manca solo il nome con cui comparirai in classifica.</p>
      <button data-pa="name">Scegli il nome</button>`;
  } else {
    box.innerHTML = `<div class="pa-who"><span class="rk-dot on"></span><span>Collegato come <b>${rkEsc(p.username)}</b></span><span class="rk-cup">🏆 ${p.trophies}</span></div>
      <button class="pa-out" data-pa="logout">Esci dall'account</button>`;
  }
}
$('#profile-account').addEventListener('click', (e) => {
  const b = e.target.closest('[data-pa]');
  if (!b) return;
  const a = b.dataset.pa;
  if (a === 'google') { try { sessionStorage.setItem('cob-dopo-accesso', 'profilo'); } catch { /* niente */ } loginGoogle(); }
  if (a === 'name') openRanked();
  if (a === 'logout') { logout(); renderProfileAccount(); }
});
onAccount(() => { if (!$('#profile').classList.contains('hidden')) renderProfileAccount(); });
$('#profile-file').onchange = async (e) => {
  const f = e.target.files && e.target.files[0];
  e.target.value = '';
  if (!f) return;
  try { draft.avatar = await photoToAvatar(f); renderProfileScreen(); } catch { alertBanner('Questa immagine non si apre'); }
};
$('#profile-save').onclick = () => {
  draft.name = $('#profile-name').value;
  profile = sanitize(draft);
  saveProfile(profile);
  refreshProfileButton();
  show('#menu');
};
$('#profile-back').onclick = () => show('#menu');

/** Etichette dei giocatori: la mia squadra in basso, gli avversari in alto (nel 2v2 due per parte). */
function setChips(profiles) {
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const seatsOf = (team) => profiles.map((_, i) => i).filter((i) => i % 2 === team).sort((a, b) => (a === mySeat ? -1 : b === mySeat ? 1 : a - b));
  for (const [sel, team] of [['#me-chip', myTeam], ['#enemy-chip', 1 - myTeam]]) {
    const seats = seatsOf(team);
    $(sel).innerHTML = seats.map((i) => `<img class="avatar" alt="" src="${esc(avatarUrl(profiles[i].avatar))}" />`).join('') +
      `<span>${seats.map((i) => esc(profiles[i].name)).join(' & ')}</span>`;
  }
}

// ---------------------------------------------------------------- scena
const canvas = $('#view');
const view = createScene(canvas, { myTeam: 0 });
window.addEventListener('resize', () => view.resize());

// modelli 3D dei personaggi (se presenti in public/models)
const models = new ModelLibrary();
models.load().then(() => { if (models.items.size) console.info('Modelli caricati:', [...models.items.keys()].join(', ')); });

let game = null, actors = null, ai = null, selected = null, dragging = false, resultTimer = null;
let mode = 'training'; // training | online
let playerNames = ['', ''];
let playerProfiles = [];
let net = null;
let sound = null; // effetti sonori della partita
const pendingCards = new Map(); // carte mandate in rete e non ancora eseguite: chiave -> quante

function beginGame(decks, seed, seat, profiles) {
  endGame();
  hideMenuCastles();
  lastElixir = null;
  mySeat = seat;
  myTeam = seat % 2;
  view.setTeam(myTeam);
  game = new Game({ decks, seed });
  actors = new Actors(view, $('#hud-layer'), myTeam, models);
  // in cima a ogni castello le immagini dei giocatori di quella squadra
  actors.avatars = [0, 1].map((t) => profiles.map((p, i) => (i % 2 === t ? avatarUrl(p.avatar) : null)).filter(Boolean));
  playerProfiles = profiles;
  sound = new SoundDirector(myTeam, actors);
  playMusic('battaglia');
  selected = null;
  pendingCards.clear();
  playerNames = profiles.map((p) => p.name);
  setChips(profiles);
  show('#game');
  buildHand();
  banner('Via!', 1200);
}

function startTraining() {
  mode = 'training';
  const lvl = document.querySelector('input[name="lvl"]:checked')?.value || 'normale';
  const enemyDeck = DEFAULT_DECKS[1 + Math.floor(Math.random() * (DEFAULT_DECKS.length - 1))];
  const bot = { name: `Computer (${lvl})`, avatar: 'card:' + (enemyDeck.find((k) => CARDS[k].kind === 'troop') || 'Pavone') };
  beginGame([myDeck, enemyDeck], (Math.random() * 1e9) | 0, 0, [profile, bot]);
  ai = createAI(1, lvl);
}

function endGame() {
  clearTimeout(resultTimer);
  if (actors) actors.dispose();
  if (sound) { sound.dispose(); sound = null; }
  game = null; actors = null; ai = null; selected = null;
  view.ghost.visible = false;
  view.forbidden.visible = false;
  if (net) { const n = net; net = null; if (n.status !== 'closed') n.leave(); }
}

function banner(text, ms) {
  const b = $('#banner');
  b.textContent = text;
  b.classList.remove('hidden');
  clearTimeout(banner.t);
  banner.t = setTimeout(() => b.classList.add('hidden'), ms);
}

// ---------------------------------------------------------------- online: stanze su invito (1v1 e 2v2)
$('#btn-online').onclick = () => openOnline();
$('#online-back').onclick = () => { endGame(); show('#menu'); };
$('#btn-create').onclick = () => createRoom(2);
$('#btn-create4').onclick = () => createRoom(4);
$('#btn-join').onclick = () => joinRoom(cleanCode($('#join-code').value));
$('#join-code').addEventListener('keydown', (e) => { if (e.key === 'Enter') joinRoom(cleanCode(e.target.value)); });
$('#btn-copy').onclick = async () => {
  const link = $('#room-link').value;
  try { await navigator.clipboard.writeText(link); setOnlineStatus('Link copiato: mandalo ai tuoi amici'); } catch { $('#room-link').select(); }
};
$('#btn-share').onclick = async () => {
  const link = $('#room-link').value;
  if (navigator.share) { try { await navigator.share({ title: 'Clash Of Brothers', text: 'Sfidami!', url: link }); } catch { /* annullato */ } }
  else $('#btn-copy').click();
};
$('#btn-partner').onclick = () => { lobby.pair = (lobby.pair + 1) % 3; broadcastLobby(); };
$('#btn-start').onclick = () => hostStart();

function openOnline(code = '') {
  if (myDeck.length !== 8) { alertBanner('Prima completa il mazzo (8 carte)'); return; }
  show('#online');
  $('#room-box').classList.add('hidden');
  $('#room-players').classList.add('hidden');
  $('#room-host').classList.add('hidden');
  $('#online-choice').classList.remove('hidden');
  $('#join-code').value = code;
  setOnlineStatus('');
  if (code) joinRoom(code);
}

function setOnlineStatus(t, err = false) {
  const el = $('#online-status');
  el.textContent = t;
  el.classList.toggle('err', err);
}

function newSession() {
  if (net) net.close();
  net = new NetSession();
  const s = net;
  s.onClose = (why) => {
    if (net !== s && !(game && mode === 'online')) return; // sessione vecchia, gia' sostituita
    if (rk && !game) { rankedFail(why); return; }
    if (game && !game.over && mode === 'online') {
      // chi resta vince a tavolino, a meno che ad andarsene sia stato il proprio compagno
      const left = s.leftSeat;
      game.over = true;
      if (rk && rk.matchId) reportRanked(left != null && left % 2 === myTeam ? 1 - myTeam : myTeam);
      if (left != null && left % 2 !== myTeam) { game.winner = myTeam; banner(why, 2500); showResult('Vittoria a tavolino', why); }
      else { game.winner = -1; banner(why, 2500); showResult('Partita interrotta', why); }
    } else if (!game) {
      setOnlineStatus(why, true);
      $('#room-box').classList.add('hidden');
      $('#online-choice').classList.remove('hidden');
    }
  };
  s.onDesync = (k) => { console.warn('Partite diverse dal turno', k); banner('Attenzione: partita non sincronizzata', 3000); };
  s.onMessage = (m, p) => onNetMessage(m, p);
  return s;
}

// stanza dell'host: chi e' entrato, con profilo e mazzo, e quale ospite fa da compagno (2v2)
let lobby = { guests: [], pair: 0 };

async function createRoom(size) {
  const s = newSession();
  lobby = { guests: [], pair: 0 };
  $('#online-choice').classList.add('hidden');
  setOnlineStatus('Creo la stanza…');
  s.onPeer = () => { if (size === 2) setOnlineStatus('Amico collegato, si parte!'); };
  s.onPeerLeft = (p) => { lobby.guests = lobby.guests.filter((g) => g.p !== p); lobby.pair = 0; broadcastLobby(); };
  await s.create({ size });
  if (s.status === 'closed') return;
  $('#room-code').textContent = `ARENA-${s.code}`;
  $('#room-link').value = shareLink(s.code);
  $('#room-box').classList.remove('hidden');
  if (size === 4) {
    $('#room-host').classList.remove('hidden');
    broadcastLobby();
  } else setOnlineStatus('In attesa dell\'amico… mandagli il link o il codice');
  return s;
}

async function joinRoom(code) {
  if (!code || code.length !== 4) { setOnlineStatus('Il codice ha 4 caratteri, tipo ARENA-K7QP', true); return; }
  const s = newSession();
  $('#online-choice').classList.add('hidden');
  setOnlineStatus(`Mi collego alla stanza ARENA-${code}…`);
  s.onConnected = () => {
    setOnlineStatus('Collegato! Aspetto che parta la partita…');
    s.send({ t: 'hello', v: 2, deck: myDeck, profile: netProfile(), match: rk ? rk.matchId : null });
  };
  await s.join(code);
  return s;
}

const validDeck = (d, i) => (Array.isArray(d) && d.length === 8 && d.every((k) => CARDS[k]) ? d : DEFAULT_DECKS[i % DEFAULT_DECKS.length]);

/** Posti del 2v2: host 0, il suo compagno 2, gli altri due 1 e 3. */
function lobbySeats() {
  const g = lobby.guests;
  const partner = g[lobby.pair % Math.max(1, g.length)];
  const others = g.filter((x) => x !== partner);
  const seats = [{ profile: netProfile(), deck: myDeck, p: null }, others[0], partner, others[1]];
  return seats;
}

function broadcastLobby() {
  if (!net || !net.host || net.size !== 4) return;
  const seats = lobbySeats();
  const view4 = seats.map((x) => (x ? { name: x.profile.name, avatar: x.profile.avatar } : null));
  renderLobby(view4, 0);
  seats.forEach((x, i) => { if (x && x.p) net.sendTo(x.p, { t: 'lobby', seats: view4, you: i }); });
  const full = lobby.guests.length === 3;
  $('#btn-start').disabled = !full;
  $('#btn-partner').disabled = lobby.guests.length < 2;
  setOnlineStatus(full ? 'Tutti dentro! Scegli il compagno e premi Inizia' : `In attesa degli amici (${lobby.guests.length + 1}/4)… manda il link o il codice`);
}

function renderLobby(seats, you) {
  const box = $('#room-players');
  box.classList.remove('hidden');
  const slot = (x, i) => (x
    ? `<div class="slot"><img src="${avatarUrl(x.avatar)}" alt="" /><span class="${i === you ? 'me' : ''}">${String(x.name).replace(/[&<>]/g, '')}${i === you ? ' (tu)' : ''}</span></div>`
    : '<div class="slot empty">in attesa…</div>');
  box.innerHTML = `<div class="team blue"><h4>Squadra blu</h4>${slot(seats[0], 0)}${slot(seats[2], 2)}</div>` +
    `<div class="team red"><h4>Squadra rossa</h4>${slot(seats[1], 1)}${slot(seats[3], 3)}</div>`;
}

function hostStart() {
  if (!net || !net.host || lobby.guests.length !== 3) return;
  const seats = lobbySeats();
  const seed = (Math.random() * 1e9) | 0;
  const decks = seats.map((x, i) => validDeck(x.deck, i));
  const profiles = seats.map((x) => x.profile);
  seats.forEach((x, i) => { if (x.p) { x.p.seat = i; net.sendTo(x.p, { t: 'start', seed, decks, profiles, seat: i, size: 4 }); } });
  startOnline(decks, seed, profiles, 0, 4);
}

function onNetMessage(m, p) {
  if (m.t === 'hello' && net.host) {
    const guest = { p, profile: sanitize(m.profile), deck: validDeck(m.deck, 1) };
    if (net.size === 2) {
      p.seat = 1;
      if (rk) { if (!rk.matchId && m.match) rk.matchId = String(m.match); rk.opp = guest.profile.name; }
      const seed = (Math.random() * 1e9) | 0;
      const decks = [myDeck, guest.deck];
      const profiles = [netProfile(), guest.profile];
      net.sendTo(p, { t: 'start', seed, decks, profiles, seat: 1, size: 2 });
      startOnline(decks, seed, profiles, 0, 2);
    } else {
      lobby.guests = lobby.guests.filter((g) => g.p !== p).concat(guest);
      broadcastLobby();
    }
  } else if (m.t === 'lobby' && !net.host) {
    const seats = Array.isArray(m.seats) ? m.seats.slice(0, 4).map((x) => (x ? sanitize(x) : null)) : [];
    $('#room-box').classList.remove('hidden');
    $('#room-code').textContent = `ARENA-${net.code}`;
    $('#room-link').value = shareLink(net.code);
    renderLobby(seats, m.you | 0);
    setOnlineStatus('Sei nella stanza 2 contro 2: aspetta che l\'host faccia partire la sfida');
  } else if (m.t === 'start' && !net.host) {
    const size = m.size === 4 ? 4 : 2;
    const seat = Math.max(1, Math.min(size - 1, m.seat | 0));
    const profiles = Array.from({ length: size }, (_, i) => (i === seat ? netProfile() : sanitize((m.profiles || [])[i] || {})));
    if (rk) rk.opp = profiles[1 - seat].name;
    const decks = Array.from({ length: size }, (_, i) => validDeck((m.decks || [])[i], i));
    startOnline(decks, m.seed | 0, profiles, seat, size);
  }
}

function startOnline(decks, seed, profiles, seat, size) {
  const s = net;
  net = null; // beginGame -> endGame non deve chiudere la sessione
  mode = 'online';
  s.mySeat = seat;
  s.startGame(size > 2 ? DELAY_2V2 : DEFAULT_DELAY, size);
  beginGame(decks, seed, seat, profiles);
  net = s;
  onlineStarted?.(s);
  history.replaceState(null, '', location.pathname + location.search);
}
let onlineStarted = null; // usato dal Ranked per sapere quando parte la partita

// link d'invito aperto: entra subito nella stanza
if (/ARENA-?[A-Z0-9]{4}/i.test(location.hash)) {
  openOnline(cleanCode(location.hash));
}

// ---------------------------------------------------------------- ranked: account, coda, inviti e coppe
// rk: la sfida ranked in corso (null se non si sta giocando una ranked)
//   phase: 'search' (in coda) | 'invite' (aspetto che l'amico accetti) | 'join' (entro nella stanza) | 'game'
let rkTab = 'friends'; // friends | board
let rkFriends = [], rkBoard = null, rkSuggest = null, rkBusy = false;
const rkEsc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** Profilo mandato agli altri: in ranked si compare con il nome dell'account. */
function netProfile() { return rk && myName() ? { ...profile, name: myName() } : profile; }

$('#btn-ranked').onclick = () => openRanked();
$('#rk-back').onclick = () => { cancelRanked(); show('#menu'); };

function openRanked() {
  if (myDeck.length !== 8) { alertBanner('Prima completa il mazzo (8 carte)'); return; }
  show('#ranked');
  rkSay('');
  refreshAccount();
  loadRankedTab();
  renderRanked();
}

function rkSay(t, err = false) {
  const el = $('#rk-msg');
  el.textContent = t;
  el.classList.toggle('err', err);
}

async function loadRankedTab() {
  if (!ready()) return;
  try {
    if (rkTab === 'board') rkBoard = (await rpc('arena_leaderboard', {}, true)) || [];
    else rkFriends = (await rpc('arena_friend_list')) || [];
  } catch (e) { rkSay(errText(e), true); }
  renderRanked();
}
setInterval(() => { if (!$('#ranked').classList.contains('hidden') && !rk && ready()) loadRankedTab(); }, 6000);
onAccount(() => { if (!$('#ranked').classList.contains('hidden')) renderRanked(); syncToast(); });

function renderRanked() {
  const body = $('#rk-body');
  // mentre si scrive in un campo non si ridisegna
  const focused = body.querySelector('input:focus');
  if (focused && focused.value) return;
  const p = acct.profile;
  let h = '';
  if (!configured()) {
    h = '<p>Gli account non sono ancora configurati.</p><p class="rk-dim">Vedi il README, sezione "Ranked".</p>';
  } else if (!loggedIn()) {
    h = `<p>Accedi con Google per avere le coppe, sfidare gli amici e salire in classifica.</p>
      <button class="big rk-google" data-a="google"><b>G</b> Accedi con Google</button>
      <p class="rk-dim">Lo stesso account del picchiaduro: nome e amici sono in comune, le coppe no.</p>`;
  } else if (!p) {
    h = '<p>Carico il profilo…</p>';
  } else if (!p.username) {
    if (rkSuggest === null) { rkSuggest = ''; suggestedName().then((n) => { rkSuggest = n; const i = body.querySelector('form[data-f=name] input'); if (i && !i.value) i.value = n; }); }
    h = `<p><b>Benvenuto!</b> Scegli il nome con cui comparirai in classifica e agli amici.</p>
      <form data-f="name" class="rk-row"><input maxlength="12" placeholder="Il tuo nome" value="${rkEsc(rkSuggest)}" autocomplete="off" spellcheck="false" /><button>Conferma</button></form>
      <p class="rk-dim">Da 3 a 12 caratteri: lettere, numeri, _ e . — deve essere unico.</p>`;
  } else if (rk && rk.phase === 'search') {
    h = `<div class="rk-search"><div class="rk-spin"></div><p><b>${rk.opp ? `Trovato: ${rkEsc(rk.opp)}! Mi collego…` : 'Cerco un avversario…'}</b></p>
      <p class="rk-dim">Appena un amico cerca anche lui, la sfida parte da sola.</p></div>
      <button data-a="cancel">Annulla</button>`;
  } else if (rk && (rk.phase === 'invite' || rk.phase === 'join')) {
    h = `<div class="rk-search"><div class="rk-spin"></div><p><b>${rk.phase === 'invite' ? `Aspetto che ${rkEsc(rk.opp)} accetti la sfida…` : `Entro nella sfida di ${rkEsc(rk.opp)}…`}</b></p></div>
      <button data-a="cancel">Annulla</button>`;
  } else {
    h = `<div class="rk-card"><img src="${rkEsc(avatarUrl(profile.avatar))}" alt="" /><div class="who"><b>${rkEsc(p.username)}</b>
        <span class="rk-cup">🏆 ${p.trophies}</span> <span class="rk-dim">· ${p.wins} vittorie · ${p.losses} sconfitte</span></div></div>
      <button class="big" data-a="search">Cerca partita</button>
      <div class="rk-tabs"><button data-a="tab" data-t="friends" class="${rkTab === 'friends' ? 'on' : ''}">Amici${acct.requests ? ` (${acct.requests})` : ''}</button>
        <button data-a="tab" data-t="board" class="${rkTab === 'board' ? 'on' : ''}">Classifica</button></div>`;
    h += rkTab === 'board' ? boardHtml(p) : friendsHtml();
    h += `<div class="rk-links"><button data-a="logout">Esci dall'account</button></div>`;
  }
  body.innerHTML = h;
}

function friendsHtml() {
  const inc = rkFriends.filter((f) => f.status === 'incoming');
  const out = rkFriends.filter((f) => f.status === 'outgoing');
  const fr = rkFriends.filter((f) => f.status === 'friend');
  let h = `<form data-f="add" class="rk-row"><input maxlength="12" placeholder="Nome dell'amico" autocomplete="off" spellcheck="false" /><button>Aggiungi</button></form><div class="rk-list">`;
  h += inc.map((f) => `<div class="rk-item"><span class="n">${rkEsc(f.username)}</span><span class="rk-dim">ti ha chiesto l'amicizia</span>
    <button data-a="accept" data-id="${rkEsc(f.id)}">Accetta</button><button data-a="remove" data-id="${rkEsc(f.id)}">✕</button></div>`).join('');
  if (!fr.length && !inc.length) h += '<p class="rk-dim">Ancora nessun amico: aggiungili con il loro nome (lo stesso del picchiaduro).</p>';
  h += fr.map((f) => `<div class="rk-item"><span class="rk-dot ${f.online ? 'on' : ''}" title="${f.online ? 'Nell\'Arena adesso' : 'Non e\' nell\'Arena'}"></span>
    <span class="n">${rkEsc(f.username)}</span><span class="rk-cup">🏆 ${f.trophies}</span>
    <button data-a="challenge" data-id="${rkEsc(f.id)}" ${f.online ? '' : 'disabled'}>Sfida</button></div>`).join('');
  h += out.map((f) => `<div class="rk-item"><span class="n">${rkEsc(f.username)}</span><span class="rk-dim">richiesta inviata</span>
    <button data-a="remove" data-id="${rkEsc(f.id)}">Annulla</button></div>`).join('');
  return h + '</div>';
}

function boardHtml(p) { return leaderboardHtml(rkBoard, p && p.username); }

// Leghe della classifica: da quante coppe si entra (dalla piu' alta)
const LEGHE = [
  { min: 600, nome: 'Lega leggendaria', cls: 'leggenda' },
  { min: 300, nome: "Lega d'oro", cls: 'oro' },
  { min: 100, nome: "Lega d'argento", cls: 'argento' },
  { min: 0, nome: 'Lega di bronzo', cls: 'bronzo' },
];

/** Classifica: un elenco dall'alto (piu' coppe) verso il basso, diviso nelle leghe. "me" = il proprio nome. */
function leaderboardHtml(rows, me) {
  if (!rows) return '<p class="rk-dim">Carico la classifica…</p>';
  if (!rows.length) return '<p class="rk-dim">Ancora nessuno in classifica: gioca una Ranked per entrarci.</p>';
  const sorted = [...rows].sort((a, b) => b.trophies - a.trophies || b.wins - a.wins);
  let h = '', lega = null;
  sorted.forEach((r, i) => {
    const l = LEGHE.find((x) => r.trophies >= x.min);
    if (l !== lega) {
      if (lega) h += '</div>';
      lega = l;
      const sopra = LEGHE[LEGHE.indexOf(l) - 1];
      h += `<div class="lega ${l.cls}"><h3><span>${l.nome}</span><small>${sopra ? `${l.min}–${sopra.min - 1}` : `${l.min}+`} coppe</small></h3>`;
    }
    const sigla = rkEsc((r.username || '?').slice(0, 2).toUpperCase());
    h += `<div class="rk-item ${r.username === me ? 'me' : ''}">
      <span class="rk-pos">${i + 1}</span>
      <span class="rk-av">${sigla}${r.online ? '<i class="on" title="Nell\'Arena adesso"></i>' : ''}</span>
      <span class="n">${rkEsc(r.username)}${r.username === me ? ' <em>tu</em>' : ''}</span>
      <span class="rk-dim">${r.wins}V ${r.losses}S</span><span class="rk-cup">🏆 ${r.trophies}</span></div>`;
  });
  return h + '</div>';
}

let boardRows = null;
async function openBoard() {
  show('#board');
  boardRows = null;
  renderBoard();
  if (!configured()) { $('#board-body').innerHTML = '<p class="rk-dim">La classifica non e\' disponibile: gli account non sono configurati.</p>'; return; }
  try { boardRows = (await rpc('arena_leaderboard', {}, true)) || []; } catch (e) { $('#board-body').innerHTML = `<p class="rk-dim">${rkEsc(errText(e))}</p>`; return; }
  renderBoard();
}
function renderBoard() {
  const me = loggedIn() && acct.profile ? acct.profile.username : null;
  let h = leaderboardHtml(boardRows, me);
  if (!me) h += '<p class="rk-dim board-note">Per entrare in classifica accedi con Google dal tuo profilo.</p>';
  $('#board-body').innerHTML = h;
}
$('#btn-board').onclick = () => openBoard();
$('#board-back').onclick = () => show('#menu');
setInterval(() => { if (!$('#board').classList.contains('hidden') && configured()) rpc('arena_leaderboard', {}, true).then((r) => { boardRows = r || []; renderBoard(); }).catch(() => {}); }, 8000);

$('#rk-body').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-a]');
  if (!b || b.disabled) return;
  const a = b.dataset.a, id = b.dataset.id;
  try {
    if (a === 'google') return loginGoogle();
    if (a === 'logout') { logout(); rkFriends = []; rkBoard = null; rkSuggest = null; rkSay(''); return renderRanked(); }
    if (a === 'tab') { rkTab = b.dataset.t; renderRanked(); return loadRankedTab(); }
    if (a === 'search') return startSearch();
    if (a === 'cancel') { cancelRanked(); rkSay(''); return renderRanked(); }
    if (a === 'accept') { await rpc('friend_accept', { p_id: id }); rkSay('Ora siete amici!'); refreshAccount(); return loadRankedTab(); }
    if (a === 'remove') { await rpc('friend_remove', { p_id: id }); refreshAccount(); return loadRankedTab(); }
    if (a === 'challenge') { const f = rkFriends.find((x) => x.id === id); if (f) startInvite(f); }
  } catch (err) { rkSay(errText(err), true); }
});

$('#rk-body').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target, input = form.querySelector('input'), v = (input.value || '').trim();
  if (!v) return;
  try {
    if (form.dataset.f === 'name') {
      await rpc('set_username', { p_name: v });
      input.value = '';
      await refreshAccount();
      rkSay(`Benvenuto, ${v}! Ora sei in classifica.`);
      loadRankedTab();
    } else if (form.dataset.f === 'add') {
      const r = await rpc('friend_add', { p_name: v });
      input.value = '';
      rkSay(r && r.status === 'friend' ? `Ora tu e ${v} siete amici!` : `Richiesta mandata a ${v}`);
      loadRankedTab();
    }
  } catch (err) { rkSay(errText(err), true); }
});

// ----- coda: si crea la propria stanza e ci si mette in coda con il suo codice. Se c'e' gia' qualcuno
// in coda si entra nella sua stanza; altrimenti si aspetta che entri qualcuno nella nostra.
async function startSearch() {
  if (!ready()) { show('#ranked'); return renderRanked(); }
  cancelRanked();
  const r0 = rk = { phase: 'search', st: 'host', matchId: null, opp: '', reported: false, res: null, at: 0 };
  rkSay('');
  renderRanked();
  const s = await createRoom(2);
  if (rk !== r0) { if (s && net === s) { net.close(); net = null; } return; }
  if (!s || s.status === 'closed') return rankedFail('Impossibile creare la stanza');
  await queueJoin(r0);
}

async function queueJoin(r0) {
  try {
    const r = (await rpc('arena_queue_join', { p_code: net.code })) || {};
    if (rk !== r0) return;
    if (r.match) {
      // c'era gia' qualcuno in coda: si va nella sua stanza
      r0.matchId = r.match; r0.opp = r.opp || ''; r0.st = 'guest';
      renderRanked();
      await joinRoom(r.code);
    } else { r0.st = 'queued'; r0.at = performance.now(); }
  } catch (e) { if (rk === r0) rankedFail(errText(e)); }
}

// ----- sfida a un amico: si crea la stanza e gli si manda l'invito con il suo codice
async function startInvite(friend) {
  if (!ready()) return;
  cancelRanked();
  const r0 = rk = { phase: 'invite', st: 'host', matchId: null, opp: friend.username, friend, inviteId: null, reported: false, res: null, at: 0 };
  rkSay('');
  renderRanked();
  const s = await createRoom(2);
  if (rk !== r0) { if (s && net === s) { net.close(); net = null; } return; }
  if (!s || s.status === 'closed') return rankedFail('Impossibile creare la stanza');
  try {
    r0.inviteId = await rpc('arena_invite_send', { p_to: friend.id, p_code: s.code });
    r0.st = 'sent'; r0.at = performance.now();
  } catch (e) { if (rk === r0) rankedFail(errText(e)); }
}

// controllo ogni 2 secondi di coda e inviti
setInterval(async () => {
  const r0 = rk;
  if (!r0 || rkBusy || r0.phase === 'game' || game) return;
  rkBusy = true;
  try {
    if (r0.phase === 'search' && r0.st === 'queued') {
      const r = (await rpc('arena_queue_poll')) || {};
      if (rk !== r0) return;
      if (r.match) { r0.matchId = r.match; r0.opp = r.opp || ''; r0.st = 'matched'; r0.at = performance.now(); renderRanked(); }
      else if (r.gone) await queueJoin(r0); // tolti dalla coda (rete lenta): ci si rimette
    } else if (r0.phase === 'search' && r0.st === 'matched' && performance.now() - r0.at > 40000) {
      // l'avversario trovato non e' mai entrato nella stanza: si torna in coda
      r0.matchId = null; r0.opp = ''; renderRanked();
      await queueJoin(r0);
    } else if (r0.phase === 'invite' && r0.st === 'sent') {
      const r = (await rpc('arena_invite_status', { p_id: r0.inviteId })) || {};
      if (rk !== r0) return;
      if (r.match) r0.matchId = r.match;
      if (r.status === 'declined') rankedFail(`${r0.opp} ha rifiutato la sfida`);
      else if (r.status === 'expired' || r.status === 'cancelled') rankedFail(`${r0.opp} non ha risposto`);
    }
  } catch (e) { if (rk === r0) rankedFail(errText(e)); } finally { rkBusy = false; }
}, 2000);

function cancelRanked() {
  const r0 = rk;
  if (!r0) return;
  rk = null;
  if (r0.phase === 'search' && !r0.matchId) rpc('arena_queue_leave').catch(() => {});
  if (r0.phase === 'invite' && r0.inviteId && !r0.matchId) rpc('arena_invite_cancel').catch(() => {});
  if (!game && net) { const n = net; net = null; n.close(); }
}

function rankedFail(why) {
  cancelRanked();
  if (!$('#ranked').classList.contains('hidden')) { rkSay(why, true); renderRanked(); } else { show('#ranked'); rkSay(why, true); renderRanked(); }
}

// ----- sfida ricevuta: avviso in alto, quando non si sta giocando
function syncToast() {
  const el = $('#rk-toast');
  const idle = !game && !rk;
  const inv = idle ? acct.invites.find((i) => !rkDismissed.has(i.id)) : null;
  if (!inv) { el.classList.add('hidden'); el.dataset.id = ''; return; }
  if (el.dataset.id === inv.id && !el.classList.contains('hidden')) return;
  el.dataset.id = inv.id;
  el.innerHTML = `<div><b>${rkEsc(inv.from)}</b> ti sfida in Ranked!</div><div class="rk-row"><button data-a="yes">Accetta</button><button data-a="no">No</button></div>`;
  el.classList.remove('hidden');
  el.onclick = (e) => {
    const b = e.target.closest('[data-a]');
    if (!b) return;
    rkDismissed.add(inv.id);
    acct.invites = acct.invites.filter((i) => i.id !== inv.id);
    el.classList.add('hidden');
    if (b.dataset.a === 'yes') acceptInvite(inv);
    else rpc('arena_invite_respond', { p_id: inv.id, p_accept: false }).catch(() => {});
  };
}

async function acceptInvite(inv) {
  if (game || rk) return;
  if (myDeck.length !== 8) { alertBanner('Prima completa il mazzo (8 carte)'); return; }
  try {
    const r = await rpc('arena_invite_respond', { p_id: inv.id, p_accept: true });
    if (!r || r.error) { show('#ranked'); rkSay('La sfida e\' scaduta', true); renderRanked(); return; }
    rk = { phase: 'join', st: 'guest', matchId: r.match, opp: r.opp || inv.from, reported: false, res: null };
    show('#ranked');
    renderRanked();
    await joinRoom(r.code);
  } catch (e) { show('#ranked'); rkSay(errText(e), true); renderRanked(); }
}

// ----- risultato: ognuno dei due dice al server chi ha vinto; quando coincidono arrivano le coppe
function reportRanked(winner) {
  const r0 = rk;
  if (!r0 || !r0.matchId || r0.reported) return;
  r0.reported = true;
  const res = r0.res = { status: 'wait', delta: null, trophies: null, tries: 0 };
  const check = (r) => {
    if (!r || r0.res !== res) return;
    res.status = r.status; res.delta = r.delta; res.trophies = r.trophies;
    showRankedResult();
    if (r.status === 'open' && res.tries++ < 20) setTimeout(() => rpc('arena_match_info', { p_id: r0.matchId }).then(check).catch(() => {}), 2000);
    else refreshAccount();
  };
  rpc('arena_match_report', { p_id: r0.matchId, p_winner: winner == null ? -1 : winner }).then(check).catch(() => { res.status = 'error'; showRankedResult(); });
}

function showRankedResult() {
  const el = $('#result-trophies');
  const res = rk && rk.res;
  if (!rk) return;
  if (!res || res.status === 'wait' || res.status === 'open') el.textContent = 'Calcolo le coppe…';
  else if (res.status === 'done') el.textContent = res.delta > 0 ? `+${res.delta} coppe 🏆 ${res.trophies}` : res.delta < 0 ? `${res.delta} coppe 🏆 ${res.trophies}` : `Nessuna coppa in palio 🏆 ${res.trophies}`;
  else if (res.status === 'disputed') el.textContent = 'Risultato in disaccordo: niente coppe';
  else el.textContent = 'Coppe non aggiornate (server non raggiungibile)';
}

// quando la partita parte la sfida ranked passa in gioco
onlineStarted = (s) => { if (rk) { rk.phase = 'game'; s.onDesync = () => banner('Attenzione: partita non sincronizzata', 3000); } syncToast(); };

// appena tornati da Google: si torna dove si era (profilo) oppure si apre il Ranked
if (acct.justLogged) {
  let dopo = null;
  try { dopo = sessionStorage.getItem('cob-dopo-accesso'); sessionStorage.removeItem('cob-dopo-accesso'); } catch { /* niente */ }
  setTimeout(() => (dopo === 'profilo' ? openProfile() : openRanked()), 0);
}

// ---------------------------------------------------------------- mano di carte
let handEls = [];
function buildHand() {
  const hand = $('#hand');
  hand.innerHTML = '';
  handEls = [];
  const p = game.players[mySeat];
  p.hand.forEach((key, i) => {
    const el = cardEl(key);
    el.dataset.slot = i;
    el.addEventListener('pointerdown', (ev) => onCardDown(ev, i));
    hand.appendChild(el);
    handEls.push(el);
  });
  $('#next .card').replaceWith(cardEl(p.next, { mini: true }));
  updateHand();
}

function updateHand() {
  const p = game.players[mySeat];
  handEls.forEach((el, i) => {
    const key = p.hand[i];
    el.classList.toggle('low', CARDS[key].cost > p.elixir);
    el.classList.toggle('sel', selected === key);
    el.classList.toggle('sent', pendingCards.has(key));
  });
}

let forbiddenAt = 0;
function selectCard(key) {
  if (key && key !== selected) sfx('select');
  selected = key;
  const c = key ? CARDS[key] : null;
  view.forbidden.visible = !!c && (c.kind === 'troop' || c.kind === 'building');
  if (view.forbidden.visible && game) { view.paintForbidden((x, y) => game.canPlace(myTeam, key, x, y)); forbiddenAt = performance.now(); }
  if (!key) view.ghost.visible = false;
  updateHand();
}

function onCardDown(ev, slot) {
  if (!game || game.over) return;
  const key = game.players[mySeat].hand[slot];
  ev.preventDefault();
  if (pendingCards.has(key)) return; // gia' in viaggio
  if (selected === key) { selectCard(null); return; }
  selectCard(key);
  dragging = true;
}

function ghostAt(clientX, clientY) {
  if (!selected || !game) return null;
  const pt = view.pickGround(clientX, clientY);
  if (!pt) { view.ghost.visible = false; return null; }
  const c = CARDS[selected];
  const ok = game.canPlace(myTeam, selected, pt.x, pt.y);
  const r = c.r || (c.kind === 'building' ? 1.2 : c.kind === 'spell' && selected === 'Rotolata' ? 2 : 0.8);
  view.ghost.visible = true;
  view.ghost.scale.setScalar(r);
  view.ghost.position.x = pt.x - 9;
  view.ghost.position.z = 16 - pt.y;
  view.ghost.material.color.set(ok ? 0xffffff : 0xff4040);
  return { ...pt, ok };
}

function tryPlay(clientX, clientY) {
  const g = ghostAt(clientX, clientY);
  if (!g) return;
  if (!g.ok) { sfx('nope'); banner('Qui non puoi', 700); return; }
  const p = game.players[mySeat];
  const spent = [...pendingCards.keys()].reduce((s, k) => s + CARDS[k].cost * pendingCards.get(k), 0);
  if (CARDS[selected].cost > p.elixir - spent) { sfx('nope'); shakeElixir(); banner('Elisir insufficiente', 700); return; }
  if (mode === 'online') {
    // la carta parte in rete e verra' giocata tra qualche istante su entrambi i telefoni
    net.playCard(game.tick, selected, g.x, g.y);
    pendingCards.set(selected, (pendingCards.get(selected) || 0) + 1);
    selectCard(null);
  } else if (game.play(mySeat, selected, g.x, g.y)) {
    selectCard(null);
    buildHand();
  }
}

window.addEventListener('pointermove', (ev) => { if (selected) ghostAt(ev.clientX, ev.clientY); });
window.addEventListener('pointerup', (ev) => {
  if (!dragging) return;
  dragging = false;
  // rilasciata sopra l'arena (e non sopra la mano): gioca la carta
  if (ev.target === canvas || document.elementFromPoint(ev.clientX, ev.clientY) === canvas) tryPlay(ev.clientX, ev.clientY);
});
canvas.addEventListener('click', (ev) => { if (selected && !dragging) tryPlay(ev.clientX, ev.clientY); });

// ---------------------------------------------------------------- ciclo principale
let last = performance.now(), acc = 0, handSig = '', stalled = 0;

function stepOnce() {
  if (mode === 'online') {
    for (const c of net.takeCmds(game.tick)) {
      game.play(c.seat, c.key, c.x, c.y);
      if (c.seat === mySeat && pendingCards.has(c.key)) {
        const n = pendingCards.get(c.key) - 1;
        if (n > 0) pendingCards.set(c.key, n); else pendingCards.delete(c.key);
      }
    }
  } else {
    ai(game);
  }
  game.step();
  const evs = game.drainEvents();
  actors.onEvents(game, evs);
  sound?.onEvents(game, evs);
  if (mode === 'online' && game.tick % 100 === 0) net.sendHash(game.tick, game.stateHash());
  if (evs.some((e) => e.type === 'over')) { playMusic(null); onOver(); }
}

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (game) {
    acc += dt;
    // la zona rossa si ridisegna ogni tanto: se intanto cade una torre si vede subito la nuova area
    if (view.forbidden.visible && selected && now - forbiddenAt > 700) {
      view.paintForbidden((x, y) => game.canPlace(myTeam, selected, x, y));
      forbiddenAt = now;
    }
    if (mode === 'online' && net) net.keepAlive(now); // puo' chiudere la sessione (net diventa null)
    if (mode === 'online' && !net) {
      acc = 0;
    } else if (mode === 'online') {
      let steps = 0;
      // se si resta indietro rispetto agli altri si recupera con qualche passo in piu'
      const behind = net.remoteUpTo - net.delay - game.tick;
      const budget = behind > 4 ? 4 : 2;
      while (acc >= DT && !game.over && steps < budget) {
        net.publish(game.tick);
        if (!net.canStep(game.tick)) break;
        acc -= DT; steps++;
        stepOnce();
      }
      if (behind > 4 && steps) acc = Math.max(acc, DT);
      if (acc > DT * 3) acc = DT * 3;
      stalled = steps === 0 && acc >= DT ? stalled + dt : 0;
      $('#lag').classList.toggle('hidden', stalled < 0.6);
    } else {
      while (acc >= DT) {
        acc -= DT;
        if (!game.over) stepOnce();
      }
    }
    actors.sync(game, dt);
    sound?.frame(game);
    if (!game.over && game.t >= DOUBLE_AT) playMusic('finale', { restart: true });
    view.update(dt);
    updateHud();
  } else menuTick(dt);
  view.renderer.render(view.scene, view.camera);
}
requestAnimationFrame(frame);

let doubleAnnounced = false;
// barra dell'elisir (fiala): segue l'elisir, fa saltare il numero quando sale di uno
// e, quando si spende, lascia la parte spesa chiara per un attimo prima di svuotarsi
let lastElixir = null;
function updateElixir(v) {
  const bar = $('#elixir-bar'), ghost = $('#elixir-ghost'), num = $('#elixir-num');
  const whole = Math.floor(v);
  bar.style.width = (v * 10) + '%';
  if (lastElixir === null || v > lastElixir) {
    if (lastElixir !== null && whole > Math.floor(lastElixir)) { num.classList.remove('bump'); void num.offsetWidth; num.classList.add('bump'); setTimeout(() => num.classList.remove('bump'), 160); }
    if (parseFloat(ghost.style.width || '0') < v * 10) { ghost.style.transition = 'none'; ghost.style.width = (v * 10) + '%'; }
  } else if (v < lastElixir - 0.3) {
    ghost.style.transition = 'none';
    ghost.style.width = (lastElixir * 10) + '%';
    void ghost.offsetWidth;
    ghost.style.transition = '';
    ghost.style.width = (v * 10) + '%';
  }
  num.textContent = whole;
  $('#elixir').classList.toggle('double', !!(game && game.doubleElixir));
  lastElixir = v;
}
function shakeElixir() { const el = $('#elixir'); el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); }
function updateHud() {
  const p = game.players[mySeat];
  updateElixir(p.elixir);
  const tl = Math.max(0, Math.ceil(game.timeLeft));
  $('#timer').textContent = `${game.overtime ? 'Suppl. ' : ''}${Math.floor(tl / 60)}:${String(tl % 60).padStart(2, '0')}`;
  $('#timer').classList.toggle('double', game.doubleElixir);
  if (game.doubleElixir && !doubleAnnounced) { doubleAnnounced = true; banner('Elisir doppio!', 1500); }
  if (game.t < 1) doubleAnnounced = false;
  $('#crowns .mine').textContent = game.crowns(myTeam);
  $('#crowns .enemy').textContent = game.crowns(1 - myTeam);
  const sig = p.hand.join() + p.next;
  if (sig !== handSig) { handSig = sig; buildHand(); }
  updateHand();
  if (game.overtime && game.t < REG_TIME + 0.1) banner('Supplementari!', 1500);
}

function onOver() {
  const w = game.winner;
  if (rk && rk.matchId) reportRanked(w);
  const title = w === myTeam ? 'Vittoria!' : w === -1 ? 'Pareggio' : 'Sconfitta';
  banner(title, 1500);
  selectCard(null);
  const who = playerNames.filter((_, i) => i % 2 !== myTeam).join(' & ') || 'avversario';
  resultTimer = setTimeout(() => showResult(title, `Corone: tu ${game.crowns(myTeam)} – ${who} ${game.crowns(1 - myTeam)}`), 1800);
}

function showResult(title, text) {
  $('#result-title').textContent = title;
  const w = game ? game.winner : null;
  $('#result').dataset.esito = w === myTeam ? 'win' : w === -1 || w == null ? 'draw' : 'lose';
  const mine = game ? game.crowns(myTeam) : 0;
  $('#result-crown-row').innerHTML = [0, 1, 2].map((i) => `<span class="crown ${i < mine ? 'on' : ''}">👑</span>`).join('');
  $('#result-crowns').textContent = text;
  lastRanked = !!rk;
  $('#result-trophies').classList.toggle('hidden', !rk);
  if (rk) showRankedResult();
  $('#btn-again').textContent = lastRanked ? 'Cerca un\'altra partita' : mode === 'online' ? 'Nuova sfida online' : 'Rigioca';
  if (mode === 'online' && net) { const n = net; net = null; n.leave(); }
  show('#result');
}

if (!/ARENA-?[A-Z0-9]{4}/i.test(location.hash)) show('#menu');

// solo durante lo sviluppo: accesso da console per le prove
if (import.meta.env?.DEV) window.__arena = { get game() { return game; }, get net() { return net; }, view, models, frame };

// ---------------------------------------------------------------- audio: sblocco al primo tocco e interruttori
window.addEventListener('pointerdown', () => { unlockAudio().then(resumeMusic); }, true);
document.addEventListener('click', (ev) => { if (ev.target.closest('button')) sfx('click'); }, true);
function refreshAudioButtons() {
  $('#btn-sfx').classList.toggle('off', !audioSettings.sfx);
  $('#btn-music').classList.toggle('off', !audioSettings.music);
  $('#btn-mute').textContent = audioSettings.sfx || audioSettings.music ? '🔊' : '🔇';
  $('#btn-audio').textContent = $('#btn-mute').textContent;
}
$('#btn-sfx').onclick = () => { setSfx(!audioSettings.sfx); refreshAudioButtons(); };
$('#btn-music').onclick = () => { setMusic(!audioSettings.music); refreshAudioButtons(); };
$('#btn-mute').onclick = () => { const on = !(audioSettings.sfx || audioSettings.music); setSfx(on); setMusic(on); refreshAudioButtons(); };
refreshAudioButtons();
playMusic('menu'); // parte al primo tocco

// ---------------------------------------------------------------- web app installabile
// Android/PC: il browser offre l'installazione (pulsante "Installa"). iPhone: si spiega come aggiungerlo
// alla schermata Home da Safari. Una volta installato il gioco si apre a schermo intero con la sua icona.
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
}
const installed = () => matchMedia('(display-mode: fullscreen)').matches || matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
let installPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installPrompt = e;
  if (!installed()) $('#btn-install').classList.remove('hidden');
});
window.addEventListener('appinstalled', () => { installPrompt = null; $('#btn-install').classList.add('hidden'); });
if (isIOS && !installed()) $('#btn-install').classList.remove('hidden');
$('#btn-install').onclick = async () => {
  if (installPrompt) {
    installPrompt.prompt();
    const r = await installPrompt.userChoice.catch(() => null);
    if (r && r.outcome === 'accepted') $('#btn-install').classList.add('hidden');
    installPrompt = null;
    return;
  }
  const help = $('#install-help');
  help.innerHTML = isIOS
    ? `<div class="box"><b>Installa su iPhone</b>
        <p>1. Apri questa pagina con <b>Safari</b></p>
        <p>2. Tocca <b>Condividi</b> <span class="ico">⬆︎</span> in basso</p>
        <p>3. Scegli <b>Aggiungi alla schermata Home</b></p>
        <button>Ho capito</button></div>`
    : `<div class="box"><b>Installa il gioco</b>
        <p>Apri il menu del browser <span class="ico">⋮</span> e scegli <b>Installa app</b> (o <b>Aggiungi a schermata Home</b>).</p>
        <button>Ho capito</button></div>`;
  help.classList.remove('hidden');
  help.querySelector('button').onclick = () => help.classList.add('hidden');
};

// ---------------------------------------------------------------- menu: arena viva dietro ai pulsanti
// Senza partita in corso si vedono i sei castelli dell'arena e la telecamera gira piano attorno.
function buildMenuCastles() {
  if (menuCastles) { view.scene.remove(menuCastles); menuCastles = null; }
  menuCastles = new THREE.Group();
  for (const team of [0, 1]) {
    for (const x of [3.5, 14.5]) menuCastles.add(buildTower({ team, x, y: team === 0 ? 6.5 : 25.5, king: false }));
    menuCastles.add(buildTower({ team, x: 9, y: team === 0 ? 3 : 29, king: true }));
  }
  view.scene.add(menuCastles);
}
function menuTick(dt) {
  if (!menuCastles) return;
  menuCastles.visible = true;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!still) menuAngle += dt * 0.07;
  const cam = view.camera;
  // da dietro il castello blu la telecamera dondola piano a destra e sinistra:
  // al centro dello schermo restano il fiume e il castello rosso, il blu resta sotto i pulsanti
  const sway = Math.sin(menuAngle) * 0.55;
  cam.position.set(Math.sin(sway) * 30, 17, Math.cos(sway) * 30 + 6);
  cam.lookAt(0, 1.5, -6);
  cam.updateProjectionMatrix();
  view.update(dt);
  menuCastles.children.forEach((t, i) => { if (t.userData.flag) t.userData.flag.rotation.y = Math.sin(performance.now() / 330 + i) * 0.35; });
}
function hideMenuCastles() {
  if (menuCastles) { view.scene.remove(menuCastles); menuCastles = null; }
  view.resize(); // la telecamera torna alla vista della partita
}

/** Le facce delle 8 carte del mazzo, in fila sotto i pulsanti. */
function renderDeckStrip() {
  $('#deck-strip').innerHTML = myDeck.map((k) => `<img src="${CARDS[k].pic}" alt="${CARDS[k].name}" />`).join('');
}

// audio: un solo tasto, che apre Effetti / Musica
$('#btn-audio').onclick = (e) => {
  e.stopPropagation();
  const pop = $('#audio-pop');
  pop.classList.toggle('hidden');
  $('#btn-audio').setAttribute('aria-expanded', String(!pop.classList.contains('hidden')));
};
document.addEventListener('click', (e) => { if (!e.target.closest('#audio-pop, #btn-audio')) $('#audio-pop').classList.add('hidden'); });

// coppe del Ranked accanto al nome, quando si e' fatto l'accesso
onAccount(() => {
  const p = acct.profile;
  $('#btn-profile .cups').classList.toggle('hidden', !(p && p.username));
  if (p) $('#btn-profile .cups b').textContent = p.trophies;
});

if (!$('#menu').classList.contains('hidden')) { renderDeckStrip(); buildMenuCastles(); }
