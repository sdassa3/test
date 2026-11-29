import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { cloudflare } from '@cloudflare/vite-plugin'

export default defineConfig({
  // The Cloudflare plugin reads the Worker entry from wrangler.jsonc's `main`
  // and serves /api/* through it in both `vite dev` and `vite build`.
  plugins: [react(), cloudflare()],
  build: {
    // Cloudflare Pages/Workers static output.
    outDir: 'dist',
    emptyOutDir: true,
  },
})
