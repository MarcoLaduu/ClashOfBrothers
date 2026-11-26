// Partite online tra amici, collegati direttamente (WebRTC con PeerJS), come nel picchiaduro.
// Chi crea la stanza e' l'host (posto 0). Gli altri entrano col codice: 1 nell'1v1, 3 nel 2v2.
// Gli ospiti sono collegati solo all'host, che fa da "postino" e inoltra a tutti i messaggi di tutti.
//
// Ogni telefono simula la stessa partita con lo stesso seme. Si scambiano solo le carte giocate,
// ognuna con il "turno" (tick) in cui va eseguita, un po' nel futuro per dare tempo alla rete.
// Un telefono avanza al turno N solo quando sa che nessun altro mandera' piu' carte per i turni <= N.
// Il server gratuito di PeerJS serve solo a presentare i giocatori all'inizio.
import { TURN } from './turn.js';

const PREFIX = 'arena-amici-';
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // niente 0/O e 1/I
export const DEFAULT_DELAY = 8; // turni di anticipo (8 x 50 ms = 0,4 s)
export const DELAY_2V2 = 11; // nel 2v2 i messaggi passano dall'host: un po' piu' di margine
const LOCKSTEP = new Set(['cmd', 'ok', 'hash', 'bye']); // messaggi di partita, inoltrati dall'host

let Peer = null;
let iceCache = null;

async function iceServers() {
  if (iceCache) return iceCache;
  const list = [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }];
  if (TURN.username && TURN.credential) {
    list.push({ urls: TURN.urls, username: TURN.username, credential: TURN.credential });
  } else if (TURN.app && TURN.apiKey) {
    try {
      const ctrl = new AbortController();
      const tm = setTimeout(() => ctrl.abort(), 5000);
      const r = await fetch(`https://${TURN.app}.metered.live/api/v1/turn/credentials?apiKey=${encodeURIComponent(TURN.apiKey)}`, { signal: ctrl.signal });
      clearTimeout(tm);
      if (r.ok) { const turn = await r.json(); if (Array.isArray(turn)) list.push(...turn); }
    } catch { /* senza TURN si prova col collegamento diretto */ }
  }
  iceCache = list;
  return list;
}

async function loadPeer() {
  if (Peer) return Peer;
  const m = await import('peerjs');
  Peer = m.Peer || m.default;
  return Peer;
}

export const randomCode = () => Array.from({ length: 4 }, () => ALPHABET[Math.floor(Math.random() * ALPHABET.length)]).join('');
export const cleanCode = (s) => (s || '').toUpperCase().replace(/^.*#/, '').replace(/^ARENA-?/, '').replace(/[^A-Z0-9]/g, '').slice(0, 4);
export function shareLink(code) {
  const u = new URL(location.href);
  u.hash = `ARENA-${code}`;
  return u.toString();
}

function errText(e) {
  switch (e && e.type) {
    case 'peer-unavailable': return 'Stanza non trovata: controlla il codice';
    case 'network': case 'server-error': case 'socket-error': case 'socket-closed': case 'disconnected':
      return 'Server di collegamento non raggiungibile';
    case 'browser-incompatible': return 'Questo browser non supporta il gioco online';
    case 'webrtc': return 'Collegamento diretto non riuscito (rete non compatibile)';
    default: return 'Errore di collegamento';
  }
}

export class NetSession {
  constructor() {
    this.peer = null;
    this.peers = []; // collegamenti aperti: host -> un elemento per ospite, ospite -> solo l'host
    this.host = false; this.code = '';
    this.size = 2; // giocatori nella stanza: 2 (1v1) o 4 (2v2)
    this.mySeat = 0;
    this.status = 'idle'; // idle | connecting | waiting | connected | closed
    this.error = '';
    this.onMessage = () => {}; // (messaggio, collegamento) per i messaggi della stanza
    this.onClose = () => {};
    this.onConnected = () => {}; // ospite: collegato all'host
    this.onPeer = () => {}; // host: un ospite si e' collegato
    this.onPeerLeft = () => {}; // host: un ospite se n'e' andato prima della partita
    this.rtt = 0;
    this.inGame = false;
    this.resetLockstep();
  }

  get myTeam() { return this.mySeat % 2; }

  // ------------------------------------------------------------ collegamento
  async create({ size = 2 } = {}) {
    this.host = true; this.size = size; this.mySeat = 0;
    const P = await loadPeer();
    const config = { iceServers: await iceServers() };
    for (let tries = 0; tries < 5 && !this.peer; tries++) {
      this.code = randomCode();
      this.status = 'connecting';
      await new Promise((res) => {
        const peer = new P(PREFIX + this.code, { debug: 1, config });
        peer.on('open', () => { this.peer = peer; res(); });
        peer.on('error', (e) => {
          if (this.status === 'connected') return;
          if (e.type === 'unavailable-id') { peer.destroy(); res(); return; }
          this.fail(errText(e)); res();
        });
      });
      if (this.status === 'closed') return;
    }
    if (!this.peer) return this.fail('Impossibile creare la stanza');
    this.status = 'waiting';
    this.peer.on('connection', (conn) => {
      if (this.inGame || this.peers.length >= this.size - 1) {
        conn.on('open', () => { conn.send({ t: 'full' }); setTimeout(() => conn.close(), 300); });
        return;
      }
      this.attach(conn);
    });
    this.peer.on('disconnected', () => { if (!this.inGame && this.peer) this.peer.reconnect(); });
  }

  async join(code) {
    this.host = false; this.code = code;
    this.status = 'connecting';
    const P = await loadPeer();
    const config = { iceServers: await iceServers() };
    const peer = new P(undefined, { debug: 1, config });
    this.peer = peer;
    peer.on('error', (e) => { if (this.status !== 'connected') this.fail(errText(e)); });
    peer.on('open', () => {
      this.attach(peer.connect(PREFIX + code, { label: 'ctl', reliable: true, serialization: 'json' }));
      setTimeout(() => { if (this.status === 'connecting') this.fail('La stanza non risponde'); }, 15000);
    });
  }

  attach(conn) {
    const p = { conn, seat: null, lastRecv: performance.now(), pingAt: 0, open: false };
    this.peers.push(p);
    conn.on('open', () => {
      p.open = true;
      p.lastRecv = performance.now();
      this.status = 'connected';
      this.ping(p);
      if (this.host) this.onPeer(p); else this.onConnected();
    });
    conn.on('data', (d) => this.receive(d, p));
    conn.on('close', () => this.lost(p, 'si e\' scollegato'));
    conn.on('error', () => this.lost(p, 'ha perso il collegamento'));
  }

  /** Un collegamento si e' chiuso: prima della partita si libera il posto, durante la partita si chiude tutto. */
  lost(p, why) {
    if (!this.peers.includes(p)) return;
    this.peers = this.peers.filter((x) => x !== p);
    if (this.host && !this.inGame) { this.onPeerLeft(p); return; }
    if (this.host && p.seat != null) this.send({ t: 'bye', s: p.seat }); // avvisa gli altri prima di chiudere
    this.leftSeat = p.seat;
    this.fail(this.host ? `Un giocatore ${why}` : 'La stanza e\' stata chiusa');
  }

  receive(d, p) {
    p.lastRecv = performance.now();
    if (!d || typeof d !== 'object') return;
    switch (d.t) {
      case 'ping': return this.sendTo(p, { t: 'pong', s: d.s });
      case 'pong': { const r = performance.now() - d.s; this.rtt = this.rtt ? this.rtt * 0.8 + r * 0.2 : r; return; }
      case 'full': return this.fail('La stanza e\' gia\' piena');
    }
    if (LOCKSTEP.has(d.t)) {
      // l'host non si fida del posto scritto nel messaggio: usa quello del collegamento, e inoltra agli altri
      if (this.host) {
        if (p.seat == null) return;
        d.s = p.seat;
        for (const o of this.peers) if (o !== p) this.sendTo(o, d);
      }
      return this.lockstepMsg(d);
    }
    this.onMessage(d, p);
  }

  sendTo(p, msg) { if (p && p.conn && p.conn.open) try { p.conn.send(msg); } catch { /* chiuso */ } }
  /** Ospite: manda all'host. Host: manda a tutti. */
  send(msg) { for (const p of this.peers) this.sendTo(p, msg); }
  ping(p) { p.pingAt = performance.now(); this.sendTo(p, { t: 'ping', s: p.pingAt }); }

  fail(why) {
    if (this.status === 'closed') return;
    this.status = 'closed';
    this.error = why;
    this.close();
    this.onClose(why);
  }

  leave() {
    this.send({ t: 'bye', s: this.mySeat });
    this.status = 'closed';
    setTimeout(() => this.close(), 200);
  }

  close() {
    for (const p of this.peers) try { p.conn.close(); } catch { /* gia' chiuso */ }
    try { if (this.peer) this.peer.destroy(); } catch { /* gia' chiuso */ }
    this.peers = []; this.peer = null;
  }

  keepAlive(now = performance.now()) {
    for (const p of this.peers) {
      if (!p.open) continue;
      if (now - p.pingAt > 1000) this.ping(p);
      // si controlla solo in partita: nella stanza chi aspetta puo' uscire dall'app (es. per mandare il link)
      if (this.inGame && now - p.lastRecv > 10000) { this.lost(p, 'non risponde piu\''); return; }
    }
  }

  // ------------------------------------------------------------ carte giocate (lockstep)
  /** seats: quanti giocatori ci sono in partita. */
  resetLockstep(delay = DEFAULT_DELAY, seats = 2) {
    this.delay = delay;
    this.seats = seats;
    this.cmds = new Map(); // tick -> [{seat, key, x, y}]
    this.upTo = new Array(seats).fill(delay); // il posto i non mandera' altre carte per i turni < upTo[i]
    this.myHashes = new Map();
    this.otherHashes = new Map(); // tick -> [hash degli altri]
    this.desync = false;
    this.onDesync = this.onDesync || (() => {});
    this._lastOkSent = 0;
  }

  /** Inizio partita: l'host assegna i posti ai collegamenti. */
  startGame(delay, seats) {
    this.inGame = true;
    const now = performance.now();
    for (const p of this.peers) p.lastRecv = now; // si riparte da zero col controllo di chi non risponde
    this.resetLockstep(delay, seats);
  }

  get myUpTo() { return this.upTo[this.mySeat]; }
  set myUpTo(v) { this.upTo[this.mySeat] = v; }
  /** Il piu' indietro degli altri giocatori. */
  get remoteUpTo() {
    let m = Infinity;
    for (let i = 0; i < this.seats; i++) if (i !== this.mySeat) m = Math.min(m, this.upTo[i]);
    return m === Infinity ? this.myUpTo : m;
  }

  /** Il mio giocatore gioca una carta: verra' eseguita tra qualche turno su tutti i telefoni. */
  playCard(currentTick, key, x, y) {
    const k = Math.max(currentTick + this.delay, this.myUpTo);
    const cmd = { seat: this.mySeat, key, x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100 };
    this.addCmd(k, cmd);
    this.myUpTo = k + 1;
    this.send({ t: 'cmd', s: this.mySeat, k, c: { key: cmd.key, x: cmd.x, y: cmd.y }, u: this.myUpTo });
    return k;
  }

  lockstepMsg(d) {
    const s = d.s | 0;
    if (s === this.mySeat || s < 0 || s >= this.seats) return;
    switch (d.t) {
      case 'cmd': {
        const c = d.c || {};
        this.addCmd(d.k, { seat: s, key: c.key, x: +c.x, y: +c.y });
        if (d.u > this.upTo[s]) this.upTo[s] = d.u;
        return;
      }
      case 'ok': if (d.u > this.upTo[s]) this.upTo[s] = d.u; return;
      case 'hash': return this.receiveHash(d);
      case 'bye': this.leftSeat = s; return this.fail(this.seats > 2 ? 'Un giocatore ha lasciato la partita' : 'L\'avversario ha lasciato la partita');
    }
  }

  addCmd(k, cmd) {
    if (!this.cmds.has(k)) this.cmds.set(k, []);
    this.cmds.get(k).push(cmd);
  }

  /** Da chiamare prima di ogni turno: avvisa gli altri fin dove possono andare avanti. */
  publish(tick) {
    const up = tick + this.delay;
    if (up > this.myUpTo) this.myUpTo = up;
    if (this.myUpTo - this._lastOkSent >= 2) {
      this._lastOkSent = this.myUpTo;
      this.send({ t: 'ok', s: this.mySeat, u: this.myUpTo });
    }
  }

  canStep(tick) { return tick < this.myUpTo && tick < this.remoteUpTo; }

  /** Carte da eseguire in questo turno, sempre nello stesso ordine su tutti i telefoni. */
  takeCmds(tick) {
    const list = this.cmds.get(tick) || [];
    this.cmds.delete(tick);
    return list.sort((a, b) => a.seat - b.seat);
  }

  // ------------------------------------------------------------ controllo che le partite siano uguali
  sendHash(tick, h) {
    this.myHashes.set(tick, h);
    this.send({ t: 'hash', s: this.mySeat, k: tick, h });
    if (this.myHashes.size > 50) this.myHashes.delete(this.myHashes.keys().next().value);
    this.checkHash(tick);
  }

  receiveHash(d) {
    if (!this.otherHashes.has(d.k)) this.otherHashes.set(d.k, []);
    this.otherHashes.get(d.k).push(d.h);
    if (this.otherHashes.size > 60) this.otherHashes.delete(this.otherHashes.keys().next().value);
    this.checkHash(d.k);
  }

  checkHash(k) {
    const a = this.myHashes.get(k), list = this.otherHashes.get(k);
    if (a === undefined || !list) return;
    if (list.some((b) => b !== a) && !this.desync) { this.desync = true; this.onDesync(k); }
  }
}
