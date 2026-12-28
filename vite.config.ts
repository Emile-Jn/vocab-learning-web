import { cloudflare } from '@cloudflare/vite-plugin';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), cloudflare()],
  // Tiny font files would otherwise become data: URLs, which the security policy blocks.
  build: { assetsInlineLimit: 0 },
  // Same address as the old app, so its saved browser data can be imported.
  // It also has to match the callback address registered with Google and GitHub.
  server: { port: 5173, strictPort: true },
});
