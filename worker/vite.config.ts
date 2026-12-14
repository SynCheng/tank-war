import { defineConfig } from 'vite';
import { cloudflare } from '@cloudflare/vite-plugin';
import path from 'path';

export default defineConfig({
  plugins: [cloudflare()],
  publicDir: path.resolve(__dirname, '../client/dist'),
  resolve: {
    alias: {
      '@tank-war/shared': path.resolve(__dirname, '../shared/src/index.ts'),
    },
  },
});
