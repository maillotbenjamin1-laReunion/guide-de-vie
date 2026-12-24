import { expect, test, type Page } from '@playwright/test'

/**
 * Étape C1 de la fonctionnalité 6 (tests de l'étape, 390 et 320 px) : ligne permanente « Contradictions (N) » du Fil
 * vert (CA-101), écran Contradictions chargé à la demande (état vide, « Hors fil vert (N) », CA-102 à CA-105),
 * « Pourquoi, selon l'IA » (CA-104) et carte à deux côtés dans Approfondir (CA-113).
 * Les fiches sont injectées dans IndexedDB après le seed, puis la page est rechargée.
 */

type Fiches = Record<string, Array<Record<string, unknown>>>
type Dump = Record<string, Array<Record<string, any>>>

const T = '2026-12-10T10:00:00.000Z'
const T_LIEN = '2026-12-10T11:00:00.000Z'
const TXT = {
  l1: 'Nous sommes libres',
  l2: 'Tout est déterminé',
  h1: 'Le hasard est réel',
  h2: 'Le hasard est une ignorance',
  v1: 'La vie est chimie',
  v2: 'La vie est un mystère',
}
const ID = { l1: 'r-l1', l2: 'r-l2', h1: 'r-h1', h2: 'r-h2', v1: 'r-v1', v2: 'r-v2' } as const
const Q_LIBRE = 'Avons-nous un libre arbitre ?'
/** Explication longue (inventée) : jamais coupée, même à 320 px. */
const LONGUE =
  'Si tout ce qui arrive était fixé d’avance par les lois de la nature, aucun événement ne pourrait être vraiment dû au hasard, et réciproquement un hasard réel suffirait à rompre la chaîne des causes.'
const DEFINITION = /^Une contradiction, ce sont deux réponses de ton fil vert/
const sp = (t: string | null) => (t ?? '').replace(/[\u00A0\u202F]/g, ' ').replace(/\s+/g, ' ').trim()

const lien = (x: string, y: string, extra: Record<string, unknown> = {}) => {
  const [a, b] = [x, y].sort()
  return { id: `${a}~${b}`, a, b, via: 'saisie', creeLe: T_LIEN, modifieLe: T_LIEN, ...extra }
}

/** libre arbitre : l1 (n°1), l2 ; hasard : h1 (n°1), h2 ; vie : v1 (n°1), v2. Fil vert : l1, h1, v1. */
function base(liens: Array<Record<string, unknown>> = []): Fiches {
  const rep: Array<[string, string, string]> = [
    [ID.l1, 'seed-libre-arbitre', TXT.l1],
    [ID.l2, 'seed-libre-arbitre', TXT.l2],
    [ID.h1, 'seed-hasard', TXT.h1],
    [ID.h2, 'seed-hasard', TXT.h2],
    [ID.v1, 'seed-vie', TXT.v1],
    [ID.v2, 'seed-vie', TXT.v2],
  ]
  const f: Fiches = { reponses: [], reponseVersions: [], classementVersions: [], contradictions: liens }
  for (const [id, questionId, texte] of rep) {
    f.reponses.push({ id, questionId, creeLe: T, modifieLe: T })
    f.reponseVersions.push({ id: `v-${id}`, reponseId: id, texte, pourquoi: '', creeLe: T })
  }
  for (const [q, ordre] of [
    ['seed-libre-arbitre', [ID.l1, ID.l2, '?']],
    ['seed-hasard', [ID.h1, ID.h2, '?']],
    ['seed-vie', [ID.v1, ID.v2, '?']],
  ] as const)
    f.classementVersions.push({ id: `c-${q}`, questionId: q, ordre: [...ordre], ecartees: [], creeLe: '2026-12-10T10:00:01.000Z' })
  return f
}

async function ecrireFiches(page: Page, f: Fiches) {
  await page.evaluate(
    (fiches) =>
      new Promise<void>((resoudre, rejeter) => {
        const r = indexedDB.open('guide-de-vie')
        r.onerror = () => rejeter(r.error)
        r.onsuccess = () => {
          const b = r.result
          const noms = Object.keys(fiches).filter((n) => fiches[n].length)
          const t = b.transaction(noms, 'readwrite')
          for (const nom of noms) for (const fiche of fiches[nom]) t.objectStore(nom).put(fiche)
          t.oncomplete = () => {
            b.close()
            resoudre()
          }
          t.onerror = () => rejeter(t.error)
        }
      }),
    f,
  )
}

async function injecter(page: Page, f: Fiches, route = '/#/') {
  await page.goto('/')
  await expect(page.getByRole('region', { name: 'Mes grandes questions' })).toBeVisible()
  await ecrireFiches(page, f)
  await page.goto(route)
  await page.reload()
  await expect(page.locator('main')).toBeVisible()
}

async function dump(page: Page): Promise<Dump> {
  return page.evaluate(
    () =>
      new Promise<Dump>((resoudre, rejeter) => {
        const r = indexedDB.open('guide-de-vie')
        r.onerror = () => rejeter(r.error)
        r.onsuccess = () => {
          const b = r.result
          const noms = [...b.objectStoreNames]
          const sortie: Dump = {}
          let reste = noms.length
          for (const nom of noms) {
            const q = b.transaction(nom).objectStore(nom).getAll()
            q.onsuccess = () => {
              sortie[nom] = q.result
              if (--reste === 0) {
                b.close()
                resoudre(sortie)
              }
            }
          }
        }
      }),
  )
}

async function aller(page: Page, route: string) {
  await page.goto(`/#${route}`)
  await expect(page.locator('main')).toBeVisible()
}

const nav = (page: Page) => page.getByRole('navigation', { name: 'Navigation principale' })
const titre = (page: Page, texte: string | RegExp) => page.getByRole('heading', { level: 1, name: texte, exact: typeof texte === 'string' })
const toast = (page: Page, texte: string | RegExp) => page.getByRole('status').filter({ hasText: texte })
const ligne = (page: Page) => page.locator('.ligne-contra .ligne-lien')
const bandeau = (page: Page) => page.locator('.alerte').filter({ hasText: /à trancher/ })
const debordement = (page: Page) =>
  page.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - window.innerWidth)
/** Éléments dont le contenu déborde de leur boîte (texte coupé ou qui sort). */
const coupes = (page: Page, sel: string) =>
  page.evaluate((s) => [...document.querySelectorAll(s)].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent), sel)

for (const largeur of [390, 320] as const) {
  test.describe(`${largeur} px`, () => {
    test.beforeEach(async ({ page }) => {
      if (largeur === 320) await page.setViewportSize({ width: 320, height: 568 })
    })

    test('Fil vert à 0 : ligne discrète « Contradictions (0) » juste sous l’intro, ≥ 44 px, qui ouvre l’écran vide explicatif', async ({ page }) => {
      await injecter(page, base(), '/#/filvert')
      await expect(titre(page, 'Fil vert')).toBeVisible()
      const l = ligne(page)
      await expect(l).toHaveAccessibleName('Contradictions : aucune')
      expect(sp(await l.textContent())).toBe('Contradictions (0)')
      await expect(page.locator('.ligne-contra')).not.toHaveClass(/a-trancher/)
      await expect(l.locator('.attention')).toHaveCount(0)
      expect((await l.boundingBox())!.height).toBeGreaterThanOrEqual(44)
      // Juste sous la phrase d'intro, avant « Ta vérité » / l'arbre.
      const ordre = await page.evaluate(() => {
        const intro = [...document.querySelectorAll('main p.doux')].find((p) => p.textContent?.startsWith('Ce que je pense'))
        return intro?.nextElementSibling?.classList.contains('ligne-contra')
      })
      expect(ordre).toBe(true)
      await expect(bandeau(page)).toHaveCount(0)
      expect(await debordement(page)).toBeLessThanOrEqual(0)

      await l.click()
      await expect(titre(page, 'Contradictions (0)')).toBeVisible()
      await expect(page.locator('#titre-ecran')).toBeFocused()
      await expect(page.getByText(DEFINITION)).toBeVisible()
      await expect(page.getByText(/^Contradiction\s:\s«\sIl n'y a rien après la mort\s»/)).toBeVisible()
      await expect(page.getByText(/^Simple tension\s:\s«\sIl faut dire la vérité\s»/)).toBeVisible()
      // F6 C2 : « Deux façons d'en trouver », bouton plein, puis « À la main ».
      await expect(page.getByRole('heading', { level: 2, name: "Deux façons d'en trouver" })).toBeVisible()
      await expect(page.getByRole('button', { name: "Chercher avec l'IA" })).toHaveClass(/btn-principal/)
      await expect(page.getByText(/^À la main\s:\souvre une réponse/)).toBeVisible()
      expect(await debordement(page)).toBeLessThanOrEqual(0)
    })

    test('Fil vert à N : triangle et « · à trancher » sur fond d’alerte ; l’Accueil garde son bandeau ; absente d’une branche', async ({ page }) => {
      await injecter(page, base([lien(ID.l1, ID.h1), lien(ID.v1, ID.h1)]), '/#/filvert')
      const l = ligne(page)
      await expect(l).toHaveAccessibleName('Contradictions : 2 à trancher')
      expect(sp(await l.textContent())).toBe('Contradictions (2) · à trancher')
      await expect(page.locator('.ligne-contra')).toHaveClass(/a-trancher/)
      await expect(l.locator('.attention svg')).toHaveCount(1)
      await expect(bandeau(page)).toHaveCount(0)
      // Jamais de vert sur la ligne (fond d'alerte, texte, triangle).
      const vert = await page.evaluate(() => {
        const sortie: string[] = []
        for (const el of [document.querySelector('.ligne-contra')!, ...document.querySelectorAll('.ligne-contra *')]) {
          const cs = getComputedStyle(el)
          for (const p of [cs.color, cs.backgroundColor]) {
            const m = p.match(/[\d.]+/g)?.map(Number)
            if (m && (m[3] ?? 1) > 0.3 && m[1] > m[0] + 12 && m[1] > m[2] + 12) sortie.push(p)
          }
        }
        return sortie
      })
      expect(vert).toEqual([])
      expect(await debordement(page)).toBeLessThanOrEqual(0)
      await l.click()
      await expect(titre(page, 'Contradictions (2)')).toBeVisible()
      await expect(page.getByText(/^Chaque paire\s:\sdeux réponses de ton fil vert/)).toBeVisible()
      await nav(page).getByRole('button', { name: 'Accueil' }).click()
      await expect(bandeau(page)).toContainText('2 contradictions à trancher')
      await expect(ligne(page)).toHaveCount(0)
      await aller(page, '/filvert/seed-hasard')
      await expect(page.locator('.fv-q, .fv-r').first()).toBeVisible()
      await expect(ligne(page)).toHaveCount(0)
    })

    test('écran : liste, ligne « à la main », puis « Hors fil vert (N) » repliée en dernier ; « Pourquoi, selon l’IA » complet ; retrait', async ({ page }) => {
      await injecter(
        page,
        base([lien(ID.l1, ID.h1, { via: 'approfondir', note: LONGUE }), lien(ID.l2, ID.h1, { via: 'approfondir', note: 'Les deux ne tiennent pas ensemble.' })]),
        '/#/contradictions',
      )
      await expect(titre(page, 'Contradictions (1)')).toBeVisible()
      const pourquoiActif = page.locator('ul.liste-contra').first().locator('.contra-pourquoi')
      await expect(pourquoiActif).toHaveCount(1)
      expect(sp(await pourquoiActif.textContent())).toBe(`Pourquoi, selon l'IA : ${LONGUE}`)
      expect(await coupes(page, '.contra-pourquoi')).toEqual([])
      const hors = page.getByRole('button', { name: 'Hors fil vert (1)' })
      await expect(hors).toHaveAttribute('aria-expanded', 'false')
      // Ordre : liste → « En trouver d'autres » (« Ou à la main ») → section, en dernier.
      const ordre = await page.evaluate(() => {
        const main = document.querySelector('main')!
        const liste = main.querySelector('ul.liste-contra')!
        const section = main.querySelector('section.contra-hors')!
        const aLaMain = [...main.querySelectorAll('p.petit')].find((p) => p.textContent?.startsWith('Ou à la main'))!
        const apres = (x: Node, y: Node) => !!(x.compareDocumentPosition(y) & Node.DOCUMENT_POSITION_FOLLOWING)
        return apres(liste, aLaMain) && apres(aLaMain, section) && !section.nextElementSibling?.matches('ul, section, .note, p:not(.lien-retour *)')
      })
      expect(ordre).toBe(true)
      expect((await hors.boundingBox())!.height).toBeGreaterThanOrEqual(44)
      await hors.click()
      await expect(hors).toHaveAttribute('aria-expanded', 'true')
      const section = page.locator('section.contra-hors')
      await expect(section).toContainText("Elles ne comptent pas tant qu'une des deux réponses n'est pas dans ton fil vert.")
      await expect(section).toContainText('(hors fil vert)')
      await expect(section.locator('.attention')).toHaveCount(0)
      await expect(section.getByRole('button', { name: /^Revoir/ })).toHaveCount(0)
      await expect(section.locator('.contra-pourquoi')).toContainText("Pourquoi, selon l'IA : Les deux ne tiennent pas ensemble.")
      expect(await debordement(page)).toBeLessThanOrEqual(0)
      // État gardé pour la session (rechargement).
      await page.reload()
      await expect(page.getByRole('button', { name: 'Hors fil vert (1)' })).toHaveAttribute('aria-expanded', 'true')

      await section.getByRole('button', { name: /^Ce n'est plus une contradiction/ }).click()
      await expect(toast(page, 'Lien « contredit » retiré')).toBeVisible()
      await expect(page.locator('section.contra-hors')).toHaveCount(0)
      await expect(page.locator('#titre-ecran')).toBeFocused()
      const l = (await dump(page)).contradictions.find((c) => c.id === [ID.l2, ID.h1].sort().join('~'))!
      expect(l.supprimeLe).toBeTruthy()
      expect(l.note).toBe('Les deux ne tiennent pas ensemble.')
    })

    test('Approfondir : consigne stricte, carte à deux côtés, puis « Pourquoi, selon l’IA » dans l’alerte, sur la réponse et l’écran', async ({ page }) => {
      await injecter(page, base())
      await aller(page, '/q/seed-libre-arbitre')
      await page.getByRole('button', { name: 'Approfondir', exact: true }).click()
      await expect(page.locator('.entete .etape')).toHaveAttribute('aria-label', 'Étape 1 sur 3')
      await page.getByRole('switch', { name: /Inclure mon fil vert/ }).check()
      const voir = page.getByRole('button', { name: 'Voir le texte qui sera copié' })
      if ((await voir.getAttribute('aria-expanded')) !== 'true') await voir.click()
      const prompt = (await page.locator('pre.prompt').textContent()) ?? ''
      expect(prompt).toContain('Ne retiens que de vraies contradictions : deux réponses qui ne peuvent pas être vraies en même temps.')
      expect(prompt).toContain('Au plus 10, les plus fortes d’abord.')
      const code = new RegExp(`(F\\d+)\\. .* → ${TXT.h1}`).exec(prompt)![1]
      await page.getByRole('button', { name: 'J’ai la réponse de l’IA → étape 2' }).click()
      await page.getByRole('textbox', { name: 'Réponse de l’IA' }).fill(`### CONTRADICTIONS\n- ${code} | ${LONGUE}`)
      await page.getByRole('button', { name: 'Analyser', exact: true }).click()
      await expect(titre(page, 'Trier les propositions')).toBeVisible()

      const carte = page.locator('ul.liste-props > li').filter({ hasText: 'Contradiction avec ton fil vert' })
      const cotes = carte.locator('.citation-rep')
      await expect(cotes).toHaveCount(2)
      await expect(cotes.nth(0)).toContainText(`« ${TXT.l1} »`)
      await expect(cotes.nth(0)).toContainText(Q_LIBRE)
      await expect(cotes.nth(1)).toContainText(`« ${TXT.h1} »`)
      await expect(cotes.nth(1)).toContainText('Le hasard existe-t-il')
      await expect(carte.locator('.citation-rep button, .citation-rep a')).toHaveCount(0)
      await expect(carte.locator('p.attention')).toContainText('contredit')
      expect(sp(await carte.locator('.contra-pourquoi').textContent())).toBe(`Pourquoi, selon l'IA : ${LONGUE}`)
      expect(await coupes(page, '.prop .citation-rep, .prop .contra-pourquoi')).toEqual([])
      await expect(carte).not.toContainText('⟷')
      expect(await debordement(page)).toBeLessThanOrEqual(0)
      // Côtés non cliquables : toucher un côté ne quitte pas le tri.
      await cotes.nth(1).click()
      await expect(titre(page, 'Trier les propositions')).toBeVisible()

      await carte.getByRole('button', { name: 'Marquer contredit', exact: true }).click()
      await page.getByRole('button', { name: 'Terminer (1 acceptée)', exact: true }).click()
      const alerte = page.getByRole('alertdialog', { name: 'Contradiction dans ton fil vert' })
      await expect(alerte).toBeVisible()
      const p = alerte.locator('.contra-pourquoi')
      expect(sp(await p.textContent())).toBe(`Pourquoi, selon l'IA : ${LONGUE}`)
      // Sous la seconde citation.
      expect(await p.evaluate((e) => e.previousElementSibling?.classList.contains('citation-rep'))).toBe(true)
      await expect(alerte.getByRole('button', { name: 'Garder les deux, je tranche plus tard' })).toBeVisible()
      await alerte.getByRole('button', { name: 'Garder les deux, je tranche plus tard' }).click()
      await expect(alerte).toHaveCount(0)
      const liens = (await dump(page)).contradictions.filter((c) => !c.supprimeLe)
      expect(liens).toHaveLength(1)
      expect(liens[0]).toMatchObject({ via: 'approfondir', note: LONGUE })

      await aller(page, `/r/${ID.l1}`)
      const contredit = page.locator('section[aria-labelledby="t-contredit"]')
      expect(sp(await contredit.locator('.contra-pourquoi').textContent())).toBe(`Pourquoi, selon l'IA : ${LONGUE}`)
      expect(await debordement(page)).toBeLessThanOrEqual(0)
      await aller(page, '/filvert')
      await expect(ligne(page)).toHaveAccessibleName('Contradictions : 1 à trancher')
      await ligne(page).click()
      await expect(titre(page, 'Contradictions (1)')).toBeVisible()
      expect(sp(await page.locator('ul.liste-contra .contra-pourquoi').textContent())).toBe(`Pourquoi, selon l'IA : ${LONGUE}`)
      expect(await debordement(page)).toBeLessThanOrEqual(0)
    })

    test('lien marqué à la main : aucune ligne « Pourquoi » (écran, réponse, alerte)', async ({ page }) => {
      await injecter(page, base())
      await aller(page, `/r/${ID.l1}`)
      await page.getByRole('button', { name: 'Marquer une contradiction' }).click()
      const d = page.getByRole('dialog', { name: 'Contredit quelle réponse ?' })
      await d.getByLabel('Chercher une réponse').fill(TXT.h1)
      await d.locator('.ligne-lien').filter({ hasText: TXT.h1 }).first().click()
      const alerte = page.getByRole('alertdialog', { name: 'Contradiction dans ton fil vert' })
      await expect(alerte).toBeVisible()
      await expect(alerte.locator('.contra-pourquoi')).toHaveCount(0)
      await alerte.getByRole('button', { name: 'Garder les deux, je tranche plus tard' }).click()
      await expect(page.getByRole('heading', { name: 'Contredit (1)' })).toBeVisible()
      await expect(page.locator('.contra-pourquoi')).toHaveCount(0)
      await aller(page, '/contradictions')
      await expect(titre(page, 'Contradictions (1)')).toBeVisible()
      await expect(page.locator('.contra-pourquoi')).toHaveCount(0)
      expect((await dump(page)).contradictions[0].note).toBeUndefined()
    })
  })
}
