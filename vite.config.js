import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: { proxy: { '/api': 'http://localhost:3080' } },
  build: { outDir: 'dist', chunkSizeWarningLimit: 1000 },
});
