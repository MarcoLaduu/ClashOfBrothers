// Musica di sottofondo: tre brani (menu, battaglia, finale) in public/music/.
// Ogni brano si ripete con una dissolvenza incrociata sul proprio inizio, cosi' il loop non "stacca".
// Se un file manca il gioco resta semplicemente in silenzio.
import { getCtx, getMusicBus } from './sfx.js';

const TRACKS = {
  menu: { url: './music/menu.mp3', vol: 0.5 },
  battaglia: { url: './music/battaglia.mp3', vol: 0.38 },
  finale: { url: './music/finale.mp3', vol: 0.42 },
};
const XFADE = 2.0; // secondi di dissolvenza a fine brano

const players = {};
let current = null; // brano che dovrebbe suonare
let wanted; // richiesto prima che l'audio fosse sbloccato (undefined = niente)

/** Una "voce": elemento audio + volume, collegato alla Web Audio (cosi' il volume funziona anche su iPhone). */
function voice(url) {
  const ctx = getCtx();
  const el = new Audio(url);
  el.preload = 'auto';
  const gain = ctx.createGain();
  gain.gain.value = 0;
  ctx.createMediaElementSource(el).connect(gain).connect(getMusicBus());
  return { el, gain };
}

function player(name) {
  if (players[name]) return players[name];
  const t = TRACKS[name];
  const p = { name, voices: [voice(t.url), voice(t.url)], active: 0, missing: false, on: false };
  for (const v of p.voices) {
    v.el.addEventListener('error', () => { p.missing = true; });
    v.el.addEventListener('timeupdate', () => maybeLoop(p, v));
  }
  players[name] = p;
  return p;
}

function fade(v, to, tc = 0.4) {
  const ctx = getCtx();
  v.gain.gain.cancelScheduledValues(ctx.currentTime);
  v.gain.gain.setTargetAtTime(to, ctx.currentTime, tc);
}

/** Vicino alla fine: l'altra voce riparte dall'inizio mentre questa sfuma. */
function maybeLoop(p, v) {
  if (!p.on || p.voices[p.active] !== v) return;
  const d = v.el.duration;
  if (!d || !isFinite(d) || v.el.currentTime < d - XFADE) return;
  const next = p.voices[1 - p.active];
  p.active = 1 - p.active;
  next.el.currentTime = 0;
  next.el.play().catch(() => {});
  fade(next, TRACKS[p.name].vol, XFADE / 4);
  fade(v, 0, XFADE / 4);
  setTimeout(() => { if (p.voices[p.active] !== v) v.el.pause(); }, XFADE * 1000 + 300);
}

function stop(p) {
  p.on = false;
  for (const v of p.voices) fade(v, 0);
  setTimeout(() => { if (!p.on) p.voices.forEach((v) => v.el.pause()); }, 1600);
}

/** Cambia brano con una dissolvenza. name = null per silenzio. */
export function playMusic(name, { restart = true } = {}) {
  const ctx = getCtx();
  if (!ctx || ctx.state !== 'running') { wanted = name; return; }
  if (name === current) return;
  current = name;
  for (const p of Object.values(players)) if (p.name !== name && p.on) stop(p);
  if (!name) return;
  const p = player(name);
  if (p.missing) return;
  p.on = true;
  const v = p.voices[p.active];
  if (restart) v.el.currentTime = 0;
  v.el.play().catch(() => {});
  fade(v, TRACKS[name].vol, 0.5);
}

/** Dopo il primo tocco: fa partire il brano richiesto mentre l'audio era bloccato. */
export function resumeMusic() {
  if (wanted !== undefined && getCtx()?.state === 'running') { const w = wanted; wanted = undefined; current = undefined; playMusic(w); }
}
