import { defineConfig, devices } from '@playwright/test'

/**
 * Tests de bout en bout, viewport téléphone d'abord :
 * - iphone-webkit : moteur de Safari (le plus proche d'iOS sous Linux)
 * - android-chromium
 * Le serveur de dev est lancé automatiquement (ou réutilisé s'il tourne déjà, hors CI).
 */
export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: 'http://localhost:5173',
    locale: 'fr-FR',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'iphone-webkit', use: { ...devices['iPhone 15'] } },
    { name: 'android-chromium', use: { ...devices['Pixel 7'] } },
  ],
  webServer: {
    command: 'npm run dev',
    url: 'http://localhost:5173',
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
})
