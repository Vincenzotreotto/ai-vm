import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Strip the `crossorigin` attribute Vite puts on built <script>/<link> tags.
// The site is served same-origin (GitHub Pages), so it's unnecessary, and some
// embedded webviews mishandle crossorigin module scripts.
const stripCrossorigin = {
  name: 'strip-crossorigin',
  transformIndexHtml(html) {
    return html.replace(/\s+crossorigin\b/g, '')
  },
}

// Dev serves at "/"; production build is served from the GitHub Pages
// project path "/ai-vm/". Public-asset URLs in index.html use %BASE_URL%
// and the manifest uses relative paths, so both environments resolve correctly.
export default defineConfig(({ command }) => ({
  plugins: [react(), stripCrossorigin],
  base: command === 'build' ? '/ai-vm/' : '/',
  server: { port: 5173 },
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          react: ['react', 'react-dom'],
          motion: ['framer-motion'],
          markdown: ['react-markdown', 'remark-gfm'],
        },
      },
    },
  },
}))
