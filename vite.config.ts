import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  base: './',
  server: {
    // The capture service (npm run capture) holds the Riot key and runs ffmpeg; the page only talks to it.
    proxy: { '/api': { target: 'http://127.0.0.1:5174', changeOrigin: true } },
  },
});
