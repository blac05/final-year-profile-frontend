import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // Development only: forward /api calls to the backend so no CORS setup is needed locally.
  server: { port: 5173, proxy: { '/api': 'http://localhost:3000' } },
});
