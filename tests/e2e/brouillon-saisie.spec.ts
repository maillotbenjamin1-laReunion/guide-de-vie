import { expect, test, type Page } from '@playwright/test'

/**
 * Correctif de l'étape 9 : le brouillon de la saisie express est effacé tout de suite après l'ajout
 * (et non dans un effet exécuté plus tard) : un rechargement immédiat ne fait pas revenir l'idée déjà ajoutée.
 */

const CLE = 'guide-de-vie:brouillon-saisie'
const champ = (page: Page) => page.getByRole('textbox', { name: 'Noter une idée ou une question' })

async function ouvrir(page: Page) {
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1, name: 'Guide de vie' })).toBeVisible()
}

test.describe('Brouillon effacé sans attendre (saisie express)', () => {
  test('au moment où « Ajoutée » s\'affiche, le brouillon est déjà vide dans sessionStorage', async ({ page }) => {
    await ouvrir(page)
    // Observe le DOM : dès que le message apparaît (même commit que le champ vidé), relève le brouillon,
    // avant que l'effet de la saisie ait pu le réécrire.
    await page.evaluate((cle) => {
      const w = window as unknown as { __brouillonALAjout?: string | null }
      w.__brouillonALAjout = 'pas vu'
      new MutationObserver((_m, obs) => {
        if (document.body.innerText.includes('Ajoutée dans')) {
          w.__brouillonALAjout = sessionStorage.getItem(cle)
          obs.disconnect()
        }
      }).observe(document.body, { childList: true, subtree: true, characterData: true })
    }, CLE)
    await champ(page).fill('Idée ajoutée puis rechargée')
    expect(await page.evaluate((c) => sessionStorage.getItem(c), CLE)).toBe('Idée ajoutée puis rechargée')
    await champ(page).press('Enter')
    await expect(page.getByText('Ajoutée dans « Idées à trier »').first()).toBeVisible()
    const valeur = await page.evaluate(() => (window as unknown as { __brouillonALAjout?: string | null }).__brouillonALAjout)
    expect(valeur === null || valeur === '').toBe(true)
  })

  test('ajout puis rechargement immédiat (répété) : l\'idée ne revient jamais dans le champ et n\'est pas ajoutée deux fois', async ({ page }) => {
    await ouvrir(page)
    for (let i = 1; i <= 5; i++) {
      await champ(page).fill(`Idée rapide ${i}`)
      await champ(page).press('Enter')
      // Rechargement dès que l'enregistrement est visible, sans laisser les effets s'exécuter.
      await expect(page.getByText(`Idées à trier (${i})`)).toBeVisible()
      await page.reload()
      await expect(champ(page)).toHaveValue('')
      await expect(page.getByText(`Idées à trier (${i})`)).toBeVisible()
    }
  })

  test('rechargement dans la même tâche que la validation : champ vide au retour', async ({ page }) => {
    await ouvrir(page)
    await champ(page).fill('Idée éphémère')
    await page.evaluate(() => {
      // Dès que le toast d'ajout paraît, on recharge sans attendre.
      new MutationObserver((_m, obs) => {
        if (document.body.innerText.includes('Ajoutée dans')) {
          obs.disconnect()
          location.reload()
        }
      }).observe(document.body, { childList: true, subtree: true, characterData: true })
    })
    await champ(page).press('Enter')
    await page.waitForLoadState('load')
    await expect(page.getByRole('heading', { level: 1, name: 'Guide de vie' })).toBeVisible()
    await expect(champ(page)).toHaveValue('')
    await expect(page.getByText('Idées à trier (1)')).toBeVisible()
  })
})
