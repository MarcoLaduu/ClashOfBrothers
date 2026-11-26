// Prova del motore senza grafica: fa giocare il computer contro se stesso.
// Avvio: node test/sim-test.mjs
import { Game } from '../src/game/engine.js';
import { createAI } from '../src/game/ai.js';
import { CARD_IDS, DEFAULT_DECKS } from '../src/game/cards.js';
import { mulberry32 } from '../src/game/rng.js';

const N = Number(process.argv[2] || 200);
const r = mulberry32(42);
const pick = () => { const a = [...CARD_IDS]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a.slice(0, 8); };
let w = [0, 0, 0], totT = 0, plays = 0, crowns = 0, maxEnts = 0;
const t0 = Date.now();
for (let i = 0; i < N; i++) {
  const decks = i < 16 ? [DEFAULT_DECKS[i % 4], DEFAULT_DECKS[(i + 1) % 4]] : [pick(), pick()];
  const g = new Game({ decks, seed: i + 1 });
  const ais = [createAI(0, 'normale', mulberry32(i * 2 + 1)), createAI(1, 'normale', mulberry32(i * 2 + 2))];
  let steps = 0;
  while (!g.over && steps < 20000) { ais[0](g); ais[1](g); g.step(); g.drainEvents(); steps++; maxEnts = Math.max(maxEnts, g.ents.length); }
  w[g.winner === -1 ? 2 : g.winner]++;
  totT += g.t; plays += Object.values(g.players[0].spent).reduce((a, b) => a + b, 0);
  crowns += g.crowns(0) + g.crowns(1);
}
console.log({ partite: N, vittorie0: w[0], vittorie1: w[1], pareggi: w[2], durataMedia: (totT / N).toFixed(0) + 's',
  carteGiocateG0: (plays / N).toFixed(1), coroneMedie: (crowns / N).toFixed(2), maxEntita: maxEnts, msPerPartita: ((Date.now() - t0) / N).toFixed(0) });
