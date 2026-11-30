// Motore di gioco: regole, movimento, combattimento, incantesimi.
// Non sa nulla di grafica: la grafica legge lo stato e gli eventi.
// Coordinate: x da 0 a 18 (larghezza), y da 0 a 32 (lunghezza).
// Squadra 0 in basso (y piccole), squadra 1 in alto.
// Giocatori ("posti"): 2 nell'1 contro 1, 4 nel 2 contro 2. Il posto i gioca nella squadra i % 2,
// cosi' nell'1v1 posto e squadra coincidono. Ognuno ha mazzo, mano ed elisir suoi.

import { CARDS, MINIGOLEM, DRAGHETTO, SIDE_TOWER, KING_TOWER, TOWER_SPELL_MULT } from './cards.js';
import { mulberry32 } from './rng.js';

export const W = 18, L = 32;
export const RIVER_LO = 15, RIVER_HI = 17;
export const BRIDGES = [3.5, 14.5];
export const DT = 0.05;
export const REG_TIME = 180, DOUBLE_AT = 120, OT_TIME = 60;
const SIGHT = 5.5;
const ELIXIR_RATE = 1 / 2.8;

const fwd = (team) => (team === 0 ? 1 : -1);
// Solo operazioni che danno lo stesso risultato su tutti i browser (sqrt si', hypot/sin/cos no):
// cosi' due telefoni diversi simulano esattamente la stessa partita online.
const len = (dx, dy) => Math.sqrt(dx * dx + dy * dy);
const dist = (a, b) => len(a.x - b.x, a.y - b.y);
// posizioni dei gruppi di truppe (calcolate una volta, uguali ovunque)
const SPAWN_RING = {
  3: [[0.55, 0], [-0.275, 0.476], [-0.275, -0.476]],
  6: [[0.8, 0], [0.4, 0.693], [-0.4, 0.693], [-0.8, 0], [-0.4, -0.693], [0.4, -0.693]],
};

class Player {
  constructor(seat, deck, rand) {
    this.seat = seat;
    this.team = seat % 2;
    const d = [...deck];
    for (let i = d.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [d[i], d[j]] = [d[j], d[i]];
    }
    this.hand = d.slice(0, 4);
    this.queue = d.slice(4);
    this.elixir = 5;
    this.spent = {};
  }
  get next() { return this.queue[0]; }
  use(key) {
    const i = this.hand.indexOf(key);
    this.hand.splice(i, 1);
    this.queue.push(key);
    this.hand.splice(i, 0, this.queue.shift()); // la nuova carta prende il posto di quella giocata
    this.elixir -= CARDS[key].cost;
    this.spent[key] = (this.spent[key] || 0) + 1;
  }
}

export class Game {
  constructor({ decks, seed = 1 }) {
    this.rand = mulberry32(seed);
    this.t = 0;
    this.tick = 0;
    this.nextId = 1;
    this.ents = [];
    this.effects = [];
    this.pending = [];
    this.rollers = [];
    this.events = [];
    this.over = false;
    this.winner = null;
    this.players = decks.map((d, i) => new Player(i, d, this.rand));
    this.towers = { 0: {}, 1: {} };
    for (const team of [0, 1]) {
      for (const [lane, x] of [[0, BRIDGES[0]], [1, BRIDGES[1]]]) {
        const t = this.make({
          team, x, y: team === 0 ? 6.5 : 25.5, ...SIDE_TOWER, tgt: 'all', tower: true, building: true,
          lane, radius: 1.4, name: 'Torre', deployT: 0, projectile: 'arrow',
        });
        this.towers[team][lane] = t;
      }
      this.towers[team].king = this.make({
        team, x: 9, y: team === 0 ? 3 : 29, ...KING_TOWER, tgt: 'all', tower: true, building: true, king: true,
        active: false, radius: 1.9, name: 'Base del Capo', deployT: 0, projectile: 'cannon',
      });
    }
  }

  // ---------------------------------------------------------------- entita'
  make(p) {
    const e = {
      id: this.nextId++, team: 0, x: 0, y: 0, hp: 1, maxhp: 1, dmg: 0, hs: 1, cd: 0, spd: 0, rng: 0.8,
      tgt: 'ground', air: false, building: false, tower: false, king: false, active: true, splash: 0,
      special: null, card: null, name: '', slow: 0, stunT: 0, rage: 0, hasteT: 0, life: null, lifeMax: null,
      spawnEvery: null, spawnT: 0, deathSpawn: 0, death: null, target: null, retargetT: 0, deployT: 1,
      heal: 0, healR: 0, knockN: 0, charged: false, moved: 0, chargeDmg: 0, tauntCd: 0, tauntT: 0, broCd: 0,
      owner: null, radius: 0.4, value: 0, alive: true, size: 1, color: '#888', projectile: null, lane: null, attackT: -9,
      ...p,
    };
    e.maxhp = e.hp;
    if (e.owner == null) e.owner = e.team;
    if (e.life != null) e.lifeMax = e.life;
    if (e.spawnEvery) e.spawnT = e.spawnEvery;
    this.ents.push(e);
    this.emit({ type: 'spawn', id: e.id });
    return e;
  }

  emit(ev) { this.events.push(ev); }
  drainEvents() { const e = this.events; this.events = []; return e; }

  spawnUnit(team, x, y, st, card, deploy = 1, value = 0, owner = team) {
    return this.make({
      team, owner, x, y, hp: st.hp, dmg: st.dmg, hs: st.hs, spd: st.spd || 0, rng: st.rng, tgt: st.tgt,
      air: !!st.air, splash: st.splash || 0, special: st.special || null, death: st.death || null,
      heal: st.heal || 0, healR: st.healR || 0, chargeDmg: st.chargeDmg || 0, card, name: st.name,
      size: st.size || 1, radius: (st.size || 1) * 0.42, color: st.color, projectile: st.projectile || null,
      deployT: deploy, value: value || st.value || 0,
    });
  }

  // ---------------------------------------------------------------- regole utili
  crowns(team) {
    const o = this.towers[1 - team];
    if (!o.king.alive) return 3;
    return (o[0].alive ? 0 : 1) + (o[1].alive ? 0 : 1);
  }

  canHit(a, b) {
    if (a.tgt === 'build') return b.building;
    if (b.air && a.tgt !== 'all') return false;
    return true;
  }

  /** Zona in cui una squadra puo' schierare truppe ed edifici */
  canPlace(team, key, x, y) {
    if (x < 0.5 || x > W - 0.5 || y < 0.5 || y > L - 0.5) return false;
    const c = CARDS[key];
    if (c.kind === 'spell' || c.kind === 'buff') return true;
    const rel = team === 0 ? y : L - y;
    if (rel <= RIVER_LO - 0.5) return true;
    // come in Clash Royale: abbattuta una torre laterale, le truppe si possono schierare anche nella
    // meta' di campo nemico di quella corsia (meta' larghezza dell'arena), dal fiume fino alla base della torre
    if (c.kind !== 'troop') return false;
    const enemy = this.towers[1 - team];
    for (const lane of [0, 1]) {
      const t = enemy[lane];
      if (t.alive) continue;
      const inLane = lane === 0 ? x <= W / 2 : x >= W / 2;
      const tRel = team === 0 ? t.y : L - t.y;
      if (inLane && rel >= RIVER_HI + 0.5 && rel <= tRel + t.radius) return true;
    }
    return false;
  }

  /** Il giocatore al posto `seat` gioca una carta. Restituisce true se e' andata a buon fine. */
  play(seat, key, x, y) {
    if (this.over) return false;
    const p = this.players[seat];
    if (!p) return false;
    const team = p.team;
    const c = CARDS[key];
    if (!c || !p.hand.includes(key) || p.elixir < c.cost || !this.canPlace(team, key, x, y)) return false;
    p.use(key);
    this.emit({ type: 'play', team, seat, key, x, y });
    if (c.kind === 'troop') {
      const n = c.count;
      const ring = SPAWN_RING[n] || [[0, 0]];
      for (let i = 0; i < n; i++) {
        const [ox, oy] = ring[i % ring.length];
        this.spawnUnit(team, x + ox, y + oy, c, key, 1, c.cost / n, seat);
      }
    } else if (c.kind === 'building') {
      this.make({
        team, owner: seat, x, y, hp: c.hp, dmg: c.dmg, hs: c.hs, rng: c.rng, tgt: c.tgt, building: true, card: key, name: c.name,
        life: c.life, spawnEvery: c.spawnEvery || null, deathSpawn: c.deathSpawn || 0, value: c.cost,
        size: c.size, radius: 1.0, color: c.color, projectile: c.projectile || null,
      });
    } else if (c.kind === 'spell') {
      if (key === 'Rotolata') {
        this.rollers.push({ id: this.nextId++, team, x, y, dir: fwd(team), dist: 0, hit: new Set() });
        this.emit({ type: 'roller', team, x, y });
      } else if (key === 'Profumo') {
        this.effects.push({ kind: 'Profumo', team, x, y, r: c.r, until: this.t + c.dur });
      } else {
        this.pending.push({ key, team, x, y, at: this.t + (c.delay || 0) });
      }
    } else if (c.kind === 'buff') {
      if (c.dmg) {
        for (const e of this.ents) {
          if (e.alive && e.team !== team && dist(e, { x, y }) <= c.r + e.radius) this.damage(e, c.dmg * (e.tower ? TOWER_SPELL_MULT : 1));
        }
      }
      this.effects.push({ kind: key, team, x, y, r: c.r, until: this.t + c.dur });
    }
    return true;
  }

  // ---------------------------------------------------------------- danni e morti
  damage(e, amount) {
    if (!e.alive) return;
    e.hp -= amount;
    if (e.king && !e.active) e.active = true;
    if (e.hp <= 0) this.kill(e);
  }

  kill(e) {
    if (!e.alive) return;
    e.alive = false;
    e.hp = 0;
    this.emit({ type: 'death', id: e.id, x: e.x, y: e.y, tower: e.tower, king: e.king, team: e.team, card: e.card });
    if (e.tower && !e.king) this.towers[e.team].king.active = true;
    if (e.death === 'golem') {
      for (const dx of [-0.6, 0.6]) this.spawnUnit(e.team, e.x + dx, e.y, MINIGOLEM, 'MiniGolem', 0.3, 0, e.owner);
      this.effects.push({ kind: 'slowpool', team: e.team, x: e.x, y: e.y, r: 2.5, slow: 0.35, until: this.t + 4 });
    }
    for (let i = 0; i < e.deathSpawn; i++) {
      this.spawnUnit(e.team, e.x + (i - 0.5), e.y + fwd(e.team) * 0.5, DRAGHETTO, 'Draghetto', 0.3, 0, e.owner);
    }
  }

  resolveSpell(s) {
    const c = CARDS[s.key];
    this.emit({ type: 'spell', key: s.key, team: s.team, x: s.x, y: s.y, r: c.r });
    for (const e of this.ents) {
      if (!e.alive || e.team === s.team) continue;
      if (dist(e, s) > c.r + e.radius) continue;
      this.damage(e, c.dmg * (e.tower ? TOWER_SPELL_MULT : 1));
      if (c.stun && e.alive) {
        e.stunT = this.t + c.stun;
        e.cd = Math.max(e.cd, 0.3);
        if (e.special === 'charge') { e.charged = false; e.moved = 0; }
      }
    }
  }

  // ---------------------------------------------------------------- movimento
  waypoint(e, tx, ty) {
    if (e.air) return [tx, ty];
    const side = (y) => (y < RIVER_LO ? 0 : y > RIVER_HI ? 1 : -1);
    const se = side(e.y), st = side(ty);
    const nearestBridge = (x) => (Math.abs(x - BRIDGES[0]) < Math.abs(x - BRIDGES[1]) ? BRIDGES[0] : BRIDGES[1]);
    if (se === -1) {
      const bx = nearestBridge(e.x);
      if (st === -1) return [tx, ty];
      return [bx, st === 1 ? RIVER_HI + 0.4 : RIVER_LO - 0.4];
    }
    if (se === st) return [tx, ty];
    let bx = BRIDGES[0];
    if (Math.abs(e.x - BRIDGES[1]) + Math.abs(tx - BRIDGES[1]) < Math.abs(e.x - BRIDGES[0]) + Math.abs(tx - BRIDGES[0])) bx = BRIDGES[1];
    const entryY = se === 0 ? RIVER_LO - 0.2 : RIVER_HI + 0.2;
    const exitY = se === 0 ? RIVER_HI + 0.4 : RIVER_LO - 0.4;
    if (Math.abs(e.x - bx) > 0.3) return [bx, entryY];
    return [bx, exitY];
  }

  moveTowards(e, tx, ty, step) {
    const [wx, wy] = this.waypoint(e, tx, ty);
    const dx = wx - e.x, dy = wy - e.y, d = len(dx, dy);
    if (d < 1e-6) return 0;
    const s = Math.min(step, d);
    e.x += (dx / d) * s;
    e.y += (dy / d) * s;
    e.heading = Math.atan2(dx, dy);
    return s;
  }

  pickTarget(e) {
    const now = this.t;
    if (!e.tower) {
      for (const o of this.ents) {
        if (o.alive && o.special === 'taunt' && o.tauntT > now && o.team !== e.team && dist(o, e) <= 4.5 && this.canHit(e, o)) return o;
      }
    }
    let best = null, bd = Infinity;
    // anche chi colpisce solo edifici guarda solo vicino: le torri lontane le sceglie la regola della corsia qui sotto
    const sight = e.building ? e.rng : e.rng + SIGHT;
    for (const o of this.ents) {
      if (!o.alive || o.team === e.team || o.deployT > 0.6 || !this.canHit(e, o)) continue;
      if (e.king && !e.active) continue;
      const d = dist(o, e) - o.radius;
      if (d <= sight && d < bd) { best = o; bd = d; }
    }
    if (!best && !e.building) {
      // nessuno in vista: la torre della propria corsia; se e' caduta si va dritti al Capo
      // (non verso la torre dell'altra corsia, anche se fosse piu' vicina)
      const enemy = this.towers[1 - e.team];
      const lane = e.x < W / 2 ? 0 : 1;
      if (enemy[lane].alive && this.canHit(e, enemy[lane])) return enemy[lane];
      if (enemy.king.alive && this.canHit(e, enemy.king)) return enemy.king;
      for (const o of this.ents) {
        if (!o.alive || o.team === e.team || !o.tower || !this.canHit(e, o)) continue;
        const d = dist(o, e);
        if (d < bd) { best = o; bd = d; }
      }
    }
    return best;
  }

  act(e) {
    e.retargetT -= DT;
    if (e.target && e.target.alive && e.retargetT <= 0) {
      if (dist(e, e.target) - e.target.radius - e.radius <= e.rng) e.retargetT = 0.5; // agganciato: resta
    }
    if (!e.target || !e.target.alive || e.retargetT <= 0) {
      e.target = this.pickTarget(e);
      e.retargetT = 0.5;
    }
    const tg = e.target;
    if (!tg) return;
    const d = dist(e, tg) - tg.radius - e.radius;
    const speedMul = (1 - e.slow) * (1 + e.rage) * (e.hasteT > this.t ? 1.15 : 1);
    if (d > e.rng) {
      if (e.building) return;
      let step = e.spd * speedMul * DT;
      if (e.special === 'charge' && e.moved >= 2) { step *= 1.6; e.charged = true; }
      e.moved += this.moveTowards(e, tg.x, tg.y, step);
      e.moving = true;
      return;
    }
    e.moving = false;
    e.heading = Math.atan2(tg.x - e.x, tg.y - e.y);
    e.cd -= DT * (1 + e.rage) * (1 - e.slow * 0.5);
    if (e.cd > 0) return;
    e.cd = e.hs;
    let dmg = e.dmg;
    if (e.special === 'charge') {
      if (e.charged) dmg = e.chargeDmg;
      this.emit({ type: 'special', id: e.id, kind: e.charged ? 'headbutt' : 'hit' });
      e.charged = false; e.moved = 0;
    }
    if (e.special === 'bro' && !tg.tower) {
      const p = this.players[e.owner];
      if (e.broCd <= this.t && p.elixir >= 1) {
        p.elixir -= 1;
        e.broCd = this.t + 15;
        this.emit({ type: 'special', id: e.id, kind: 'raffica' });
        this.damage(tg, 720);
      }
    }
    e.attackT = this.t;
    if (e.rng > 1.5) this.emit({ type: 'shot', id: e.id, kind: e.projectile || 'bolt', x: e.x, y: e.y, tx: tg.x, ty: tg.y, air: e.air, tair: tg.air });
    else this.emit({ type: 'hit', id: e.id, target: tg.id });
    if (e.splash) {
      for (const o of this.ents) {
        if (o.alive && o.team !== e.team && this.canHit(e, o) && dist(o, tg) <= e.splash + o.radius) this.damage(o, dmg);
      }
    } else {
      this.damage(tg, dmg);
    }
    // Doc Lady: ogni terzo pallone il bersaglio va in "Schermata Blu" e resta bloccato 1 secondo
    if (e.special === 'bluescreen' && !tg.building) {
      e.knockN++;
      if (e.knockN % 3 === 0 && tg.alive) {
        tg.stunT = this.t + 1;
        if (tg.special === 'charge') { tg.charged = false; tg.moved = 0; }
        this.emit({ type: 'special', id: e.id, kind: 'bsod', target: tg.id });
      }
    }
    if (e.special === 'knock' && !tg.building) {
      e.knockN++;
      if (e.knockN % 3 === 0 && tg.alive) {
        tg.y += 2 * fwd(e.team);
        this.keepOnLand(tg);
        e.target = null;
        this.emit({ type: 'special', id: e.id, kind: 'lancio' });
      }
    }
  }

  keepOnLand(e) {
    e.x = Math.min(W - 0.3, Math.max(0.3, e.x));
    e.y = Math.min(L - 0.3, Math.max(0.3, e.y));
    if (e.air || e.building) return;
    if (e.y > RIVER_LO && e.y < RIVER_HI) {
      const onBridge = BRIDGES.some((b) => Math.abs(e.x - b) < 1.0);
      if (!onBridge) e.y = e.y < 16 ? RIVER_LO : RIVER_HI;
    }
  }

  // ---------------------------------------------------------------- passo di simulazione
  step() {
    if (this.over) return;
    const now = this.t;
    const mult = now >= DOUBLE_AT ? 2 : 1;
    for (const p of this.players) p.elixir = Math.min(10, p.elixir + ELIXIR_RATE * DT * mult);

    // incantesimi in arrivo
    for (const s of this.pending.filter((s) => s.at <= now)) {
      this.pending.splice(this.pending.indexOf(s), 1);
      this.resolveSpell(s);
    }
    // rotolata
    for (const r of this.rollers) {
      const c = CARDS.Rotolata;
      const step = 8 * DT;
      r.y += r.dir * step;
      r.dist += step;
      for (const e of this.ents) {
        if (!e.alive || e.team === r.team || e.air || r.hit.has(e.id)) continue;
        if (Math.abs(e.x - r.x) <= c.width / 2 + e.radius && Math.abs(e.y - r.y) <= 0.6 + e.radius) {
          r.hit.add(e.id);
          this.damage(e, c.dmg * (e.tower ? TOWER_SPELL_MULT : 1));
          if (e.alive && !e.building) { e.y += r.dir * c.knock; this.keepOnLand(e); }
        }
      }
    }
    this.rollers = this.rollers.filter((r) => r.dist < CARDS.Rotolata.length);

    // zone ad effetto
    this.effects = this.effects.filter((f) => f.until > now);
    const live = this.ents.filter((e) => e.alive);
    for (const e of live) { e.slow = 0; e.rage = 0; }
    for (const f of this.effects) {
      for (const e of live) {
        if (!e.alive || dist(e, f) > f.r + e.radius) continue;
        const k = f.kind;
        if (k === 'Profumo' && e.team !== f.team) {
          this.damage(e, CARDS.Profumo.dps * DT * (e.tower ? TOWER_SPELL_MULT : 1));
          if (!e.tower) e.slow = Math.max(e.slow, CARDS.Profumo.slow);
        } else if (k === 'slowpool' && e.team !== f.team && !e.air && !e.building) {
          e.slow = Math.max(e.slow, f.slow);
        } else if (k === 'Drop' && e.team === f.team && !e.building) {
          e.rage = Math.max(e.rage, CARDS.Drop.rage);
        } else if (k === 'CtrlZ' && e.team === f.team && !e.building) {
          e.hp = Math.min(e.maxhp, e.hp + CARDS.CtrlZ.hps * DT);
          e.hasteT = now + DT;
        }
      }
    }

    // unita'
    for (const e of live) {
      if (!e.alive) continue;
      if (e.deployT > 0) { e.deployT -= DT; continue; }
      if (e.life != null) {
        e.life -= DT;
        e.hp -= (e.maxhp / e.lifeMax) * DT;
        if (e.hp <= 0 || e.life <= 0) { this.kill(e); continue; }
        if (e.spawnEvery) {
          e.spawnT -= DT;
          if (e.spawnT <= 0) {
            e.spawnT = e.spawnEvery;
            this.spawnUnit(e.team, e.x, e.y + fwd(e.team), DRAGHETTO, 'Draghetto', 0.5, 0, e.owner);
          }
        }
      }
      if (e.king && !e.active) continue;
      if (e.stunT > now) continue;
      if (e.heal) {
        for (const a of live) {
          if (a.alive && a.team === e.team && a !== e && !a.building && dist(a, e) <= e.healR) a.hp = Math.min(a.maxhp, a.hp + e.heal * DT);
        }
      }
      if (e.special === 'taunt') {
        e.tauntCd -= DT;
        if (e.tauntCd <= 0 && live.some((o) => o.alive && !o.building && o.team !== e.team && dist(o, e) <= 4)) {
          e.tauntT = now + 3;
          e.tauntCd = 10;
          this.emit({ type: 'special', id: e.id, kind: 'coda' });
        }
      }
      this.act(e);
    }

    // le truppe di terra non si sovrappongono
    const movers = this.ents.filter((e) => e.alive && !e.building);
    for (let i = 0; i < movers.length; i++) {
      for (let j = i + 1; j < movers.length; j++) {
        const a = movers[i], b = movers[j];
        if (a.air !== b.air) continue;
        const dx = b.x - a.x, dy = b.y - a.y, d = len(dx, dy) || 0.001, min = a.radius + b.radius;
        if (d < min) {
          const push = (min - d) / 2, ux = dx / d, uy = dy / d;
          const wa = a.radius > b.radius * 1.8 ? 0.2 : 1, wb = b.radius > a.radius * 1.8 ? 0.2 : 1;
          a.x -= ux * push * wa; a.y -= uy * push * wa;
          b.x += ux * push * wb; b.y += uy * push * wb;
          this.keepOnLand(a); this.keepOnLand(b);
        }
      }
    }

    // ...e non passano attraverso torri ed edifici: chi ci finisce dentro viene spinto fuori
    // e scivola di lato verso il suo bersaglio (cosi' aggira la torre invece di restarci incastrato)
    const blocks = this.ents.filter((e) => e.alive && e.building);
    for (const e of movers) {
      if (e.air || !e.alive) continue;
      for (const o of blocks) {
        const dx = e.x - o.x, dy = e.y - o.y, d = len(dx, dy) || 0.001, min = o.radius + e.radius;
        if (d >= min) continue;
        const ux = dx / d, uy = dy / d;
        e.x = o.x + ux * min;
        e.y = o.y + uy * min;
        const tg = e.target;
        if (tg && tg !== o && tg.alive) {
          // lato da cui girare: quello verso il bersaglio
          const side = ux * (tg.y - e.y) - uy * (tg.x - e.x) >= 0 ? 1 : -1;
          const slide = Math.min(0.06, e.spd * DT);
          e.x += -uy * slide * side;
          e.y += ux * slide * side;
        }
        this.keepOnLand(e);
      }
    }

    this.ents = this.ents.filter((e) => e.alive);
    this.t += DT;
    this.tick++;
    this.checkEnd();
  }

  checkEnd() {
    const k0 = this.towers[0].king.alive, k1 = this.towers[1].king.alive;
    let done = !k0 || !k1;
    if (!done && this.t >= REG_TIME) {
      if (this.crowns(0) !== this.crowns(1) || this.t >= REG_TIME + OT_TIME) done = true;
    }
    if (!done) return;
    this.over = true;
    const c0 = this.crowns(0), c1 = this.crowns(1);
    if (c0 !== c1) this.winner = c0 > c1 ? 0 : 1;
    else {
      const lowest = (team) => {
        const tw = this.towers[team];
        return Math.min(...[tw[0], tw[1], tw.king].filter((x) => x.alive).map((x) => x.hp / x.maxhp));
      };
      const l0 = lowest(0), l1 = lowest(1);
      this.winner = Math.abs(l0 - l1) < 0.01 ? -1 : l0 > l1 ? 0 : 1;
    }
    this.emit({ type: 'over', winner: this.winner });
  }

  /** Impronta dello stato: se due telefoni la calcolano diversa, le partite si sono separate. */
  stateHash() {
    let h = 2166136261;
    const mix = (v) => { h ^= v | 0; h = Math.imul(h, 16777619); };
    mix(this.tick); mix(this.ents.length);
    for (const e of this.ents) { mix(e.id); mix(Math.round(e.hp)); mix(Math.round(e.x * 100)); mix(Math.round(e.y * 100)); }
    for (const p of this.players) mix(Math.round(p.elixir * 100));
    return h >>> 0;
  }

  get timeLeft() {
    return this.t < REG_TIME ? REG_TIME - this.t : REG_TIME + OT_TIME - this.t;
  }
  get overtime() { return this.t >= REG_TIME; }
  get doubleElixir() { return this.t >= DOUBLE_AT; }
}
