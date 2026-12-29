import { defineConfig } from 'vite';

export default defineConfig({
  base: '/Highway-rider-3d/',
  server: {
    port: 5173,
    host: true
  },
  build: {
    target: 'es2022',
    sourcemap: false
  }
});
