import { defineConfig } from 'vite';

// base './' cosi' la build funziona anche su GitHub Pages e dentro l'app Android (Capacitor)
export default defineConfig({
  base: './',
  server: { host: false, port: 5173 },
});
