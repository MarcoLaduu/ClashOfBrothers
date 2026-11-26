# Unisce i personaggi di Mixamo e le loro animazioni in un file .glb per il gioco (si usa dentro Blender).
#
# Una cartella per personaggio in "modelli-mixamo", con il NOME DELLA CARTA
# (Bro, Spritzu, Mc, Broddoris, Ilary, Piripinna, Pavone, Doc, DocLady, BrodiJ, Argus, Ste):
#   personaggio.fbx   -> il personaggio con lo scheletro ("With Skin")
#   idle.fbx          -> da fermo        ("Without Skin")
#   walk.fbx          -> camminata       ("Without Skin", "In Place")
#   attack.fbx        -> attacco         ("Without Skin")
#   death.fbx         -> morte           ("Without Skin")
#   special.fbx       -> facoltativa (es. la provocazione del Pavone)
#
# Per ogni cartella crea public/models/<Carta>.glb e lo aggiunge a public/models/modelli.json:
# al prossimo avvio del gioco quel personaggio compare con il suo modello.
#
# Come si usa:
#   Blender -> scheda "Scripting" -> "Apri" -> questo file -> "Esegui" (triangolo): fa tutti i personaggi.
#   Oppure da terminale:  blender -b -P strumenti/unisci_mixamo.py            (tutti)
#                         blender -b -P strumenti/unisci_mixamo.py -- Bro Mc  (solo alcuni)

import json
import os
import sys
import traceback

import bpy

ANIMAZIONI = ['idle', 'walk', 'attack', 'death', 'special']


def cartella_progetto():
    candidati = []
    try:
        candidati.append(os.path.abspath(__file__))
    except NameError:
        pass
    for t in bpy.data.texts:
        if t.filepath and t.filepath.endswith('unisci_mixamo.py'):
            candidati.append(bpy.path.abspath(t.filepath))
    for c in candidati:
        if os.path.isfile(c):
            return os.path.dirname(os.path.dirname(c))
    raise SystemExit('Non trovo la cartella del progetto: apri lo script dalla cartella "strumenti" del gioco.')


def svuota_scena():
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    for coll in (bpy.data.actions, bpy.data.armatures, bpy.data.meshes, bpy.data.materials, bpy.data.images, bpy.data.textures):
        for d in list(coll):
            coll.remove(d)


def importa(percorso):
    prima = set(bpy.data.objects)
    bpy.ops.import_scene.fbx(filepath=percorso, automatic_bone_orientation=False)
    return [o for o in bpy.data.objects if o not in prima]


def ricalca(sorgente, scheletro, nome):
    """Cuoce sull'armatura del personaggio l'animazione di un'altra armatura con gli stessi ossi."""
    azione_src = sorgente.animation_data.action
    f0, f1 = (int(round(x)) for x in azione_src.frame_range)
    vincoli = []
    for pb in scheletro.pose.bones:
        if pb.name not in sorgente.pose.bones:
            continue
        c = pb.constraints.new('COPY_ROTATION')
        c.target, c.subtarget = sorgente, pb.name
        c.target_space = c.owner_space = 'WORLD'
        vincoli.append((pb, c))
        if pb.parent is None:  # i fianchi: anche lo spostamento (salti, cadute)
            c2 = pb.constraints.new('COPY_LOCATION')
            c2.target, c2.subtarget = sorgente, pb.name
            c2.target_space = c2.owner_space = 'WORLD'
            vincoli.append((pb, c2))
    if not scheletro.animation_data:
        scheletro.animation_data_create()
    scheletro.animation_data.action = None
    bpy.ops.object.mode_set(mode='OBJECT') if bpy.context.object and bpy.context.object.mode != 'OBJECT' else None
    bpy.ops.object.select_all(action='DESELECT')
    scheletro.select_set(True)
    bpy.context.view_layer.objects.active = scheletro
    bpy.ops.object.mode_set(mode='POSE')
    bpy.ops.pose.select_all(action='SELECT')
    bpy.ops.nla.bake(frame_start=f0, frame_end=f1, only_selected=False, visual_keying=True,
                     clear_constraints=True, use_current_action=False, bake_types={'POSE'})
    bpy.ops.object.mode_set(mode='OBJECT')
    # il bake ha gia' tolto i vincoli: i riferimenti in "vincoli" ora puntano a memoria liberata,
    # quindi non vanno piu' toccati. Per sicurezza ripulisco rileggendo gli ossi.
    vincoli.clear()
    for pb in scheletro.pose.bones:
        for c in list(pb.constraints):
            if c.type in ('COPY_ROTATION', 'COPY_LOCATION'):
                pb.constraints.remove(c)
    azione = scheletro.animation_data.action
    azione.name = nome
    azione.use_fake_user = True
    scheletro.animation_data.action = None
    bpy.data.actions.remove(azione_src)


def unisci(cartella, uscita):
    svuota_scena()
    base = os.path.join(cartella, 'personaggio.fbx')
    if not os.path.isfile(base):
        return 'manca personaggio.fbx'

    # 1) il personaggio con mesh e scheletro (l'animazione che si porta dietro non serve)
    importa(base)
    scheletro = next((o for o in bpy.context.scene.objects if o.type == 'ARMATURE'), None)
    if scheletro is None:
        return 'in personaggio.fbx non c\'e\' lo scheletro: rifai il download da Mixamo con "With Skin"'
    if scheletro.animation_data and scheletro.animation_data.action:
        vecchia = scheletro.animation_data.action
        scheletro.animation_data.action = None
        bpy.data.actions.remove(vecchia)

    # 2) ogni animazione. ATTENZIONE: i file "Without Skin" non hanno la posa di riposo del personaggio
    #    (Blender usa il primo fotogramma come riposo), quindi l'azione NON si puo' copiare cosi' com'e':
    #    le braccia finirebbero incrociate. La "ricalco" sullo scheletro vero: ogni osso copia la rotazione
    #    (nel mondo) dell'osso con lo stesso nome, i fianchi anche la posizione, e poi si cuoce l'azione.
    trovate = []
    for nome in ANIMAZIONI:
        f = os.path.join(cartella, nome + '.fbx')
        if not os.path.isfile(f):
            continue
        nuovi = importa(f)
        sorgente = next((o for o in nuovi if o.type == 'ARMATURE' and o.animation_data and o.animation_data.action), None)
        if sorgente is not None:
            ricalca(sorgente, scheletro, nome)
            trovate.append(nome)
        for o in nuovi:
            if o.name in bpy.data.objects:
                bpy.data.objects.remove(o, do_unlink=True)
    mancanti = [a for a in ANIMAZIONI[:4] if a not in trovate]

    # 3) una traccia NLA per animazione: nel glb diventano animazioni separate (idle, walk, ...)
    if not scheletro.animation_data:
        scheletro.animation_data_create()
    scheletro.animation_data.action = None
    for nome in trovate:
        azione = bpy.data.actions.get(nome)
        traccia = scheletro.animation_data.nla_tracks.new()
        traccia.name = nome
        traccia.strips.new(nome, int(azione.frame_range[0]), azione)

    # 4) glb con mesh, texture e animazioni
    os.makedirs(os.path.dirname(uscita), exist_ok=True)
    try:
        bpy.ops.export_scene.gltf(filepath=uscita, export_format='GLB', export_animations=True, export_animation_mode='NLA_TRACKS')
    except TypeError:  # Blender piu' vecchi
        bpy.ops.export_scene.gltf(filepath=uscita, export_format='GLB', export_animations=True, export_nla_strips=True)
    kb = os.path.getsize(uscita) // 1024
    nota = f' (MANCANO: {", ".join(mancanti)})' if mancanti else ''
    return f'ok, {kb} KB, animazioni: {", ".join(trovate)}{nota}'


def main():
    root = cartella_progetto()
    sorgente = os.path.join(root, 'modelli-mixamo')
    modelli = os.path.join(root, 'public', 'models')
    solo = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    nomi = sorted(d for d in os.listdir(sorgente) if os.path.isdir(os.path.join(sorgente, d)))
    if solo:
        nomi = [n for n in nomi if n.lower() in [s.lower() for s in solo]]

    elenco_file = os.path.join(modelli, 'modelli.json')
    try:
        with open(elenco_file, encoding='utf-8') as fh:
            elenco = json.load(fh)
    except (OSError, ValueError):
        elenco = {}

    righe = []
    for nome in nomi:
        uscita = os.path.join(modelli, nome + '.glb')
        try:
            esito = unisci(os.path.join(sorgente, nome), uscita)
        except Exception as e:  # un personaggio rotto non ferma gli altri
            esito = f'ERRORE {e}\n' + traceback.format_exc()
            try:
                if bpy.context.object and bpy.context.object.mode != 'OBJECT':
                    bpy.ops.object.mode_set(mode='OBJECT')
            except Exception:
                pass
        if esito.startswith('ok'):
            voce = elenco.get(nome, {})
            voce['file'] = nome + '.glb'
            elenco[nome] = voce
        righe.append(f'{nome}: {esito}')

    with open(elenco_file, 'w', encoding='utf-8') as fh:
        json.dump(elenco, fh, ensure_ascii=False, indent=2)
        fh.write('\n')
    # il riepilogo va anche in un file, cosi' si legge senza aprire la console di Blender
    with open(os.path.join(root, 'strumenti', 'ultimo_unisci.log'), 'w', encoding='utf-8') as fh:
        fh.write('\n'.join(righe) + '\n')
    print('\n=== Personaggi per il gioco ===')
    print('\n'.join(righe) if righe else 'Nessuna cartella in ' + sorgente)
    print('Modelli in:', modelli)


main()
