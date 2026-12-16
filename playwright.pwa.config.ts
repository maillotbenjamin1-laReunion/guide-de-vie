import { defineConfig, devices } from '@playwright/test'

/**
 * Tests e2e de la PWA sur le BUILD DE PRODUCTION servi en preview sous /guide-de-vie/
 * (comme GitHub Pages) : service worker, hors connexion, manifeste, icônes, CSP, mise à jour v1 → v2.
 * `global-setup.ts` construit la v1 (le code actuel) et la v2 (copie avec un titre différent) dans un dossier temporaire.
 * Un petit serveur statique (port libre, sous /guide-de-vie/) est lancé par worker.
 * Lancer : `npm run test:e2e:pwa` (le serveur de dev de `npm run dev` n'est pas utilisé).
 */
export default defineConfig({
  testDir: './tests/pwa',
  globalSetup: './tests/pwa/global-setup.ts',
  fullyParallel: false,
  workers: 2,
  retries: 0,
  reporter: process.env.CI ? 'github' : 'list',
  timeout: 90_000,
  use: { locale: 'fr-FR', trace: 'retain-on-failure' },
  projects: [
    { name: 'iphone-webkit', use: { ...devices['iPhone 15'] } },
    { name: 'android-chromium', use: { ...devices['Pixel 7'] } },
  ],
})
