# Unisce un personaggio Mixamo e le sue animazioni in un unico file .glb per il gioco.
#
# Cartella di partenza (scaricata da Mixamo, formato FBX):
#   personaggio.fbx   -> il personaggio con lo scheletro ("With Skin", va bene in T-pose)
#   idle.fbx          -> animazione da fermo     ("Without Skin")
#   walk.fbx          -> camminata               ("Without Skin")
#   attack.fbx        -> attacco                 ("Without Skin")
#   death.fbx         -> morte                   ("Without Skin")
#   special.fbx       -> facoltativa (es. la coda del Pavone, la raffica di Bro)
#
# Uso (dal terminale, con Blender installato):
#   blender -b -P strumenti/unisci_mixamo.py -- <cartella> public/models/<Carta>.glb
# Esempio:
#   blender -b -P strumenti/unisci_mixamo.py -- C:\mixamo\broddoris public/models/Broddoris.glb
#
# Poi aggiungi il personaggio in public/models/modelli.json:
#   "Broddoris": { "file": "Broddoris.glb" }

import os
import sys

import bpy

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
if len(argv) < 2:
    raise SystemExit("Uso: blender -b -P unisci_mixamo.py -- <cartella> <uscita.glb>")
folder, out = argv[0], argv[1]

bpy.ops.wm.read_factory_settings(use_empty=True)

files = sorted(f for f in os.listdir(folder) if f.lower().endswith(".fbx"))
if not files:
    raise SystemExit("Nessun file .fbx nella cartella " + folder)
base = next((f for f in files if f.lower().startswith("personaggio")), files[0])

# 1) personaggio con la mesh
bpy.ops.import_scene.fbx(filepath=os.path.join(folder, base), automatic_bone_orientation=False)
armature = next((o for o in bpy.context.scene.objects if o.type == "ARMATURE"), None)
if armature is None:
    raise SystemExit("Nel file " + base + " non c'e' uno scheletro: va rifatto il rig su Mixamo")
if armature.animation_data and armature.animation_data.action:
    armature.animation_data.action.name = "tpose"
    armature.animation_data.action.use_fake_user = False

# 2) ogni animazione: importa, rinomina l'azione col nome del file, butta via lo scheletro in piu'
for f in files:
    if f == base:
        continue
    name = os.path.splitext(f)[0].lower()
    before = set(bpy.data.objects)
    bpy.ops.import_scene.fbx(filepath=os.path.join(folder, f), automatic_bone_orientation=False)
    new_objects = [o for o in bpy.data.objects if o not in before]
    found = False
    for o in new_objects:
        if o.type == "ARMATURE" and o.animation_data and o.animation_data.action:
            act = o.animation_data.action
            act.name = name
            act.use_fake_user = True
            found = True
    for o in new_objects:
        bpy.data.objects.remove(o, do_unlink=True)
    print(("Animazione aggiunta: " if found else "ATTENZIONE, nessuna animazione in: ") + f)

# 3) assegna le azioni allo scheletro principale e togli la T-pose
if not armature.animation_data:
    armature.animation_data_create()
armature.animation_data.action = None
for act in list(bpy.data.actions):
    if act.name == "tpose":
        bpy.data.actions.remove(act)
        continue
    track = armature.animation_data.nla_tracks.new()
    track.name = act.name
    track.strips.new(act.name, int(act.frame_range[0]), act)

# 4) esporta in glb con tutte le animazioni
os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
try:
    bpy.ops.export_scene.gltf(filepath=out, export_format="GLB", export_animations=True, export_animation_mode="NLA_TRACKS")
except TypeError:
    # versioni di Blender piu' vecchie
    bpy.ops.export_scene.gltf(filepath=out, export_format="GLB", export_animations=True, export_nla_strips=True)
print("Fatto:", out)
