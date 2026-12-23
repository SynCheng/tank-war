import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@tank-war/shared': path.resolve(__dirname, '../shared/src/index.ts'),
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/react') || id.includes('node_modules/react-dom')) {
            return 'vendor-react';
          }
          if (id.includes('node_modules/lucide-react')) {
            return 'vendor-icons';
          }
          if (
            id.includes('node_modules/motion') ||
            id.includes('node_modules/framer-motion') ||
            id.includes('node_modules/@number-flow/') ||
            id.includes('node_modules/number-flow')
          ) {
            return 'vendor-motion';
          }
          if (
            id.includes('node_modules/@base-ui/') ||
            id.includes('node_modules/sonner') ||
            id.includes('node_modules/input-otp') ||
            id.includes('node_modules/clsx')
          ) {
            return 'vendor-ui';
          }
          if (id.includes('/shared/src/') || id.includes('\\shared\\src\\')) {
            return 'shared-core';
          }
          return undefined;
        },
      },
    },
  },
  server: {
    port: 5173,
    host: true,
    proxy: {
      '/ws': {
        target: 'http://localhost:3001',
        ws: true,
        changeOrigin: true,
      },
      '/api': {
        target: 'http://localhost:3001',
        changeOrigin: true,
      },
    },
  },
});
