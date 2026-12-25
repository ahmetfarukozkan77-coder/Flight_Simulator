import { defineConfig } from 'vite';
// Modeller, sesler ve veriler ../oyun klasöründen alınır; çıktı kaynak/dist klasörüne yazılır.
export default defineConfig({ base: './', publicDir: '../oyun', build: { target: 'es2022', chunkSizeWarningLimit: 4000, assetsInlineLimit: 0 } });
