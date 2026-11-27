// Personaggi, torri, effetti, proiettili e barre della vita.
// I personaggi usano i modelli 3D di public/models (TRELLIS + Mixamo); le forme semplici
// qui sotto restano come riserva se un modello manca (es. progetto appena scaricato da GitHub).
import * as THREE from 'three';
import { CARDS } from '../game/cards.js';
import { toWorld, groundHeight, buildTower, buildRubble, TEAM_COLORS } from './scene.js';
import { playAnim } from './models.js';

const SKIN = 0xf1c7a0;
const VIS = 1.4; // i personaggi si vedono un po' piu' grandi della loro area di collisione
const lambert = (color, extra = {}) => new THREE.MeshLambertMaterial({ color, ...extra });

const EFFECT_COLORS = { Profumo: 0x9c36b5, Drop: 0xff922b, CtrlZ: 0x51cf66, slowpool: 0xd9822b };
const PROJECTILE = {
  arrow: { color: 0x8d5a2b, r: 0.12 }, cannon: { color: 0x343a40, r: 0.22 }, bolt: { color: 0x495057, r: 0.12 },
  fire: { color: 0xff6b1a, r: 0.25 }, wave: { color: 0x4dabf7, r: 0.3 }, pill: { color: 0xffffff, r: 0.15 },
  ball: { color: 0xc92a2a, r: 0.2 }, // pallone rossoblu' di Doc Lady
};

function humanoid(size, bodyColor, { head = true } = {}) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(size * 0.3, size * 0.45, 4, 12), lambert(bodyColor));
  body.position.y = size * 0.62;
  g.add(body);
  if (head) {
    const h = new THREE.Mesh(new THREE.SphereGeometry(size * 0.24, 16, 12), lambert(SKIN));
    h.position.y = size * 1.22;
    g.add(h);
    g.userData.head = h;
  }
  g.userData.body = body;
  return g;
}

function buildUnitMesh(e, models) {
  const s = e.size || 1;
  const key = e.card;
  const color = new THREE.Color(e.color || '#888');
  let g, anim = null;
  if (models && models.has(key)) {
    // modello vero (TRELLIS + Mixamo)
    const cfg = models.items.get(key).cfg;
    const mountKey = cfg.cavalcatura;
    g = new THREE.Group();
    if (mountKey && models.has(mountKey)) {
      // cavaliere seduto in sella (es. Drrago sul drago): il drago e' un modello fermo, lo fa muovere il codice
      const mh = s * (cfg.altezzaCavalcatura ?? 2.2);
      const mount = models.instance(mountKey, mh);
      anim = models.instance(key, s * (cfg.altezzaCavaliere ?? 1.2));
      anim.object.position.set(0, mh * (cfg.sella ?? 0.42), cfg.sellaAvanti ?? 0);
      g.add(mount.object, anim.object);
      g.userData.mount = mount.object;
    } else {
      // "altezza" in modelli.json: per edifici bassi come la trincea (predefinito 1,7 = una persona)
      anim = models.instance(key, s * (cfg.altezza ?? 1.7));
      g.add(anim.object);
    }
  } else switch (key) {
    case 'Spritzu':
    case 'MiniGolem': {
      g = new THREE.Group();
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(s * 0.65, 0), lambert(0x8f7a66, { flatShading: true }));
      rock.position.y = s * 0.75;
      rock.scale.set(1, 1.15, 0.9);
      const veins = new THREE.Mesh(new THREE.DodecahedronGeometry(s * 0.67, 0), lambert(0xff8c1a, { wireframe: true }));
      veins.position.copy(rock.position); veins.scale.copy(rock.scale);
      const head = new THREE.Mesh(new THREE.DodecahedronGeometry(s * 0.3, 0), lambert(0x9c8875, { flatShading: true }));
      head.position.y = s * 1.6;
      for (const sx of [-1, 1]) {
        const arm = new THREE.Mesh(new THREE.DodecahedronGeometry(s * 0.25, 0), lambert(0x7d6a58, { flatShading: true }));
        arm.position.set(sx * s * 0.7, s * 0.7, 0);
        g.add(arm);
      }
      g.add(rock, veins, head);
      g.userData.body = rock;
      break;
    }
    case 'Drago':
    case 'Draghetto': {
      g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.CapsuleGeometry(s * 0.3, s * 0.8, 4, 10), lambert(0x2f9e44));
      body.rotation.x = Math.PI / 2;
      body.position.y = s * 0.4;
      const head = new THREE.Mesh(new THREE.SphereGeometry(s * 0.25, 12, 10), lambert(0x37b24d));
      head.position.set(0, s * 0.55, s * 0.7);
      g.add(body, head);
      const wings = [];
      for (const sx of [-1, 1]) {
        const w = new THREE.Mesh(new THREE.BoxGeometry(s * 1.0, s * 0.05, s * 0.6), lambert(0x74b816));
        w.position.set(sx * s * 0.6, s * 0.55, 0);
        g.add(w);
        wings.push(w);
      }
      g.userData.wings = wings;
      g.userData.body = body;
      if (key === 'Drago') {
        const rider = humanoid(0.75, 0x212529);
        rider.position.set(0, s * 0.45, -s * 0.05);
        g.add(rider);
      }
      break;
    }
    case 'Pavone': {
      g = humanoid(s, 0x212529);
      const tail = new THREE.Group();
      for (let i = 0; i < 9; i++) {
        const a = (i / 8 - 0.5) * 2.4;
        const f = new THREE.Mesh(new THREE.ConeGeometry(0.16 * s, 1.4 * s, 6), lambert(i % 2 ? 0x0ca678 : 0x1c7ed6));
        f.position.set(Math.sin(a) * 0.7 * s, 0.7 * s + Math.cos(a) * 0.7 * s, 0);
        f.rotation.z = -a;
        tail.add(f);
      }
      tail.position.set(0, 0.2 * s, -0.35 * s);
      tail.scale.setScalar(0.35);
      g.add(tail);
      g.userData.tail = tail;
      break;
    }
    case 'Nido': {
      g = new THREE.Group();
      const nest = new THREE.Mesh(new THREE.TorusGeometry(0.9, 0.35, 8, 20), lambert(0x8a5a2b));
      nest.rotation.x = Math.PI / 2;
      nest.position.y = 0.35;
      g.add(nest);
      for (let i = 0; i < 3; i++) {
        const egg = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 10), lambert(0xd8f5a2));
        egg.scale.y = 1.3;
        egg.position.set(Math.cos(i * 2.1) * 0.35, 0.5, Math.sin(i * 2.1) * 0.35);
        g.add(egg);
      }
      break;
    }
    case 'Trincea': {
      g = new THREE.Group();
      const bags = new THREE.Mesh(new THREE.TorusGeometry(0.9, 0.3, 6, 16), lambert(0xc9b27c, { flatShading: true }));
      bags.rotation.x = Math.PI / 2;
      bags.position.y = 0.3;
      const gun = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.2, 1.2, 10), lambert(0x343a40));
      gun.rotation.x = Math.PI / 2;
      gun.position.set(0, 0.7, 0.4);
      const soldier = humanoid(0.7, 0x5c940d);
      g.add(bags, gun, soldier);
      break;
    }
    default: {
      g = humanoid(s, color);
      const add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); g.add(m); return m; };
      if (key === 'Argus') add(new THREE.SphereGeometry(s * 0.27, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), lambert(0x4a5d23), 0, s * 1.28, 0);
      if (key === 'Ste' || key === 'Ilary') {
        const laurel = add(new THREE.TorusGeometry(s * 0.24, s * 0.05, 6, 16), lambert(0x2b8a3e), 0, s * 1.35, 0);
        laurel.rotation.x = Math.PI / 2;
      }
      if (key === 'Ilary') add(new THREE.SphereGeometry(s * 0.26, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2.4), lambert(0xe64980), 0, s * 1.25, 0);
      if (key === 'Mc') add(new THREE.BoxGeometry(s * 0.4, s * 0.5, s * 0.25), lambert(0x212529), 0, s * 0.7, -s * 0.35);
      if (key === 'Doc') add(new THREE.BoxGeometry(s * 0.3, s * 0.25, s * 0.15), lambert(0xe03131), s * 0.35, s * 0.45, 0);
      if (key === 'Broddoris') {
        const bar = add(new THREE.CylinderGeometry(0.05, 0.05, s * 1.8), lambert(0x495057), 0, s * 1.55, 0);
        bar.rotation.z = Math.PI / 2;
        for (const sx of [-1, 1]) {
          const p = add(new THREE.CylinderGeometry(s * 0.25, s * 0.25, 0.1, 16), lambert(0x212529), sx * s * 0.8, s * 1.55, 0);
          p.rotation.z = Math.PI / 2;
        }
      }
      if (key === 'Bro') for (const sx of [-1, 1]) add(new THREE.SphereGeometry(s * 0.14, 10, 8), lambert(0xe03131), sx * s * 0.38, s * 0.7, s * 0.15);
      if (key === 'BrodiJ') add(new THREE.BoxGeometry(s * 0.7, s * 0.1, s * 0.2), lambert(0x8d5a2b), 0, s * 0.8, s * 0.3);
      if (key === 'Piripinna') for (const sx of [-1, 1]) add(new THREE.BoxGeometry(0.04, 0.04, s * 0.45), lambert(0xdee2e6), sx * s * 0.35, s * 0.6, s * 0.25);
    }
  }
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });

  // anello della squadra
  const ring = new THREE.Mesh(
    new THREE.RingGeometry((e.radius || 0.4) * 1.05, (e.radius || 0.4) * 1.35, 24),
    new THREE.MeshBasicMaterial({ color: TEAM_COLORS[e.team], transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.05;

  const root = new THREE.Group();
  const model = new THREE.Group();
  model.add(g);
  root.add(model);
  if (e.air) {
    model.position.y = 2.2;
    const shadow = new THREE.Mesh(new THREE.CircleGeometry(e.radius * 1.2, 16), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.25, depthWrite: false }));
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.04;
    root.add(shadow);
  }
  if (!e.building) root.add(ring);
  root.userData = { model, inner: g, anim };
  return root;
}

export class Actors {
  constructor(view, hud, myTeam, models = null) {
    this.view = view;
    this.models = models;
    this.avatars = [null, null]; // per squadra: immagine (o lista di immagini nel 2v2) in cima ai castelli
    this.hud = hud; // contenitore DOM per barre e scritte
    this.myTeam = myTeam;
    this.units = new Map(); // id -> { root, bar, ent }
    this.towers = new Map();
    this.fx = []; // effetti a tempo { obj, t, dur, update }
    this.effectMeshes = new Map();
    this.rollerMeshes = new Map();
    this.time = 0;
  }

  dispose() {
    for (const u of this.units.values()) { this.view.scene.remove(u.root); u.bar?.remove(); }
    for (const t of this.towers.values()) { this.view.scene.remove(t.root); t.rubble && this.view.scene.remove(t.rubble); t.bar.remove(); }
    for (const f of this.fx) { f.obj && this.view.scene.remove(f.obj); f.el?.remove(); }
    for (const m of this.effectMeshes.values()) this.view.scene.remove(m);
    for (const m of this.rollerMeshes.values()) this.view.scene.remove(m);
    this.hud.innerHTML = '';
  }

  makeBar(e) {
    const el = document.createElement('div');
    const mine = e.team === this.myTeam;
    el.className = 'hpbar' + (e.tower ? ' tower' : '') + (e.king ? ' king' : '') + (mine ? ' mine' : ' enemy');
    el.innerHTML = '<div class="ghost"></div><div class="fill"></div>' + (e.tower ? '<span class="num"></span>' : '') + (e.king ? '<span class="zz">Zz</span>' : '');
    this.hud.appendChild(el);
    return el;
  }

  // ---------------------------------------------------------------- eventi del motore
  onEvents(g, events) {
    for (const ev of events) {
      if (ev.type === 'play') this.onPlay(ev);
      else if (ev.type === 'spell') this.onSpell(ev);
      else if (ev.type === 'shot') this.onShot(ev);
      else if (ev.type === 'death') this.onDeath(ev);
      else if (ev.type === 'special') {
        const u = this.units.get(ev.id);
        const words = { raffica: 'RAFFICA!', headbutt: 'TESTATA!', lancio: 'VOLA!', coda: 'GUARDATEMI!', bsod: 'SCHERMATA BLU!' };
        if (u && words[ev.kind]) this.floatText(u.ent.x, u.ent.y, 2.6, words[ev.kind], 'special');
        // animazione speciale del modello vero (es. la provocazione del Pavone), se c'e'
        const anim = u && u.root.userData.anim;
        if (anim && anim.actions.special && ev.kind !== 'hit') playAnim(anim, 'special', { restart: true });
      }
    }
  }

  onPlay(ev) {
    const c = CARDS[ev.key];
    this.floatText(ev.x, ev.y, 2.4, c.name, ev.team === this.myTeam ? 'name mine' : 'name enemy');
    if (ev.key === 'Bilanciere') {
      const bar = new THREE.Group();
      if (this.models && this.models.has('Bilanciere')) {
        // modello vero (TRELLIS): "altezza" in modelli.json = diametro dei dischi
        const cfg = this.models.items.get('Bilanciere').cfg;
        bar.add(this.models.instance('Bilanciere', cfg.altezza ?? 1.5).object);
        bar.children[0].position.y = -(cfg.altezza ?? 1.5) / 2; // ruota attorno al centro della sbarra
      } else {
        const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 3.2), lambert(0xadb5bd));
        rod.rotation.z = Math.PI / 2;
        bar.add(rod);
        for (const sx of [-1, 1]) {
          const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 0.25, 20), lambert(0x212529));
          plate.rotation.z = Math.PI / 2;
          plate.position.x = sx * 1.3;
          bar.add(plate);
        }
      }
      bar.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      this.view.scene.add(bar);
      const start = new THREE.Vector3(), end = new THREE.Vector3();
      toWorld(ev.x, ev.y - (ev.team === 0 ? 10 : -10), 14, start);
      toWorld(ev.x, ev.y, 0.7, end);
      this.addFx(bar, 1.0, (k) => { bar.position.lerpVectors(start, end, k * k); bar.rotation.x = k * 6; });
    }
    if (ev.key === 'Profumo' || ev.key === 'Drop' || ev.key === 'CtrlZ') this.bottle(ev);
  }

  bottle(ev) {
    const c = CARDS[ev.key];
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.35, 12, 10), lambert(new THREE.Color(c.color), { emissive: new THREE.Color(c.color), emissiveIntensity: 0.4 }));
    this.view.scene.add(b);
    const start = new THREE.Vector3(), end = new THREE.Vector3();
    toWorld(9, ev.team === 0 ? 1 : 31, 2, start);
    toWorld(ev.x, ev.y, 0.3, end);
    this.addFx(b, 0.45, (k) => { b.position.lerpVectors(start, end, k); b.position.y += Math.sin(k * Math.PI) * 5; });
  }

  onSpell(ev) {
    const c = CARDS[ev.key];
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.2, 0.5, 40),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(c.color), transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false }),
    );
    ring.rotation.x = -Math.PI / 2;
    toWorld(ev.x, ev.y, 0.1, ring.position);
    this.view.scene.add(ring);
    const r = ev.r || 2.5;
    this.addFx(ring, 0.45, (k) => { ring.scale.setScalar(1 + k * r * 2); ring.material.opacity = 0.9 * (1 - k); });
    if (ev.key === 'Defib') {
      const zap = new THREE.Group();
      for (let i = 0; i < 6; i++) {
        const bolt = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.5, 0.08), new THREE.MeshBasicMaterial({ color: 0xffec99 }));
        bolt.position.set((Math.random() - 0.5) * r * 1.6, 1.2, (Math.random() - 0.5) * r * 1.6);
        bolt.rotation.z = (Math.random() - 0.5) * 0.6;
        zap.add(bolt);
      }
      toWorld(ev.x, ev.y, 0, zap.position);
      this.view.scene.add(zap);
      this.addFx(zap, 0.3, (k) => { zap.visible = Math.floor(k * 8) % 2 === 0; });
    }
  }

  onShot(ev) {
    const p = PROJECTILE[ev.kind] || PROJECTILE.bolt;
    const geo = ev.kind === 'wave' ? new THREE.TorusGeometry(p.r, 0.06, 6, 16) : new THREE.SphereGeometry(p.r, 8, 6);
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: p.color }));
    const from = toWorld(ev.x, ev.y, ev.air ? 2.6 : ev.kind === 'arrow' || ev.kind === 'cannon' ? 3.6 : 1.1);
    const to = toWorld(ev.tx, ev.ty, ev.tair ? 2.4 : 0.8);
    this.view.scene.add(m);
    const dur = Math.min(0.45, from.distanceTo(to) / 18 + 0.08);
    this.addFx(m, dur, (k) => { m.position.lerpVectors(from, to, k); m.position.y += Math.sin(k * Math.PI) * (ev.kind === 'cannon' ? 1.5 : 0.5); m.lookAt(to); });
  }

  onDeath(ev) {
    if (ev.tower) {
      const t = this.towers.get(ev.id);
      if (t) {
        t.root.visible = false;
        t.rubble = buildRubble(ev.team);
        t.rubble.position.copy(t.root.position);
        this.view.scene.add(t.rubble);
        this.view.cheer?.(1 - ev.team);
        t.bar.style.display = 'none';
        this.puff(ev.x, ev.y, 14, 0x6c6c6c, 2.5, 1.6);
      }
      return;
    }
    const u = this.units.get(ev.id);
    if (u) {
      this.units.delete(ev.id);
      u.bar?.remove();
      const root = u.root;
      const anim = root.userData.anim;
      if (anim && anim.actions.death) {
        playAnim(anim, 'death');
        const fx = { obj: root, t: 0, dur: 1.6, tick: (dt) => anim.mixer.update(dt), update: (k) => { if (k > 0.75) root.position.y = -(k - 0.75) * 2; } };
        this.fx.push(fx);
        return;
      }
      this.addFx(root, 0.35, (k) => { root.scale.setScalar(Math.max(0.01, 1 - k)); root.position.y = -k * 0.3; });
      this.puff(ev.x, ev.y, 6, 0xffffff, 1, 0.6);
    }
  }

  puff(x, y, n, color, spread, dur) {
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.25 + Math.random() * 0.3, 8, 6), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.7 }));
      const base = toWorld(x, y, 0.5);
      const dirv = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.8 + 0.3, Math.random() - 0.5).normalize();
      this.view.scene.add(m);
      this.addFx(m, dur * (0.7 + Math.random() * 0.6), (k) => {
        m.position.copy(base).addScaledVector(dirv, k * spread);
        m.material.opacity = 0.7 * (1 - k);
        m.scale.setScalar(1 + k);
      });
    }
  }

  floatText(x, y, h, text, cls) {
    const el = document.createElement('div');
    el.className = 'float ' + cls;
    el.textContent = text;
    this.hud.appendChild(el);
    this.fx.push({ el, t: 0, dur: 1.3, x, y, h });
  }

  addFx(obj, dur, update) {
    this.fx.push({ obj, t: 0, dur, update });
  }

  // ---------------------------------------------------------------- ogni fotogramma
  sync(g, dt) {
    this.time += dt;
    const scene = this.view.scene;
    const seen = new Set();
    const k = 1 - Math.exp(-dt * 14);
    const pos = new THREE.Vector3();

    for (const e of g.ents) {
      if (e.tower) {
        let t = this.towers.get(e.id);
        if (!t) {
          const root = buildTower(e, { avatarUrl: e.king ? this.avatars[e.team] : null });
          scene.add(root);
          t = { root, bar: this.makeBar(e), ent: e };
          this.towers.set(e.id, t);
        }
        this.updateBar(t.bar, e, e.x, e.y, e.king ? 7.3 : 6.9);
        const fl = t.root.userData.flag;
        if (fl) fl.rotation.y = Math.sin(this.time * 3 + e.id) * 0.35;
        const guard = t.root.userData.guard;
        if (guard) guard.rotation.y = Math.sin(this.time * 0.8 + e.id) * 0.6 + (e.team === 0 ? Math.PI : 0);
        (t.root.userData.avatars || []).forEach((av, i) => { av.position.y = 4.9 + (e.active ? Math.abs(Math.sin(this.time * 4 + i * 1.5)) * 0.15 : 0); });
        continue;
      }
      seen.add(e.id);
      let u = this.units.get(e.id);
      if (!u) {
        const root = buildUnitMesh(e, this.models);
        toWorld(e.x, e.y, groundHeight(e.x, e.y), root.position);
        scene.add(root);
        u = { root, bar: this.makeBar(e), ent: e };
        this.units.set(e.id, u);
      }
      u.ent = e;
      const { model, inner } = u.root.userData;
      toWorld(e.x, e.y, groundHeight(e.x, e.y), pos);
      u.root.position.lerp(pos, k);
      if (e.heading != null && !e.building) {
        const want = Math.atan2(Math.sin(e.heading), -Math.cos(e.heading));
        let d = want - model.rotation.y;
        d = Math.atan2(Math.sin(d), Math.cos(d));
        model.rotation.y += d * k;
      }
      // schieramento
      const grow = e.deployT > 0 ? 0.4 + 0.6 * (1 - Math.min(1, e.deployT)) : 1;
      model.scale.setScalar(grow * (e.building ? 1 : VIS));
      // camminata, attacco, stordimento
      const anim = u.root.userData.anim;
      // chi vola con un modello vero (drago con Drrago, draghetti del Nido) ondeggia in aria
      const mountObj = inner && (inner.userData.mount || (e.air && anim ? anim.object : null));
      if (mountObj) {
        // il drago vola: su e giu', un po' di rollio e beccheggio
        const tt = this.time + e.id;
        inner.position.y = Math.sin(tt * 2.2) * 0.18;
        mountObj.rotation.z = Math.sin(tt * 1.3) * 0.06;
        mountObj.rotation.x = Math.sin(tt * 2.2 + 1) * 0.05;
      }
      if (anim) {
        // animazioni vere: attacco quando colpisce, camminata quando si muove, altrimenti fermo
        if (e.attackT !== u.lastAttack) {
          u.lastAttack = e.attackT;
          if (g.t - e.attackT < 0.2 && anim.actions.attack) playAnim(anim, 'attack', { restart: true, speed: Math.max(1, 1.2 / e.hs) });
        }
        const cur = anim.current;
        const walking = e.moving && e.stunT <= g.t;
        const busy = cur && (cur === anim.actions.attack || cur === anim.actions.special) && cur.isRunning();
        if (walking) {
          // appena si muove cammina: attacco o provocazione si interrompono subito
          playAnim(anim, 'walk', { speed: Math.max(0.6, (e.spd || 1) * (1 + e.rage)) });
        } else if (!busy) {
          playAnim(anim, 'idle');
        }
        anim.mixer.update(dt);
      } else {
        const bob = e.moving && !e.building ? Math.abs(Math.sin(this.time * 9 + e.id)) * 0.12 : 0;
        inner.position.y = bob;
        inner.position.z = g.t - e.attackT < 0.15 ? 0.25 : 0;
      }
      inner.rotation.z = e.stunT > g.t ? Math.sin(this.time * 30) * 0.2 : 0;
      if (inner.userData.wings) for (const [i, w] of inner.userData.wings.entries()) w.rotation.z = Math.sin(this.time * 12) * 0.5 * (i ? -1 : 1);
      if (inner.userData.tail) {
        const open = e.tauntT > g.t ? 1 : 0.35;
        const s = inner.userData.tail.scale.x;
        inner.userData.tail.scale.setScalar(s + (open - s) * k);
      }
      const h = (e.air ? 2.2 : 0) + (e.size || 1) * 1.6 * (e.building ? 1 : VIS) + 0.4;
      if (e.hp < e.maxhp || e.building) this.updateBar(u.bar, e, e.x, e.y, h);
      else u.bar.style.display = 'none';
    }
    for (const [id, u] of this.units) {
      if (!seen.has(id)) { this.units.delete(id); scene.remove(u.root); u.bar?.remove(); }
    }

    // zone ad effetto (nubi, pozze)
    const liveFx = new Set();
    for (const f of g.effects) {
      liveFx.add(f);
      let m = this.effectMeshes.get(f);
      if (!m) {
        m = new THREE.Mesh(
          new THREE.CircleGeometry(f.r, 40),
          new THREE.MeshBasicMaterial({ color: EFFECT_COLORS[f.kind] || 0xffffff, transparent: true, opacity: 0.32, depthWrite: false }),
        );
        m.rotation.x = -Math.PI / 2;
        toWorld(f.x, f.y, 0.07, m.position);
        scene.add(m);
        this.effectMeshes.set(f, m);
      }
      m.material.opacity = 0.25 + Math.sin(this.time * 5) * 0.08;
    }
    for (const [f, m] of this.effectMeshes) if (!liveFx.has(f)) { scene.remove(m); this.effectMeshes.delete(f); }

    // rotolata di Ste
    const liveR = new Set();
    for (const r of g.rollers) {
      liveR.add(r.id);
      let m = this.rollerMeshes.get(r.id);
      if (!m) {
        m = new THREE.Group();
        const ball = new THREE.Mesh(new THREE.SphereGeometry(0.9, 16, 12), lambert(0xfab005));
        const stripe = new THREE.Mesh(new THREE.TorusGeometry(0.9, 0.08, 6, 20), lambert(0x2b8a3e));
        ball.castShadow = true;
        m.add(ball, stripe);
        scene.add(m);
        this.rollerMeshes.set(r.id, m);
      }
      toWorld(r.x, r.y, 0.9, m.position);
      m.rotation.x -= dt * 9 * r.dir;
    }
    for (const [id, m] of this.rollerMeshes) if (!liveR.has(id)) { scene.remove(m); this.rollerMeshes.delete(id); }

    // effetti a tempo
    for (const f of this.fx) {
      f.t += dt;
      if (f.tick) f.tick(dt);
      const kk = Math.min(1, f.t / f.dur);
      if (f.update) f.update(kk);
      if (f.el) {
        const p = this.view.project(f.x, f.y, f.h + kk * 1.2);
        f.el.style.transform = `translate(${p.sx}px, ${p.sy}px) translate(-50%, -50%)`;
        f.el.style.opacity = String(1 - kk * kk);
      }
    }
    this.fx = this.fx.filter((f) => {
      if (f.t < f.dur) return true;
      if (f.obj) scene.remove(f.obj);
      f.el?.remove();
      return false;
    });
  }

  updateBar(el, e, x, y, h) {
    const p = this.view.project(x, y, h);
    el.style.display = p.visible ? '' : 'none';
    el.style.transform = `translate(${p.sx}px, ${p.sy}px) translate(-50%, -50%)`;
    const pct = Math.max(0, (e.hp / e.maxhp) * 100);
    const fill = el.children[1];
    fill.style.width = pct + '%';
    el.children[0].style.width = pct + '%';
    if (e.tower) {
      el.querySelector('.num').textContent = Math.ceil(Math.max(0, e.hp)).toLocaleString('it-IT');
      if (e.king) el.classList.toggle('sleeping', !e.active);
    }
  }
}
