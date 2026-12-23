import { expect, test, type Locator, type Page } from '@playwright/test'

/**
 * RECETTE du testeur (complète preciser.spec.ts) — Fonctionnalité 5, étape P2 : « Préciser avec l'IA » — versions plus précises (CA-88, CA-91 à CA-99, Design F5
 * DP1, DP3, DP4, DP6, DP7, DP8, DP11). Parcours complets du plan P2, aussi à 320 px. Textes inventés uniquement.
 * Chaque test a un contexte neuf (base vide, seed de 14 grandes questions) ; le presse-papiers est simulé.
 */

type Fiches = Record<string, Array<Record<string, unknown>>>
type Dump = Record<string, Array<Record<string, any>>>

const T = '2026-12-10T10:00:00.000Z'
const DEPART = 'Faut-il pardonner ?'
const sp = (t: string | null) => (t ?? '').replace(/[  ]/g, ' ')

/** Réponse de l'IA type claude.ai (bloc copié par le bouton) : 4 versions, dont une recopie de la question. */
const REP_PRECISIONS = `### PRÉCISIONS
- Faut-il pardonner à un ami proche qui m'a trahi il y a longtemps ?
- Pardonner veut-il dire oublier ce qu'on m'a fait ?
- Puis-je pardonner sans reprendre contact ?
- Faut-il pardonner ?`
const V1 = "Faut-il pardonner à un ami proche qui m'a trahi il y a longtemps ?"
const V2 = "Pardonner veut-il dire oublier ce qu'on m'a fait ?"

/* ------------------------------------------------------------------ outils */

async function attendreAccueil(page: Page) {
  await expect(page.getByRole('region', { name: 'Mes grandes questions' })).toBeVisible()
}

async function ecrireFiches(page: Page, f: Fiches) {
  await page.evaluate(
    (fiches) =>
      new Promise<void>((ok, ko) => {
        const r = indexedDB.open('guide-de-vie')
        r.onerror = () => ko(r.error)
        r.onsuccess = () => {
          const b = r.result
          const noms = Object.keys(fiches).filter((n) => fiches[n].length)
          const t = b.transaction(noms, 'readwrite')
          for (const nom of noms) for (const fiche of fiches[nom]) t.objectStore(nom).put(fiche)
          t.oncomplete = () => {
            b.close()
            ok()
          }
          t.onerror = () => ko(t.error)
        }
      }),
    f,
  )
}

async function dump(page: Page): Promise<Dump> {
  return page.evaluate(
    () =>
      new Promise<Dump>((ok, ko) => {
        const r = indexedDB.open('guide-de-vie')
        r.onerror = () => ko(r.error)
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
                ok(sortie)
              }
            }
          }
        }
      }),
  )
}

/** Premier démarrage (seed), fiches écrites, puis `route`. */
async function injecter(page: Page, f: Fiches, route = '/#/') {
  await page.goto('/')
  await attendreAccueil(page)
  await ecrireFiches(page, f)
  await page.goto(route)
  await page.reload()
  await expect(page.locator('main')).toBeVisible()
}

async function simulerPresse(page: Page) {
  await page.addInitScript(() => {
    const w = window as any
    w.__copie = null
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: (t: string) => {
          w.__copie = t
          return Promise.resolve()
        },
        readText: () => Promise.reject(new DOMException('refusé', 'NotAllowedError')),
      },
    })
  })
}

const tag = (id: string, nom: string) => ({ id, nom, cle: nom.toLowerCase().normalize('NFD').replace(/\p{M}/gu, ''), creeLe: T, modifieLe: T })
const lienTag = (tagId: string, questionId: string) => ({ id: `${tagId}>${questionId}`, tagId, questionId, creeLe: T, modifieLe: T })

/**
 * « Faut-il pardonner ? » (sans réponse, tags Santé et Couple, situation inventée) rangée À DEUX ENDROITS : en tête des
 * grandes questions, et sous « La vie est chimie » (n°1 de « Qu'est-ce que la vie ? »), entre deux sous-questions.
 */
function arbrePardon({ deuxEndroits = true, situation = true } = {}): Fiches {
  const r = (questionId: string, parentId: string, ordre: number) => ({ id: `${parentId}>${questionId}`, questionId, parentId, ordre, creeLe: T, modifieLe: T })
  return {
    questions: [
      { id: 'pardon', texte: DEPART, creeLe: T, modifieLe: T, ...(situation ? { contexte: 'Un ami inventé, une brouille ancienne.', contexteLe: T } : {}) },
      { id: 'sx', texte: 'Sous-question X ?', creeLe: T, modifieLe: T },
      { id: 'sy', texte: 'Sous-question Y ?', creeLe: T, modifieLe: T },
    ],
    reponses: [{ id: 'r-v1', questionId: 'seed-vie', creeLe: T, modifieLe: T }],
    reponseVersions: [{ id: 'v-r-v1', reponseId: 'r-v1', texte: 'La vie est chimie', pourquoi: '', creeLe: T }],
    classementVersions: [{ id: 'c-vie', questionId: 'seed-vie', ordre: ['r-v1', '?'], ecartees: [], creeLe: T }],
    rattachements: [
      r('pardon', 'racine', -1),
      r('sx', 'r-v1', 0),
      ...(deuxEndroits ? [r('pardon', 'r-v1', 1)] : []),
      r('sy', 'r-v1', 2),
    ],
    tags: [tag('tag:sante', 'Santé'), tag('tag:couple', 'Couple')],
    questionTags: [lienTag('tag:sante', 'pardon'), lienTag('tag:couple', 'pardon')],
  }
}

const enTeteLabel = (page: Page) => page.locator('.entete .entete-label')
const titre = (page: Page, t: string | RegExp) => page.getByRole('heading', { level: 1, name: t })
const carteDe = (page: Page, t: string | RegExp) => page.locator('ul.liste-props > li.prop').filter({ hasText: t })
const groupe = (page: Page) => page.locator('ul.liste-props > li.prop-groupe')
const caseGarder = (page: Page) => page.getByRole('checkbox', { name: 'Garder aussi la question de départ' })
const terminer = (page: Page, n: number) => page.getByRole('button', { name: `Terminer (${n} acceptée${n > 1 ? 's' : ''})`, exact: true })
const confirmation = (page: Page) => page.getByRole('alertdialog', { name: 'Terminer ?' })
const accepter = (c: Locator) => c.getByRole('button', { name: 'Accepter', exact: true }).click()
async function expectEtape(page: Page, n: 1 | 2 | 3) {
  await expect(page.locator('.entete .etape')).toHaveAttribute('aria-label', `Étape ${n} sur 3`)
}

async function collerEtAnalyser(page: Page, texte: string) {
  await page.getByRole('button', { name: 'J’ai la réponse de l’IA → étape 2' }).click()
  await expectEtape(page, 2)
  await page.getByRole('textbox', { name: 'Réponse de l’IA' }).fill(texte)
  await page.getByRole('button', { name: 'Analyser', exact: true }).click()
  await expectEtape(page, 3)
}

const sousDeChimie = async (page: Page) => {
  await page.goto('/#/r/r-v1')
  await expect(page.locator('main')).toBeVisible()
  await expect(page.locator('main .liste-sous-r')).toBeVisible()
  return (await page.locator('main .liste-sous-r .lq').allInnerTexts()).map(sp)
}

async function debordement(page: Page) {
  return page.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - window.innerWidth)
}

/** Éléments interactifs visibles (hors zones inertes) de moins de 44 × 44 px. */
async function tropPetits(page: Page, racine = 'body') {
  return page.evaluate((sel) => {
    const out: string[] = []
    for (const el of document.querySelector(sel)!.querySelectorAll<HTMLElement>('button, a[href], input, textarea')) {
      if (el.closest('[inert]')) continue
      if (el instanceof HTMLInputElement && el.closest('label')) continue
      const r = el.getBoundingClientRect()
      if (r.width && r.height && (r.width < 43.5 || r.height < 43.5))
        out.push(`${(el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 40)} ${Math.round(r.width)}x${Math.round(r.height)}`)
    }
    return out
  }, racine)
}

test.describe('recette P2 : parseur de bout en bout (CA-92, CA-93)', () => {
  test('format « copié à la main » : sans ###, titre en gras, puces numérotées ; PRÉCISIONS puis QUESTIONS restent deux groupes ; doublon avec une question existante', async ({ page }) => {
    await simulerPresse(page)
    await injecter(page, arbrePardon(), '/#/q/pardon')
    await page.getByRole('button', { name: 'Préciser la question avec l’IA' }).click()
    await collerEtAnalyser(
      page,
      `Voici ma proposition !\n\n**Précisions :**\n1. **${V1}**\n2. ${V2}\n3. Sous-question X ?\n\n**Questions :**\n- Que reste-t-il après une trahison ?\n\nBonne réflexion.`,
    )
    await expect(groupe(page).getByRole('heading', { level: 2 })).toHaveText(/Versions plus précises \(3\)/i)
    // la question de la section QUESTIONS n'est PAS une version précise
    const q = carteDe(page, 'Que reste-t-il après une trahison ?')
    await expect(q).toHaveCount(1)
    await expect(groupe(page)).not.toContainText('Que reste-t-il après une trahison')
    await expect(carteDe(page, 'Sous-question X ?').filter({ hasText: 'existe déjà' })).toHaveCount(1)
    await expect(carteDe(page, 'Sous-question X ?').filter({ hasText: 'c’est la question de départ' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: /Tout accepter/ })).toHaveCount(0)
    await expect(carteDe(page, V1).getByRole('button', { name: 'Accepter', exact: true })).toBeVisible()
  })

  test('sur une réponse : une section PRÉCISIONS collée est ignorée (aucun groupe), l’option est absente', async ({ page }) => {
    await simulerPresse(page)
    await injecter(page, arbrePardon(), '/#/r/r-v1')
    await page.getByRole('button', { name: 'Approfondir', exact: true }).click()
    await expect(page.getByRole('checkbox', { name: 'des versions plus précises de ma question' })).toHaveCount(0)
    await collerEtAnalyser(page, '### PRÉCISIONS\n- Une version A ?\n- Une version B ?\n\n### QUESTIONS\n- Une vraie question ?')
    await expect(groupe(page)).toHaveCount(0)
    await expect(carteDe(page, 'Une version A ?')).toHaveCount(0)
    await expect(carteDe(page, 'Une vraie question ?')).toHaveCount(1)
  })
})

test.describe('recette P2 : entrées et abandon (CA-98)', () => {
  test('« Ajouter et préciser avec l’IA » (sous-question d’une réponse) : question créée sous la réponse, mode Préciser ; abandon : elle reste', async ({ page }) => {
    await simulerPresse(page)
    await injecter(page, arbrePardon({ deuxEndroits: false }), '/#/r/r-v1')
    await page.getByRole('button', { name: 'Sous-question', exact: true }).click()
    const d = page.getByRole('dialog', { name: 'Nouvelle sous-question' })
    await d.getByRole('textbox', { name: 'Question' }).fill('Que faire d’une rancune ?')
    await d.getByRole('button', { name: 'Ajouter et préciser avec l’IA' }).click()
    await expectEtape(page, 1)
    await expect(enTeteLabel(page)).toHaveText('Préciser')
    // abandon : on quitte sans rien analyser
    await page.goto('/#/')
    await attendreAccueil(page)
    expect(await sousDeChimie(page)).toContain('Que faire d’une rancune ?')
    const dd = await dump(page)
    expect(dd.questions.filter((q) => q.texte === 'Que faire d’une rancune ?')).toHaveLength(1)
  })

  test('« Créer et préciser avec l’IA » avec un titre vide : refus, rien d’écrit', async ({ page }) => {
    await page.goto('/')
    await attendreAccueil(page)
    const avant = (await dump(page)).questions.length
    await page.getByRole('button', { name: 'Nouvelle grande question' }).click()
    const f = page.getByRole('dialog', { name: 'Nouvelle grande question' })
    await f.getByRole('button', { name: 'Créer et préciser avec l’IA' }).click()
    await expect(f).toBeVisible()
    await expect(page.locator('.entete .etape')).toHaveCount(0)
    expect((await dump(page)).questions.length).toBe(avant)
  })
})

test.describe('recette P2 : liste « Versions plus précises (N) » (CA-100)', () => {
  test('7 versions actives + 1 supprimée : « (7) », 5 puis « Afficher les 2 autres » ; absente sans version', async ({ page }) => {
    const f = arbrePardon({ deuxEndroits: false })
    const vs = Array.from({ length: 8 }, (_, i) => ({
      id: `pv${i}`,
      texte: `Version numéro ${i + 1} ?`,
      preciseDe: 'pardon',
      creeLe: T,
      modifieLe: T,
      ...(i === 7 ? { supprimeLe: T } : {}),
    }))
    f.questions.push(...vs)
    await injecter(page, f, '/#/q/pardon')
    const liste = page.getByRole('region', { name: 'Versions plus précises (7)' })
    await expect(liste).toBeVisible()
    await expect(liste.locator('li')).toHaveCount(5)
    await liste.getByRole('button', { name: 'Afficher les 2 autres' }).click()
    await expect(liste.locator('li')).toHaveCount(7)
    await expect(liste).not.toContainText('Version numéro 8')
    await page.goto('/#/q/sx')
    await expect(titre(page, 'Sous-question X ?')).toBeVisible()
    await expect(page.getByRole('region', { name: /Versions plus précises/ })).toHaveCount(0)
  })
})

test.describe('recette P2 : 320 px, écran Approfondir 3/3 en mode Préciser', () => {
  test.use({ viewport: { width: 320, height: 640 } })
  test('groupe, cartes, case et Terminer sans débordement, cibles ≥ 44 px', async ({ page }) => {
    await simulerPresse(page)
    await injecter(page, arbrePardon(), '/#/q/pardon')
    await page.getByRole('button', { name: 'Préciser la question avec l’IA' }).click()
    await collerEtAnalyser(page, REP_PRECISIONS)
    expect(await debordement(page)).toBeLessThanOrEqual(0)
    expect(await tropPetits(page, 'main')).toEqual([])
    await accepter(carteDe(page, V1))
    await caseGarder(page).uncheck()
    await terminer(page, 1).click()
    await expect(confirmation(page)).toBeVisible()
    expect(await debordement(page)).toBeLessThanOrEqual(0)
  })
})
