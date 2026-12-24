import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  // While working on screens, send game traffic to the local server (npm run dev -w server).
  server: { proxy: { '/api': { target: 'http://localhost:8787', ws: true } } },
});
