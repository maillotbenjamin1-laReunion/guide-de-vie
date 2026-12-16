import { expect, test } from '@playwright/test'

// Test de fumée de l'outillage e2e (étape 1). Les tests d'acceptation sont écrits par le testeur.
test("l'Accueil s'ouvre, une idée notée survit au rechargement", async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1, name: 'Guide de vie' })).toBeVisible()
  const champ = page.getByRole('textbox', { name: 'Noter une idée ou une question' })
  await champ.fill('Idée de fumée')
  await champ.press('Enter')
  await expect(page.getByText('Idées à trier (1)')).toBeVisible()
  await page.reload()
  await expect(page.getByText('Idées à trier (1)')).toBeVisible()
  // Pas de défilement horizontal.
  const debordement = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(debordement).toBeLessThanOrEqual(0)
})
