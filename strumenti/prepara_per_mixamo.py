# Prepara i modelli di TRELLIS per Mixamo (si usa dentro Blender, gratuito).
#
# Per ogni file .glb in "modelli-grezzi":
#   1. lo riduce a circa 30.000 triangoli (il gioco gira sul telefono), tenendo i colori
#   2. rimpicciolisce le texture a 1024 x 1024
#   3. lo mette in piedi: alto 1,8 m, piedi a terra, centrato
#   4. lo salva come FBX con le texture dentro, in "modelli-mixamo" (Mixamo non accetta il GLB)
#
# Come si usa:
#   Blender -> in alto la scheda "Scripting" -> "Apri" -> scegli questo file -> pulsante "Esegui" (triangolo).
#   Oppure da terminale:  blender -b -P strumenti/prepara_per_mixamo.py
#   Solo alcuni modelli:  blender -b -P strumenti/prepara_per_mixamo.py -- Bro Mc
# A fine lavoro, nella console di sistema (o nel terminale) c'e' il riepilogo.

import os
import sys

import bmesh
import bpy

TRIANGOLI = 60000  # 30000 rovinava i modelli piu' complicati (triangoli a stella)
TEXTURE = 1024
# Modelli che NON vanno su Mixamo (non sono persone): escono gia' pronti per il gioco, in public/models
# Nome del file grezzo -> nome della carta, quando sono diversi
CARTE = {'ilaryhead': 'Ilary', 'docpili': 'Doc', 'doclady': 'DocLady', 'drrago': 'Drago', 'brodij': 'BrodiJ'}

STATICI = {'dragocavalcatura': 'DragoCavalcatura', 'trincea': 'Trincea', 'nido': 'Nido', 'bilanciere': 'Bilanciere'}

ALTEZZA = 1.8  # metri, come una persona: Mixamo lavora meglio cosi'


def cartella_progetto():
    """La cartella del gioco: quella che contiene "strumenti"."""
    candidati = []
    try:
        candidati.append(os.path.abspath(__file__))
    except NameError:
        pass
    for t in bpy.data.texts:  # aperto dall'editor di testo di Blender
        if t.filepath and t.filepath.endswith('prepara_per_mixamo.py'):
            candidati.append(bpy.path.abspath(t.filepath))
    for c in candidati:
        if os.path.isfile(c):
            return os.path.dirname(os.path.dirname(c))
    raise SystemExit('Non trovo la cartella del progetto: apri lo script dalla cartella "strumenti" del gioco.')


def svuota_scena():
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    for coll in (bpy.data.meshes, bpy.data.materials, bpy.data.images, bpy.data.textures):
        for d in list(coll):
            coll.remove(d)


def prepara(percorso, uscita):
    svuota_scena()
    bpy.ops.import_scene.gltf(filepath=percorso)
    scena = bpy.context.scene
    meshes = [o for o in scena.objects if o.type == 'MESH']
    if not meshes:
        return f'{os.path.basename(percorso)}: nessuna mesh trovata'

    # un solo oggetto, senza genitori, con le trasformazioni applicate
    for o in meshes:
        mw = o.matrix_world.copy()
        o.parent = None
        o.matrix_world = mw
    for o in [o for o in scena.objects if o.type != 'MESH']:
        bpy.data.objects.remove(o, do_unlink=True)
    bpy.ops.object.select_all(action='DESELECT')
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    # unisce i vertici doppi (senza, la riduzione apre buchi); i colori restano: le UV sono per angolo
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    # Dove piu' superfici si toccano (capelli ricci, dita, vestiti) restano spigoli con 3+ facce:
    # la riduzione li "incolla" e nascono triangoli a stella. Li separo prima di ridurre.
    bmesh.ops.dissolve_degenerate(bm, edges=bm.edges, dist=1e-7)
    brutti = [e for e in bm.edges if len(e.link_faces) > 2]
    if brutti:
        bmesh.ops.split_edges(bm, edges=brutti)
    sciolti = [v for v in bm.verts if not v.link_faces]
    if sciolti:
        bmesh.ops.delete(bm, geom=sciolti, context='VERTS')
    bm.to_mesh(obj.data)
    bm.free()

    def triangoli():
        return sum(len(p.vertices) - 2 for p in obj.data.polygons)

    prima = triangoli()
    # riduzione a piccoli passi (meta' alla volta): un taglio unico da 300.000 a 30.000
    # su modelli complicati crea spigoli lunghissimi
    for _ in range(8):
        ora = triangoli()
        if ora <= TRIANGOLI * 1.02:
            break
        mod = obj.modifiers.new('riduzione', 'DECIMATE')
        mod.decimate_type = 'COLLAPSE'
        mod.ratio = max(0.5, TRIANGOLI / ora)
        mod.use_collapse_triangulate = True
        bpy.ops.object.modifier_apply(modifier=mod.name)
        if triangoli() >= ora * 0.98:  # non scende piu'
            break
    dopo = triangoli()

    # controllo: spigoli piu' lunghi del 10% dell'altezza = triangoli a stella
    alto0 = max(obj.dimensions) or 1
    me = obj.data
    lunghi = sum(1 for e in me.edges
                 if (me.vertices[e.vertices[0]].co - me.vertices[e.vertices[1]].co).length > 0.1 * alto0)

    # in piedi: alto ALTEZZA, piedi a terra, centrato
    alto = obj.dimensions.z
    if alto > 0:
        obj.scale = (ALTEZZA / alto,) * 3
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    xs = [v.co.x for v in obj.data.vertices]
    ys = [v.co.y for v in obj.data.vertices]
    zs = [v.co.z for v in obj.data.vertices]
    obj.location = (-(min(xs) + max(xs)) / 2, -(min(ys) + max(ys)) / 2, -min(zs))
    bpy.ops.object.transform_apply(location=True, rotation=False, scale=False)

    # texture piu' piccole, ripacchettate cosi' l'FBX porta quelle nuove
    for img in bpy.data.images:
        if img.size[0] > TEXTURE or img.size[1] > TEXTURE:
            img.scale(min(TEXTURE, img.size[0]), min(TEXTURE, img.size[1]))
        if img.has_data:
            img.pack()

    obj.name = os.path.splitext(os.path.basename(uscita))[0]
    if uscita.lower().endswith('.glb'):
        bpy.ops.export_scene.gltf(filepath=uscita, export_format='GLB', use_selection=False)
    else:
        bpy.ops.export_scene.fbx(
            filepath=uscita, use_selection=False, object_types={'MESH'},
            path_mode='COPY', embed_textures=True,
            axis_forward='-Z', axis_up='Y', apply_unit_scale=True, mesh_smooth_type='FACE',
        )
    kb = os.path.getsize(uscita) // 1024
    avviso = f'  ATTENZIONE: {lunghi} spigoli strani, controllalo su Mixamo' if lunghi > 20 else ''
    return f'{os.path.basename(percorso)}: {prima} -> {dopo} triangoli, alto {ALTEZZA} m, {kb} KB -> {os.path.basename(uscita)}{avviso}'


def main():
    root = cartella_progetto()
    entrata = os.path.join(root, 'modelli-grezzi')
    uscita = os.path.join(root, 'modelli-mixamo')
    os.makedirs(uscita, exist_ok=True)
    solo = [a.lower() for a in sys.argv[sys.argv.index('--') + 1:]] if '--' in sys.argv else []
    file = sorted(f for f in os.listdir(entrata) if f.lower().endswith('.glb'))
    if solo:
        file = [f for f in file if os.path.splitext(f)[0].lower() in solo]
    if not file:
        print('Nessun file .glb in', entrata)
        return
    righe = []
    for f in file:
        nome = os.path.splitext(f)[0]
        nome = nome[:1].upper() + nome[1:]  # bro.glb -> Bro.fbx
        dest = os.path.join(uscita, nome + '.fbx')
        statico = STATICI.get(nome.lower())
        if statico:  # es. il drago: dritto nel gioco
            dest = os.path.join(root, 'public', 'models', statico + '.glb')
        carta = CARTE.get(nome.lower(), nome)
        if not solo and not statico and os.path.isdir(os.path.join(uscita, carta)):
            righe.append(f'{f}: gia\' animato (cartella {carta} in modelli-mixamo), salto')
            continue
        if not solo and os.path.isfile(dest) and os.path.getmtime(dest) > os.path.getmtime(os.path.join(entrata, f)):
            righe.append(f'{f}: gia\' pronto, salto (cancella {os.path.basename(dest)} per rifarlo)')
            continue
        try:
            righe.append(prepara(os.path.join(entrata, f), dest))
        except Exception as e:  # un modello rotto non ferma gli altri
            righe.append(f'{f}: ERRORE {e}')
    print('\n=== Modelli pronti per Mixamo ===')
    print('\n'.join(righe))
    print('Cartella:', uscita)


main()
