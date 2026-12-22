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

/* ------------------------------------------------------------ T5 : vue Tag et écran Tags (lecture) */

/** Ajoute les tags donnés à la question `id` depuis sa feuille (crée ceux qui n'existent pas). */
async function taguer(page: Page, id: string, noms: string[]) {
  await ouvrirQuestion(page, id)
  await ouvrirFeuille(page)
  for (const nom of noms) await ajouterParEntree(page, nom)
  await feuille(page).getByRole('button', { name: 'Terminé' }).click()
  await expect(feuille(page)).toHaveCount(0)
}

const listeVue = (page: Page) => page.getByRole('list', { name: /^Questions du tag / })
const filtres = (page: Page) => page.getByRole('group', { name: 'Filtrer' })

test.describe('Vue Tag et écran Tags, en lecture (CA-61, CA-67, CA-68)', () => {
  test('toucher une étiquette → les questions du tag et lesquelles sont pas répondues (essai du plan T5) ; Accueil → Tags → vue', async ({ page }) => {
    await taguer(page, MACHINE, ['Santé'])
    await taguer(page, 'seed-corps', ['Santé'])
    // seed-vie : une réponse (n°1) puis le tag.
    await ouvrirQuestion(page)
    await page.getByRole('button', { name: /Écrire ta première réponse/ }).click()
    const f = page.getByRole('dialog', { name: 'Nouvelle réponse' })
    await f.getByRole('textbox', { name: 'Réponse', exact: true }).fill('Un processus chimique')
    await f.getByRole('button', { name: 'Ajouter', exact: true }).click()
    await expect(f).toHaveCount(0)
    await ouvrirFeuille(page)
    await ajouterParEntree(page, 'Santé')
    await feuille(page).getByRole('button', { name: 'Terminé' }).click()
    // Pile d'écrans neuve (les `goto` successifs ci-dessus l'ont remplie de ces questions).
    await page.reload()

    // CA-61 : l'étiquette ouvre la vue du tag.
    await page.getByRole('button', { name: 'Tag : Santé' }).click()
    await expect(page.locator('#titre-ecran')).toHaveText('Santé')
    await expect(page.locator('#titre-ecran')).toBeFocused()
    await expect(page.getByText('3 questions', { exact: true })).toBeVisible()
    const lignes = listeVue(page).getByRole('button')
    await expect(lignes).toHaveCount(3)
    const textes = (await lignes.allInnerTexts()).map(sp)
    expect(textes[0]).toBe('Comment prendre soin de son corps et de sa santé ? Pas encore répondue')
    expect(textes[1]).toBe("L'être humain n'est-il qu'une machine biologique ? Pas encore répondue")
    expect(textes[2]).toMatch(/^Qu'est-ce que la vie \? .*Un processus chimique$/)
    await expect(filtres(page).getByRole('button', { name: 'Toutes (3)' })).toHaveAttribute('aria-pressed', 'true')
    await expect(filtres(page).getByRole('button', { name: 'Je ne sais pas (0)' })).toBeDisabled()
    await filtres(page).getByRole('button', { name: 'Pas répondues (2)' }).click()
    await expect(lignes).toHaveCount(2)
    await expect(filtres(page).getByRole('button', { name: 'Pas répondues (2)' })).toHaveAttribute('aria-pressed', 'true')

    // Toucher une question l'ouvre ; retour : filtre gardé.
    await lignes.first().click()
    await expect(page.locator('#titre-ecran')).toContainText('Comment prendre soin')
    await page.getByRole('button', { name: 'Retour : Santé' }).click()
    await expect(filtres(page).getByRole('button', { name: 'Pas répondues (2)' })).toHaveAttribute('aria-pressed', 'true')

    // Accueil : « Tags (1) » dans la carte « Idées à trier » → écran Tags → vue.
    await page.goto('/#/')
    const ligneTags = page.getByRole('button', { name: 'Tags (1)' })
    await expect(ligneTags).toBeVisible()
    await expect(ligneTags).toHaveAccessibleDescription('Santé')
    await ligneTags.click()
    await expect(page.locator('#titre-ecran')).toHaveText('Tags')
    const liste = page.getByRole('list', { name: 'Tes tags' })
    expect((await liste.getByRole('button').allInnerTexts()).map(sp)).toEqual(['Santé 3 questions'])
    await liste.getByRole('button').click()
    await expect(page.locator('#titre-ecran')).toHaveText('Santé')
    await expect(page.getByRole('button', { name: 'Retour : Tags' })).toBeVisible()
  })

  test('320×568 : écran Tags et vue Tag sans débordement, cibles ≥ 44 px, nom de 40 caractères', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 })
    const long = 'Une très longue étiquette de quarante car'.slice(0, 40)
    await taguer(page, 'seed-vie', [long, 'Sens'])
    await page.goto('/#/tags')
    await expect(page.getByRole('list', { name: 'Tes tags' }).getByRole('button')).toHaveCount(2)
    expect(await debordement(page)).toBeLessThanOrEqual(0)
    expect(await tropPetits(page)).toEqual([])
    await page.getByRole('list', { name: 'Tes tags' }).getByRole('button').filter({ hasText: 'Une très longue' }).click()
    await expect(filtres(page)).toBeVisible()
    expect(await debordement(page)).toBeLessThanOrEqual(0)
    expect(await tropPetits(page)).toEqual([])
  })

  test('chunk des écrans des tags qui ne se charge pas : message + « Réessayer », retour possible (DT10)', async ({ page }) => {
    await taguer(page, 'seed-vie', ['Santé'])
    await page.route(/\/features\/tags\/Ecrans\.ts/, (r) => r.abort())
    await page.goto('/#/tags')
    await page.reload()
    await expect(page.getByRole('alert')).toContainText("Impossible d'afficher cet écran.")
    await expect(page.locator('#titre-ecran')).toHaveText('Tags')
    await page.unroute(/\/features\/tags\/Ecrans\.ts/)
    await page.getByRole('button', { name: 'Réessayer' }).click()
    await expect(page.getByRole('list', { name: 'Tes tags' })).toBeVisible()
  })
})

/* ------------------------------------------------------------------ T6 : Chercher */

const groupeChercher = (page: Page, nom: RegExp) => page.getByRole('region', { name: nom })

async function chercher(page: Page, texte: string) {
  await page.getByRole('navigation', { name: 'Navigation principale' }).getByRole('button', { name: 'Chercher' }).click()
  const c = page.getByRole('searchbox', { name: 'Chercher' })
  await expect(c).toBeFocused()
  await c.fill(texte)
}

test.describe('Tags dans Chercher (CA-66, DT9)', () => {
  test('« santé », « sante », « snaté » → le tag (compteur, ouvre sa vue) puis ses questions avec l’étiquette surlignée (essai du plan T6)', async ({ page }) => {
    await taguer(page, MACHINE, ['Santé'])
    await taguer(page, CONSCIENCE, ['Santé', 'Couple'])
    await page.goto('/#/')
    await page.reload()

    for (const requete of ['santé', 'SANTE', 'snaté']) {
      await chercher(page, requete)
      const tags = groupeChercher(page, /^Tags \(1\)/)
      await expect(tags).toBeVisible()
      await expect(tags.getByRole('button')).toHaveCount(1)
      await expect(tags.getByRole('button')).toHaveAccessibleName(/^Tag\s?:\s?Santé\s+2\squestions$/)
      await expect(tags.locator('.puce-tag mark')).toHaveText('Santé')
      // Les groupes : Tags avant Questions.
      expect((await page.getByRole('heading', { level: 2 }).allTextContents()).map(sp).slice(0, 2)).toEqual(['Tags (1)', 'Questions (3)'])
      const questions = groupeChercher(page, /^Questions \(3\)/)
      // Les deux questions taguées portent l'étiquette surlignée (« Tag : » pour VoiceOver) ; celle trouvée par son texte, non.
      const machine = questions.getByRole('button', { name: /machine biologique/ })
      await expect(machine.locator('.tags-ligne .tag')).toHaveText(/Tag\s:\sSanté/)
      await expect(machine.locator('.tags-ligne .tag mark')).toHaveText('Santé')
      await expect(questions.getByRole('button', { name: /conscience/ }).locator('.tags-ligne .tag')).toHaveCount(1)
      await expect(questions.getByRole('button', { name: /corps et de sa santé/ }).locator('.tags-ligne')).toHaveCount(0)
    }

    // Toucher le tag → sa vue ; retour → Chercher avec la recherche.
    await groupeChercher(page, /^Tags \(1\)/).getByRole('button').click()
    await expect(page.locator('#titre-ecran')).toHaveText('Santé')
    await expect(page.getByText('2 questions', { exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Retour : Chercher' }).click()
    await expect(page.getByRole('searchbox', { name: 'Chercher' })).toHaveValue('snaté')
    await expect(groupeChercher(page, /^Tags \(1\)/)).toBeVisible()
  })

  test('retirer le tag d’une question, en créer un sur une autre : Chercher suit sans rechargement', async ({ page }) => {
    await taguer(page, MACHINE, ['Philosophie'])
    await taguer(page, CONSCIENCE, ['Philosophie'])
    await chercher(page, 'philosophie')
    await expect(groupeChercher(page, /^Questions \(2\)/)).toBeVisible()
    await expect(groupeChercher(page, /^Tags \(1\)/)).toContainText('2 questions')

    // Retrait sur « conscience » (feuille des tags), retour sur Chercher.
    await ouvrirQuestion(page, CONSCIENCE)
    await ouvrirFeuille(page)
    await feuille(page).getByRole('button', { name: 'Retirer « Philosophie »' }).click()
    await expect(etat(page)).toContainText('retiré')
    await feuille(page).getByRole('button', { name: 'Terminé' }).click()
    await chercher(page, 'philosophie')
    await expect(groupeChercher(page, /^Questions \(1\)/)).toBeVisible()
    await expect(groupeChercher(page, /^Tags \(1\)/)).toContainText('1 question')

    // Nouveau tag : aussitôt cherchable.
    await taguer(page, 'seed-vie', ['Ornithologie'])
    await chercher(page, 'ornitologie')
    await expect(groupeChercher(page, /^Tags \(1\)/)).toContainText('Ornithologie')
    await expect(groupeChercher(page, /^Questions \(1\)/)).toContainText("Qu'est-ce que la vie")
  })

  test('320×568 : résultats avec tags sans débordement, cibles ≥ 44 px, nom de 40 caractères', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 })
    const long = 'Anticonstitutionnellementxyzabcdefghijk'
    await taguer(page, MACHINE, [long])
    await chercher(page, 'anticonstitutionnellement')
    await expect(groupeChercher(page, /^Tags \(1\)/)).toBeVisible()
    await expect(groupeChercher(page, /^Questions \(1\)/).locator('.tags-ligne .tag')).toBeVisible()
    expect(await debordement(page)).toBeLessThanOrEqual(0)
    expect(await tropPetits(page)).toEqual([])
  })
})
