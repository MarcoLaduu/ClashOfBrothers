# Clash Of Brothers

Gioco 3D di carte e torri, stile arena, con i nostri amici come personaggi.
Personaggi ed edifici sono modelli 3D animati (TRELLIS + Mixamo); senza i modelli il gioco usa forme semplici.

## Avvio

```
npm install
npm run dev
```

Poi apri l'indirizzo che compare (di solito http://localhost:5173).
Per provarlo dal telefono sulla stessa rete Wi-Fi: `npm run dev:rete` e apri l'indirizzo "Network".

## Installare sul telefono

Il gioco e' una web app: dal link pubblicato si aggiunge alla schermata Home e si apre a schermo intero
con la sua icona, come un'app (niente APK).
- **Android (Chrome)**: menu → tasto "📲 Installa sul telefono" (o menu del browser → Installa app).
- **iPhone (Safari)**: Condividi → "Aggiungi alla schermata Home" (il tasto nel menu lo spiega).

Funziona solo dal sito pubblicato (https), non da `localhost`. File: `public/manifest.webmanifest`,
`public/sw.js` (copia locale dei file per aprire piu' in fretta, aggiornata in sottofondo), `public/icons/`.

## Immagini degli amici (non sono su GitHub)

Le facce degli amici restano solo sul PC: il `.gitignore` esclude `immagini-personaggi/`, i ritratti
delle carte in `public/cards/` (tranne le immagini degli incantesimi, `spell-*.jpg`) e i modelli 3D in
`public/models/`. Chi scarica il progetto da GitHub vede le carte senza foto finche' non le aggiunge.

## Come si gioca

- Tocca una carta, poi tocca l'arena per schierarla (oppure trascinala sull'arena).
- Truppe ed edifici solo nella tua meta' (la zona rossa e' vietata); incantesimi e pozioni ovunque.
- 3 minuti, elisir doppio nell'ultimo minuto, poi supplementari.

## Struttura

- `src/game/cards.js` – tutte le statistiche delle carte (qui si bilancia il gioco)
- `src/game/engine.js` – regole e simulazione (nessuna grafica)
- `src/game/ai.js` – giocatore automatico dell'allenamento
- `src/render/` – grafica 3D con Three.js
- `src/main.js` – menu, mazzo, comandi e ciclo di gioco
- `src/net/net.js` – partite online (1v1 e 2v2) sincronizzate
- `src/account/` – account Google, coppe e Ranked (Supabase)
- `src/audio/` – effetti sonori (generati nel codice) e musica (`public/music/`)
- `test/sim-test.mjs` – fa giocare il computer contro se stesso: `npm run test:sim`

## Modelli 3D

I modelli stanno in `public/models/` (non su GitHub) e sono elencati in `modelli.json`.
Procedimento completo e opzioni in `public/models/LEGGIMI.md`. Script per Blender in `strumenti/`:
`prepara_per_mixamo.py` (da TRELLIS a Mixamo) e `unisci_mixamo.py` (da Mixamo al gioco).

## Partite online su invito (1v1 e 2v2)

Menu → "Sfida gli amici": si crea una stanza **1 contro 1** o **2 contro 2** e si manda il link
(o il codice ARENA-XXXX); gli altri lo aprono ed entrano. Nel 2v2 servono 4 persone: chi ha creato
la stanza sceglie il compagno ("Cambia compagno") e preme "Inizia". Ognuno ha mazzo, mano ed elisir suoi.

I telefoni si collegano direttamente (PeerJS); nel 2v2 gli ospiti sono collegati a chi ha creato la
stanza, che inoltra i messaggi a tutti. Per reti diverse si usa il server TURN di Metered, con le
stesse credenziali del picchiaduro (`src/net/turn.js`).
Tutti i telefoni simulano la stessa partita e si scambiano solo le carte giocate, con circa 0,4 s
di anticipo (0,55 s nel 2v2). `npm run test:online` prova 1v1 e 2v2 senza rete.

## Ranked (coppe, amici, classifica)

Menu → "Ranked": accesso con Google, "Cerca partita" (coda automatica) oppure "Sfida" un amico
online. Si vince +30 coppe, si perde -20 (mai sotto zero), il pareggio non cambia nulla.
Le coppe valgono solo nell'1v1. Chi abbandona una ranked perde.

Usa **lo stesso progetto Supabase del picchiaduro**: account Google, nome e amici sono in comune,
mentre coppe, coda, inviti e partite dell'Arena stanno in tabelle separate (`arena_*`).

Configurazione (una volta sola):
1. Supabase → **SQL Editor** → New query → incolla tutto `supabase/arena-schema.sql` → **Run**
   (va dopo lo `schema.sql` del picchiaduro, che c'e' gia'). Si puo' rieseguire senza perdere dati.
2. `src/account/supabase-config.js` contiene URL e chiave publishable del progetto (copiati dal picchiaduro).
3. Quando il gioco sara' pubblicato, aggiungere il suo indirizzo in Supabase →
   **Authentication → URL Configuration → Redirect URLs** (per le prove in locale c'e' gia'
   `http://localhost:5173/`).

## Pubblicare

I modelli e le foto non sono su GitHub, quindi il sito si pubblica dal PC, su Cloudflare Pages:

```
npm run deploy
```

Fa la build e carica `dist` nel progetto Cloudflare `clash-of-brothers`. La prima volta si apre il
browser per accedere a Cloudflare e chiede di creare il progetto. Dopo ogni modifica si rilancia.
