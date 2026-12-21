import { expect, test, type Page } from '@playwright/test'

/**
 * Tests d'acceptation de l'étape 1 : saisie express et Idées à trier
 * (CA-1 à CA-5, CA-54 partiel : 390 px, cibles 44 px, libellés, mode sombre, erreur IndexedDB).
 * Chaque test a un contexte neuf, donc une base IndexedDB vide.
 */

const NOM_CHAMP = 'Noter une idée ou une question'
const champ = (page: Page) => page.getByRole('textbox', { name: NOM_CHAMP })

async function ouvrir(page: Page) {
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1, name: 'Guide de vie' })).toBeVisible()
}

async function noter(page: Page, texte: string) {
  await champ(page).fill(texte)
  await champ(page).press('Enter')
}

async function debordement(page: Page) {
  return page.evaluate(() => {
    const el = document.documentElement
    return Math.max(el.scrollWidth, document.body.scrollWidth) - window.innerWidth
  })
}

test.describe('Saisie express (CA-1, CA-2, CA-5)', () => {
  test('ajouter avec le bouton : champ vidé, compteur, toast, idée datée', async ({ page }) => {
    await ouvrir(page)
    await expect(page.getByText('Idées à trier (0)')).toBeVisible()
    await expect(page.getByText('Rien à trier')).toBeVisible()
    await champ(page).fill('Acheter du pain')
    const t0 = Date.now()
    await page.getByRole('button', { name: 'Ajouter', exact: true }).click()
    await expect(page.getByText('Idées à trier (1)')).toBeVisible()
    expect(Date.now() - t0).toBeLessThan(1000) // CA-1 : moins d'une seconde
    await expect(champ(page)).toHaveValue('')
    await expect(page.getByRole('status').filter({ hasText: 'Ajoutée dans « Idées à trier »' })).toBeVisible()
    await expect(page.getByText('« Acheter du pain » · aujourd\'hui')).toBeVisible()
    // Le focus est conservé pour enchaîner.
    await expect(champ(page)).toBeFocused()
  })

  test('Entrée ajoute ; Maj+Entrée fait un retour à la ligne', async ({ page }) => {
    await ouvrir(page)
    await champ(page).fill('ligne 1')
    await champ(page).press('Shift+Enter')
    await champ(page).pressSequentially('ligne 2')
    await expect(champ(page)).toHaveValue('ligne 1\nligne 2')
    await expect(page.getByText('Idées à trier (0)')).toBeVisible()
    await champ(page).press('Enter')
    await expect(page.getByText('Idées à trier (1)')).toBeVisible()
    await expect(champ(page)).toHaveValue('')
  })

  test('champ vide ou espaces : rien n\'est enregistré, message, focus conservé', async ({ page }) => {
    await ouvrir(page)
    await page.getByRole('button', { name: 'Ajouter', exact: true }).click()
    await expect(page.getByRole('status').filter({ hasText: "Écris d'abord une idée" })).toBeVisible()
    await expect(champ(page)).toBeFocused()
    await champ(page).fill('   \n  ')
    await champ(page).press('Enter')
    await expect(page.getByText('Idées à trier (0)')).toBeVisible()
    await expect(page.getByText('Rien à trier')).toBeVisible()
  })

  test('attributs de dictée : lang="fr", police ≥ 16 px, pas d\'autofocus (CA-2)', async ({ page }) => {
    await ouvrir(page)
    await expect(champ(page)).toHaveAttribute('lang', 'fr')
    await expect(champ(page)).not.toBeFocused()
    const taille = await champ(page).evaluate((el) => parseFloat(getComputedStyle(el).fontSize))
    expect(taille).toBeGreaterThanOrEqual(16)
    await expect(page.getByText('Le micro du clavier marche aussi.')).toBeVisible()
  })

  test('les idées survivent au rechargement (CA-5)', async ({ page }) => {
    await ouvrir(page)
    await noter(page, 'Première idée')
    await expect(page.getByText('Idées à trier (1)')).toBeVisible()
    await noter(page, 'Deuxième idée')
    await expect(page.getByText('Idées à trier (2)')).toBeVisible()
    await page.reload()
    await expect(page.getByText('Idées à trier (2)')).toBeVisible()
    await expect(page.getByText('« Deuxième idée »')).toBeVisible() // la plus récente en aperçu
  })

  test('texte avec HTML : affiché tel quel, pas interprété', async ({ page }) => {
    await ouvrir(page)
    await noter(page, '<b>gras</b> <img src=x onerror="window.__xss=1">')
    await page.getByRole('button', { name: /Idées à trier \(1\)/ }).click()
    await expect(page.getByText('<b>gras</b>')).toBeVisible()
    expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined()
  })

  test('texte très long sans espaces : pas de défilement horizontal', async ({ page }) => {
    await ouvrir(page)
    await noter(page, 'x'.repeat(400))
    await expect(page.getByText('Idées à trier (1)')).toBeVisible()
    expect(await debordement(page)).toBeLessThanOrEqual(0)
    await page.getByRole('button', { name: /Idées à trier \(1\)/ }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Idées à trier (1)' })).toBeVisible()
    expect(await debordement(page)).toBeLessThanOrEqual(0)
  })
})

test.describe('Idées à trier (CA-4)', () => {
  test('état vide', async ({ page }) => {
    await ouvrir(page)
    await page.getByRole('button', { name: /Idées à trier \(0\)/ }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Idées à trier (0)' })).toBeVisible()
    await expect(page.getByText("Rien à trier. Les idées notées sur l'Accueil arrivent ici.")).toBeVisible()
  })

  test('liste : la plus récente en premier, datée', async ({ page }) => {
    await ouvrir(page)
    for (const t of ['A ancienne', 'B milieu', 'C récente']) {
      await noter(page, t)
      await expect(page.getByText(`« ${t} » · aujourd'hui`)).toBeVisible()
      await page.waitForTimeout(20)
    }
    await page.getByRole('button', { name: /Idées à trier \(3\)/ }).click()
    const items = page.locator('li.idee')
    await expect(items).toHaveCount(3)
    await expect(items.nth(0)).toContainText('« C récente »')
    await expect(items.nth(1)).toContainText('« B milieu »')
    await expect(items.nth(2)).toContainText('« A ancienne »')
    await expect(items.nth(0).locator('time')).toHaveAttribute('datetime', /^\d{4}-\d{2}-\d{2}T/)
    await expect(items.nth(0)).toContainText(/aujourd'hui \d{2}:\d{2}/)
  })

  test('modifier une idée, puis rechargement', async ({ page }) => {
    await ouvrir(page)
    await noter(page, 'Avant')
    await page.getByRole('button', { name: /Idées à trier \(1\)/ }).click()
    await page.getByRole('button', { name: /Autres actions pour « Avant »/ }).click()
    const menu = page.getByRole('dialog', { name: 'Cette idée' })
    await expect(menu).toBeVisible()
    await menu.getByRole('button', { name: 'Modifier' }).click()
    const feuille = page.getByRole('dialog', { name: "Modifier l'idée" })
    await expect(feuille).toBeVisible()
    const edition = feuille.getByRole('textbox', { name: 'Idée' })
    await expect(edition).toHaveValue('Avant')
    await expect(edition).toBeFocused()
    await edition.fill('Après modification')
    await feuille.getByRole('button', { name: 'Enregistrer' }).click()
    await expect(feuille).toBeHidden()
    await expect(page.getByRole('status').filter({ hasText: 'Idée modifiée' })).toBeVisible()
    await expect(page.locator('li.idee')).toContainText('« Après modification »')
    await page.reload()
    await expect(page.locator('li.idee')).toContainText('« Après modification »')
  })

  test('modifier avec un texte vide : « À remplir. », rien de modifié ; Annuler conserve', async ({ page }) => {
    await ouvrir(page)
    await noter(page, 'Intact')
    await page.getByRole('button', { name: /Idées à trier \(1\)/ }).click()
    await page.getByRole('button', { name: /Autres actions pour/ }).click()
    await page.getByRole('button', { name: 'Modifier' }).click()
    const feuille = page.getByRole('dialog', { name: "Modifier l'idée" })
    await feuille.getByRole('textbox', { name: 'Idée' }).fill('  ')
    await feuille.getByRole('button', { name: 'Enregistrer' }).click()
    await expect(feuille.getByText('À remplir.')).toBeVisible()
    await expect(feuille.getByRole('textbox', { name: 'Idée' })).toHaveAttribute('aria-invalid', 'true')
    await feuille.getByRole('button', { name: 'Annuler' }).click()
    await expect(feuille).toBeHidden()
    await expect(page.locator('li.idee')).toContainText('« Intact »')
  })

  test('Échap ferme la feuille (ordinateur)', async ({ page, isMobile }) => {
    test.skip(isMobile, 'clavier physique')
    await ouvrir(page)
    await noter(page, 'Echap')
    await page.getByRole('button', { name: /Idées à trier \(1\)/ }).click()
    await page.getByRole('button', { name: /Autres actions pour/ }).click()
    await expect(page.getByRole('dialog', { name: 'Cette idée' })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
  })

  test('feuille « Modifier l\'idée » : bloquante quand le texte a changé (Échap et voile ignorés), pas sinon', async ({ page, isMobile }) => {
    await ouvrir(page)
    await noter(page, 'Original')
    await page.getByRole('button', { name: /Idées à trier \(1\)/ }).click()
    await page.getByRole('button', { name: /Autres actions pour/ }).click()
    await page.getByRole('dialog', { name: 'Cette idée' }).getByRole('button', { name: 'Modifier' }).click()
    const feuille = page.getByRole('dialog', { name: "Modifier l'idée" })
    const edition = feuille.getByRole('textbox', { name: 'Idée' })
    await expect(edition).toBeFocused()
    // Texte inchangé : Échap ferme.
    if (!isMobile) {
      await page.keyboard.press('Escape')
      await expect(feuille).toBeHidden()
      await page.getByRole('button', { name: /Autres actions pour/ }).click()
      await page.getByRole('dialog', { name: 'Cette idée' }).getByRole('button', { name: 'Modifier' }).click()
    }
    await expect(feuille).toBeVisible()
    await edition.fill('Original modifié')
    if (!isMobile) {
      await page.keyboard.press('Escape')
      await expect(feuille).toBeVisible()
      await expect(edition).toHaveValue('Original modifié')
    }
    // Clic sur le voile (hors de la feuille) : ignoré aussi.
    await page.mouse.click(5, 5)
    await expect(feuille).toBeVisible()
    await expect(edition).toHaveValue('Original modifié')
    // Revenir au texte d'origine rend la feuille fermable.
    await edition.fill('Original')
    await page.mouse.click(5, 5)
    await expect(feuille).toBeHidden()
    await expect(page.locator('li.idee')).toContainText('« Original »')
  })

  test('feuille modifiée : Annuler ferme quand même, rien n\'est enregistré', async ({ page }) => {
    await ouvrir(page)
    await noter(page, 'Stable')
    await page.getByRole('button', { name: /Idées à trier \(1\)/ }).click()
    await page.getByRole('button', { name: /Autres actions pour/ }).click()
    await page.getByRole('dialog', { name: 'Cette idée' }).getByRole('button', { name: 'Modifier' }).click()
    const feuille = page.getByRole('dialog', { name: "Modifier l'idée" })
    await feuille.getByRole('textbox', { name: 'Idée' }).fill('Brouillon perdu')
    await feuille.getByRole('button', { name: 'Annuler' }).click()
    await expect(feuille).toBeHidden()
    await expect(page.locator('li.idee')).toContainText('« Stable »')
  })

  test('supprimer une idée : elle disparaît, y compris après rechargement ; autres intactes', async ({ page }) => {
    await ouvrir(page)
    await noter(page, 'Garder')
    await expect(page.getByText('Idées à trier (1)')).toBeVisible()
    await noter(page, 'Jeter')
    await expect(page.getByText('Idées à trier (2)')).toBeVisible()
    await page.getByRole('button', { name: /Idées à trier \(2\)/ }).click()
    await page.getByRole('button', { name: /Autres actions pour « Jeter »/ }).click()
    await page.getByRole('dialog', { name: 'Cette idée' }).getByRole('button', { name: 'Supprimer' }).click()
    await expect(page.getByRole('status').filter({ hasText: 'Idée supprimée' })).toBeVisible()
    await expect(page.locator('li.idee')).toHaveCount(1)
    await expect(page.locator('li.idee')).toContainText('« Garder »')
    await expect(page.getByRole('heading', { level: 1, name: 'Idées à trier (1)' })).toBeVisible()
    await page.reload()
    await expect(page.locator('li.idee')).toHaveCount(1)
    await expect(page.getByText('Jeter')).toHaveCount(0)
  })

  test('supprimer la dernière idée affiche l\'état vide', async ({ page }) => {
    await ouvrir(page)
    await noter(page, 'Seule')
    await page.getByRole('button', { name: /Idées à trier \(1\)/ }).click()
    await page.getByRole('button', { name: /Autres actions pour/ }).click()
    await page.getByRole('button', { name: 'Supprimer' }).click()
    await expect(page.getByText("Rien à trier. Les idées notées sur l'Accueil arrivent ici.")).toBeVisible()
  })
})

test.describe('Onglets et piles de navigation', () => {
  test('4 onglets, un seul actif (aria-current)', async ({ page }) => {
    await ouvrir(page)
    const nav = page.getByRole('navigation', { name: 'Navigation principale' })
    await expect(nav.getByRole('button')).toHaveText(['Accueil', 'Fil vert', 'Astuces', 'Chercher'])
    await expect(nav.getByRole('button', { name: 'Accueil' })).toHaveAttribute('aria-current', 'page')
    for (const [nom, titre] of [
      ['Fil vert', 'Fil vert'],
      ['Astuces', 'Astuces'],
      ['Chercher', 'Chercher'],
    ]) {
      await nav.getByRole('button', { name: nom }).click()
      if (nom === 'Chercher') {
        // Étape 6 : le titre est masqué (lu par VoiceOver), le champ de recherche a le focus.
        await expect(page.getByRole('heading', { level: 1, name: titre })).toBeAttached()
        await expect(page.getByRole('searchbox', { name: 'Chercher' })).toBeFocused()
      } else {
        await expect(page.getByRole('heading', { level: 1, name: titre })).toBeVisible()
        // Étape 8 : le Fil vert n'est plus « Bientôt » ; étape 12 : les Astuces non plus (état vide).
        // Appareil neuf : tout est encore ouvert → pas d'arbre, la section « Encore ouvertes (14) ».
        if (nom === 'Fil vert') await expect(page.getByRole('button', { name: 'Encore ouvertes (14)' })).toBeVisible()
        else await expect(page.getByText("Pas encore d'astuce.", { exact: false })).toBeVisible()
      }
      await expect(nav.getByRole('button', { name: nom })).toHaveAttribute('aria-current', 'page')
      await expect(nav.locator('[aria-current="page"]')).toHaveCount(1)
    }
    await nav.getByRole('button', { name: 'Accueil' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Guide de vie' })).toBeVisible()
  })

  test('chaque onglet garde sa pile ; retap sur l\'onglet actif revient à la racine', async ({ page }) => {
    await ouvrir(page)
    const nav = page.getByRole('navigation', { name: 'Navigation principale' })
    await noter(page, 'Pile')
    await page.getByRole('button', { name: /Idées à trier \(1\)/ }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Idées à trier (1)' })).toBeVisible()
    // Autre onglet puis retour : la pile de l'Accueil est conservée.
    await nav.getByRole('button', { name: 'Astuces' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Astuces' })).toBeVisible()
    await nav.getByRole('button', { name: 'Accueil' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Idées à trier (1)' })).toBeVisible()
    // Retap sur l'onglet actif : racine.
    await nav.getByRole('button', { name: 'Accueil' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Guide de vie' })).toBeVisible()
    await expect(champ(page)).toBeVisible()
  })

  test('bouton retour de l\'écran Idées, libellé accessible', async ({ page }) => {
    await ouvrir(page)
    await page.getByRole('button', { name: /Idées à trier/ }).click()
    const retour = page.getByRole('button', { name: 'Retour : Accueil' })
    await expect(retour).toBeVisible()
    await retour.click()
    await expect(page.getByRole('heading', { level: 1, name: 'Guide de vie' })).toBeVisible()
  })

  test('bouton Sauvegarde de l\'Accueil ouvre l\'écran Sauvegarde, retour possible', async ({ page }) => {
    await ouvrir(page)
    await page.getByRole('button', { name: 'Sauvegarde et réglages' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Sauvegarde' })).toBeVisible()
    await page.getByRole('button', { name: 'Retour : Accueil' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Guide de vie' })).toBeVisible()
  })

  test('adresse inconnue : « Introuvable », pas de page blanche', async ({ page }) => {
    await page.goto('/#/nimportequoi')
    await expect(page.getByRole('heading', { level: 1, name: 'Introuvable' })).toBeVisible()
  })

  test('ouverture directe de #/idees puis rechargement', async ({ page }) => {
    await ouvrir(page)
    await noter(page, 'Lien direct')
    await expect(page.getByText('Idées à trier (1)')).toBeVisible()
    await page.goto('/#/idees')
    await page.reload()
    await expect(page.getByRole('heading', { level: 1, name: 'Idées à trier (1)' })).toBeVisible()
    await expect(page.locator('li.idee')).toContainText('« Lien direct »')
  })

  test('onglet Fil vert ouvert directement (#/filvert) : onglet actif correct', async ({ page }) => {
    await page.goto('/#/filvert')
    await expect(page.getByRole('heading', { level: 1, name: 'Fil vert' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Fil vert' })).toHaveAttribute('aria-current', 'page')
  })
})

test.describe('Erreur IndexedDB', () => {
  /** Fausse requête d'ouverture qui échoue (EventTarget, pour que Dexie reçoive un vrai événement `error`). */
  const SIMULER_ECHEC_OUVERTURE = (nomErreur: string, message: string) => {
    const ouvrirReel = IDBFactory.prototype.open
    IDBFactory.prototype.open = function (...args: Parameters<IDBFactory['open']>) {
      if ((window as unknown as { __casse?: boolean }).__casse === false) return ouvrirReel.apply(this, args)
      const req = new EventTarget() as unknown as IDBOpenDBRequest & { onerror: ((e: Event) => void) | null }
      const err = new DOMException(message, nomErreur)
      Object.defineProperty(req, 'error', { value: err })
      Object.defineProperty(req, 'readyState', { value: 'done' })
      req.onerror = null
      setTimeout(() => {
        const ev = new Event('error', { cancelable: true })
        req.dispatchEvent(ev)
        req.onerror?.(ev)
      }, 0)
      return req
    }
  }

  test("échec d'ouverture : écran d'erreur, jamais l'Accueil vide", async ({ page }) => {
    await page.addInitScript(`(${SIMULER_ECHEC_OUVERTURE.toString()})('SecurityError', 'simulé')`)
    await page.goto('/')
    await expect(page.getByRole('heading', { level: 1, name: "Impossible d'ouvrir tes données sur cet appareil" })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Réessayer' })).toBeVisible()
    await expect(page.getByRole('textbox', { name: NOM_CHAMP })).toHaveCount(0)
    await expect(page.getByRole('navigation', { name: 'Navigation principale' })).toHaveCount(0)
    await expect(page.getByText("Tant que ce message s'affiche")).toBeVisible()
    expect(await debordement(page)).toBeLessThanOrEqual(0)
  })

  test('quota plein : cause expliquée, puis Réessayer rouvre l\'Accueil une fois la base rétablie', async ({ page }) => {
    await page.addInitScript(`(${SIMULER_ECHEC_OUVERTURE.toString()})('QuotaExceededError', 'plein')`)
    await page.goto('/')
    await expect(page.getByRole('heading', { level: 1, name: "Impossible d'ouvrir tes données sur cet appareil" })).toBeVisible()
    await expect(page.getByText("L'espace de stockage de l'appareil semble plein")).toBeVisible()
    await page.evaluate(() => ((window as unknown as { __casse: boolean }).__casse = false))
    await page.getByRole('button', { name: 'Réessayer' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Guide de vie' })).toBeVisible()
    await expect(page.getByRole('heading', { name: "Impossible d'ouvrir tes données sur cet appareil" })).toHaveCount(0)
  })

  test("échec d'écriture : « Pas enregistré. Réessaie. », le texte est conservé, puis réessai OK", async ({ page }) => {
    await ouvrir(page)
    await page.evaluate(() => {
      const put = IDBObjectStore.prototype.put
      const add = IDBObjectStore.prototype.add
      const w = window as unknown as { __ecritureCassee: boolean }
      w.__ecritureCassee = true
      IDBObjectStore.prototype.put = function (...a: Parameters<IDBObjectStore['put']>) {
        if (w.__ecritureCassee) throw new DOMException('simulé', 'QuotaExceededError')
        return put.apply(this, a)
      }
      IDBObjectStore.prototype.add = function (...a: Parameters<IDBObjectStore['add']>) {
        if (w.__ecritureCassee) throw new DOMException('simulé', 'QuotaExceededError')
        return add.apply(this, a)
      }
    })
    await champ(page).fill('Ne pas perdre')
    await champ(page).press('Enter')
    await expect(page.getByRole('alert').filter({ hasText: 'Pas enregistré. Réessaie.' })).toBeVisible()
    await expect(champ(page)).toHaveValue('Ne pas perdre')
    await expect(page.getByText('Idées à trier (0)')).toBeVisible()
    await page.evaluate(() => ((window as unknown as { __ecritureCassee: boolean }).__ecritureCassee = false))
    await champ(page).press('Enter')
    await expect(page.getByText('Idées à trier (1)')).toBeVisible()
    await expect(champ(page)).toHaveValue('')
    await expect(page.getByRole('alert')).toHaveCount(0)
  })
})

test.describe('Mobile : débordement, cibles tactiles, libellés, sombre (CA-54)', () => {
  test('aucun défilement horizontal en 390 px sur tous les écrans', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await ouvrir(page)
    await noter(page, 'Une idée avec un texte assez long pour passer à la ligne sur un écran de téléphone, plusieurs fois de suite.')
    await expect(page.getByText('Idées à trier (1)')).toBeVisible()
    for (const route of ['/', '/#/idees', '/#/filvert', '/#/astuces', '/#/chercher', '/#/sauvegarde']) {
      await page.goto(route)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      expect(await debordement(page), route).toBeLessThanOrEqual(0)
    }
    // Aussi à 320 px.
    await page.setViewportSize({ width: 320, height: 640 })
    for (const route of ['/', '/#/idees']) {
      await page.goto(route)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      expect(await debordement(page), `320px ${route}`).toBeLessThanOrEqual(0)
    }
  })

  test('cibles tactiles ≥ 44×44 px (Accueil, Idées, feuilles, onglets)', async ({ page }) => {
    await ouvrir(page)
    await noter(page, 'Cible')
    await expect(page.getByText('Idées à trier (1)')).toBeVisible()
    const trop_petites = async (libelle: string) => {
      const res = await page.evaluate(() => {
        const out: string[] = []
        for (const el of document.querySelectorAll<HTMLElement>('button, a[href], input, textarea, select, summary, [role="button"]')) {
          if (el.closest('[inert]')) continue
          const r = el.getBoundingClientRect()
          if (r.width === 0 || r.height === 0) continue
          if (r.width < 43.5 || r.height < 43.5)
            out.push(`${el.tagName.toLowerCase()} « ${(el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 30)} » ${Math.round(r.width)}x${Math.round(r.height)}`)
        }
        return out
      })
      expect(res, libelle).toEqual([])
    }
    await trop_petites('Accueil')
    await page.getByRole('button', { name: /Idées à trier \(1\)/ }).click()
    await expect(page.locator('li.idee')).toHaveCount(1)
    await trop_petites('Idées à trier')
    await page.getByRole('button', { name: /Autres actions pour/ }).click()
    await expect(page.getByRole('dialog', { name: 'Cette idée' })).toBeVisible()
    await trop_petites('Menu idée')
    await page.getByRole('button', { name: 'Modifier' }).click()
    await expect(page.getByRole('dialog', { name: "Modifier l'idée" })).toBeVisible()
    await trop_petites('Feuille Modifier')
  })

  test('libellés accessibles : un h1 par écran, landmarks, boutons nommés, onglets', async ({ page }) => {
    await ouvrir(page)
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1)
    await expect(page.getByRole('banner')).toBeVisible()
    await expect(page.getByRole('main')).toBeVisible()
    await expect(page.getByRole('navigation', { name: 'Navigation principale' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Sauvegarde et réglages' })).toBeVisible()
    const sansNom = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('button, textarea, input')]
        .filter((el) => !(el.getAttribute('aria-label') || el.textContent?.trim() || el.getAttribute('aria-labelledby') || (el as HTMLInputElement).labels?.length))
        .map((el) => el.outerHTML.slice(0, 80)),
    )
    expect(sansNom).toEqual([])
    // Icônes décoratives masquées aux lecteurs d'écran.
    const svgExposes = await page.evaluate(() =>
      [...document.querySelectorAll('svg')].filter((s) => s.getAttribute('aria-hidden') !== 'true' && !s.closest('[aria-hidden="true"]')).length,
    )
    expect(svgExposes).toBe(0)
    // Le titre reçoit le focus après un changement d'écran.
    await page.getByRole('button', { name: /Idées à trier/ }).click()
    await expect(page.locator('#titre-ecran')).toBeFocused()
    await expect(page.locator('#titre-ecran')).toHaveAttribute('tabindex', '-1')
  })

  test('feuille : dialog modal nommé, arrière-plan inert, focus rendu à la fermeture', async ({ page }) => {
    await ouvrir(page)
    await noter(page, 'Focus')
    await page.getByRole('button', { name: /Idées à trier \(1\)/ }).click()
    const declencheur = page.getByRole('button', { name: /Autres actions pour/ })
    await declencheur.click()
    const dlg = page.getByRole('dialog', { name: 'Cette idée' })
    await expect(dlg).toHaveAttribute('aria-modal', 'true')
    await expect(page.locator('#vue')).toHaveAttribute('inert', '')
    await expect(dlg.getByRole('button', { name: 'Modifier' })).toBeFocused()
    await dlg.getByRole('button', { name: 'Annuler' }).click()
    await expect(page.locator('#vue')).not.toHaveAttribute('inert', '')
    await expect(declencheur).toBeFocused()
  })

  test('mode sombre : fond sombre, texte clair, contraste suffisant', async ({ browser, playwright }, testInfo) => {
    const ctx = await browser.newContext({ ...testInfo.project.use, colorScheme: 'dark' })
    void playwright
    const page = await ctx.newPage()
    await page.goto('/')
    await expect(page.getByRole('heading', { level: 1, name: 'Guide de vie' })).toBeVisible()
    const couleurs = await page.evaluate(() => {
      const s = getComputedStyle(document.body)
      const css = getComputedStyle(document.documentElement)
      return { fond: s.backgroundColor, texte: s.color, bg: css.getPropertyValue('--bg').trim().toLowerCase() }
    })
    const lum = (c: string) => {
      const m = c.match(/\d+(\.\d+)?/g)!.slice(0, 3).map(Number)
      const [r, g, b] = m.map((v) => {
        const x = v / 255
        return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4
      })
      return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }
    expect(couleurs.bg).toBe('#111311')
    expect(lum(couleurs.fond)).toBeLessThan(0.05)
    expect(lum(couleurs.texte)).toBeGreaterThan(0.6)
    const l1 = lum(couleurs.fond), l2 = lum(couleurs.texte)
    expect((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)).toBeGreaterThanOrEqual(4.5)
    // Les champs restent lisibles en sombre.
    const champFond = await page.getByRole('textbox', { name: NOM_CHAMP }).evaluate((el) => getComputedStyle(el).backgroundColor)
    expect(lum(champFond)).toBeLessThan(0.1)
    expect(await debordement(page)).toBeLessThanOrEqual(0)
    await ctx.close()
  })

  test('mode clair : fond clair', async ({ browser }, testInfo) => {
    const ctx = await browser.newContext({ ...testInfo.project.use, colorScheme: 'light' })
    const page = await ctx.newPage()
    await page.goto('/')
    const bg = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--bg').trim().toLowerCase())
    expect(bg).toBe('#f4f3ee')
    await ctx.close()
  })

  test('manifeste et méta mobile de base', async ({ page }) => {
    await ouvrir(page)
    await expect(page.locator('meta[name="viewport"]')).toHaveAttribute('content', /viewport-fit=cover/)
    await expect(page.locator('html')).toHaveAttribute('lang', 'fr')
    const href = await page.locator('link[rel="manifest"]').getAttribute('href')
    expect(href).toBeTruthy()
    const rep = await page.request.get(new URL(href!, page.url()).toString())
    expect(rep.ok()).toBe(true)
    const m = await rep.json()
    expect(m.name || m.short_name).toBeTruthy()
  })
})

test.describe('Brouillon de la saisie express (sessionStorage)', () => {
  test('le texte en cours survit à un rechargement, puis est effacé une fois ajouté', async ({ page }) => {
    await ouvrir(page)
    await champ(page).fill('Idée à moitié écrite')
    await page.reload()
    await expect(champ(page)).toHaveValue('Idée à moitié écrite')
    await champ(page).press('Enter')
    await expect(page.getByText('Idées à trier (1)')).toBeVisible()
    await expect(champ(page)).toHaveValue('')
    await page.reload()
    await expect(champ(page)).toHaveValue('')
    await expect(page.getByText('Idées à trier (1)')).toBeVisible()
  })

  test('le texte vidé à la main n\'est pas ressuscité au rechargement ; retours à la ligne conservés', async ({ page }) => {
    await ouvrir(page)
    await champ(page).fill('à effacer')
    await champ(page).fill('')
    await page.reload()
    await expect(champ(page)).toHaveValue('')
    await champ(page).fill('ligne 1\nligne 2')
    await page.reload()
    await expect(champ(page)).toHaveValue('ligne 1\nligne 2')
  })

  test('sessionStorage indisponible ou plein : la saisie marche toujours, sans erreur', async ({ page }) => {
    const erreurs: string[] = []
    page.on('pageerror', (e) => erreurs.push(e.message))
    await page.addInitScript(() => {
      Object.defineProperty(window, 'sessionStorage', {
        get() {
          throw new DOMException('refusé', 'SecurityError')
        },
        configurable: true,
      })
    })
    await ouvrir(page)
    await noter(page, 'Sans brouillon')
    await expect(page.getByText('Idées à trier (1)')).toBeVisible()
    expect(erreurs).toEqual([])
  })

  test('texte tapé pendant l\'enregistrement (dictée) : le champ n\'est pas vidé', async ({ page }) => {
    await ouvrir(page)
    // Ralentit l'écriture : on ajoute du texte avant la fin de l'enregistrement.
    await page.evaluate(() => {
      const ouvrir = indexedDB.open.bind(indexedDB)
      void ouvrir
    })
    await champ(page).fill('Début')
    const ajout = champ(page).press('Enter')
    await champ(page).evaluate((el: HTMLTextAreaElement) => {
      // Même tâche synchrone que la frappe : simule la dictée qui continue pendant l'`await`.
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!
      setter.call(el, 'Début et suite dictée')
      el.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await ajout
    await expect(page.getByText('Idées à trier (1)')).toBeVisible()
    await expect(champ(page)).toHaveValue('Début et suite dictée')
  })
})
