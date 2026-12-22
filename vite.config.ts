/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import { CSP, normaliserBase, versionDepuis } from './src/config/build.ts'

// `base` : `/` en dev, `/guide-de-vie/` en CI pour GitHub Pages (BASE_PATH).
const base = normaliserBase(process.env.BASE_PATH)

/** CSP en `<meta>`, seulement dans le build (le serveur de dev a besoin de scripts en ligne). */
const csp = (): Plugin => ({
  name: 'guide-de-vie:csp',
  apply: 'build',
  transformIndexHtml: () => [
    { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP }, injectTo: 'head-prepend' },
  ],
})

export default defineConfig({
  base,
  // Version envoyée avec « Envoyer un retour » (CA-80) : commit court en CI, `dev` en local.
  define: { __VERSION__: JSON.stringify(versionDepuis(process.env.GITHUB_SHA)) },
  plugins: [
    react(),
    csp(),
    // Service worker (Workbox) : appli hors connexion + bandeau « Mettre à jour » (src/features/maj/).
    // Jamais en dev ni dans Vitest. Le manifeste est `public/manifest.webmanifest` (URL relatives : marche sous tout `base`).
    !process.env.VITEST &&
      VitePWA({
        registerType: 'prompt', // la nouvelle version attend le geste de B (CA-53)
        injectRegister: false, // enregistrement dans src/features/maj/enregistrer.ts
        manifest: false,
        devOptions: { enabled: false },
        workbox: {
          globPatterns: ['**/*.{js,css,html,svg,png,webmanifest}'],
          navigateFallback: 'index.html', // routage par hash : une seule page
          cleanupOutdatedCaches: true, // ne supprime que les anciens caches Workbox (jamais IndexedDB)
          clientsClaim: false,
          skipWaiting: false,
        },
      }),
  ],
  server: {
    host: true, // écoute sur le réseau local → http://<ip>:5173 sur l'iPhone
    port: 5173,
    strictPort: true,
  },
  preview: {
    host: true,
    port: 4173,
    strictPort: true,
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
    restoreMocks: true,
  },
})
