import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { resolve } from 'path';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': resolve(__dirname, 'src'),
    },
  },
  build: {
    outDir: '../src/admin/static',
    emptyOutDir: true,
  },
  base: '/admin/',
  server: {
    proxy: {
      '/admin/api': 'http://localhost:3001',
    },
  },
});
