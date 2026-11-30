// Scena 3D: arena, fiume, ponti, castelli, decorazioni, camera e luci.
import * as THREE from 'three';
import { W, L, RIVER_LO, RIVER_HI, BRIDGES } from '../game/engine.js';
import {
  grassTexture, outerGrassTexture, pathTexture, stoneTexture, roofTexture, woodTexture, waterTexture, skyTexture, avatarTexture,
} from './textures.js';

export const TEAM_COLORS = [0x339af0, 0xfa5252];

/** Converte le coordinate di gioco (x, y) in posizione 3D. */
export function toWorld(x, y, h = 0, out = new THREE.Vector3()) {
  return out.set(x - W / 2, h, L / 2 - y);
}

/** Altezza del terreno: sui ponti le truppe camminano sopra le assi (piano alto 0,21) e non dentro. */
export function groundHeight(x, y) {
  const dy = Math.abs(y - (RIVER_LO + RIVER_HI) / 2);
  let h = 0;
  for (const bx of BRIDGES) {
    if (Math.abs(x - bx) > 1.3) continue;
    // 1,7 = mezza lunghezza delle assi; ultima mezza unita' in rampa
    h = Math.max(h, 0.23 * Math.min(1, Math.max(0, (1.85 - dy) / 0.5)));
  }
  return h;
}

// ---------------------------------------------------------------- materiali condivisi (creati una volta)
let MAT = null;
function materials() {
  if (MAT) return MAT;
  const stone = stoneTexture('#c2bbb0', 8, 3);
  const stoneDark = stoneTexture('#8f877c', 6, 8);
  const wood = woodTexture();
  MAT = {
    stone: new THREE.MeshStandardMaterial({ map: stone, bumpMap: stone, bumpScale: 0.03, roughness: 0.95 }),
    stoneDark: new THREE.MeshStandardMaterial({ map: stoneDark, bumpMap: stoneDark, bumpScale: 0.03, roughness: 0.95 }),
    stonePlain: new THREE.MeshStandardMaterial({ color: 0xb4ada3, roughness: 0.95 }),
    wood: new THREE.MeshStandardMaterial({ map: wood, roughness: 0.85 }),
    woodDark: new THREE.MeshStandardMaterial({ color: 0x5a3b1c, roughness: 0.9 }),
    iron: new THREE.MeshStandardMaterial({ color: 0x3a3a40, roughness: 0.5, metalness: 0.6 }),
    gold: new THREE.MeshStandardMaterial({ color: 0xf2c230, roughness: 0.35, metalness: 0.8 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x1d1a17, roughness: 1 }),
    roof: TEAM_COLORS.map((c) => new THREE.MeshStandardMaterial({ map: roofTexture(c), roughness: 0.7 })),
    team: TEAM_COLORS.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, side: THREE.DoubleSide })),
  };
  return MAT;
}

/** Ripete la texture di un materiale in base alla dimensione dell'oggetto (clonando il materiale). */
function tiled(mat, rx, ry) {
  const m = mat.clone();
  for (const k of ['map', 'bumpMap']) {
    if (m[k]) { m[k] = m[k].clone(); m[k].repeat.set(rx, ry); m[k].needsUpdate = true; }
  }
  return m;
}

function mesh(geo, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

export function createScene(canvas, { myTeam = 0 } = {}) {
  const M = materials();
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  scene.background = skyTexture();
  scene.fog = new THREE.Fog(0xb9dcf3, 55, 120);

  const camera = new THREE.PerspectiveCamera(42, 1, 0.5, 220);
  const target = new THREE.Vector3(0, 0, 1.2);
  const dir = new THREE.Vector3(0, Math.sin(THREE.MathUtils.degToRad(58)), Math.cos(THREE.MathUtils.degToRad(58)));

  // ---------------- luci: cielo + sole caldo
  scene.add(new THREE.HemisphereLight(0xdff1ff, 0x5d7a3a, 1.15));
  const sun = new THREE.DirectionalLight(0xfff0d6, 2.4);
  sun.position.set(-16, 32, 14);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.02;
  Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 30, bottom: -30, near: 1, far: 90 });
  scene.add(sun);

  // ---------------- prato esterno e arena
  const outer = outerGrassTexture();
  outer.repeat.set(30, 36);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(120, 140), new THREE.MeshStandardMaterial({ map: outer, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.06;
  ground.receiveShadow = true;
  scene.add(ground);

  // due meta' di prato, con il fiume in mezzo
  const halfLen = RIVER_LO;
  for (const side of [0, 1]) {
    const grass = grassTexture();
    grass.repeat.set(W / 2, halfLen / 2);
    const half = new THREE.Mesh(new THREE.PlaneGeometry(W, halfLen), new THREE.MeshStandardMaterial({ map: grass, roughness: 0.95 }));
    half.rotation.x = -Math.PI / 2;
    toWorld(W / 2, side === 0 ? halfLen / 2 : L - halfLen / 2, 0, half.position);
    half.receiveShadow = true;
    scene.add(half);
  }

  // sentieri di terra: torri -> ponti, e castello -> torri
  const pathTex = pathTexture();
  const pathMat = new THREE.MeshStandardMaterial({ map: pathTex, transparent: true, roughness: 1, depthWrite: false });
  function path(x1, y1, x2, y2, w = 1.8) {
    const a = toWorld(x1, y1, 0.012), b = toWorld(x2, y2, 0.012);
    const len = a.distanceTo(b);
    const m = pathMat.clone();
    m.map = pathTex.clone(); m.map.repeat.set(1, len / 3); m.map.needsUpdate = true;
    const p = new THREE.Mesh(new THREE.PlaneGeometry(w, len), m);
    p.rotation.x = -Math.PI / 2;
    p.rotation.z = Math.atan2(b.x - a.x, -(b.z - a.z));
    p.position.copy(a).add(b).multiplyScalar(0.5);
    p.receiveShadow = true;
    // la strada e' trasparente (bordi sfumati): va disegnata per prima, cosi' cerchi
    // delle truppe, mirino e incantesimi a terra restano sempre sopra
    p.renderOrder = -1;
    scene.add(p);
  }
  for (const bx of BRIDGES) {
    path(bx, 5, bx, RIVER_LO + 0.3);
    path(bx, RIVER_HI - 0.3, bx, L - 5);
  }
  for (const [ky, ty] of [[3, 6.5], [29, 25.5]]) {
    path(9, ky, BRIDGES[0], ty, 1.4);
    path(9, ky, BRIDGES[1], ty, 1.4);
  }

  // mura basse intorno all'arena, con merli e pilastri agli angoli
  const wallMat = tiled(M.stoneDark, 6, 0.5);
  const wallMatSide = tiled(M.stoneDark, 0.5, 10);
  const sideLen = RIVER_LO; // le mura laterali si fermano al fiume
  const sideZ = L / 2 - sideLen / 2;
  const walls = [
    [W + 1.6, 0.8, 0.8, 0, L / 2 + 0.4, wallMat], [W + 1.6, 0.8, 0.8, 0, -L / 2 - 0.4, wallMat],
    [0.8, 0.8, sideLen, -W / 2 - 0.4, sideZ, wallMatSide], [0.8, 0.8, sideLen, W / 2 + 0.4, sideZ, wallMatSide],
    [0.8, 0.8, sideLen, -W / 2 - 0.4, -sideZ, wallMatSide], [0.8, 0.8, sideLen, W / 2 + 0.4, -sideZ, wallMatSide],
  ];
  for (const [w, h, d, x, z, m] of walls) scene.add(mesh(new THREE.BoxGeometry(w, h, d), m, x, h / 2 - 0.05, z));
  const merlonGeo = new THREE.BoxGeometry(0.5, 0.35, 0.5);
  const merlons = new THREE.InstancedMesh(merlonGeo, M.stonePlain, 200);
  let mi = 0;
  const tmp = new THREE.Object3D();
  const addMerlon = (x, z) => { tmp.position.set(x, 0.93, z); tmp.updateMatrix(); merlons.setMatrixAt(mi++, tmp.matrix); };
  for (let x = -W / 2 - 0.4; x <= W / 2 + 0.4; x += 1.2) { addMerlon(x, L / 2 + 0.4); addMerlon(x, -L / 2 - 0.4); }
  for (let z = -L / 2 + 0.8; z <= L / 2 - 0.8; z += 1.2) {
    if (Math.abs(z) < 1.4) continue; // varco del fiume
    addMerlon(-W / 2 - 0.4, z); addMerlon(W / 2 + 0.4, z);
  }
  merlons.count = mi;
  merlons.castShadow = true;
  scene.add(merlons);
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const px = x * (W / 2 + 0.4), pz = z * (L / 2 + 0.4);
    scene.add(mesh(new THREE.CylinderGeometry(0.65, 0.75, 1.6, 10), M.stoneDark, px, 0.75, pz));
    scene.add(mesh(new THREE.ConeGeometry(0.75, 0.9, 10), M.roof[z > 0 ? 0 : 1], px, 2.0, pz));
  }

  // ---------------- fiume con acqua che scorre e argini di pietra
  const waterTex = waterTexture();
  waterTex.repeat.set(6, 1);
  const water = new THREE.Mesh(
    new THREE.PlaneGeometry(W + 60, RIVER_HI - RIVER_LO + 0.4),
    new THREE.MeshStandardMaterial({ map: waterTex, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.95 }),
  );
  water.rotation.x = -Math.PI / 2;
  water.position.set(0, -0.03, L / 2 - (RIVER_LO + RIVER_HI) / 2);
  water.receiveShadow = true;
  scene.add(water);
  const riverBed = new THREE.Mesh(new THREE.PlaneGeometry(W + 60, RIVER_HI - RIVER_LO + 0.4), new THREE.MeshStandardMaterial({ color: 0x2a6f99 }));
  riverBed.rotation.x = -Math.PI / 2;
  riverBed.position.set(0, -0.3, water.position.z);
  scene.add(riverBed);
  const bankMat = tiled(M.stone, 20, 0.4);
  for (const y of [RIVER_LO, RIVER_HI]) {
    const z = L / 2 - y;
    scene.add(mesh(new THREE.BoxGeometry(W + 60, 0.22, 0.3), bankMat, 0, -0.03, z));
  }
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x8c877f, roughness: 1, flatShading: true });
  for (const [x, s] of [[-6.5, 0.45], [7.2, 0.35], [-0.5, 0.3], [11, 0.5], [-12, 0.4]]) {
    const r = mesh(new THREE.DodecahedronGeometry(s, 0), rockMat, x, -0.05, water.position.z + (x % 2 ? 0.3 : -0.3));
    r.scale.y = 0.6;
    scene.add(r);
  }

  // ---------------- ponti di legno con pali e corde
  const deckMat = tiled(M.wood, 1, 1);
  const ropeMat = new THREE.MeshStandardMaterial({ color: 0xc9a86a, roughness: 1 });
  for (const bx of BRIDGES) {
    const g = new THREE.Group();
    const deck = mesh(new THREE.BoxGeometry(2.4, 0.22, 3.4), deckMat, 0, 0.1, 0);
    g.add(deck);
    const arch = mesh(new THREE.TorusGeometry(1.7, 0.12, 6, 16, Math.PI), M.woodDark, 0, -1.55, 0);
    for (const sx of [-1.1, 1.1]) {
      const a = arch.clone(); a.rotation.y = Math.PI / 2; a.position.x = sx; g.add(a);
      for (const sz of [-1.6, 0, 1.6]) g.add(mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.9, 6), M.woodDark, sx, 0.5, sz));
      const rope = mesh(new THREE.CylinderGeometry(0.035, 0.035, 3.3, 5), ropeMat, sx, 0.85, 0);
      rope.rotation.x = Math.PI / 2;
      g.add(rope);
    }
    toWorld(bx, (RIVER_LO + RIVER_HI) / 2, 0, g.position);
    scene.add(g);
  }

  // ---------------- alberi, cespugli e rocce fuori dall'arena
  const deco = decorate(scene);

  // ---------------- zona vietata e anteprima di piazzamento
  // disegnata su un'immagine grande come l'arena: rossa dove NON si puo' schierare (cambia quando
  // cade una torre e si apre la meta' di campo di quella corsia)
  const FRES = 4; // quadretti per metro
  const fCanvas = document.createElement('canvas');
  fCanvas.width = W * FRES; fCanvas.height = L * FRES;
  const fTex = new THREE.CanvasTexture(fCanvas);
  fTex.magFilter = THREE.LinearFilter;
  fTex.colorSpace = THREE.SRGBColorSpace;
  const forbidden = new THREE.Mesh(
    new THREE.PlaneGeometry(W, L),
    new THREE.MeshBasicMaterial({ map: fTex, transparent: true, depthWrite: false }),
  );
  forbidden.rotation.x = -Math.PI / 2;
  forbidden.position.set(0, 0.06, 0);
  forbidden.renderOrder = 1;
  forbidden.visible = false;
  scene.add(forbidden);
  /** allowed(x, y) -> true dove si puo' schierare (coordinate di gioco) */
  function paintForbidden(allowed) {
    const ctx = fCanvas.getContext('2d');
    const img = ctx.createImageData(fCanvas.width, fCanvas.height);
    for (let j = 0; j < fCanvas.height; j++) {
      const y = L - (j + 0.5) / FRES;
      for (let i = 0; i < fCanvas.width; i++) {
        if (allowed((i + 0.5) / FRES, y)) continue;
        const k = (j * fCanvas.width + i) * 4;
        img.data[k] = 255; img.data[k + 1] = 40; img.data[k + 2] = 40; img.data[k + 3] = 150;
      }
    }
    ctx.putImageData(img, 0, 0);
    fTex.needsUpdate = true;
  }

  const ghost = new THREE.Mesh(
    new THREE.RingGeometry(0.85, 1, 48),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false }),
  );
  ghost.rotation.x = -Math.PI / 2;
  ghost.position.y = 0.08;
  ghost.visible = false;
  scene.add(ghost);

  // ---------------- camera adattata allo schermo
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    const vfov = THREE.MathUtils.degToRad(camera.fov);
    const hfov = 2 * Math.atan(Math.tan(vfov / 2) * camera.aspect);
    const dW = (W / 2 + 1.8) / Math.tan(hfov / 2);
    const dL = ((L / 2 + 2) / Math.tan(vfov / 2)) * 0.95;
    camera.position.copy(target).addScaledVector(dir, Math.max(dW, dL));
    camera.lookAt(target);
    camera.updateProjectionMatrix();
  }

  /** Chi gioca in alto (squadra 1) vede l'arena girata, con le sue torri in basso. */
  function setTeam(team) {
    const s = team === 0 ? 1 : -1;
    dir.z = Math.abs(dir.z) * s;
    target.z = Math.abs(target.z) * s;
    resize();
  }
  setTeam(myTeam);

  /** Animazioni dell'ambiente (acqua). */
  function update(dt) {
    waterTex.offset.x = (waterTex.offset.x + dt * 0.05) % 1;
    deco.update(dt);
  }

  // ---------------- dal tocco sullo schermo al punto dell'arena
  const ray = new THREE.Raycaster();
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const ndc = new THREE.Vector2();
  const hit = new THREE.Vector3();
  function pickGround(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    if (!ray.ray.intersectPlane(plane, hit)) return null;
    return { x: hit.x + W / 2, y: L / 2 - hit.z };
  }

  const tv = new THREE.Vector3();
  function project(x, y, h) {
    toWorld(x, y, h, tv).project(camera);
    const rect = canvas.getBoundingClientRect();
    return { sx: rect.left + ((tv.x + 1) / 2) * rect.width, sy: rect.top + ((1 - tv.y) / 2) * rect.height, visible: tv.z < 1 };
  }

  return { renderer, scene, camera, resize, setTeam, update, cheer: deco.cheer, pickGround, project, forbidden, paintForbidden, ghost, water };
}

// ---------------------------------------------------------------- decorazioni intorno
/** Tribune con il pubblico, accampamenti, villaggio, mulino, bosco e colline. Ritorna { update, cheer }. */
function decorate(scene) {
  const M = materials();
  let seed = 42;
  const r = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const pick = (arr) => arr[Math.floor(r() * arr.length)];
  const anim = [];
  const tmp = new THREE.Object3D();
  const col = new THREE.Color();
  const sideOf = (z) => (z > 0 ? 0 : 1); // meta' blu (squadra 0) o rossa (squadra 1)

  // ======== tribune con il pubblico
  const benchMat = tiled(M.wood, 4, 1);
  const fans = [];
  const flags = [];
  function stand(cx, cz, len, alongX, out) {
    for (let row = 0; row < 3; row++) {
      const h = 0.35 + row * 0.42;
      const off = 0.45 + row * 0.8;
      const geo = alongX ? new THREE.BoxGeometry(len, h, 0.8) : new THREE.BoxGeometry(0.8, h, len);
      const x = alongX ? cx : cx + out * off, z = alongX ? cz + out * off : cz;
      scene.add(mesh(geo, benchMat, x, h / 2, z));
      for (let s = -len / 2 + 0.35; s <= len / 2 - 0.35; s += 0.6) {
        if (r() < 0.15) continue;
        const px = alongX ? cx + s + (r() - 0.5) * 0.12 : x;
        const pz = alongX ? z : cz + s + (r() - 0.5) * 0.12;
        fans.push({ x: px, y: h, z: pz, team: sideOf(pz), phase: r() * 6.28, speed: 4 + r() * 4 });
      }
    }
    // schienale con pali e bandierine
    const backOff = 0.45 + 3 * 0.8 - 0.2;
    const bh = 2.0;
    const bgeo = alongX ? new THREE.BoxGeometry(len, bh, 0.25) : new THREE.BoxGeometry(0.25, bh, len);
    scene.add(mesh(bgeo, M.woodDark, alongX ? cx : cx + out * backOff, bh / 2, alongX ? cz + out * backOff : cz));
    const team = sideOf(cz);
    for (let s = -len / 2 + 1; s <= len / 2 - 0.9; s += 3) {
      const fx = alongX ? cx + s : cx + out * backOff, fz = alongX ? cz + out * backOff : cz + s;
      const g = new THREE.Group();
      flags.push(flag(g, team, 0, bh, 0, 1.3));
      g.position.set(fx, 0, fz);
      scene.add(g);
    }
  }
  const sideZ = (RIVER_LO - 0.6) / 2 + 0.3; // centro di ogni meta' lungo il lato
  const sideLen = L / 2 - 2.2;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    stand(sx * (W / 2 + 0.8), sz * (L / 2 - 1.1 - sideLen / 2), sideLen, false, sx);
  }
  for (const sz of [-1, 1]) stand(0, sz * (L / 2 + 0.8), W - 2, true, sz);

  // pubblico: corpo + testa, colori della squadra o a caso
  const bodyGeo = new THREE.CapsuleGeometry(0.16, 0.2, 3, 8);
  const headGeo = new THREE.SphereGeometry(0.14, 8, 6);
  const bodies = new THREE.InstancedMesh(bodyGeo, new THREE.MeshStandardMaterial({ roughness: 0.8 }), fans.length);
  const heads = new THREE.InstancedMesh(headGeo, new THREE.MeshStandardMaterial({ roughness: 0.7 }), fans.length);
  const shirts = [0xffd43b, 0x69db7c, 0xf783ac, 0xffffff, 0x845ef7, 0xff922b, 0x343a40];
  const skins = [0xf1c7a0, 0xe0ac7e, 0xc68642, 0x8d5524, 0xffdbac];
  fans.forEach((f, i) => {
    bodies.setColorAt(i, col.set(r() < 0.6 ? TEAM_COLORS[f.team] : pick(shirts)));
    heads.setColorAt(i, col.set(pick(skins)));
  });
  bodies.castShadow = true;
  scene.add(bodies, heads);
  const cheerT = [0, 0]; // secondi di festa rimasti per i tifosi di ogni squadra
  let time = 0;
  function placeFans() {
    fans.forEach((f, i) => {
      const excited = cheerT[f.team] > 0;
      const jump = excited ? Math.abs(Math.sin(time * f.speed * 1.6 + f.phase)) * 0.35 : Math.max(0, Math.sin(time * f.speed * 0.4 + f.phase)) * 0.05;
      tmp.position.set(f.x, f.y + 0.28 + jump, f.z);
      tmp.rotation.set(0, 0, excited ? Math.sin(time * 9 + f.phase) * 0.2 : 0);
      tmp.updateMatrix();
      bodies.setMatrixAt(i, tmp.matrix);
      tmp.position.y += 0.34;
      tmp.updateMatrix();
      heads.setMatrixAt(i, tmp.matrix);
    });
    bodies.instanceMatrix.needsUpdate = true;
    heads.instanceMatrix.needsUpdate = true;
  }
  placeFans();

  // ======== oggetti negli angoli e vicino al fiume: botti, casse, fieno, torce
  const barrelGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.7, 10);
  const crateGeo = new THREE.BoxGeometry(0.6, 0.6, 0.6);
  const hayGeo = new THREE.CylinderGeometry(0.4, 0.4, 0.8, 10);
  const hayMat = new THREE.MeshStandardMaterial({ color: 0xe5c35a, roughness: 1 });
  const flameMat = new THREE.MeshBasicMaterial({ color: 0xffa634 });
  const torches = [];
  function props(x, z) {
    const n = 2 + Math.floor(r() * 3);
    for (let i = 0; i < n; i++) {
      const px = x + (r() - 0.5) * 1.6, pz = z + (r() - 0.5) * 1.6;
      const k = r();
      if (k < 0.4) scene.add(mesh(barrelGeo, M.wood, px, 0.35, pz));
      else if (k < 0.75) { const c = mesh(crateGeo, M.wood, px, 0.3, pz); c.rotation.y = r(); scene.add(c); }
      else { const h = mesh(hayGeo, hayMat, px, 0.4, pz); h.rotation.z = Math.PI / 2; h.rotation.y = r() * 3; scene.add(h); }
    }
  }
  function torch(x, z) {
    scene.add(mesh(new THREE.CylinderGeometry(0.06, 0.08, 1.6, 6), M.woodDark, x, 0.8, z));
    scene.add(mesh(new THREE.CylinderGeometry(0.16, 0.1, 0.2, 8), M.iron, x, 1.65, z));
    const fl = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.4, 8), flameMat);
    fl.position.set(x, 1.9, z);
    scene.add(fl);
    torches.push(fl);
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    props(sx * 11.2, sz * 17.6);
    torch(sx * 10.2, sz * 2.0);
    torch(sx * 10.2, sz * 16.0);
  }

  // ======== accampamenti con tende dei colori delle squadre
  const tentGeo = new THREE.ConeGeometry(1.1, 1.6, 6);
  const tentMats = TEAM_COLORS.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8, flatShading: true }));
  const tentWhite = new THREE.MeshStandardMaterial({ color: 0xf1ece2, roughness: 0.9, flatShading: true });
  function tent(x, z, team) {
    const t = mesh(tentGeo, r() < 0.5 ? tentMats[team] : tentWhite, x, 0.8, z);
    t.rotation.y = r() * 3;
    scene.add(t);
    scene.add(mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.6, 4), M.woodDark, x, 1.8, z));
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    for (let i = 0; i < 3; i++) tent(sx * (15 + r() * 2.5), sz * (5 + i * 4 + r()), sideOf(sz));
    // fuoco del campo
    const fx = sx * 16.5, fz = sz * 3.2;
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * 6.28;
      scene.add(mesh(new THREE.DodecahedronGeometry(0.16, 0), new THREE.MeshStandardMaterial({ color: 0x777777, flatShading: true }), fx + Math.cos(a) * 0.45, 0.08, fz + Math.sin(a) * 0.45));
    }
    const fire = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.7, 8), flameMat);
    fire.position.set(fx, 0.35, fz);
    scene.add(fire);
    torches.push(fire);
  }

  // ======== villaggio
  const wallMats = [0xf3e3c3, 0xe8d5b0, 0xd9c7a3].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.95 }));
  const houseRoof = [0xa0522d, 0x8b3a2b, 0x6b4f3a].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8, flatShading: true }));
  const roofGeo = new THREE.CylinderGeometry(0.01, 1, 1, 4, 1); // tetto a piramide
  function house(x, z, s = 1) {
    const g = new THREE.Group();
    const w = 2 + r(), d = 1.8 + r() * 0.8, h = 1.4 + r() * 0.6;
    g.add(mesh(new THREE.BoxGeometry(w, h, d), pick(wallMats), 0, h / 2, 0));
    // travi a vista
    for (const y of [0.05, h - 0.05]) g.add(mesh(new THREE.BoxGeometry(w + 0.06, 0.12, d + 0.06), M.woodDark, 0, y, 0));
    const roof = mesh(roofGeo, pick(houseRoof), 0, h + 0.55, 0);
    roof.scale.set(w * 0.82, 1.1, d * 0.82);
    roof.rotation.y = Math.PI / 4;
    g.add(roof);
    g.add(mesh(new THREE.BoxGeometry(0.5, 0.9, 0.06), M.wood, 0, 0.45, d / 2 + 0.01));
    for (const wx of [-w / 3, w / 3]) g.add(mesh(new THREE.BoxGeometry(0.35, 0.35, 0.06), M.dark, wx, h * 0.6, d / 2 + 0.01));
    g.add(mesh(new THREE.BoxGeometry(0.3, 0.8, 0.3), M.stoneDark, w / 3, h + 0.7, -d / 4)); // camino
    g.position.set(x, 0, z);
    g.rotation.y = Math.atan2(-x, -z) + (r() - 0.5) * 0.5; // guarda verso l'arena
    g.scale.setScalar(s);
    scene.add(g);
  }
  const village = [[-17, -22], [-20.5, -19], [-15, -26.5], [-21, -25], [17, 22], [20, 19.5], [15.5, 26.5], [21.5, 25]];
  for (const [x, z] of village) house(x, z, 0.9 + r() * 0.3);

  // ======== mulino a vento (pale che girano)
  for (const [x, z] of [[18, -26], [-18, 26]]) {
    const g = new THREE.Group();
    g.add(mesh(new THREE.CylinderGeometry(1.0, 1.4, 4.2, 10), wallMats[0], 0, 2.1, 0));
    g.add(mesh(new THREE.ConeGeometry(1.25, 1.4, 10), houseRoof[1], 0, 4.9, 0));
    g.add(mesh(new THREE.BoxGeometry(0.6, 1.0, 0.06), M.wood, 0, 0.5, 1.3));
    const hub = new THREE.Group();
    hub.position.set(0, 4.3, 1.25);
    hub.add(mesh(new THREE.SphereGeometry(0.2, 8, 6), M.woodDark));
    for (let i = 0; i < 4; i++) {
      const arm = new THREE.Group();
      arm.rotation.z = (i / 4) * Math.PI * 2;
      arm.add(mesh(new THREE.BoxGeometry(0.1, 3.0, 0.08), M.woodDark, 0, 1.5, 0));
      arm.add(mesh(new THREE.BoxGeometry(0.55, 2.2, 0.03), tentWhite, 0.32, 1.8, 0));
      hub.add(arm);
    }
    g.add(hub);
    g.position.set(x, 0, z);
    g.rotation.y = Math.atan2(-x, -z);
    scene.add(g);
    anim.push((dt) => { hub.rotation.z -= dt * 0.7; });
  }

  // ======== laghetti
  const pondMat = new THREE.MeshStandardMaterial({ color: 0x3d9bd6, roughness: 0.15, metalness: 0.1 });
  for (const [x, z, s] of [[-15.5, 12, 1.8], [16, -11, 2.2], [-24, -6, 2.6]]) {
    const p = new THREE.Mesh(new THREE.CircleGeometry(s, 20), pondMat);
    p.rotation.x = -Math.PI / 2;
    p.position.set(x, -0.02, z);
    p.scale.set(1, 0.7, 1);
    scene.add(p);
    for (let i = 0; i < 6; i++) {
      const a = r() * 6.28;
      scene.add(mesh(new THREE.DodecahedronGeometry(0.25 + r() * 0.2, 0), new THREE.MeshStandardMaterial({ color: 0x9a948b, flatShading: true }), x + Math.cos(a) * s, 0.05, z + Math.sin(a) * s * 0.7));
    }
  }

  // zone occupate (tribune, villaggio, mulini, laghetti) dove non mettere alberi
  const busy = (x, z) =>
    (Math.abs(x) < 18.5 && Math.abs(z) < 21) ||
    village.some(([vx, vz]) => Math.hypot(x - vx, z - vz) < 2.8) ||
    Math.hypot(Math.abs(x) - 18, Math.abs(z) - 26) < 3 ||
    (Math.abs(z) < 2 && Math.abs(x) < 40) ||
    Math.hypot(x + 24, z + 6) < 3.5;

  // ======== fiori e ciuffi d'erba (instanced, leggeri)
  const flowerGeo = new THREE.SphereGeometry(0.09, 5, 4);
  const flowers = new THREE.InstancedMesh(flowerGeo, new THREE.MeshStandardMaterial({ roughness: 0.8 }), 700);
  const tuftGeo = new THREE.ConeGeometry(0.12, 0.4, 4);
  const tufts = new THREE.InstancedMesh(tuftGeo, new THREE.MeshStandardMaterial({ color: 0x3f8a2c, roughness: 1 }), 900);
  const flowerCols = [0xffffff, 0xffd43b, 0xf783ac, 0xff6b6b, 0xb197fc];
  let nf = 0, nt = 0;
  for (let i = 0; i < 2400 && (nf < 700 || nt < 900); i++) {
    const x = (r() - 0.5) * 70, z = (r() - 0.5) * 90;
    if ((Math.abs(x) < W / 2 + 4.2 && Math.abs(z) < L / 2 + 4.2) || (Math.abs(z) < 1.8 && Math.abs(x) < 40)) continue;
    tmp.position.set(x, 0.1, z);
    tmp.rotation.set(0, r() * 3, 0);
    tmp.scale.setScalar(0.7 + r() * 0.8);
    tmp.updateMatrix();
    if (r() < 0.45 && nf < 700) { flowers.setMatrixAt(nf, tmp.matrix); flowers.setColorAt(nf++, col.set(pick(flowerCols))); }
    else if (nt < 900) { tmp.position.y = 0.15; tmp.updateMatrix(); tufts.setMatrixAt(nt++, tmp.matrix); }
  }
  flowers.count = nf; tufts.count = nt;
  scene.add(flowers, tufts);

  // ======== bosco
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b4423, roughness: 1 });
  const leafMats = [0x3f8f2f, 0x4fa83a, 0x2f7a2a, 0x5cb03f].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.9, flatShading: true }));
  const autumn = new THREE.MeshStandardMaterial({ color: 0xe0902f, roughness: 0.9, flatShading: true });
  const bushMat = new THREE.MeshStandardMaterial({ color: 0x4c9a35, roughness: 1, flatShading: true });
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x9a948b, roughness: 1, flatShading: true });
  const trunkGeo = new THREE.CylinderGeometry(0.18, 0.28, 1.4, 6);
  const leafGeo = new THREE.IcosahedronGeometry(1, 0);
  const coneGeo = new THREE.ConeGeometry(1, 2.2, 7);
  const rockGeo = new THREE.DodecahedronGeometry(0.6, 0);
  // tutti gli alberi uguali vengono disegnati insieme (InstancedMesh): molto piu' leggero sui telefoni
  const batches = new Map();
  const put = (geo, mat, x, y, z, sx, sy, sz, ry) => {
    const key = geo.uuid + mat.uuid;
    if (!batches.has(key)) batches.set(key, { geo, mat, list: [] });
    tmp.position.set(x, y, z); tmp.rotation.set(0, ry, 0); tmp.scale.set(sx, sy, sz); tmp.updateMatrix();
    batches.get(key).list.push(tmp.matrix.clone());
  };
  for (let i = 0; i < 420; i++) {
    const x = (r() - 0.5) * 90, z = (r() - 0.5) * 110;
    if (busy(x, z)) continue;
    const k = r();
    const s = 0.7 + r() * 0.9;
    const ry = r() * 6.28;
    if (k < 0.42) { // albero tondo
      put(trunkGeo, trunkMat, x, 0.7 * s, z, s, s, s, ry);
      put(leafGeo, r() < 0.12 ? autumn : pick(leafMats), x, 2.0 * s, z, 1.2 * s, 1.1 * s, 1.2 * s, ry);
    } else if (k < 0.75) { // abete a due piani
      put(trunkGeo, trunkMat, x, 0.5 * s, z, s, s, s, ry);
      put(coneGeo, leafMats[2], x, 1.8 * s, z, s, s, s, ry);
      put(coneGeo, leafMats[2], x, 2.7 * s, z, 0.7 * s, 0.7 * s, 0.7 * s, ry);
    } else if (k < 0.9) { // cespuglio
      put(leafGeo, bushMat, x, 0.35 * s, z, 0.8 * s, 0.55 * s, 0.8 * s, ry);
    } else { // roccia
      put(rockGeo, rockMat, x, 0.25 * s, z, s, 0.7 * s, 0.9 * s, ry);
    }
  }
  for (const { geo, mat, list } of batches.values()) {
    const im = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((m, i) => im.setMatrixAt(i, m));
    im.castShadow = true;
    im.receiveShadow = true;
    scene.add(im);
  }

  // ======== colline e montagne in lontananza
  const hillMat = new THREE.MeshStandardMaterial({ color: 0x5f9e3d, roughness: 1, flatShading: true });
  const mountMat = new THREE.MeshStandardMaterial({ color: 0x8a93a0, roughness: 1, flatShading: true });
  const snowMat = new THREE.MeshStandardMaterial({ color: 0xf4f7fb, roughness: 1, flatShading: true });
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * 6.28 + r() * 0.3;
    const d = 55 + r() * 12;
    const h = mesh(new THREE.SphereGeometry(10 + r() * 8, 10, 6), hillMat, Math.cos(a) * d, -4, Math.sin(a) * d * 1.2);
    h.scale.y = 0.45;
    h.castShadow = false;
    scene.add(h);
  }
  for (let i = 0; i < 7; i++) {
    const x = -55 + i * 18 + r() * 6, z = -85 - r() * 10;
    const hgt = 22 + r() * 14;
    const m = mesh(new THREE.ConeGeometry(14 + r() * 6, hgt, 7), mountMat, x, hgt / 2 - 2, z);
    m.castShadow = false;
    scene.add(m);
    const cap = mesh(new THREE.ConeGeometry(4.5, hgt * 0.3, 7), snowMat, x, hgt - 2 - hgt * 0.15 + 0.3, z);
    cap.castShadow = false;
    scene.add(cap);
  }

  function update(dt) {
    time += dt;
    cheerT[0] = Math.max(0, cheerT[0] - dt);
    cheerT[1] = Math.max(0, cheerT[1] - dt);
    placeFans();
    flags.forEach((f, i) => { f.rotation.y = Math.sin(time * 2.5 + i) * 0.35; });
    torches.forEach((t, i) => { const s = 1 + Math.sin(time * 14 + i * 2.1) * 0.12; t.scale.set(s, 1 + Math.sin(time * 11 + i) * 0.18, s); });
    for (const f of anim) f(dt);
  }
  /** I tifosi della squadra che ha fatto punto festeggiano per qualche secondo. */
  function cheer(team) { cheerT[team] = 4; }
  return { update, cheer };
}

// ---------------------------------------------------------------- castelli
function crenels(group, mat, radius, y, n, size = 0.34) {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const m = mesh(new THREE.BoxGeometry(size, size * 1.3, size), mat, Math.cos(a) * radius, y, Math.sin(a) * radius);
    m.rotation.y = -a;
    group.add(m);
  }
}

function flag(group, team, x, y, z, h = 1.6) {
  const M = materials();
  group.add(mesh(new THREE.CylinderGeometry(0.045, 0.05, h, 6), M.woodDark, x, y + h / 2, z));
  group.add(mesh(new THREE.SphereGeometry(0.09, 8, 6), M.gold, x, y + h + 0.05, z));
  const cloth = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.55, 6, 1), M.team[team]);
  cloth.geometry.translate(0.45, 0, 0);
  cloth.position.set(x, y + h - 0.32, z);
  cloth.castShadow = true;
  group.add(cloth);
  return cloth;
}

function roofCone(team, r, h, x, y, z) {
  const M = materials();
  const g = new THREE.Group();
  g.add(mesh(new THREE.ConeGeometry(r, h, 16, 1, true), M.roof[team], 0, 0, 0));
  g.add(mesh(new THREE.SphereGeometry(r * 0.12, 8, 6), M.gold, 0, h / 2 + r * 0.08, 0));
  g.position.set(x, y + h / 2, z);
  return g;
}

/** Torre laterale e Base del Capo. avatarUrl: immagine del giocatore da mettere in cima al castello. */
export function buildTower(tower, { avatarUrl = null } = {}) {
  const M = materials();
  const team = tower.team;
  const face = team === 0 ? 1 : -1; // la facciata guarda verso il proprio lato del campo
  const g = new THREE.Group();
  let topY;
  if (!tower.king) {
    // basamento, corpo, cornice con mensole, merli
    g.add(mesh(new THREE.CylinderGeometry(1.75, 1.95, 0.5, 10), M.stoneDark, 0, 0.25, 0));
    g.add(mesh(new THREE.CylinderGeometry(1.3, 1.5, 2.9, 18), tiled(M.stone, 3, 1.4), 0, 1.95, 0));
    g.add(mesh(new THREE.CylinderGeometry(1.62, 1.45, 0.35, 18), M.stoneDark, 0, 3.5, 0));
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      g.add(mesh(new THREE.BoxGeometry(0.18, 0.3, 0.25), M.stoneDark, Math.cos(a) * 1.42, 3.2, Math.sin(a) * 1.42));
    }
    crenels(g, M.stone, 1.5, 3.86, 12);
    g.add(mesh(new THREE.CylinderGeometry(1.45, 1.45, 0.08, 18), tiled(M.wood, 2, 2), 0, 3.7, 0)); // pavimento
    // feritoie e porticina
    for (const a of [0.6, 2.2, 4.0]) {
      const s = mesh(new THREE.BoxGeometry(0.14, 0.55, 0.1), M.dark, Math.cos(a) * 1.42, 2.4, Math.sin(a) * 1.42);
      s.rotation.y = -a + Math.PI / 2;
      g.add(s);
    }
    g.add(mesh(new THREE.BoxGeometry(0.7, 1.0, 0.12), M.wood, 0, 0.95, face * 1.46));
    g.add(mesh(new THREE.TorusGeometry(0.35, 0.05, 6, 12, Math.PI), M.iron, 0, 1.45, face * 1.5));
    // torretta di guardia con tetto a punta e bandiera
    const tx = -0.7, tz = -face * 0.55;
    g.add(mesh(new THREE.CylinderGeometry(0.42, 0.46, 1.1, 12), tiled(M.stone, 1, 0.6), tx, 4.2, tz));
    g.add(roofCone(team, 0.62, 1.2, tx, 4.75, tz));
    g.userData.flag = flag(g, team, tx, 5.9, tz, 1.0);
    // il Guardiano (segnaposto)
    const guard = new THREE.Group();
    guard.add(mesh(new THREE.CapsuleGeometry(0.22, 0.35, 4, 8), M.team[team], 0, 0.45, 0));
    guard.add(mesh(new THREE.SphereGeometry(0.19, 10, 8), new THREE.MeshStandardMaterial({ color: 0xf1c7a0 }), 0, 0.92, 0));
    const bow = mesh(new THREE.TorusGeometry(0.3, 0.025, 4, 10, Math.PI), M.woodDark, 0.25, 0.55, 0.15 * face);
    bow.rotation.z = Math.PI / 2;
    guard.add(bow);
    guard.position.set(0.45, 3.74, face * 0.35);
    g.add(guard);
    g.userData.guard = guard;
    topY = 3.9;
  } else {
    const roofTall = 1.6;
    // basamento con gradini
    g.add(mesh(new THREE.BoxGeometry(5.0, 0.45, 4.6), M.stoneDark, 0, 0.22, 0));
    g.add(mesh(new THREE.BoxGeometry(1.8, 0.22, 0.6), M.stoneDark, 0, 0.11, face * 2.55));
    // mastio
    g.add(mesh(new THREE.BoxGeometry(3.6, 2.8, 3.2), tiled(M.stone, 2.4, 1.8), 0, 1.85, 0));
    g.add(mesh(new THREE.BoxGeometry(3.9, 0.3, 3.5), M.stoneDark, 0, 3.35, 0));
    for (let i = 0; i < 6; i++) for (const s of [-1, 1]) {
      g.add(mesh(new THREE.BoxGeometry(0.4, 0.45, 0.4), M.stone, -1.6 + i * 0.64, 3.7, s * 1.55));
      g.add(mesh(new THREE.BoxGeometry(0.4, 0.45, 0.4), M.stone, s * 1.75, 3.7, -1.3 + i * 0.52));
    }
    // portone ad arco con rinforzi
    const doorZ = face * 1.62;
    g.add(mesh(new THREE.BoxGeometry(1.2, 1.3, 0.12), M.wood, 0, 1.1, doorZ));
    const archTop = mesh(new THREE.CylinderGeometry(0.6, 0.6, 0.12, 16, 1, false, 0, Math.PI), M.wood, 0, 1.75, doorZ);
    archTop.rotation.x = Math.PI / 2;
    archTop.rotation.z = Math.PI / 2;
    g.add(archTop);
    for (const y of [0.8, 1.35]) g.add(mesh(new THREE.BoxGeometry(1.24, 0.07, 0.15), M.iron, 0, y, doorZ));
    g.add(mesh(new THREE.TorusGeometry(0.72, 0.1, 6, 16, Math.PI), M.stoneDark, 0, 1.75, doorZ + face * 0.02));
    // finestre
    for (const x of [-1.1, 1.1]) {
      g.add(mesh(new THREE.BoxGeometry(0.35, 0.55, 0.1), M.dark, x, 2.5, face * 1.61));
      g.add(mesh(new THREE.BoxGeometry(0.45, 0.08, 0.16), M.stoneDark, x, 2.2, face * 1.63));
    }
    // stendardi sulla facciata
    for (const x of [-1.25, 1.25]) {
      const b = mesh(new THREE.PlaneGeometry(0.6, 1.2), M.team[team], x, 1.35, face * 1.63);
      if (face < 0) b.rotation.y = Math.PI;
      g.add(b);
      const emblem = mesh(new THREE.CircleGeometry(0.16, 12), M.gold, x, 1.5, face * 1.64);
      if (face < 0) emblem.rotation.y = Math.PI;
      g.add(emblem);
    }
    // quattro torri d'angolo (quelle davanti piu' alte)
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const front = sz === face;
      const h = front ? 4.0 : 3.5;
      const x = sx * 1.95, z = sz * 1.75;
      g.add(mesh(new THREE.CylinderGeometry(0.62, 0.7, h, 14), tiled(M.stone, 1.2, 1.6), x, 0.45 + h / 2, z));
      g.add(mesh(new THREE.CylinderGeometry(0.75, 0.66, 0.25, 14), M.stoneDark, x, 0.45 + h, z));
      g.add(roofCone(team, 0.85, roofTall, x, 0.55 + h, z));
    }
    // il Capo in cima: piattaforma, trono e immagine del giocatore
    g.add(mesh(new THREE.CylinderGeometry(0.9, 1.0, 0.25, 16), M.stoneDark, 0, 3.62, 0));
    g.add(mesh(new THREE.BoxGeometry(0.8, 0.9, 0.2), M.team[team], 0, 4.15, -face * 0.3));
    g.add(mesh(new THREE.BoxGeometry(0.9, 0.12, 0.6), M.gold, 0, 3.8, 0));
    // una o due immagini (nel 2v2 i due compagni di squadra, affiancati)
    const urls = (Array.isArray(avatarUrl) ? avatarUrl : [avatarUrl]).filter(Boolean);
    g.userData.avatars = urls.map((url, i) => {
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: avatarTexture(url, TEAM_COLORS[team]), depthWrite: false }));
      const sc = urls.length > 1 ? 1.25 : 1.5;
      sprite.scale.set(sc, sc, 1);
      sprite.position.set(urls.length > 1 ? (i ? 0.72 : -0.72) : 0, 4.9, 0);
      g.add(sprite);
      return sprite;
    });
    g.userData.flag = flag(g, team, 1.95, 0.55 + 4.0 + roofTall + 0.1, face * 1.75, 1.3);
    topY = 3.6;
  }
  toWorld(tower.x, tower.y, 0, g.position);
  g.userData.topY = topY;
  return g;
}

export function buildRubble(team) {
  const M = materials();
  const g = new THREE.Group();
  let seed = team * 7 + 3;
  const r = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const scorch = new THREE.Mesh(new THREE.CircleGeometry(2.1, 24), new THREE.MeshBasicMaterial({ color: 0x2b2520, transparent: true, opacity: 0.55, depthWrite: false }));
  scorch.rotation.x = -Math.PI / 2;
  scorch.position.y = 0.02;
  g.add(scorch);
  g.add(mesh(new THREE.CylinderGeometry(1.4, 1.8, 0.9, 10, 1, true), M.stoneDark, 0, 0.45, 0));
  for (let i = 0; i < 18; i++) {
    const s = 0.25 + r() * 0.55;
    const m = mesh(new THREE.BoxGeometry(s, s * 0.7, s), i % 3 ? M.stone : M.stoneDark, (r() - 0.5) * 3.2, s * 0.3, (r() - 0.5) * 3.2);
    m.rotation.set(r(), r(), r());
    g.add(m);
  }
  const plank = mesh(new THREE.BoxGeometry(1.6, 0.08, 0.25), M.wood, 0.4, 0.5, -0.3);
  plank.rotation.set(0.3, 0.8, 0.4);
  g.add(plank);
  return g;
}
