import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.STUDIO_PORT || process.env.PORT || 4200);

export default defineConfig({
  root: path.resolve(__dirname, 'web'),
  publicDir: path.resolve(__dirname, '..', 'remotion-studio', 'public'),
  plugins: [react()],
  resolve: {
    dedupe: ['react', 'react-dom', 'remotion', 'three', '@react-three/fiber', '@remotion/three'],
  },
  server: {
    port: 5174,
    host: '127.0.0.1',
    fs: {
      allow: [path.resolve(__dirname, '..')],
    },
    proxy: {
      '/api': {
        target: `http://127.0.0.1:${port}`,
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: path.resolve(__dirname, 'dist', 'web'),
    emptyOutDir: true,
  },
});
