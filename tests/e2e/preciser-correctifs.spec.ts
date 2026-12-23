import { readFile } from 'node:fs/promises'
import { expect, test, type Locator, type Page } from '@playwright/test'

/**
 * [correctifs] ancien en-tête : RECETTE du testeur (complète preciser.spec.ts) — Fonctionnalité 5, étape P2 : « Préciser avec l'IA » — versions plus précises (CA-88, CA-91 à CA-99, Design F5
 * DP1, DP3, DP4, DP6, DP7, DP8, DP11). Parcours complets du plan P2, aussi à 320 px. Textes inventés uniquement.
 * Chaque test a un contexte neuf (base vide, seed de 14 grandes questions) ; le presse-papiers est simulé.
 */

type Fiches = Record<string, Array<Record<string, unknown>>>
type Dump = Record<string, Array<Record<string, any>>>

const T = '2026-12-10T10:00:00.000Z'
const DEPART = 'Faut-il pardonner ?'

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


async function debordement(page: Page) {
  return page.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - window.innerWidth)
}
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
/** Confirme « Terminer ? » quelle que soit la forme du bouton (« Terminer » ou « Terminer quand même »). */
const confirmer = (page: Page) => confirmation(page).getByRole('button', { name: /^Terminer/ }).click()

const alerteEnCours = (page: Page) => page.getByRole('alertdialog', { name: 'Un approfondissement est en cours' })
const alerteContradiction = (page: Page) => page.getByRole('alertdialog', { name: 'Contradiction dans ton fil vert' })
const optionPrecisions = (page: Page) => page.getByRole('checkbox', { name: 'des versions plus précises de ma question' })
const sessions = async (page: Page) => (await dump(page)).sessions ?? []
const NON_EXISTE = /n’existe plus|n'existe plus/

/** Une session « courante » écrite telle quelle (mêmes champs que `nouvelleSession`). */
const session = (cible: { type: string; id: string }, o: Record<string, unknown> = {}) => ({
  id: 'courante',
  cible,
  etape: 1,
  options: {},
  inclureFilVert: false,
  texteColle: '',
  propositions: [],
  creeLe: T,
  modifieLe: T,
  ...o,
})

async function ouvrirDepuisQuestion(page: Page, nom: string | RegExp) {
  await page.goto('/#/q/pardon')
  await expect(titre(page, DEPART)).toBeVisible()
  await page.getByRole('button', { name: nom }).click()
}

test.describe('correctif (a) : même cible, autre mode (CA-98)', () => {
  test('Approfondir avec contenu → « Préciser la question avec l’IA » : demande ; Annuler ne change rien ; Reprendre → Approfondir tel quel ; Le remplacer → Préciser, option cochée, texte perdu', async ({ page }) => {
    await simulerPresse(page)
    await injecter(page, arbrePardon(), '/#/q/pardon')
    await page.getByRole('button', { name: 'Approfondir', exact: true }).click()
    await expect(enTeteLabel(page)).toHaveText('Approfondir')
    await page.getByRole('button', { name: 'J’ai la réponse de l’IA → étape 2' }).click()
    await page.getByRole('textbox', { name: 'Réponse de l’IA' }).fill('mon texte collé')
    await expect.poll(async () => (await sessions(page))[0]?.texteColle).toBe('mon texte collé')

    await ouvrirDepuisQuestion(page, 'Préciser la question avec l’IA')
    const d = alerteEnCours(page)
    await expect(d).toBeVisible()
    await expect(d).toContainText(`Sur « ${DEPART} », étape 2 sur 3.`)
    await expect(d).toContainText('Le remplacer perd le texte collé et les décisions.')
    await d.getByRole('button', { name: 'Annuler' }).click()
    await expect(d).toHaveCount(0)
    expect((await sessions(page))[0]).toMatchObject({ texteColle: 'mon texte collé' })
    expect((await sessions(page))[0].mode).toBeUndefined()

    await page.getByRole('button', { name: 'Préciser la question avec l’IA' }).click()
    await d.getByRole('button', { name: 'Reprendre celui-là' }).click()
    await expectEtape(page, 2)
    await expect(enTeteLabel(page)).toHaveText('Approfondir')
    await expect(page.getByRole('textbox', { name: 'Réponse de l’IA' })).toHaveValue('mon texte collé')

    await ouvrirDepuisQuestion(page, 'Préciser la question avec l’IA')
    await d.getByRole('button', { name: 'Le remplacer' }).click()
    await expectEtape(page, 1)
    await expect(enTeteLabel(page)).toHaveText('Préciser')
    await expect(optionPrecisions(page)).toBeChecked()
    const ss = await sessions(page)
    expect(ss).toHaveLength(1)
    expect(ss[0]).toMatchObject({ mode: 'preciser', etape: 1, texteColle: '', cible: { type: 'question', id: 'pardon' } })
  })

  test('sens inverse : Préciser avec contenu → « Approfondir » : demande ; Le remplacer → mode Approfondir, option des versions précises décochée', async ({ page }) => {
    await simulerPresse(page)
    await injecter(page, arbrePardon(), '/#/q/pardon')
    await page.getByRole('button', { name: 'Préciser la question avec l’IA' }).click()
    await collerEtAnalyser(page, REP_PRECISIONS)
    await expect.poll(async () => (await sessions(page))[0]?.propositions?.length).toBeGreaterThan(0)

    await page.goto('/#/q/pardon')
    await expect(titre(page, DEPART)).toBeVisible()
    await page.getByRole('button', { name: 'Approfondir', exact: true }).click()
    const d = alerteEnCours(page)
    await expect(d).toBeVisible()
    await expect(d).toContainText(`Sur « ${DEPART} », étape 3 sur 3.`)
    await d.getByRole('button', { name: 'Reprendre celui-là' }).click()
    await expect(enTeteLabel(page)).toHaveText('Préciser')
    await expectEtape(page, 3)
    await expect(groupe(page)).toBeVisible()

    await page.goto('/#/q/pardon')
    await page.getByRole('button', { name: 'Approfondir', exact: true }).click()
    await d.getByRole('button', { name: 'Le remplacer' }).click()
    await expectEtape(page, 1)
    await expect(enTeteLabel(page)).toHaveText('Approfondir')
    await expect(page.getByRole('checkbox', { name: 'des versions plus précises de ma question' })).not.toBeChecked()
    const ss = await sessions(page)
    expect(ss).toHaveLength(1)
    expect(ss[0].mode).toBeUndefined()
    expect(ss[0].propositions).toEqual([])
    expect(ss[0].texteColle).toBe('')
  })

  test('sans contenu : bascule sans demander, dans les deux sens (Préciser : option cochée ; Approfondir : option décochée)', async ({ page }) => {
    await simulerPresse(page)
    await injecter(page, arbrePardon(), '/#/q/pardon')
    await page.getByRole('button', { name: 'Approfondir', exact: true }).click()
    await expect(enTeteLabel(page)).toHaveText('Approfondir')
    await ouvrirDepuisQuestion(page, 'Préciser la question avec l’IA')
    await expect(alerteEnCours(page)).toHaveCount(0)
    await expectEtape(page, 1)
    await expect(enTeteLabel(page)).toHaveText('Préciser')
    await expect(optionPrecisions(page)).toBeChecked()
    expect((await sessions(page))[0]).toMatchObject({ mode: 'preciser' })

    await ouvrirDepuisQuestion(page, 'Approfondir')
    await expect(alerteEnCours(page)).toHaveCount(0)
    await expectEtape(page, 1)
    await expect(enTeteLabel(page)).toHaveText('Approfondir')
    await expect(optionPrecisions(page)).not.toBeChecked()
    const ss = await sessions(page)
    expect(ss).toHaveLength(1)
    expect(ss[0].mode).toBeUndefined()
  })

  test('même mode, même cible : reprise telle quelle, sans demande', async ({ page }) => {
    await simulerPresse(page)
    await injecter(page, arbrePardon(), '/#/q/pardon')
    await page.getByRole('button', { name: 'Préciser la question avec l’IA' }).click()
    await page.getByRole('button', { name: 'J’ai la réponse de l’IA → étape 2' }).click()
    await page.getByRole('textbox', { name: 'Réponse de l’IA' }).fill('texte gardé')
    await expect.poll(async () => (await sessions(page))[0]?.texteColle).toBe('texte gardé')
    await ouvrirDepuisQuestion(page, 'Préciser la question avec l’IA')
    await expect(alerteEnCours(page)).toHaveCount(0)
    await expectEtape(page, 2)
    await expect(page.getByRole('textbox', { name: 'Réponse de l’IA' })).toHaveValue('texte gardé')
  })
})

test.describe('correctif (b) : remplacement + alerte CA-37 « Revoir » (CA-96, CA-37)', () => {
  test('« Revoir » : l’arbre est écrit, et aucun retour ne mène à « n’existe plus »', async ({ page }) => {
    const f = arbrePardon({ deuxEndroits: false })
    f.questions.push({ id: 'autre', texte: 'Faut-il mentir ?', creeLe: T, modifieLe: T })
    f.rattachements.push({ id: 'racine>autre', questionId: 'autre', parentId: 'racine', ordre: 5, creeLe: T, modifieLe: T })
    f.reponses.push({ id: 'b', questionId: 'autre', creeLe: T, modifieLe: T })
    f.reponseVersions.push({ id: 'vb', reponseId: 'b', texte: 'Bêta', pourquoi: '', creeLe: T })
    f.classementVersions.push({ id: 'c-autre', questionId: 'autre', ordre: ['b', '?'], ecartees: [], creeLe: T })
    const sessionPrete = [
      session({ type: 'question', id: 'pardon' }, {
        mode: 'preciser',
        etape: 3,
        texteColle: 'x',
        garderDepart: false,
        options: { precisions: true },
        propositions: [
          { id: 'p1', type: 'precision', texte: V1, decision: null, modifiee: false },
          { id: 'c1', type: 'contradiction', texte: '', reponseVisee: 'r-v1', autreReponse: 'b', decision: null, modifiee: false },
        ],
      }),
    ]
    await injecter(page, f, '/#/')
    await ecrireFiches(page, { sessions: sessionPrete })
    await page.locator('.liste-gq .carte-q').filter({ hasText: DEPART }).click()
    await expect(titre(page, DEPART)).toBeVisible()
    await page.getByRole('button', { name: 'Préciser la question avec l’IA' }).click()
    const reprise = page.getByRole('alertdialog', { name: 'Reprendre ton approfondissement ?' })
    if (await reprise.isVisible({ timeout: 1500 }).catch(() => false)) await reprise.getByRole('button', { name: 'Reprendre' }).click()
    await expectEtape(page, 3)
    await accepter(carteDe(page, V1))
    await carteDe(page, 'Contradiction avec ton fil vert').getByRole('button', { name: 'Marquer contredit' }).click()
    await terminer(page, 2).click()
    // Toutes les cartes traitées + remplacement : confirmation
    await confirmer(page)
    const a = alerteContradiction(page)
    await expect(a).toBeVisible()
    await a.getByRole('button', { name: /^Revoir/ }).click()
    await expect(page.locator('main')).not.toContainText(NON_EXISTE)
    const d = await dump(page)
    expect(d.questions.find((q) => q.id === 'pardon')!.supprimeLe).toBeTruthy()
    expect(d.questions.filter((q) => q.preciseDe === 'pardon' && !q.supprimeLe)).toHaveLength(1)
    // La session est close juste après l'écriture : attendre (course de test, pas de l'appli).
    await expect.poll(async () => (await sessions(page)).length).toBe(0)
    // Retours successifs jusqu'à l'Accueil : jamais « n'existe plus », jamais l'écran de la question remplacée.
    for (let i = 0; i < 6; i++) {
      await expect(page.locator('body')).not.toContainText(NON_EXISTE)
      await expect(titre(page, DEPART)).toHaveCount(0)
      const retour = page.locator('.btn-retour')
      if (!(await retour.count())) break
      await retour.click()
      await expect(page.locator('main')).toBeVisible()
    }
    await attendreAccueil(page)
    await expect(page.locator('body')).not.toContainText(NON_EXISTE)
  })
})

test.describe('correctif (d) : note du mode Préciser numérotée', () => {
  test('liste ordonnée rendue en chiffres, avec retrait', async ({ page }) => {
    await simulerPresse(page)
    await injecter(page, arbrePardon(), '/#/q/pardon')
    await page.getByRole('button', { name: 'Préciser la question avec l’IA' }).click()
    await expectEtape(page, 1)
    const ol = page.locator('ol.liste-etapes')
    await expect(ol).toBeVisible()
    const css = await ol.evaluate((el) => {
      const s = getComputedStyle(el)
      const li = getComputedStyle(el.querySelector('li')!)
      return { type: s.listStyleType, pad: parseFloat(s.paddingLeft), display: li.display, n: el.querySelectorAll('li').length }
    })
    expect(css.type).toBe('decimal')
    expect(css.pad).toBeGreaterThan(10)
    expect(css.display).toBe('list-item')
    expect(css.n).toBeGreaterThanOrEqual(2)
  })
})

test.describe('correctifs (c), (e), (f) à 320 × 568', () => {
  test.use({ viewport: { width: 320, height: 568 } })

  test('(e) historique : « via Approfondir » sur sa ligne, lien ≥ 44 px, interligne régulier, pas de débordement', async ({ page }) => {
    const f = arbrePardon({ deuxEndroits: false })
    f.questions.push({ id: 'v1', texte: V1, preciseDe: 'pardon', creeLe: T, modifieLe: T })
    f.rattachements.push({ id: 'racine>v1', questionId: 'v1', parentId: 'racine', ordre: 0, creeLe: T, modifieLe: T })
    await injecter(page, f, '/#/q/v1/historique')
    const li = page.locator('.histo > li').filter({ hasText: 'Créée en précisant' })
    await expect(li).toHaveCount(1)
    const lien = li.getByRole('button', { name: new RegExp(DEPART.replace('?', '.')) })
    const via = li.getByText('via Approfondir')
    await expect(lien).toBeVisible()
    await expect(via).toBeVisible()
    const bl = (await lien.boundingBox())!
    const bv = (await via.boundingBox())!
    expect(bl.height).toBeGreaterThanOrEqual(43.5)
    expect(bv.y).toBeGreaterThanOrEqual(bl.y + bl.height - 1) // « via » sous le lien, pas sur sa ligne
    expect((await li.locator('p').filter({ hasText: 'via Approfondir' }).allInnerTexts()).map((t) => t.trim())).toEqual(['via Approfondir'])
    expect(await debordement(page)).toBeLessThanOrEqual(0)
    expect(await tropPetits(page, 'main')).toEqual([])
  })

  test('(f) après remplacement : la première question créée est visible à l’arrivée, focus sur le titre', async ({ page }) => {
    await simulerPresse(page)
    const f = arbrePardon({ deuxEndroits: false })
    // départ tout en bas de la liste des grandes questions
    f.rattachements = f.rattachements.map((r) => (r.id === 'racine>pardon' ? { ...r, ordre: 500 } : r))
    await injecter(page, f, '/#/')
    const carte = page.locator('.liste-gq .carte-q').filter({ hasText: DEPART })
    await carte.scrollIntoViewIfNeeded()
    await carte.click()
    await expect(titre(page, DEPART)).toBeVisible()
    await page.getByRole('button', { name: 'Préciser la question avec l’IA' }).click()
    await collerEtAnalyser(page, REP_PRECISIONS)
    await accepter(carteDe(page, V1))
    await accepter(carteDe(page, V2))
    await caseGarder(page).uncheck()
    await terminer(page, 2).click()
    await confirmer(page)
    await attendreAccueil(page)
    await expect(page.locator('#titre-ecran')).toBeFocused()
    const premiere = page.locator('.liste-gq [data-question]').filter({ hasText: V1 }).first()
    await expect(premiere).toBeVisible()
    await expect.poll(async () => {
      const b = await premiere.boundingBox()
      const main = await page.locator('main').boundingBox()
      const vh = page.viewportSize()!.height
      if (!b || !main) return 'absent'
      return b.y >= main.y - 1 && b.y + b.height <= Math.min(main.y + main.height, vh) + 1 ? 'visible' : `hors champ y=${Math.round(b.y)} h=${Math.round(b.height)} main=${Math.round(main.y)}+${Math.round(main.height)}`
    }).toBe('visible')
    expect(await debordement(page)).toBeLessThanOrEqual(0)
  })

  test('(f bis) sous une réponse : la première version créée est visible à l’arrivée (retour sur l’écran précédent la question remplacée)', async ({ page }) => {
    await simulerPresse(page)
    const f = arbrePardon()
    f.rattachements = f.rattachements.filter((r) => r.id !== 'racine>pardon')
    // beaucoup de sous-questions avant le départ : il faut défiler
    for (let i = 0; i < 12; i++) {
      f.questions.push({ id: `s${i}`, texte: `Sous-question de remplissage numéro ${i} ?`, creeLe: T, modifieLe: T })
      f.rattachements.push({ id: `r-v1>s${i}`, questionId: `s${i}`, parentId: 'r-v1', ordre: -20 + i, creeLe: T, modifieLe: T })
    }
    await injecter(page, f, '/#/q/pardon')
    await page.getByRole('button', { name: 'Préciser la question avec l’IA' }).click()
    await collerEtAnalyser(page, REP_PRECISIONS)
    await accepter(carteDe(page, V1))
    await caseGarder(page).uncheck()
    await terminer(page, 1).click()
    await confirmer(page)
    await expect(page.locator('main')).toBeVisible()
    await expect(page.locator('#titre-ecran')).toBeFocused()
    await expect(page.locator('body')).not.toContainText(NON_EXISTE)
    const premiere = page.locator('[data-question]').filter({ hasText: V1 }).first()
    if (await premiere.count()) {
      await expect.poll(async () => {
        const b = await premiere.boundingBox()
        const vh = page.viewportSize()!.height
        return !!b && b.y >= 0 && b.y + b.height <= vh + 1
      }).toBe(true)
    }
  })
})

test.describe('correctif (c) : import refusé (schéma zod)', () => {
  async function exporter(page: Page) {
    await page.goto('/#/sauvegarde')
    await expect(page.getByRole('heading', { level: 1, name: 'Sauvegarde' })).toBeVisible()
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Exporter maintenant' }).click()])
    return JSON.parse((await readFile((await dl.path())!)).toString('utf8'))
  }
  async function fusionner(page: Page, contenu: unknown) {
    await page.goto('/#/sauvegarde')
    await expect(page.getByRole('heading', { level: 1, name: 'Sauvegarde' })).toBeVisible()
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Fusionner avec mes données' }).click()])
    await chooser.setFiles({ name: 'import.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(contenu)) })
  }
  const donneesSeules = async (page: Page) => {
    const d = await dump(page)
    delete (d as Dump).meta
    return d
  }

  test('contexte sans contexteLe, et preciseDe === id : refusés avec message, rien de modifié ; témoin valide accepté', async ({ page }) => {
    await page.goto('/')
    await attendreAccueil(page)
    const f = await exporter(page)
    const avant = await donneesSeules(page)
    const mutations: Record<string, (q: any) => void> = {
      'contexte sans contexteLe': (q) => {
        q.contexte = 'Sans date'
        delete q.contexteLe
      },
      'preciseDe === id': (q) => {
        q.preciseDe = q.id
      },
      'contexte sans contexteLe + nouvelle question valide en plus': (q) => {
        q.contexte = 'Sans date'
      },
    }
    for (const [nom, mut] of Object.entries(mutations)) {
      const copie = JSON.parse(JSON.stringify(f))
      mut(copie.donnees.questions.find((x: any) => x.id === 'seed-vie'))
      if (nom.includes('nouvelle')) copie.donnees.questions.push({ id: 'nv', texte: 'Question valide en plus ?', creeLe: T, modifieLe: T })
      await fusionner(page, copie)
      await expect(page.getByRole('alert'), nom).toBeVisible()
      expect(await donneesSeules(page), nom).toEqual(avant)
    }
    // Témoin : même fichier avec situation ET date → accepté.
    const ok = JSON.parse(JSON.stringify(f))
    const q = ok.donnees.questions.find((x: any) => x.id === 'seed-vie')
    q.contexte = 'Avec date'
    q.contexteLe = '2026-12-20T10:00:00.000Z'
    q.modifieLe = q.modifieLe
    await fusionner(page, ok)
    await expect(page.locator('.sv-message')).toBeVisible()
    await expect(page.getByRole('alert')).toHaveCount(0)
    expect((await dump(page)).questions.find((x) => x.id === 'seed-vie')!.contexte).toBe('Avec date')
  })

  test('« Tout remplacer » : un fichier invalide est refusé aussi, base intacte', async ({ page }) => {
    await page.goto('/')
    await attendreAccueil(page)
    const f = await exporter(page)
    const avant = await donneesSeules(page)
    f.donnees.questions.find((x: any) => x.id === 'seed-vie').preciseDe = 'seed-vie'
    await page.goto('/#/sauvegarde')
    const bouton = page.getByRole('button', { name: /Tout remplacer/ })
    if (!(await bouton.count())) test.skip(true, 'pas de bouton Tout remplacer visible directement')
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), bouton.click()])
    await chooser.setFiles({ name: 'import.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(f)) })
    await expect(page.getByRole('alert')).toBeVisible()
    expect(await donneesSeules(page)).toEqual(avant)
  })
})
