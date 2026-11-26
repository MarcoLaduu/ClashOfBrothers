// Texture disegnate al volo (niente file da scaricare): erba, pietre, tegole, legno, acqua, terra.
import * as THREE from 'three';

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canvas(w, h = w) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}

function toTexture(c, repeatX = 1, repeatY = 1, color = true) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeatX, repeatY);
  t.anisotropy = 4;
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const shade = (hex, f) => {
  const c = new THREE.Color(hex);
  c.multiplyScalar(f);
  return '#' + c.getHexString();
};

/** Erba dell'arena: quadrotti alterni appena accennati, con fili d'erba. Un riquadro = 2x2 caselle. */
export function grassTexture() {
  const [c, g] = canvas(256);
  const r = rng(11);
  const tones = ['#79bf4c', '#6fb544'];
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
    g.fillStyle = tones[(i + j) % 2];
    g.fillRect(i * 128, j * 128, 128, 128);
  }
  for (let k = 0; k < 2600; k++) {
    const x = r() * 256, y = r() * 256, l = 2 + r() * 4;
    g.strokeStyle = r() < 0.5 ? 'rgba(40,90,20,0.35)' : 'rgba(190,240,120,0.35)';
    g.lineWidth = 1;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 2, y - l); g.stroke();
  }
  for (let k = 0; k < 40; k++) { // fiorellini
    g.fillStyle = r() < 0.5 ? 'rgba(255,255,255,0.8)' : 'rgba(255,220,80,0.8)';
    g.beginPath(); g.arc(r() * 256, r() * 256, 1.2, 0, 7); g.fill();
  }
  return toTexture(c);
}

export function outerGrassTexture() {
  const [c, g] = canvas(256);
  const r = rng(5);
  g.fillStyle = '#4c8a2c'; g.fillRect(0, 0, 256, 256);
  for (let k = 0; k < 3000; k++) {
    g.fillStyle = r() < 0.5 ? 'rgba(30,70,15,0.35)' : 'rgba(120,180,70,0.3)';
    g.fillRect(r() * 256, r() * 256, 2, 3);
  }
  return toTexture(c);
}

/** Terra battuta dei sentieri, con i bordi che sfumano nell'erba. */
export function pathTexture() {
  const [c, g] = canvas(128, 256);
  const r = rng(9);
  const grad = g.createLinearGradient(0, 0, 128, 0);
  grad.addColorStop(0, 'rgba(176,140,90,0)');
  grad.addColorStop(0.18, 'rgba(176,140,90,1)');
  grad.addColorStop(0.82, 'rgba(176,140,90,1)');
  grad.addColorStop(1, 'rgba(176,140,90,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 128, 256);
  g.globalCompositeOperation = 'source-atop';
  for (let k = 0; k < 500; k++) {
    g.fillStyle = r() < 0.5 ? 'rgba(120,90,55,0.5)' : 'rgba(220,190,140,0.5)';
    g.beginPath(); g.arc(r() * 128, r() * 256, 1 + r() * 2.5, 0, 7); g.fill();
  }
  const t = toTexture(c);
  t.wrapS = THREE.ClampToEdgeWrapping;
  return t;
}

/** Muro di pietre squadrate. */
export function stoneTexture(base = '#b7b0a5', rows = 8, seed = 3) {
  const [c, g] = canvas(256);
  const r = rng(seed);
  g.fillStyle = '#6d665d'; g.fillRect(0, 0, 256, 256);
  const h = 256 / rows;
  for (let row = 0; row < rows; row++) {
    const off = row % 2 ? 0.5 : 0;
    const n = 4;
    for (let i = -1; i < n + 1; i++) {
      const w = 256 / n;
      const x = (i + off) * w;
      const f = 0.85 + r() * 0.3;
      g.fillStyle = shade(base, f);
      g.fillRect(x + 2, row * h + 2, w - 4, h - 4);
      g.fillStyle = 'rgba(255,255,255,0.12)'; g.fillRect(x + 2, row * h + 2, w - 4, 3);
      g.fillStyle = 'rgba(0,0,0,0.15)'; g.fillRect(x + 2, row * h + h - 5, w - 4, 3);
      for (let s = 0; s < 6; s++) { // macchie
        g.fillStyle = `rgba(0,0,0,${0.05 + r() * 0.08})`;
        g.beginPath(); g.arc(x + 4 + r() * (w - 8), row * h + 4 + r() * (h - 8), 1 + r() * 3, 0, 7); g.fill();
      }
    }
  }
  return toTexture(c);
}

/** Tegole a scaglie del colore della squadra. */
export function roofTexture(color) {
  const [c, g] = canvas(256);
  const base = new THREE.Color(color);
  g.fillStyle = shade(color, 0.6); g.fillRect(0, 0, 256, 256);
  const rows = 8, w = 32;
  for (let row = rows; row >= 0; row--) {
    const y = row * 32;
    for (let i = -1; i < 9; i++) {
      const x = i * w + (row % 2 ? w / 2 : 0);
      const grad = g.createLinearGradient(0, y, 0, y + 34);
      grad.addColorStop(0, '#' + base.clone().multiplyScalar(1.15).getHexString());
      grad.addColorStop(1, '#' + base.clone().multiplyScalar(0.7).getHexString());
      g.fillStyle = grad;
      g.beginPath();
      g.moveTo(x, y); g.lineTo(x, y + 20); g.arc(x + w / 2, y + 20, w / 2, Math.PI, 0, true); g.lineTo(x + w, y);
      g.closePath(); g.fill();
      g.strokeStyle = 'rgba(0,0,0,0.25)'; g.stroke();
    }
  }
  return toTexture(c);
}

/** Assi di legno. */
export function woodTexture(seed = 4) {
  const [c, g] = canvas(256);
  const r = rng(seed);
  const planks = 6, w = 256 / planks;
  for (let i = 0; i < planks; i++) {
    g.fillStyle = shade('#9a6a35', 0.85 + r() * 0.25);
    g.fillRect(i * w, 0, w, 256);
    g.strokeStyle = 'rgba(60,35,10,0.6)'; g.lineWidth = 3;
    g.strokeRect(i * w + 1, -2, w - 2, 260);
    for (let k = 0; k < 10; k++) { // venature
      g.strokeStyle = 'rgba(70,40,15,0.25)'; g.lineWidth = 1;
      const x = i * w + 4 + r() * (w - 8);
      g.beginPath(); g.moveTo(x, 0); g.bezierCurveTo(x + 4, 80, x - 4, 170, x + 2, 256); g.stroke();
    }
    g.fillStyle = '#3d3d3d'; // chiodi
    g.beginPath(); g.arc(i * w + w / 2, 12, 2, 0, 7); g.arc(i * w + w / 2, 244, 2, 0, 7); g.fill();
  }
  return toTexture(c);
}

/** Acqua con piccole onde (la si fa scorrere spostando la texture). */
export function waterTexture() {
  const [c, g] = canvas(256);
  const r = rng(21);
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#3fa7e0'); grad.addColorStop(0.5, '#2f95d4'); grad.addColorStop(1, '#3fa7e0');
  g.fillStyle = grad; g.fillRect(0, 0, 256, 256);
  for (let k = 0; k < 90; k++) {
    const x = r() * 256, y = r() * 256, l = 10 + r() * 30;
    g.strokeStyle = `rgba(255,255,255,${0.25 + r() * 0.35})`; g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + l / 2, y - 3, x + l, y); g.stroke();
  }
  return toTexture(c);
}

/** Cielo sfumato per lo sfondo. */
export function skyTexture() {
  const [c, g] = canvas(16, 256);
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#5fa8e8'); grad.addColorStop(0.6, '#a9d6f5'); grad.addColorStop(1, '#e8f4ff');
  g.fillStyle = grad; g.fillRect(0, 0, 16, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Immagine rotonda con bordo colorato (il "Capo" in cima al castello). */
export function avatarTexture(url, borderColor) {
  const [c, g] = canvas(256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  const img = new Image();
  img.onload = () => {
    g.save();
    g.beginPath(); g.arc(128, 128, 112, 0, Math.PI * 2); g.clip();
    const s = Math.min(img.width, img.height);
    g.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 16, 16, 224, 224);
    g.restore();
    g.lineWidth = 16; g.strokeStyle = '#' + new THREE.Color(borderColor).getHexString();
    g.beginPath(); g.arc(128, 128, 116, 0, Math.PI * 2); g.stroke();
    g.lineWidth = 4; g.strokeStyle = '#ffd43b';
    g.beginPath(); g.arc(128, 128, 124, 0, Math.PI * 2); g.stroke();
    t.needsUpdate = true;
  };
  img.src = url;
  return t;
}
