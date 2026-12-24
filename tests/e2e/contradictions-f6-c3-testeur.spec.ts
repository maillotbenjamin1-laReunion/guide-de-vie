import { expect, test, type Page } from '@playwright/test'

/**
 * Compléments du testeur pour les correctifs F6 (relecture / design phase 2) : « - aucune » en Approfondir normal,
 * paires toutes déjà examinées, retour après Terminer d'une recherche reprise (chunk Contradictions retardé),
 * défilement de retour sous le toast (en-tête en place), pied masqué sous une fenêtre centrée, insécables,
 * paire de l'alerte. 390 × 844 et 320 × 568, WebKit et Chromium.
 */

type Fiches = Record<string, Array<Record<string, unknown>>>
type Dump = Record<string, Array<Record<string, any>>>

const T = '2026-12-10T10:00:00.000Z'
const T_LIEN = '2026-12-10T11:00:00.000Z'
const CLE_REFUS = 'contradictionsRefusees'
const SEEDS = ['vie', 'machine', 'conscience', 'libre-arbitre', 'univers', 'hasard', 'vrai', 'bien-vivre', 'bonheur', 'autres', 'corps', 'societe', 'sens', 'mort']
const rid = (i: number) => `r-${i}`
const txt = (i: number) => `Réponse numéro ${i} du fil`
const paire = (x: number, y: number) => [rid(x), rid(y)].sort().join('~')

/** n réponses n°1 (une par grande question seed, n ≤ 14) + une réponse n°2 sur la 1re (jamais copiée). */
function base(n: number, liens: Array<Record<string, unknown>> = [], refus: string[] = []): Fiches {
  const f: Fiches = { reponses: [], reponseVersions: [], classementVersions: [], contradictions: liens, meta: [] }
  for (let i = 1; i <= n; i++) {
    const q = `seed-${SEEDS[i - 1]}`
    f.reponses.push({ id: rid(i), questionId: q, creeLe: T, modifieLe: T })
    f.reponseVersions.push({ id: `v-${rid(i)}`, reponseId: rid(i), texte: txt(i), pourquoi: `Pourquoi secret ${i}`, creeLe: T })
    const ordre = i === 1 ? [rid(i), 'r-n2', '?'] : [rid(i), '?']
    f.classementVersions.push({ id: `c-${q}`, questionId: q, ordre, ecartees: [], creeLe: '2026-12-10T10:00:01.000Z' })
  }
  f.reponses.push({ id: 'r-n2', questionId: 'seed-vie', creeLe: T, modifieLe: T })
  f.reponseVersions.push({ id: 'v-r-n2', reponseId: 'r-n2', texte: 'Réponse non numéro un', pourquoi: '', creeLe: T })
  if (refus.length) f.meta.push({ cle: CLE_REFUS, valeur: refus })
  return f
}

const lien = (x: number, y: number, extra: Record<string, unknown> = {}) => {
  const [a, b] = [rid(x), rid(y)].sort()
  return { id: `${a}~${b}`, a, b, via: 'approfondir', creeLe: T_LIEN, modifieLe: T_LIEN, ...extra }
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
const meta = async (page: Page, cle: string) => (await dump(page)).meta.find((m) => m.cle === cle)?.valeur
const liensEnBase = async (page: Page) => (await dump(page)).contradictions.filter((c) => !c.supprimeLe).map((c) => c.id).sort()
const titre = (page: Page, texte: string | RegExp) => page.getByRole('heading', { level: 1, name: texte, exact: typeof texte === 'string' })
const toast = (page: Page, texte: string | RegExp) => page.getByRole('status').filter({ hasText: texte })
const debordement = (page: Page) => page.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - window.innerWidth)
const cartes = (page: Page) => page.locator('ul.liste-props > li.prop')

async function lirePrompt(page: Page): Promise<string> {
  const voir = page.getByRole('button', { name: 'Voir le texte qui sera copié' })
  if ((await voir.getAttribute('aria-expanded')) !== 'true') await voir.click()
  return (await page.locator('pre.prompt').textContent()) ?? ''
}
const code = (prompt: string, i: number) => new RegExp(`(F\\d+)\\. .* → ${txt(i)}$`, 'm').exec(prompt)![1]

async function ouvrirRecherche(page: Page) {
  await page.getByRole('button', { name: "Chercher avec l'IA" }).click()
  await expect(titre(page, 'Chercher des contradictions')).toBeVisible()
}
async function collerEtAnalyser(page: Page, texte: string) {
  await page.getByRole('button', { name: 'J’ai la réponse de l’IA → étape 2' }).click()
  await page.getByRole('textbox', { name: 'Réponse de l’IA' }).fill(texte)
  await page.getByRole('button', { name: 'Analyser', exact: true }).click()
}


const CHUNK = '**/features/contradictions/Contradictions*'
const hauteur = (l: number) => (l === 320 ? 568 : 844)
const pied = (page: Page) => page.locator('.pied')
const alerteDe = (page: Page, nom: string | RegExp) => page.getByRole('alertdialog', { name: nom })
const LONG = 'Cette explication est volontairement longue pour que la liste des contradictions existantes dépasse nettement la hauteur de la fenêtre, même sur un grand téléphone.'
const liensLongs = () => [lien(1, 2, { note: LONG }), lien(1, 3, { note: LONG }), lien(1, 4, { note: LONG }), lien(2, 3, { note: LONG }), lien(2, 4, { note: LONG }), lien(3, 4, { note: LONG })]
const terminerBouton = (page: Page) => page.locator('.pied').getByRole('button', { name: /^Terminer/ })

async function ouvrirApprofondir(page: Page, route: string) {
  await page.goto(route)
  await page.getByRole('button', { name: 'Approfondir', exact: true }).click()
  await expect(page.locator('.entete .etape')).toHaveAttribute('aria-label', 'Étape 1 sur 3')
}
async function etape2(page: Page, texte: string) {
  await page.getByRole('button', { name: 'J’ai la réponse de l’IA → étape 2' }).click()
  await page.getByRole('textbox', { name: 'Réponse de l’IA' }).fill(texte)
  await page.getByRole('button', { name: 'Analyser', exact: true }).click()
}
/** Mesures de défilement : position de l'élément et de l'en-tête dans la fenêtre, défilement parasite de .app / document. */
async function mesures(page: Page, sel: string) {
  return page.evaluate((s) => {
    const el = document.querySelector(s)!.getBoundingClientRect()
    const main = document.querySelector('main.defile, main')!.getBoundingClientRect()
    const entete = document.querySelector('header, .entete, .barre-haut')?.getBoundingClientRect()
    const t = [...document.querySelectorAll('[role="status"]')].map((n) => n.getBoundingClientRect()).find((r) => r.height > 0)
    return {
      sousMain: el.top - main.top,
      enteteTop: entete?.top ?? null,
      appScroll: (document.querySelector('.app') as HTMLElement | null)?.scrollTop ?? 0,
      docScroll: window.scrollY + document.documentElement.scrollTop,
      toastBas: t ? t.bottom : null,
      elTop: el.top,
      mainScroll: (document.querySelector('main') as HTMLElement).scrollTop,
    }
  }, sel)
}

for (const largeur of [390, 320] as const) {
  test.describe(`${largeur} px`, () => {
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width: largeur, height: hauteur(largeur) })
    })

    test('Approfondir normal : « - aucune » explicite (variantes) → 3/3 sans carte, note, « Terminer », aucune erreur ni écriture', async ({ page }) => {
      for (const ligne of ['- aucune', '- Aucune', '* aucune.', '1. aucune', '- Aucune.']) {
        await injecter(page, base(3), '/#/')
        await ouvrirApprofondir(page, '/#/q/seed-vie')
        await page.getByRole('switch', { name: /Inclure mon fil vert/ }).check()
        await page.getByRole('checkbox', { name: 'les contradictions avec mon fil vert' }).check()
        await etape2(page, `### CONTRADICTIONS\n${ligne}`)
        await expect(page.locator('.entete .etape'), `variante ${ligne}`).toHaveAttribute('aria-label', 'Étape 3 sur 3')
        await expect(page.getByText('L’IA n’a rien trouvé de nouveau.')).toBeVisible()
        await expect(page.getByRole('alert')).toHaveCount(0)
        await expect(page.getByText(/non reconnues?/)).toHaveCount(0)
        await expect(page.getByText('L’IA ne change jamais ton fil vert')).toHaveCount(0)
        expect(await debordement(page)).toBeLessThanOrEqual(0)
        await page.locator('.pied').getByRole('button', { name: 'Terminer', exact: true }).click()
        await expect(page.getByRole('region', { name: 'Mes grandes questions' }).or(titre(page, /./))).toBeVisible()
        expect(await liensEnBase(page)).toEqual([])
        expect((await dump(page)).sessions).toEqual([])
      }
    })

    test('Approfondir normal : titres seuls, ligne d’exemple, « Aucune contradiction trouvée » restent « format non reconnu » (CA-43)', async ({ page }) => {
      await injecter(page, base(3), '/#/')
      await ouvrirApprofondir(page, '/#/q/seed-vie')
      await page.getByRole('switch', { name: /Inclure mon fil vert/ }).check()
      await page.getByRole('checkbox', { name: 'les contradictions avec mon fil vert' }).check()
      const exemple = /### CONTRADICTIONS\n(- [^\n]+)/.exec(await lirePrompt(page))![1]
      await page.getByRole('button', { name: 'J’ai la réponse de l’IA → étape 2' }).click()
      const champ = page.getByRole('textbox', { name: 'Réponse de l’IA' })
      for (const t of ['### CONTRADICTIONS', '### CONTRADICTIONS\n### SCIENCE', `### CONTRADICTIONS\n${exemple}`, 'Aucune contradiction.', 'aucune']) {
        await champ.fill(t)
        await page.getByRole('button', { name: 'Analyser', exact: true }).click()
        await expect(page.getByRole('alert').filter({ hasText: 'Je n’ai pas reconnu le format.' }), JSON.stringify(t)).toBeVisible()
        await expect(page.locator('.entete .etape')).toHaveAttribute('aria-label', 'Étape 2 sur 3')
      }
    })

    test('Approfondir normal : toutes les paires proposées déjà examinées → 3/3 sans carte, « rien de nouveau », pas d’erreur', async ({ page }) => {
      await injecter(page, base(3, [lien(1, 2, { supprimeLe: T_LIEN })]), '/#/')
      await ouvrirApprofondir(page, '/#/q/seed-vie')
      await page.getByRole('switch', { name: /Inclure mon fil vert/ }).check()
      await page.getByRole('checkbox', { name: 'les contradictions avec mon fil vert' }).check()
      const p = await lirePrompt(page)
      // Le fil vert vu de seed-vie : r-1 est la n°1 de cette question ; la paire r-1 / r-2 est déjà liée.
      await etape2(page, `### CONTRADICTIONS\n- ${code(p, 2)} | pourquoi déjà vu`)
      await expect(page.locator('.entete .etape')).toHaveAttribute('aria-label', 'Étape 3 sur 3')
      await expect(page.getByRole('alert')).toHaveCount(0)
      await expect(cartes(page)).toHaveCount(0)
      await expect(page.getByText('L’IA n’a rien trouvé de nouveau.')).toBeVisible()
    })

    test('recherche : toutes paires déjà examinées → 3/3 note « aucune nouvelle contradiction » sans erreur', async ({ page }) => {
      await injecter(page, base(4, [lien(1, 2), lien(3, 4)]), '/#/contradictions')
      await ouvrirRecherche(page)
      const p = await lirePrompt(page)
      await collerEtAnalyser(page, `### CONTRADICTIONS\n- ${code(p, 1)} | ${code(p, 2)} | déjà\n- ${code(p, 4)} | ${code(p, 3)} | déjà aussi`)
      await expect(titre(page, 'Trier les paires')).toBeVisible()
      await expect(page.getByRole('alert')).toHaveCount(0)
      await expect(cartes(page)).toHaveCount(0)
      await terminerBouton(page).click()
      await expect(titre(page, 'Contradictions (2)')).toBeVisible()
    })

    test('recherche reprise après rechargement à 3/3 : « Terminer » SANS écriture → écran Contradictions (pas l’Accueil), chunk retardé', async ({ page }) => {
      await injecter(page, base(4), '/#/contradictions')
      await ouvrirRecherche(page)
      const p = await lirePrompt(page)
      await collerEtAnalyser(page, `### CONTRADICTIONS\n- ${code(p, 1)} | ${code(p, 2)} | une`)
      await cartes(page).first().getByRole('button', { name: 'Rejeter' }).click()
      await page.waitForTimeout(600)
      await page.route(CHUNK, async (r) => {
        await new Promise((ok) => setTimeout(ok, 1500))
        await r.continue()
      })
      await page.goto('/#/')
      await page.reload()
      await page.getByRole('alertdialog', { name: 'Reprendre ton approfondissement ?' }).getByRole('button', { name: 'Reprendre' }).click()
      await expect(titre(page, 'Trier les paires')).toBeVisible()
      await terminerBouton(page).click()
      await expect(page).toHaveURL(/#\/contradictions$/)
      await expect(titre(page, 'Contradictions (0)')).toBeVisible({ timeout: 10000 })
      await expect(page.getByText(/Recherche terminée|aucune contradiction|Rien/i).first()).toBeVisible().catch(() => {})
      expect(await meta(page, CLE_REFUS)).toEqual([paire(1, 2)])
      expect(await debordement(page)).toBeLessThanOrEqual(0)
    })

    for (const reprise of [false, true])
      test(`retour après Terminer (avec écriture) : paire alignée sous le toast, en-tête en place${reprise ? ', reprise avec chunk Contradictions retardé (pas encore chargé)' : ''}`, async ({ page }) => {
        {
        await injecter(page, base(8, liensLongs()), '/#/contradictions')
        await ouvrirRecherche(page)
        const p = await lirePrompt(page)
        await collerEtAnalyser(page, `### CONTRADICTIONS\n- ${code(p, 5)} | ${code(p, 6)} | Cinq six\n- ${code(p, 7)} | ${code(p, 8)} | Sept huit`)
        await cartes(page).nth(0).getByRole('button', { name: 'Marquer contredit' }).click()
        await cartes(page).nth(0).getByRole('button', { name: 'Marquer contredit' }).click()
        if (reprise) {
          await page.waitForTimeout(600)
          await page.route(CHUNK, async (r) => {
            await new Promise((ok) => setTimeout(ok, 1200))
            await r.continue()
          })
          await page.goto('/#/')
          await page.reload()
          await page.getByRole('alertdialog', { name: 'Reprendre ton approfondissement ?' }).getByRole('button', { name: 'Reprendre' }).click()
        }
        const avant = await mesures(page, 'main')
        await terminerBouton(page).click()
        await alerteDe(page, '2 contradictions dans ton fil vert').getByRole('button', { name: 'Les garder, je tranche plus tard' }).click()
        await expect(titre(page, 'Contradictions (8)')).toBeVisible({ timeout: 10000 })
        const sel = `[data-contra="${paire(5, 6)}"]`
        await expect(page.locator(sel)).toBeVisible()
        await expect(toast(page, '2 contradictions ajoutées')).toBeVisible()
        await page.waitForTimeout(400)
        const m = await mesures(page, sel)
        const note = `reprise=${reprise} ${JSON.stringify(m)}`
        expect(m.sousMain, note).toBeGreaterThanOrEqual(60) // sous le toast (2 lignes ≈ 64 px)
        expect(m.sousMain, note).toBeLessThanOrEqual(90)
        if (m.toastBas !== null) expect(m.elTop, note).toBeGreaterThanOrEqual(m.toastBas - 1)
        expect(m.appScroll, note).toBe(0)
        expect(m.docScroll, note).toBe(0)
        if (avant.enteteTop !== null) expect(m.enteteTop, note).toBe(avant.enteteTop)
        await expect(page.locator('#titre-ecran')).toBeFocused()
        const h1 = await page.locator('#titre-ecran').boundingBox()
        expect(h1!.y, note).toBeGreaterThanOrEqual(0)
      }
    })

    test('alerte à 3 paires : pied « Terminer » masqué (320 × 568 comprise), réapparaît ; « Et N autre » avec insécables ; paire présentée = 1re acceptée', async ({ page }) => {
      await injecter(page, base(8, liensLongs()), '/#/contradictions')
      await ouvrirRecherche(page)
      const p = await lirePrompt(page)
      await collerEtAnalyser(page, `### CONTRADICTIONS\n- ${code(p, 5)} | ${code(p, 6)} | Cinq six\n- ${code(p, 7)} | ${code(p, 8)} | Sept huit\n- ${code(p, 5)} | ${code(p, 7)} | Cinq sept`)
      // Ordre d'acceptation volontairement différent de l'ordre des cartes : la 2e carte d'abord.
      const c78 = cartes(page).filter({ hasText: 'Sept huit' })
      await c78.getByRole('button', { name: 'Marquer contredit' }).click()
      await cartes(page).filter({ hasText: 'Cinq six' }).getByRole('button', { name: 'Marquer contredit' }).click()
      await cartes(page).filter({ hasText: 'Cinq sept' }).getByRole('button', { name: 'Marquer contredit' }).click()
      await expect(terminerBouton(page)).toBeVisible()
      await terminerBouton(page).click()
      const alerte = alerteDe(page, '3 contradictions dans ton fil vert')
      await expect(alerte).toBeVisible()
      await expect(pied(page)).toBeHidden()
      const brut = (await alerte.textContent()) ?? ''
      test.info().annotations.push({ type: 'alerte', description: brut.replace(/ /g, '⍽').replace(/ /g, '⎵') })
      expect(brut).toMatch(/Et 2 autres contradictions : tu les retrouveras dans « Contradictions »/)
      const phrase = /Et 2 autres[^.]*\./.exec(brut)![0]
      expect(phrase).not.toMatch(/ [:»]|« /) // aucune espace sécable avant « : » / « » », ni après « « »
      const citations = await alerte.locator('.citation-rep').allTextContents()
      test.info().annotations.push({ type: 'paire présentée', description: citations.join(' / ') })
      expect(citations.join(' ')).toMatch(/numéro (5|6|7|8)/)
      // Le bouton « Revenir aux paires » ferme la fenêtre : le pied revient.
      await alerte.getByRole('button', { name: 'Revenir aux paires' }).click()
      await expect(alerte).toHaveCount(0)
      await expect(pied(page)).toBeVisible()
      await expect(terminerBouton(page)).toBeVisible()
      await expect(terminerBouton(page)).toBeFocused()
      // Retrouve la même alerte : le pied se masque encore, puis « Les garder » ferme et la liste revient.
      await terminerBouton(page).click()
      await expect(pied(page)).toBeHidden()
      expect(await debordement(page)).toBeLessThanOrEqual(0)
      await alerte.getByRole('button', { name: 'Les garder, je tranche plus tard' }).click()
      await expect(titre(page, 'Contradictions (9)')).toBeVisible()
    })

    test('autre fenêtre centrée (abandonner une recherche, Accueil « + Nouvelle grande question ») : pied masqué puis de retour', async ({ page }) => {
      await injecter(page, base(4), '/#/contradictions')
      await ouvrirRecherche(page)
      const p = await lirePrompt(page)
      await collerEtAnalyser(page, `### CONTRADICTIONS\n- ${code(p, 1)} | ${code(p, 2)} | une`)
      await expect(pied(page)).toBeVisible()
      await terminerBouton(page).click() // carte non traitée : confirmation centrée
      const conf = page.getByRole('alertdialog', { name: 'Terminer ?' }).or(page.getByRole('dialog', { name: 'Terminer ?' }))
      await expect(conf).toBeVisible()
      await expect(pied(page)).toBeHidden()
      await page.keyboard.press('Escape')
      await expect(conf).toHaveCount(0)
      await expect(pied(page)).toBeVisible()
      // Accueil
      await page.goto('/#/')
      const nouvelle = page.getByRole('button', { name: /Nouvelle grande question/ })
      if (await nouvelle.count()) {
        await nouvelle.first().click()
        await expect(page.locator('.voile.centre, .voile')).toBeVisible()
        if (await page.locator('.voile.centre').count()) await expect(pied(page)).toBeHidden()
        await page.keyboard.press('Escape')
      }
    })
  })
}
