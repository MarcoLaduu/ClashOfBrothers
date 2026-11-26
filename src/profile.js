// Profilo del giocatore: nome e immagine, salvati sul telefono.
// L'immagine e' il ritratto di uno degli amici ("card:Bro") oppure una foto caricata (piccola, in JPEG).
import { CARDS } from './game/cards.js';

const KEY = 'arena-amici-profilo';
export const NAME_MAX = 16;
// i 13 amici: chi ha una carta truppa piu' Doc Lady (che in gioco e' una pozione)
export const FRIENDS = [...Object.keys(CARDS).filter((k) => CARDS[k].kind === 'troop'), 'DocLady'];

export function loadProfile() {
  try {
    const p = JSON.parse(localStorage.getItem(KEY));
    if (p && typeof p.name === 'string') return sanitize(p);
  } catch { /* nessun profilo salvato */ }
  return { name: 'Giocatore', avatar: 'card:Bro' };
}

export function saveProfile(p) {
  try { localStorage.setItem(KEY, JSON.stringify(sanitize(p))); } catch { /* memoria piena o non disponibile */ }
}

/** Ripulisce un profilo (anche quello che arriva dall'avversario online). */
export function sanitize(p) {
  const name = String((p && p.name) || '').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX).trim() || 'Giocatore';
  let avatar = p && p.avatar;
  const okCard = typeof avatar === 'string' && avatar.startsWith('card:') && FRIENDS.includes(avatar.slice(5));
  const okPhoto = typeof avatar === 'string' && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(avatar) && avatar.length < 80000;
  if (!okCard && !okPhoto) avatar = 'card:Bro';
  return { name, avatar };
}

export function avatarUrl(avatar) {
  if (typeof avatar === 'string' && avatar.startsWith('card:') && FRIENDS.includes(avatar.slice(5))) return `./cards/${avatar.slice(5)}.jpg`;
  return avatar && avatar.startsWith('data:') ? avatar : './cards/Bro.jpg';
}

/** Trasforma una foto scelta dall'utente in un quadratino 160x160 leggero. */
export function photoToAvatar(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const s = Math.min(img.width, img.height);
      const c = document.createElement('canvas');
      c.width = c.height = 160;
      c.getContext('2d').drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, 160, 160);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/jpeg', 0.82));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Immagine non valida')); };
    img.src = url;
  });
}
