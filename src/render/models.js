// Libreria dei modelli 3D dei personaggi (file .glb in public/models/).
// Quali modelli esistono lo dice public/models/modelli.json: un personaggio
// senza modello continua a usare la forma segnaposto.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';

// nomi con cui riconoscere le animazioni se modelli.json non li indica
const GUESS = {
  idle: ['idle', 'fermo', 'breath'],
  walk: ['walk', 'run', 'cammin', 'corsa'],
  attack: ['attack', 'punch', 'slash', 'hit', 'attacco', 'shoot', 'throw'],
  death: ['death', 'die', 'dying', 'morte'],
  special: ['special', 'speciale', 'taunt', 'cheer'],
};

export class ModelLibrary {
  constructor(base = './models/') {
    this.base = base;
    this.items = new Map();
    this.loader = new GLTFLoader();
  }

  async load() {
    let list = {};
    try {
      const res = await fetch(this.base + 'modelli.json', { cache: 'no-cache' });
      if (res.ok) list = await res.json();
    } catch {
      return; // nessun elenco: si gioca con i segnaposto
    }
    await Promise.all(Object.entries(list).filter(([k]) => !k.startsWith('_')).map(([key, cfg]) => this.loadOne(key, cfg)));
  }

  async loadOne(key, cfg) {
    try {
      const gltf = await this.loader.loadAsync(this.base + cfg.file);
      const scene = gltf.scene;
      scene.traverse((o) => {
        if (!o.isMesh) return;
        o.castShadow = true;
        o.receiveShadow = false;
        // i bordi calcolati a riposo non seguono lo scheletro di Mixamo: senza questo
        // il personaggio "sparisce" quando la telecamera pensa che sia fuori campo
        o.frustumCulled = false;
        // TRELLIS -> Mixamo -> Blender a volte lascia il materiale "metallico" (sembra cromato):
        // i personaggi sono stoffa e pelle, quindi materiale opaco
        for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
          if (!m) continue;
          if ('metalness' in m) { m.metalness = 0; m.metalnessMap = null; }
          if ('roughness' in m) { m.roughness = cfg.ruvidita ?? 0.85; m.roughnessMap = null; }
          // TRELLIS mette spesso un canale alfa nella texture: il modello diventa "trasparente",
          // si mescola male con la strada e sembrano mancare pezzi. I personaggi sono pieni.
          m.transparent = false;
          m.opacity = 1;
          m.alphaTest = 0;
          m.alphaMap = null;
          m.depthWrite = true;
          // dopo la riduzione dei triangoli alcune facce restano girate al contrario
          m.side = THREE.DoubleSide;
          m.needsUpdate = true;
        }
      });
      // verso del modello: TRELLIS/Mixamo a volte lo lasciano girato di lato o all'indietro.
      // Dalle spalle dello scheletro capisco dove guarda e lo raddrizzo verso +Z (avanti nel gioco),
      // a scatti di 90 gradi. "rotazione" in modelli.json resta come aggiustamento extra.
      let autoRot = 0;
      scene.updateMatrixWorld(true);
      const L = scene.getObjectByName('mixamorigLeftArm'), R = scene.getObjectByName('mixamorigRightArm');
      if (L && R) {
        const l = L.getWorldPosition(new THREE.Vector3()), r = R.getWorldPosition(new THREE.Vector3());
        const rx = r.x - l.x, rz = r.z - l.z;           // vettore sinistra -> destra
        const facing = Math.atan2(rz, -rx);            // dove guarda (0 = +Z)
        autoRot = -Math.round(facing / (Math.PI / 2)) * (Math.PI / 2);
      }
      const box = new THREE.Box3().setFromObject(scene);
      this.items.set(key, { scene, clips: gltf.animations, cfg, autoRot, height: Math.max(0.01, box.max.y - box.min.y), minY: box.min.y });
    } catch (err) {
      console.warn(`Modello di ${key} non caricato (${cfg.file}):`, err);
    }
  }

  has(key) { return this.items.has(key); }

  /** Crea una copia animabile del modello, alta targetHeight. */
  instance(key, targetHeight) {
    const it = this.items.get(key);
    const obj = cloneSkinned(it.scene);
    obj.position.y = -it.minY;
    const wrap = new THREE.Group();
    wrap.add(obj);
    wrap.scale.setScalar((targetHeight / it.height) * (it.cfg.scala || 1));
    wrap.rotation.y = it.autoRot + THREE.MathUtils.degToRad(it.cfg.rotazione || 0);

    const mixer = new THREE.AnimationMixer(obj);
    const actions = {};
    const wanted = it.cfg.animazioni || {};
    for (const state of Object.keys(GUESS)) {
      let clip = wanted[state] ? THREE.AnimationClip.findByName(it.clips, wanted[state]) : null;
      if (!clip) clip = it.clips.find((c) => GUESS[state].some((w) => c.name.toLowerCase().includes(w)));
      if (clip) actions[state] = mixer.clipAction(clip);
    }
    for (const s of ['attack', 'death', 'special']) {
      if (actions[s]) { actions[s].setLoop(THREE.LoopOnce, 1); actions[s].clampWhenFinished = true; }
    }
    // spalle per allargare le braccia (vedi spreadArms)
    const arms = {
      L: obj.getObjectByName('mixamorigLeftArm'),
      R: obj.getObjectByName('mixamorigRightArm'),
      angle: THREE.MathUtils.degToRad(it.cfg.braccia ?? 0),
    };
    return { object: wrap, mixer, actions, current: null, arms: arms.L && arms.R && arms.angle ? arms : null };
  }
}

/** Passa all'animazione richiesta con una breve dissolvenza. */
export function playAnim(anim, state, { restart = false, speed = 1 } = {}) {
  const next = anim.actions[state] || (state !== 'idle' ? anim.actions.idle : null);
  if (!next) return;
  next.timeScale = speed;
  if (anim.current === next && !restart) return;
  next.reset().play();
  if (anim.current && anim.current !== next) anim.current.crossFadeTo(next, 0.15, false);
  anim.current = next;
}

// I personaggi di TRELLIS sono "tozzi" (busto largo, braccia corte) mentre le animazioni di Mixamo
// sono fatte per corpi magri: le braccia entrano nel busto. Come lo slider "Character Arm-Space"
// di Mixamo, dopo ogni aggiornamento dell'animazione allargo un po' le braccia verso l'esterno.
// Gradi per personaggio: "braccia" in modelli.json (0 = spento, predefinito 0: serve solo se un personaggio molto largo tocca ancora il busto).
const _q = new THREE.Quaternion(), _pq = new THREE.Quaternion(), _l = new THREE.Vector3(), _r = new THREE.Vector3();
const _right = new THREE.Vector3(), _fwd = new THREE.Vector3(), _UP = new THREE.Vector3(0, 1, 0);
export function spreadArms(anim) {
  const a = anim.arms;
  if (!a) return;
  a.L.parent.updateWorldMatrix(true, false);
  a.L.updateWorldMatrix(false, false);
  a.R.updateWorldMatrix(false, false);
  _l.setFromMatrixPosition(a.L.matrixWorld);
  _r.setFromMatrixPosition(a.R.matrixWorld);
  _right.subVectors(_r, _l).setY(0);
  if (_right.lengthSq() < 1e-8) return;
  _right.normalize();
  _fwd.crossVectors(_UP, _right);                 // dove guarda il personaggio
  for (const [bone, sign] of [[a.L, 1], [a.R, -1]]) {
    // rotazione attorno all'asse "avanti" (nel mondo) portata nello spazio del genitore dell'osso
    bone.parent.getWorldQuaternion(_pq);
    _q.setFromAxisAngle(_fwd, sign * a.angle);
    _q.premultiply(_pq.clone().invert()).multiply(_pq);
    bone.quaternion.premultiply(_q);
  }
}
