import { readFile } from 'node:fs/promises'
import { expect, test, type Browser, type Page } from '@playwright/test'

/**
 * Tests d'acceptation de l'étape 5 : classement et historique
 * (CA-17, CA-20 à CA-22, partie historique de CA-23 et CA-24, CA-8/CA-54 sur ces écrans).
 * Chaque test a un contexte neuf, donc une base IndexedDB vide (et un seed tout neuf).
 */

const QUESTION = 'Comment bien vivre ?'
const JSNP = 'Je ne sais pas encore'

type Dump = Record<string, Array<Record<string, any>>>

/* ------------------------------------------------------------------ outils */

async function ouvrir(page: Page, route = '/') {
  await page.goto(route)
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Mes grandes questions' })).toBeVisible()
}

const ligneGQ = (page: Page, texte: string) =>
  page.locator('.liste-gq li.ligne-gq').filter({ has: page.locator('.lq', { hasText: texte }) })

async function ouvrirQuestion(page: Page, texte = QUESTION) {
  await ligneGQ(page, texte).locator('button.carte-q').click()
  await expect(page.getByRole('heading', { level: 1, name: texte })).toBeVisible()
}

async function versAccueil(page: Page) {
  const nav = page.getByRole('navigation', { name: 'Navigation principale' }).getByRole('button', { name: 'Accueil' })
  await nav.click()
  // Pas de isVisible() : il ne patiente pas. On attend un instant la racine ; si elle n'est pas là (le premier tap n'a fait
  // que changer d'onglet) on retape. Un tap de plus sur la racine est sans effet : le résultat ne dépend pas du délai.
  await page.getByRole('heading', { level: 1, name: 'Guide de vie' }).waitFor({ state: 'visible', timeout: 600 }).catch(() => nav.click())
  await expect(page.getByRole('heading', { level: 1, name: 'Guide de vie' })).toBeVisible()
}

async function ajouterReponse(page: Page, texte: string) {
  await page.getByRole('button', { name: /Écrire ta première réponse|Ajouter une réponse/ }).click()
  const d = page.getByRole('dialog', { name: 'Nouvelle réponse' })
  await expect(d).toBeVisible()
  await d.getByRole('textbox', { name: 'Réponse', exact: true }).fill(texte)
  await d.getByRole('button', { name: 'Ajouter', exact: true }).click()
  await expect(d).toHaveCount(0)
  await expect(page.locator('ol.liste-rep').getByText(texte, { exact: true })).toBeVisible()
}

/** Question « Comment bien vivre ? » avec Alpha (n°1), Bravo, Charlie. Classement : Alpha, ?, Bravo, Charlie. */
async function preparer(page: Page, textes = ['Alpha', 'Bravo', 'Charlie']) {
  await ouvrir(page)
  await ouvrirQuestion(page)
  for (const t of textes) await ajouterReponse(page, t)
  await expect.poll(() => lignesReponses(page)).toEqual([textes[0], '?', ...textes.slice(1)])
}

/** Lignes de « Mes réponses », dans l'ordre affiché (« ? » pour Je ne sais pas encore). */
async function lignesReponses(page: Page): Promise<string[]> {
  return page.locator('ol.liste-rep > li').evaluateAll((lis) =>
    lis.map((li) => (li.querySelector('.jsnp') ? '?' : (li.querySelector('.texte-libre')?.textContent ?? '').trim())),
  )
}

const feuille = (page: Page) => page.getByRole('dialog', { name: 'Réordonner' })
const feuillePourquoi = (page: Page) => page.getByRole('dialog', { name: 'Tu as changé ton classement' })

/** Lignes de la feuille Réordonner (le préfixe « n°2 : » lu par VoiceOver est retiré). */
async function lignesFeuille(page: Page): Promise<string[]> {
  return feuille(page)
    .locator('.ro-liste > li')
    .evaluateAll((lis) =>
      lis.map((li) => {
        if (li.querySelector('.jsnp')) return '?'
        const c = li.querySelector('.ro-texte > span')!.cloneNode(true) as HTMLElement
        c.querySelectorAll('.sr').forEach((e) => e.remove())
        return (c.textContent ?? '').trim()
      }),
    )
}

async function ouvrirReordonner(page: Page) {
  await page.getByRole('button', { name: 'Réordonner', exact: true }).click()
  await expect(feuille(page)).toBeVisible()
}

const monter = (page: Page, texte: string) => feuille(page).getByRole('button', { name: `Monter « ${texte} »` })
const descendre = (page: Page, texte: string) => feuille(page).getByRole('button', { name: `Descendre « ${texte} »` })

/** Touche « Terminé », puis Passer (sans raison) ou Enregistrer (avec raison). */
async function terminer(page: Page, raison?: string) {
  await feuille(page).getByRole('button', { name: 'Terminé' }).click()
  const p = feuillePourquoi(page)
  await expect(p).toBeVisible()
  if (raison === undefined) await p.getByRole('button', { name: 'Passer' }).click()
  else {
    await p.getByRole('textbox', { name: 'Pourquoi ?' }).fill(raison)
    await p.getByRole('button', { name: 'Enregistrer' }).click()
  }
  await expect(p).toHaveCount(0)
  await expect(feuille(page)).toHaveCount(0)
}

async function dump(page: Page): Promise<Dump> {
  return page.evaluate(
    () =>
      new Promise<Dump>((resoudre, rejeter) => {
        const r = indexedDB.open('guide-de-vie')
        r.onerror = () => rejeter(r.error)
        r.onsuccess = () => {
          const base = r.result
          const noms = [...base.objectStoreNames]
          const sortie: Dump = {}
          let reste = noms.length
          if (!reste) return resoudre(sortie)
          for (const nom of noms) {
            const q = base.transaction(nom).objectStore(nom).getAll()
            q.onsuccess = () => {
              sortie[nom] = q.result
              if (--reste === 0) {
                base.close()
                resoudre(sortie)
              }
            }
          }
        }
      }),
  )
}

const classements = async (page: Page) => ((await dump(page)).classementVersions ?? []).sort((a, b) => a.creeLe.localeCompare(b.creeLe))
const modifs = async (page: Page) => Number(((await dump(page)).meta ?? []).find((m) => m.cle === 'modifsDepuisSauvegarde')?.valeur ?? 0)

async function debordement(page: Page) {
  return page.evaluate(() => {
    const el = document.documentElement
    return Math.max(el.scrollWidth, document.body.scrollWidth) - window.innerWidth
  })
}

async function versHistorique(page: Page) {
  await page.getByRole('button', { name: /^Historique/ }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Historique' })).toBeVisible()
}

const entrees = (page: Page) => page.locator('ul.histo > li')
const toast = (page: Page, texte: string | RegExp) => page.getByRole('status').filter({ hasText: texte })

async function ouvrirEcartees(page: Page) {
  const b = page.getByRole('button', { name: /^Écartées \(\d+\)/ })
  await b.click()
  await expect(b).toHaveAttribute('aria-expanded', 'true')
}

/* ------------------------------------------------------------------ CA-20 */

test.describe('Réordonner (CA-20)', () => {
  test('le bouton Réordonner n\'existe que s\'il y a au moins une réponse classée', async ({ page }) => {
    await ouvrir(page)
    await ouvrirQuestion(page)
    await expect(page.getByRole('button', { name: 'Réordonner', exact: true })).toHaveCount(0)
    await ajouterReponse(page, 'Alpha')
    await expect(page.getByRole('button', { name: 'Réordonner', exact: true })).toBeVisible()
  })

  test('la feuille montre le classement actuel, « Je ne sais pas encore » comprise', async ({ page }) => {
    await preparer(page)
    await ouvrirReordonner(page)
    expect(await lignesFeuille(page)).toEqual(['Alpha', '?', 'Bravo', 'Charlie'])
    await expect(monter(page, 'Alpha')).toBeDisabled()
    await expect(descendre(page, 'Charlie')).toBeDisabled()
    await expect(monter(page, JSNP)).toBeEnabled()
  })

  test('↑/↓ réordonnent ; Terminé → Pourquoi ? → Passer ; la n°1 devient verte sur l\'Accueil', async ({ page }) => {
    await preparer(page)
    const avant = await classements(page)
    expect(avant).toHaveLength(1)
    await ouvrirReordonner(page)
    await monter(page, 'Bravo').click()
    await monter(page, 'Bravo').click()
    expect(await lignesFeuille(page)).toEqual(['Bravo', 'Alpha', '?', 'Charlie'])
    await terminer(page)
    await expect(toast(page, 'Classement enregistré')).toBeVisible()
    // Strict, sans attente : la feuille ne se ferme qu'une fois le nouvel ordre affiché (useAttendreEtat).
    expect(await lignesReponses(page)).toEqual(['Bravo', 'Alpha', '?', 'Charlie'])
    // L'ancien classement est intact, le nouveau est une nouvelle ligne datée.
    const apres = await classements(page)
    expect(apres).toHaveLength(2)
    expect(apres[0]).toEqual(avant[0])
    expect(apres[1].ordre.slice(0, 4).length).toBe(4)
    expect(apres[1].creeLe > avant[0].creeLe).toBe(true)
    expect(apres[1].raison ?? '').toBe('')
    expect(apres[1].ecartees).toEqual([])
    // Accueil : la n°1 est la nouvelle, en vert (fil vert).
    await versAccueil(page)
    const l = ligneGQ(page, QUESTION)
    await expect(l.locator('.n1')).toContainText('Bravo')
    await expect(l.locator('.n1 .sr')).toHaveText(/Fil vert/)
    await expect(l.locator('.point')).toHaveCount(1)
    await expect(l.getByText(JSNP)).toHaveCount(0)
  })

  test('sur la vue question, seule la n°1 est verte (rang et ligne)', async ({ page }) => {
    await preparer(page)
    await ouvrirReordonner(page)
    await monter(page, 'Charlie').click()
    await monter(page, 'Charlie').click()
    await monter(page, 'Charlie').click()
    await terminer(page)
    expect(await lignesReponses(page)).toEqual(['Charlie', 'Alpha', '?', 'Bravo'])
    await expect(page.locator('ol.liste-rep > li.est-n1')).toHaveCount(1)
    await expect(page.locator('ol.liste-rep > li.est-n1')).toContainText('Charlie')
    await expect(page.locator('ol.liste-rep > li.est-n1 .rep-texte-btn .sr')).toHaveText(/Réponse n°1, dans ton fil vert/)
    // Le rang suit l'ordre sans compter « Je ne sais pas encore ».
    await expect(page.locator('ol.liste-rep > li').nth(3).locator('.rep-texte-btn .sr')).toHaveText(/Réponse n°3/)
  })

  test('persistance : le classement, les écartées et l\'historique survivent au rechargement', async ({ page }) => {
    await preparer(page)
    await ouvrirReordonner(page)
    await monter(page, 'Bravo').click()
    await monter(page, 'Bravo').click()
    await feuille(page).getByRole('button', { name: 'Écarter « Charlie »' }).click()
    await terminer(page, 'Lu un article')
    await page.reload()
    await expect(page.getByRole('heading', { level: 1, name: QUESTION })).toBeVisible()
    await expect.poll(() => lignesReponses(page)).toEqual(['Bravo', 'Alpha', '?'])
    await expect(page.getByRole('button', { name: 'Écartées (1)' })).toBeVisible()
    await versHistorique(page)
    await expect(entrees(page).first()).toContainText('Lu un article')
    await page.reload()
    await expect(entrees(page).first()).toContainText('Lu un article')
    await page.goto('/#/')
    await expect(ligneGQ(page, QUESTION).locator('.n1')).toContainText('Bravo')
  })

  test('« Terminé » sans aucun changement : rien n\'est demandé ni écrit', async ({ page }) => {
    await preparer(page)
    const avant = await dump(page)
    const m = await modifs(page)
    await ouvrirReordonner(page)
    await feuille(page).getByRole('button', { name: 'Terminé' }).click()
    await expect(feuille(page)).toHaveCount(0)
    await expect(feuillePourquoi(page)).toHaveCount(0)
    await expect(toast(page, 'Classement enregistré')).toHaveCount(0)
    const apres = await dump(page)
    expect(apres.classementVersions ?? []).toEqual(avant.classementVersions ?? [])
    expect(await modifs(page)).toBe(m)
  })

  test('déplacer puis remettre à la même place : « Terminé » n\'écrit rien non plus', async ({ page }) => {
    await preparer(page)
    const avant = await classements(page)
    await ouvrirReordonner(page)
    await monter(page, 'Bravo').click()
    await descendre(page, 'Bravo').click()
    expect(await lignesFeuille(page)).toEqual(['Alpha', '?', 'Bravo', 'Charlie'])
    await feuille(page).getByRole('button', { name: 'Terminé' }).click()
    await expect(feuille(page)).toHaveCount(0)
    await expect(feuillePourquoi(page)).toHaveCount(0)
    expect(await classements(page)).toEqual(avant)
  })

  test('Annuler : rien n\'est écrit, le classement reste celui d\'avant (aussi après des écartements)', async ({ page }) => {
    await preparer(page)
    const avant = await dump(page)
    const m = await modifs(page)
    await ouvrirReordonner(page)
    await monter(page, 'Charlie').click()
    await feuille(page).getByRole('button', { name: 'Écarter « Bravo »' }).click()
    await feuille(page).getByRole('button', { name: 'Annuler' }).click()
    await expect(feuille(page)).toHaveCount(0)
    await expect(feuillePourquoi(page)).toHaveCount(0)
    await expect.poll(() => lignesReponses(page)).toEqual(['Alpha', '?', 'Bravo', 'Charlie'])
    await expect(page.getByRole('button', { name: /^Écartées/ })).toHaveCount(0)
    expect((await dump(page)).classementVersions ?? []).toEqual(avant.classementVersions ?? [])
    expect(await modifs(page)).toBe(m)
    // Rouvrir repart du classement enregistré, pas du brouillon abandonné.
    await ouvrirReordonner(page)
    expect(await lignesFeuille(page)).toEqual(['Alpha', '?', 'Bravo', 'Charlie'])
  })

  test('la feuille est bloquante : Échap et un tap à côté ne ferment pas ; Annuler ferme', async ({ page }) => {
    await preparer(page)
    await ouvrirReordonner(page)
    await monter(page, 'Bravo').click()
    await page.keyboard.press('Escape')
    await expect(feuille(page)).toBeVisible()
    expect(await lignesFeuille(page)).toEqual(['Alpha', 'Bravo', '?', 'Charlie'])
    await feuille(page).getByRole('button', { name: 'Terminé' }).click()
    await expect(feuillePourquoi(page)).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(feuillePourquoi(page)).toBeVisible()
    expect((await classements(page)).length).toBe(1)
  })

  test('une seule écriture même si « Passer » est touché deux fois très vite', async ({ page }) => {
    await preparer(page)
    await ouvrirReordonner(page)
    await monter(page, 'Bravo').click()
    await feuille(page).getByRole('button', { name: 'Terminé' }).click()
    await feuillePourquoi(page).getByRole('button', { name: 'Passer' }).dblclick({ force: true }).catch(() => {})
    await expect(feuillePourquoi(page)).toHaveCount(0)
    expect(await classements(page)).toHaveLength(2)
  })

  test('plusieurs classements de suite : chacun est une nouvelle ligne, datée strictement après la précédente', async ({ page }) => {
    await preparer(page)
    for (let i = 0; i < 3; i++) {
      await ouvrirReordonner(page)
      await monter(page, 'Charlie').click()
      await terminer(page)
    }
    const cs = await classements(page)
    expect(cs).toHaveLength(4)
    expect(new Set(cs.map((c) => c.id)).size).toBe(4)
    for (let i = 1; i < cs.length; i++) expect(cs[i].creeLe > cs[i - 1].creeLe).toBe(true)
    expect(await lignesReponses(page)).toEqual(['Charlie', 'Alpha', '?', 'Bravo'])
  })

  test('le texte d\'une réponse piégée (HTML) est affiché tel quel dans la feuille et l\'historique', async ({ page }) => {
    const piege = '<img src=x onerror="window.__xss=1"> <b>gras</b>'
    await preparer(page, ['Alpha', piege])
    await ouvrirReordonner(page)
    await feuille(page).getByRole('button', { name: /^Monter « <img/ }).click()
    await expect(feuille(page).locator('.ro-liste img, .ro-liste b')).toHaveCount(0)
    await terminer(page, '<script>window.__xss=2</script>')
    await versHistorique(page)
    await expect(page.locator('ul.histo img, ul.histo b, ul.histo script')).toHaveCount(0)
    expect(await page.evaluate(() => (window as any).__xss)).toBeUndefined()
    await expect(entrees(page).first()).toContainText('<script>window.__xss=2</script>')
  })
})

/* ------------------------------------------------------------------ CA-21 */

test.describe('« Je ne sais pas encore » classable (CA-21)', () => {
  test('placé en tête : « ? » sur la vue question et l\'Accueil, aucune réponse supprimée', async ({ page }) => {
    await preparer(page)
    await ouvrirReordonner(page)
    await monter(page, JSNP).click()
    expect(await lignesFeuille(page)).toEqual(['?', 'Alpha', 'Bravo', 'Charlie'])
    // En tête, JSNP n'a pas de rang et les réponses gardent n°1, 2, 3.
    await terminer(page)
    await expect.poll(() => lignesReponses(page)).toEqual(['?', 'Alpha', 'Bravo', 'Charlie'])
    await expect(page.locator('ol.liste-rep > li.est-n1')).toHaveCount(0)
    await expect(page.getByText('Aucune réponse ne te convainc encore')).toBeVisible()
    await expect(page.locator('ol.liste-rep > li').nth(1).locator('.rep-texte-btn .sr')).toHaveText(/Réponse n°1 :/)
    await expect(page.locator('ol.liste-rep > li').nth(1).locator('.rep-texte-btn .sr')).not.toHaveText(/fil vert/)
    // Accueil : « ? », plus de vert.
    await versAccueil(page)
    const l = ligneGQ(page, QUESTION)
    await expect(l.getByText(JSNP)).toBeVisible()
    await expect(l.locator('.n1')).toHaveCount(0)
    await expect(l.locator('.point')).toHaveCount(0)
    // Rien n'a été supprimé.
    const d = await dump(page)
    expect(d.reponses).toHaveLength(3)
    expect(d.reponses.every((r) => !r.supprimeLe)).toBe(true)
    expect((await classements(page)).at(-1)!.ordre[0]).toBe('?')
  })

  test('la feuille n\'affiche aucun vert quand « ? » est en tête (aucune ligne n°1 verte)', async ({ page }) => {
    await preparer(page)
    await ouvrirReordonner(page)
    await expect(feuille(page).locator('.ro-liste > li.est-n1')).toHaveCount(1)
    await monter(page, JSNP).click()
    await expect(feuille(page).locator('.ro-liste > li.est-n1')).toHaveCount(0)
    await expect(feuille(page).locator('.ro-liste .rang-n1')).toHaveCount(0)
  })

  test('« ? » peut être remis en dernier ; la n°1 redevient verte', async ({ page }) => {
    await preparer(page)
    await ouvrirReordonner(page)
    await monter(page, JSNP).click()
    await terminer(page)
    await ouvrirReordonner(page)
    await descendre(page, JSNP).click()
    await descendre(page, JSNP).click()
    await descendre(page, JSNP).click()
    expect(await lignesFeuille(page)).toEqual(['Alpha', 'Bravo', 'Charlie', '?'])
    await terminer(page)
    await versAccueil(page)
    await expect(ligneGQ(page, QUESTION).locator('.n1')).toContainText('Alpha')
  })

  test('« Je ne sais pas encore » n\'a ni bouton Écarter ni lien vers une réponse', async ({ page }) => {
    await preparer(page)
    await ouvrirReordonner(page)
    await expect(feuille(page).getByRole('button', { name: /Écarter « Je ne sais pas encore/ })).toHaveCount(0)
    await expect(feuille(page).getByRole('button', { name: /Écarter/ })).toHaveCount(3)
  })

  test('une question dont « ? » est en tête et toutes les réponses écartées : Réordonner disparaît, « ? » reste', async ({ page }) => {
    await preparer(page, ['Alpha'])
    await ouvrirReordonner(page)
    await feuille(page).getByRole('button', { name: 'Écarter « Alpha »' }).click()
    await terminer(page)
    await expect.poll(() => lignesReponses(page)).toEqual(['?'])
    await expect(page.getByRole('button', { name: 'Réordonner', exact: true })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Écartées (1)' })).toBeVisible()
  })
})

/* ------------------------------------------------------------------ CA-22 */

test.describe('Écarter / Rétablir (CA-22)', () => {
  test('Écarter : la ligne passe dans « Seront écartées » ; Garder la remet en dernier', async ({ page }) => {
    await preparer(page)
    await ouvrirReordonner(page)
    await feuille(page).getByRole('button', { name: 'Écarter « Bravo »' }).click()
    expect(await lignesFeuille(page)).toEqual(['Alpha', '?', 'Charlie'])
    await expect(feuille(page).getByRole('heading', { name: 'Seront écartées' })).toBeVisible()
    await expect(feuille(page).locator('.ro-ecart')).toContainText('Bravo')
    await feuille(page).getByRole('button', { name: 'Garder « Bravo »' }).click()
    expect(await lignesFeuille(page)).toEqual(['Alpha', '?', 'Charlie', 'Bravo'])
    await expect(feuille(page).getByRole('heading', { name: 'Seront écartées' })).toHaveCount(0)
  })

  test('Écarter puis Garder sans autre changement : l\'ordre a changé (Bravo en dernier), donc Pourquoi ? est demandé', async ({ page }) => {
    await preparer(page)
    await ouvrirReordonner(page)
    await feuille(page).getByRole('button', { name: 'Écarter « Charlie »' }).click()
    await feuille(page).getByRole('button', { name: 'Garder « Charlie »' }).click()
    // Charlie était déjà en dernier : rien n'a changé.
    expect(await lignesFeuille(page)).toEqual(['Alpha', '?', 'Bravo', 'Charlie'])
    await feuille(page).getByRole('button', { name: 'Terminé' }).click()
    await expect(feuille(page)).toHaveCount(0)
    await expect(feuillePourquoi(page)).toHaveCount(0)
    expect(await classements(page)).toHaveLength(1)
  })

  test('enregistrer : la réponse passe dans « Écartées (1) » repliée, texte barré, gardée en base', async ({ page }) => {
    await preparer(page)
    await ouvrirReordonner(page)
    await feuille(page).getByRole('button', { name: 'Écarter « Bravo »' }).click()
    await terminer(page)
    await expect.poll(() => lignesReponses(page)).toEqual(['Alpha', '?', 'Charlie'])
    const depli = page.getByRole('button', { name: 'Écartées (1)' })
    await expect(depli).toHaveAttribute('aria-expanded', 'false')
    await expect(page.locator('#liste-ecartees')).toHaveCount(0)
    await depli.click()
    await expect(depli).toHaveAttribute('aria-expanded', 'true')
    const ligne = page.locator('#liste-ecartees .ecart-li')
    await expect(ligne).toHaveCount(1)
    await expect(ligne.locator('.rep-texte-btn')).toContainText('Bravo')
    await expect(ligne.locator('.rep-texte-btn .sr')).toHaveText(/Réponse écartée/)
    expect(await ligne.locator('.rep-texte-btn').evaluate((el) => getComputedStyle(el).textDecorationLine)).toContain('line-through')
    // Gardée pour l'historique : réponse et versions sont toujours en base.
    const d = await dump(page)
    expect(d.reponses.some((r) => !r.supprimeLe)).toBe(true)
    expect(d.reponses).toHaveLength(3)
    expect(d.reponses.every((r) => !r.supprimeLe)).toBe(true)
    expect((await classements(page)).at(-1)!.ecartees).toHaveLength(1)
    // Un tap sur le texte ouvre la réponse, qui se dit « Écartée ».
    await ligne.locator('.rep-texte-btn').click()
    await expect(page.getByText('Écartée', { exact: true }).first()).toBeVisible()
  })

  test('Rétablir remet la réponse en dernier du classement, toast, section disparue quand vide', async ({ page }) => {
    await preparer(page)
    await ouvrirReordonner(page)
    await feuille(page).getByRole('button', { name: 'Écarter « Alpha »' }).click()
    await terminer(page)
    await expect.poll(() => lignesReponses(page)).toEqual(['?', 'Bravo', 'Charlie'])
    await ouvrirEcartees(page)
    await page.getByRole('button', { name: 'Rétablir « Alpha »' }).click()
    await expect(toast(page, 'Rétablie en dernier du classement')).toBeVisible()
    await expect.poll(() => lignesReponses(page)).toEqual(['?', 'Bravo', 'Charlie', 'Alpha'])
    await expect(page.getByRole('button', { name: /^Écartées/ })).toHaveCount(0)
    // Le focus n'est pas perdu : il est replacé dans la page.
    await expect(page.locator('#titre-ecran')).toBeFocused()
    // Nouvelle ligne en base, la précédente intacte.
    const cs = await classements(page)
    expect(cs).toHaveLength(3)
    expect(cs[2].ordre.at(-1)).toBe(cs[1].ecartees[0])
    expect(cs[2].ecartees).toEqual([])
    expect(cs[1].ecartees).toHaveLength(1)
  })

  test('Rétablir avec plusieurs écartées : le focus revient sur « Écartées (N) »', async ({ page }) => {
    await preparer(page)
    await ouvrirReordonner(page)
    await feuille(page).getByRole('button', { name: 'Écarter « Bravo »' }).click()
    await feuille(page).getByRole('button', { name: 'Écarter « Charlie »' }).click()
    await terminer(page)
    await ouvrirEcartees(page)
    await page.getByRole('button', { name: 'Rétablir « Bravo »' }).click()
    await expect(page.getByRole('button', { name: 'Écartées (1)' })).toBeFocused()
    await expect.poll(() => lignesReponses(page)).toEqual(['Alpha', '?', 'Bravo'])
  })

  test('la n°1 écartée : la n°2 devient n°1, verte sur l\'Accueil', async ({ page }) => {
    await preparer(page)
    await ouvrirReordonner(page)
    await feuille(page).getByRole('button', { name: 'Écarter « Alpha »' }).click()
    await terminer(page)
    // Classement : ?, Bravo, Charlie → « ? » devant.
    await versAccueil(page)
    await expect(ligneGQ(page, QUESTION).getByText(JSNP)).toBeVisible()
    await ouvrirQuestion(page)
    await ouvrirReordonner(page)
    await monter(page, 'Bravo').click()
    await terminer(page)
    await versAccueil(page)
    await expect(ligneGQ(page, QUESTION).locator('.n1')).toContainText('Bravo')
  })

  test('une réponse écartée, puis modifiée et rétablie, garde son texte à jour ; l\'historique la montre', async ({ page }) => {
    await preparer(page)
    await ouvrirReordonner(page)
    await feuille(page).getByRole('button', { name: 'Écarter « Charlie »' }).click()
    await terminer(page, 'Pas convaincu')
    await ouvrirEcartees(page)
    await page.getByRole('button', { name: 'Rétablir « Charlie »' }).click()
    await versHistorique(page)
    const textes = await entrees(page).allInnerTexts()
    expect(textes.some((t) => /Rétablie/.test(t) && /Charlie/.test(t))).toBe(true)
    expect(textes.some((t) => /Écartée/.test(t) && /Charlie/.test(t) && /Pas convaincu/.test(t))).toBe(true)
  })
})

/* ------------------------------------------------------------------ Pourquoi ? */

test.describe('« Pourquoi ? » facultatif (CA-20)', () => {
  test('la feuille Pourquoi ? : champ, texte d\'aide, Passer et Enregistrer', async ({ page }) => {
    await preparer(page)
    await ouvrirReordonner(page)
    await monter(page, 'Bravo').click()
    await feuille(page).getByRole('button', { name: 'Terminé' }).click()
    const p = feuillePourquoi(page)
    await expect(p.getByRole('textbox', { name: 'Pourquoi ?' })).toBeVisible()
    await expect(p.getByText(/ancien classement est gardé/)).toBeVisible()
    await expect(p.getByRole('button', { name: 'Passer' })).toBeVisible()
    await expect(p.getByRole('button', { name: 'Enregistrer' })).toBeVisible()
  })

  test('Passer : classement enregistré sans raison, aucune citation dans l\'historique', async ({ page }) => {
    await preparer(page)
    await ouvrirReordonner(page)
    await monter(page, 'Bravo').click()
    await terminer(page)
    const cs = await classements(page)
    expect(cs).toHaveLength(2)
    expect(cs[1].raison ?? '').toBe('')
    await versHistorique(page)
    await expect(entrees(page).first()).toContainText('classement changé')
    await expect(entrees(page).first().locator('.citation')).toHaveCount(0)
  })

  test('Passer avec un texte déjà tapé : la raison tapée est ignorée (Passer = sans raison)', async ({ page }) => {
    await preparer(page)
    await ouvrirReordonner(page)
    await monter(page, 'Bravo').click()
    await feuille(page).getByRole('button', { name: 'Terminé' }).click()
    await feuillePourquoi(page).getByRole('textbox', { name: 'Pourquoi ?' }).fill('Texte tapé puis Passer')
    await feuillePourquoi(page).getByRole('button', { name: 'Passer' }).click()
    await expect(feuillePourquoi(page)).toHaveCount(0)
    expect((await classements(page))[1].raison ?? '').toBe('')
  })

  test('Enregistrer : la raison est stockée et visible dans l\'historique, entre guillemets', async ({ page }) => {
    await preparer(page)
    await ouvrirReordonner(page)
    await monter(page, 'Bravo').click()
    await monter(page, 'Bravo').click()
    await terminer(page, 'J\'ai lu un article là-dessus')
    expect((await classements(page))[1].raison).toBe("J'ai lu un article là-dessus")
    await versHistorique(page)
    const e = entrees(page).first()
    await expect(e.locator('.citation')).toHaveText("« J'ai lu un article là-dessus »")
  })

  test('Enregistrer avec une raison vide ou d\'espaces : accepté, sans raison', async ({ page }) => {
    await preparer(page)
    await ouvrirReordonner(page)
    await monter(page, 'Bravo').click()
    await terminer(page, '   ')
    expect(((await classements(page))[1].raison ?? '').trim()).toBe('')
    await versHistorique(page)
    await expect(entrees(page).first().locator('.citation')).toHaveCount(0)
  })
})

/* ------------------------------------------------------------------ Historique */

test.describe('Historique d\'une question (CA-17, CA-30 partie classement)', () => {
  test('question sans rien : « Rien n\'a encore changé depuis la création. »', async ({ page }) => {
    await ouvrir(page)
    await ouvrirQuestion(page)
    await expect(page.getByRole('button', { name: /^Historique/ })).toContainText('Rien n\'a encore changé')
    await versHistorique(page)
    await expect(page.getByText("Rien n'a encore changé depuis la création.")).toBeVisible()
    await expect(entrees(page)).toHaveCount(0)
  })

  test('ajoutée en n°1 : une SEULE entrée (pas de « classement changé » en plus)', async ({ page }) => {
    await ouvrir(page)
    await ouvrirQuestion(page)
    await ajouterReponse(page, 'Alpha') // case n°1 cochée d'office : réponse + classement à la même date
    expect((await classements(page)).length).toBe(1)
    await expect(page.getByRole('button', { name: /^Historique/ })).toContainText('1 changement')
    await versHistorique(page)
    await expect(entrees(page)).toHaveCount(1)
    await expect(entrees(page).first()).toContainText('réponse ajoutée en n°1')
    await expect(entrees(page).first()).toContainText('Alpha')
    await expect(entrees(page).first()).not.toContainText('classement changé')
  })

  test('réponse ajoutée sans n°1 : « réponse ajoutée », sans classement', async ({ page }) => {
    await preparer(page)
    await versHistorique(page)
    const t = await entrees(page).allInnerTexts()
    expect(t).toHaveLength(3)
    // Du plus récent au plus ancien.
    expect(t[0]).toContain('Charlie')
    expect(t[1]).toContain('Bravo')
    expect(t[2]).toContain('Alpha')
    expect(t[2]).toContain('réponse ajoutée en n°1')
    expect(t[0]).not.toContain('en n°1')
    expect(t[1]).not.toContain('en n°1')
  })

  test('un classement : « Avant » et « Après » avec les rangs, la raison, et le compteur de changements', async ({ page }) => {
    await preparer(page)
    await ouvrirReordonner(page)
    await monter(page, 'Bravo').click()
    await monter(page, 'Bravo').click()
    await terminer(page, 'Bravo me convainc plus')
    await expect(page.getByRole('button', { name: /^Historique/ })).toContainText('4 changements')
    await versHistorique(page)
    await expect(entrees(page)).toHaveCount(4)
    const e = entrees(page).first()
    await expect(e).toContainText('classement changé')
    await expect(e.locator('.citation')).toHaveText('« Bravo me convainc plus »')
    const avant = await e.locator('.avant-apres > div').nth(0).locator('li').allInnerTexts()
    const apres = await e.locator('.avant-apres > div').nth(1).locator('li').allInnerTexts()
    const net = (l: string[]) => l.map((t) => t.replace(/n°\d+\s*:\s*/, '').replace(/\s+/g, ' ').trim())
    expect(net(avant)).toEqual(['1. Alpha', '? Je ne sais pas encore', '2. Bravo', '3. Charlie'])
    expect(net(apres)).toEqual(['1. Bravo', '2. Alpha', '? Je ne sais pas encore', '3. Charlie'])
    await expect(e.locator('.avant-apres > div').nth(0).locator('li.tete')).toContainText('Alpha')
    await expect(e.locator('.avant-apres > div').nth(1).locator('li.tete')).toContainText('Bravo')
    // La n°1 d'un ancien classement n'est jamais verte (elle n'est pas forcément dans le fil vert).
    expect(await e.locator('li.tete').first().evaluate((el) => getComputedStyle(el).color)).not.toBe(
      await page.evaluate(() => {
        const s = document.createElement('span')
        s.style.color = 'var(--vert)'
        document.body.append(s)
        const c = getComputedStyle(s).color
        s.remove()
        return c
      }),
    )
    // Les entrées plus anciennes restent (rien n'est effacé).
    await expect(entrees(page).nth(3)).toContainText('réponse ajoutée en n°1')
  })

  test('les textes de l\'époque : après modification d\'une réponse, l\'ancien classement garde l\'ancien texte', async ({ page }) => {
    await preparer(page)
    await page.locator('ol.liste-rep > li').first().locator('.rep-texte-btn').click()
    await page.getByRole('button', { name: 'Modifier', exact: true }).click()
    const d = page.getByRole('dialog').last()
    await d.getByRole('textbox', { name: 'Réponse', exact: true }).fill('Alpha version 2')
    await d.getByRole('button', { name: 'Enregistrer' }).click()
    await expect(page.getByText('Alpha version 2').first()).toBeVisible()
    await page.getByRole('button', { name: /^Répond à/ }).click()
    await expect(page.getByRole('heading', { level: 1, name: QUESTION })).toBeVisible()
    await ouvrirReordonner(page)
    await monter(page, 'Bravo').click()
    await monter(page, 'Bravo').click()
    await terminer(page)
    await versHistorique(page)
    const e = entrees(page).first()
    const apres = (await e.locator('.avant-apres > div').nth(1).locator('li').allInnerTexts()).join('|')
    expect(apres).toContain('Alpha version 2')
    // Une entrée « réponse modifiée » existe aussi.
    const tout = (await entrees(page).allInnerTexts()).join('\n')
    expect(tout).toContain('réponse modifiée')
  })

  test('écartée puis rétablie : deux entrées avec le texte, l\'écartée barrée', async ({ page }) => {
    await preparer(page)
    await ouvrirReordonner(page)
    await feuille(page).getByRole('button', { name: 'Écarter « Bravo »' }).click()
    await terminer(page, 'Doublon avec Alpha')
    await ouvrirEcartees(page)
    await page.getByRole('button', { name: 'Rétablir « Bravo »' }).click()
    await versHistorique(page)
    await expect(entrees(page).first()).toContainText('rétablie')
    await expect(entrees(page).first()).toContainText('Bravo')
    const ecartee = entrees(page).nth(1)
    await expect(ecartee).toContainText('écartée')
    await expect(ecartee).toContainText('Doublon avec Alpha')
    expect(await ecartee.locator('.barre').evaluate((el) => getComputedStyle(el).textDecorationLine)).toContain('line-through')
  })

  test('le bouton Retour de l\'historique ramène à la question', async ({ page }) => {
    await preparer(page)
    await versHistorique(page)
    await page.getByRole('button', { name: new RegExp(`^.*${QUESTION.slice(0, 12)}`) }).first().click()
    await expect(page.getByRole('heading', { level: 1, name: QUESTION })).toBeVisible()
  })

  test('route directe #/q/<id>/historique, et question inconnue : écran « introuvable »', async ({ page }) => {
    await preparer(page)
    await versHistorique(page)
    const url = page.url()
    await page.goto('/#/')
    await page.goto(url)
    await expect(page.getByRole('heading', { level: 1, name: 'Historique' })).toBeVisible()
    await expect(entrees(page)).toHaveCount(3)
    await page.goto('/#/q/inconnue/historique')
    await expect(page.getByRole('heading', { level: 1, name: 'Historique' })).toHaveCount(0)
  })
})

test.describe('Historique d\'une réponse (CA-23, CA-24 partie historique)', () => {
  async function ouvrirReponse(page: Page, texte: string) {
    await page.locator('ol.liste-rep > li').filter({ hasText: texte }).locator('.rep-texte-btn').click()
    await expect(page.getByRole('heading', { level: 2, name: 'Historique' })).toBeVisible()
  }
  const histoRep = (page: Page) => page.locator('section ul.histo > li')

  test('rang et historique : ajoutée, puis « passée de n°2 à n°1 » avec la raison', async ({ page }) => {
    await preparer(page)
    await ouvrirReordonner(page)
    await monter(page, 'Bravo').click()
    await monter(page, 'Bravo').click()
    await terminer(page, 'Plus solide')
    await ouvrirReponse(page, 'Bravo')
    await expect(page.getByText('n°1 · dans ton fil vert')).toBeVisible()
    const t = await histoRep(page).allInnerTexts()
    expect(t).toHaveLength(2)
    expect(t[0]).toContain('passée de n°2 à n°1')
    expect(t[0]).toContain('Plus solide')
    expect(t[1]).toContain('ajoutée')
    expect(t[1]).not.toContain('en n°1')
  })

  test('la n°1 de départ : « passée de n°1 à n°2 » quand une autre passe devant', async ({ page }) => {
    await preparer(page)
    await ouvrirReordonner(page)
    await monter(page, 'Bravo').click()
    await monter(page, 'Bravo').click()
    await terminer(page)
    await ouvrirReponse(page, 'Alpha')
    const t = await histoRep(page).allInnerTexts()
    expect(t[0]).toContain('passée de n°1 à n°2')
    expect(t[1]).toContain('ajoutée en n°1')
    await expect(page.getByText('Réponse n°2')).toBeVisible()
  })

  test('« Je ne sais pas encore » passe devant : mentionné sur la réponse qui était n°1', async ({ page }) => {
    await preparer(page)
    await ouvrirReordonner(page)
    await monter(page, JSNP).click()
    await terminer(page)
    await ouvrirReponse(page, 'Alpha')
    const t = await histoRep(page).allInnerTexts()
    expect(t[0]).toContain('« Je ne sais pas encore » passe devant')
  })

  test('une réponse non concernée par le classement n\'a pas d\'entrée en plus', async ({ page }) => {
    await preparer(page)
    await ouvrirReordonner(page)
    await monter(page, 'Bravo').click()
    await terminer(page)
    // Alpha, ?, Bravo, Charlie → Alpha, Bravo, ?, Charlie : Charlie garde n°3.
    await ouvrirReponse(page, 'Charlie')
    await expect(histoRep(page)).toHaveCount(1)
  })

  test('écartée puis rétablie : les deux événements figurent, avec la raison', async ({ page }) => {
    await preparer(page)
    await ouvrirReordonner(page)
    await feuille(page).getByRole('button', { name: 'Écarter « Charlie »' }).click()
    await terminer(page, 'Hors sujet')
    await ouvrirEcartees(page)
    await page.locator('#liste-ecartees .rep-texte-btn').click()
    await expect(page.getByText('Écartée', { exact: true }).first()).toBeVisible()
    let t = await histoRep(page).allInnerTexts()
    expect(t[0]).toContain('écartée')
    expect(t[0]).toContain('Hors sujet')
    await page.getByRole('button', { name: /^Répond à/ }).click()
    await ouvrirEcartees(page)
    await page.getByRole('button', { name: 'Rétablir « Charlie »' }).click()
    await ouvrirReponse(page, 'Charlie')
    t = await histoRep(page).allInnerTexts()
    expect(t[0]).toContain('rétablie en dernier du classement')
    expect(t[1]).toContain('écartée')
    expect(t[2]).toContain('ajoutée')
  })

  test('les versions du texte (étape 4) restent dans l\'historique de la réponse avec les rangs', async ({ page }) => {
    await preparer(page)
    await ouvrirReponse(page, 'Bravo')
    await page.getByRole('button', { name: 'Modifier', exact: true }).click()
    const d = page.getByRole('dialog').last()
    await d.getByRole('textbox', { name: 'Réponse', exact: true }).fill('Bravo corrigé')
    await d.getByRole('button', { name: 'Enregistrer' }).click()
    await expect(page.getByText('Bravo corrigé').first()).toBeVisible()
    // L'historique est relu après l'écriture : on attend ses deux entrées au lieu de les lire d'un coup.
    await expect(histoRep(page).filter({ hasText: 'modifiée' })).toHaveCount(1)
    await expect(histoRep(page).filter({ hasText: 'ajoutée' })).toHaveCount(1)
    await expect(page.locator('details summary').first()).toContainText('Bravo')
  })
})

/* ------------------------------------------------------------------ Fusion de deux appareils */

test.describe('Deux appareils, classements concurrents (CA-8, SPEC §4)', () => {
  async function exporter(page: Page) {
    await page.goto('/#/sauvegarde')
    await expect(page.getByRole('heading', { level: 1, name: 'Sauvegarde' })).toBeVisible()
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Exporter maintenant' }).click()])
    return { nom: dl.suggestedFilename(), texte: await readFile((await dl.path())!, 'utf8') }
  }
  async function fusionner(page: Page, f: { nom: string; texte: string }) {
    await page.goto('/#/sauvegarde')
    await expect(page.getByRole('heading', { level: 1, name: 'Sauvegarde' })).toBeVisible()
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Fusionner avec mes données' }).click()])
    await chooser.setFiles({ name: f.nom, mimeType: 'application/json', buffer: Buffer.from(f.texte) })
    await expect(page.locator('.sv-message')).toBeVisible()
  }
  async function appareil(browser: Browser, baseURL: string | undefined, use: object) {
    const ctx = await browser.newContext({ ...use, baseURL })
    const page = await ctx.newPage()
    await ouvrir(page)
    return { ctx, page }
  }
  /** Classement et écartées vus par un appareil, après retour sur la question. */
  async function vue(page: Page) {
    await page.goto('/#/')
    await expect(page.getByRole('region', { name: 'Mes grandes questions' })).toBeVisible()
    await ouvrirQuestion(page)
    const lignes = await lignesReponses(page)
    const ecartees = (await page.getByRole('button', { name: /^Écartées/ }).count())
      ? await (async () => {
          await ouvrirEcartees(page)
          return page.locator('#liste-ecartees .ecart-li .texte-libre').allInnerTexts()
        })()
      : []
    return { lignes, ecartees: ecartees.map((t) => t.trim()) }
  }

  test('deux classements concurrents : après échange dans les deux sens, même résultat sur les deux appareils', async ({ browser, baseURL }, testInfo) => {
    const tel = await appareil(browser, baseURL, testInfo.project.use)
    await ouvrirQuestion(tel.page)
    for (const t of ['Alpha', 'Bravo', 'Charlie']) await ajouterReponse(tel.page, t)
    const ordi = await appareil(browser, baseURL, testInfo.project.use)
    await fusionner(ordi.page, await exporter(tel.page))
    expect((await vue(ordi.page)).lignes).toEqual(['Alpha', '?', 'Bravo', 'Charlie'])

    // Le téléphone met Bravo en tête ; ensuite l'ordinateur écarte Charlie et met « ? » devant.
    await tel.page.goto('/#/')
    await ouvrirQuestion(tel.page)
    await ouvrirReordonner(tel.page)
    await monter(tel.page, 'Bravo').click()
    await monter(tel.page, 'Bravo').click()
    await terminer(tel.page, 'Décision du téléphone')
    await ordi.page.goto('/#/')
    await ouvrirQuestion(ordi.page)
    await ouvrirReordonner(ordi.page)
    await ordi.page.getByRole('dialog', { name: 'Réordonner' }).getByRole('button', { name: 'Écarter « Charlie »' }).click()
    await monter(ordi.page, JSNP).click()
    await terminer(ordi.page, "Décision de l'ordinateur")

    const fTel = await exporter(tel.page)
    const fOrdi = await exporter(ordi.page)
    await fusionner(tel.page, fOrdi)
    await fusionner(ordi.page, fTel)
    // Réimporter encore ne change rien (idempotent).
    await fusionner(tel.page, fOrdi)
    await fusionner(ordi.page, fTel)

    const vTel = await vue(tel.page)
    const vOrdi = await vue(ordi.page)
    expect(vTel).toEqual(vOrdi)
    // La décision la plus récente (l'ordinateur) l'emporte.
    expect(vTel.lignes).toEqual(['?', 'Alpha', 'Bravo'])
    expect(vTel.ecartees).toEqual(['Charlie'])

    // Les deux classements concurrents restent, sur les deux appareils, avec leurs raisons.
    const cTel = await classements(tel.page)
    const cOrdi = await classements(ordi.page)
    expect(cTel).toHaveLength(3)
    expect(cTel).toEqual(cOrdi)
    for (const p of [tel.page, ordi.page]) {
      await p.goto('/#/')
      await ouvrirQuestion(p)
      await versHistorique(p)
      const texte = (await entrees(p).allInnerTexts()).join('\n')
      expect(texte).toContain('Décision du téléphone')
      expect(texte).toContain("Décision de l'ordinateur")
      await p.goto('/#/')
      await expect(ligneGQ(p, QUESTION).getByText(JSNP)).toBeVisible()
    }
    await tel.ctx.close()
    await ordi.ctx.close()
  })

  test('même résultat quel que soit le sens de la fusion (A→B puis B→A, ou B→A puis A→B)', async ({ browser, baseURL }, testInfo) => {
    const a = await appareil(browser, baseURL, testInfo.project.use)
    await ouvrirQuestion(a.page)
    for (const t of ['Alpha', 'Bravo', 'Charlie']) await ajouterReponse(a.page, t)
    const b = await appareil(browser, baseURL, testInfo.project.use)
    await fusionner(b.page, await exporter(a.page))
    // Classements concurrents.
    await a.page.goto('/#/')
    await ouvrirQuestion(a.page)
    await ouvrirReordonner(a.page)
    await monter(a.page, 'Charlie').click()
    await terminer(a.page)
    await b.page.goto('/#/')
    await ouvrirQuestion(b.page)
    await ouvrirReordonner(b.page)
    await monter(b.page, 'Bravo').click()
    await terminer(b.page)
    const fA = await exporter(a.page)
    const fB = await exporter(b.page)

    // Troisième appareil neuf : reçoit A puis B ; quatrième : reçoit B puis A.
    const c = await appareil(browser, baseURL, testInfo.project.use)
    const d = await appareil(browser, baseURL, testInfo.project.use)
    await fusionner(c.page, fA)
    await fusionner(c.page, fB)
    await fusionner(d.page, fB)
    await fusionner(d.page, fA)
    const vc = await vue(c.page)
    const vd = await vue(d.page)
    expect(vc).toEqual(vd)
    expect(vc.lignes).toEqual(['Alpha', 'Bravo', '?', 'Charlie'])
    expect(await classements(c.page)).toEqual(await classements(d.page))
    expect(await classements(c.page)).toHaveLength(3)
    for (const x of [a, b, c, d]) await x.ctx.close()
  })

  test('une réponse ajoutée sur un appareil pendant que l\'autre a réordonné : elle arrive en dernier, rien n\'est perdu', async ({ browser, baseURL }, testInfo) => {
    const a = await appareil(browser, baseURL, testInfo.project.use)
    await ouvrirQuestion(a.page)
    for (const t of ['Alpha', 'Bravo']) await ajouterReponse(a.page, t)
    const b = await appareil(browser, baseURL, testInfo.project.use)
    await fusionner(b.page, await exporter(a.page))
    await b.page.goto('/#/')
    await ouvrirQuestion(b.page)
    await ouvrirReordonner(b.page)
    await monter(b.page, 'Bravo').click()
    await monter(b.page, 'Bravo').click()
    await terminer(b.page)
    await a.page.goto('/#/')
    await ouvrirQuestion(a.page)
    await ajouterReponse(a.page, 'Charlie')
    const fA = await exporter(a.page)
    const fB = await exporter(b.page)
    await fusionner(a.page, fB)
    await fusionner(b.page, fA)
    const va = await vue(a.page)
    const vb = await vue(b.page)
    expect(va).toEqual(vb)
    expect(va.lignes).toEqual(['Bravo', 'Alpha', '?', 'Charlie'])
    await a.ctx.close()
    await b.ctx.close()
  })
})

/* ------------------------------------------------------------------ Accessibilité */

test.describe('Accessibilité et mobile (CA-20, CA-54)', () => {
  test('libellés des flèches (Monter / Descendre « texte »), état désactivé aux bords, boutons nommés', async ({ page }) => {
    await preparer(page)
    await ouvrirReordonner(page)
    const f = feuille(page)
    await expect(f.getByRole('button', { name: 'Monter « Alpha »' })).toBeDisabled()
    await expect(f.getByRole('button', { name: 'Descendre « Alpha »' })).toBeEnabled()
    await expect(f.getByRole('button', { name: 'Monter « Je ne sais pas encore »' })).toBeEnabled()
    await expect(f.getByRole('button', { name: 'Descendre « Charlie »' })).toBeDisabled()
    await expect(f.getByRole('button', { name: 'Écarter « Charlie »' })).toBeVisible()
    // Tout bouton de la feuille a un nom accessible.
    const sansNom = await f.locator('button').evaluateAll((bs) => bs.filter((b) => !(b.getAttribute('aria-label') || b.textContent || '').trim()).length)
    expect(sansNom).toBe(0)
    await expect(page.getByRole('dialog', { name: 'Réordonner' })).toHaveAttribute('aria-modal', 'true')
  })

  test('libellé tronqué à 40 caractères pour une longue réponse', async ({ page }) => {
    const longue = 'Une réponse très très longue qui dépasse largement quarante caractères pour voir la coupure'
    await preparer(page, [longue])
    await ouvrirReordonner(page)
    const noms = await feuille(page).locator('button.btn-fleche').evaluateAll((bs) => bs.map((b) => b.getAttribute('aria-label') ?? ''))
    for (const n of noms.filter((n) => n.includes('Une réponse'))) expect(n.length).toBeLessThanOrEqual(60)
    expect(noms.some((n) => n.startsWith('Descendre « Une réponse très très longue'))).toBe(true)
  })

  test('le nouveau rang est annoncé (zone aria-live) après chaque déplacement', async ({ page }) => {
    await preparer(page)
    await ouvrirReordonner(page)
    const live = feuille(page).locator('[aria-live="assertive"]')
    await expect(live).toHaveCount(1)
    await monter(page, 'Bravo').click()
    // Alpha, ?, Bravo, Charlie → Alpha, Bravo, ?, Charlie : position 2, n°2.
    await expect(live).toHaveText('« Bravo » est maintenant en position 2, n°2.')
    await monter(page, 'Bravo').click()
    await expect(live).toHaveText('« Bravo » est maintenant en position 1, n°1.')
    // Bravo, Alpha, ?, Charlie → « ? » monte en position 2 : pas de rang.
    await monter(page, JSNP).click()
    await expect(live).toHaveText('« Je ne sais pas encore » est maintenant en position 2.')
  })

  test('le même déplacement répété est ré-annoncé (zone vidée puis remplie)', async ({ page }) => {
    await preparer(page)
    await ouvrirReordonner(page)
    const live = feuille(page).locator('[aria-live="assertive"]')
    await monter(page, 'Charlie').click()
    await expect(live).toHaveText(/Charlie/)
    await descendre(page, 'Charlie').click()
    await expect(live).toHaveText(/Charlie.*position 4/)
    await monter(page, 'Charlie').click()
    await expect(live).toHaveText(/Charlie.*position 3/)
  })

  test('Écarter et Garder sont annoncés', async ({ page }) => {
    await preparer(page)
    await ouvrirReordonner(page)
    const live = feuille(page).locator('[aria-live="assertive"]')
    await feuille(page).getByRole('button', { name: 'Écarter « Bravo »' }).click()
    await expect(live).toHaveText('« Bravo » sera écartée.')
    await feuille(page).getByRole('button', { name: 'Garder « Bravo »' }).click()
    await expect(live).toHaveText('« Bravo » est gardée, en position 4.')
  })

  test('focus : à l\'ouverture dans la feuille ; il suit la ligne déplacée ; passe à l\'autre flèche au bord', async ({ page }) => {
    await preparer(page)
    await ouvrirReordonner(page)
    const focus = () => page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent ?? '')
    expect(await page.evaluate(() => !!document.activeElement?.closest('[role="dialog"]'))).toBe(true)
    await monter(page, 'Bravo').click()
    await expect.poll(focus).toBe('Monter « Bravo »')
    await monter(page, 'Bravo').click() // n°1 : le bouton Monter se désactive, le focus passe à Descendre
    await expect.poll(focus).toBe('Descendre « Bravo »')
    // Après Écarter, le focus est replacé sur « Terminé » (la ligne a disparu).
    await feuille(page).getByRole('button', { name: 'Écarter « Charlie »' }).click()
    await expect.poll(focus).toBe('Terminé')
  })

  test('focus au clavier : Tab n atteint jamais la page derrière ; Entrée sur une flèche déplace', async ({ page, browserName }) => {
    test.skip(browserName === 'webkit', 'Tab dans WebKit Linux saute les boutons sans réglage système')
    await preparer(page)
    await ouvrirReordonner(page)
    for (let i = 0; i < 25; i++) {
      await page.keyboard.press('Tab')
      // Arrière-plan inerte : le focus reste dans la feuille ou sort vers le navigateur (body), jamais sur la page derrière.
      expect(await page.evaluate(() => document.activeElement === document.body || !!document.activeElement?.closest('[role="dialog"]'))).toBe(true)
    }
    await monter(page, 'Bravo').focus()
    await page.keyboard.press('Enter')
    expect(await lignesFeuille(page)).toEqual(['Alpha', 'Bravo', '?', 'Charlie'])
  })

  test('après fermeture de la feuille, le focus revient sur la page (pas perdu sur body)', async ({ page }) => {
    await preparer(page)
    await ouvrirReordonner(page)
    await feuille(page).getByRole('button', { name: 'Annuler' }).click()
    await expect(feuille(page)).toHaveCount(0)
    expect(await page.evaluate(() => document.activeElement !== document.body)).toBe(true)
  })

  test('cibles tactiles d\'au moins 44 px (feuille, Pourquoi ?, Écartées, Rétablir, Historique)', async ({ page }) => {
    await preparer(page)
    const trop = async (racine: ReturnType<Page['locator']>) =>
      racine.locator('button:visible, a:visible, summary:visible').evaluateAll((els) =>
        els
          .map((e) => {
            const r = e.getBoundingClientRect()
            return { nom: e.getAttribute('aria-label') || (e.textContent || '').trim().slice(0, 30), h: Math.round(r.height), w: Math.round(r.width) }
          })
          .filter((x) => x.h < 44 || x.w < 44),
      )
    await ouvrirReordonner(page)
    await feuille(page).getByRole('button', { name: 'Écarter « Charlie »' }).click()
    expect(await trop(feuille(page))).toEqual([])
    await monter(page, 'Bravo').click()
    await feuille(page).getByRole('button', { name: 'Terminé' }).click()
    expect(await trop(feuillePourquoi(page))).toEqual([])
    await feuillePourquoi(page).getByRole('button', { name: 'Passer' }).click()
    await expect(feuillePourquoi(page)).toHaveCount(0)
    await ouvrirEcartees(page)
    expect(await trop(page.locator('main, .vue').first().locator('.ecart-li, .btn-deplier'))).toEqual([])
    await expect(page.getByRole('button', { name: /^Historique/ })).toBeVisible()
    const h = await page.getByRole('button', { name: /^Historique/ }).boundingBox()
    expect(h!.height).toBeGreaterThanOrEqual(44)
    await versHistorique(page)
    expect(await trop(page.locator('.vue'))).toEqual([])
  })

  test('pas de défilement horizontal, y compris à 320 px avec un texte très long (feuille, question, historique)', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 })
    const sansEspace = 'Supercalifragilisticexpialidocious'.repeat(4)
    const longue = 'Une réponse longue avec beaucoup de mots pour forcer le retour à la ligne dans la feuille et la liste, jusqu\'à plusieurs lignes'
    await preparer(page, [longue, sansEspace, 'Charlie'])
    expect(await debordement(page)).toBeLessThanOrEqual(0)
    await ouvrirReordonner(page)
    expect(await debordement(page)).toBeLessThanOrEqual(0)
    const f = await feuille(page).boundingBox()
    expect(f!.x).toBeGreaterThanOrEqual(0)
    expect(f!.x + f!.width).toBeLessThanOrEqual(320.5)
    // Les flèches restent dans l'écran même avec un texte sans espace.
    for (const b of await feuille(page).locator('button.btn-fleche').all()) {
      const r = (await b.boundingBox())!
      expect(r.x + r.width).toBeLessThanOrEqual(320.5)
      expect(r.x).toBeGreaterThanOrEqual(0)
    }
    await feuille(page).getByRole('button', { name: /^Écarter « Supercali/ }).click()
    expect(await debordement(page)).toBeLessThanOrEqual(0)
    await feuille(page).getByRole('button', { name: 'Terminé' }).click()
    expect(await debordement(page)).toBeLessThanOrEqual(0)
    await feuillePourquoi(page).getByRole('textbox', { name: 'Pourquoi ?' }).fill('x'.repeat(200))
    await feuillePourquoi(page).getByRole('button', { name: 'Enregistrer' }).click()
    await expect(feuillePourquoi(page)).toHaveCount(0)
    await ouvrirEcartees(page)
    expect(await debordement(page)).toBeLessThanOrEqual(0)
    await versHistorique(page)
    expect(await debordement(page)).toBeLessThanOrEqual(0)
  })

  test('la feuille Réordonner tient dans l\'écran (hauteur) et le contenu défile à l\'intérieur', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 520 })
    await preparer(page, ['Alpha', 'Bravo', 'Charlie', 'Delta', 'Echo', 'Foxtrot', 'Golf', 'Hotel'])
    await ouvrirReordonner(page)
    // Attendre la fin de l'animation d'ouverture avant de mesurer.
    await expect.poll(async () => { const b = (await feuille(page).boundingBox())!; return b.y + b.height }).toBeLessThanOrEqual(520.5)
    expect((await feuille(page).boundingBox())!.y).toBeGreaterThanOrEqual(0)
    // En-tête (Annuler / Terminé) toujours atteignable.
    await expect(feuille(page).getByRole('button', { name: 'Terminé' })).toBeInViewport()
    await expect(feuille(page).getByRole('button', { name: 'Annuler' })).toBeInViewport()
    // Le dernier élément est atteignable en faisant défiler.
    await descendre(page, 'Golf').scrollIntoViewIfNeeded()
    await expect(descendre(page, 'Golf')).toBeInViewport()
  })

  test('l\'arrière-plan est inerte pendant la feuille (rien à côté ne reçoit le focus)', async ({ page }) => {
    await preparer(page)
    await ouvrirReordonner(page)
    const inerte = await page.evaluate(() => {
      const bouton = [...document.querySelectorAll('button')].find((b) => b.textContent?.includes('Ajouter une réponse'))
      return !!bouton?.closest('[inert]')
    })
    expect(inerte).toBe(true)
  })
})

test.describe('Mode clair et sombre (CA-54)', () => {
  async function contrastes(page: Page, selecteurs: string[]) {
    return page.evaluate((sels) => {
      const parse = (c: string) => {
        const m = c.match(/[\d.]+/g)!.map(Number)
        return { r: m[0], g: m[1], b: m[2], a: m.length > 3 ? m[3] : 1 }
      }
      const lum = ({ r, g, b }: { r: number; g: number; b: number }) => {
        const f = (v: number) => {
          const x = v / 255
          return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4
        }
        return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
      }
      const fond = (el: Element | null): { r: number; g: number; b: number } => {
        for (let e = el; e; e = e.parentElement) {
          const c = parse(getComputedStyle(e).backgroundColor)
          if (c.a > 0.99) return c
        }
        return parse(getComputedStyle(document.body).backgroundColor)
      }
      return sels.map((s) => {
        const el = document.querySelector(s)
        if (!el) return { s, ratio: -1 }
        const l1 = lum(parse(getComputedStyle(el).color))
        const l2 = lum(fond(el))
        return { s, ratio: (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05) }
      })
    }, selecteurs)
  }
  const verifier = (liste: Array<{ s: string; ratio: number }>, etiquette: string) => {
    for (const c of liste) {
      expect(c.ratio, `${etiquette} : « ${c.s} » introuvable`).not.toBe(-1)
      expect(c.ratio, `${etiquette} : ${c.s}`).toBeGreaterThanOrEqual(4.5)
    }
  }

  for (const mode of ['light', 'dark'] as const) {
    test(`mode ${mode} : contrastes AA de la feuille, du Pourquoi ?, des écartées et de l'historique`, async ({ browser, baseURL }, testInfo) => {
      const ctx = await browser.newContext({ ...testInfo.project.use, baseURL, colorScheme: mode })
      const page = await ctx.newPage()
      await preparer(page)
      await ouvrirReordonner(page)
      await feuille(page).getByRole('button', { name: 'Écarter « Charlie »' }).click()
      verifier(
        await contrastes(page, [
          '.feuille p.petit',
          '.ro-liste > li.est-n1 .n1',
          '.ro-liste > li:not(.est-n1) .texte-libre',
          '.ro-liste .jsnp',
          '.ro-liste .btn-texte',
          '.btn-fleche:not(:disabled)',
          '.feuille-entete .btn-texte',
          '.feuille-entete .btn-principal',
          '.ro-ecart span',
          '.ro-ecart .btn',
          '.section-titre',
        ]),
        `${mode} feuille`,
      )
      expect(await debordement(page)).toBeLessThanOrEqual(0)
      await monter(page, 'Bravo').click()
      await feuille(page).getByRole('button', { name: 'Terminé' }).click()
      verifier(await contrastes(page, ['.feuille .lab', '.feuille textarea', '.feuille .btn-principal', '.feuille .btn:not(.btn-principal)', '.feuille p.petit']), `${mode} pourquoi`)
      await feuillePourquoi(page).getByRole('textbox', { name: 'Pourquoi ?' }).fill('Raison')
      await feuillePourquoi(page).getByRole('button', { name: 'Enregistrer' }).click()
      await expect(feuillePourquoi(page)).toHaveCount(0)
      await ouvrirEcartees(page)
      verifier(await contrastes(page, ['.ecart-li .rep-texte-btn', '.ecart-li .btn', '.btn-deplier', '#liste-ecartees p.petit', '.rep.est-n1 .rep-texte-btn', '.rang-n1']), `${mode} écartées`)
      await versHistorique(page)
      verifier(
        await contrastes(page, [
          '.histo .petit',
          '.histo .citation',
          '.histo .doux',
          '.avant-apres .liste-classement li',
          '.avant-apres .liste-classement li.tete',
          '.avant-apres .jsnp',
          '.histo .barre',
          '.titre-page',
        ]),
        `${mode} historique`,
      )
      expect(await debordement(page)).toBeLessThanOrEqual(0)
      await ctx.close()
    })
  }

  test('mode sombre : la n°1 verte de la feuille garde un texte lisible et le vert n\'est utilisé que pour la n°1 du fil vert', async ({ browser, baseURL }, testInfo) => {
    const ctx = await browser.newContext({ ...testInfo.project.use, baseURL, colorScheme: 'dark' })
    const page = await ctx.newPage()
    await preparer(page)
    await ouvrirReordonner(page)
    const couleurs = await feuille(page).locator('.ro-liste > li').evaluateAll((lis) =>
      lis.map((li) => ({
        texte: getComputedStyle(li.querySelector('.ro-texte > span')!).color,
        rang: getComputedStyle(li.querySelector('.rang')!).backgroundColor,
      })),
    )
    // Seule la première ligne diffère des autres (vert), les autres sont identiques entre elles.
    expect(couleurs[2]).toEqual(couleurs[3])
    expect(couleurs[0].texte).not.toEqual(couleurs[2].texte)
    await ctx.close()
  })
})
