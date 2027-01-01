import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Use relative base path so the built dist/ works seamlessly on both
// GitHub Pages project sites (/<repo>/) and user/org root sites (/).
export default defineConfig({
  base: './',
  plugins: [react()],
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks: {
          vendor: ['react', 'react-dom', 'lucide-react'],
          media: ['exifr', 'jszip'],
        },
      },
    },
  },
});
