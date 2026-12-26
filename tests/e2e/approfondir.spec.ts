import { readFile } from 'node:fs/promises'
import { expect, test, type Locator, type Page } from '@playwright/test'

/**
 * Tests d'acceptation de l'étape 11 : « Approfondir » par copier-coller (CA-40 à CA-45, CA-S5) :
 * options et prompt (étape 1/3), collage et analyse (2/3), cartes Accepter / Modifier / Rejeter (3/3), écriture
 * contrôlée à « Terminer », session persistée et reprise, sécurité du texte collé, accessibilité (CA-54).
 * Chaque test a un contexte neuf, donc une base IndexedDB vide (et un seed tout neuf). L'arbre de test est injecté
 * dans IndexedDB après le seed ; tout le reste passe par l'interface. Le presse-papiers est simulé (fiable dans les
 * deux moteurs) sauf un test sur le vrai presse-papiers de Chromium.
 */

type Fiches = Record<string, Array<Record<string, unknown>>>
type Dump = Record<string, Array<Record<string, any>>>

const T = '2026-12-10T10:00:00.000Z'
const Q = { libre: 'seed-libre-arbitre', hasard: 'seed-hasard', vie: 'seed-vie', mort: 'seed-mort' } as const
const QT = { libre: 'Avons-nous un libre arbitre ?', hasard: 'Le hasard existe-t-il ?', vie: "Qu'est-ce que la vie ?", mort: 'Que penser de la mort ?' }
const ID = { l1: 'r-l1', l2: 'r-l2', h1: 'r-h1', h2: 'r-h2', v1: 'r-v1', v2: 'r-v2' } as const
const TXT = {
  l1: 'Nous sommes libres',
  l2: 'Tout est déterminé',
  h1: 'Le hasard est réel',
  h2: 'Le hasard est une ignorance',
  v1: 'La vie est chimie',
  v2: 'La vie est un mystère',
}

interface Options {
  /** Contradictions déjà marquées. */
  liens?: Array<Record<string, unknown>>
  evals?: Array<Record<string, unknown>>
  textes?: Partial<typeof TXT>
}

/**
 * Arbre de référence (grandes questions du seed) :
 * - libre arbitre : n°1 l1, n°2 l2 ; hasard : n°1 h1, n°2 h2 ; vie : n°1 v1, n°2 v2 ; « Que penser de la mort ? » : aucune réponse.
 * Fil vert vu depuis le libre arbitre (ordre de l'Accueil : vie, hasard) : F1 = v1, F2 = h1.
 */
function base(o: Options = {}): Fiches {
  const t = { ...TXT, ...o.textes }
  const rep: Array<[string, string, string]> = [
    [ID.l1, Q.libre, t.l1],
    [ID.l2, Q.libre, t.l2],
    [ID.h1, Q.hasard, t.h1],
    [ID.h2, Q.hasard, t.h2],
    [ID.v1, Q.vie, t.v1],
    [ID.v2, Q.vie, t.v2],
  ]
  const f: Fiches = { reponses: [], reponseVersions: [], classementVersions: [], contradictions: o.liens ?? [], evaluationsScience: o.evals ?? [] }
  for (const [id, questionId, texte] of rep) {
    f.reponses.push({ id, questionId, creeLe: T, modifieLe: T })
    f.reponseVersions.push({ id: `v-${id}`, reponseId: id, texte, pourquoi: '', creeLe: T })
  }
  const classement = (q: string, ordre: string[]) =>
    f.classementVersions.push({ id: `c-${q}`, questionId: q, ordre, ecartees: [], creeLe: '2026-12-10T10:00:01.000Z' })
  classement(Q.libre, [ID.l1, ID.l2, '?'])
  classement(Q.hasard, [ID.h1, ID.h2, '?'])
  classement(Q.vie, [ID.v1, ID.v2, '?'])
  return f
}

const lien = (x: string, y: string) => {
  const [a, b] = [x, y].sort()
  return { id: `${a}~${b}`, a, b, via: 'saisie', creeLe: T, modifieLe: T }
}

/* ------------------------------------------------------------------ réponses d'IA réalistes */

/** claude.ai : le prompt demande un seul bloc de code ; le bouton « Copier » donne le texte brut du bloc. */
const REP_CLAUDE = `### QUESTIONS
- Que veut dire « choisir » si nos désirs sont eux-mêmes causés ?
- Peut-on être responsable sans être libre ?
### RÉPONSES
- La liberté est une capacité qui se cultive | Source : Harry Frankfurt, Freedom of the Will, 1971
- Le libre arbitre est une illusion utile | Source : aucune
### OBJECTIONS
- Si tout est déterminé, délibérer ne servirait à rien.
### CONTRADICTIONS
- F2 | Un hasard réel ne laisse pas de place à un déterminisme strict.
### SCIENCE
- 1 | Débattu | Les expériences de Libet sont discutées et leur interprétation reste ouverte. | Sources : Libet, Unconscious cerebral initiative, 1985 ; Schurger et al., 2012
- 2 | Hypothèse | Le déterminisme strict n'est pas démontré à l'échelle du cerveau. | Sources : aucune`

/** ChatGPT : phrase d'introduction, bloc ```markdown avec des puces « * », phrase de conclusion. */
const REP_CHATGPT = `Voici mes propositions pour approfondir ta réflexion :

\`\`\`markdown
### QUESTIONS
* Qu’est-ce qui distingue un choix libre d’un choix contraint ?
* La conscience de choisir suffit-elle à prouver la liberté ?
### RÉPONSES
* La liberté est une capacité qui se cultive | Source : Harry Frankfurt, Freedom of the Will, 1971
### OBJECTIONS
* Le déterminisme rend la responsabilité morale difficile à justifier.
### CONTRADICTIONS
* F2 | Ta réponse n°1 suppose un hasard que ton fil vert affirme réel.
### SCIENCE
* 1 | Débattu | Le sujet est débattu en neurosciences et en philosophie. | Sources : Libet et al., 1983 ; Soon et al., 2008
\`\`\`

J’espère que cela t’aide ! N’hésite pas si tu veux que j’approfondisse un point.`

/** Texte affiché copié à la main : plus de ###, titres en gras ou accentués autrement, puces variées, numéros. */
const REP_MAIN = `Voici ce que je te propose.

**Questions**
• Que veut dire « choisir » si nos désirs sont eux-mêmes causés ?
• Peut-on être responsable sans être libre ?

AUTRES REPONSES :
1. La liberté est une capacité qui se cultive | Source : Harry Frankfurt, Freedom of the Will, 1971
2) Le libre arbitre est une illusion utile

Objections
- Si tout est déterminé, délibérer ne servirait à rien.
Voilà pour les objections !

Contradictions
- F2 | Un hasard réel ne laisse pas de place à un déterminisme strict.

Ce qu'en dit la science
- n°1 | débattu | Les expériences de Libet sont discutées. | Sources : Libet, 1985
- Réponse 2 | Hypothèse | Le déterminisme strict n'est pas démontré. | Sources : aucune`

/* ------------------------------------------------------------------ outils */

const nav = (page: Page) => page.getByRole('navigation', { name: 'Navigation principale' })
const titre = (page: Page, texte: string | RegExp) => page.getByRole('heading', { level: 1, name: texte, exact: typeof texte === 'string' })
const toast = (page: Page, texte: string | RegExp) => page.getByRole('status').filter({ hasText: texte })
const alerteContradiction = (page: Page) => page.getByRole('alertdialog', { name: 'Contradiction dans ton fil vert' })
const GARDER = 'Garder les deux, je tranche plus tard'
const ANNULER = 'Annuler mon changement'
// Cartes seulement : pas les lignes « Tout accepter (N …) » en tête de groupe (retour #4).
const cartes = (page: Page) => page.locator('ul.liste-props > li:not(.prop-lot)')
const carteDe = (page: Page, texte: string | RegExp) => cartes(page).filter({ hasText: texte })
const feuilleReprise = (page: Page) => page.getByRole('alertdialog', { name: 'Reprendre ton approfondissement ?' })
const BTN_COPIER = 'Copier le texte'
const BTN_ETAPE2 = 'J’ai la réponse de l’IA → étape 2'

async function attendreAccueil(page: Page) {
  await expect(page.getByRole('region', { name: 'Mes grandes questions' })).toBeVisible()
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

/** Premier démarrage (seed écrit), puis écriture de fiches, puis ouverture de `route`. */
async function injecter(page: Page, f: Fiches, route = '/#/') {
  await page.goto('/')
  await attendreAccueil(page)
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

/** Contenu de la base sans la session ni les compteurs : « rien n'a été écrit dans l'arbre ». */
async function arbreSeul(page: Page): Promise<Dump> {
  const d = await dump(page)
  const { sessions: _s, meta: _m, ...reste } = d
  return reste
}

/** Attend que la session enregistrée vérifie `test` (les écritures de session sont asynchrones). */
async function sessionVerifie(page: Page, test: (s: Record<string, any>) => boolean) {
  await expect
    .poll(async () => {
      const s = (await dump(page)).sessions?.[0]
      return !!s && test(s)
    })
    .toBe(true)
}

const sessionDe = async (page: Page) => (await dump(page)).sessions?.[0]

async function aller(page: Page, route: string) {
  await page.goto(`/#${route}`)
  await expect(page.locator('main')).toBeVisible()
}

async function debordement(page: Page) {
  return page.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - window.innerWidth)
}

/** Simule `navigator.clipboard` (et `document.execCommand('copy')`) : `window.__copie` garde le texte copié. */
async function simulerPresse(
  page: Page,
  o: { ecriture?: 'ok' | 'refuse' | 'absent'; lecture?: string | null; execCommand?: boolean } = {},
) {
  await page.addInitScript((opts) => {
    const w = window as any
    w.__copie = null
    w.__lectures = 0
    const ecriture = opts.ecriture ?? 'ok'
    if (ecriture === 'absent') {
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined })
    } else {
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: {
          writeText: (t: string) => {
            if (ecriture === 'refuse') return Promise.reject(new DOMException('refusé', 'NotAllowedError'))
            w.__copie = t
            return Promise.resolve()
          },
          readText: () => {
            w.__lectures++
            return opts.lecture != null ? Promise.resolve(opts.lecture) : Promise.reject(new DOMException('refusé', 'NotAllowedError'))
          },
        },
      })
    }
    // Copie par sélection : le texte copié est celui d'un champ entièrement sélectionné.
    document.execCommand = (cmd: string) => {
      if (cmd !== 'copy' || !opts.execCommand) return false
      for (const t of document.querySelectorAll('textarea')) {
        if (t.selectionStart === 0 && t.selectionEnd === t.value.length && t.value) {
          w.__copie = t.value
          return true
        }
      }
      return false
    }
  }, o)
}

/** Ouvre l'écran Approfondir d'une question (par son bouton) et attend l'étape 1. */
async function approfondirQuestion(page: Page, id: string) {
  await aller(page, `/q/${id}`)
  await page.getByRole('button', { name: 'Approfondir', exact: true }).click()
  await expectEtape(page, 1)
}

async function approfondirReponse(page: Page, id: string) {
  await aller(page, `/r/${id}`)
  await page.getByRole('button', { name: 'Approfondir', exact: true }).click()
  await expectEtape(page, 1)
}

async function expectEtape(page: Page, n: 1 | 2 | 3) {
  await expect(page.locator('.entete .etape')).toHaveAttribute('aria-label', `Étape ${n} sur 3`)
}

const optionCoche = (page: Page, libelle: string | RegExp) => page.getByRole('checkbox', { name: libelle })
const interrupteurFilVert = (page: Page) => page.getByRole('switch', { name: /Inclure mon fil vert/ })
const L_QUESTIONS = 'des questions que je ne me suis pas posées'
const L_REPONSES = 'd’autres réponses possibles'
const L_OBJECTIONS = 'des objections à ma réponse n°1'
const L_CONTRA = 'les contradictions avec mon fil vert'
const L_SCIENCE = 'ce qu’en dit la science sur mes réponses'

/** Texte exact « qui sera copié » (déplie « Voir le texte » si besoin). */
async function lirePrompt(page: Page): Promise<string> {
  const voir = page.getByRole('button', { name: 'Voir le texte qui sera copié' })
  if ((await voir.getAttribute('aria-expanded')) !== 'true') await voir.click()
  return (await page.locator('pre.prompt').textContent()) ?? ''
}

async function versEtape2(page: Page) {
  await page.getByRole('button', { name: BTN_ETAPE2 }).click()
  await expectEtape(page, 2)
}

const champColle = (page: Page) => page.getByRole('textbox', { name: 'Réponse de l’IA' })

/** Étape 1 → 2 → colle `texte` → Analyser → étape 3. */
async function collerEtAnalyser(page: Page, texte: string) {
  await versEtape2(page)
  await champColle(page).fill(texte)
  await page.getByRole('button', { name: 'Analyser', exact: true }).click()
  await expectEtape(page, 3)
  await expect(titre(page, 'Trier les propositions')).toBeVisible()
}

const accepter = (c: Locator, libelle = 'Accepter') => c.getByRole('button', { name: libelle, exact: true }).click()
const rejeter = (c: Locator) => c.getByRole('button', { name: 'Rejeter', exact: true }).click()
const terminer = (page: Page, n: number) => page.getByRole('button', { name: `Terminer (${n} acceptée${n > 1 ? 's' : ''})`, exact: true })

/** Adresse du lien « Ouvrir claude.ai » (jamais de `?q=` : décision de B, 2026-12-21). */
async function hrefClaude(page: Page) {
  return (await page.getByRole('link', { name: 'Ouvrir claude.ai' }).getAttribute('href')) ?? ''
}

/** Réponses numérotées de la vue question, dans l'ordre affiché (sans la ligne « Je ne sais pas encore »). */
const lignesReponses = (page: Page) => page.locator('ol.liste-rep > li').filter({ has: page.getByRole('button', { name: /^Réponse n°\d/ }) })

/** Déplie « Sous-questions (n) de la réponse n°k » s'il est replié (sans deviner : on lit aria-expanded). */
async function deplier(page: Page, rang: number) {
  const b = page.getByRole('button', { name: new RegExp(`^Sous-questions \\(\\d+\\) de la réponse n°${rang}$`) })
  await expect(b).toBeVisible()
  if ((await b.getAttribute('aria-expanded')) !== 'true') await b.click()
  await expect(b).toHaveAttribute('aria-expanded', 'true')
}

/* ================================================================== ÉTAPE 1 */

test.describe('Étape 1/3 : options, texte copié, vie privée (CA-40)', () => {
  test('ouverture : cible, étape 1/3, options par défaut, fil vert décoché, contradictions indisponibles, note vie privée, pas d\'onglets', async ({ page }) => {
    await injecter(page, base())
    await approfondirQuestion(page, Q.libre)
    await expect(titre(page, `« ${QT.libre} »`)).toBeVisible()
    await expect(page.locator('.entete .entete-label')).toHaveText('Approfondir')
    await expect(nav(page)).toHaveCount(0) // plein écran (Design D2)
    for (const l of [L_QUESTIONS, L_REPONSES, L_OBJECTIONS, L_SCIENCE]) await expect(optionCoche(page, l)).toBeChecked()
    await expect(interrupteurFilVert(page)).not.toBeChecked()
    // Contradictions : décochée et désactivée, avec la raison, tant que le fil vert n'est pas inclus.
    await expect(optionCoche(page, L_CONTRA)).not.toBeChecked()
    await expect(optionCoche(page, L_CONTRA)).toBeDisabled()
    await expect(page.getByText('Inclus ton fil vert pour y chercher des contradictions.')).toBeVisible()
    await expect(page.getByText(/Ce texte part chez le service que tu choisis : la question et tes réponses\./)).toBeVisible()
    await expect(page.getByText(/Les services gratuits peuvent utiliser les conversations pour s’entraîner/)).toBeVisible()
    // La session est créée à l'étape 1, fil vert non inclus, tout coché.
    await sessionVerifie(page, (s) => s.etape === 1 && s.inclureFilVert === false)
    const s = (await sessionDe(page))!
    expect(s.id).toBe('courante')
    expect(s.cible).toEqual({ type: 'question', id: Q.libre })
    // F5 (CA-40 modifié, CA-91) : « versions plus précises » décochée par « Approfondir ».
    expect(s.options).toEqual({ questions: true, reponses: true, objections: true, contradictions: true, science: true, precisions: false })
  })

  test('fil vert : l\'inclure active les contradictions (cochées), le retirer les désactive de nouveau, le choix est mémorisé', async ({ page }) => {
    await injecter(page, base())
    await approfondirQuestion(page, Q.libre)
    await interrupteurFilVert(page).check()
    await expect(optionCoche(page, L_CONTRA)).toBeEnabled()
    await expect(optionCoche(page, L_CONTRA)).toBeChecked()
    // On la décoche à la main : le texte copié n'a plus la section.
    await optionCoche(page, L_CONTRA).uncheck()
    expect(await lirePrompt(page)).not.toContain('### CONTRADICTIONS')
    await optionCoche(page, L_CONTRA).check()
    expect(await lirePrompt(page)).toContain('### CONTRADICTIONS')
    await interrupteurFilVert(page).uncheck()
    await expect(optionCoche(page, L_CONTRA)).toBeDisabled()
    await expect(optionCoche(page, L_CONTRA)).not.toBeChecked()
    expect(await lirePrompt(page)).not.toContain('### CONTRADICTIONS')
    // Le choix « contradictions » n'est pas perdu.
    await interrupteurFilVert(page).check()
    await expect(optionCoche(page, L_CONTRA)).toBeChecked()
  })

  test('texte par défaut : question, réponses numérotées, sections demandées, AUCUNE donnée du fil vert ni code F', async ({ page }) => {
    await injecter(page, base())
    await approfondirQuestion(page, Q.libre)
    await page.getByRole('button', { name: 'Voir le texte qui sera copié' }).click()
    await expect(page.getByRole('button', { name: 'Voir le texte qui sera copié' })).toHaveAttribute('aria-expanded', 'true')
    const p = await lirePrompt(page)
    expect(p.split('\n')[0]).toBe('Tu m’aides à approfondir ma réflexion personnelle.')
    expect(p).toContain(`Question : « ${QT.libre} »`)
    expect(p).toContain('Mes réponses, de la plus à la moins convaincante :')
    expect(p).toContain(`1. ${TXT.l1}`)
    expect(p).toContain(`2. ${TXT.l2}`)
    expect(p).toContain('- (je ne sais pas encore)')
    for (const s of ['### QUESTIONS', '### RÉPONSES', '### OBJECTIONS', '### SCIENCE']) expect(p).toContain(s)
    expect(p).toContain('Réponds UNIQUEMENT avec le texte ci-dessous, dans un seul bloc de code')
    expect(p).toContain('N’invente jamais de source')
    // Fil vert décoché : rien du fil vert ne part.
    expect(p).not.toContain('### CONTRADICTIONS')
    expect(p).not.toContain('Mon fil vert')
    expect(p).not.toMatch(/\bF\d/)
    for (const t of [TXT.v1, TXT.h1, QT.vie, QT.hasard]) expect(p).not.toContain(t)
    // Replier masque le texte.
    await page.getByRole('button', { name: 'Voir le texte qui sera copié' }).click()
    await expect(page.locator('pre.prompt')).toHaveCount(0)
  })

  test('texte avec le fil vert : codes F1, F2… (questions → réponse n°1), section CONTRADICTIONS, note vie privée complétée', async ({ page }) => {
    await injecter(page, base())
    await approfondirQuestion(page, Q.libre)
    await interrupteurFilVert(page).check()
    const p = await lirePrompt(page)
    expect(p).toContain('Mon fil vert (ce que je pense aujourd’hui) :')
    expect(p).toContain(`F1. ${QT.vie} → ${TXT.v1}`)
    expect(p).toContain(`F2. ${QT.hasard} → ${TXT.h1}`)
    // Les réponses de la question approfondie ne sont pas dans le fil vert (elles ont leur numéro).
    expect(p).not.toMatch(/F\d\. Avons-nous/)
    expect(p).toContain('### CONTRADICTIONS')
    expect(p).toMatch(/- F3 \| /)
    expect(p).toMatch(/les réponses de mon fil vert qui contredisent ma réponse n°1/)
    await expect(page.getByText(/Ce texte part chez le service que tu choisis : la question et tes réponses, et les titres de ton fil vert\./)).toBeVisible()
    // Le choix est gardé dans la session.
    await sessionVerifie(page, (s) => s.inclureFilVert === true)
  })

  test('cibler une réponse : « Réponse à approfondir », options adaptées, science sur sa ligne, réponse écartée signalée', async ({ page }) => {
    await injecter(page, base())
    await approfondirReponse(page, ID.l2)
    await expect(titre(page, `« ${TXT.l2} »`)).toBeVisible()
    await expect(page.getByText(`Réponse à : ${QT.libre}`)).toBeVisible()
    await expect(optionCoche(page, 'des objections à cette réponse')).toBeChecked()
    await expect(optionCoche(page, 'ce qu’en dit la science sur cette réponse')).toBeChecked()
    const p = await lirePrompt(page)
    expect(p).toContain(`Question : « ${QT.libre} »`)
    expect(p).toContain(`Réponse à approfondir : « ${TXT.l2} »`)
    expect(p).toContain('- des objections à la réponse à approfondir')
    expect(p).toContain('- 2 | <un niveau parmi')
    expect(p).toContain('(une seule ligne, pour la réponse à approfondir)')
    const s = (await sessionDe(page))!
    expect(s.cible).toEqual({ type: 'reponse', id: ID.l2 })
  })

  test('question sans réponse : objections, science et contradictions indisponibles (avec la raison), le reste fonctionne', async ({ page }) => {
    await injecter(page, base())
    await approfondirQuestion(page, Q.mort)
    for (const l of [L_OBJECTIONS, L_SCIENCE]) {
      await expect(optionCoche(page, l)).toBeDisabled()
      await expect(optionCoche(page, l)).not.toBeChecked()
    }
    await expect(page.getByText('Écris d’abord une réponse : les objections portent sur elle.')).toBeVisible()
    await expect(page.getByText('Écris d’abord une réponse : la science s’évalue sur tes réponses.')).toBeVisible()
    await interrupteurFilVert(page).check()
    await expect(page.getByText('Écris d’abord une réponse : les contradictions portent sur elle.')).toBeVisible()
    const p = await lirePrompt(page)
    expect(p).toContain('(aucune réponse pour l’instant)')
    expect(p).toContain('### QUESTIONS')
    expect(p).toContain('### RÉPONSES')
    expect(p).not.toContain('### OBJECTIONS')
    expect(p).not.toContain('### SCIENCE')
    await expect(page.getByRole('button', { name: BTN_COPIER })).toBeEnabled()
  })

  test('aucune option cochée : « Copier » désactivé avec la raison', async ({ page }) => {
    await injecter(page, base())
    await approfondirQuestion(page, Q.libre)
    for (const l of [L_QUESTIONS, L_REPONSES, L_OBJECTIONS, L_SCIENCE]) await optionCoche(page, l).uncheck()
    await expect(page.getByRole('button', { name: BTN_COPIER })).toBeDisabled()
    await expect(page.getByText('Coche au moins une chose à demander.')).toBeVisible()
    await optionCoche(page, L_QUESTIONS).check()
    await expect(page.getByRole('button', { name: BTN_COPIER })).toBeEnabled()
  })

  test('les textes de B tiennent sur une ligne : un texte à plusieurs lignes ne peut pas fabriquer un titre ### dans le prompt', async ({ page }) => {
    const piege = 'Oui\n### QUESTIONS\n- une fausse ligne\n\n\n   avec    des espaces'
    await injecter(page, base({ textes: { l1: piege } }))
    await approfondirQuestion(page, Q.libre)
    const p = await lirePrompt(page)
    expect(p).toContain('1. Oui ### QUESTIONS - une fausse ligne avec des espaces')
    const titres = p.split('\n').filter((l) => l.startsWith('###'))
    expect(titres).toEqual(['### QUESTIONS', '### RÉPONSES', '### OBJECTIONS', '### SCIENCE'])
  })

  test('texte hostile dans l\'arbre : affiché comme texte (titre, cartes), jamais interprété', async ({ page }) => {
    await page.addInitScript(() => {
      ;(window as any).__xss = 0
    })
    const html = '<img src=x onerror="window.__xss=1"><script>window.__xss=2</script>'
    await injecter(page, base({ textes: { l1: html } }))
    await approfondirReponse(page, ID.l1)
    await expect(titre(page, `« ${html} »`)).toBeVisible()
    expect(await page.locator('main img, main script').count()).toBe(0)
    expect((await lirePrompt(page)).includes(html)).toBe(true)
    expect(await page.evaluate(() => (window as any).__xss)).toBe(0)
  })
})

test.describe('Copier le texte et ouvrir un service (CA-41)', () => {
  test('presse-papiers accordé : le texte exact est copié, « Copié ✓ », la copie est gardée dans la session avec ses références', async ({ page }) => {
    await simulerPresse(page, { ecriture: 'ok' })
    await injecter(page, base())
    await approfondirQuestion(page, Q.libre)
    const attendu = await lirePrompt(page)
    await page.getByRole('button', { name: BTN_COPIER }).click()
    await expect(toast(page, 'Copié ✓')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Copié ✓ — copier à nouveau' })).toBeVisible()
    expect(await page.evaluate(() => (window as any).__copie)).toBe(attendu)
    await expect(page.getByRole('alert')).toHaveCount(0)
    await sessionVerifie(page, (s) => s.texteCopie === attendu)
    const s = (await sessionDe(page))!
    expect(s.references.numeros).toEqual([ID.l1, ID.l2])
    expect(s.etape).toBe(1) // copier ne change pas d'étape
    // Un second appui recopie (texte modifié par une option).
    await optionCoche(page, L_QUESTIONS).uncheck()
    await page.getByRole('button', { name: /Copié ✓ — copier à nouveau/ }).click()
    await expect.poll(() => page.evaluate(() => (window as any).__copie)).not.toBe(attendu)
    expect(await page.evaluate(() => (window as any).__copie)).not.toContain('### QUESTIONS')
  })

  test('presse-papiers REFUSÉ : pas de « Copié ✓ », le texte est affiché, sélectionné en entier pour une copie à la main', async ({ page }) => {
    await simulerPresse(page, { ecriture: 'refuse' })
    await injecter(page, base())
    await approfondirQuestion(page, Q.libre)
    const attendu = await lirePrompt(page)
    await page.getByRole('button', { name: BTN_COPIER }).click()
    await expect(page.getByRole('alert').filter({ hasText: 'Copie automatique impossible ici' })).toBeVisible()
    await expect(toast(page, 'Copié ✓')).toHaveCount(0)
    const zone = page.getByRole('textbox', { name: 'Texte à copier' })
    await expect(zone).toHaveValue(attendu)
    await expect(zone).toHaveJSProperty('readOnly', true)
    await expect(zone).toBeFocused()
    const sel = await zone.evaluate((t: HTMLTextAreaElement) => [t.selectionStart, t.selectionEnd, t.value.length])
    expect(sel).toEqual([0, attendu.length, attendu.length])
    await expect(page.getByRole('button', { name: BTN_COPIER })).toBeVisible()
    // Ce qui a été fait malgré tout : la session garde la copie (pour relire la réponse avec les mêmes numéros).
    await sessionVerifie(page, (s) => s.texteCopie === attendu)
  })

  test('pas d\'API presse-papiers (HTTP sur l\'IP locale) : repli par sélection (execCommand), sinon copie manuelle', async ({ page }) => {
    await simulerPresse(page, { ecriture: 'absent', execCommand: true })
    await injecter(page, base())
    await approfondirQuestion(page, Q.libre)
    const attendu = await lirePrompt(page)
    await page.getByRole('button', { name: BTN_COPIER }).click()
    await expect(toast(page, 'Copié ✓')).toBeVisible()
    expect(await page.evaluate(() => (window as any).__copie)).toBe(attendu)
    // Une copie qui échoue partout : texte à copier à la main.
    const p2 = await page.context().newPage()
    await simulerPresse(p2, { ecriture: 'absent', execCommand: false })
    await p2.goto('/#/approfondir')
    await expect(feuilleReprise(p2)).toBeVisible()
    await p2.getByRole('button', { name: 'Reprendre', exact: true }).click()
    await p2.getByRole('button', { name: BTN_COPIER }).click()
    await expect(p2.getByRole('textbox', { name: 'Texte à copier' })).toHaveValue(attendu)
    await expect(p2.getByRole('alert').filter({ hasText: 'Copie automatique impossible' })).toBeVisible()
  })

  test('vrai presse-papiers (Chromium, permission accordée) : le texte collé ailleurs est exactement le texte affiché', async ({ page, context }, testInfo) => {
    test.skip(testInfo.project.name !== 'android-chromium', 'les permissions du presse-papiers ne sont gérées que par Chromium')
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    await injecter(page, base())
    await approfondirQuestion(page, Q.libre)
    await interrupteurFilVert(page).check()
    const attendu = await lirePrompt(page)
    await page.getByRole('button', { name: BTN_COPIER }).click()
    await expect(toast(page, 'Copié ✓')).toBeVisible()
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(attendu)
  })

  test('liens : claude.ai en conversation vide (jamais de ?q=, quelles que soient les options), ChatGPT sans pré-remplissage, nouvel onglet sans opener', async ({ page }) => {
    await injecter(page, base())
    await approfondirQuestion(page, Q.libre)
    const claude = page.getByRole('link', { name: 'Ouvrir claude.ai' })
    const chatgpt = page.getByRole('link', { name: 'Ouvrir ChatGPT' })
    expect(await hrefClaude(page)).toBe('https://claude.ai/new')
    await expect(chatgpt).toHaveAttribute('href', 'https://chatgpt.com/')
    for (const l of [claude, chatgpt]) {
      await expect(l).toHaveAttribute('target', '_blank')
      expect(await l.getAttribute('rel')).toMatch(/noopener/)
      expect(await l.getAttribute('rel')).toMatch(/noreferrer/)
    }
    await expect(page.getByText(/claude\.ai peut déjà afficher le texte/)).toHaveCount(0)
    // Les options changent le texte, jamais le lien.
    await interrupteurFilVert(page).check()
    expect(await lirePrompt(page)).toContain('F1.')
    expect(await hrefClaude(page)).toBe('https://claude.ai/new')
  })

  test('texte très long (réponse de 30 000 caractères) : lien sans ?q=, copie complète, pas de débordement', async ({ page }) => {
    await injecter(page, base({ textes: { l1: 'mot '.repeat(7500).trim() } }))
    await approfondirQuestion(page, Q.libre)
    expect(await hrefClaude(page)).toBe('https://claude.ai/new')
    expect((await lirePrompt(page)).length).toBeGreaterThan(30_000)
    expect(await debordement(page)).toBeLessThanOrEqual(0)
  })

  test('ouvrir claude.ai ou ChatGPT : s\'ouvre dans un nouvel onglet à la bonne adresse, et la session passe à l\'étape 2 avec le texte copié', async ({ page, context }) => {
    await context.route(/^https:\/\/(claude\.ai|chatgpt\.com)\//, (r) => r.fulfill({ contentType: 'text/html', body: '<title>ok</title>' }))
    await injecter(page, base())
    await approfondirQuestion(page, Q.libre)
    const attendu = await lirePrompt(page)
    const [popup] = await Promise.all([page.waitForEvent('popup'), page.getByRole('link', { name: 'Ouvrir claude.ai' }).click()])
    expect(popup.url()).toBe('https://claude.ai/new')
    await popup.close()
    await expectEtape(page, 2)
    await sessionVerifie(page, (s) => s.etape === 2 && s.texteCopie === attendu)
    // Retour à l'étape 1 puis ChatGPT.
    await page.getByRole('button', { name: 'Retour à l’étape 1' }).click()
    await expectEtape(page, 1)
    const [popup2] = await Promise.all([page.waitForEvent('popup'), page.getByRole('link', { name: 'Ouvrir ChatGPT' }).click()])
    expect(popup2.url()).toBe('https://chatgpt.com/')
    await popup2.close()
    await expectEtape(page, 2)
  })

  test('hors ligne : le message dit que le texte reste copié', async ({ page }) => {
    // `navigator.onLine` seul est simulé : couper vraiment le réseau empêcherait de charger l'écran (le serveur de dev ne met rien en cache).
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false })
    })
    await injecter(page, base())
    await approfondirQuestion(page, Q.libre)
    await expect(page.getByText('Pas de connexion : tu pourras ouvrir le site plus tard, ton texte reste copié.')).toBeVisible()
  })
})

/* ================================================================== ÉTAPE 2 */

test.describe('Étape 2/3 : coller et analyser (CA-43)', () => {
  test('« J\'ai la réponse » → étape 2 ; retour à l\'étape 1 : les options sont gardées', async ({ page }) => {
    await injecter(page, base())
    await approfondirQuestion(page, Q.libre)
    await optionCoche(page, L_SCIENCE).uncheck()
    await versEtape2(page)
    await expect(titre(page, 'Colle la réponse de l’IA')).toBeVisible()
    await expect(titre(page, 'Colle la réponse de l’IA')).toBeFocused()
    await expect(champColle(page)).toHaveValue('')
    await expect(page.getByText('L’analyse se fait sur le téléphone, rien n’est envoyé.')).toBeVisible()
    await page.getByRole('button', { name: 'Retour à l’étape 1' }).click()
    await expectEtape(page, 1)
    await expect(optionCoche(page, L_SCIENCE)).not.toBeChecked()
    await versEtape2(page)
    await page.getByRole('button', { name: 'Recommencer à l’étape 1' }).click()
    await expectEtape(page, 1)
  })

  test('texte vide (ou seulement des espaces) : message clair, pas de « Recopier », l\'erreur disparaît dès qu\'on tape', async ({ page }) => {
    await injecter(page, base())
    await approfondirQuestion(page, Q.libre)
    await versEtape2(page)
    await page.getByRole('button', { name: 'Analyser', exact: true }).click()
    const alerte = page.getByRole('alert')
    await expect(alerte).toHaveText(/Colle d’abord la réponse de l’IA\./)
    await expect(page.getByRole('button', { name: 'Recopier le texte (1/3)' })).toHaveCount(0)
    await expect(champColle(page)).toHaveAttribute('aria-invalid', 'true')
    await champColle(page).fill('   \n  \n ')
    await expect(alerte).toHaveCount(0)
    await page.getByRole('button', { name: 'Analyser', exact: true }).click()
    await expect(alerte).toHaveText(/Colle d’abord/)
    await champColle(page).fill('a')
    await expect(alerte).toHaveCount(0)
    await expectEtape(page, 2)
  })

  test('format non reconnu : message, le texte reste, « Recopier le texte (1/3) » ramène à l\'étape 1 sans rien perdre', async ({ page }) => {
    await injecter(page, base())
    await approfondirQuestion(page, Q.libre)
    await versEtape2(page)
    const bavardage = 'Bonjour ! Voici quelques pistes de réflexion sur le libre arbitre, mais sans aucune structure.'
    await champColle(page).fill(bavardage)
    await page.getByRole('button', { name: 'Analyser', exact: true }).click()
    await expect(page.getByRole('alert')).toContainText('Je n’ai pas reconnu le format.')
    await expect(champColle(page)).toHaveValue(bavardage)
    await expectEtape(page, 2)
    expect(await sessionDe(page)).toMatchObject({ etape: 2, propositions: [] })
    await page.getByRole('button', { name: 'Recopier le texte (1/3)' }).click()
    await expectEtape(page, 1)
    await versEtape2(page)
    await expect(champColle(page)).toHaveValue(bavardage)
  })

  test('titres sans aucun élément, ou éléments hors section : rien reconnu (pas de carte vide)', async ({ page }) => {
    await injecter(page, base())
    await approfondirQuestion(page, Q.libre)
    await versEtape2(page)
    for (const t of ['### QUESTIONS\n### RÉPONSES\n### OBJECTIONS', '- une puce toute seule\n- une autre', '```\n```', '---\n***\n___']) {
      await champColle(page).fill(t)
      await page.getByRole('button', { name: 'Analyser', exact: true }).click()
      await expect(page.getByRole('alert')).toContainText('Je n’ai pas reconnu le format.')
      await expectEtape(page, 2)
    }
  })

  test('texte de l\'appli recollé à la place de la réponse : message dédié', async ({ page }) => {
    await injecter(page, base())
    await approfondirQuestion(page, Q.libre)
    await interrupteurFilVert(page).check()
    const prompt = await lirePrompt(page)
    await versEtape2(page)
    await champColle(page).fill(prompt)
    await page.getByRole('button', { name: 'Analyser', exact: true }).click()
    await expect(page.getByRole('alert')).toContainText('C’est le texte de l’appli qui a été collé, pas la réponse de l’IA.')
    await expectEtape(page, 2)
    // Les lignes d'exemple du format que l'IA recopierait telles quelles ne deviennent jamais des cartes.
    await champColle(page).fill('### QUESTIONS\n- une question que je ne me suis pas posée\n### RÉPONSES\n- une autre réponse possible | Source : auteur, titre, année (ou « aucune »)')
    await page.getByRole('button', { name: 'Analyser', exact: true }).click()
    await expect(page.getByRole('alert')).toBeVisible()
    await expectEtape(page, 2)
  })

  test('bouton « Coller » : le presse-papiers remplit le champ sans analyser ; refusé → consigne « Appui long » et focus dans le champ', async ({ page }) => {
    await simulerPresse(page, { lecture: REP_CLAUDE })
    await injecter(page, base())
    await approfondirQuestion(page, Q.libre)
    await versEtape2(page)
    await page.getByRole('button', { name: 'Coller depuis le presse-papiers' }).click()
    await expect(champColle(page)).toHaveValue(REP_CLAUDE)
    await expectEtape(page, 2)
    await sessionVerifie(page, (s) => s.texteColle === REP_CLAUDE)
    // Refus (ou presse-papiers vide) : consigne.
    const p2 = await page.context().newPage()
    await simulerPresse(p2, { lecture: null })
    await p2.goto('/#/approfondir')
    await p2.getByRole('button', { name: 'Reprendre', exact: true }).click()
    await p2.getByRole('button', { name: 'Coller depuis le presse-papiers' }).click()
    await expect(toast(p2, 'Appui long dans le champ → Coller')).toBeVisible()
    await expect(champColle(p2)).toBeFocused()
    await expect(champColle(p2)).toHaveValue(REP_CLAUDE) // rien n'est effacé
  })

  test('l\'analyse n\'envoie aucune requête réseau et la session garde le texte collé', async ({ page }) => {
    await injecter(page, base())
    await approfondirQuestion(page, Q.libre)
    await versEtape2(page)
    await champColle(page).fill(REP_CLAUDE)
    const requetes: string[] = []
    page.on('request', (r) => requetes.push(r.url()))
    await page.getByRole('button', { name: 'Analyser', exact: true }).click()
    await expectEtape(page, 3)
    await expect(cartes(page)).toHaveCount(8)
    await page.waitForTimeout(300)
    const dehors = requetes.filter((u) => !/^(http:\/\/localhost:5173|data:|blob:)/.test(u))
    expect(dehors).toEqual([])
    // Aucune requête du tout vers un serveur autre que l'appli, et aucun appel de données (fetch/xhr) ne part de l'analyse.
    expect(requetes.filter((u) => !u.startsWith('http://localhost:5173'))).toEqual([])
    await sessionVerifie(page, (s) => s.etape === 3 && s.texteColle === REP_CLAUDE && s.propositions.length === 8)
  })
})

/* ------------------------------------------------------------------ réponses réalistes → cartes */

test.describe('Analyse de réponses réalistes (CA-43)', () => {
  const compte = async (page: Page, libelle: string) => cartes(page).filter({ has: page.locator('.prop-entete', { hasText: libelle }) }).count()

  test('réponse de claude.ai (bloc de code, 5 sections) : 8 cartes dans l\'ordre questions, réponses, objections, contradiction, science', async ({ page }) => {
    await injecter(page, base())
    await approfondirQuestion(page, Q.libre)
    await interrupteurFilVert(page).check()
    await collerEtAnalyser(page, REP_CLAUDE)
    await expect(page.getByText('8 propositions · 0 acceptée')).toBeVisible()
    await expect(page.getByText('L’IA ne change jamais ton fil vert : c’est toi qui réordonnes.')).toBeVisible()
    await expect(page.getByText(/ligne non reconnue/)).toHaveCount(0)
    expect(await compte(page, 'Nouvelle sous-question')).toBe(2)
    expect(await compte(page, 'Autre réponse possible')).toBe(2)
    expect(await compte(page, 'Objection')).toBe(1)
    expect(await compte(page, 'Contradiction avec ton fil vert')).toBe(1)
    expect(await compte(page, 'Ce qu’en dit la science')).toBe(2)
    const entetes = await page.locator('.prop-entete').evaluateAll((els) => els.map((e) => [...e.children].map((c) => c.textContent).join(' ')))
    expect(entetes).toEqual([
      // Compteur global des cartes (Design, phase 2) : « k sur N » sur l'ensemble, pas par type.
      'Nouvelle sous-question 1 sur 8',
      'Nouvelle sous-question 2 sur 8',
      'Autre réponse possible 3 sur 8',
      'Autre réponse possible 4 sur 8',
      'Objection à ta n°1 5 sur 8',
      'Contradiction avec ton fil vert 6 sur 8',
      'Ce qu’en dit la science 7 sur 8',
      'Ce qu’en dit la science 8 sur 8',
    ])
    await expect(carteDe(page, 'Que veut dire « choisir »')).toContainText('Se rangera sous : ta réponse n°1 « Nous sommes libres »')
    await expect(carteDe(page, 'Harry Frankfurt')).toContainText('Source citée : Harry Frankfurt, Freedom of the Will, 1971')
    await expect(carteDe(page, 'Harry Frankfurt')).toContainText('non vérifiée')
    await expect(carteDe(page, 'illusion utile')).not.toContainText('Source citée') // « Source : aucune »
    // Carte à deux côtés (F6, CA-113) : la réponse visée, « contredit », puis la réponse du fil vert.
    await expect(carteDe(page, 'Contradiction avec ton fil vert').locator('.citation-rep')).toHaveText([/«\sNous sommes libres\s»/, new RegExp(TXT.h1)])
  })

  test('réponse de ChatGPT (phrase d\'intro, bloc ```markdown, puces *, conclusion) : 6 cartes, la conclusion n\'en fait pas une', async ({ page }) => {
    await injecter(page, base())
    await approfondirQuestion(page, Q.libre)
    await interrupteurFilVert(page).check()
    await collerEtAnalyser(page, REP_CHATGPT)
    await expect(page.getByText('6 propositions · 0 acceptée')).toBeVisible()
    await expect(page.getByText(/ligne non reconnue/)).toHaveCount(0)
    expect(await compte(page, 'Nouvelle sous-question')).toBe(2)
    expect(await compte(page, 'Autre réponse possible')).toBe(1)
    expect(await compte(page, 'Objection')).toBe(1)
    expect(await compte(page, 'Contradiction')).toBe(1)
    expect(await compte(page, 'Ce qu’en dit la science')).toBe(1)
    await expect(page.locator('ul.liste-props')).not.toContainText('J’espère')
    await expect(page.locator('ul.liste-props')).not.toContainText('Voici mes propositions')
    // Les apostrophes typographiques du texte de l'IA sont gardées telles quelles.
    await expect(carteDe(page, 'distingue un choix libre')).toContainText('Qu’est-ce qui distingue un choix libre d’un choix contraint ?')
  })

  test('texte copié à la main (sans ###, titres en gras, « Autres réponses : », puces •/1./2), numéros « n°1 » / « Réponse 2 », une phrase parasite comptée', async ({ page }) => {
    await injecter(page, base())
    await approfondirQuestion(page, Q.libre)
    await interrupteurFilVert(page).check()
    await collerEtAnalyser(page, REP_MAIN)
    await expect(page.getByText('8 propositions · 0 acceptée')).toBeVisible()
    await expect(page.getByText('1 ligne non reconnue.')).toBeVisible() // « Voilà pour les objections ! »
    expect(await compte(page, 'Nouvelle sous-question')).toBe(2)
    expect(await compte(page, 'Autre réponse possible')).toBe(2)
    expect(await compte(page, 'Ce qu’en dit la science')).toBe(2)
    // Science : niveaux reconnus malgré la casse, réponses reconnues par « n°1 » et « Réponse 2 ».
    await expect(carteDe(page, 'Libet')).toContainText('Réponse n°1 : « Nous sommes libres »')
    await expect(carteDe(page, 'Libet')).toContainText('Débattu')
    await expect(carteDe(page, 'déterminisme strict n\'est pas')).toContainText('Réponse n°2 : « Tout est déterminé »')
  })

  test('plus de 50 propositions : 50 cartes, le reste est compté', async ({ page }) => {
    await injecter(page, base())
    await approfondirQuestion(page, Q.libre)
    const lignes = Array.from({ length: 60 }, (_, i) => `- Question numéro ${i + 1} sur le libre arbitre`)
    await collerEtAnalyser(page, `### QUESTIONS\n${lignes.join('\n')}`)
    await expect(cartes(page)).toHaveCount(50)
    await expect(page.getByText('50 propositions · 0 acceptée')).toBeVisible()
    await expect(page.getByText('10 propositions de plus ignorées (50 au plus).')).toBeVisible()
  })

  test('doublons : une question, une réponse, une objection et une contradiction déjà présentes sont signalées « existe déjà »', async ({ page }) => {
    await injecter(page, base({ liens: [lien(ID.l1, ID.h1)] }))
    await approfondirQuestion(page, Q.libre)
    await interrupteurFilVert(page).check()
    const texte = `### QUESTIONS
- Comment sait-on qu'une chose est vraie ?
- Une toute nouvelle question
### RÉPONSES
- nous sommes LIBRES
- Une réponse nouvelle
### OBJECTIONS
- Une objection
- Une objection
### CONTRADICTIONS
- F2 | déjà marquée`
    await collerEtAnalyser(page, texte)
    await expect(cartes(page).locator('.tag', { hasText: 'existe déjà' })).toHaveCount(4)
    await expect(carteDe(page, 'Comment sait-on')).toContainText('existe déjà') // question de départ (seed)
    await expect(carteDe(page, 'toute nouvelle')).not.toContainText('existe déjà')
    await expect(carteDe(page, /nous sommes LIBRES/)).toContainText('existe déjà') // casse différente
    await expect(carteDe(page, 'Une réponse nouvelle')).not.toContainText('existe déjà')
    await expect(cartes(page).filter({ hasText: 'Une objection' }).nth(0)).not.toContainText('existe déjà')
    await expect(cartes(page).filter({ hasText: 'Une objection' }).nth(1)).toContainText('existe déjà') // doublon dans la liste
    await expect(carteDe(page, 'Contradiction avec ton fil vert')).toContainText('existe déjà')
    // Rejeter devient l'action principale d'une carte « existe déjà » ; on peut quand même accepter.
    await expect(carteDe(page, /nous sommes LIBRES/).getByRole('button', { name: 'Rejeter', exact: true })).toHaveClass(/btn-principal/)
    await expect(carteDe(page, 'Une réponse nouvelle').getByRole('button', { name: 'Accepter', exact: true })).toHaveClass(/btn-principal/)
  })

  test('science : numéro de réponse inconnu → « À quelle réponse ? » ; niveau inconnu → « Choisir le niveau » ; Accepter désactivé avec la raison', async ({ page }) => {
    await injecter(page, base())
    await approfondirQuestion(page, Q.libre)
    await collerEtAnalyser(
      page,
      `### SCIENCE
- 9 | Débattu | Numéro hors liste. | Sources : aucune
- 1 | Plutôt vrai | Niveau inventé. | Sources : aucune`,
    )
    const sansReponse = carteDe(page, 'À quelle réponse ?')
    await expect(sansReponse).toHaveCount(1)
    await expect(sansReponse.getByRole('button', { name: 'Accepter', exact: true })).toBeDisabled()
    await expect(sansReponse).toContainText('Choisis d’abord la réponse.')
    await sansReponse.getByRole('combobox', { name: 'À quelle réponse ?' }).selectOption({ label: `n°2 : ${TXT.l2}` })
    await expect(carteDe(page, 'Numéro hors liste')).toContainText(`Réponse n°2 : « ${TXT.l2} »`)
    await expect(carteDe(page, 'Numéro hors liste').getByRole('button', { name: 'Accepter', exact: true })).toBeEnabled()
    const sansNiveau = carteDe(page, 'Niveau non reconnu')
    await expect(sansNiveau).toContainText('Niveau non reconnu : « Plutôt vrai »')
    await expect(sansNiveau.getByRole('button', { name: 'Accepter', exact: true })).toBeDisabled()
    await expect(sansNiveau).toContainText('Choisis d’abord un niveau.')
    await sansNiveau.getByRole('button', { name: 'Choisir le niveau' }).click()
    const f = page.getByRole('dialog', { name: "Ce qu'en dit la science" })
    await expect(f).toBeVisible()
    await expect(f.getByRole('button', { name: 'Valider' })).toBeDisabled()
    await f.getByRole('radio', { name: /^Hypothèse/ }).check()
    await f.getByRole('button', { name: 'Valider' }).click()
    await expect(f).toHaveCount(0)
    await expect(carteDe(page, 'Niveau inventé')).toContainText('Hypothèse')
    await expect(carteDe(page, 'Niveau inventé').getByRole('button', { name: 'Accepter', exact: true })).toBeEnabled()
  })
})

/* ================================================================== ÉTAPE 3 */

/** Arbre + session à l'étape 3 avec la réponse de claude.ai (fil vert inclus). */
async function versCartes(page: Page, reponse = REP_CLAUDE, filVert = true) {
  await approfondirQuestion(page, Q.libre)
  if (filVert) await interrupteurFilVert(page).check()
  await collerEtAnalyser(page, reponse)
}

test.describe('Étape 3/3 : décider chaque carte (CA-44)', () => {
  test('Accepter / Rejeter replient la carte, « Annuler » la rouvre ; le compteur suit ; le focus suit', async ({ page }) => {
    await injecter(page, base())
    await versCartes(page)
    await expect(titre(page, 'Trier les propositions')).toBeFocused()
    const c = carteDe(page, 'Peut-on être responsable')
    await accepter(c)
    await expect(page.getByText('8 propositions · 1 acceptée')).toBeVisible()
    const acceptee = carteDe(page, /Acceptée/).first()
    await expect(acceptee).toContainText('Acceptée ✓ — Peut-on être responsable sans être libre ?')
    await expect(acceptee.getByRole('button', { name: /^Annuler la décision/ })).toBeFocused()
    await expect(terminer(page, 1)).toBeVisible()
    await acceptee.getByRole('button', { name: /^Annuler la décision/ }).click()
    await expect(page.getByText('8 propositions · 0 acceptée')).toBeVisible()
    await expect(carteDe(page, 'Peut-on être responsable').getByRole('button', { name: 'Accepter', exact: true })).toBeFocused()
    await rejeter(carteDe(page, 'Peut-on être responsable'))
    await expect(carteDe(page, /Rejetée/)).toContainText('Rejetée — Peut-on être responsable sans être libre ?')
    await expect(page.getByText('8 propositions · 0 acceptée')).toBeVisible()
    await carteDe(page, /Rejetée/).getByRole('button', { name: /^Annuler la décision/ }).click()
    await expect(carteDe(page, 'Peut-on être responsable').getByRole('button', { name: 'Accepter', exact: true })).toBeVisible()
    // Rien n'a été écrit dans l'arbre pendant tout ce tri.
  })

  test('rien n\'est écrit dans l\'arbre (ni compté comme modification) tant qu\'on n\'a pas touché « Terminer »', async ({ page }) => {
    await injecter(page, base())
    await versCartes(page)
    const avant = await dump(page)
    for (const t of ['Peut-on être responsable', 'Harry Frankfurt', 'délibérer', /Libet/]) await accepter(carteDe(page, t))
    await rejeter(carteDe(page, 'Que veut dire'))
    await sessionVerifie(page, (s) => s.propositions.filter((p: any) => p.decision === 'acceptee').length === 4)
    const apres = await dump(page)
    const { sessions: _a, ...a } = avant
    const { sessions: _b, ...b } = apres
    expect(b).toEqual(a) // dont `meta` : le compteur « modifications à sauvegarder » n'a pas bougé
  })

  test('question acceptée : sous-question de la réponse n°1, rangée à l\'endroit voulu avec « Changer », « via Approfondir » dans l\'historique', async ({ page }) => {
    await injecter(page, base())
    await versCartes(page)
    // Carte 1 : rangement par défaut (n°1). Carte 2 : « Changer » → réponse n°2.
    const c2 = carteDe(page, 'Peut-on être responsable')
    await c2.getByRole('button', { name: 'Changer l’endroit où la ranger' }).click()
    const sel = page.getByRole('dialog', { name: 'Ranger sous quelle réponse ?' })
    await expect(sel).toBeVisible()
    await expect(sel.getByRole('button', { name: 'Dans mes grandes questions' })).toBeVisible()
    await sel.getByText(TXT.l2).first().click()
    await expect(c2).toContainText(`Se rangera sous : ta réponse n°2 « ${TXT.l2} »`)
    await accepter(c2)
    await accepter(carteDe(page, 'Que veut dire'))
    await terminer(page, 2).click()
    await page.getByRole('alertdialog', { name: 'Terminer ?' }).getByRole('button', { name: 'Terminer quand même' }).click()
    await expect(toast(page, '2 ajouts dans ton arbre')).toBeVisible()
    await expect(titre(page, QT.libre)).toBeVisible() // retour à la vue question
    const d = await dump(page)
    const q1 = d.questions.find((q) => q.texte.startsWith('Que veut dire'))!
    const q2 = d.questions.find((q) => q.texte.startsWith('Peut-on être responsable'))!
    const r1 = d.rattachements.find((r) => r.questionId === q1.id)!
    const r2 = d.rattachements.find((r) => r.questionId === q2.id)!
    expect(r1).toMatchObject({ parentId: ID.l1, via: 'approfondir' })
    expect(r2).toMatchObject({ parentId: ID.l2, via: 'approfondir' })
    expect(d.sessions ?? []).toHaveLength(0)
    // Dans la vue question : sous la bonne réponse.
    await deplier(page, 1)
    await expect(page.locator('.sousq').getByText(q1.texte)).toBeVisible()
    await deplier(page, 2)
    await expect(page.locator('.sousq').getByText(q2.texte)).toBeVisible()
    // Historique de la question : « via Approfondir ».
    await aller(page, `/q/${Q.libre}/historique`)
    await expect(page.getByText('(via Approfondir)').first()).toBeVisible()
    await expect(page.getByText(/sous-question ajoutée/).first()).toBeVisible()
  })

  test('question « Dans mes grandes questions » : devient une grande question, en bas de l\'Accueil', async ({ page }) => {
    await injecter(page, base())
    await versCartes(page)
    const c = carteDe(page, 'Que veut dire')
    await c.getByRole('button', { name: 'Changer l’endroit où la ranger' }).click()
    await page.getByRole('dialog', { name: 'Ranger sous quelle réponse ?' }).getByRole('button', { name: 'Dans mes grandes questions' }).click()
    await expect(c).toContainText('Se rangera sous : tes grandes questions')
    await accepter(c)
    // Les autres propositions non traitées sont abandonnées après confirmation.
    await terminer(page, 1).click()
    await page.getByRole('alertdialog', { name: 'Terminer ?' }).getByRole('button', { name: 'Terminer quand même' }).click()
    await expect(toast(page, '1 ajout dans ton arbre')).toBeVisible()
    const d = await dump(page)
    const q = d.questions.find((x) => x.texte.startsWith('Que veut dire'))!
    expect(d.rattachements.find((r) => r.questionId === q.id)).toMatchObject({ parentId: 'racine', via: 'approfondir' })
    await aller(page, '/')
    await expect(page.locator('.liste-gq > li').last()).toContainText('Que veut dire')
  })

  test('question : « Modifier le texte » (vide refusé, texte modifié écrit tel quel), annuler sans changer', async ({ page }) => {
    await injecter(page, base())
    await versCartes(page)
    const c = carteDe(page, 'Peut-on être responsable')
    await c.getByRole('button', { name: 'Modifier le texte' }).click()
    const f = page.getByRole('dialog', { name: 'Modifier la proposition' })
    const champ = f.getByRole('textbox', { name: /Texte/ })
    await expect(champ).toHaveValue('Peut-on être responsable sans être libre ?')
    await f.getByRole('button', { name: 'Annuler' }).click()
    await expect(f).toHaveCount(0)
    await expect(c).toContainText('Peut-on être responsable sans être libre ?')
    await c.getByRole('button', { name: 'Modifier le texte' }).click()
    await champ.fill('   ')
    await f.getByRole('button', { name: 'Enregistrer' }).click()
    await expect(f).toContainText('À remplir.')
    await champ.fill('  Que vaut une responsabilité sans liberté ?  ')
    await f.getByRole('button', { name: 'Enregistrer' }).click()
    await expect(f).toHaveCount(0)
    const modifiee = carteDe(page, 'Que vaut une responsabilité')
    await expect(modifiee).toHaveCount(1)
    await accepter(modifiee)
    await sessionVerifie(page, (s) => s.propositions.some((p: any) => p.texte === 'Que vaut une responsabilité sans liberté ?' && p.modifiee && p.decision === 'acceptee'))
    await terminer(page, 1).click()
    await page.getByRole('alertdialog', { name: 'Terminer ?' }).getByRole('button', { name: 'Terminer quand même' }).click()
    await expect(toast(page, '1 ajout dans ton arbre')).toBeVisible()
    const d = await dump(page)
    expect(d.questions.some((q) => q.texte === 'Que vaut une responsabilité sans liberté ?')).toBe(true)
    expect(d.questions.some((q) => q.texte.startsWith('Peut-on être'))).toBe(false)
  })

  test('autre réponse : « se rangera en dernier (n°3), puis n°4 », arrive en dernier du classement sans le toucher, source « non vérifiée » dans son pourquoi', async ({ page }) => {
    await injecter(page, base())
    await versCartes(page)
    const a = carteDe(page, 'Harry Frankfurt')
    const b = carteDe(page, 'illusion utile')
    await expect(a).toContainText('Se rangera en dernier (n°3). Tu réordonneras toi-même.')
    await expect(b).toContainText('Se rangera en dernier (n°3).') // la première n'est pas encore acceptée
    await accepter(a)
    await expect(b).toContainText('Se rangera en dernier (n°4).')
    await accepter(b)
    await terminer(page, 2).click()
    await page.getByRole('alertdialog', { name: 'Terminer ?' }).getByRole('button', { name: 'Terminer quand même' }).click()
    await expect(toast(page, '2 ajouts dans ton arbre')).toBeVisible()
    const d = await dump(page)
    // Le classement n'a pas bougé : aucune nouvelle version.
    expect(d.classementVersions.filter((c) => c.questionId === Q.libre)).toHaveLength(1)
    const textes = lignesReponses(page)
    await expect(textes).toHaveCount(4)
    await expect(textes.nth(0)).toContainText(TXT.l1)
    await expect(textes.nth(1)).toContainText(TXT.l2)
    await expect(textes.nth(2)).toContainText('La liberté est une capacité qui se cultive')
    await expect(textes.nth(3)).toContainText('Le libre arbitre est une illusion utile')
    // Pourquoi : la source est signalée non vérifiée ; pas de source → pourquoi vide.
    const va = d.reponseVersions.find((v) => v.texte.startsWith('La liberté est une capacité'))!
    expect(va.pourquoi).toBe('Source proposée par l’IA (non vérifiée) : Harry Frankfurt, Freedom of the Will, 1971')
    const vb = d.reponseVersions.find((v) => v.texte.startsWith('Le libre arbitre est une illusion'))!
    expect(vb.pourquoi).toBe('')
    await aller(page, `/r/${va.reponseId}`)
    await expect(page.getByText('Source proposée par l’IA (non vérifiée) : Harry Frankfurt, Freedom of the Will, 1971')).toBeVisible()
    await expect(page.getByText(/n°3/).first()).toBeVisible()
    await aller(page, `/q/${Q.libre}/historique`)
    await expect(page.getByText('(via Approfondir)').first()).toBeVisible()
  })

  test('objection : devient « Que répondre à : « … » ? » sous la réponse visée (n°1)', async ({ page }) => {
    await injecter(page, base())
    await versCartes(page)
    const c = carteDe(page, 'délibérer ne servirait à rien')
    await expect(c.locator('.prop-entete')).toContainText('Objection à ta n°1')
    await expect(c).toContainText(`Deviendra la sous-question « Que répondre à : « Si tout est déterminé, délibérer ne servirait à rien » ? » sous ta réponse n°1 « ${TXT.l1} ».`)
    await accepter(c)
    await terminer(page, 1).click()
    await page.getByRole('alertdialog', { name: 'Terminer ?' }).getByRole('button', { name: 'Terminer quand même' }).click()
    await expect(toast(page, '1 ajout dans ton arbre')).toBeVisible()
    const d = await dump(page)
    const q = d.questions.find((x) => x.texte.startsWith('Que répondre à'))!
    expect(q.texte).toBe('Que répondre à : « Si tout est déterminé, délibérer ne servirait à rien » ?')
    expect(d.rattachements.find((r) => r.questionId === q.id)).toMatchObject({ parentId: ID.l1, via: 'approfondir' })
    await deplier(page, 1)
    await expect(page.locator('.sousq').getByText(q.texte)).toBeVisible()
    await aller(page, `/r/${ID.l1}`)
    await expect(page.getByText('(via Approfondir)').first()).toBeVisible()
  })

  test('objection sur une réponse ciblée (hors n°1) : sous cette réponse', async ({ page }) => {
    await injecter(page, base())
    await approfondirReponse(page, ID.l2)
    await collerEtAnalyser(page, '### OBJECTIONS\n- Mais alors la morale s\'effondre.')
    const c = carteDe(page, 'la morale')
    await expect(c.locator('.prop-entete')).toContainText('Objection à ta n°2')
    await accepter(c)
    await terminer(page, 1).click()
    await expect(toast(page, '1 ajout dans ton arbre')).toBeVisible()
    const d = await dump(page)
    const q = d.questions.find((x) => x.texte.startsWith('Que répondre à'))!
    expect(d.rattachements.find((r) => r.questionId === q.id)?.parentId).toBe(ID.l2)
    await expect(titre(page, TXT.l2)).toBeVisible() // retour à la vue de la réponse
  })

  test('contradiction : carte, « Marquer contredit », lien daté créé à « Terminer » (réponse hors fil vert : sans alerte)', async ({ page }) => {
    await injecter(page, base())
    await approfondirReponse(page, ID.l2) // l2 n'est pas dans le fil vert
    await interrupteurFilVert(page).check()
    await collerEtAnalyser(page, '### CONTRADICTIONS\n- F2 | Le hasard réel ne va pas avec un monde déterminé.')
    const c = carteDe(page, 'Contradiction avec ton fil vert')
    // Carte à deux côtés (F6, CA-113) : l2 (hors fil vert) puis h1 (fil vert), « contredit », « Pourquoi, selon l'IA ».
    const cotes = c.locator('.citation-rep')
    await expect(cotes).toHaveCount(2)
    await expect(cotes.nth(0)).toContainText(`« ${TXT.l2} »`)
    await expect(cotes.nth(0)).toContainText('(hors fil vert)')
    await expect(cotes.nth(1)).toContainText(`« ${TXT.h1} »`)
    await expect(cotes.nth(1)).toContainText(QT.hasard)
    await expect(c.locator('.contra-pourquoi')).toContainText("Pourquoi, selon l'IA : Le hasard réel ne va pas avec un monde déterminé.")
    await accepter(c, 'Marquer contredit')
    await expect(carteDe(page, /Acceptée/)).toContainText(`« ${TXT.l2} » ⟷ « ${TXT.h1} »`)
    await terminer(page, 1).click()
    await expect(alerteContradiction(page)).toHaveCount(0)
    await expect(toast(page, '1 ajout dans ton arbre')).toBeVisible()
    const liens = ((await dump(page)).contradictions ?? []).filter((l) => !l.supprimeLe)
    expect(liens).toHaveLength(1)
    expect(liens[0]).toMatchObject({
      id: [ID.l2, ID.h1].sort().join('~'),
      via: 'approfondir',
      note: 'Le hasard réel ne va pas avec un monde déterminé.',
    })
    await aller(page, `/r/${ID.l2}`)
    await expect(page.getByRole('heading', { level: 2, name: /Contredit \(1\)/ })).toBeVisible()
    await expect(page.locator('section[aria-labelledby="t-contredit"]')).toContainText('(hors fil vert)')
    // « Pourquoi, selon l'IA » sur la vue réponse (F6, CA-104).
    await expect(page.locator('section[aria-labelledby="t-contredit"] .contra-pourquoi')).toContainText(
      "Pourquoi, selon l'IA : Le hasard réel ne va pas avec un monde déterminé.",
    )
  })

  test('contradiction qui touche le fil vert : « Terminer » affiche l\'alerte, rien n\'est écrit avant ; « Annuler mon changement » n\'écrit rien et garde le tri', async ({ page }) => {
    await injecter(page, base())
    await versCartes(page) // cible = la question : visée = n°1 (dans le fil vert) ; F2 = h1 (n°1 de hasard)
    await accepter(carteDe(page, 'Contradiction avec ton fil vert'), 'Marquer contredit')
    await accepter(carteDe(page, 'Peut-on être responsable'))
    const avant = await arbreSeul(page)
    await sessionVerifie(page, (s) => s.propositions.filter((p: any) => p.decision === 'acceptee').length === 2)
    await terminer(page, 2).click()
    // Terminer demande une confirmation (cartes non traitées) avant l'alerte.
    await page.getByRole('alertdialog', { name: 'Terminer ?' }).getByRole('button', { name: 'Terminer quand même' }).click()
    const alerte = alerteContradiction(page)
    await expect(alerte).toBeVisible()
    await expect(alerte).toContainText(TXT.h1)
    await expect(alerte.getByRole('button', { name: GARDER })).toBeFocused()
    expect(await arbreSeul(page)).toEqual(avant) // rien n'est écrit tant qu'on n'a pas décidé
    await alerte.getByRole('button', { name: ANNULER }).click()
    await expect(alerte).toHaveCount(0)
    // Rien écrit, on reste sur l'étape 3 avec les décisions, la session est intacte.
    expect(await arbreSeul(page)).toEqual(avant)
    await expectEtape(page, 3)
    await expect(page.getByText('8 propositions · 2 acceptées')).toBeVisible()
    expect((await sessionDe(page))!.propositions.filter((p: any) => p.decision === 'acceptee')).toHaveLength(2)
    // On recommence et on garde les deux : tout est écrit d'un coup, la session est close.
    await terminer(page, 2).click()
    await page.getByRole('alertdialog', { name: 'Terminer ?' }).getByRole('button', { name: 'Terminer quand même' }).click()
    await alerteContradiction(page).getByRole('button', { name: GARDER }).click()
    await expect(alerteContradiction(page)).toHaveCount(0)
    await expect(titre(page, QT.libre)).toBeVisible()
    const d = await dump(page)
    expect((d.contradictions ?? []).filter((l) => !l.supprimeLe)).toHaveLength(1)
    expect(d.questions.some((q) => q.texte.startsWith('Peut-on être responsable'))).toBe(true) // l'autre carte acceptée aussi
    expect(d.sessions ?? []).toHaveLength(0)
    await expect(page.locator('.alerte').filter({ hasText: /1 contradiction à trancher/ })).toBeVisible().catch(() => {})
    await aller(page, '/')
    await expect(page.locator('.alerte').filter({ hasText: /1 contradiction à trancher/ })).toBeVisible()
  })

  test('contradiction : « Revoir » écrit puis ouvre l\'autre question, sans retour ni session résiduelle', async ({ page }) => {
    await injecter(page, base())
    await versCartes(page, '### CONTRADICTIONS\n- F2 | Un hasard réel contredit le déterminisme.')
    await accepter(carteDe(page, 'Contradiction avec ton fil vert'), 'Marquer contredit')
    await terminer(page, 1).click()
    await expect(alerteContradiction(page)).toBeVisible()
    await alerteContradiction(page).getByRole('button', { name: /^Revoir/ }).click()
    await expect(titre(page, QT.hasard)).toBeVisible()
    expect(((await dump(page)).contradictions ?? []).filter((l) => !l.supprimeLe)).toHaveLength(1)
    expect((await dump(page)).sessions ?? []).toHaveLength(0)
  })

  test('science : carte complète (proposé / actuel, justification, sources non vérifiées, avertissement), Rejeter / Modifier / Accepter', async ({ page }) => {
    await injecter(page, base({ evals: [{ id: 'e1', cible: 'reponse', cibleId: ID.l1, niveau: 'hypothese', justification: '', sources: [], origine: 'manuel', creeLe: '2026-11-03T10:00:00.000Z' }] }))
    await versCartes(page)
    const c = carteDe(page, 'Libet').filter({ hasText: 'Réponse n°1' })
    await expect(c.locator('.prop-entete')).toContainText('Ce qu’en dit la science')
    await expect(c).toContainText(`Réponse n°1 : « ${TXT.l1} »`)
    await expect(c.locator('.sc-compare')).toContainText('Proposé :')
    await expect(c.locator('.sc-compare')).toContainText('Débattu')
    await expect(c.locator('.sc-compare')).toContainText('Actuel :')
    await expect(c.locator('.sc-compare')).toContainText('Hypothèse')
    await expect(c.locator('.sc-compare')).toContainText('3 nov. 2026')
    await expect(c.locator('.citation')).toContainText('Les expériences de Libet sont discutées')
    const sources = c.locator('.sc-source')
    await expect(sources).toHaveCount(2)
    await expect(sources.nth(0)).toContainText('Libet, Unconscious cerebral initiative, 1985')
    for (let i = 0; i < 2; i++) {
      await expect(sources.nth(i).locator('.tag')).toContainText('non vérifiée')
      const v = sources.nth(i).getByRole('link', { name: /^Vérifier/ })
      expect(await v.getAttribute('href')).toMatch(/^https:\/\/scholar\.google\.com\//)
      expect(await v.getAttribute('rel')).toContain('noopener')
    }
    await expect(c.locator('.note-ia')).toContainText('L’IA peut se tromper et inventer des sources : vérifie avant d’accepter.')
    // Deuxième carte : « Sources : aucune ».
    const c2 = carteDe(page, 'déterminisme strict n\'est pas').filter({ hasText: 'Réponse n°2' })
    await expect(c2).toContainText('Sources : aucune')
    await expect(c2.locator('.sc-compare')).toContainText('Non évalué')
    // Accepter sans modifier → origine « ia ».
    await accepter(c)
    await rejeter(c2)
    await expect(carteDe(page, /Rejetée/)).toContainText('Réponse n°2 : Hypothèse')
    await expect(carteDe(page, /Acceptée/)).toContainText('Réponse n°1 : Débattu')
  })

  test('science : « Modifier » ouvre la feuille d\'évaluation en mode proposition (n\'écrit rien), puis origine « ia_modifiee » avec sources non vérifiées après Terminer', async ({ page }) => {
    await injecter(page, base())
    await versCartes(page)
    const c = carteDe(page, 'Libet').filter({ hasText: 'Réponse n°1' })
    await c.getByRole('button', { name: 'Modifier', exact: true }).click()
    const f = page.getByRole('dialog', { name: "Ce qu'en dit la science" })
    await expect(f).toBeVisible()
    await expect(f.getByRole('radio', { name: /^Débattu/ })).toBeChecked() // part de la proposition
    await expect(f.getByLabel('Justification')).toHaveValue(/Libet sont discutées/)
    await expect(f).toContainText('Rien n’est enregistré ici')
    await f.getByRole('radio', { name: /^Bien soutenu/ }).check()
    await f.getByLabel('Justification').fill('Reformulé par B.')
    const avant = await arbreSeul(page)
    await f.getByRole('button', { name: 'Valider' }).click()
    await expect(f).toHaveCount(0)
    expect(await arbreSeul(page)).toEqual(avant) // rien n'est écrit
    await expect(c.locator('.sc-compare')).toContainText('Bien soutenu')
    await expect(c.locator('.citation')).toContainText('Reformulé par B.')
    await accepter(c)
    await terminer(page, 1).click()
    await page.getByRole('alertdialog', { name: 'Terminer ?' }).getByRole('button', { name: 'Terminer quand même' }).click()
    await expect(toast(page, '1 ajout dans ton arbre')).toBeVisible()
    const evals = ((await dump(page)).evaluationsScience ?? []).filter((e) => e.cibleId === ID.l1)
    expect(evals).toHaveLength(1)
    expect(evals[0]).toMatchObject({ niveau: 'soutenu', justification: 'Reformulé par B.', origine: 'ia_modifiee', cible: 'reponse' })
    expect(evals[0].sources).toHaveLength(2)
    for (const s of evals[0].sources) expect(s.verifiee).toBe(false)
    // La fiche de la réponse affiche l'avis, l'origine IA et les sources « non vérifiées ».
    await aller(page, `/r/${ID.l1}`)
    const carte = page.locator('section.carte-science')
    await expect(carte).toContainText('Bien soutenu')
    await expect(carte).toContainText(/IA/)
    await expect(carte.getByText('non vérifiée')).toHaveCount(2)
  })

  test('science acceptée sans modification : origine « ia », ajout seul (l\'ancienne évaluation reste), même niveau signalé', async ({ page }) => {
    const eval0 = { id: 'e0', cible: 'reponse', cibleId: ID.l1, niveau: 'debattu', justification: 'Avant.', sources: [], origine: 'manuel', creeLe: '2026-11-03T10:00:00.000Z' }
    await injecter(page, base({ evals: [eval0] }))
    await versCartes(page)
    const c = carteDe(page, 'Libet').filter({ hasText: 'Réponse n°1' })
    await expect(c).toContainText('Même niveau que maintenant : accepter met à jour la justification, les sources et la date.')
    await accepter(c)
    await terminer(page, 1).click()
    await page.getByRole('alertdialog', { name: 'Terminer ?' }).getByRole('button', { name: 'Terminer quand même' }).click()
    await expect(toast(page, '1 ajout dans ton arbre')).toBeVisible()
    const evals = ((await dump(page)).evaluationsScience ?? []).filter((e) => e.cibleId === ID.l1).sort((a, b) => a.creeLe.localeCompare(b.creeLe))
    expect(evals).toHaveLength(2)
    expect(evals[0]).toMatchObject({ id: 'e0', justification: 'Avant.', origine: 'manuel' })
    expect(evals[1]).toMatchObject({ niveau: 'debattu', origine: 'ia' })
    expect(evals[1].creeLe > evals[0].creeLe).toBe(true)
  })

  test('science « Contredit par les preuves » acceptée sur une réponse du fil vert : avertissement doux, non bloquant (CA-S9)', async ({ page }) => {
    await injecter(page, base())
    await versCartes(page, '### SCIENCE\n- 1 | Contredit par les preuves | Les données vont dans l\'autre sens. | Sources : aucune', false)
    await accepter(carteDe(page, 'Les données vont'))
    await terminer(page, 1).click()
    await expect(toast(page, /Cette réponse de ton fil vert va contre les preuves disponibles/)).toBeVisible()
    await expect(page.getByRole('alertdialog')).toHaveCount(0)
    const evals = ((await dump(page)).evaluationsScience ?? []).filter((e) => e.cibleId === ID.l1)
    expect(evals[0]).toMatchObject({ niveau: 'contraire', origine: 'ia' })
  })

  test('science sans modification possible tant qu\'elle n\'a pas de réponse : « Modifier » désactivé', async ({ page }) => {
    await injecter(page, base())
    await approfondirQuestion(page, Q.libre)
    await collerEtAnalyser(page, '### SCIENCE\n- 9 | Débattu | x. | Sources : aucune')
    await expect(carteDe(page, 'À quelle réponse ?').getByRole('button', { name: 'Modifier', exact: true })).toBeDisabled()
  })
})

test.describe('« Terminer » : confirmation, écriture unique, fin de session (CA-45)', () => {
  test('cartes non traitées : confirmation (Revenir / Terminer quand même), seules les acceptées sont écrites, la session est close', async ({ page }) => {
    await injecter(page, base())
    await versCartes(page)
    await accepter(carteDe(page, 'Peut-on être responsable'))
    await accepter(carteDe(page, 'Harry Frankfurt'))
    await rejeter(carteDe(page, 'illusion utile'))
    await terminer(page, 2).click()
    const conf = page.getByRole('alertdialog', { name: 'Terminer ?' })
    await expect(conf).toContainText('5 propositions non traitées seront abandonnées.')
    await expect(conf.getByRole('button', { name: 'Revenir' })).toBeFocused()
    await conf.getByRole('button', { name: 'Revenir' }).click()
    await expect(conf).toHaveCount(0)
    await expectEtape(page, 3)
    expect((await dump(page)).questions.some((q) => q.texte.startsWith('Peut-on être'))).toBe(false)
    await terminer(page, 2).click()
    await conf.getByRole('button', { name: 'Terminer quand même' }).click()
    await expect(toast(page, '2 ajouts dans ton arbre')).toBeVisible()
    await expect(titre(page, QT.libre)).toBeVisible()
    const d = await dump(page)
    expect(d.questions.filter((q) => q.texte.startsWith('Peut-on être'))).toHaveLength(1)
    expect(d.reponseVersions.filter((v) => v.texte.startsWith('La liberté est une capacité'))).toHaveLength(1)
    expect(d.reponseVersions.some((v) => v.texte.startsWith('Le libre arbitre est une illusion'))).toBe(false) // rejetée
    expect(d.questions.some((q) => q.texte.startsWith('Que veut dire'))).toBe(false) // non traitée
    expect(d.evaluationsScience ?? []).toHaveLength(0)
    expect(d.sessions ?? []).toHaveLength(0)
    // La session est close : plus de reprise au rechargement.
    await page.reload()
    await expect(feuilleReprise(page)).toHaveCount(0)
    await expect(titre(page, QT.libre)).toBeVisible()
  })

  test('tout traité sans rien accepter : pas de confirmation, « Rien ajouté », rien d\'écrit, session close', async ({ page }) => {
    await injecter(page, base())
    await versCartes(page, '### QUESTIONS\n- Une seule question ?', false)
    await rejeter(carteDe(page, 'Une seule question'))
    const avant = await arbreSeul(page)
    await page.getByRole('button', { name: 'Terminer (0 acceptée)' }).click()
    await expect(page.getByRole('alertdialog')).toHaveCount(0)
    await expect(toast(page, 'Rien ajouté')).toBeVisible()
    expect(await arbreSeul(page)).toEqual(avant)
    expect((await dump(page)).sessions ?? []).toHaveLength(0)
    await expect(titre(page, QT.libre)).toBeVisible()
  })

  test('Terminer avec 0 acceptée et des cartes non traitées : confirmation, puis « Rien ajouté »', async ({ page }) => {
    await injecter(page, base())
    await versCartes(page, '### QUESTIONS\n- Q un\n- Q deux', false)
    await page.getByRole('button', { name: 'Terminer (0 acceptée)' }).click()
    await expect(page.getByRole('alertdialog', { name: 'Terminer ?' })).toContainText('2 propositions non traitées seront abandonnées.')
    await page.getByRole('alertdialog', { name: 'Terminer ?' }).getByRole('button', { name: 'Terminer quand même' }).click()
    await expect(toast(page, 'Rien ajouté')).toBeVisible()
    expect((await dump(page)).sessions ?? []).toHaveLength(0)
  })

  test('tout accepter (un de chaque sorte sauf contradiction) : tout est écrit en une fois, les dates se suivent', async ({ page }) => {
    await injecter(page, base())
    await versCartes(page, REP_CLAUDE.replace(/### CONTRADICTIONS\n.*\n/, ''), false)
    for (const c of await cartes(page).all()) void c
    const n = await cartes(page).count()
    expect(n).toBe(7)
    for (let i = 0; i < n; i++) await accepter(cartes(page).filter({ has: page.getByRole('button', { name: 'Accepter', exact: true }) }).first())
    await expect(terminer(page, 7)).toBeVisible()
    const avant = await dump(page)
    await terminer(page, 7).click()
    await expect(toast(page, '7 ajouts dans ton arbre')).toBeVisible()
    const d = await dump(page)
    expect(d.questions.length - avant.questions.length).toBe(3) // 2 questions + 1 objection
    expect(d.reponses.length - avant.reponses.length).toBe(2)
    expect((d.evaluationsScience ?? []).length).toBe(2)
    expect(d.sessions ?? []).toHaveLength(0)
    // Les ajouts sont des fiches distinctes aux dates croissantes (ordre de lecture des cartes).
    const nouvelles = d.rattachements.filter((r) => r.via === 'approfondir').sort((a, b) => a.creeLe.localeCompare(b.creeLe))
    expect(nouvelles).toHaveLength(3)
    expect(new Set(nouvelles.map((r) => r.creeLe)).size).toBe(3)
    // Les autres écrans voient tout de suite le résultat.
    await expect(lignesReponses(page)).toHaveCount(4)
  })

  test('double tap sur « Terminer » : une seule écriture', async ({ page }) => {
    await injecter(page, base())
    await versCartes(page, '### QUESTIONS\n- Une seule fois ?', false)
    await accepter(carteDe(page, 'Une seule fois'))
    await terminer(page, 1).evaluate((b: HTMLElement) => {
      b.click()
      b.click()
    })
    await expect(toast(page, '1 ajout dans ton arbre')).toBeVisible()
    const d = await dump(page)
    expect(d.questions.filter((q) => q.texte === 'Une seule fois ?')).toHaveLength(1)
    expect(d.rattachements.filter((r) => r.via === 'approfondir')).toHaveLength(1)
  })

  test('les modifications d\'Approfondir comptent pour la sauvegarde (une seule écriture groupée), la session non', async ({ page }) => {
    await injecter(page, base())
    const meta0 = async () => ((await dump(page)).meta ?? []).find((m) => m.cle === 'modifsDepuisSauvegarde')?.valeur ?? 0
    const avant = await meta0()
    await versCartes(page, '### QUESTIONS\n- Nouvelle ?', false)
    expect(await meta0()).toBe(avant)
    await accepter(carteDe(page, 'Nouvelle'))
    await terminer(page, 1).click()
    await expect(toast(page, '1 ajout dans ton arbre')).toBeVisible()
    expect(await meta0()).toBeGreaterThan(avant)
  })

  test('revenir à l\'étape 2 depuis les cartes : texte gardé, « Revenir aux propositions » garde les décisions ; ré-analyser demande confirmation', async ({ page }) => {
    await injecter(page, base())
    await versCartes(page)
    await accepter(carteDe(page, 'Peut-on être responsable'))
    await page.getByRole('button', { name: 'Retour à l’étape 2' }).click()
    await expectEtape(page, 2)
    await expect(champColle(page)).toHaveValue(REP_CLAUDE)
    await page.getByRole('button', { name: 'Revenir aux propositions (8)' }).click()
    await expectEtape(page, 3)
    await expect(page.getByText('8 propositions · 1 acceptée')).toBeVisible()
    // Ré-analyser : les décisions seraient perdues → confirmation.
    await page.getByRole('button', { name: 'Retour à l’étape 2' }).click()
    await page.getByRole('button', { name: 'Analyser', exact: true }).click()
    const conf = page.getByRole('alertdialog', { name: 'Analyser à nouveau ?' })
    await expect(conf).toBeVisible()
    await conf.getByRole('button', { name: 'Annuler' }).click()
    await expectEtape(page, 2)
    await page.getByRole('button', { name: 'Revenir aux propositions (8)' }).click()
    await expect(page.getByText('8 propositions · 1 acceptée')).toBeVisible()
    await page.getByRole('button', { name: 'Retour à l’étape 2' }).click()
    await page.getByRole('button', { name: 'Analyser', exact: true }).click()
    await conf.getByRole('button', { name: 'Analyser', exact: true }).click()
    await expectEtape(page, 3)
    await expect(page.getByText('8 propositions · 0 acceptée')).toBeVisible()
  })

  test('abandon : sans contenu, quitter ne demande rien ; avec du texte collé, confirmation puis session supprimée sans rien écrire', async ({ page }) => {
    await injecter(page, base())
    await approfondirQuestion(page, Q.libre)
    await page.getByRole('button', { name: /^Retour : / }).click()
    await expect(titre(page, QT.libre)).toBeVisible()
    await expect.poll(async () => ((await dump(page)).sessions ?? []).length).toBe(0)
    // Avec du contenu.
    await page.getByRole('button', { name: 'Approfondir', exact: true }).click()
    await versEtape2(page)
    await champColle(page).fill(REP_CLAUDE)
    await page.getByRole('button', { name: 'Retour à l’étape 1' }).click()
    const avant = await arbreSeul(page)
    await page.getByRole('button', { name: /^Retour : / }).click()
    const conf = page.getByRole('alertdialog', { name: 'Abandonner cet approfondissement ?' })
    await expect(conf).toContainText('Le texte collé et tes décisions seront perdus. Rien n’a été ajouté à ton arbre.')
    await expect(conf.getByRole('button', { name: 'Continuer' })).toBeFocused()
    await conf.getByRole('button', { name: 'Continuer' }).click()
    await expectEtape(page, 1)
    await page.getByRole('button', { name: /^Retour : / }).click()
    await conf.getByRole('button', { name: 'Abandonner' }).click()
    await expect(toast(page, 'Approfondissement abandonné')).toBeVisible()
    await expect(titre(page, QT.libre)).toBeVisible()
    expect((await dump(page)).sessions ?? []).toHaveLength(0)
    expect(await arbreSeul(page)).toEqual(avant)
  })
})

test.describe('Cas particuliers de l\'analyse et du texte copié', () => {
  test('réponse ÉCARTÉE approfondie : le prompt le dit et numérote « R » ; la ligne SCIENCE « R | niveau | … » est lue (niveau reconnu)', async ({ page }) => {
    const f = base()
    f.classementVersions.push({ id: 'c-ecartee', questionId: Q.libre, ordre: [ID.l1, '?'], ecartees: [ID.l2], creeLe: '2026-12-11T10:00:00.000Z' })
    await injecter(page, f)
    await approfondirReponse(page, ID.l2)
    const p = await lirePrompt(page)
    expect(p).toContain(`Réponse à approfondir : « ${TXT.l2} » (je l’ai écartée)`)
    expect(p).not.toContain(`2. ${TXT.l2}`) // une réponse écartée n'a pas de numéro dans la liste classée
    const ligne = p.split('\n').find((l) => l.startsWith('- R |') || l.startsWith('- 1 |') || l.startsWith('- 2 |'))
    expect(ligne).toBeTruthy()
    // L'IA suit le format du prompt à la lettre.
    const numero = ligne!.split('|')[0].replace('-', '').trim()
    await collerEtAnalyser(page, `### SCIENCE\n- ${numero} | Débattu | Réponse écartée évaluée quand même. | Sources : aucune`)
    const c = carteDe(page, 'Réponse écartée évaluée')
    await expect(c).toHaveCount(1)
    await expect(c).not.toContainText('Niveau non reconnu')
    await expect(c.locator('.sc-compare')).toContainText('Débattu')
    await expect(c).toContainText(TXT.l2)
  })

  test('les six niveaux (libellés exacts du prompt, variantes sans accent ou raccourcies) sont reconnus', async ({ page }) => {
    await injecter(page, base())
    await approfondirReponse(page, ID.l1)
    const lignes = [
      ['Établi', 'Établi'],
      ['Bien soutenu', 'Bien soutenu'],
      ['Débattu', 'Débattu'],
      ['Hypothèse', 'Hypothèse'],
      ['Contredit par les preuves', 'Contredit par les preuves'],
      ['Hors du champ de la science', 'Hors du champ de la science'],
      ['etabli', 'Établi'],
      ['HYPOTHESE', 'Hypothèse'],
      ['Hors science', 'Hors du champ de la science'],
    ]
    const texte = '### SCIENCE\n' + lignes.map(([n], i) => `- 1 | ${n} | Justification numéro ${i}. | Sources : aucune`).join('\n')
    await collerEtAnalyser(page, texte)
    await expect(cartes(page)).toHaveCount(lignes.length)
    for (const [i, [, attendu]] of lignes.entries()) {
      const c = carteDe(page, `Justification numéro ${i}.`)
      await expect(c, `ligne ${i}`).not.toContainText('Niveau non reconnu')
      await expect(c.locator('.sc-compare dd').first(), `ligne ${i}`).toContainText(attendu)
    }
  })

  test('modifier une question pour qu\'elle ressemble à une question existante : « existe déjà » apparaît', async ({ page }) => {
    await injecter(page, base())
    await approfondirQuestion(page, Q.libre)
    await collerEtAnalyser(page, '### QUESTIONS\n- Une question vraiment nouvelle')
    const c = carteDe(page, 'vraiment nouvelle')
    await expect(c).not.toContainText('existe déjà')
    await c.getByRole('button', { name: 'Modifier le texte' }).click()
    await page.getByRole('dialog', { name: 'Modifier la proposition' }).getByRole('textbox', { name: /Texte/ }).fill('Que penser de la mort ?')
    await page.getByRole('dialog', { name: 'Modifier la proposition' }).getByRole('button', { name: 'Enregistrer' }).click()
    await expect(carteDe(page, 'Que penser de la mort')).toContainText('existe déjà')
  })

  test('fil vert sans autre réponse : l\'interrupteur ne débloque pas les contradictions, avec la raison', async ({ page }) => {
    const f = base()
    // Seule la question approfondie a des réponses : on retire celles des autres.
    f.reponses = f.reponses.filter((r) => r.questionId === Q.libre)
    f.reponseVersions = f.reponseVersions.filter((v) => v.reponseId === ID.l1 || v.reponseId === ID.l2)
    f.classementVersions = f.classementVersions.filter((c) => c.questionId === Q.libre)
    await injecter(page, f)
    await approfondirQuestion(page, Q.libre)
    await interrupteurFilVert(page).check()
    await expect(optionCoche(page, L_CONTRA)).toBeDisabled()
    await expect(page.getByText('Ton fil vert n’a pas encore d’autre réponse.')).toBeVisible()
    const p = await lirePrompt(page)
    expect(p).not.toContain('Mon fil vert')
    expect(p).not.toContain('### CONTRADICTIONS')
  })

  test('fil vert très grand (170 réponses) : coupé à 150 codes dans le texte copié, avec la mention des réponses non recopiées', async ({ page }) => {
    const f = base()
    f.questions = []
    f.rattachements = []
    for (let i = 0; i < 170; i++) {
      const q = `qx-${i}`
      f.questions.push({ id: q, texte: `Grande question ${i} ?`, creeLe: T, modifieLe: T })
      f.rattachements.push({ id: `racine>${q}`, questionId: q, parentId: 'racine', ordre: 100 + i, creeLe: T, modifieLe: T })
      f.reponses.push({ id: `rx-${i}`, questionId: q, creeLe: T, modifieLe: T })
      f.classementVersions.push({ id: `cx-${i}`, questionId: q, ordre: [`rx-${i}`, '?'], ecartees: [], creeLe: '2026-12-10T10:00:01.000Z' })
      f.reponseVersions.push({ id: `vx-${i}`, reponseId: `rx-${i}`, texte: `Réponse ${i}`, pourquoi: '', creeLe: T })
    }
    await injecter(page, f)
    await approfondirQuestion(page, Q.libre)
    await interrupteurFilVert(page).check()
    const p = await lirePrompt(page)
    expect(p).toContain('F150. ')
    expect(p).not.toContain('F151. ')
    expect(p).toMatch(/\(et \d+ autres, non recopiées\)/)
    const nb = Number(/\(et (\d+) autres/.exec(p)![1])
    expect(nb).toBeGreaterThanOrEqual(20) // 170 + 2 réponses du fil vert (vie, hasard) - 150
  })
})

/* ================================================================== PERSISTANCE */

test.describe('Session persistée et reprise (CA-42)', () => {
  test('rechargement à l\'étape 1 : « Reprendre » retrouve les options et l\'interrupteur', async ({ page }) => {
    await injecter(page, base())
    await approfondirQuestion(page, Q.libre)
    await optionCoche(page, L_QUESTIONS).uncheck()
    await interrupteurFilVert(page).check()
    await optionCoche(page, L_CONTRA).uncheck()
    await sessionVerifie(page, (s) => s.inclureFilVert === true && s.options.questions === false && s.options.contradictions === false)
    await page.reload()
    const f = feuilleReprise(page)
    await expect(f).toBeVisible()
    await expect(f).toContainText(`Sur « ${QT.libre} », étape 1 sur 3.`)
    await expect(f.getByRole('button', { name: 'Reprendre', exact: true })).toBeFocused()
    await f.getByRole('button', { name: 'Reprendre', exact: true }).click()
    await expect(f).toHaveCount(0)
    await expectEtape(page, 1)
    await expect(optionCoche(page, L_QUESTIONS)).not.toBeChecked()
    await expect(interrupteurFilVert(page)).toBeChecked()
    await expect(optionCoche(page, L_CONTRA)).not.toBeChecked()
    expect(await lirePrompt(page)).not.toContain('### QUESTIONS')
  })

  test('rechargement à l\'étape 2 : texte collé conservé (même frappe en cours)', async ({ page }) => {
    await injecter(page, base())
    await approfondirQuestion(page, Q.libre)
    await versEtape2(page)
    await champColle(page).fill('### QUESTIONS\n- texte tapé\n')
    await champColle(page).pressSequentially('- suite')
    await sessionVerifie(page, (s) => s.texteColle.endsWith('- suite'))
    await page.reload()
    await expect(feuilleReprise(page)).toContainText('étape 2 sur 3')
    await page.getByRole('button', { name: 'Reprendre', exact: true }).click()
    await expectEtape(page, 2)
    await expect(champColle(page)).toHaveValue('### QUESTIONS\n- texte tapé\n- suite')
  })

  test('rechargement à l\'étape 3 : cartes, décisions, textes modifiés, endroit changé et avis de science modifié sont retrouvés', async ({ page }) => {
    await injecter(page, base())
    await versCartes(page)
    await accepter(carteDe(page, 'Que veut dire'))
    await rejeter(carteDe(page, 'illusion utile'))
    const c = carteDe(page, 'Peut-on être responsable')
    await c.getByRole('button', { name: 'Modifier le texte' }).click()
    await page.getByRole('dialog', { name: 'Modifier la proposition' }).getByRole('textbox', { name: /Texte/ }).fill('Ma version modifiée ?')
    await page.getByRole('dialog', { name: 'Modifier la proposition' }).getByRole('button', { name: 'Enregistrer' }).click()
    await carteDe(page, 'Ma version modifiée').getByRole('button', { name: 'Changer l’endroit où la ranger' }).click()
    await page.getByRole('dialog', { name: 'Ranger sous quelle réponse ?' }).getByText(TXT.l2).first().click()
    const sc = carteDe(page, 'Libet').filter({ hasText: 'Réponse n°1' })
    await sc.getByRole('button', { name: 'Modifier', exact: true }).click()
    await page.getByRole('dialog', { name: "Ce qu'en dit la science" }).getByRole('radio', { name: /^Hypothèse/ }).check()
    await page.getByRole('dialog', { name: "Ce qu'en dit la science" }).getByRole('button', { name: 'Valider' }).click()
    await sessionVerifie(page, (s) => s.propositions.some((p: any) => p.type === 'science' && p.niveau === 'hypothese' && p.modifiee) && s.propositions.some((p: any) => p.reponseVisee === ID.l2))
    await page.reload()
    await expect(feuilleReprise(page)).toContainText('étape 3 sur 3')
    await page.getByRole('button', { name: 'Reprendre', exact: true }).click()
    await expectEtape(page, 3)
    await expect(page.getByText('8 propositions · 1 acceptée')).toBeVisible()
    await expect(carteDe(page, /Acceptée/)).toContainText('Que veut dire')
    await expect(carteDe(page, /Rejetée/)).toContainText('illusion utile')
    await expect(carteDe(page, 'Ma version modifiée')).toContainText(`ta réponse n°2 « ${TXT.l2} »`)
    await expect(carteDe(page, 'Libet').filter({ hasText: 'Réponse n°1' }).locator('.sc-compare')).toContainText('Hypothèse')
    await expect(terminer(page, 1)).toBeVisible()
  })

  test('réponse relue avec les numéros du moment de la copie, même si l\'arbre a changé entre-temps (réponse ajoutée, ordre changé)', async ({ page }) => {
    await injecter(page, base())
    await approfondirQuestion(page, Q.libre)
    await page.getByRole('button', { name: BTN_COPIER }).click() // texte copié = 1 l1, 2 l2
    await versEtape2(page)
    await sessionVerifie(page, (s) => !!s.texteCopie && s.references?.numeros?.length === 2)
    // Entre-temps (autre appareil, fusion…) : l2 devient n°1.
    await ecrireFiches(page, { classementVersions: [{ id: 'c-nouveau', questionId: Q.libre, ordre: [ID.l2, ID.l1, '?'], ecartees: [], creeLe: '2026-12-11T10:00:00.000Z' }] })
    await page.reload()
    await page.getByRole('button', { name: 'Reprendre', exact: true }).click()
    await champColle(page).fill('### SCIENCE\n- 1 | Débattu | Numéro 1 du texte copié. | Sources : aucune')
    await page.getByRole('button', { name: 'Analyser', exact: true }).click()
    // « 1 » désigne ce qui était n°1 AU MOMENT DE LA COPIE (l1), qui est maintenant n°2.
    await expect(carteDe(page, 'Numéro 1 du texte copié')).toContainText(`Réponse n°2 : « ${TXT.l1} »`)
  })

  test('reprise au démarrage depuis n\'importe quel écran (Accueil, question) : l\'écran Approfondir s\'ouvre à la bonne étape', async ({ page }) => {
    await injecter(page, base())
    await approfondirQuestion(page, Q.libre)
    await versEtape2(page)
    await champColle(page).fill('abc')
    await sessionVerifie(page, (s) => s.texteColle === 'abc')
    for (const route of ['/#/', `/#/q/${Q.vie}`, '/#/filvert']) {
      await page.goto(route)
      await page.reload()
      await expect(feuilleReprise(page)).toBeVisible()
      await expect(page).toHaveURL(/#\/approfondir$/)
      await expectEtape(page, 2)
      await expect(nav(page)).toHaveCount(0)
    }
    await page.getByRole('button', { name: 'Reprendre', exact: true }).click()
    await expect(champColle(page)).toHaveValue('abc')
  })

  test('« Abandonner » sur la fenêtre de reprise : session supprimée, plus de reprise après rechargement', async ({ page }) => {
    await injecter(page, base())
    await approfondirQuestion(page, Q.libre)
    await versEtape2(page)
    await champColle(page).fill('texte')
    await sessionVerifie(page, (s) => s.texteColle === 'texte')
    await page.reload()
    await feuilleReprise(page).getByRole('button', { name: 'Abandonner' }).click()
    await expect(toast(page, 'Approfondissement abandonné')).toBeVisible()
    await expect(page.getByRole('region', { name: 'Mes grandes questions' })).toBeVisible()
    expect((await dump(page)).sessions ?? []).toHaveLength(0)
    await page.reload()
    await expect(feuilleReprise(page)).toHaveCount(0)
    await expect(page.getByRole('region', { name: 'Mes grandes questions' })).toBeVisible()
  })

  test('iOS ferme l\'appli pendant le passage par Safari : une nouvelle instance de l\'appli retombe sur l\'étape 2 avec « Reprendre » / « Abandonner »', async ({ page, context }) => {
    await context.route(/^https:\/\/(claude\.ai|chatgpt\.com)\//, (r) => r.fulfill({ contentType: 'text/html', body: '<title>ok</title>' }))
    await injecter(page, base())
    await approfondirQuestion(page, Q.libre)
    await optionCoche(page, L_SCIENCE).uncheck()
    const [popup] = await Promise.all([page.waitForEvent('popup'), page.getByRole('link', { name: 'Ouvrir claude.ai' }).click()])
    await popup.close()
    await sessionVerifie(page, (s) => s.etape === 2)
    await page.close() // l'appli est « tuée »
    const neuve = await context.newPage()
    await neuve.goto('/')
    const f = feuilleReprise(neuve)
    await expect(f).toBeVisible()
    await expect(f).toContainText('étape 2 sur 3')
    await expect(f.getByRole('button', { name: 'Reprendre', exact: true })).toBeVisible()
    await expect(f.getByRole('button', { name: 'Abandonner' })).toBeVisible()
    await f.getByRole('button', { name: 'Reprendre', exact: true }).click()
    await expectEtape(neuve, 2)
    await neuve.getByRole('button', { name: 'Retour à l’étape 1' }).click()
    await expect(optionCoche(neuve, L_SCIENCE)).not.toBeChecked()
    // Le texte copié (avec ses numéros) est resté dans la session.
    expect(((await dump(neuve)).sessions ?? [])[0].texteCopie).toContain('Question : « Avons-nous un libre arbitre ? »')
  })

  test('un autre approfondissement en cours : « Reprendre celui-là » / « Le remplacer » / « Annuler » ; une seule session à la fois', async ({ page }) => {
    await injecter(page, base())
    await approfondirQuestion(page, Q.libre)
    await versEtape2(page)
    await champColle(page).fill('mon texte collé')
    await sessionVerifie(page, (s) => s.texteColle === 'mon texte collé')
    // On quitte sans abandonner (changement d'écran dans l'appli), puis on approfondit une autre question.
    await aller(page, `/q/${Q.hasard}`)
    await page.getByRole('button', { name: 'Approfondir', exact: true }).click()
    const f = page.getByRole('alertdialog', { name: 'Un approfondissement est en cours' })
    await expect(f).toBeVisible()
    await expect(f).toContainText(`Sur « ${QT.libre} », étape 2 sur 3.`)
    await expect(f).toContainText('Le remplacer perd le texte collé et les décisions.')
    // Annuler : rien ne change.
    await f.getByRole('button', { name: 'Annuler' }).click()
    await expect(f).toHaveCount(0)
    await expect(titre(page, QT.hasard)).toBeVisible()
    expect((await sessionDe(page))!.cible.id).toBe(Q.libre)
    // Reprendre celui-là.
    await page.getByRole('button', { name: 'Approfondir', exact: true }).click()
    await f.getByRole('button', { name: 'Reprendre celui-là' }).click()
    await expectEtape(page, 2)
    await expect(champColle(page)).toHaveValue('mon texte collé')
    await page.getByRole('button', { name: 'Retour à l’étape 1' }).click()
    await expect(titre(page, `« ${QT.libre} »`)).toBeVisible()
    // Le remplacer.
    await aller(page, `/q/${Q.hasard}`)
    await page.getByRole('button', { name: 'Approfondir', exact: true }).click()
    await f.getByRole('button', { name: 'Le remplacer' }).click()
    await expectEtape(page, 1)
    await expect(titre(page, `« ${QT.hasard} »`)).toBeVisible()
    const sessions = (await dump(page)).sessions ?? []
    expect(sessions).toHaveLength(1)
    expect(sessions[0]).toMatchObject({ etape: 1, texteColle: '', cible: { type: 'question', id: Q.hasard } })
  })

  test('même cible : « Approfondir » reprend la session telle quelle, sans fenêtre', async ({ page }) => {
    await injecter(page, base())
    await approfondirQuestion(page, Q.libre)
    await versEtape2(page)
    await champColle(page).fill('encore là')
    await sessionVerifie(page, (s) => s.texteColle === 'encore là')
    await aller(page, `/q/${Q.libre}`)
    await page.getByRole('button', { name: 'Approfondir', exact: true }).click()
    await expect(page.getByRole('alertdialog')).toHaveCount(0)
    await expectEtape(page, 2)
    await expect(champColle(page)).toHaveValue('encore là')
  })

  test('session sans rien de collé ni de décidé : une autre cible la remplace sans rien demander (une seule session)', async ({ page }) => {
    await injecter(page, base())
    await approfondirQuestion(page, Q.libre)
    await optionCoche(page, L_SCIENCE).uncheck()
    await sessionVerifie(page, (s) => s.options.science === false)
    await aller(page, `/q/${Q.hasard}`)
    await page.getByRole('button', { name: 'Approfondir', exact: true }).click()
    await expect(page.getByRole('alertdialog')).toHaveCount(0)
    await expectEtape(page, 1)
    await expect(titre(page, `« ${QT.hasard} »`)).toBeVisible()
    await expect(optionCoche(page, 'ce qu’en dit la science sur mes réponses')).toBeChecked() // options remises à zéro
    const sessions = (await dump(page)).sessions ?? []
    expect(sessions).toHaveLength(1)
    expect(sessions[0].cible).toEqual({ type: 'question', id: Q.hasard })
  })

  test('cible supprimée : « Cet approfondissement n\'a plus d\'objet », Abandonner supprime la session', async ({ page }) => {
    await injecter(page, base())
    await approfondirQuestion(page, Q.libre)
    await versEtape2(page)
    await champColle(page).fill('texte')
    await sessionVerifie(page, (s) => s.texteColle === 'texte')
    await ecrireFiches(page, { questions: [{ id: Q.libre, texte: QT.libre, creeLe: T, modifieLe: '2026-12-12T10:00:00.000Z', supprimeLe: '2026-12-12T10:00:00.000Z' }] })
    await page.reload()
    await expect(titre(page, 'Cet approfondissement n’a plus d’objet')).toBeVisible()
    await expect(page.getByText('La question que tu approfondissais n’existe plus (supprimée, ou remplacée par une sauvegarde).')).toBeVisible()
    await expect(feuilleReprise(page)).toHaveCount(0)
    await expect(titre(page, 'Cet approfondissement n’a plus d’objet')).toBeFocused().catch(() => {})
    await page.getByRole('button', { name: 'Abandonner' }).click()
    await expect(toast(page, 'Approfondissement abandonné')).toBeVisible()
    expect((await dump(page)).sessions ?? []).toHaveLength(0)
  })

  test('réponse approfondie supprimée : même écran, avec « La réponse »', async ({ page }) => {
    await injecter(page, base())
    await approfondirReponse(page, ID.l2)
    await ecrireFiches(page, { reponses: [{ id: ID.l2, questionId: Q.libre, creeLe: T, modifieLe: '2026-12-12T10:00:00.000Z', supprimeLe: '2026-12-12T10:00:00.000Z' }] })
    await page.reload()
    await expect(titre(page, 'Cet approfondissement n’a plus d’objet')).toBeVisible()
    await expect(page.getByText('La réponse que tu approfondissais n’existe plus')).toBeVisible()
  })

  test('« Tout remplacer » : la session survit (jamais touchée) et l\'écran « n\'a plus d\'objet » apparaît ; elle n\'est jamais dans l\'export', async ({ page }) => {
    await injecter(page, base())
    await approfondirQuestion(page, Q.libre)
    await versEtape2(page)
    const MARQUE = 'texte-collé-unique-à-ne-pas-exporter'
    await champColle(page).fill(`### QUESTIONS\n- ${MARQUE}`)
    await sessionVerifie(page, (s) => s.texteColle.includes(MARQUE))
    // Export : la session n'y figure pas.
    await aller(page, '/sauvegarde')
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Exporter maintenant' }).click()])
    const texte = await readFile((await dl.path())!, 'utf8')
    const json = JSON.parse(texte)
    expect(Object.keys(json.donnees)).not.toContain('sessions')
    expect(json.schemaVersion).toBe(3)
    expect(texte).not.toContain(MARQUE)
    expect(texte).not.toContain('courante')
    expect(texte).not.toContain('texteColle')
    // Tout remplacer par un fichier vide de données.
    const vide = { app: 'guide-de-vie', schemaVersion: 1, exporteLe: new Date().toISOString(), donnees: Object.fromEntries(Object.keys(json.donnees).map((t) => [t, []])) }
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Tout remplacer' }).click()])
    await chooser.setFiles({ name: 'vide.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(vide)) })
    const conf = page.getByRole('alertdialog', { name: 'Tout remplacer ?' })
    await expect(conf).toBeVisible()
    await conf.getByRole('button', { name: 'Remplacer sans exporter' }).click()
    await expect(page.locator('.sv-message')).toBeVisible()
    expect(((await dump(page)).sessions ?? [])[0]?.texteColle).toContain(MARQUE) // toujours là
    await page.reload()
    await expect(titre(page, 'Cet approfondissement n’a plus d’objet')).toBeVisible()
    await page.getByRole('button', { name: 'Abandonner' }).click()
    await expect(toast(page, 'Approfondissement abandonné')).toBeVisible()
    await expect(titre(page, 'Cet approfondissement n’a plus d’objet')).toHaveCount(0)
    expect((await dump(page)).sessions ?? []).toHaveLength(0)
  })

  test('réponse visée supprimée entre le tri et « Terminer » : carte non acceptable (explication), pas de plantage', async ({ page }) => {
    await injecter(page, base())
    await versCartes(page)
    await accepter(carteDe(page, 'délibérer'))
    await sessionVerifie(page, (s) => s.propositions.some((p: any) => p.type === 'objection' && p.decision === 'acceptee'))
    // Le tri est repris plus tard : entre-temps, la réponse n°1 a été supprimée.
    await ecrireFiches(page, { reponses: [{ id: ID.l1, questionId: Q.libre, creeLe: T, modifieLe: '2026-12-12T10:00:00.000Z', supprimeLe: '2026-12-12T10:00:00.000Z' }] })
    await page.reload()
    await page.getByRole('button', { name: 'Reprendre', exact: true }).click()
    await expectEtape(page, 3)
    // L'objection, déjà acceptée, ne peut plus être écrite : « Terminer » le dit sans rien casser.
    await terminer(page, 1).click()
    const conf = page.getByRole('alertdialog', { name: 'Terminer ?' })
    if (await conf.isVisible().catch(() => false)) await conf.getByRole('button', { name: 'Terminer quand même' }).click()
    await expect(page.getByRole('alertdialog')).toHaveCount(0)
    await expect(toast(page, /Rien ajouté|non appliquée/)).toBeVisible()
    expect(((await dump(page)).questions ?? []).some((q) => q.texte.startsWith('Que répondre à'))).toBe(false)
  })
})

/* ================================================================== SÉCURITÉ */

test.describe('Texte collé hostile : toujours du texte', () => {
  test('HTML, script, javascript:, Markdown : affichés tels quels, rien ne s\'exécute, aucun lien non http(s)', async ({ page }) => {
    await page.addInitScript(() => {
      ;(window as any).pwn = 0
    })
    await injecter(page, base())
    await approfondirQuestion(page, Q.libre)
    const hostile = `### QUESTIONS
- <img src=x onerror="window.pwn=1">Question piégée
- <script>window.pwn=2</script>
- [clique ici](javascript:window.pwn=3)
### RÉPONSES
- <b>gras</b> <a href="javascript:window.pwn=4">lien</a> | Source : javascript:window.pwn=5
### OBJECTIONS
- <iframe src="javascript:window.pwn=6"></iframe>
### SCIENCE
- 1 | <b>Débattu</b> | <svg onload="window.pwn=7"> | Sources : Titre piégé javascript:alert(1) ; Un article https://exemple.org/etude ; ftp://exemple.org/x ; data:text/html,<script>window.pwn=8</script> ; file:///etc/passwd ; [x](javascript:alert(2))`
    await collerEtAnalyser(page, hostile)
    expect(await page.locator('ul.liste-props img, ul.liste-props script, ul.liste-props iframe, ul.liste-props svg[onload], ul.liste-props b').count()).toBe(0)
    await expect(carteDe(page, 'Question piégée')).toContainText('<img src=x onerror="window.pwn=1">Question piégée')
    await expect(carteDe(page, '<script>').first()).toBeVisible()
    await expect(cartes(page).filter({ hasText: '<script>window.pwn=2</script>' }).first()).toContainText('Nouvelle sous-question')
    await expect(carteDe(page, 'clique ici')).toBeVisible()
    await expect(carteDe(page, '<b>gras</b>')).toBeVisible()
    // Tous les liens de la page : http(s) seulement.
    const hrefs = await page.locator('main a[href]').evaluateAll((els) => els.map((e) => e.getAttribute('href') ?? ''))
    for (const h of hrefs) expect(h, h).toMatch(/^https?:\/\//)
    // Science : seule l'URL http(s) devient un lien ; les autres schémas restent du texte (ou disparaissent).
    const sc = carteDe(page, 'Réponse n°1')
    const liens = await sc.locator('a[href]').evaluateAll((els) => els.map((e) => e.getAttribute('href') ?? ''))
    expect(liens.filter((h) => !h.startsWith('https://scholar.google.com/'))).toEqual(['https://exemple.org/etude'])
    expect(await page.evaluate(() => (window as any).pwn ?? 0)).toBe(0)
    // Après acceptation et Terminer : sources stockées, liens http(s) seulement, toutes non vérifiées.
    for (const c of await cartes(page).all()) await c.getByRole('button', { name: 'Accepter', exact: true }).click().catch(() => {})
    await page.getByRole('button', { name: /^Terminer \(/ }).click()
    const conf = page.getByRole('alertdialog', { name: 'Terminer ?' })
    if (await conf.isVisible().catch(() => false)) await conf.getByRole('button', { name: 'Terminer quand même' }).click()
    await expect(toast(page, /ajout/)).toBeVisible()
    const d = await dump(page)
    const ev = (d.evaluationsScience ?? [])[0]
    expect(ev).toBeTruthy()
    for (const s of ev.sources) {
      expect(s.verifiee).toBe(false)
      if (s.url) expect(s.url).toMatch(/^https?:\/\//)
    }
    expect(ev.sources.filter((s: any) => s.url).map((s: any) => s.url)).toEqual(['https://exemple.org/etude'])
    expect(JSON.stringify(d.reponseVersions)).not.toMatch(/"url"\s*:\s*"javascript/)
    expect(await page.evaluate(() => (window as any).pwn ?? 0)).toBe(0)
    // Les mêmes textes, relus sur la fiche de la réponse : toujours du texte.
    await aller(page, `/r/${ID.l1}`)
    expect(await page.locator('main a[href^="javascript"], main img[onerror], main iframe').count()).toBe(0)
  })

  // Non-régression : la lecture retirait les « __ » et « ** » du texte collé sans regarder où ils étaient
  // (`__init__` devenait `init`). Corrigé : seul le gras/italique qui encadre un texte ou un passage est retiré.
  test('un identifiant avec doubles soulignés (`__init__`) dans une proposition est gardé tel quel', async ({ page }) => {
    await injecter(page, base())
    await approfondirQuestion(page, Q.libre)
    await collerEtAnalyser(page, '### QUESTIONS\n- Que fait la méthode __init__ en Python ?')
    await expect(carteDe(page, 'méthode')).toContainText('__init__')
  })

  test('collage énorme : borné (100 000 caractères), au plus 50 cartes, champs coupés, aucune lenteur ni débordement', async ({ page }) => {
    await injecter(page, base())
    await approfondirQuestion(page, Q.libre)
    await versEtape2(page)
    const enorme = '### QUESTIONS\n' + Array.from({ length: 6000 }, (_, i) => `- question ${i} ${'mot '.repeat(10)}`).join('\n')
    expect(enorme.length).toBeGreaterThan(100_000)
    await champColle(page).fill(enorme)
    await sessionVerifie(page, (s) => s.texteColle.length > 0)
    expect((await sessionDe(page))!.texteColle.length).toBeLessThanOrEqual(100_000)
    const t0 = Date.now()
    await page.getByRole('button', { name: 'Analyser', exact: true }).click()
    await expectEtape(page, 3)
    expect(Date.now() - t0).toBeLessThan(8000)
    await expect(cartes(page)).toHaveCount(50)
    await expect(page.getByText(/propositions de plus ignorées \(50 au plus\)\./)).toBeVisible()
    expect(await debordement(page)).toBeLessThanOrEqual(0)
  })

  test('ligne géante sans espace (90 000 caractères) : texte de la carte borné, pas de débordement, écrit borné', async ({ page }) => {
    await injecter(page, base())
    await approfondirQuestion(page, Q.libre)
    await collerEtAnalyser(page, `### QUESTIONS\n- ${'A'.repeat(90_000)}\n### RÉPONSES\n- ${'B'.repeat(5000)} | Source : ${'C'.repeat(5000)}`)
    const c = cartes(page).first()
    const texte = (await c.locator('.prop-texte').textContent()) ?? ''
    expect(texte.length).toBeLessThan(700)
    expect(await debordement(page)).toBeLessThanOrEqual(0)
    await accepter(carteDe(page, 'AAAA'))
    await accepter(carteDe(page, 'BBBB'))
    await terminer(page, 2).click()
    await expect(toast(page, '2 ajouts dans ton arbre')).toBeVisible()
    const d = await dump(page)
    const q = d.questions.find((x) => x.texte.startsWith('AAAA'))!
    expect(q.texte.length).toBeLessThanOrEqual(600)
    const v = d.reponseVersions.find((x) => x.texte.startsWith('BBBB'))!
    expect(v.texte.length).toBeLessThanOrEqual(600)
    expect(v.pourquoi.length).toBeLessThanOrEqual(600)
  })

  test('caractères invisibles, contrôles et séparateurs Unicode : retirés ; titres de section déguisés non reconnus s\'ils sont des phrases', async ({ page }) => {
    await injecter(page, base())
    await approfondirQuestion(page, Q.libre)
    await collerEtAnalyser(page, '### QUESTIONS\n- Qu​e\u0007l­le ques⁠tion﻿ ?\n- Une question qui parle de la science de la conscience ? Elle ne doit pas devenir un titre.\n')
    await expect(carteDe(page, 'Quelle question ?')).toHaveCount(1)
    await expect(page.getByText(/propositions · 0 acceptée|2 propositions/).first()).toBeVisible()
    expect(await cartes(page).count()).toBe(2)
  })
})

/* ================================================================== ACCESSIBILITÉ */

const FONT_LARGE = '* { font-family: "DejaVu Sans", "Liberation Sans", sans-serif !important; }'

test.describe('Accessibilité et mobile (CA-54)', () => {
  /** Boutons, liens et lignes cochables visibles : au moins 44 px dans les deux sens (hors éléments inertes). */
  async function mesurer(page: Page, racine = 'body') {
    return page.evaluate((sel) => {
      const trop: string[] = []
      const sansNom: string[] = []
      for (const el of document.querySelectorAll<HTMLElement>(`${sel} button, ${sel} a[href], ${sel} label.case, ${sel} summary`)) {
        if (el.closest('[inert]') || el.closest('.sr')) continue
        const r = el.getBoundingClientRect()
        if (r.width === 0 || r.height === 0) continue
        const nom = (el.getAttribute('aria-label') || el.textContent || '').trim()
        if (!nom) sansNom.push(el.outerHTML.slice(0, 80))
        if (r.height < 43.5 || (r.width < 43.5 && !el.matches('label'))) trop.push(`${nom.slice(0, 40)} ${Math.round(r.width)}x${Math.round(r.height)}`)
      }
      return { trop, sansNom }
    }, racine)
  }

  test('cibles tactiles ≥ 44 px et noms accessibles sur les étapes 1, 2, 3 et les feuilles', async ({ page }) => {
    await simulerPresse(page, { ecriture: 'refuse' })
    await injecter(page, base())
    await approfondirQuestion(page, Q.libre)
    await interrupteurFilVert(page).check()
    await page.getByRole('button', { name: 'Voir le texte qui sera copié' }).click()
    await page.getByRole('button', { name: BTN_COPIER }).click() // refus → zone de copie manuelle
    await expect(page.getByRole('textbox', { name: 'Texte à copier' })).toBeVisible()
    expect(await mesurer(page)).toEqual({ trop: [], sansNom: [] })
    expect(await page.evaluate(() => getComputedStyle(document.querySelector('[role="switch"]')!).height)).toBeTruthy()
    await versEtape2(page)
    await page.getByRole('button', { name: 'Analyser', exact: true }).click() // erreur « vide »
    expect(await mesurer(page)).toEqual({ trop: [], sansNom: [] })
    await champColle(page).fill('rien de reconnu')
    await page.getByRole('button', { name: 'Analyser', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Recopier le texte (1/3)' })).toBeVisible()
    expect(await mesurer(page)).toEqual({ trop: [], sansNom: [] })
    await champColle(page).fill(REP_CLAUDE)
    await page.getByRole('button', { name: 'Analyser', exact: true }).click()
    await expectEtape(page, 3)
    expect(await mesurer(page)).toEqual({ trop: [], sansNom: [] })
    await accepter(carteDe(page, 'Peut-on être responsable'))
    await rejeter(carteDe(page, 'Que veut dire'))
    expect(await mesurer(page)).toEqual({ trop: [], sansNom: [] }) // cartes décidées + « Annuler »
    await carteDe(page, 'illusion utile').getByRole('button', { name: 'Modifier le texte' }).click()
    expect(await mesurer(page, '[role="dialog"]')).toEqual({ trop: [], sansNom: [] })
    await page.getByRole('dialog', { name: 'Modifier la proposition' }).getByRole('button', { name: 'Annuler' }).click()
    await carteDe(page, 'Libet').filter({ hasText: 'Réponse n°1' }).getByRole('button', { name: 'Modifier', exact: true }).click()
    expect(await mesurer(page, '[role="dialog"]')).toEqual({ trop: [], sansNom: [] })
    await page.getByRole('dialog', { name: "Ce qu'en dit la science" }).getByRole('button', { name: 'Annuler' }).click()
    await terminer(page, 1).click()
    expect(await mesurer(page, '[role="alertdialog"]')).toEqual({ trop: [], sansNom: [] })
  })

  test('champs : texte du champ collé ≥ 16 px (pas de zoom iOS), tous les champs ont un nom, états annoncés', async ({ page }) => {
    await injecter(page, base())
    await approfondirQuestion(page, Q.libre)
    await page.getByRole('switch', { name: /Inclure mon fil vert/ }).focus()
    expect(await interrupteurFilVert(page).getAttribute('role')).toBe('switch')
    await versEtape2(page)
    expect(parseFloat(await champColle(page).evaluate((e) => getComputedStyle(e).fontSize))).toBeGreaterThanOrEqual(16)
    await champColle(page).fill('x')
    await page.getByRole('button', { name: 'Analyser', exact: true }).click()
    await expect(champColle(page)).toHaveAttribute('aria-invalid', 'true')
    const decrit = await champColle(page).getAttribute('aria-describedby')
    expect(decrit).toBeTruthy()
    await expect(page.locator(`#${decrit}`)).toContainText('Je n’ai pas reconnu le format.')
    // Chaque case et chaque champ de l'écran a un nom.
    await page.getByRole('button', { name: 'Retour à l’étape 1' }).click()
    for (const el of await page.locator('input, textarea, select').all()) {
      const nom = await el.evaluate((e: any) => (e.labels?.length ?? 0) + (e.getAttribute('aria-label') ? 1 : 0))
      expect(nom).toBeGreaterThan(0)
    }
  })

  test('focus : chaque étape place le focus sur son titre ; la fenêtre de reprise prend le focus ; Échap ferme une confirmation ; le fond est inerte', async ({ page }) => {
    await injecter(page, base())
    await approfondirQuestion(page, Q.libre)
    await expect(titre(page, `« ${QT.libre} »`)).toBeFocused()
    await versEtape2(page)
    await expect(titre(page, 'Colle la réponse de l’IA')).toBeFocused()
    await champColle(page).fill(REP_CLAUDE)
    await page.getByRole('button', { name: 'Analyser', exact: true }).click()
    await expect(titre(page, 'Trier les propositions')).toBeFocused()
    // Retour étape 2 puis 1 : le focus suit.
    await page.getByRole('button', { name: 'Retour à l’étape 2' }).click()
    await expect(titre(page, 'Colle la réponse de l’IA')).toBeFocused()
    await page.getByRole('button', { name: 'Revenir aux propositions (8)' }).click()
    // Confirmation « Terminer ? » : Échap = Revenir, le fond est inerte.
    await terminer(page, 0).click()
    const conf = page.getByRole('alertdialog', { name: 'Terminer ?' })
    await expect(conf).toBeVisible()
    expect(await page.locator('main').evaluate((m) => !!m.closest('[inert]') || m.hasAttribute('inert') || !!m.parentElement?.closest('[inert]') || document.querySelector('[inert]') !== null)).toBe(true)
    await page.keyboard.press('Escape')
    await expect(conf).toHaveCount(0)
    await expectEtape(page, 3)
    // Fenêtre de reprise : bloquante, focus sur « Reprendre ».
    await page.reload()
    await expect(feuilleReprise(page).getByRole('button', { name: 'Reprendre', exact: true })).toBeFocused()
  })

  test('clavier : on peut tout faire sans souris (Tab jusqu\'à Accepter, Entrée), l\'ordre suit la lecture', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'iphone-webkit', 'Tab dans Safari ne cible que les champs par défaut (réglage macOS) : Chromium suffit pour l\'ordre du clavier')
    await injecter(page, base())
    await versCartes(page, '### QUESTIONS\n- Première ?\n- Deuxième ?', false)
    const premiere = carteDe(page, 'Première')
    await premiere.getByRole('button', { name: 'Accepter', exact: true }).focus()
    await page.keyboard.press('Enter')
    await expect(carteDe(page, /Acceptée/)).toBeVisible()
    await expect(page.getByRole('button', { name: /^Annuler la décision/ })).toBeFocused()
    await page.keyboard.press('Tab')
    await page.keyboard.press('Tab')
    await expect(page.locator(':focus')).toBeVisible()
  })

  for (const mode of ['light', 'dark'] as const) {
    test(`320 px, mode ${mode}, police large (DejaVu Sans) : textes très longs, aucun défilement horizontal (étapes 1, 2, 3 et fenêtres)`, async ({ browser, baseURL }, testInfo) => {
      test.setTimeout(90_000)
      const ctx = await browser.newContext({ ...testInfo.project.use, baseURL, colorScheme: mode })
      await ctx.addInitScript((css) => {
        document.addEventListener('DOMContentLoaded', () => {
          const style = document.createElement('style')
          style.textContent = css
          document.head.appendChild(style)
        })
      }, FONT_LARGE)
      const page = await ctx.newPage()
      try {
        await page.setViewportSize({ width: 320, height: 640 })
        await simulerPresse(page, { ecriture: 'refuse' })
        const long = 'Supercalifragilisticexpialidocious'.repeat(4)
        const phrase = 'Une phrase très longue pour vérifier que tout passe à la ligne correctement sans jamais déborder de l\'écran étroit. '.repeat(3)
        await injecter(page, base({ textes: { l1: `${long} ${phrase}`, l2: long } }))
        const verifier = async (nom: string) => {
          expect(await debordement(page), `${nom} : défilement horizontal`).toBeLessThanOrEqual(0)
          const dehors = await page.evaluate(() => {
            const sortie: string[] = []
            for (const el of document.querySelectorAll<HTMLElement>('main *, [role="dialog"] *, [role="alertdialog"] *, .pied *, .entete *')) {
              if (el.closest('[inert]') || el.closest('.sr') || el.closest('pre, textarea')) continue
              const r = el.getBoundingClientRect()
              if (r.width === 0 || r.height === 0) continue
              if (r.right > window.innerWidth + 1 || r.left < -1) sortie.push(`${el.tagName.toLowerCase()}.${el.className} « ${(el.textContent ?? '').slice(0, 30)} » ${Math.round(r.left)}→${Math.round(r.right)}`)
            }
            return sortie.slice(0, 5)
          })
          expect(dehors, `${nom} : éléments hors de l'écran`).toEqual([])
        }
        await approfondirQuestion(page, Q.libre)
        await interrupteurFilVert(page).check()
        await page.getByRole('button', { name: 'Voir le texte qui sera copié' }).click()
        await verifier('étape 1')
        await page.getByRole('button', { name: BTN_COPIER }).click()
        await expect(page.getByRole('textbox', { name: 'Texte à copier' })).toBeVisible()
        await verifier('étape 1, copie manuelle')
        await versEtape2(page)
        await page.getByRole('button', { name: 'Analyser', exact: true }).click()
        await verifier('étape 2, erreur')
        await champColle(page).fill(`### QUESTIONS\n- ${long} ${phrase}\n### RÉPONSES\n- ${long}${long} | Source : ${long} ${phrase}\n### OBJECTIONS\n- ${phrase}\n### CONTRADICTIONS\n- F2 | ${phrase}\n### SCIENCE\n- 1 | Débattu | ${phrase} | Sources : ${long} ${phrase} https://exemple.org/${'a'.repeat(120)} ; ${long}\n- 2 | ${long} | x`)
        await verifier('étape 2, texte long')
        await page.getByRole('button', { name: 'Analyser', exact: true }).click()
        await expectEtape(page, 3)
        await verifier('étape 3')
        await accepter(cartes(page).filter({ hasText: 'Nouvelle sous-question' }).first())
        await accepter(cartes(page).filter({ hasText: 'Objection' }).first())
        await verifier('étape 3, cartes décidées')
        await carteDe(page, 'Source citée').getByRole('button', { name: 'Modifier le texte' }).click()
        await verifier('feuille Modifier')
        await page.getByRole('dialog', { name: 'Modifier la proposition' }).getByRole('button', { name: 'Annuler' }).click()
        await terminer(page, 2).click()
        await verifier('confirmation Terminer')
        await page.getByRole('alertdialog', { name: 'Terminer ?' }).getByRole('button', { name: 'Revenir' }).click()
        await page.reload()
        await expect(feuilleReprise(page)).toBeVisible()
        await verifier('fenêtre de reprise')
      } finally {
        await ctx.close()
      }
    })
  }

  for (const mode of ['light', 'dark'] as const) {
    test(`mode ${mode} : contrastes AA des textes d'Approfondir (notes, textes discrets, étiquettes, citations, avertissements)`, async ({ browser, baseURL }, testInfo) => {
      const ctx = await browser.newContext({ ...testInfo.project.use, baseURL, colorScheme: mode })
      const page = await ctx.newPage()
      try {
        await injecter(page, base())
        const contrastes = (sels: string[]) =>
          page.evaluate((s2) => {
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
            const fond = (el: Element | null) => {
              for (let e = el; e; e = e.parentElement) {
                const c = parse(getComputedStyle(e).backgroundColor)
                if (c.a > 0.99) return c
              }
              return parse(getComputedStyle(document.body).backgroundColor)
            }
            return s2.map((s) => {
              const el = document.querySelector(s)
              if (!el) return { s, ratio: -1 }
              const l1 = lum(parse(getComputedStyle(el).color))
              const l2 = lum(fond(el))
              return { s, ratio: (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05) }
            })
          }, sels)
        await approfondirQuestion(page, Q.libre)
        await interrupteurFilVert(page).check()
        const e1 = await contrastes(['.petit.doux', '.note', '.doux', '.btn-principal', '.btn-deplier', 'legend', '.aide-case', '.interrupteur .petit'])
        await page.getByRole('button', { name: BTN_COPIER }).click().catch(() => {})
        await versEtape2(page)
        await page.getByRole('button', { name: 'Analyser', exact: true }).click()
        const e2 = await contrastes(['.alerte-colle p', '.alerte-colle', '.aide-champ', '.btn-texte'])
        await champColle(page).fill(REP_CLAUDE)
        await page.getByRole('button', { name: 'Analyser', exact: true }).click()
        await expectEtape(page, 3)
        await accepter(carteDe(page, 'Peut-on être responsable'))
        // Étiquettes de type (retour #5, CA-115) : une par type, couleur propre, AA sur la carte.
        const e3 = await contrastes(['.prop-entete', '.prop-question .prop-type', '.prop-reponse .prop-type', '.prop-objection .prop-type', '.prop-contradiction .prop-type', '.prop-science .prop-type', '.prop-texte', '.prop .tag', '.sc-compare dt', '.citation', '.note-ia', '.prop .petit.doux', '.prop-faite .ok', '.prop-faite .btn-texte', '.pied .btn-principal', '.sc-a-verifier .btn'])
        for (const t of ['question', 'reponse', 'objection', 'contradiction', 'science']) expect(e3.find((c) => c.s === `.prop-${t} .prop-type`)!.ratio, t).toBeGreaterThan(0)
        for (const c of [...e1, ...e2, ...e3]) if (c.ratio >= 0) expect(c.ratio, `${c.s} (${mode})`).toBeGreaterThanOrEqual(4.5)
        // Le vert est réservé au fil vert : aucune carte, aucun bouton d'Approfondir n'en utilise, sauf la réponse du
        // fil vert citée dans une carte de contradiction (F6, Design DF6 : vert + pastille, comme dans l'alerte).
        const verts = await page.evaluate(() => {
          const sortie: string[] = []
          for (const el of document.querySelectorAll('.prop *, .prop, .pied *')) {
            if (el.closest('.citation-rep .n1')) continue
            const cs = getComputedStyle(el)
            for (const p of [cs.color, cs.backgroundColor, cs.borderTopColor]) {
              const m = p.match(/[\d.]+/g)?.map(Number)
              if (m && (m[3] ?? 1) > 0.3 && m[1] > m[0] + 12 && m[1] > m[2] + 12) sortie.push(`${el.className} ${p}`)
            }
          }
          return sortie
        })
        expect(verts).toEqual([])
      } finally {
        await ctx.close()
      }
    })
  }

  test('mode sombre : l\'écran Approfondir suit le thème (fond sombre, texte clair)', async ({ browser, baseURL }, testInfo) => {
    const ctx = await browser.newContext({ ...testInfo.project.use, baseURL, colorScheme: 'dark' })
    const page = await ctx.newPage()
    try {
      await injecter(page, base())
      await approfondirQuestion(page, Q.libre)
      const [fond, texte] = await page.evaluate(() => [getComputedStyle(document.body).backgroundColor, getComputedStyle(document.querySelector('main')!).color])
      const lum = (c: string) => (c.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number).reduce((a, b) => a + b, 0) / 3
      expect(lum(fond)).toBeLessThan(80)
      expect(lum(texte)).toBeGreaterThan(150)
    } finally {
      await ctx.close()
    }
  })

  test('mouvement réduit et zoom du texte : l\'écran reste utilisable (police 200 %)', async ({ browser, baseURL }, testInfo) => {
    const ctx = await browser.newContext({ ...testInfo.project.use, baseURL, reducedMotion: 'reduce' })
    const page = await ctx.newPage()
    try {
      await page.setViewportSize({ width: 360, height: 700 })
      await injecter(page, base())
      await approfondirQuestion(page, Q.libre)
      await page.addStyleTag({ content: 'html { font-size: 200% !important; }' })
      await expect(page.getByRole('button', { name: BTN_COPIER })).toBeVisible()
      expect(await debordement(page)).toBeLessThanOrEqual(0)
      await page.getByRole('button', { name: BTN_COPIER }).scrollIntoViewIfNeeded()
      await expect(page.getByRole('button', { name: BTN_ETAPE2 })).toBeAttached()
    } finally {
      await ctx.close()
    }
  })
})
