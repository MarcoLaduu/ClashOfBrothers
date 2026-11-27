# Modelli 3D

Ogni modello è un file `.glb` in questa cartella, elencato in `modelli.json` con il nome della carta.
Se un modello manca (per esempio dopo aver scaricato il progetto da GitHub, dove i `.glb` non ci sono)
il gioco usa le forme semplici di riserva.

## Personaggi: dalla foto al gioco

1. **Immagine** in stile gioco, corpo intero, braccia leggermente aperte, sfondo pulito.
2. **TRELLIS** (PC fisso): immagine → `.glb`, da salvare in `modelli-grezzi/` col nome del personaggio
   (es. `bro.glb`).
3. **Blender → `strumenti/prepara_per_mixamo.py`** (scheda Scripting → Apri → Esegui): riduce i modelli
   a 60.000 triangoli, li mette alti 1,8 m e crea gli FBX in `modelli-mixamo/`.
   Salta i personaggi che hanno già la loro cartella in `modelli-mixamo/`.
4. **Mixamo**: carica l'FBX, marcatori (mento, polsi, gomiti, ginocchia, inguine), scheletro "No Fingers".
   In `modelli-mixamo/<Carta>/` vanno:
   - `personaggio.fbx` → un'animazione scaricata **With Skin**;
   - `idle.fbx`, `walk.fbx` ("In Place"), `attack.fbx`, `death.fbx` → **Without Skin**;
   - facoltativa `special.fbx` (es. la provocazione del Pavone).
5. **Blender → `strumenti/unisci_mixamo.py`**: per ogni cartella crea `public/models/<Carta>.glb`
   e aggiorna `modelli.json`. Ricalca le animazioni sullo scheletro del personaggio (le animazioni
   "Without Skin" partono da un'altra posa: senza questo le braccia si incrociano).
   Il riepilogo finisce anche in `strumenti/ultimo_unisci.log`.

## Oggetti fermi (niente Mixamo)

Drago di Drrago, Trincea, Nido e Bilanciere: si salvano in `modelli-grezzi/` come
`dragocavalcatura.glb`, `trincea.glb`, `nido.glb`, `bilanciere.glb` e `prepara_per_mixamo.py`
li mette direttamente qui (elenco `STATICI` nello script).

## Opzioni in modelli.json

- `"scala": 1.2` – più grande o più piccolo
- `"rotazione": 90` – gradi in più (il verso dei personaggi si raddrizza da solo dalle spalle)
- `"altezza": 0.9` – altezza in campo, per edifici e oggetti (predefinito 1,7 = una persona)
- `"animazioni": { "attack": "NomeAnimazione" }` – se i nomi non vengono riconosciuti
- `"ruvidita": 0.85` – quanto è opaco il materiale
- Cavaliere (Drago): `"cavalcatura": "DragoCavalcatura"`, `"altezzaCavalcatura"`, `"altezzaCavaliere"`,
  `"sella"` (altezza della sella, in proporzione), `"sellaAvanti"` (spostamento verso la testa)

MiniGolem e Draghetto riusano i file di Spritzu e del drago, più piccoli.
