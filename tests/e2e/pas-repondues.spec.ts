import { expect, test, type Page } from '@playwright/test'

/**
 * Tests de la Fonctionnalité 3, étape T2 : liste « Pas encore répondues » (CA-59, CA-55 précisé I3, DT3, DT4).
 * Chaque test a un contexte neuf, donc une base IndexedDB vide (et un seed tout neuf : 14 grandes questions vierges).
 */

const NB_SEED = 14
const VIE = "Qu'est-ce que la vie ?"
const D = '2026-12-20T10:00:00.000Z'

/* ------------------------------------------------------------------ outils */

async function ouvrir(page: Page, route = '/') {
  await page.goto(route)
  await page.reload() // relit la base (les fiches injectées directement dans IndexedDB ne sont pas suivies en direct)
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
}

const ligneAccueil = (page: Page) => page.getByRole('button', { name: /^Pas encore répondues \(\d+\)/ })
const titreListe = (page: Page) => page.getByRole('heading', { level: 1, name: 'Pas encore répondues', exact: true })
const region = (page: Page, nom: RegExp) => page.getByRole('region', { name: nom })
const titre = (page: Page, texte: string) => page.getByRole('heading', { level: 1, name: texte, exact: true })
const sp = (t: string) => t.replace(/[\u00A0\u202F]/g, ' ')

async function injecter(page: Page, fiches: Record<string, Array<Record<string, unknown>>>) {
  await page.evaluate(
    (f) =>
      new Promise<void>((resoudre, rejeter) => {
        const r = indexedDB.open('guide-de-vie')
        r.onerror = () => rejeter(r.error)
        r.onsuccess = () => {
          const base = r.result
          const noms = Object.keys(f)
          const t = base.transaction(noms, 'readwrite')
          for (const nom of noms) for (const fiche of f[nom]) t.objectStore(nom).put(fiche)
          t.oncomplete = () => {
            base.close()
            resoudre()
          }
          t.onerror = () => rejeter(t.error)
        }
      }),
    fiches,
  )
}

/** Réponses (avec leur version) aux questions données, comme après un import. */
const reponsesA = (ids: string[]) => ({
  reponses: ids.map((q) => ({ id: `r-${q}`, questionId: q, creeLe: D, modifieLe: D })),
  reponseVersions: ids.map((q) => ({ id: `v-${q}`, reponseId: `r-${q}`, texte: `Réponse à ${q}`, pourquoi: '', creeLe: D })),
})

async function debordement(page: Page) {
  return page.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - window.innerWidth)
}

/** Éléments interactifs visibles de moins de 44×44 px. */
async function tropPetits(page: Page) {
  return page.evaluate(() => {
    const out: string[] = []
    for (const el of document.querySelectorAll<HTMLElement>('button, a[href], input, textarea')) {
      if (el.closest('[inert]')) continue
      const r = el.getBoundingClientRect()
      if (r.width && r.height && (r.width < 43.5 || r.height < 43.5)) out.push(`${(el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 40)} ${Math.round(r.width)}x${Math.round(r.height)}`)
    }
    return out
  })
}

async function ajouterReponse(page: Page, texte: string) {
  await page.getByRole('button', { name: /Écrire ta première réponse|Ajouter une réponse/ }).click()
  const d = page.getByRole('dialog', { name: 'Nouvelle réponse' })
  await d.getByRole('textbox', { name: 'Réponse', exact: true }).fill(texte)
  await d.getByRole('button', { name: 'Ajouter', exact: true }).click()
  await expect(d).toHaveCount(0)
  await expect(page.locator('ol.liste-rep').getByText(texte, { exact: true })).toBeVisible()
}

/* ------------------------------------------------------------------ tests */

test.describe('Pas encore répondues (CA-59, CA-55/I3, DT3, DT4)', () => {
  test('Accueil : ligne dans la carte « Idées à trier », juste sous elle, avant les grandes questions ; ouvre la liste', async ({ page }) => {
    await ouvrir(page)
    const ligne = ligneAccueil(page)
    await expect(ligne).toHaveText(/^Pas encore répondues \(14\)\s*Sans aucune réponse écrite$/)
    const carte = page.locator('ul.carte').filter({ has: ligne })
    await expect(carte.locator('> li')).toHaveCount(2)
    await expect(carte.locator('> li').first()).toContainText('Idées à trier (0)')
    // En haut de l'Accueil : avant « Mes grandes questions ».
    const yLigne = (await ligne.boundingBox())!.y
    const yGQ = (await region(page, /^Mes grandes questions/).boundingBox())!.y
    expect(yLigne).toBeLessThan(yGQ)
    expect((await ligne.boundingBox())!.height).toBeGreaterThanOrEqual(48)

    await ligne.click()
    await expect(titreListe(page)).toBeFocused()
    await expect(page.getByRole('button', { name: 'Retour : Accueil' })).toBeVisible()
    await expect(page.locator('main')).toContainText('14 questions sans aucune réponse')
    const grandes = region(page, /^Grandes questions \(14\)$/)
    await expect(grandes.getByRole('button')).toHaveCount(NB_SEED)
    // Marque une seule fois, en tête (I3) ; jamais répétée sur les lignes.
    await expect(page.locator('main .pt-vide')).toHaveCount(1)
    await expect(page.locator('main .pas-rep')).toHaveCount(0)
    await expect(region(page, /^Sous-questions/)).toHaveCount(0)
    await expect(region(page, /^Sans place/)).toHaveCount(0)
    expect(await debordement(page)).toBeLessThanOrEqual(0)
    expect(await tropPetits(page)).toEqual([])
  })

  test('répondre à une question depuis la liste : elle en sort sans rechargement ; l’Accueil suit (CA-57, CA-59)', async ({ page }) => {
    await ouvrir(page)
    await ligneAccueil(page).click()
    await region(page, /^Grandes questions/).getByRole('button', { name: VIE, exact: true }).click()
    await expect(titre(page, VIE)).toBeVisible()
    await ajouterReponse(page, 'Un processus')
    await page.getByRole('button', { name: 'Retour : Pas encore répondues' }).click()
    await expect(titreListe(page)).toBeFocused()
    await expect(region(page, /^Grandes questions \(13\)$/)).toBeVisible()
    await expect(page.getByRole('button', { name: VIE, exact: true })).toHaveCount(0)
    await expect(page.locator('main')).toContainText('13 questions sans aucune réponse')
    await page.getByRole('button', { name: 'Retour : Accueil' }).click()
    await expect(ligneAccueil(page)).toContainText('Pas encore répondues (13)')
  })

  test('sous-question avec son endroit, puis sans place ; toucher ouvre la question au bon endroit (fil d’Ariane)', async ({ page }) => {
    await ouvrir(page)
    await injecter(page, {
      reponses: [{ id: 'r-vie', questionId: 'seed-vie', creeLe: D, modifieLe: D }],
      reponseVersions: [{ id: 'v-vie', reponseId: 'r-vie', texte: 'Un processus chimique', pourquoi: '', creeLe: D }],
      questions: [
        { id: 'sq', texte: 'Où commence le vivant ?', creeLe: D, modifieLe: D },
        { id: 'perdue', texte: 'Question perdue après une fusion ?', creeLe: D, modifieLe: D },
      ],
      rattachements: [{ id: 'r-vie>sq', questionId: 'sq', parentId: 'r-vie', ordre: 0, creeLe: D, modifieLe: D }],
    })
    await ouvrir(page, '/#/pas-repondues')
    await expect(page.locator('main')).toContainText('15 questions sans aucune réponse')
    // Sections dans l'ordre : grandes questions, sous-questions, sans place (DT4).
    const titres = (await page.locator('main h2.section-titre').allInnerTexts()).map(sp)
    expect(titres.map((t) => t.toLowerCase())).toEqual(['grandes questions (13)', 'sous-questions (1)', 'sans place (1)'])
    const ligne = region(page, /^Sous-questions \(1\)$/).getByRole('button')
    await expect(ligne).toHaveText(/^Où commence le vivant\s\?\s*Sous\s«\sUn processus chimique\s»\sdans\s:\sQu'est-ce que la vie\s\?$/)
    await expect(region(page, /^Sans place \(1\)$/).getByRole('button')).toHaveText(/^Question perdue après une fusion\s\?$/)

    for (const largeur of [320, 390]) {
      await page.setViewportSize({ width: largeur, height: 700 })
      expect(await debordement(page), `${largeur} px`).toBeLessThanOrEqual(0)
    }

    await ligne.click()
    await expect(titre(page, 'Où commence le vivant ?')).toBeVisible()
    expect(page.url()).toContain('#/q/sq/sous/r-vie')
    const ariane = (await page.getByRole('navigation', { name: "Fil d'Ariane" }).locator('li').allInnerTexts()).map(sp)
    expect(ariane).toEqual(['Accueil', VIE])
  })

  test('saut loin dans une longue liste : les lignes ne bougent pas en se dessinant, le toucher ouvre la bonne question', async ({ page }) => {
    // Non-régression (CI, WebKit) : `content-visibility: auto` avec une hauteur estimée fausse (72 px pour des lignes
    // de 48 px) ; Safari n'ayant pas d'ancrage du défilement, la liste sautait juste après le défilement et le toucher
    // tombait à côté de la ligne visée.
    await ouvrir(page)
    const sous = Array.from({ length: 20 }, (_, i) => ({ id: `sq${i}`, texte: `Sous-question ${i} ?`, creeLe: D, modifieLe: D }))
    const perdues = Array.from({ length: 20 }, (_, i) => ({ id: `p${i}`, texte: `Perdue ${i} ?`, creeLe: D, modifieLe: D }))
    await injecter(page, {
      reponses: [{ id: 'r-vie', questionId: 'seed-vie', creeLe: D, modifieLe: D }],
      reponseVersions: [{ id: 'v-vie', reponseId: 'r-vie', texte: 'Un processus chimique', pourquoi: '', creeLe: D }],
      questions: [...sous, ...perdues],
      rattachements: sous.map((q, i) => ({ id: `r-vie>${q.id}`, questionId: q.id, parentId: 'r-vie', ordre: i, creeLe: D, modifieLe: D })),
    })
    await ouvrir(page, '/#/pas-repondues')
    await expect(page.locator('main')).toContainText('53 questions sans aucune réponse')

    for (const [section, nom] of [
      [/^Sous-questions \(20\)$/, 'Sous-question 19 ?'],
      [/^Sans place \(20\)$/, 'Perdue 19 ?'],
    ] as const) {
      await page.evaluate(() => window.scrollTo(0, 0))
      const cible = region(page, section).getByRole('button', { name: new RegExp(`^${nom.replace(/[?]/g, '\\$&')}`) })
      const deplacement = await cible.evaluate(
        (el) =>
          new Promise<number>((ok) => {
            el.scrollIntoView({ block: 'end' })
            const avant = el.getBoundingClientRect().top
            let n = 0
            const image = () => (++n < 4 ? requestAnimationFrame(image) : ok(el.getBoundingClientRect().top - avant))
            requestAnimationFrame(image)
          }),
      )
      expect(Math.abs(deplacement), `${nom} : déplacement après le dessin des lignes`).toBeLessThanOrEqual(4)
    }

    await page.evaluate(() => window.scrollTo(0, 0))
    await region(page, /^Sans place \(20\)$/).getByRole('button', { name: 'Perdue 19 ?', exact: true }).click()
    await expect(titre(page, 'Perdue 19 ?')).toBeVisible()
  })

  test('toutes répondues : pas de ligne sur l’Accueil ; liste ouverte directement → message (N = 0)', async ({ page }) => {
    await ouvrir(page)
    const ids = (await page.evaluate(
      () =>
        new Promise<string[]>((ok) => {
          const r = indexedDB.open('guide-de-vie')
          r.onsuccess = () => {
            const q = r.result.transaction('questions').objectStore('questions').getAllKeys()
            q.onsuccess = () => {
              r.result.close()
              ok(q.result as string[])
            }
          }
        }),
    )) as string[]
    expect(ids).toHaveLength(NB_SEED)
    await injecter(page, reponsesA(ids))
    await ouvrir(page)
    await expect(page.getByRole('region', { name: 'Mes grandes questions' })).toBeVisible()
    await expect(page.getByRole('button', { name: /^Idées à trier \(0\)/ })).toBeVisible()
    await expect(ligneAccueil(page)).toHaveCount(0)

    await ouvrir(page, '/#/pas-repondues')
    await expect(titreListe(page)).toBeVisible()
    await expect(page.locator('main .note')).toHaveText('Toutes tes questions ont au moins une réponse.')
    await expect(page.locator('main section')).toHaveCount(0)
  })
})
