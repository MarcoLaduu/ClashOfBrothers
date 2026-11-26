// Effetti sonori generati al volo con la Web Audio API: nessun file, nessuna licenza.
// Ogni suono e' una piccola "ricetta" di oscillatori e rumore filtrato.

const STORE = 'arena-amici-audio';

let ctx = null;
let master, sfxBus, musicBus, crowdGain, crowdFilter;
let noiseBuf = null;
const settings = loadSettings();
const lastPlayed = new Map(); // per non suonare 30 colpi nello stesso istante

function loadSettings() {
  try { return { sfx: true, music: true, ...JSON.parse(localStorage.getItem(STORE) || '{}') }; } catch { return { sfx: true, music: true }; }
}
function saveSettings() {
  try { localStorage.setItem(STORE, JSON.stringify(settings)); } catch { /* niente */ }
}

/** Va chiamata al primo tocco: i browser (soprattutto iPhone) non permettono l'audio prima. */
export function unlockAudio() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return Promise.resolve();
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.8;
    const comp = ctx.createDynamicsCompressor(); // evita che i suoni sovrapposti gracchino
    comp.threshold.value = -14; comp.ratio.value = 4;
    master.connect(comp).connect(ctx.destination);
    sfxBus = ctx.createGain();
    sfxBus.gain.value = settings.sfx ? 1 : 0;
    sfxBus.connect(master);
    musicBus = ctx.createGain();
    musicBus.gain.value = settings.music ? 1 : 0;
    musicBus.connect(master);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  return ctx.state === 'suspended' ? ctx.resume() : Promise.resolve();
}

export const audioSettings = settings;
export function setSfx(on) { settings.sfx = on; saveSettings(); if (sfxBus) sfxBus.gain.setTargetAtTime(on ? 1 : 0, ctx.currentTime, 0.05); }
export function setMusic(on) { settings.music = on; saveSettings(); if (musicBus) musicBus.gain.setTargetAtTime(on ? 1 : 0, ctx.currentTime, 0.05); }
export function getMusicBus() { return musicBus; }
export function getCtx() { return ctx; }

// ---------------------------------------------------------------- mattoncini
function out(pan = 0, vol = 1) {
  const g = ctx.createGain();
  g.gain.value = vol;
  if (pan && ctx.createStereoPanner) {
    const p = ctx.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, pan));
    g.connect(p).connect(sfxBus);
  } else g.connect(sfxBus);
  return g;
}

/** Nota: tipo d'onda, frequenza (con eventuale scivolata), inviluppo attacco/rilascio. */
function tone(dest, { type = 'sine', f = 440, f2 = null, t = 0, dur = 0.2, vol = 0.3, att = 0.005 }) {
  const now = ctx.currentTime + t;
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f, now);
  if (f2) o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), now + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, now);
  g.gain.exponentialRampToValueAtTime(vol, now + att);
  g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
  o.connect(g).connect(dest);
  o.start(now);
  o.stop(now + dur + 0.05);
}

/** Rumore filtrato: colpi, esplosioni, fruscii. */
function noise(dest, { t = 0, dur = 0.2, vol = 0.3, type = 'lowpass', f = 1000, f2 = null, q = 1, att = 0.003 }) {
  const now = ctx.currentTime + t;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  src.playbackRate.value = 0.8 + Math.random() * 0.4;
  const fl = ctx.createBiquadFilter();
  fl.type = type;
  fl.Q.value = q;
  fl.frequency.setValueAtTime(f, now);
  if (f2) fl.frequency.exponentialRampToValueAtTime(Math.max(30, f2), now + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, now);
  g.gain.exponentialRampToValueAtTime(vol, now + att);
  g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
  src.connect(fl).connect(g).connect(dest);
  src.start(now, Math.random());
  src.stop(now + dur + 0.05);
}

const rnd = (a, b) => a + Math.random() * (b - a);

// ---------------------------------------------------------------- ricette
const RECIPES = {
  // interfaccia
  click: (d) => { tone(d, { type: 'triangle', f: 900, f2: 1300, dur: 0.06, vol: 0.18 }); },
  select: (d) => { tone(d, { type: 'triangle', f: 600, f2: 900, dur: 0.08, vol: 0.2 }); },
  nope: (d) => { tone(d, { type: 'square', f: 160, dur: 0.12, vol: 0.12 }); tone(d, { type: 'square', f: 120, t: 0.1, dur: 0.15, vol: 0.12 }); },

  // carta giocata: whoosh + "pop" di comparsa
  deploy: (d) => {
    noise(d, { type: 'bandpass', f: 600, f2: 2500, q: 0.8, dur: 0.25, vol: 0.25, att: 0.08 });
    tone(d, { type: 'sine', f: 220, f2: 520, t: 0.18, dur: 0.12, vol: 0.3 });
  },
  // colpo corpo a corpo
  hit: (d) => {
    noise(d, { f: rnd(700, 1100), f2: 200, dur: 0.09, vol: 0.35 });
    tone(d, { type: 'sine', f: rnd(110, 150), f2: 50, dur: 0.12, vol: 0.4 });
  },
  headbutt: (d) => {
    noise(d, { f: 600, f2: 120, dur: 0.2, vol: 0.5 });
    tone(d, { type: 'sine', f: 90, f2: 35, dur: 0.3, vol: 0.6 });
    tone(d, { type: 'triangle', f: 1400, f2: 700, t: 0.05, dur: 0.25, vol: 0.12 }); // "doing"
  },
  // proiettili
  arrow: (d) => { noise(d, { type: 'highpass', f: 3000, f2: 1500, dur: 0.12, vol: 0.18 }); tone(d, { type: 'triangle', f: 300, f2: 180, dur: 0.06, vol: 0.12 }); },
  bolt: (d) => { noise(d, { type: 'bandpass', f: 2500, f2: 1200, q: 2, dur: 0.1, vol: 0.18 }); },
  cannon: (d) => { noise(d, { f: 900, f2: 80, dur: 0.35, vol: 0.55 }); tone(d, { type: 'sine', f: 70, f2: 35, dur: 0.35, vol: 0.6 }); },
  fire: (d) => { noise(d, { type: 'bandpass', f: 400, f2: 1500, q: 0.7, dur: 0.3, vol: 0.35, att: 0.05 }); tone(d, { type: 'sawtooth', f: 90, f2: 60, dur: 0.25, vol: 0.08 }); },
  wave: (d) => { // canto del Mc: un accordo che vibra
    for (const [f, k] of [[330, 0], [415, 0.03], [494, 0.06]]) tone(d, { type: 'sawtooth', f, f2: f * 1.06, t: k, dur: 0.35, vol: 0.06, att: 0.04 });
  },
  ball: (d) => { // calcio al pallone
    noise(d, { f: 900, f2: 300, dur: 0.08, vol: 0.4 });
    tone(d, { type: 'sine', f: 160, f2: 90, dur: 0.12, vol: 0.4 });
  },
  bsod: (d) => { // "errore di sistema": due bip quadrati che scendono
    tone(d, { type: 'square', f: 880, dur: 0.12, vol: 0.12 });
    tone(d, { type: 'square', f: 440, t: 0.13, dur: 0.25, vol: 0.12 });
  },
  pill: (d) => { tone(d, { type: 'sine', f: 900, f2: 1400, dur: 0.1, vol: 0.15 }); },

  // morti
  death: (d) => { tone(d, { type: 'triangle', f: 500, f2: 120, dur: 0.3, vol: 0.18 }); noise(d, { type: 'bandpass', f: 1200, f2: 400, dur: 0.25, vol: 0.18 }); },
  bigDeath: (d) => { tone(d, { type: 'sine', f: 120, f2: 30, dur: 0.6, vol: 0.6 }); noise(d, { f: 1500, f2: 100, dur: 0.6, vol: 0.5 }); },
  towerDown: (d) => {
    noise(d, { f: 2000, f2: 60, dur: 1.6, vol: 0.8, att: 0.01 });
    tone(d, { type: 'sine', f: 80, f2: 25, dur: 1.2, vol: 0.8 });
    for (let i = 0; i < 6; i++) noise(d, { type: 'bandpass', f: rnd(800, 2500), q: 3, t: 0.2 + i * 0.12, dur: 0.15, vol: 0.2 }); // pietre che cadono
  },

  // incantesimi e pozioni
  Bilanciere: (d) => {
    noise(d, { type: 'bandpass', f: 400, f2: 1800, q: 0.6, dur: 0.6, vol: 0.2, att: 0.4 }); // in caduta
    noise(d, { t: 0.95, f: 1200, f2: 60, dur: 0.7, vol: 0.8 });
    tone(d, { type: 'sine', t: 0.95, f: 65, f2: 28, dur: 0.6, vol: 0.8 });
    tone(d, { type: 'triangle', t: 0.95, f: 220, f2: 210, dur: 0.6, vol: 0.12 }); // clang metallico
  },
  Profumo: (d) => {
    noise(d, { type: 'highpass', f: 2500, dur: 0.6, vol: 0.25, att: 0.05 }); // spruzzo
    for (let i = 0; i < 6; i++) tone(d, { type: 'sine', f: rnd(300, 700), f2: rnd(800, 1200), t: 0.2 + i * 0.09, dur: 0.08, vol: 0.12 }); // bolle
  },
  Defib: (d) => {
    tone(d, { type: 'sine', f: 600, f2: 3000, dur: 0.35, vol: 0.12, att: 0.3 }); // carica
    for (let i = 0; i < 8; i++) tone(d, { type: 'square', f: rnd(80, 900), t: 0.35 + i * 0.025, dur: 0.04, vol: 0.18 });
    noise(d, { t: 0.35, type: 'highpass', f: 1500, dur: 0.3, vol: 0.4 });
  },
  Rotolata: (d) => { noise(d, { f: 300, f2: 120, dur: 1.4, vol: 0.45, att: 0.1 }); tone(d, { type: 'sine', f: 55, f2: 40, dur: 1.4, vol: 0.4, att: 0.1 }); },
  Drop: (d) => { // furia: sale e pulsa
    tone(d, { type: 'sawtooth', f: 110, f2: 440, dur: 0.6, vol: 0.12, att: 0.05 });
    tone(d, { type: 'square', f: 220, f2: 880, t: 0.05, dur: 0.6, vol: 0.06, att: 0.05 });
    noise(d, { type: 'bandpass', f: 300, f2: 2000, q: 1, dur: 0.6, vol: 0.2, att: 0.1 });
  },
  CtrlZ: (d) => { // cura: arpeggio luminoso
    [523, 659, 784, 1047].forEach((f, i) => tone(d, { type: 'triangle', f, t: i * 0.07, dur: 0.5, vol: 0.13, att: 0.01 }));
  },
  potion: (d) => { tone(d, { type: 'sine', f: 400, f2: 1200, dur: 0.25, vol: 0.12 }); noise(d, { t: 0.45, type: 'highpass', f: 3500, dur: 0.15, vol: 0.3 }); }, // vetro che si rompe
  building: (d) => { noise(d, { f: 500, f2: 100, dur: 0.4, vol: 0.5 }); tone(d, { type: 'sine', f: 100, f2: 45, dur: 0.35, vol: 0.5 }); },

  // eventi di partita
  kingWake: (d) => { // corno
    for (const [f, t] of [[196, 0], [262, 0.25]]) {
      tone(d, { type: 'sawtooth', f, t, dur: 0.45, vol: 0.12, att: 0.06 });
      tone(d, { type: 'sine', f: f * 2, t, dur: 0.45, vol: 0.08, att: 0.06 });
    }
  },
  doubleElixir: (d) => { [392, 523, 659, 784].forEach((f, i) => tone(d, { type: 'square', f, t: i * 0.09, dur: 0.18, vol: 0.08 })); },
  tick: (d) => { tone(d, { type: 'sine', f: 1000, dur: 0.06, vol: 0.18 }); },
  start: (d) => { [262, 330, 392].forEach((f, i) => tone(d, { type: 'square', f, t: i * 0.12, dur: 0.15, vol: 0.09 })); tone(d, { type: 'square', f: 523, t: 0.36, dur: 0.45, vol: 0.1 }); },
  win: (d) => {
    const notes = [523, 523, 523, 659, 784, 659, 784, 1047];
    const times = [0, 0.12, 0.24, 0.36, 0.6, 0.78, 0.9, 1.05];
    notes.forEach((f, i) => { tone(d, { type: 'square', f, t: times[i], dur: i === 7 ? 0.9 : 0.16, vol: 0.09 }); tone(d, { type: 'triangle', f: f / 2, t: times[i], dur: i === 7 ? 0.9 : 0.16, vol: 0.1 }); });
  },
  lose: (d) => { [392, 370, 349, 330].forEach((f, i) => tone(d, { type: 'triangle', f, t: i * 0.35, dur: i === 3 ? 1.0 : 0.33, vol: 0.14 })); },
  draw: (d) => { [392, 392, 330].forEach((f, i) => tone(d, { type: 'triangle', f, t: i * 0.25, dur: 0.24, vol: 0.12 })); },
  cheer: (d) => { // folla: tanti "yeee" di rumore filtrato
    for (let i = 0; i < 10; i++) noise(d, { type: 'bandpass', f: rnd(600, 1600), f2: rnd(900, 2200), q: 4, t: rnd(0, 0.5), dur: rnd(0.6, 1.4), vol: 0.12, att: 0.1 });
    noise(d, { type: 'bandpass', f: 900, q: 0.5, dur: 1.8, vol: 0.18, att: 0.2 });
  },
};

// tempo minimo fra due suoni uguali (secondi)
const GAP = { hit: 0.05, arrow: 0.06, bolt: 0.06, death: 0.05, fire: 0.08, wave: 0.1, pill: 0.1, cannon: 0.1 };

/** Suona un effetto. pan: -1 sinistra, 1 destra. */
export function play(name, { pan = 0, vol = 1 } = {}) {
  if (!ctx || !settings.sfx || ctx.state !== 'running') return;
  const r = RECIPES[name];
  if (!r) return;
  const now = ctx.currentTime;
  const gap = GAP[name] ?? 0.03;
  if (now - (lastPlayed.get(name) ?? -1) < gap) return;
  lastPlayed.set(name, now);
  r(out(pan, vol));
}

// ---------------------------------------------------------------- brusio del pubblico (sempre acceso, piano)
export function startCrowd() {
  if (!ctx || crowdGain) return;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  src.loop = true;
  crowdFilter = ctx.createBiquadFilter();
  crowdFilter.type = 'bandpass';
  crowdFilter.frequency.value = 700;
  crowdFilter.Q.value = 0.6;
  crowdGain = ctx.createGain();
  crowdGain.gain.value = 0;
  src.connect(crowdFilter).connect(crowdGain).connect(sfxBus);
  src.start();
  // leggero ondeggiare del brusio
  const lfo = ctx.createOscillator();
  lfo.frequency.value = 0.15;
  const lfoG = ctx.createGain();
  lfoG.gain.value = 150;
  lfo.connect(lfoG).connect(crowdFilter.frequency);
  lfo.start();
}
export function crowdLevel(v) {
  if (!crowdGain) return;
  crowdGain.gain.setTargetAtTime(v * 0.05, ctx.currentTime, 0.5);
}
