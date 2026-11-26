// Giocatore automatico (modalita' Allenamento). Stessa logica usata nelle simulazioni di bilanciamento:
// difende, usa gli incantesimi sui gruppi, attacca quando ha l'elisir pieno.
import { CARDS } from './cards.js';
import { BRIDGES, L } from './engine.js';

const UNIT_VALUE = { MiniGolem: 1.0, Draghetto: 0.7 };
const laneOf = (x) => (x < 9 ? 0 : 1);

// L'IA usa un suo generatore casuale, separato da quello della partita.
export function createAI(team, level = 'normale', rand = Math.random) {
  let nextThink = 0;
  const reaction = level === 'facile' ? 1.2 : level === 'difficile' ? 0.35 : 0.6;
  return function think(g) {
    if (g.t < nextThink || g.over) return;
    nextThink = g.t + reaction + rand() * 0.3;
    decide(g, team, level, rand);
  };
}

function decide(g, seat, level, rand) {
  const p = g.players[seat];
  const team = p.team; // nel 2v2 il posto e la squadra sono diversi
  const r = rand;
  const rel = (y) => (team === 0 ? y : L - y);
  const absy = (d) => (team === 0 ? d : L - d);
  const foes = g.ents.filter((e) => e.alive && e.team !== team && !e.tower);
  const mine = g.ents.filter((e) => e.alive && e.team === team && !e.tower && !e.building);
  const hand = p.hand.filter((h) => CARDS[h].cost <= p.elixir);
  if (!hand.length) return;
  const val = (e) => e.value || UNIT_VALUE[e.card] || 0.5;
  const play = (key, x, y) => g.play(seat, key, x, Math.min(L - 0.6, Math.max(0.6, y)));

  // 1) incantesimi di danno
  for (const h of hand) {
    const c = CARDS[h];
    if (c.kind !== 'spell') continue;
    let best = null, bv = 0;
    for (const e of foes) {
      if (e.deployT > 0.3) continue;
      let v = 0, cand;
      if (h === 'Rotolata') {
        const start = e.y - (team === 0 ? 1 : -1);
        const hit = foes.filter((o) => !o.air && Math.abs(o.x - e.x) <= c.width / 2 && (o.y - start) * (team === 0 ? 1 : -1) >= 0 && (o.y - start) * (team === 0 ? 1 : -1) <= c.length);
        v = hit.reduce((s, o) => s + (Math.min(o.hp, c.dmg) / o.maxhp) * val(o), 0) + 0.5 * hit.filter((o) => rel(o.y) < 12).length;
        cand = [e.x, start];
      } else {
        const dmg = c.dmg != null ? c.dmg : c.dps * c.dur * 0.55;
        const hit = foes.filter((o) => Math.sqrt((o.x - e.x) ** 2 + (o.y - e.y) ** 2) <= c.r + o.radius);
        v = hit.reduce((s, o) => s + (Math.min(o.hp, dmg) / o.maxhp) * val(o), 0);
        if (c.stun) v += hit.filter((o) => o.special === 'charge' && o.charged).length * 0.6;
        cand = [e.x, e.y];
      }
      if (v > bv) { bv = v; best = cand; }
    }
    const thresh = c.cost * (p.elixir > 8 ? 0.85 : 1.05);
    if (best && bv >= thresh && play(h, best[0], best[1])) return;
    if (c.dmg) {
      const tw = g.towers[1 - team];
      for (const t of [tw[0], tw[1], tw.king]) {
        if (t.alive && t.hp <= c.dmg * 0.3 && play(h, t.x, t.y)) return;
      }
    }
  }

  // 2) difesa
  const threat = { 0: [], 1: [] };
  for (const e of foes) if (rel(e.y) < 17 && e.deployT <= 0.8) threat[laneOf(e.x)].push(e);
  const tv = { 0: threat[0].reduce((s, e) => s + val(e), 0), 1: threat[1].reduce((s, e) => s + val(e), 0) };
  const lane = tv[0] >= tv[1] ? 0 : 1;
  if (tv[lane] > 0) {
    const th = threat[lane];
    const front = th.reduce((a, b) => (rel(a.y) < rel(b.y) ? a : b));
    const nAir = th.filter((e) => e.air).length;
    const nSmall = th.filter((e) => e.maxhp <= 500).length;
    const big = Math.max(...th.map((e) => e.hp));
    const buildOnly = th.every((e) => e.tgt === 'build');
    let best = null, bs = -Infinity;
    for (const h of hand) {
      const c = CARDS[h];
      if (c.kind !== 'troop' && c.kind !== 'building') continue;
      if (nAir && nAir === th.length && c.tgt !== 'all' && c.kind === 'troop') continue;
      let s;
      if (c.kind === 'building' && c.dmg === 0 && !buildOnly) s = 0.3;
      else {
        s = ((c.dmg / c.hs) * (c.count || 1)) / 100;
        if (nSmall >= 3 && c.splash) s += 3;
        if (big > 1500 && ((c.count || 1) >= 3 || c.dmg >= 250)) s += 2;
        if (buildOnly && c.kind === 'building') s += 2.5;
        if (c.tgt === 'all') s += nAir;
        s += ((c.hp || 0) * (c.count || 1)) / 1500;
      }
      s -= Math.abs(c.cost - Math.max(2, tv[lane])) * 0.6;
      s += r() * 1.5;
      if (s > bs) { bs = s; best = h; }
    }
    if (best) {
      const c = CARDS[best];
      let y, x = Math.min(16.5, Math.max(1.5, front.x));
      if (c.kind === 'building') { y = absy(10); x = lane === 0 ? 6.5 : 11.5; }
      else if ((c.rng || 1) > 3) y = absy(Math.max(3.5, Math.min(10, rel(front.y) - c.rng - 1)));
      else y = absy(Math.max(4, Math.min(14, rel(front.y) - 2.5)));
      if (play(best, x, y)) return;
    }
  }

  // 3) potenziamenti
  for (const h of hand) {
    const c = CARDS[h];
    if (c.kind !== 'buff') continue;
    for (const l of [0, 1]) {
      const grp = mine.filter((e) => laneOf(e.x) === l && e.target && Math.sqrt((e.target.x - e.x) ** 2 + (e.target.y - e.y) ** 2) < 6);
      if (grp.length && grp.reduce((s, e) => s + val(e), 0) >= 4) {
        if (h === 'DocLady' && grp.reduce((s, e) => s + e.maxhp - e.hp, 0) < 800) continue;
        const cx = grp.reduce((s, e) => s + e.x, 0) / grp.length, cy = grp.reduce((s, e) => s + e.y, 0) / grp.length;
        if (play(h, cx, cy)) return;
      }
    }
  }

  // 4) attacco
  const double = g.doubleElixir;
  for (const l of [0, 1]) {
    const push = mine.filter((e) => laneOf(e.x) === l && rel(e.y) > 8);
    if (push.length && p.elixir >= 4) {
      const lead = push.reduce((a, b) => (rel(a.y) > rel(b.y) ? a : b));
      const sup = hand.filter((h) => CARDS[h].kind === 'troop' && h !== lead.card && CARDS[h].cost <= p.elixir - 1);
      if (sup.length && rel(lead.y) < 22) {
        const h = sup[Math.floor(r() * sup.length)];
        if (play(h, BRIDGES[l], absy(Math.max(1, Math.min(14, rel(lead.y) - 2))))) return;
      }
    }
  }
  const limit = double ? 7 : level === 'facile' ? 10 : 9.3;
  if (p.elixir >= limit) {
    const tw = g.towers[1 - team];
    const alive = [0, 1].filter((l) => tw[l].alive);
    const l = alive.length ? alive.reduce((a, b) => (tw[a].hp + r() * 800 < tw[b].hp + r() * 800 ? a : b)) : (r() < 0.5 ? 0 : 1);
    const troops = hand.filter((h) => CARDS[h].kind === 'troop');
    if (!troops.length) return;
    const wc = troops.filter((h) => CARDS[h].tgt === 'build' || ['Pavone', 'Spritzu'].includes(h));
    const h = wc.length && r() < 0.8 ? wc[Math.floor(r() * wc.length)] : troops[Math.floor(r() * troops.length)];
    const y = CARDS[h].cost >= 6 ? 2 : 14;
    play(h, CARDS[h].cost >= 6 ? 9 + (l === 0 ? -2 : 2) : BRIDGES[l], absy(y));
  }
}
