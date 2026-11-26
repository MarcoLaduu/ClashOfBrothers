// Prova del gioco online senza rete: "telefoni" finti collegati con ritardi casuali.
// 1v1 (2 telefoni) e 2v2 (4 telefoni, gli ospiti parlano solo con l'host che inoltra).
// Controlla che tutte le partite restino identiche turno per turno.
// Avvio: node test/net-test.mjs
import { Game } from '../src/game/engine.js';
import { createAI } from '../src/game/ai.js';
import { CARD_IDS } from '../src/game/cards.js';
import { NetSession, DEFAULT_DELAY, DELAY_2V2 } from '../src/net/net.js';
import { mulberry32 } from '../src/game/rng.js';

const R = mulberry32(7);
const pick = () => [...CARD_IDS].sort(() => R() - 0.5).slice(0, 8);
let fails = 0;

function runMatch(n, seed) {
  const decks = Array.from({ length: n }, pick);
  let now = 0;
  const side = [];
  for (let seat = 0; seat < n; seat++) {
    const s = new NetSession();
    s.host = seat === 0; s.mySeat = seat; s.status = 'connected';
    side.push({ s, g: new Game({ decks, seed }), ai: createAI(seat, 'normale', mulberry32(seed * 10 + seat)), queue: [] });
  }
  // collegamenti finti host <-> ospite, "affidabili e ordinati" come quelli veri ma in ritardo
  const link = (a, b) => {
    let lastAt = 0;
    const pa = { seat: b, open: true, lastRecv: 0, pingAt: 0 };
    const pb = { seat: null, open: true, lastRecv: 0, pingAt: 0 };
    pa.conn = { open: true, send: (m) => { lastAt = Math.max(lastAt, now + 1 + Math.floor(R() * 6)); side[b].queue.push({ at: lastAt, p: pb, m: JSON.parse(JSON.stringify(m)) }); } };
    let lastBack = 0;
    pb.conn = { open: true, send: (m) => { lastBack = Math.max(lastBack, now + 1 + Math.floor(R() * 6)); side[a].queue.push({ at: lastBack, p: pa, m: JSON.parse(JSON.stringify(m)) }); } };
    side[a].s.peers.push(pa);
    side[b].s.peers.push(pb);
  };
  for (let seat = 1; seat < n; seat++) link(0, seat);
  const delay = n > 2 ? DELAY_2V2 : DEFAULT_DELAY;
  for (const x of side) x.s.startGame(delay, n);
  let mismatch = null;
  for (const x of side) x.s.onDesync = (k) => { mismatch = k; };
  while (!side.every((x) => x.g.over) && now < 400000) {
    now++;
    for (const x of side) while (x.queue.length && x.queue[0].at <= now) { const q = x.queue.shift(); x.s.receive(q.m, q.p); }
    for (const [i, x] of side.entries()) {
      if (x.g.over) continue;
      if (R() < 0.15) continue; // un telefono a volte e' piu' lento
      x.s.publish(x.g.tick);
      if (!x.s.canStep(x.g.tick)) continue;
      // l'IA "tocca lo schermo": invece di giocare subito, manda la carta in rete
      const realPlay = x.g.play.bind(x.g);
      x.g.play = (seat, key, px, py) => { if (seat === i) x.s.playCard(x.g.tick, key, px, py); return true; };
      x.ai(x.g);
      x.g.play = realPlay;
      for (const c of x.s.takeCmds(x.g.tick)) x.g.play(c.seat, c.key, c.x, c.y);
      x.g.step(); x.g.drainEvents();
      if (x.g.tick % 100 === 0) x.s.sendHash(x.g.tick, x.g.stateHash());
    }
  }
  const h = side[0].g.stateHash();
  const same = side.every((x) => x.g.stateHash() === h && x.g.winner === side[0].g.winner);
  const played = side[0].g.players.map((p) => Object.values(p.spent).reduce((a, b) => a + b, 0));
  return { same: same && mismatch === null, mismatch, ticks: side.map((x) => x.g.tick), winner: side[0].g.winner, played };
}

for (const [n, count] of [[2, 12], [4, 12]]) {
  for (let m = 0; m < count; m++) {
    const r = runMatch(n, 1000 + n * 100 + m);
    if (!r.same) fails++;
    console.log(`${n === 2 ? '1v1' : '2v2'} partita ${m + 1}: turni ${r.ticks.join('/')} vincitore ${r.winner} carte ${r.played.join(',')} ${r.same ? 'UGUALI' : 'DIVERSE al turno ' + r.mismatch}`);
  }
}
console.log(fails ? `ERRORI: ${fails}` : 'Tutte le partite sono rimaste identiche');
