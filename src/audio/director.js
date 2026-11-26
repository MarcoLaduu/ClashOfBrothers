// Collega gli eventi della partita agli effetti sonori.
import { CARDS } from '../game/cards.js';
import { REG_TIME, DOUBLE_AT } from '../game/engine.js';
import { play, startCrowd, crowdLevel } from './sfx.js';

const DELAYED = { Profumo: 0.45, Drop: 0.45, CtrlZ: 0.45 }; // pozioni: prima il lancio della bottiglia

export class SoundDirector {
  constructor(myTeam, actors) {
    this.myTeam = myTeam;
    this.actors = actors;
    this.kingAwake = [false, false];
    this.doubleDone = false;
    this.otDone = false;
    this.lastSecond = null;
    this.timers = [];
    startCrowd();
    crowdLevel(1);
    play('start');
  }

  /** Destra/sinistra dal punto di vista di chi gioca. */
  pan(x) {
    const p = ((x - 9) / 9) * 0.6;
    return this.myTeam === 0 ? p : -p;
  }

  later(sec, fn) { this.timers.push(setTimeout(fn, sec * 1000)); }

  onEvents(game, events) {
    for (const ev of events) {
      switch (ev.type) {
        case 'play': {
          const c = CARDS[ev.key];
          const pan = this.pan(ev.x);
          if (c.kind === 'troop') play('deploy', { pan });
          else if (c.kind === 'building') play('building', { pan });
          else if (DELAYED[ev.key] != null) { play('potion', { pan }); this.later(DELAYED[ev.key], () => play(ev.key, { pan })); }
          else play(ev.key, { pan });
          break;
        }
        case 'shot':
          play(ev.kind, { pan: this.pan(ev.x), vol: 0.8 });
          break;
        case 'hit': {
          const u = this.actors?.units.get(ev.id);
          play('hit', { pan: u ? this.pan(u.ent.x) : 0, vol: 0.7 });
          break;
        }
        case 'special':
          if (ev.kind === 'headbutt') play('headbutt');
          if (ev.kind === 'bsod') play('bsod');
          break;
        case 'death': {
          const pan = this.pan(ev.x);
          if (ev.tower) {
            play('towerDown', { pan });
            const scorer = 1 - ev.team;
            this.later(0.3, () => play('cheer', { vol: scorer === this.myTeam ? 1 : 0.6 }));
          } else {
            const c = CARDS[ev.card];
            play(c && (c.cost >= 5 || c.kind === 'building') ? 'bigDeath' : 'death', { pan, vol: 0.8 });
          }
          break;
        }
        case 'over': {
          crowdLevel(2.5);
          const w = game.winner;
          this.later(0.6, () => play(w === this.myTeam ? 'win' : w === -1 ? 'draw' : 'lose'));
          this.later(4, () => crowdLevel(0));
          break;
        }
        default:
      }
    }
  }

  /** Controlli fatti a ogni fotogramma: re che si sveglia, elisir doppio, ultimi secondi. */
  frame(game) {
    if (game.over) return;
    for (const t of [0, 1]) {
      const k = game.towers[t].king;
      if (k.active && k.alive && !this.kingAwake[t]) { this.kingAwake[t] = true; play('kingWake'); }
    }
    if (game.t >= DOUBLE_AT && !this.doubleDone) { this.doubleDone = true; play('doubleElixir'); crowdLevel(1.6); }
    if (game.t >= REG_TIME && !this.otDone) { this.otDone = true; play('kingWake'); crowdLevel(2.2); }
    const tl = Math.ceil(game.timeLeft);
    if (tl !== this.lastSecond) {
      this.lastSecond = tl;
      if (tl > 0 && tl <= 10) play('tick', { vol: tl <= 3 ? 1.4 : 1 });
    }
  }

  dispose() {
    this.timers.forEach(clearTimeout);
    crowdLevel(0);
  }
}
