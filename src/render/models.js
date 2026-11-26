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
        if (o.isMesh) { o.castShadow = true; o.receiveShadow = false; }
      });
      const box = new THREE.Box3().setFromObject(scene);
      this.items.set(key, { scene, clips: gltf.animations, cfg, height: Math.max(0.01, box.max.y - box.min.y), minY: box.min.y });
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
    wrap.rotation.y = THREE.MathUtils.degToRad(it.cfg.rotazione || 0);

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
    return { object: wrap, mixer, actions, current: null };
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
