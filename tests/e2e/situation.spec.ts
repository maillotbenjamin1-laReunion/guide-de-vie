import { readFile } from 'node:fs/promises'
import { expect, test, type BrowserContext, type Page } from '@playwright/test'

/**
 * Fonctionnalité 5, étape P1 : « Ma situation » (CA-86 à CA-90, Design F5 DP2, DP4, DP5, DP10, DP11), format
 * d'export 3, écran Historique en chunk paresseux. Textes inventés uniquement (« SECRET-123 » sert à prouver que le
 * texte ne sort nulle part ailleurs). Chaque test a un contexte neuf (base vide, seed de 14 grandes questions).
 */

const VIE = "Qu'est-ce que la vie ?"
const SECRET = 'SECRET-123'
const sp = (t: string | null) => (t ?? '').replace(/[  ]/g, ' ')

/* ------------------------------------------------------------------ outils */

async function ouvrirQuestion(page: Page, id = 'seed-vie') {
  await page.goto(`/#/q/${id}`)
  await expect(page.locator('#titre-ecran')).toBeVisible()
}

const ajouter = (page: Page) => page.getByRole('button', { name: 'Ajouter ma situation' })
const modifier = (page: Page) => page.getByRole('button', { name: 'Modifier ma situation' })
const feuille = (page: Page) => page.getByRole('dialog', { name: 'Ma situation' })
const champ = (page: Page) => feuille(page).getByRole('textbox')
const bloc = (page: Page) => page.locator('main .ma-situation')
const toast = (page: Page) => page.locator('.toast')

/** Écrit la situation par la feuille (depuis « + Ajouter » ou « Modifier ») et attend sa fermeture. */
async function ecrireSituation(page: Page, texte: string) {
  await ((await ajouter(page).count()) ? ajouter(page) : modifier(page)).click()
  await expect(champ(page)).toBeFocused()
  await champ(page).fill(texte)
  await feuille(page).getByRole('button', { name: 'Enregistrer' }).click()
  await expect(feuille(page)).toHaveCount(0)
}

async function contexteEnBase(page: Page, id = 'seed-vie'): Promise<unknown> {
  return page.evaluate(
    (qid) =>
      new Promise((ok, ko) => {
        const r = indexedDB.open('guide-de-vie')
        r.onerror = () => ko(r.error)
        r.onsuccess = () => {
          const g = r.result.transaction('questions').objectStore('questions').get(qid)
          g.onsuccess = () => {
            r.result.close()
            ok(g.result?.contexte)
          }
        }
      }),
    id,
  )
}

async function debordement(page: Page) {
  return page.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - window.innerWidth)
}

/** Éléments interactifs visibles (hors zones inertes) de moins de 44×44 px. */
async function tropPetits(page: Page) {
  return page.evaluate(() => {
    const out: string[] = []
    for (const el of document.querySelectorAll<HTMLElement>('button, a[href], input, textarea')) {
      if (el.closest('[inert]')) continue
      // Case ou interrupteur dans un `<label>` : la cible est le label entier.
      if (el instanceof HTMLInputElement && el.closest('label')) continue
      const r = el.getBoundingClientRect()
      if (r.width && r.height && (r.width < 43.5 || r.height < 43.5))
        out.push(`${(el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 40)} ${Math.round(r.width)}x${Math.round(r.height)}`)
    }
    return out
  })
}

async function exporter(page: Page) {
  await page.goto('/#/sauvegarde')
  await expect(page.getByRole('heading', { level: 1, name: 'Sauvegarde' })).toBeVisible()
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Exporter maintenant' }).click()])
  return { name: dl.suggestedFilename(), mimeType: 'application/json', buffer: await readFile((await dl.path())!) }
}

async function importer(page: Page, mode: 'Fusionner avec mes données' | 'Tout remplacer', f: { name: string; mimeType: string; buffer: Buffer }) {
  await page.goto('/#/sauvegarde')
  await expect(page.getByRole('heading', { level: 1, name: 'Sauvegarde' })).toBeVisible()
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: mode }).click()])
  await chooser.setFiles(f)
}

/** Sans feuille de partage : l'export se télécharge (comportement déterministe). */
async function sansPartage(ctx: BrowserContext) {
  await ctx.addInitScript(() => {
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true })
    Object.defineProperty(navigator, 'canShare', { value: undefined, configurable: true })
  })
}

async function texteCopie(page: Page) {
  const voir = page.getByRole('button', { name: 'Voir le texte qui sera copié' })
  if ((await voir.getAttribute('aria-expanded')) !== 'true') await voir.click()
  return sp(await page.locator('pre.prompt').textContent())
}

/* ------------------------------------------------------------------ tests */

test.describe('« Ma situation » sur l’écran Question (CA-86)', () => {
  test('ajouter, relire, modifier, retirer ; toasts sans le texte ; focus au retour', async ({ page }) => {
    await ouvrirQuestion(page)
    // Sous le titre, avant les puces de tags.
    const yTitre = (await page.locator('#titre-ecran').boundingBox())!.y
    const yAjout = (await ajouter(page).boundingBox())!.y
    const yTags = (await page.getByRole('list', { name: 'Tags de cette question' }).boundingBox())!.y
    expect(yTitre).toBeLessThan(yAjout)
    expect(yAjout).toBeLessThan(yTags)

    await ajouter(page).click()
    await expect(champ(page)).toBeFocused()
    await expect(feuille(page)).toContainText('Reste sur cet appareil et dans tes sauvegardes.')
    await champ(page).fill('Un ami proche inventé\nune brouille il y a longtemps')
    await feuille(page).getByRole('button', { name: 'Enregistrer' }).click()
    await expect(toast(page)).toHaveText('Situation enregistrée')
    await expect(feuille(page)).toHaveCount(0)
    await expect(modifier(page)).toBeFocused()
    await expect(bloc(page)).toContainText('Ma situation')
    expect(sp(await bloc(page).locator('.ms-texte').innerText())).toBe('Un ami proche inventé\nune brouille il y a longtemps')
    await expect(page.getByRole('button', { name: 'Tout lire' })).toHaveCount(0)
    expect(await contexteEnBase(page)).toBe('Un ami proche inventé\nune brouille il y a longtemps')

    // Rechargement : relue depuis la base.
    await page.reload()
    await expect(bloc(page)).toContainText('Un ami proche inventé')

    await ecrireSituation(page, 'Version modifiée inventée')
    await expect(toast(page)).toHaveText('Situation enregistrée')
    await expect(bloc(page)).toContainText('Version modifiée inventée')

    await modifier(page).click()
    await feuille(page).getByRole('button', { name: 'Retirer ma situation' }).click()
    await expect(champ(page)).toHaveValue('')
    await expect(champ(page)).toBeFocused()
    await expect(feuille(page).getByRole('status')).toHaveText('Champ vide : « Enregistrer » retirera ta situation.')
    await feuille(page).getByRole('button', { name: 'Enregistrer' }).click()
    await expect(toast(page)).toHaveText('Situation retirée')
    await expect(ajouter(page)).toBeFocused()
    await expect(bloc(page)).toHaveCount(0)
    expect(await contexteEnBase(page)).toBe('')
  })

  test('texte long : replié sur 3 lignes, « Tout lire » / « Réduire » ; sous le seuil, jamais de repli', async ({ page }) => {
    await ouvrirQuestion(page)
    await ecrireSituation(page, 'Texte inventé assez long pour dépasser le seuil de repli. '.repeat(4))
    const lire = page.getByRole('button', { name: 'Tout lire' })
    await expect(lire).toHaveAttribute('aria-expanded', 'false')
    const texte = bloc(page).locator('.ms-texte')
    const replie = (await texte.boundingBox())!.height
    const ligne = await texte.evaluate((e) => parseFloat(getComputedStyle(e).lineHeight) || 20)
    expect(replie).toBeLessThanOrEqual(ligne * 3 + 2)
    await lire.click()
    await expect(page.getByRole('button', { name: 'Réduire' })).toHaveAttribute('aria-expanded', 'true')
    expect((await texte.boundingBox())!.height).toBeGreaterThan(replie)
    // Replié à chaque ouverture de l'écran.
    await page.reload()
    await expect(page.getByRole('button', { name: 'Tout lire' })).toHaveAttribute('aria-expanded', 'false')

    // 160 caractères, 2 retours à la ligne : pas de repli, texte entier visible.
    await ecrireSituation(page, `un\ndeux\n${'x'.repeat(152)}`)
    await expect(page.getByRole('button', { name: /Tout lire|Réduire/ })).toHaveCount(0)
    await expect(bloc(page).locator('.ms-texte')).not.toHaveClass(/ms-replie/)
    const t = bloc(page).locator('.ms-texte')
    expect(await t.evaluate((e) => e.scrollHeight <= e.clientHeight + 1)).toBe(true)
  })

  test('au-delà de 1 000 caractères : compteur, erreur, rien d’écrit ; « Annuler » rend le texte', async ({ page }) => {
    await ouvrirQuestion(page)
    await ajouter(page).click()
    await champ(page).fill('a'.repeat(950))
    await expect(feuille(page).getByText(/^950\s\/\s1\s000$/)).toBeVisible()
    await champ(page).fill('a'.repeat(1042))
    await feuille(page).getByRole('button', { name: 'Enregistrer' }).click()
    await expect(feuille(page).getByText(/^1\s000 caractères au plus \(1\s042\)\.$/)).toBeVisible()
    await expect(champ(page)).toHaveAttribute('aria-invalid', 'true')
    await expect(champ(page)).toBeFocused()
    expect(await contexteEnBase(page)).toBeUndefined()
    // Feuille bloquante dès que le texte change : Échap ne la ferme pas, « Annuler » oui, sans rien écrire.
    await page.keyboard.press('Escape')
    await expect(feuille(page)).toBeVisible()
    await feuille(page).getByRole('button', { name: 'Annuler' }).click()
    await expect(feuille(page)).toHaveCount(0)
    expect(await contexteEnBase(page)).toBeUndefined()
  })

  test('320 px et 390 px : pas de défilement horizontal, cibles ≥ 44 px, « Modifier » sur la ligne de l’étiquette', async ({ page }) => {
    for (const largeur of [320, 390]) {
      await page.setViewportSize({ width: largeur, height: largeur === 320 ? 568 : 844 })
      await ouvrirQuestion(page)
      if (largeur === 390) await page.reload() // « Tout lire » replié à nouveau
      expect(await debordement(page)).toBeLessThanOrEqual(0)
      expect(await tropPetits(page)).toEqual([])
      if (await ajouter(page).count()) {
        await ajouter(page).click()
        await expect(champ(page)).toBeFocused()
        expect(await debordement(page)).toBeLessThanOrEqual(0)
        await champ(page).fill(`${'Motsanscoupureinventé'.repeat(6)} et des mots courts pour la suite. `.repeat(3))
        await feuille(page).getByRole('button', { name: 'Enregistrer' }).click()
        await expect(feuille(page)).toHaveCount(0)
      }
      await expect(modifier(page)).toBeVisible()
      expect(await debordement(page)).toBeLessThanOrEqual(0)
      expect(await tropPetits(page)).toEqual([])
      const etiquette = (await bloc(page).locator('.etiquette').boundingBox())!
      const bouton = (await modifier(page).boundingBox())!
      expect(Math.abs(etiquette.y + etiquette.height / 2 - (bouton.y + bouton.height / 2))).toBeLessThan(4)
      expect(bouton.x + bouton.width).toBeLessThanOrEqual(largeur)
      await page.getByRole('button', { name: 'Tout lire' }).click()
      expect(await debordement(page)).toBeLessThanOrEqual(0)
      await modifier(page).click()
      expect(await debordement(page)).toBeLessThanOrEqual(0)
      await expect(feuille(page).getByRole('button', { name: 'Enregistrer' })).toBeVisible()
      await feuille(page).getByRole('button', { name: 'Annuler' }).click()
    }
  })
})

test.describe('« Ma situation » ne sort de l’écran que par Approfondir et l’export (CA-87, CA-88)', () => {
  test('absente de l’Accueil, du fil vert, de Chercher, des toasts, des titres et de l’URL d’« Envoyer un retour »', async ({ page, context }) => {
    const urls: string[] = []
    await context.route('https://github.com/**', (r) => {
      urls.push(r.request().url())
      return r.fulfill({ status: 200, contentType: 'text/html', body: '<title>GitHub simulé</title>' })
    })
    await ouvrirQuestion(page)
    await ecrireSituation(page, `${SECRET} situation inventée`)
    await expect(toast(page)).not.toContainText(SECRET)
    await expect(page.locator('.entete')).not.toContainText(SECRET)
    await expect(page.locator('main')).toContainText(SECRET)

    const lien = page.locator('main').getByRole('link', { name: /^Envoyer un retour/ })
    await lien.scrollIntoViewIfNeeded()
    const [popup] = await Promise.all([context.waitForEvent('page'), lien.click()])
    await popup.waitForLoadState()
    const brut = popup.url()
    await popup.close()
    expect(decodeURIComponent(brut.replace(/\+/g, ' ')).toLowerCase()).not.toContain('secret')

    for (const route of ['/', '/filvert', '/pas-repondues']) {
      await page.goto(`/#${route}`)
      await expect(page.locator('main')).toBeVisible()
      await expect(page.locator('#titre-ecran')).toBeVisible()
      await expect(page.locator('body')).not.toContainText(SECRET)
    }
    await page.goto('/#/chercher')
    await page.getByRole('searchbox').fill(SECRET)
    await expect(page.getByText(/Rien trouvé pour/)).toBeVisible()
    await page.getByRole('searchbox').fill('situation inventée')
    await expect(page.getByText(/Rien trouvé pour/)).toBeVisible()
    await expect(page.locator('body')).not.toContainText(SECRET)
    expect(urls.every((u) => !decodeURIComponent(u).toLowerCase().includes('secret'))).toBe(true)
  })

  test('Approfondir 1/3 : carte activée par défaut, ligne dans le texte copié ; éteinte : absente ; « Modifier ma situation »', async ({ page }) => {
    await ouvrirQuestion(page)
    await ecrireSituation(page, 'Situation inventée\nsur deux lignes')
    await page.getByRole('button', { name: 'Approfondir' }).click()
    await expect(page.getByRole('heading', { level: 1, name: `« ${VIE} »` })).toBeVisible()
    const sw = page.getByRole('switch', { name: 'Inclure ma situation' })
    await expect(sw).toBeChecked()
    // Sous le sujet, avant « Je veux : ».
    expect((await sw.boundingBox())!.y).toBeLessThan((await page.getByRole('group', { name: 'Je veux :' }).boundingBox())!.y)
    await expect(page.getByText("Elle partira chez le service d'IA choisi, comme le reste du texte.")).toBeVisible()
    await expect(page.locator('.note', { hasText: 'Ce texte part chez le service' })).toContainText('la question et tes réponses, ta situation.')
    expect(await texteCopie(page)).toContain(`Question : « ${VIE} »\nMa situation : « Situation inventée sur deux lignes »\n`)

    await sw.click()
    await expect(sw).not.toBeChecked()
    await expect(page.getByText('Elle reste sur ton appareil.')).toBeVisible()
    expect(await texteCopie(page)).not.toContain('Situation inventée')
    await expect(page.locator('.note', { hasText: 'Ce texte part chez le service' })).not.toContainText('ta situation')
    // Gardé dans la session (rechargement, puis « Reprendre »).
    await page.reload()
    await page.getByRole('button', { name: 'Reprendre', exact: true }).click()
    await expect(page.getByRole('switch', { name: 'Inclure ma situation' })).not.toBeChecked()
    await page.getByRole('switch', { name: 'Inclure ma situation' }).click()

    await page.getByRole('button', { name: 'Modifier ma situation' }).click()
    await champ(page).fill('Situation changée depuis Approfondir')
    await feuille(page).getByRole('button', { name: 'Enregistrer' }).click()
    await expect(feuille(page)).toHaveCount(0)
    await expect(page.getByRole('switch', { name: 'Inclure ma situation' })).toBeFocused()
    expect(await texteCopie(page)).toContain('Ma situation : « Situation changée depuis Approfondir »')
  })

  test('Approfondir 1/3 à 320 px : pas de défilement horizontal, cibles ≥ 44 px', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 })
    await ouvrirQuestion(page)
    await ecrireSituation(page, 'Situation inventée assez longue pour tenir sur plus de deux lignes à cette largeur, coupée.')
    await page.getByRole('button', { name: 'Approfondir' }).click()
    await expect(page.getByRole('switch', { name: 'Inclure ma situation' })).toBeVisible()
    expect(await debordement(page)).toBeLessThanOrEqual(0)
    const apercu = page.locator('.apercu-2')
    const ligne = await apercu.evaluate((e) => parseFloat(getComputedStyle(e).lineHeight) || 20)
    expect((await apercu.boundingBox())!.height).toBeLessThanOrEqual(ligne * 2 + 2)
    expect(await tropPetits(page)).toEqual([])
    const label = (await page.locator('.carte-situation label').boundingBox())!
    expect(label.height).toBeGreaterThanOrEqual(44)
  })
})

test.describe('Export format 3 entre deux appareils (CA-89, CA-90)', () => {
  test('situation écrite sur le téléphone, question renommée sur l’ordinateur : après fusion dans les deux sens, les deux restent', async ({ browser, page, context }) => {
    await sansPartage(context)
    await ouvrirQuestion(page)
    await ecrireSituation(page, 'Situation inventée du téléphone')
    const duTel = await exporter(page)
    const json = JSON.parse(duTel.buffer.toString('utf8'))
    expect(json.schemaVersion).toBe(3)
    expect(json.donnees.questions.find((q: { id: string }) => q.id === 'seed-vie')).toMatchObject({ contexte: 'Situation inventée du téléphone' })

    const ordiCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } })
    await sansPartage(ordiCtx)
    try {
      const ordi = await ordiCtx.newPage()
      await ouvrirQuestion(ordi)
      // Renommée sur l'ordinateur APRÈS la situation du téléphone.
      await ordi.getByRole('button', { name: 'Actions pour cette question' }).click()
      await ordi.getByRole('button', { name: 'Renommer' }).click()
      const f = ordi.getByRole('dialog', { name: 'Renommer la question' })
      await f.getByRole('textbox').fill('La vie, renommée ?')
      await f.getByRole('button', { name: 'Enregistrer' }).click()
      await expect(ordi.locator('#titre-ecran')).toHaveText(/La vie, renommée/)

      await importer(ordi, 'Fusionner avec mes données', duTel)
      await expect(ordi.locator('.sv-message')).toContainText('Fusion faite')
      await ouvrirQuestion(ordi)
      await expect(ordi.locator('#titre-ecran')).toHaveText(/La vie, renommée/)
      await expect(ordi.locator('.ma-situation')).toContainText('Situation inventée du téléphone')
      const deLOrdi = await exporter(ordi)

      await importer(page, 'Fusionner avec mes données', deLOrdi)
      await expect(page.locator('.sv-message')).toContainText('Fusion faite')
      await ouvrirQuestion(page)
      await expect(page.locator('#titre-ecran')).toHaveText(/La vie, renommée/)
      await expect(bloc(page)).toContainText('Situation inventée du téléphone')
      // Réimporter le même fichier ne change rien.
      await importer(page, 'Fusionner avec mes données', deLOrdi)
      await expect(page.locator('.sv-message')).toContainText('Rien de nouveau')
    } finally {
      await ordiCtx.close()
    }
  })

  test('fichier format 2 : « Fusionner » garde la situation ; « Tout remplacer » prévient qu’elle sera perdue', async ({ page, context }) => {
    await sansPartage(context)
    await ouvrirQuestion(page)
    const f = await exporter(page)
    const ancien = JSON.parse(f.buffer.toString('utf8'))
    const format2 = { ...f, buffer: Buffer.from(JSON.stringify({ ...ancien, schemaVersion: 2 })) }
    await ouvrirQuestion(page)
    await ecrireSituation(page, 'Situation inventée à garder')

    await importer(page, 'Fusionner avec mes données', format2)
    await expect(page.locator('.sv-message')).toBeVisible()
    expect(await contexteEnBase(page)).toBe('Situation inventée à garder')

    await importer(page, 'Tout remplacer', format2)
    const conf = page.getByRole('alertdialog', { name: 'Tout remplacer ?' })
    await expect(conf).toContainText("Les textes « Ma situation » de tes questions seront perdus : ce fichier n'en contient pas.")
    await expect(conf).not.toContainText('Situation inventée')
    await conf.getByRole('button', { name: 'Annuler' }).click()
    expect(await contexteEnBase(page)).toBe('Situation inventée à garder')

    // Un fichier d'un format plus récent (4) est refusé, rien n'est modifié.
    await importer(page, 'Fusionner avec mes données', { ...f, buffer: Buffer.from(JSON.stringify({ ...ancien, schemaVersion: 4 })) })
    await expect(page.getByRole('alert')).toContainText("Mets l'appli à jour")
    expect(await contexteEnBase(page)).toBe('Situation inventée à garder')
  })
})

test.describe('Écran Historique en chunk paresseux (F5 P1, DP10)', () => {
  test('s’ouvre depuis la question, retour à la question', async ({ page }) => {
    await ouvrirQuestion(page)
    await page.getByRole('button', { name: /^Historique/ }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Historique' })).toBeVisible()
    await expect(page.getByText("Rien n'a encore changé depuis la création.")).toBeVisible()
    await page.getByRole('button', { name: /^Retour/ }).click()
    await expect(page.locator('#titre-ecran')).toHaveText(VIE)
  })

  test('chunk qui ne se charge pas : « Impossible d’afficher cet écran. » + « Réessayer », retour possible', async ({ page }) => {
    await page.route(/\/features\/question\/Historique\.tsx/, (r) => r.abort())
    await page.goto('/#/q/seed-vie/historique')
    await expect(page.getByRole('alert')).toContainText("Impossible d'afficher cet écran.")
    await expect(page.locator('#titre-ecran')).toHaveText('Historique')
    await page.unroute(/\/features\/question\/Historique\.tsx/)
    await page.getByRole('button', { name: 'Réessayer' }).click()
    await expect(page.getByText("Rien n'a encore changé depuis la création.")).toBeVisible()
  })
})
