import { readFile } from 'node:fs/promises'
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
    // Lecture qui patiente : `innerText` d'une ligne `content-visibility: auto` vaut "" tant que le navigateur n'a pas
    // fait le rendu qui décide de sa visibilité (juste après l'insertion) ; `allInnerTexts()` lu trop tôt rendait [""].
    await expect
      .poll(async () => (await lignes.allInnerTexts()).map(sp))
      .toEqual([
        'Comment prendre soin de son corps et de sa santé ? Pas encore répondue',
        "L'être humain n'est-il qu'une machine biologique ? Pas encore répondue",
        expect.stringMatching(/^Qu'est-ce que la vie \? .*Un processus chimique$/),
      ])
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
    await expect.poll(async () => (await liste.locator('[data-tag]').allInnerTexts()).map(sp)).toEqual(['Santé 3 questions'])
    await liste.locator('[data-tag]').click()
    await expect(page.locator('#titre-ecran')).toHaveText('Santé')
    await expect(page.getByRole('button', { name: 'Retour : Tags' })).toBeVisible()
  })

  test('320×568 : écran Tags et vue Tag sans débordement, cibles ≥ 44 px, nom de 40 caractères', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 })
    const long = 'Une très longue étiquette de quarante car'.slice(0, 40)
    await taguer(page, 'seed-vie', [long, 'Sens'])
    await page.goto('/#/tags')
    await expect(page.getByRole('list', { name: 'Tes tags' }).locator('[data-tag]')).toHaveCount(2)
    expect(await debordement(page)).toBeLessThanOrEqual(0)
    expect(await tropPetits(page)).toEqual([])
    await page.getByRole('list', { name: 'Tes tags' }).locator('[data-tag]').filter({ hasText: 'Une très longue' }).click()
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

/* ------------------------------------------------------------------ T7 : gérer les tags */

const listeTags = (page: Page) => page.getByRole('list', { name: 'Tes tags' })
/** Nom + compteur de chaque ligne (textContent : `innerText` est vide pour une ligne `content-visibility: auto` hors écran). */
const lignesTags = async (page: Page) =>
  (await listeTags(page).locator('[data-tag]').evaluateAll((els) => els.map((e) => [...e.children].map((c) => c.textContent).join(' ')))).map(sp)
const menuTag = (page: Page, nom: string) => page.getByRole('button', { name: `Actions pour le tag « ${nom} »` })
const confirmation = (page: Page) => page.getByRole('alertdialog')

/** Crée le tag par « Créer « x » » (Entrée ne crée rien quand un approchant est proposé, I2). */
async function creerTag(page: Page, id: string, nom: string) {
  await ouvrirQuestion(page, id)
  await ouvrirFeuille(page)
  await champ(page).fill(nom)
  const creer = feuille(page).getByRole('option', { name: `Créer le tag « ${nom} »` })
  if (await creer.count()) await creer.click()
  else await champ(page).press('Enter')
  await expect(etat(page)).toHaveText(`« ${nom} » ajouté.`)
  await feuille(page).getByRole('button', { name: 'Terminé' }).click()
  await expect(feuille(page)).toHaveCount(0)
}

async function versTags(page: Page) {
  await page.goto('/#/tags')
  await expect(listeTags(page)).toBeVisible()
}

/** Exporte (téléchargement) depuis l'écran Sauvegarde ; renvoie le contenu du fichier. */
async function exporter(page: Page) {
  await page.goto('/#/sauvegarde')
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Exporter maintenant' }).click()])
  return { name: dl.suggestedFilename(), mimeType: 'application/json', buffer: await readFile((await dl.path())!) }
}

async function importerFusion(page: Page, f: { name: string; mimeType: string; buffer: Buffer }) {
  await page.goto('/#/sauvegarde')
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Fusionner avec mes données' }).click()])
  await chooser.setFiles(f)
  await expect(page.locator('.sv-message')).toBeVisible()
}

test.describe('Gérer les tags : renommer, fusionner, supprimer (CA-69 à CA-73)', () => {
  test('fusionner « émotion » dans « émotions », renommer, supprimer (essai du plan T7) ; Chercher et l’écran Question suivent', async ({ page }) => {
    await creerTag(page, 'seed-vie', 'émotion')
    await creerTag(page, MACHINE, 'émotions')
    await creerTag(page, 'seed-vie', 'émotions')
    await versTags(page)
    expect(await lignesTags(page)).toEqual(['émotion 1 question', 'émotions 2 questions'])

    // Fusion depuis l'écran Tags.
    await menuTag(page, 'émotion').click()
    const menu = page.getByRole('dialog', { name: '« émotion »' })
    await expect(menu.getByRole('button', { name: 'Renommer' })).toBeFocused()
    await menu.getByRole('button', { name: 'Fusionner avec…' }).click()
    const sel = page.getByRole('dialog', { name: /^Fusionner « émotion » dans…$/ })
    await expect(sel.getByRole('searchbox', { name: 'Chercher un tag' })).toBeFocused()
    await sel.getByRole('button', { name: /^émotions/ }).click()
    await expect(confirmation(page)).toContainText('La question de « émotion » passera dans « émotions ». « émotion » disparaîtra. 1 question avait déjà les deux.')
    await expect(confirmation(page).getByRole('button', { name: 'Annuler' })).toBeFocused()
    await confirmation(page).getByRole('button', { name: 'Fusionner' }).click()
    await expect(confirmation(page)).toHaveCount(0)
    await expect(page.locator('.toast')).toHaveText('« émotion » fusionné dans « émotions »')
    await expect.poll(() => lignesTags(page)).toEqual(['émotions 2 questions'])
    await expect(listeTags(page).locator('[data-tag]').first()).toBeFocused()

    // Renommer (casse seule autorisée).
    await menuTag(page, 'émotions').click()
    await page.getByRole('button', { name: 'Renommer' }).click()
    const nom = page.getByRole('textbox', { name: 'Nouveau nom' })
    await expect(nom).toBeFocused()
    await nom.fill('Émotions')
    await nom.press('Enter')
    await expect(page.locator('.toast')).toHaveText('Renommé en « Émotions »')
    await expect.poll(() => lignesTags(page)).toEqual(['Émotions 2 questions'])
    await expect(menuTag(page, 'Émotions')).toBeFocused()

    // Chercher « emotion » : un seul tag, le nouveau nom.
    await chercher(page, 'emotion')
    await expect(groupeChercher(page, /^Tags \(1\)/)).toContainText('Émotions')
    await expect(groupeChercher(page, /^Tags \(1\)/)).toContainText('2 questions')

    // Supprimer depuis la vue du tag : retour à l'écran précédent ; les questions restent, sans l'étiquette.
    await versTags(page)
    await listeTags(page).locator('[data-tag]').click()
    await expect(page.locator('#titre-ecran')).toHaveText('Émotions')
    await menuTag(page, 'Émotions').click()
    await page.getByRole('button', { name: 'Supprimer…' }).click()
    await expect(confirmation(page)).toContainText('« Émotions » sera retiré de 2 questions. Les questions ne sont pas supprimées.')
    await confirmation(page).getByRole('button', { name: 'Supprimer' }).click()
    await expect(page.locator('#titre-ecran')).toHaveText('Tags')
    await expect(page.getByText('Pas encore de tag.', { exact: false })).toBeVisible()
    await ouvrirQuestion(page, 'seed-vie')
    await expect(page.getByRole('button', { name: /^Tag :/ })).toHaveCount(0)
    // Recréer le même nom : un tag neuf, vide (CA-71).
    await creerTag(page, MACHINE, 'Émotions')
    await versTags(page)
    expect(await lignesTags(page)).toEqual(['Émotions 1 question'])
  })

  test('renommer vers un nom pris : refus + « Fusionner avec « x » » ; depuis la vue, on arrive sur la vue du tag gardé (pile remplacée)', async ({ page }) => {
    await taguer(page, 'seed-vie', ['Sport', 'Corps'])
    await taguer(page, MACHINE, ['Corps'])
    await versTags(page)
    await listeTags(page).locator('[data-tag]').filter({ hasText: 'Corps' }).click()
    await expect(page.locator('#titre-ecran')).toHaveText('Corps')
    await menuTag(page, 'Corps').click()
    await page.getByRole('button', { name: 'Renommer' }).click()
    await page.getByRole('textbox', { name: 'Nouveau nom' }).fill('SPORT')
    await page.getByRole('button', { name: 'Renommer', exact: true }).click()
    await expect(page.getByRole('dialog').getByRole('alert')).toHaveText('Un tag « Sport » existe déjà.')
    await page.getByRole('button', { name: 'Fusionner avec « Sport »' }).click()
    await expect(confirmation(page)).toContainText('Les 2 questions de « Corps » passeront dans « Sport ».')
    await confirmation(page).getByRole('button', { name: 'Fusionner' }).click()
    await expect(page.locator('#titre-ecran')).toHaveText('Sport')
    await expect(page.locator('#titre-ecran')).toBeFocused()
    await expect(page.getByText('2 questions', { exact: true })).toBeVisible()
    expect(page.url()).toMatch(/#\/tags\/tag%3Asport$/)
    await page.getByRole('button', { name: 'Retour : Tags' }).click()
    await expect.poll(() => lignesTags(page)).toEqual(['Sport 2 questions'])
  })

  test('320×568 : menu, renommer, sélecteur et confirmations sans débordement, cibles ≥ 44 px', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 })
    const long = 'Une très longue étiquette de quarante car'.slice(0, 40)
    await taguer(page, 'seed-vie', [long, 'Sens'])
    await versTags(page)
    expect(await debordement(page)).toBeLessThanOrEqual(0)
    expect(await tropPetits(page)).toEqual([])
    await menuTag(page, long).click()
    expect(await debordement(page)).toBeLessThanOrEqual(0)
    expect(await tropPetits(page)).toEqual([])
    await page.getByRole('button', { name: 'Fusionner avec…' }).click()
    await expect(page.getByRole('searchbox', { name: 'Chercher un tag' })).toBeFocused()
    expect(await debordement(page)).toBeLessThanOrEqual(0)
    expect(await tropPetits(page)).toEqual([])
    await page.getByRole('dialog').getByRole('button', { name: /^Sens/ }).click()
    await expect(confirmation(page)).toBeVisible()
    expect(await debordement(page)).toBeLessThanOrEqual(0)
    expect(await tropPetits(page)).toEqual([])
    await confirmation(page).getByRole('button', { name: 'Annuler' }).click()
    await menuTag(page, long).click()
    await page.getByRole('button', { name: 'Renommer' }).click()
    expect(await debordement(page)).toBeLessThanOrEqual(0)
    expect(await tropPetits(page)).toEqual([])
  })

  test('deux appareils (CA-72, CA-73) : « Santé » créé des deux côtés = un seul tag ; une fusion de tags l’emporte sur un ajout concurrent', async ({ page, browser, baseURL }, testInfo) => {
    test.setTimeout(90_000)
    const sansPartage = () => Object.defineProperty(navigator, 'share', { value: undefined, configurable: true })
    await page.addInitScript(sansPartage)
    const ordi = await browser.newContext({ ...testInfo.project.use, baseURL })
    const pOrdi = await ordi.newPage()
    await pOrdi.addInitScript(sansPartage)
    try {
      // CA-72 : chacun crée « Santé » (et « émotion » / « émotions » sur le téléphone) avant toute synchro.
      await taguer(page, 'seed-vie', ['Santé'])
      await creerTag(page, 'seed-corps', 'émotion')
      await creerTag(page, 'seed-sens', 'émotions')
      await taguer(pOrdi, MACHINE, ['Santé'])
      await importerFusion(page, await exporter(pOrdi))
      await importerFusion(pOrdi, await exporter(page))
      for (const p of [page, pOrdi]) {
        await versTags(p)
        await expect.poll(() => lignesTags(p)).toEqual(['émotion 1 question', 'émotions 1 question', 'Santé 2 questions'])
      }

      // CA-73 : le téléphone fusionne « émotion » dans « émotions » ; l'ordinateur, entre-temps, ajoute « émotion » à une question.
      await menuTag(page, 'émotion').click()
      await page.getByRole('button', { name: 'Fusionner avec…' }).click()
      await page.getByRole('dialog').getByRole('button', { name: /^émotions/ }).click()
      await confirmation(page).getByRole('button', { name: 'Fusionner' }).click()
      await expect.poll(() => lignesTags(page)).toEqual(['émotions 2 questions', 'Santé 2 questions'])
      await ouvrirQuestion(pOrdi, MACHINE)
      await ouvrirFeuille(pOrdi)
      await champ(pOrdi).fill('émotion')
      await champ(pOrdi).press('Enter')
      await expect(etat(pOrdi)).toHaveText('« émotion » ajouté.')

      // Synchro dans les deux sens, puis réimport du même fichier : même affichage partout.
      const duTel = await exporter(page)
      await importerFusion(page, await exporter(pOrdi))
      await importerFusion(pOrdi, duTel)
      await importerFusion(pOrdi, duTel)
      for (const p of [page, pOrdi]) {
        await versTags(p)
        await expect.poll(() => lignesTags(p)).toEqual(['émotions 3 questions', 'Santé 2 questions'])
      }
    } finally {
      await ordi.close()
    }
  })
})
