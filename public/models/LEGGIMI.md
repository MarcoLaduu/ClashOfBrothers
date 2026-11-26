# Modelli 3D dei personaggi

Ogni personaggio è un file `.glb` in questa cartella, elencato in `modelli.json`.
Un personaggio che non è nell'elenco continua a comparire come forma segnaposto.

## Dalla foto al gioco

1. **Immagine del personaggio**: dalla foto si crea un'immagine in stile gioco, corpo intero,
   in A-pose (braccia leggermente aperte), sfondo grigio chiaro, senza oggetti grandi in mano.
   Le descrizioni pronte sono nel documento di progetto, sezione "Immagini per TRELLIS".
2. **TRELLIS** (PC fisso): immagine → modello 3D `.glb`.
3. **Blender**: apri il `.glb` ed esportalo in **FBX** (Mixamo non accetta il glb).
4. **Mixamo** (mixamo.com, gratis con account Adobe):
   - carica l'FBX, posiziona i marcatori (mento, polsi, gomiti, ginocchia, inguine) e fai l'auto-rig;
   - scarica il personaggio: formato FBX, **With Skin**, salvalo come `personaggio.fbx`;
   - scarica 4 animazioni, formato FBX, **Without Skin**, salvandole come
     `idle.fbx` (fermo), `walk.fbx` (camminata, attiva "In Place"), `attack.fbx`, `death.fbx`.
     Facoltativa: `special.fbx`.
   - metti tutti i file in una cartella, una per personaggio.
5. **Unisci tutto** con lo script (serve Blender installato):
   ```
   blender -b -P strumenti/unisci_mixamo.py -- C:\mixamo\broddoris public/models/Broddoris.glb
   ```
6. **Aggiungi il personaggio** a `modelli.json`:
   ```json
   "Broddoris": { "file": "Broddoris.glb" }
   ```
   Opzioni facoltative: `"scala": 1.2` (più grande), `"rotazione": 180` (se guarda al contrario),
   `"animazioni": { "attack": "NomeAnimazione" }` (se i nomi non vengono riconosciuti da soli).

## Nomi delle carte (chiavi di modelli.json)

Spritzu, Bro, Mc, Broddoris, Ilary, Piripinna, Pavone, Drago, Doc, BrodiJ, Argus, Ste,
MiniGolem (può usare lo stesso file di Spritzu), Draghetto.

## Prova

`test/modello-prova.glb` è un pupazzo finto con le 4 animazioni: copialo qui come
`Broddoris.glb` e aggiungilo a `modelli.json` per vedere come appare un modello nel gioco.
