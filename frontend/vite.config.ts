import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      {
        // Lets the service worker keep the whole app for offline use.
        name: 'offline-file-list',
        apply: 'build' as const,
        closeBundle() {
          const files = fs.readdirSync('dist/assets').map((f) => `assets/${f}`);
          fs.writeFileSync('dist/sw.js', `self.BUILD_FILES = ${JSON.stringify(files)};\n${fs.readFileSync('public/sw.js', 'utf8')}`);
        },
      },
    ],
    base: process.env.VITE_BASE || '/',
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify - file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
    },
  };
});
