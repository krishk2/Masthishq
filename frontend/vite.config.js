/* global process */
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    host: true,
    port: 5173,
    proxy: {
      '/api': {
        target: process.env.BACKEND_URL || 'http://localhost:7860',
        changeOrigin: true,
        secure: false,
      },
      // Uploaded files (e.g. reminder photos) are served by the backend under /static
      '/static': {
        target: process.env.BACKEND_URL || 'http://localhost:7860',
        changeOrigin: true,
        secure: false,
      },
    },
  },
  // Florence-2 runs in a module worker (src/services/florence.worker.js).
  worker: {
    format: 'es',
  },
  build: {
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules')) {
            if (id.includes('three') || id.includes('@react-three')) {
              return 'vendor-three';
            }
            if (id.includes('@tensorflow')) {
              return 'vendor-tfjs';
            }
            if (id.includes('@huggingface') || id.includes('onnxruntime')) {
              return 'vendor-transformers';
            }
            if (id.includes('recharts') || id.includes('d3-')) {
              return 'vendor-charts';
            }
            if (id.includes('framer-motion')) {
              return 'vendor-motion';
            }
            if (id.includes('lucide-react')) {
              return 'vendor-icons';
            }
            if (id.includes('react') || id.includes('react-dom') || id.includes('scheduler')) {
              return 'vendor-react';
            }
          }
        },
      },
    },
  },
})
