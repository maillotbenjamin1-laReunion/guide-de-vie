import { expect, test, type Page } from '@playwright/test'

/**
 * Fonctionnalité 3, étape T4 : ajouter / retirer un tag depuis l'écran Question (CA-61 à CA-65, Design DT5, DT6,
 * DT10). Chaque test a un contexte neuf (base vide, seed de 14 grandes questions).
 */

const MACHINE = 'seed-machine'
const CONSCIENCE = 'seed-conscience'

/* ------------------------------------------------------------------ outils */

async function ouvrirQuestion(page: Page, id = 'seed-vie') {
  await page.goto(`/#/q/${id}`)
  await expect(page.locator('#titre-ecran')).toBeVisible()
}

const plusTag = (page: Page) => page.getByRole('button', { name: 'Ajouter ou retirer un tag' })
const feuille = (page: Page) => page.getByRole('dialog', { name: 'Tags' })
const champ = (page: Page) => feuille(page).getByRole('combobox', { name: 'Ajouter un tag' })
const etat = (page: Page) => feuille(page).locator('p.ft-etat[role="status"]')
const sp = (t: string) => t.replace(/[  ]/g, ' ').replace(/\s+/g, ' ').trim()

async function ouvrirFeuille(page: Page) {
  await plusTag(page).click()
  await expect(champ(page)).toBeFocused()
}

async function nomsOptions(page: Page) {
  return (await feuille(page).getByRole('option').evaluateAll((els) => els.map((e) => e.querySelector('.ft-nom')?.textContent ?? ''))).map(sp)
}

/** Ajoute un tag par le champ + Entrée, et attend la confirmation. */
async function ajouterParEntree(page: Page, texte: string, attendu = texte) {
  await champ(page).fill(texte)
  await champ(page).press('Enter')
  await expect(etat(page)).toHaveText(`« ${attendu} » ajouté.`)
}

async function debordement(page: Page) {
  return page.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - window.innerWidth)
}

/** Éléments interactifs visibles (hors zones inertes) de moins de 44×44 px. */
async function tropPetits(page: Page) {
  return page.evaluate(() => {
    const out: string[] = []
    for (const el of document.querySelectorAll<HTMLElement>('button, a[href], input, textarea, [role="option"]')) {
      if (el.closest('[inert]')) continue
      const r = el.getBoundingClientRect()
      const min = el.getAttribute('role') === 'option' ? 47.5 : 43.5
      if (r.width && r.height && (r.width < 43.5 || r.height < min))
        out.push(`${(el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 40)} ${Math.round(r.width)}x${Math.round(r.height)}`)
    }
    return out
  })
}

/* ------------------------------------------------------------------ tests */

test.describe('Tags depuis l’écran Question (CA-61 à CA-65)', () => {
  test('taguer 3 questions, puis « SANTE » : l’existant est proposé en premier, sans « Créer » (essai du plan T4)', async ({ page }) => {
    await ouvrirQuestion(page)
    // CA-61 : sans tag, seul « + Tag », juste sous le titre.
    const puces = page.getByRole('list', { name: 'Tags de cette question' })
    await expect(puces.getByRole('listitem')).toHaveCount(1)
    const yTitre = (await page.locator('#titre-ecran').boundingBox())!
    const yPuces = (await puces.boundingBox())!
    expect(yPuces.y).toBeGreaterThanOrEqual(yTitre.y + yTitre.height - 1)
    await expect(plusTag(page)).toHaveAttribute('aria-haspopup', 'dialog')

    await ouvrirFeuille(page)
    await expect(feuille(page)).toContainText('Un tag regroupe des questions de toutes les branches')
    await ajouterParEntree(page, 'Santé')
    await expect(champ(page)).toHaveValue('')
    await expect(champ(page)).toBeFocused()
    await ajouterParEntree(page, '#Couple', 'Couple')
    // Le texte de « Créer » est le nom déjà nettoyé.
    await expect(feuille(page).getByRole('region', { name: 'Sur cette question (2)' })).toBeVisible()
    await feuille(page).getByRole('button', { name: 'Terminé' }).click()
    await expect(feuille(page)).toHaveCount(0)
    await expect(plusTag(page)).toBeFocused()
    expect((await puces.getByRole('listitem').allTextContents()).map(sp)).toEqual(['Tag : Couple', 'Tag : Santé', '+ Tag'])
    await expect(puces.getByText('Santé')).toBeVisible()

    for (const id of [MACHINE, CONSCIENCE]) {
      await ouvrirQuestion(page, id)
      await ouvrirFeuille(page)
      // Champ vide : « Souvent utilisés », un toucher ajoute.
      const souvent = feuille(page).getByRole('region', { name: 'Souvent utilisés' })
      await expect(souvent.getByRole('button')).toHaveCount(2)
      await champ(page).fill('SANTE')
      await expect(champ(page)).toHaveAttribute('aria-expanded', 'true')
      expect(await nomsOptions(page)).toEqual(['Santé'])
      await expect(feuille(page).getByRole('option', { name: /^Créer/ })).toHaveCount(0)
      await expect(feuille(page).getByRole('option').first()).toContainText(id === MACHINE ? '1 question' : '2 questions')
      await champ(page).press('Enter')
      await expect(etat(page)).toHaveText('« Santé » ajouté.')
      await page.keyboard.press('Escape')
      await expect(feuille(page)).toHaveCount(0)
    }
    await ouvrirQuestion(page)
    await ouvrirFeuille(page)
    await champ(page).fill('  santé ')
    await expect(etat(page)).toHaveText('« Santé » est déjà sur cette question.')
    await expect(feuille(page).getByRole('listbox')).toHaveCount(0)
    await expect(champ(page)).toHaveAttribute('aria-expanded', 'false')
  })

  test('CA-63 (I2) : « emotion » + Entrée ne crée rien quand « émotions » est proposé ; « Créer » est en dernier', async ({ page }) => {
    await ouvrirQuestion(page, MACHINE)
    await ouvrirFeuille(page)
    await ajouterParEntree(page, 'émotions')
    await page.keyboard.press('Escape')
    await ouvrirQuestion(page)
    await ouvrirFeuille(page)
    await champ(page).fill('emotion')
    expect(await nomsOptions(page)).toEqual(['émotions', '+ Créer « emotion »'])
    await champ(page).press('Enter')
    await expect(etat(page)).toHaveText('Choisis un tag proposé ou « Créer « emotion » ».')
    await expect(champ(page)).toHaveValue('emotion')
    await expect(feuille(page).getByRole('region', { name: 'Sur cette question (0)' })).toBeVisible()
    // Clavier d'ordinateur : ↓ puis Entrée = option active.
    await champ(page).press('ArrowDown')
    const premiere = feuille(page).getByRole('option').first()
    await expect(premiere).toHaveAttribute('aria-selected', 'true')
    await expect(champ(page)).toHaveAttribute('aria-activedescendant', (await premiere.getAttribute('id'))!)
    await champ(page).press('Enter')
    await expect(etat(page)).toHaveText('« émotions » ajouté.')
  })

  test('retirer (CA-64) : focus sur le « Retirer » suivant puis le champ ; le tag reste proposé ailleurs', async ({ page }) => {
    await ouvrirQuestion(page)
    await ouvrirFeuille(page)
    await ajouterParEntree(page, 'Amour')
    await ajouterParEntree(page, 'Corps')
    await feuille(page).getByRole('button', { name: 'Retirer « Amour »' }).click()
    await expect(etat(page)).toHaveText('« Amour » retiré.')
    await expect(feuille(page).getByRole('button', { name: 'Retirer « Corps »' })).toBeFocused()
    await feuille(page).getByRole('button', { name: 'Retirer « Corps »' }).click()
    await expect(champ(page)).toBeFocused()
    await expect(feuille(page)).toContainText("Aucun tag pour l'instant.")
    await feuille(page).getByRole('button', { name: 'Terminé' }).click()
    await expect(page.getByRole('list', { name: 'Tags de cette question' }).getByRole('listitem')).toHaveCount(1)
    await ouvrirQuestion(page, MACHINE)
    await ouvrirFeuille(page)
    await champ(page).fill('amo')
    expect(await nomsOptions(page)).toEqual(['Amour', '+ Créer « amo »'])
    await expect(feuille(page).getByRole('option').first()).toContainText('aucune question')
  })

  test('320×568 : rien ne déborde, cibles ≥ 44 px (options ≥ 48), puce de 40 caractères sur 2 lignes ; ordre fixe champ → état → suggestions → sur cette question', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 })
    await ouvrirQuestion(page)
    await ouvrirFeuille(page)
    const long = 'Une très longue étiquette de quarante car'.slice(0, 40)
    await ajouterParEntree(page, long)
    await ajouterParEntree(page, 'Sens')
    await champ(page).fill('s')
    await expect(feuille(page).getByRole('listbox')).toBeVisible()
    expect(await debordement(page)).toBeLessThanOrEqual(0)
    expect(await tropPetits(page)).toEqual([])
    const y = async (l: ReturnType<Page['locator']>) => (await l.boundingBox())!.y
    const yChamp = await y(champ(page))
    const yListe = await y(feuille(page).getByRole('listbox'))
    const ySur = await y(feuille(page).getByRole('region', { name: /^Sur cette question/ }))
    expect(yChamp).toBeLessThan(yListe)
    expect(yListe).toBeLessThan(ySur)
    await feuille(page).getByRole('button', { name: 'Terminé' }).click()
    const puce = page.locator('.puces-tags .puce-tag', { hasText: 'Une très longue' })
    const b = (await puce.boundingBox())!
    expect(b.height).toBeGreaterThan(30) // passe sur 2 lignes au lieu de déborder
    expect(await debordement(page)).toBeLessThanOrEqual(0)
    expect(await tropPetits(page)).toEqual([])
  })

  test('chunk des tags qui ne se charge pas : message + « Réessayer » dans la feuille, jamais d’écran blanc (DT10)', async ({ page }) => {
    await page.route(/FeuilleTagsQuestion\.tsx/, (r) => r.abort())
    await ouvrirQuestion(page)
    await plusTag(page).click()
    await expect(feuille(page).getByRole('alert')).toContainText("Impossible d'afficher cet écran.")
    // Le préchargement (300 ms après l'ouverture de la question) doit avoir échoué lui aussi avant de rétablir le
    // réseau : sinon il réussit et remplace le message tout seul (comportement voulu, mais le test ne viserait plus
    // « Réessayer »).
    await page.waitForTimeout(700)
    await expect(feuille(page).getByRole('alert')).toBeVisible()
    await page.unroute(/FeuilleTagsQuestion\.tsx/)
    await feuille(page).getByRole('button', { name: 'Réessayer' }).click()
    await expect(champ(page)).toBeVisible()
    await expect(champ(page)).toBeFocused()
  })
})
