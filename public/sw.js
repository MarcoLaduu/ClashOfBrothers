// Service worker dell'Arena: rende il gioco installabile e lo fa aprire piu' in fretta.
// - pagina principale: prima dalla rete (cosi' gli aggiornamenti arrivano subito), se manca la rete dalla copia salvata
// - file del gioco (script, immagini, musica, icone): subito dalla copia salvata, aggiornata in sottofondo
// Le partite online e il Ranked hanno comunque bisogno della rete.
const CACHE = 'arena-amici-v1';

self.addEventListener('install', (e) => { self.skipWaiting(); });
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return; // Supabase, PeerJS, TURN: sempre dalla rete
  if (req.headers.has('range')) return; // la musica in streaming la gestisce il browser
  if (req.mode === 'navigate') {
    e.respondWith((async () => {
      try {
        const res = await fetch(req);
        const c = await caches.open(CACHE);
        c.put('./', res.clone());
        return res;
      } catch {
        return (await caches.match('./')) || Response.error();
      }
    })());
    return;
  }
  // si usa subito la copia salvata (veloce) e intanto si scarica quella nuova per la prossima volta
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    const hit = await c.match(req);
    const fresh = fetch(req).then((res) => { if (res.ok && res.type === 'basic') c.put(req, res.clone()); return res; });
    if (hit) { e.waitUntil(fresh.catch(() => {})); return hit; }
    return fresh;
  })());
});
