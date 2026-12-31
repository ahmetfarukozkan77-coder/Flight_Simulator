import { defineConfig } from 'vite';
// Modeller, sesler ve veriler ../oyun klasöründen alınır; çıktı kaynak/dist klasörüne yazılır.
// npm run dev: harita, yükseklik ve hava verisi server.mjs üzerinden gelir (ayrı pencerede: node ../server.mjs)
const proxy = Object.fromEntries(['/api', '/tiles'].map((k) => [k, `http://127.0.0.1:${process.env.PORT || 5180}`]));
export default defineConfig({ base: './', server: { proxy }, publicDir: '../oyun', build: { target: 'es2022', chunkSizeWarningLimit: 4000, assetsInlineLimit: 0 } });
