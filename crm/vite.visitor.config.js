import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vite';

/**
 * Ziyaretçi galerisi için CRM 3D bina modelini tek ES modülü olarak derler:
 *   npm --prefix crm run build:visitor   →   ../js/galeri-crm-maket.js
 */
export default defineConfig({
  publicDir: false,
  build: {
    outDir: fileURLToPath(new URL('../js', import.meta.url)),
    emptyOutDir: false,
    copyPublicDir: false,
    lib: {
      entry: fileURLToPath(new URL('./src/visitor-maket.js', import.meta.url)),
      formats: ['es'],
      fileName: () => 'galeri-crm-maket.js',
    },
  },
});
