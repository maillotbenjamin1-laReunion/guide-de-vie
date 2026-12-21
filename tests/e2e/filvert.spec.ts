import { expect, test, type Browser, type Page } from '@playwright/test'

/**
 * Tests d'acceptation de l'étape 8 : le fil vert (CA-31 à CA-34, bilan CA-35, états vides, accessibilité CA-54).
 * Chaque test a un contexte neuf, donc une base IndexedDB vide (et un seed tout neuf).
 * Les arbres de test sont injectés directement dans IndexedDB (après le seed) puis la page est rechargée ;
 * les changements « en direct » (classement, nouvelle réponse) passent par l'interface.
 */

const JSNP = 'Je ne sais pas encore'
const T = '2026-12-10T10:00:00.000Z'
const SESSION_REPLIS = 'guide-de-vie:fil-vert-replis'

type Fiches = Record<string, Array<Record<string, unknown>>>

/* ------------------------------------------------------------------ données */

// Grandes questions du seed, dans l'ordre de l'Accueil.
const GQ = {
  vie: "Qu'est-ce que la vie ?",
  machine: "L'être humain n'est-il qu'une machine biologique ?",
  conscience: "Qu'est-ce que la conscience ?",
  libre: 'Avons-nous un libre arbitre ?',
  univers: "D'où vient l'univers ?",
  hasard: 'Le hasard existe-t-il ?',
  vrai: "Comment sait-on qu'une chose est vraie ?",
  bienVivre: 'Comment bien vivre ?',
  bonheur: "Qu'est-ce que le bonheur ?",
  autres: 'Comment bien vivre avec les autres ?',
  corps: 'Comment prendre soin de son corps et de sa santé ?',
  societe: 'Comment fonctionne la société ?',
  sens: 'La vie a-t-elle un sens ?',
  mort: 'Que penser de la mort ?',
}
const ORDRE_GQ = Object.values(GQ)

interface Def {
  /** Nouvelles questions : id → texte. */
  questions?: Record<string, string>
  /** Réponses : id → [question, texte]. */
  reponses: Record<string, [string, string]>
  /** Rattachements : [parent (« racine » ou id de réponse), question, ordre]. */
  rattachements?: Array<[string, string, number]>
  /** Classement par question (ids de réponses et '?') ; par défaut : les réponses dans l'ordre, puis '?'. */
  classements?: Record<string, string[]>
}

/** Fiches IndexedDB d'une description compacte. */
function fiches(d: Def): Fiches {
  const f: Fiches = { questions: [], rattachements: [], reponses: [], reponseVersions: [], classementVersions: [] }
  for (const [id, texte] of Object.entries(d.questions ?? {})) f.questions.push({ id, texte, creeLe: T, modifieLe: T })
  for (const [id, [questionId, texte]] of Object.entries(d.reponses)) {
    f.reponses.push({ id, questionId, creeLe: T, modifieLe: T })
    f.reponseVersions.push({ id: `v-${id}`, reponseId: id, texte, pourquoi: '', creeLe: T })
  }
  for (const [parentId, questionId, ordre] of d.rattachements ?? [])
    f.rattachements.push({ id: `${parentId}>${questionId}`, questionId, parentId, ordre, creeLe: T, modifieLe: T })
  const parQuestion = new Map<string, string[]>()
  for (const [id, [q]] of Object.entries(d.reponses)) parQuestion.set(q, [...(parQuestion.get(q) ?? []), id])
  for (const [q, ids] of parQuestion) {
    const ordre = d.classements?.[q] ?? [...ids, '?']
    f.classementVersions.push({ id: `c-${q}`, questionId: q, ordre, ecartees: [], creeLe: '2026-12-10T10:00:01.000Z' })
  }
  return f
}

/**
 * Arbre de référence (grandes questions du seed, 14) :
 * - vie > « Rép Vie » > [Sous A1 > « Rép A1 » > B1 > C1 > D1 (4 niveaux sous Sous A1), Sous A2 (sans réponse), le hasard (pont)]
 * - machine : n°1 « Rép Machine 1 » ; « Rép Machine 2 » (non retenue) porte la sous-question « Branche non retenue »
 * - conscience : « ? » en tête ; sa réponse « Rép Conscience » porte « Sous cachée »
 * - libre arbitre et univers rangent tous deux « Question pont » (développée sous libre arbitre, renvoi sous univers)
 * - vrai > « Boucle Y » > vrai (boucle) ; bonheur > bonheur (boucle sur soi)
 * Bilan : 21 questions dans le fil vert, 13 réponses, 1 « je ne sais pas » (conscience), 7 pas encore répondues.
 */
const ARBRE: Def = {
  questions: {
    qa1: 'Sous A1',
    qa2: 'Sous A2',
    qb1: 'Niveau 3 B1',
    qc1: 'Niveau 4 C1',
    qd1: 'Niveau 5 D1',
    qe: 'Branche non retenue',
    qf: 'Sous cachée',
    qp: 'Question pont',
    qy: 'Boucle Y',
  },
  reponses: {
    rv1: ['seed-vie', 'Rép Vie'],
    ra1: ['qa1', 'Rép A1'],
    rb1: ['qb1', 'Rép B1'],
    rc1: ['qc1', 'Rép C1'],
    rd1: ['qd1', 'Rép D1'],
    rm1: ['seed-machine', 'Rép Machine 1'],
    rm2: ['seed-machine', 'Rép Machine 2'],
    re1: ['qe', 'Rép branche non retenue'],
    rcons: ['seed-conscience', 'Rép Conscience'],
    rf1: ['qf', 'Rép cachée'],
    rl1: ['seed-libre-arbitre', 'Rép Libre'],
    rp1: ['qp', 'Rép Pont'],
    ru1: ['seed-univers', 'Rép Univers'],
    rh1: ['seed-hasard', 'Rép Hasard'],
    rvr: ['seed-vrai', 'Rép Vrai'],
    ry1: ['qy', 'Rép Y'],
    rbo: ['seed-bonheur', 'Rép Bonheur'],
  },
  rattachements: [
    ['rv1', 'qa1', 0],
    ['rv1', 'qa2', 1],
    ['rv1', 'seed-hasard', 2],
    ['ra1', 'qb1', 0],
    ['rb1', 'qc1', 0],
    ['rc1', 'qd1', 0],
    ['rm2', 'qe', 0],
    ['rcons', 'qf', 0],
    ['rl1', 'qp', 0],
    ['ru1', 'qp', 0],
    ['rvr', 'qy', 0],
    ['ry1', 'seed-vrai', 0],
    ['rbo', 'seed-bonheur', 0],
  ],
  classements: {
    'seed-machine': ['rm1', '?', 'rm2'],
    'seed-conscience': ['?', 'rcons'],
  },
}

const RENVOI_RACINE = 'déjà développée sous tes grandes questions'

/**
 * Plan attendu de l'arbre de référence, au chargement (tout déplié, 2 niveaux). Les questions encore ouvertes
 * (n°1 = « ? ») n'y sont pas : elles sont dans « Encore ouvertes (N) » (décision de B, CA-32).
 */
const PLAN_ARBRE = [
  `0:${GQ.vie} => Rép Vie`,
  '1:Sous A1 => Rép A1',
  '2:… 3 questions plus loin',
  `1:↔ ${GQ.hasard} [${RENVOI_RACINE}]`,
  `0:${GQ.machine} => Rép Machine 1`,
  `0:${GQ.libre} => Rép Libre`,
  '1:Question pont => Rép Pont',
  `0:${GQ.univers} => Rép Univers`,
  `1:↔ Question pont [déjà développée sous « ${GQ.libre} »]`,
  `0:${GQ.hasard} => Rép Hasard`,
  `0:${GQ.vrai} => Rép Vrai`,
  '1:Boucle Y => Rép Y',
  '2:… 1 question plus loin',
  `0:${GQ.bonheur} => Rép Bonheur`,
  `1:↔ ${GQ.bonheur} [${RENVOI_RACINE}]`,
]

/** « Encore ouvertes » de l'arbre de référence, dans l'ordre du parcours (8 = 1 « je ne sais pas » + 7 pas encore répondues). */
const OUVERTES_ARBRE = ['Sous A2', GQ.conscience, GQ.bienVivre, GQ.autres, GQ.corps, GQ.societe, GQ.sens, GQ.mort]

/* ------------------------------------------------------------------ outils */

const nav = (page: Page) => page.getByRole('navigation', { name: 'Navigation principale' })
const titre = (page: Page, texte: string | RegExp) => page.getByRole('heading', { level: 1, name: texte, exact: typeof texte === 'string' })
const arbreEl = (page: Page) => page.locator('ul.fv-arbre').first()
/** Espaces typographiques de l'affichage (fines, insécables) ramenées à des espaces. */
const sp = (t: string) => t.replace(/[\u00A0\u202F]/g, ' ')
/** Texte → motif d'expression régulière, espaces typographiques tolérées. */
const motif = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s')
const arianeDe = async (page: Page) => (await page.getByRole('navigation', { name: "Fil d'Ariane" }).locator('li').allInnerTexts()).map(sp)
/** Ligne (`li`) d'une question développée ; son titre ouvre la question, son chevron (s'il y en a un) plie/déplie. */
const ligneQ = (page: Page, texte: string) => page.locator('li').filter({ has: page.locator(':scope > .fv-ligne > button.fv-q', { hasText: texte }) }).first()
const chevron = (page: Page, texte: string) => ligneQ(page, texte).locator(':scope > .fv-ligne > button.fv-chevron')
const boutonOuvertes = (page: Page) => page.getByRole('button', { name: /^Encore ouvertes \(\d+\)$/ })

/** Questions de « Encore ouvertes (N) » (dépliée au besoin) ; [] si la section est absente. */
async function ouvertes(page: Page): Promise<string[]> {
  const b = boutonOuvertes(page)
  if ((await b.count()) === 0) return []
  if ((await b.getAttribute('aria-expanded')) === 'false') await b.click()
  await expect(page.locator('.fv-ouvertes ul')).toBeVisible()
  return (await page.locator('.fv-ouvertes .lq').allInnerTexts()).map(sp)
}

/** Ouvre une question depuis « Encore ouvertes ». */
async function ouvrirOuverte(page: Page, texte: string) {
  await ouvertes(page)
  await page.locator('.fv-ouvertes button.ligne-lien').filter({ has: page.locator('.lq', { hasText: new RegExp(`^${motif(texte)}$`) }) }).click()
  await expect(titre(page, texte)).toBeVisible()
}

async function attendreAccueil(page: Page) {
  await expect(page.getByRole('region', { name: 'Mes grandes questions' })).toBeVisible()
}

/** Premier démarrage (seed écrit), puis écriture de fiches, puis ouverture de `route`. */
async function injecter(page: Page, f: Fiches, route = '/#/filvert') {
  await page.goto('/')
  await attendreAccueil(page)
  await page.evaluate(
    (fiches) =>
      new Promise<void>((resoudre, rejeter) => {
        const r = indexedDB.open('guide-de-vie')
        r.onerror = () => rejeter(r.error)
        r.onsuccess = () => {
          const base = r.result
          const noms = Object.keys(fiches).filter((n) => fiches[n].length)
          const t = base.transaction(noms, 'readwrite')
          for (const nom of noms) for (const fiche of fiches[nom]) t.objectStore(nom).put(fiche)
          t.oncomplete = () => {
            base.close()
            resoudre()
          }
          t.onerror = () => rejeter(t.error)
        }
      }),
    f,
  )
  await page.goto(route)
  await page.reload()
  await expect(page.locator('main')).toBeVisible()
}

async function ouvrirFilVert(page: Page) {
  await page.goto('/')
  await attendreAccueil(page)
  await nav(page).getByRole('button', { name: 'Fil vert' }).click()
  await expect(titre(page, 'Fil vert')).toBeVisible()
}

async function dump(page: Page): Promise<Record<string, Array<Record<string, any>>>> {
  return page.evaluate(
    () =>
      new Promise<Record<string, Array<Record<string, any>>>>((resoudre, rejeter) => {
        const r = indexedDB.open('guide-de-vie')
        r.onerror = () => rejeter(r.error)
        r.onsuccess = () => {
          const base = r.result
          const noms = [...base.objectStoreNames]
          const sortie: Record<string, Array<Record<string, any>>> = {}
          let reste = noms.length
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

/**
 * Lit l'arbre affiché sous forme de lignes `profondeur:question => réponse` (« ? » pour Je ne sais pas encore),
 * `profondeur:↔ question [renvoi]` et `profondeur:… N questions plus loin`. Les textes réservés aux lecteurs
 * d'écran (`.sr`) et les décorations (`aria-hidden`) sont retirés.
 */
async function plan(page: Page): Promise<string[]> {
  return arbreEl(page).evaluate((racine) => {
    const out: string[] = []
    const net = (el: Element | null) => {
      if (!el) return ''
      const c = el.cloneNode(true) as HTMLElement
      c.querySelectorAll('.sr, [aria-hidden="true"]').forEach((e) => e.remove())
      return (c.textContent ?? '').replace(/\s+/g, ' ').trim()
    }
    const marche = (ul: Element, d: number) => {
      for (const li of Array.from(ul.children)) {
        const renvoi = li.querySelector(':scope > button.fv-renvoi')
        if (renvoi) {
          out.push(`${d}:↔ ${net(renvoi.querySelector('.fv-renvoi-q'))} [${net(renvoi.querySelector('.fv-vu'))}]`)
          continue
        }
        const q = li.querySelector(':scope > .fv-ligne > button.fv-q')
        const r = li.querySelector(':scope > button.fv-r')
        if (q) out.push(`${d}:${net(q)} => ${r?.classList.contains('jsnp') ? '?' : net(r)}`)
        const loin = li.querySelector(':scope > button.fv-loin')
        if (loin) out.push(`${d + 1}:… ${net(loin)}`)
        const enfants = li.querySelector(':scope > ul.fv-enfants')
        if (enfants) marche(enfants, d + 1)
      }
    }
    marche(racine, 0)
    return out
  })
}

const boutonQ = (page: Page, texte: string) => page.locator('button.fv-q').filter({ hasText: new RegExp(`^${motif(texte)}\\s*(↔)?`) }).first()
const boutonR = (page: Page, texte: string) => page.locator('button.fv-r').filter({ hasText: texte }).first()
const bilanEl = (page: Page) => page.locator('.fv-bilan')
const retour = (page: Page) => page.getByRole('button', { name: /^Retour/ })

async function debordement(page: Page) {
  return page.evaluate(() => {
    const el = document.documentElement
    return Math.max(el.scrollWidth, document.body.scrollWidth) - window.innerWidth
  })
}

async function troPetits(page: Page) {
  return page.evaluate(() => {
    const out: string[] = []
    for (const el of document.querySelectorAll<HTMLElement>('button, a[href], input, textarea, select, summary, [role="button"]')) {
      if (el.closest('[inert]')) continue
      const r = el.getBoundingClientRect()
      if (r.width === 0 || r.height === 0) continue
      if (r.width < 43.5 || r.height < 43.5)
        out.push(`${el.tagName.toLowerCase()} « ${(el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 40)} » ${Math.round(r.width)}x${Math.round(r.height)}`)
    }
    return out
  })
}

async function sansNom(page: Page) {
  return page.evaluate(() => {
    const out: string[] = []
    for (const el of document.querySelectorAll<HTMLElement>('button, input, textarea, select, [role="button"]')) {
      if (el.closest('[inert]')) continue
      const r = el.getBoundingClientRect()
      if (r.width === 0 || r.height === 0) continue
      const lab = (el.getAttribute('aria-label') ?? '').trim()
      const ref = el.getAttribute('aria-labelledby')?.split(' ').map((i) => document.getElementById(i)?.textContent ?? '').join('').trim()
      const txt = (el.textContent ?? '').replace(/\s+/g, ' ').trim()
      if (!lab && !ref && !txt) out.push(el.outerHTML.slice(0, 100))
    }
    return out
  })
}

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

/* ------------------------------------------------------------------ CA-31 : plan, ordre, n°1 seulement */

test.describe('Le plan du fil vert (CA-31, CA-32)', () => {
  test('arbre de référence : seulement les n°1, 2 niveaux, « ? » en tête, ordre de l\'Accueil, renvois et « plus loin »', async ({ page }) => {
    await injecter(page, fiches(ARBRE))
    await expect(boutonQ(page, GQ.vie)).toBeVisible()
    expect(await plan(page)).toEqual(PLAN_ARBRE)
    expect(await ouvertes(page)).toEqual(OUVERTES_ARBRE)
    // Aucune réponse non n°1 ni branche non retenue n'est affichée, aucun niveau 3+ (affiché seulement dans une branche).
    for (const absent of ['Rép Machine 2', 'Branche non retenue', 'Rép branche non retenue', 'Sous cachée', 'Rép cachée', 'Niveau 3 B1', 'Rép B1', 'Niveau 4 C1', 'Rép Conscience'])
      await expect(arbreEl(page).getByText(absent, { exact: true }), absent).toHaveCount(0)
  })

  test('les grandes questions suivent l\'ordre de l\'Accueil (et celui-ci change quand on réordonne)', async ({ page }) => {
    await injecter(page, fiches(ARBRE), '/#/')
    await attendreAccueil(page)
    const accueil = (await page.locator('.liste-gq .lq').allInnerTexts()).map(sp)
    expect(accueil).toEqual(ORDRE_GQ)
    await nav(page).getByRole('button', { name: 'Fil vert' }).click()
    await expect(titre(page, 'Fil vert')).toBeVisible()
    const racines = (await plan(page)).filter((l) => l.startsWith('0:')).map((l) => l.slice(2).split(' => ')[0])
    // Les grandes questions encore ouvertes sont dans « Encore ouvertes », dans le même ordre.
    expect(racines).toEqual(accueil.filter((q) => !OUVERTES_ARBRE.includes(q)))
    expect((await ouvertes(page)).filter((q) => ORDRE_GQ.includes(q))).toEqual(accueil.filter((q) => OUVERTES_ARBRE.includes(q)))
  })

  test('« ? » en tête : hors de l\'arbre, dans « Encore ouvertes » (repliée, avec l\'endroit), sans ses sous-questions', async ({ page }) => {
    await injecter(page, fiches(ARBRE))
    await expect(boutonQ(page, GQ.conscience)).toHaveCount(0)
    await expect(arbreEl(page).getByText(JSNP)).toHaveCount(0)
    await expect(boutonOuvertes(page)).toHaveAttribute('aria-expanded', 'false')
    await expect(boutonOuvertes(page)).toHaveText(/Encore ouvertes \(8\)/)
    expect(await ouvertes(page)).toContain(GQ.conscience)
    // Phrase d'introduction validée par B (étape T1).
    await expect(page.locator('.fv-ouvertes')).toContainText('Pas encore de réponse n°1 : à creuser quand tu voudras.')
    const ligne = page.locator('.fv-ouvertes li').filter({ hasText: GQ.conscience })
    await expect(ligne).toContainText('Grande question')
    await expect(page.locator('.fv-ouvertes li').filter({ hasText: 'Sous A2' })).toContainText(`Sous « ${GQ.vie} »`)
    // La branche s'arrête là : « Sous cachée » (sous une réponse qui n'est pas la n°1) n'apparaît nulle part.
    await expect(page.getByText('Sous cachée')).toHaveCount(0)
  })

  test('une branche non retenue est absente ; la rendre n°1 la fait apparaître, immédiatement', async ({ page }) => {
    await injecter(page, fiches(ARBRE))
    await expect(arbreEl(page).getByText('Branche non retenue')).toHaveCount(0)
    // Ouvrir la question depuis le fil vert (feuille : le titre ouvre la question).
    await boutonQ(page, GQ.machine).click()
    await expect(titre(page, GQ.machine)).toBeVisible()
    await page.getByRole('button', { name: 'Réordonner', exact: true }).click()
    const feuille = page.getByRole('dialog', { name: 'Réordonner' })
    await expect(feuille).toBeVisible()
    await feuille.getByRole('button', { name: 'Monter « Rép Machine 2 »' }).click()
    await feuille.getByRole('button', { name: 'Monter « Rép Machine 2 »' }).click()
    await feuille.getByRole('button', { name: 'Terminé' }).click()
    await page.getByRole('dialog', { name: 'Tu as changé ton classement' }).getByRole('button', { name: 'Passer' }).click()
    await expect(feuille).toHaveCount(0)
    // Retour au fil vert : la mise à jour est immédiate, sans rechargement.
    await retour(page).click()
    await expect(titre(page, 'Fil vert')).toBeVisible()
    const p = await plan(page)
    expect(p).toContain(`0:${GQ.machine} => Rép Machine 2`)
    expect(p).toContain('1:Branche non retenue => Rép branche non retenue')
    expect(p).not.toContain(`0:${GQ.machine} => Rép Machine 1`)
    await expect(bilanEl(page)).toContainText('14 réponses · 1 « je ne sais pas » · 7 pas encore répondues')
    // Et inversement : « Je ne sais pas encore » en tête retire la branche.
    // On ouvre la question par son URL.
    await page.goto('/#/q/seed-machine')
    await expect(titre(page, GQ.machine)).toBeVisible()
    await page.getByRole('button', { name: 'Réordonner', exact: true }).click()
    await expect(feuille).toBeVisible()
    await feuille.getByRole('button', { name: `Monter « ${JSNP} »` }).click()
    await feuille.getByRole('button', { name: `Monter « ${JSNP} »` }).click()
    await feuille.getByRole('button', { name: 'Terminé' }).click()
    await page.getByRole('dialog', { name: 'Tu as changé ton classement' }).getByRole('button', { name: 'Passer' }).click()
    await expect(feuille).toHaveCount(0)
    await nav(page).getByRole('button', { name: 'Fil vert' }).click()
    await expect(titre(page, 'Fil vert')).toBeVisible()
    const p2 = await plan(page)
    expect(p2.some((l) => l.includes(GQ.machine))).toBe(false)
    expect(await ouvertes(page)).toContain(GQ.machine)
    expect(p2.some((l) => l.includes('Branche non retenue'))).toBe(false)
    await expect(bilanEl(page)).toContainText('12 réponses · 2 « je ne sais pas » · 7 pas encore répondues')
  })

  test('une première réponse écrite en n°1 depuis le fil vert apparaît au retour ; le bilan suit', async ({ page }) => {
    await ouvrirFilVert(page)
    await expect(bilanEl(page)).toContainText('0 réponse · 14 pas encore répondues')
    // Aucune réponse : tout est dans « Encore ouvertes », pas d'arbre.
    await expect(page.locator('ul.fv-arbre')).toHaveCount(0)
    await ouvrirOuverte(page, GQ.bienVivre)
    await page.getByRole('button', { name: /Écrire ta première réponse|Ajouter une réponse/ }).click()
    const d = page.getByRole('dialog', { name: 'Nouvelle réponse' })
    await d.getByRole('textbox', { name: 'Réponse', exact: true }).fill('Avec calme')
    await d.getByRole('checkbox', { name: "C'est ma réponse n°1" }).setChecked(true)
    await d.getByRole('button', { name: 'Ajouter', exact: true }).click()
    await expect(d).toHaveCount(0)
    await retour(page).click()
    await expect(titre(page, 'Fil vert')).toBeVisible()
    expect(await plan(page)).toContain(`0:${GQ.bienVivre} => Avec calme`)
    expect(await ouvertes(page)).not.toContain(GQ.bienVivre)
    await expect(bilanEl(page)).toContainText('1 réponse · 13 pas encore répondues')
    await expect(page.getByText('Ton fil vert se remplit quand tu mets une réponse en n°1.')).toHaveCount(0)
  })
})

/* ------------------------------------------------------------------ « plus loin » et branches */

test.describe('Au-delà de 2 niveaux : « N questions plus loin » et les branches (CA-31)', () => {
  test('« 3 questions plus loin » entre dans la branche : fil d\'Ariane, 2 niveaux, puis encore plus loin ; le retour remonte', async ({ page }) => {
    await injecter(page, fiches(ARBRE))
    const loin = page.locator('button.fv-loin').first()
    await expect(loin).toContainText('3 questions plus loin')
    await loin.click()
    await expect(titre(page, 'Fil vert : Sous A1')).toBeAttached()
    expect(await arianeDe(page)).toEqual(['Fil vert', GQ.vie, 'Sous A1'])
    await expect(page.getByRole('navigation', { name: "Fil d'Ariane" }).locator('li').last()).toHaveAttribute('aria-current', 'page')
    expect(await plan(page)).toEqual(['0:Sous A1 => Rép A1', '1:Niveau 3 B1 => Rép B1', '2:Niveau 4 C1 => Rép C1', '3:… 1 question plus loin'])
    await expect(arbreEl(page).getByText('Niveau 5 D1')).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Tout déplier' })).toHaveCount(0) // comme la maquette : pas dans une branche
    // Encore plus loin.
    await page.locator('button.fv-loin').click()
    await expect(titre(page, 'Fil vert : Niveau 4 C1')).toBeAttached()
    // Le fil d'Ariane abrège les chemins longs (« … »), il garde le début et la fin.
    expect(await arianeDe(page)).toEqual(['Fil vert', '…', 'Niveau 3 B1', 'Niveau 4 C1'])
    expect(await plan(page)).toEqual(['0:Niveau 4 C1 => Rép C1', '1:Niveau 5 D1 => Rép D1'])
    // Retour : branche précédente, puis fil vert.
    await retour(page).click()
    expect(await arianeDe(page)).toEqual(['Fil vert', GQ.vie, 'Sous A1'])
    expect(await plan(page)).toHaveLength(4)
    await retour(page).click()
    await expect(titre(page, 'Fil vert')).toBeVisible()
    expect(await plan(page)).toEqual(PLAN_ARBRE)
  })

  test('le singulier : « 1 question plus loin » (et jamais « 1 questions »)', async ({ page }) => {
    await injecter(page, fiches(ARBRE))
    const p = await plan(page)
    expect(p).toContain('2:… 1 question plus loin')
    expect(p.join('\n')).not.toMatch(/\b1 questions/)
  })

  test('le nombre annoncé correspond à ce qu\'on voit en entrant dans la branche', async ({ page }) => {
    await injecter(page, fiches(ARBRE))
    await page.locator('button.fv-loin').first().click()
    await page.locator('button.fv-loin').click() // 1 question plus loin sous C1
    // Dans la branche de C1 : C1 + D1 = 1 question sous C1.
    expect((await plan(page)).length).toBe(2)
    // Dans la branche de Sous A1, B1, C1 et « 1 plus loin » (D1) = 3 questions de plus que Sous A1.
  })

  test('la branche s\'ouvre directement par son lien (rechargement) ; une question hors fil vert propose « Ouvrir la question »', async ({ page }) => {
    await injecter(page, fiches(ARBRE), '/#/filvert/qb1')
    await expect(titre(page, 'Fil vert : Niveau 3 B1')).toBeAttached()
    expect(await arianeDe(page)).toEqual(['Fil vert', GQ.vie, 'Sous A1', 'Niveau 3 B1'])
    expect(await plan(page)).toEqual(['0:Niveau 3 B1 => Rép B1', '1:Niveau 4 C1 => Rép C1', '2:Niveau 5 D1 => Rép D1'])
    // Branche non retenue : message + bouton.
    await page.goto('/#/filvert/qe')
    await expect(page.getByText("n'est plus dans ton fil vert")).toBeVisible()
    await page.getByRole('button', { name: 'Ouvrir la question' }).click()
    await expect(titre(page, 'Branche non retenue')).toBeVisible()
    // Identifiant inconnu : pas de plantage.
    await page.goto('/#/filvert/inconnu-xyz')
    await expect(page.locator('main')).toBeVisible()
    await expect(page.getByText("n'est plus dans ton fil vert")).toHaveCount(0)
    await expect(page.locator('#root')).not.toBeEmpty()
  })
})

/* ------------------------------------------------------------------ CA-33 : questions partagées */

test.describe('Une question partagée n\'est développée qu\'une fois (CA-33)', () => {
  test('« Question pont » : développée sous le libre arbitre (le plus proche, le premier), renvoi cliquable sous l\'univers', async ({ page }) => {
    await injecter(page, fiches(ARBRE))
    await expect(page.locator('button.fv-q').filter({ hasText: 'Question pont' })).toHaveCount(1)
    await expect(page.locator('button.fv-r').filter({ hasText: 'Rép Pont' })).toHaveCount(1)
    const renvoi = page.locator('button.fv-renvoi').filter({ hasText: 'Question pont' })
    await expect(renvoi).toHaveCount(1)
    await expect(renvoi).toContainText(`déjà développée sous « ${GQ.libre} »`)
    // Il est dans la liste de l'univers.
    const univers = ligneQ(page, GQ.univers)
    await expect(univers.locator('button.fv-renvoi')).toHaveCount(1)
    // Un tap entre dans la branche où elle est développée.
    await renvoi.click()
    await expect(titre(page, 'Fil vert : Question pont')).toBeAttached()
    expect(await arianeDe(page)).toEqual(['Fil vert', GQ.libre, 'Question pont'])
    expect(await plan(page)).toEqual(['0:Question pont => Rép Pont'])
  })

  test('une grande question rangée aussi sous une réponse : développée à la racine, renvoi « tes grandes questions » dans la vie', async ({ page }) => {
    await injecter(page, fiches(ARBRE))
    await expect(page.locator('button.fv-r').filter({ hasText: 'Rép Hasard' })).toHaveCount(1)
    await expect(page.locator('button.fv-q').filter({ hasText: GQ.hasard })).toHaveCount(1)
    const renvoi = page.locator('button.fv-renvoi').filter({ hasText: GQ.hasard })
    await expect(renvoi).toContainText(RENVOI_RACINE)
    await renvoi.click()
    await expect(titre(page, `Fil vert : ${GQ.hasard}`)).toBeAttached()
    expect(await plan(page)).toEqual([`0:${GQ.hasard} => Rép Hasard`])
  })

  test('une question rangée à plusieurs endroits porte une marque ↔ lisible (« rangée à plusieurs endroits »)', async ({ page }) => {
    await injecter(page, fiches(ARBRE))
    const q = page.locator('button.fv-q').filter({ hasText: 'Question pont' })
    await expect(q.locator('.sr')).toHaveText(/rangée à plusieurs endroits/)
    await expect(q.locator('[aria-hidden="true"]', { hasText: '↔' })).toHaveCount(1)
  })

  test('la question développée est celle qui est la plus proche des grandes questions, même si elle est plus loin dans l\'ordre', async ({ page }) => {
    // Pont : Z rangée sous « Rép Machine 1 » (niveau 2) ET sous la réponse Rép Y1 d'une sous-question de la vie (niveau 3).
    const def: Def = {
      questions: { qy1: 'Intermédiaire', qz: 'Question Z' },
      reponses: {
        rv1: ['seed-vie', 'Rép Vie'],
        ry1: ['qy1', 'Rép intermédiaire'],
        rm1: ['seed-machine', 'Rép Machine 1'],
        rz: ['qz', 'Rép Z'],
      },
      rattachements: [
        ['rv1', 'qy1', 0],
        ['ry1', 'qz', 0],
        ['rm1', 'qz', 0],
      ],
    }
    await injecter(page, fiches(def))
    // Z est sous la machine (profondeur 1 de ses sous-questions), plus proche que sous la vie > Intermédiaire.
    const p = await plan(page)
    expect(p).toContain('1:Question Z => Rép Z')
    // Sous la vie, Z (renvoi) est derrière « 1 question plus loin » ; on y entre : c'est un renvoi vers la machine.
    expect(p).toContain('2:… 1 question plus loin')
    await page.locator('button.fv-loin').click()
    expect(await plan(page)).toEqual(['0:Intermédiaire => Rép intermédiaire', `1:↔ Question Z [déjà développée sous « ${GQ.machine} »]`])
    await page.goBack()
    expect(p.indexOf('1:Question Z => Rép Z')).toBeGreaterThan(p.findIndex((l) => l.startsWith(`0:${GQ.machine}`)))
    await expect(page.locator('button.fv-r').filter({ hasText: 'Rép Z' })).toHaveCount(1)
  })
})

/* ------------------------------------------------------------------ CA-34 : boucles */

test.describe('Boucles issues d\'une fusion (CA-34)', () => {
  test('la boucle vrai > Boucle Y > vrai : l\'écran s\'affiche, la question déjà vue est un renvoi, dans la branche aussi', async ({ page }) => {
    const erreurs: string[] = []
    page.on('pageerror', (e) => erreurs.push(e.message))
    await injecter(page, fiches(ARBRE))
    const p = await plan(page)
    expect(p).toContain('1:Boucle Y => Rép Y')
    // Boucle Y est au niveau 2 : sa suite est derrière « 1 question plus loin » ; on y entre.
    const li = ligneQ(page, 'Boucle Y')
    await li.locator(':scope > button.fv-loin').click()
    await expect(titre(page, 'Fil vert : Boucle Y')).toBeAttached()
    expect(await plan(page)).toEqual(['0:Boucle Y => Rép Y', `1:↔ ${GQ.vrai} [${RENVOI_RACINE}]`])
    // Le renvoi entre dans la branche de la grande question, sans boucle infinie.
    await page.locator('button.fv-renvoi').click()
    await expect(titre(page, `Fil vert : ${GQ.vrai}`)).toBeAttached()
    expect(await plan(page)).toEqual([`0:${GQ.vrai} => Rép Vrai`, '1:Boucle Y => Rép Y', `2:↔ ${GQ.vrai} [${RENVOI_RACINE}]`])
    expect(erreurs).toEqual([])
  })

  test('une question rangée sous sa propre réponse : un renvoi vers elle-même, pas de plantage', async ({ page }) => {
    await injecter(page, fiches(ARBRE))
    const p = await plan(page)
    expect(p).toContain(`0:${GQ.bonheur} => Rép Bonheur`)
    expect(p).toContain(`1:↔ ${GQ.bonheur} [${RENVOI_RACINE}]`)
    await expect(bilanEl(page)).toBeVisible()
  })

  test('une boucle sans aucune grande question (cycle isolé) n\'est pas dans le fil vert et ne le fait pas planter', async ({ page }) => {
    const def: Def = {
      questions: { qm: 'Cycle M', qn: 'Cycle N' },
      reponses: { rm: ['qm', 'Rép M'], rn: ['qn', 'Rép N'], rv: ['seed-vie', 'Rép Vie'] },
      rattachements: [
        ['rm', 'qn', 0],
        ['rn', 'qm', 0],
      ],
    }
    await injecter(page, fiches(def))
    expect(await plan(page)).toContain(`0:${GQ.vie} => Rép Vie`)
    await expect(page.getByText('Cycle M')).toHaveCount(0)
    await expect(bilanEl(page)).toContainText('1 réponse · 13 pas encore répondues')
  })

  test('boucle entre deux grandes questions (chacune rangée sous la réponse de l\'autre)', async ({ page }) => {
    const def: Def = {
      reponses: { rv: ['seed-vie', 'Rép Vie'], rm: ['seed-machine', 'Rép Machine'] },
      rattachements: [
        ['rv', 'seed-machine', 0],
        ['rm', 'seed-vie', 0],
      ],
    }
    await injecter(page, fiches(def))
    const p = await plan(page)
    expect(p).toContain(`0:${GQ.vie} => Rép Vie`)
    expect(p).toContain(`1:↔ ${GQ.machine} [${RENVOI_RACINE}]`)
    expect(p).toContain(`0:${GQ.machine} => Rép Machine`)
    expect(p).toContain(`1:↔ ${GQ.vie} [${RENVOI_RACINE}]`)
  })
})

/* ------------------------------------------------------------------ déplier / replier */

test.describe('Déplier, replier, tout déplier / tout replier', () => {
  test('une ligne se replie et se déplie (aria-expanded) ; replier masque aussi « plus loin » du niveau 2', async ({ page }) => {
    await injecter(page, fiches(ARBRE))
    const vie = chevron(page, GQ.vie)
    await expect(vie).toHaveAttribute('aria-expanded', 'true')
    await vie.click()
    await expect(vie).toHaveAttribute('aria-expanded', 'false')
    const p = await plan(page)
    expect(p.slice(0, 2)).toEqual([`0:${GQ.vie} => Rép Vie`, `0:${GQ.machine} => Rép Machine 1`])
    await expect(page.getByText('Sous A1')).toHaveCount(0)
    await vie.click()
    await expect(vie).toHaveAttribute('aria-expanded', 'true')
    expect(await plan(page)).toEqual(PLAN_ARBRE)
    // Niveau 2 : replier « Sous A1 » masque son « plus loin ».
    const a1 = chevron(page, 'Sous A1')
    await expect(a1).toHaveAttribute('aria-expanded', 'true')
    await a1.click()
    await expect(a1).toHaveAttribute('aria-expanded', 'false')
    expect(await plan(page)).not.toContain('2:… 3 questions plus loin')
    await a1.click()
    expect(await plan(page)).toContain('2:… 3 questions plus loin')
  })

  test('le titre ouvre toujours la question ; seul un chevron séparé (si elle a des sous-questions) plie et déplie', async ({ page }) => {
    await injecter(page, fiches(ARBRE))
    await expect(chevron(page, GQ.machine)).toHaveCount(0)
    await expect(boutonQ(page, GQ.machine)).not.toHaveAttribute('aria-expanded', /.*/)
    await expect(chevron(page, GQ.vie)).toHaveAttribute('aria-expanded', 'true')
    await expect(chevron(page, GQ.vie)).toHaveAccessibleName(/^Replier «\sQu'est-ce que la vie\s\?\s»$/)
    await expect(boutonQ(page, GQ.vie)).not.toHaveAttribute('aria-expanded', /.*/)
    // Une question qui a des sous-questions s'ouvre aussi par son titre (décision de B).
    await boutonQ(page, GQ.vie).click()
    await expect(titre(page, GQ.vie)).toBeVisible()
    await retour(page).click()
    await boutonQ(page, GQ.machine).click()
    await expect(titre(page, GQ.machine)).toBeVisible()
  })

  test('Tout replier puis Tout déplier ; annonce pour VoiceOver ; une ligne se rouvre ensuite seule', async ({ page }) => {
    await injecter(page, fiches(ARBRE))
    await page.getByRole('button', { name: 'Tout replier' }).click()
    await expect(page.getByRole('status').filter({ hasText: 'Tout est replié.' })).toBeAttached()
    const p = await plan(page)
    expect(p).toHaveLength(7) // 14 grandes questions, dont 7 encore ouvertes (hors de l'arbre)
    expect(p.every((l) => l.startsWith('0:'))).toBe(true)
    for (const nom of [GQ.vie, GQ.bonheur]) await expect(chevron(page, nom)).toHaveAttribute('aria-expanded', 'false')
    // Rouvrir la vie seule : ses sous-questions apparaissent, mais « Sous A1 » reste repliée.
    await chevron(page, GQ.vie).click()
    expect(await plan(page)).toEqual([
      `0:${GQ.vie} => Rép Vie`,
      '1:Sous A1 => Rép A1',
      `1:↔ ${GQ.hasard} [${RENVOI_RACINE}]`,
      ...p.slice(1),
    ])
    await expect(chevron(page, 'Sous A1')).toHaveAttribute('aria-expanded', 'false')
    await page.getByRole('button', { name: 'Tout déplier' }).click()
    await expect(page.getByRole('status').filter({ hasText: 'Tout est déplié.' })).toBeAttached()
    expect(await plan(page)).toEqual(PLAN_ARBRE)
  })

  test('l\'état replié est conservé pendant la session : autre onglet, retour, rechargement ; et partagé avec les branches', async ({ page }) => {
    await injecter(page, fiches(ARBRE))
    await page.getByRole('button', { name: 'Tout replier' }).click()
    await nav(page).getByRole('button', { name: 'Accueil' }).click()
    await attendreAccueil(page)
    await nav(page).getByRole('button', { name: 'Fil vert' }).click()
    await expect(titre(page, 'Fil vert')).toBeVisible()
    expect(await plan(page)).toHaveLength(7)
    // Rechargement (sessionStorage) : toujours replié.
    expect(await page.evaluate((k) => sessionStorage.getItem(k), SESSION_REPLIS)).toBeTruthy()
    await page.reload()
    await expect(titre(page, 'Fil vert')).toBeVisible()
    expect(await plan(page)).toHaveLength(7)
    await page.getByRole('button', { name: 'Tout déplier' }).click()
    expect(await plan(page)).toEqual(PLAN_ARBRE)
    // Partagé avec les branches : on replie « Sous A1 » dans sa branche, le fil vert la voit repliée.
    await page.locator('button.fv-loin').first().click()
    await expect(titre(page, 'Fil vert : Sous A1')).toBeAttached()
    await chevron(page, 'Sous A1').click()
    expect(await plan(page)).toEqual(['0:Sous A1 => Rép A1'])
    await retour(page).click()
    await expect(chevron(page, 'Sous A1')).toHaveAttribute('aria-expanded', 'false')
    await expect(page.locator('button.fv-loin')).toHaveCount(1) // celui de « Boucle Y » seulement
  })

  test('un contexte neuf (nouvelle session) repart tout déplié', async ({ browser, baseURL }, testInfo) => {
    const ctx = await browser.newContext({ ...testInfo.project.use, baseURL })
    const page = await ctx.newPage()
    await injecter(page, fiches(ARBRE))
    expect(await plan(page)).toEqual(PLAN_ARBRE)
    await ctx.close()
  })

  test('un état de session illisible ne casse pas l\'écran (retour à « tout déplié »)', async ({ page }) => {
    await injecter(page, fiches(ARBRE))
    await page.evaluate((k) => sessionStorage.setItem(k, '{pas du json'), SESSION_REPLIS)
    await page.reload()
    await expect(titre(page, 'Fil vert')).toBeVisible()
    expect(await plan(page)).toEqual(PLAN_ARBRE)
    await page.evaluate((k) => sessionStorage.setItem(k, JSON.stringify({ d: 42, e: 'x' })), SESSION_REPLIS)
    await page.reload()
    expect(await plan(page)).toEqual(PLAN_ARBRE)
  })
})

/* ------------------------------------------------------------------ navigation par tap */

test.describe('Ouvrir une fiche depuis le fil vert', () => {
  test('un tap sur une réponse ouvre sa fiche, le retour revient au fil vert tel qu\'il était', async ({ page }) => {
    await injecter(page, fiches(ARBRE))
    await boutonR(page, 'Rép Vie').click()
    await expect(titre(page, 'Rép Vie')).toBeVisible()
    await retour(page).click()
    await expect(titre(page, 'Fil vert')).toBeVisible()
    await boutonR(page, 'Rép A1').click()
    await expect(titre(page, 'Rép A1')).toBeVisible()
    await retour(page).click()
    expect(await plan(page)).toEqual(PLAN_ARBRE)
  })

  test('une question encore ouverte s\'ouvre depuis « Encore ouvertes » (par son endroit) ; le retour revient au fil vert', async ({ page }) => {
    await injecter(page, fiches(ARBRE))
    await ouvrirOuverte(page, 'Sous A2')
    // Fil d'Ariane de la question atteinte par le fil vert : par la vie (sans la question elle-même, déjà en titre).
    expect(await arianeDe(page)).toEqual(['Accueil', GQ.vie])
    await retour(page).click()
    await expect(titre(page, 'Fil vert')).toBeVisible()
    await expect(boutonOuvertes(page)).toHaveAttribute('aria-expanded', 'true') // état gardé
  })

  test('« Encore ouvertes » d\'une branche ouvre la question depuis la branche', async ({ page }) => {
    await injecter(page, fiches(ARBRE), '/#/filvert/seed-vie')
    await expect(titre(page, `Fil vert : ${GQ.vie}`)).toBeAttached()
    expect(await arianeDe(page)).toEqual(['Fil vert', GQ.vie])
    // Dans une branche, « Encore ouvertes » ne liste que celles de la branche.
    expect(await ouvertes(page)).toEqual(['Sous A2'])
    await ouvrirOuverte(page, 'Sous A2')
    await retour(page).click()
    await expect(titre(page, `Fil vert : ${GQ.vie}`)).toBeAttached()
  })
})

/* ------------------------------------------------------------------ bilan */

test.describe('Bilan (CA-35, CA-60)', () => {
  test('le bilan compte réponses, « je ne sais pas » et pas encore répondues du fil vert seulement (13 / 1 / 7)', async ({ page }) => {
    await injecter(page, fiches(ARBRE))
    await expect(bilanEl(page)).toHaveText(/^Au .+ : 13 réponses · 1 « je ne sais pas » · 7 pas encore répondues$/)
    // Il ne dépend pas de ce qui est replié.
    await page.getByRole('button', { name: 'Tout replier' }).click()
    await expect(bilanEl(page)).toHaveText(/13 réponses · 1 « je ne sais pas » · 7 pas encore répondues$/)
  })

  test('le singulier : « 1 réponse » ; zéro : « 0 réponse » ; « je ne sais pas » omis à 0', async ({ page }) => {
    await ouvrirFilVert(page)
    await expect(bilanEl(page)).toHaveText(/^Au .+ : 0 réponse · 14 pas encore répondues$/)
    await injecter(page, fiches({ reponses: { rv: ['seed-vie', 'Rép Vie'] } }))
    await expect(bilanEl(page)).toHaveText(/^Au .+ : 1 réponse · 13 pas encore répondues$/)
  })

  test('le bilan porte la date du jour', async ({ page }) => {
    await ouvrirFilVert(page)
    const annee = String(new Date().getFullYear())
    await expect(bilanEl(page)).toContainText(annee)
  })

  test('une réponse supprimée ou écartée ne compte pas', async ({ page }) => {
    const f = fiches({ reponses: { rv: ['seed-vie', 'Rép Vie'], rw: ['seed-vie', 'Rép supprimée'], rx: ['seed-machine', 'Rép écartée'] }, classements: { 'seed-vie': ['rv', 'rw', '?'] } })
    f.reponses[1].supprimeLe = '2026-12-11T10:00:00.000Z'
    f.classementVersions.find((c) => c.questionId === 'seed-machine')!.ordre = ['?']
    f.classementVersions.find((c) => c.questionId === 'seed-machine')!.ecartees = ['rx']
    await injecter(page, f)
    // Machine n'a qu'une réponse écartée : « je ne sais pas » (pas « pas encore répondue », CA-56).
    await expect(bilanEl(page)).toContainText('1 réponse · 1 « je ne sais pas » · 12 pas encore répondues')
    await expect(page.getByText('Rép supprimée')).toHaveCount(0)
    await expect(page.getByText('Rép écartée')).toHaveCount(0)
  })
})

/* ------------------------------------------------------------------ états vides */

test.describe('États vides', () => {
  test('aucune réponse : note « Ton fil vert se remplit… », pas d\'arbre, les 14 dans « Encore ouvertes »', async ({ page }) => {
    await ouvrirFilVert(page)
    await expect(page.getByText('Ton fil vert se remplit quand tu mets une réponse en n°1.')).toBeVisible()
    // Tout est encore ouvert : pas d'arbre (ni « Tout déplier / replier »), les 14 dans « Encore ouvertes ».
    await expect(page.locator('ul.fv-arbre')).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Tout déplier' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Tout replier' })).toHaveCount(0)
    expect(await ouvertes(page)).toEqual(ORDRE_GQ)
  })

  test('aucune grande question : message dédié, pas d\'arbre, pas de bilan, pas de plantage', async ({ page }) => {
    await page.goto('/')
    await attendreAccueil(page)
    await page.evaluate(
      () =>
        new Promise<void>((resoudre, rejeter) => {
          const r = indexedDB.open('guide-de-vie')
          r.onerror = () => rejeter(r.error)
          r.onsuccess = () => {
            const base = r.result
            const t = base.transaction(['questions', 'rattachements'], 'readwrite')
            for (const nom of ['questions', 'rattachements']) {
              const s = t.objectStore(nom)
              const q = s.getAll()
              q.onsuccess = () => {
                for (const x of q.result) s.put({ ...x, supprimeLe: '2026-12-11T10:00:00.000Z', modifieLe: '2026-12-11T10:00:00.000Z' })
              }
            }
            t.oncomplete = () => {
              base.close()
              resoudre()
            }
            t.onerror = () => rejeter(t.error)
          }
        }),
    )
    await page.goto('/#/filvert')
    await page.reload()
    await expect(titre(page, 'Fil vert')).toBeVisible()
    await expect(page.getByText('Pas encore de grande question.')).toBeVisible()
    await expect(page.locator('ul.fv-arbre')).toHaveCount(0)
    await expect(bilanEl(page)).toHaveCount(0)
    await expect(page.getByText('Ton fil vert se remplit')).toHaveCount(0)
  })

  test('la grande question n\'a que des réponses écartées : « ? », donc dans « Encore ouvertes »', async ({ page }) => {
    const f = fiches({ reponses: { rx: ['seed-vie', 'Rép écartée'] }, classements: { 'seed-vie': ['?'] } })
    f.classementVersions[0].ecartees = ['rx']
    await injecter(page, f)
    await expect(page.locator('ul.fv-arbre')).toHaveCount(0)
    expect(await ouvertes(page)).toContain(GQ.vie)
  })
})

/* ------------------------------------------------------------------ accessibilité, mobile */

test.describe('Accessibilité et mobile (CA-54)', () => {
  test('listes imbriquées lisibles : une liste nommée, des sous-listes, des boutons natifs, pas de role="tree"', async ({ page }) => {
    await injecter(page, fiches(ARBRE))
    await expect(page.getByRole('list', { name: 'Ton fil vert' })).toBeVisible()
    await expect(page.locator('[role="tree"], [role="treeitem"]')).toHaveCount(0)
    expect(await page.locator('ul.fv-arbre ul.fv-enfants').count()).toBeGreaterThan(0)
    expect(await page.locator('ul.fv-arbre > li').count()).toBe(7) // les 7 autres sont encore ouvertes
    // Chaque contrôle est un vrai <button> ; aria-controls pointe un élément existant quand il est déplié.
    const orphelins = await page.evaluate(() =>
      [...document.querySelectorAll('[aria-controls]')].filter((e) => !document.getElementById(e.getAttribute('aria-controls')!)).length,
    )
    expect(orphelins).toBe(0)
    expect(await page.locator('.fv-arbre [onclick], .fv-arbre div[tabindex]').count()).toBe(0)
    // Branche : liste nommée aussi, et titre de page lisible.
    await page.locator('button.fv-loin').first().click()
    await expect(page.getByRole('list', { name: 'Fil vert sous « Sous A1 »' })).toBeVisible()
    await expect(titre(page, 'Fil vert : Sous A1')).toBeAttached()
  })

  test('« N questions plus loin » et les renvois ont un nom accessible complet', async ({ page }) => {
    await injecter(page, fiches(ARBRE))
    await expect(page.getByRole('button', { name: /3 questions plus loin sous « Sous A1 »/ })).toBeVisible()
    await expect(page.getByRole('button', { name: /Question pont, déjà développée sous « Avons-nous un libre arbitre \?/ })).toBeVisible()
  })

  test('toutes les cibles font au moins 44 px et ont un nom (fil vert, replié, branche, vide)', async ({ page }) => {
    await injecter(page, fiches(ARBRE))
    expect(await troPetits(page), 'fil vert').toEqual([])
    expect(await sansNom(page), 'noms').toEqual([])
    await page.getByRole('button', { name: 'Tout replier' }).click()
    expect(await troPetits(page), 'replié').toEqual([])
    await page.getByRole('button', { name: 'Tout déplier' }).click()
    await page.locator('button.fv-loin').first().click()
    await expect(titre(page, 'Fil vert : Sous A1')).toBeAttached()
    expect(await troPetits(page), 'branche').toEqual([])
    expect(await sansNom(page), 'branche (noms)').toEqual([])
    await page.goto('/#/filvert/qe')
    expect(await troPetits(page), 'branche non retenue').toEqual([])
  })

  test('cibles de 44 px sur l\'écran sans question et sur celui sans réponse', async ({ page }) => {
    await ouvrirFilVert(page)
    expect(await troPetits(page)).toEqual([])
  })

  /** Un arbre profond avec des textes longs (mots sans espace compris). */
  const LONG = 'Supercalifragilistic'.repeat(6)
  const PROFOND: Def = {
    questions: Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8].map((i) => [`l${i}`, `${LONG} question ${i} avec un texte très long qui doit passer à la ligne sans jamais faire défiler la page`])),
    reponses: {
      rv: ['seed-vie', `${LONG} réponse de la vie avec un texte long qui ne doit pas déborder non plus`],
      ...Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8].map((i) => [`lr${i}`, [`l${i}`, `${LONG}${LONG} réponse ${i} sans aucun espace et avec un texte long`]])),
    },
    rattachements: [
      ['rv', 'l1', 0],
      ['lr1', 'l2', 0],
      ['lr2', 'l3', 0],
      ['lr3', 'l4', 0],
      ['lr4', 'l5', 0],
      ['lr5', 'l6', 0],
      ['lr6', 'l7', 0],
      ['lr7', 'l8', 0],
      ['lr8', 'seed-vie', 0], // boucle : renvoi à texte long
      ['rv', 'seed-machine', 1],
    ],
  }

  for (const mode of ['light', 'dark'] as const) {
    test(`320 px, mode ${mode} : arbre profond et textes longs sans défilement horizontal (fil vert et branches)`, async ({ browser, baseURL }, testInfo) => {
      const ctx = await browser.newContext({ ...testInfo.project.use, baseURL, colorScheme: mode })
      const page = await ctx.newPage()
      await page.setViewportSize({ width: 320, height: 700 })
      await injecter(page, fiches(PROFOND))
      await expect(page.locator('ul.fv-arbre')).toBeVisible()
      expect(await debordement(page), 'fil vert').toBeLessThanOrEqual(0)
      expect(await troPetits(page), 'cibles').toEqual([])
      // Descendre de branche en branche.
      for (let i = 0; i < 4; i++) {
        const loin = page.locator('button.fv-loin').first()
        if ((await loin.count()) === 0) break
        await loin.click()
        await expect(page.locator('ul.fv-arbre')).toBeVisible()
        expect(await debordement(page), `branche ${i + 1}`).toBeLessThanOrEqual(0)
      }
      // Un renvoi à texte long (boucle).
      await page.goto('/#/filvert/l7')
      await expect(page.locator('ul.fv-arbre')).toBeVisible()
      expect(await debordement(page), 'branche l7').toBeLessThanOrEqual(0)
      await page.goto('/#/filvert')
      await page.getByRole('button', { name: 'Tout replier' }).click()
      expect(await debordement(page), 'replié').toBeLessThanOrEqual(0)
      await ctx.close()
    })

    test(`mode ${mode} : contrastes AA du fil vert (questions, réponses, « ? », renvois, plus loin, bilan)`, async ({ browser, baseURL }, testInfo) => {
      const ctx = await browser.newContext({ ...testInfo.project.use, baseURL, colorScheme: mode })
      const page = await ctx.newPage()
      await injecter(page, fiches(ARBRE))
      const r = await contrastes(page, ['.fv-q', '.fv-r', '.fv-chevron', '.fv-ouvertes .btn-deplier', '.fv-loin', '.fv-vu', '.fv-renvoi-q', '.fv-bilan', 'p.doux'])
      for (const c of r) {
        expect(c.ratio, `${mode} ${c.s} présent`).not.toBe(-1)
        expect(c.ratio, `${mode} ${c.s}`).toBeGreaterThanOrEqual(4.5)
      }
      await ctx.close()
    })
  }

  test('à 390 px aussi, aucun défilement horizontal avec l\'arbre de référence', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 })
    await injecter(page, fiches(ARBRE))
    expect(await debordement(page)).toBeLessThanOrEqual(0)
  })

  test('les réponses du fil vert sont vertes (réservé au fil vert) et les « ? » sont neutres', async ({ page }) => {
    await injecter(page, fiches(ARBRE))
    const r = await page.locator('button.fv-r:not(.jsnp):not(.fv-vide)').first().evaluate((el) => getComputedStyle(el).color)
    // Un « ? » ne s'affiche plus que pour la question d'entrée d'une branche encore ouverte.
    await page.goto('/#/filvert/seed-conscience')
    const j = await page.locator('button.fv-r.jsnp').evaluate((el) => getComputedStyle(el).color)
    expect(r).not.toBe(j)
    // Branche d'une question sans réponse : « Pas encore répondue », neutre aussi (CA-55).
    await page.goto('/#/filvert/qa2')
    const v = page.locator('button.fv-r.fv-vide')
    await expect(v).toHaveText('Pas encore répondue')
    expect(await v.evaluate((el) => getComputedStyle(el).color)).toBe(j)
  })

  test('la navigation au clavier : les lignes sont atteintes dans l\'ordre de lecture (Tab) et Entrée sur le chevron replie', async ({ page, browserName }) => {
    test.skip(browserName === 'webkit', 'Tab sous WebKit/Linux ne parcourt pas les boutons par défaut')
    await injecter(page, fiches(ARBRE))
    await chevron(page, GQ.vie).focus()
    await page.keyboard.press('Enter')
    await expect(chevron(page, GQ.vie)).toHaveAttribute('aria-expanded', 'false')
    await page.keyboard.press('Tab')
    await expect(page.locator('button.fv-q:focus')).toContainText('la vie')
    await page.keyboard.press('Tab')
    await expect(page.locator('button.fv-r:focus')).toContainText('Rép Vie')
  })
})

/* ------------------------------------------------------------------ XSS */

test.describe('Texte hostile (XSS)', () => {
  const HOSTILES = ['<img src=x onerror="window.__xss=1">', '<script>window.__xss=2</script>', '<b>gras</b> &amp; "guillemets" <svg onload="window.__xss=3">']

  test('questions et réponses hostiles : affichées en texte, rien ne s\'exécute (fil vert, branche, renvoi, bilan)', async ({ page }) => {
    const def: Def = {
      questions: { h1: HOSTILES[1], h2: HOSTILES[2], h3: 'Troisième', h4: 'Quatrième' },
      reponses: {
        rv: ['seed-vie', HOSTILES[0]],
        r1: ['h1', HOSTILES[2]],
        r2: ['h2', HOSTILES[0]],
        r3: ['h3', HOSTILES[1]],
        rl: ['seed-libre-arbitre', 'Libre'],
        ru: ['seed-univers', 'Univers'],
      },
      rattachements: [
        ['rv', 'h1', 0],
        ['r1', 'h2', 0],
        ['r2', 'h3', 0],
        ['rl', 'h2', 1],
        ['ru', 'h2', 1],
      ],
    }
    await injecter(page, fiches(def))
    const verifier = async (etape: string) => {
      expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss), etape).toBeUndefined()
      await expect(page.locator('.fv-arbre img, .fv-arbre script, .fv-arbre svg[onload], main b'), etape).toHaveCount(0)
    }
    await expect(page.locator('ul.fv-arbre')).toBeVisible()
    await verifier('fil vert')
    await expect(boutonR(page, HOSTILES[0])).toBeVisible() // affiché littéralement
    await expect(boutonQ(page, HOSTILES[1])).toBeVisible()
    // Renvoi (h2 est rangée sous plusieurs endroits) et branche.
    const renvois = page.locator('button.fv-renvoi')
    if ((await renvois.count()) > 0) {
      await expect(renvois.first()).toContainText('<svg')
      await renvois.first().click()
      await verifier('branche')
    }
    await page.goto('/#/filvert/h1')
    await expect(page.locator('ul.fv-arbre')).toBeVisible()
    await verifier('branche h1')
    expect((await arianeDe(page)).join('|')).toContain('<script>')
    await page.goto('/#/filvert')
    await page.getByRole('button', { name: 'Tout replier' }).click()
    await verifier('replié')
  })
})

/* ------------------------------------------------------------------ données volumineuses et robustesse */

test.describe('Robustesse', () => {
  test('une chaîne de 300 niveaux : le fil vert s\'affiche et on entre en branche au bout de 2 niveaux', async ({ page }) => {
    const N = 300
    const questions: Record<string, string> = {}
    const reponses: Record<string, [string, string]> = {}
    const rattachements: Array<[string, string, number]> = []
    reponses.rv = ['seed-vie', 'R0']
    let parent = 'rv'
    for (let i = 1; i <= N; i++) {
      questions[`c${i}`] = `Niveau ${i}`
      reponses[`cr${i}`] = [`c${i}`, `R${i}`]
      rattachements.push([parent, `c${i}`, 0])
      parent = `cr${i}`
    }
    await injecter(page, fiches({ questions, reponses, rattachements }))
    const p = await plan(page)
    expect(p).toContain(`0:${GQ.vie} => R0`)
    expect(p).toContain('1:Niveau 1 => R1')
    expect(p).toContain(`2:… ${N - 1} questions plus loin`)
    await page.locator('button.fv-loin').click()
    await expect(titre(page, 'Fil vert : Niveau 1')).toBeAttached()
    expect(await arianeDe(page)).toEqual(['Fil vert', GQ.vie, 'Niveau 1'])
    expect((await plan(page)).length).toBeGreaterThanOrEqual(3)
  })

  test('pas d\'erreur de console ni d\'exception sur l\'arbre de référence (fil vert, branches, retours)', async ({ page }) => {
    const erreurs: string[] = []
    page.on('pageerror', (e) => erreurs.push(e.message))
    page.on('console', (m) => {
      if (m.type() === 'error') erreurs.push(m.text())
    })
    await injecter(page, fiches(ARBRE))
    await page.locator('button.fv-loin').first().click()
    await retour(page).click()
    await page.locator('button.fv-renvoi').first().click()
    await retour(page).click()
    await page.getByRole('button', { name: 'Tout replier' }).click()
    await page.getByRole('button', { name: 'Tout déplier' }).click()
    expect(erreurs).toEqual([])
  })

  test('le fil vert ne modifie jamais les données (lecture seule)', async ({ page }) => {
    await injecter(page, fiches(ARBRE))
    const avant = await dump(page)
    await page.getByRole('button', { name: 'Tout replier' }).click()
    await page.getByRole('button', { name: 'Tout déplier' }).click()
    await page.locator('button.fv-loin').first().click()
    await retour(page).click()
    const apres = await dump(page)
    expect(apres).toEqual(avant)
  })
})

// Utilisé pour deux appareils : exportée seulement pour éviter un avertissement de variable inutilisée.
export type { Browser }
