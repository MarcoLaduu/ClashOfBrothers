// Statistiche delle carte (bilanciate con le simulazioni, vedi documento di progetto).
// Distanze in caselle (arena 18 x 32), tempi in secondi.
// tgt: 'ground' = colpisce terra ed edifici, 'all' = anche l'aria, 'build' = solo edifici e torri.

export const CARDS = {
  // ---------------- Truppe (amici) ----------------
  Spritzu: {
    name: 'Socio Spritzu', role: 'Golem', kind: 'troop', cost: 7,
    hp: 4300, dmg: 270, hs: 2.5, spd: 0.75, rng: 0.8, tgt: 'build', count: 1, size: 1.6,
    death: 'golem', color: '#d9822b',
    desc: 'Gigante lentissimo che punta solo agli edifici. Quando muore lascia 2 mini-golem e una pozza di spritz che rallenta.',
  },
  Bro: {
    name: 'Bro', role: 'Campione', kind: 'troop', cost: 5,
    hp: 1800, dmg: 250, hs: 1.1, spd: 1.0, rng: 0.8, tgt: 'ground', count: 1, size: 1.0,
    special: 'bro', color: '#f2f2f2',
    desc: 'Combattente completo. Quando ingaggia, spende 1 elisir per una raffica da 720 danni (ricarica 15 s).',
  },
  Mc: {
    name: 'Mc', role: "Mago d'area", kind: 'troop', cost: 5,
    hp: 600, dmg: 190, hs: 1.7, spd: 1.0, rng: 5.5, tgt: 'all', count: 1, size: 0.9, splash: 1.5,
    color: '#3b5bdb', projectile: 'wave',
    desc: 'Onde sonore che colpiscono tutti i nemici in una zona.',
  },
  Broddoris: {
    name: 'Broddoris', role: 'Picchiatore', kind: 'troop', cost: 4,
    hp: 1750, dmg: 260, hs: 1.6, spd: 1.0, rng: 0.8, tgt: 'ground', count: 1, size: 1.15,
    special: 'knock', color: '#c92a2a',
    desc: 'Tanta vita e colpi pesanti. Ogni terzo colpo lancia via il nemico.',
  },
  Ilary: {
    name: 'Ilary Head', role: 'Carica', kind: 'troop', cost: 4,
    hp: 1500, dmg: 165, hs: 1.4, spd: 1.5, rng: 0.8, tgt: 'build', count: 1, size: 1.0,
    special: 'charge', chargeDmg: 500, color: '#e64980',
    desc: 'Corre verso le torri; dopo 2 caselle di corsa la prima testata fa 500.',
  },
  Piripinna: {
    name: 'Piripinna', role: 'Assassina', kind: 'troop', cost: 4,
    hp: 800, dmg: 380, hs: 1.3, spd: 2.0, rng: 0.8, tgt: 'ground', count: 1, size: 0.85,
    color: '#7048e8',
    desc: 'Velocissima, tanto danno su un solo bersaglio.',
  },
  Pavone: {
    name: 'Il Pavone', role: 'Provocatore', kind: 'troop', cost: 4,
    hp: 2600, dmg: 90, hs: 1.2, spd: 0.75, rng: 0.8, tgt: 'ground', count: 1, size: 1.1,
    special: 'taunt', color: '#0ca678',
    desc: 'Apre la coda: per 3 s i nemici vicini attaccano solo lui.',
  },
  Drago: {
    name: 'Drrrrrrago', role: 'Volante', kind: 'troop', cost: 4,
    hp: 850, dmg: 120, hs: 1.7, spd: 1.5, rng: 3.5, tgt: 'all', count: 1, size: 1.1, air: true, splash: 1.0,
    color: '#2b8a3e', projectile: 'fire',
    desc: 'In sella al drago: vola e sputa fuoco ad area.',
  },
  Doc: {
    name: 'Il Doc', role: 'Medico', kind: 'troop', cost: 4,
    hp: 800, dmg: 60, hs: 1.2, spd: 1.0, rng: 4.0, tgt: 'all', count: 1, size: 0.9,
    heal: 100, healR: 3.0, color: '#e9ecef', projectile: 'pill',
    desc: 'Cura le truppe vicine di 100 HP al secondo.',
  },
  BrodiJ: {
    name: 'Brodi J', role: 'Tiratore', kind: 'troop', cost: 3,
    hp: 420, dmg: 95, hs: 1.1, spd: 1.0, rng: 6.0, tgt: 'all', count: 1, size: 0.9,
    color: '#495057', projectile: 'bolt',
    desc: 'Colpisce da lontano, anche le unità in volo.',
  },
  DocLady: {
    name: 'Doc Lady', role: 'Informatica', kind: 'troop', cost: 4,
    hp: 700, dmg: 130, hs: 1.4, spd: 1.0, rng: 5.0, tgt: 'all', count: 1, size: 0.9,
    color: '#1c4fa0', projectile: 'ball', special: 'bluescreen',
    desc: 'Calcia palloni rossoblu\' anche contro chi vola. Ogni terzo pallone manda il bersaglio in Schermata Blu: bloccato per 1 secondo.',
  },
  Argus: {
    name: 'Sergente Argus', role: 'Fanti', kind: 'troop', cost: 3,
    hp: 400, dmg: 110, hs: 1.1, spd: 1.0, rng: 0.8, tgt: 'ground', count: 3, size: 0.8,
    color: '#5c940d',
    desc: 'Tre soldati, tutti con i baffi del Sergente.',
  },
  Ste: {
    name: 'Ste', role: 'Sciame', kind: 'troop', cost: 2,
    hp: 95, dmg: 70, hs: 1.0, spd: 1.5, rng: 0.8, tgt: 'ground', count: 6, size: 0.5,
    color: '#fab005',
    desc: 'Sei mini-Ste con la corona d\'alloro.',
  },

  // ---------------- Edifici ----------------
  Nido: {
    name: 'Il Nido del Drrrrrrago', role: 'Edificio', kind: 'building', cost: 6,
    hp: 1100, dmg: 0, hs: 99, rng: 0, tgt: 'all', life: 40, spawnEvery: 5.0, deathSpawn: 2, size: 1.4,
    color: '#2b8a3e',
    desc: 'Ogni 5 s si schiude un draghetto. Quando crolla ne escono 2.',
  },
  Trincea: {
    name: 'Trincea del Sergente', role: 'Edificio', kind: 'building', cost: 3,
    hp: 1300, dmg: 140, hs: 0.9, rng: 6.0, tgt: 'all', life: 22, size: 1.3,
    color: '#5c940d', projectile: 'bolt',
    desc: 'Postazione difensiva che attira le truppe nemiche. Dura 22 s.',
  },

  // ---------------- Incantesimi e pozioni ----------------
  Bilanciere: {
    name: 'Bilanciere Volante', role: 'Incantesimo', kind: 'spell', cost: 4,
    dmg: 460, r: 2.5, delay: 1.0, color: '#868e96',
    desc: '460 danni ad area dove cade.',
  },
  Profumo: {
    name: 'Il Profumo del Pavone', role: 'Pozione', kind: 'spell', cost: 4,
    dps: 65, dur: 8, r: 3.5, slow: 0.15, delay: 0, color: '#9c36b5',
    desc: 'Nube che fa 65 danni al secondo per 8 s e rallenta.',
  },
  Defib: {
    name: 'Defibrillatore', role: 'Incantesimo', kind: 'spell', cost: 2,
    dmg: 130, r: 2.5, stun: 1.0, delay: 0, color: '#fcc419',
    desc: 'Scarica: 130 danni, stordisce 1 s e interrompe le cariche.',
  },
  Rotolata: {
    name: 'La Rotolata di Ste', role: 'Incantesimo', kind: 'spell', cost: 2,
    dmg: 260, length: 10, width: 4, knock: 1.5, delay: 0, color: '#fab005',
    desc: 'Ste rotola in avanti: 260 danni alle truppe di terra e le spinge indietro.',
  },
  Drop: {
    name: 'Il Drop di Brodi J', role: 'Pozione', kind: 'buff', cost: 2,
    rage: 0.40, dur: 6, r: 5, dmg: 120, color: '#ff922b',
    desc: '120 danni, poi le tue truppe vanno il 40% più veloci per 6 s.',
  },
  CtrlZ: {
    name: 'Ctrl+Z di Doc Lady', role: 'Pozione', kind: 'buff', cost: 2, pic: './cards/spell-DocLady.jpg',
    hps: 170, dur: 4, r: 3, haste: 0.15, color: '#51cf66',
    desc: 'Cura le tue truppe di 170 HP al secondo per 4 s.',
  },
};

export const MINIGOLEM = { name: 'Mini-golem', hp: 950, dmg: 60, hs: 2.5, spd: 1.0, rng: 0.8, tgt: 'build', size: 0.9, color: '#d9822b', value: 1 };
export const DRAGHETTO = { name: 'Draghetto', hp: 250, dmg: 70, hs: 1.2, spd: 1.5, rng: 2.0, tgt: 'all', air: true, size: 0.6, color: '#2b8a3e', value: 0.7, projectile: 'fire' };

export const SIDE_TOWER = { hp: 3000, dmg: 100, hs: 0.8, rng: 7.5 };
export const KING_TOWER = { hp: 4800, dmg: 120, hs: 1.0, rng: 7.0 };
export const TOWER_SPELL_MULT = 0.3;

// Immagine sulla carta (public/cards/): gli amici hanno il loro ritratto,
// incantesimi, pozioni ed edifici un'illustrazione dedicata (spell-<Carta>.jpg).
for (const [k, c] of Object.entries(CARDS)) c.pic = c.pic || (c.kind === 'troop' ? `./cards/${k}.jpg` : `./cards/spell-${k}.jpg`);

export const CARD_IDS = Object.keys(CARDS);

export const DEFAULT_DECKS = [
  ['Spritzu', 'Mc', 'Broddoris', 'Piripinna', 'Trincea', 'Bilanciere', 'Defib', 'Profumo'],
  ['Pavone', 'Doc', 'Mc', 'Nido', 'Broddoris', 'Bilanciere', 'Profumo', 'Rotolata'],
  ['Ilary', 'BrodiJ', 'Trincea', 'Ste', 'Pavone', 'Bilanciere', 'Defib', 'Rotolata'],
  ['Spritzu', 'Argus', 'BrodiJ', 'CtrlZ', 'Piripinna', 'Bilanciere', 'Rotolata', 'Ste'],
];
