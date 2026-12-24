import { expect, test, type BrowserContext, type Page } from '@playwright/test'

/**
 * Fonctionnalité 4, étape R1 : « Envoyer un retour » (CA-76 à CA-82, Design DR1-DR5).
 * GitHub n'est jamais contacté : `context.route('https://github.com/**')` répond une page vide et relève l'URL.
 * Confidentialité (CA-78) : des données dont les ids ET les textes contiennent « SECRET-123 » ; l'URL ouverte ne doit
 * contenir ni l'un ni l'autre, sous aucune forme.
 */

type Fiches = Record<string, Array<Record<string, unknown>>>

const T = '2026-12-10T10:00:00.000Z'
const SECRET = 'SECRET-123'
const ID = {
  q: `${SECRET}-q-6f1c2b9e-1d2a-4c3b-9f8e`,
  r: `${SECRET}-r/x?y`,
  s: `${SECRET}-s`,
  a: `${SECRET}-a`,
  t: 'tag:secret-123',
} as const
const URL_FORMULAIRE = 'https://github.com/maillotbenjamin1-laReunion/guide-de-vie-retours/issues/new'
const enc = encodeURIComponent

function fiches(): Fiches {
  return {
    questions: [
      { id: ID.q, texte: `${SECRET} question`, creeLe: T, modifieLe: T },
      { id: ID.s, texte: `${SECRET} sous-question`, creeLe: T, modifieLe: T },
    ],
    rattachements: [
      { id: `racine>${ID.q}`, questionId: ID.q, parentId: 'racine', ordre: 99, creeLe: T, modifieLe: T },
      { id: `${ID.r}>${ID.s}`, questionId: ID.s, parentId: ID.r, ordre: 0, creeLe: T, modifieLe: T },
    ],
    reponses: [{ id: ID.r, questionId: ID.q, creeLe: T, modifieLe: T }],
    reponseVersions: [{ id: `v-${ID.r}`, reponseId: ID.r, texte: `${SECRET} réponse`, pourquoi: '', creeLe: T }],
    classementVersions: [{ id: `c-${ID.q}`, questionId: ID.q, ordre: [ID.r, '?'], ecartees: [], creeLe: '2026-12-10T10:00:01.000Z' }],
    astuces: [{ id: ID.a, situation: `${SECRET} astuce`, astuce: `${SECRET} faire`, pourquoi: '', declencheurs: [], creeLe: T, modifieLe: T }],
    tags: [{ id: ID.t, nom: SECRET, cle: 'secret-123', creeLe: T, modifieLe: T }],
    questionTags: [{ id: `${ID.t}>${ID.q}`, tagId: ID.t, questionId: ID.q, creeLe: T, modifieLe: T }],
  }
}

/** Écrans de données : route → libellé attendu (tableau 4.3). */
const ECRANS_DONNEES: Array<[string, string]> = [
  [`/q/${enc(ID.q)}`, 'Question'],
  [`/q/${enc(ID.q)}/sous/racine`, 'Question'],
  [`/q/${enc(ID.s)}/sous/${enc(ID.r)}`, 'Sous-question'],
  [`/q/${enc(ID.q)}/historique`, "Historique d'une question"],
  [`/r/${enc(ID.r)}`, 'Réponse'],
  [`/filvert/${enc(ID.q)}`, 'Branche du fil vert'],
  [`/a/${enc(ID.a)}`, 'Une astuce'],
  [`/tags/${enc(ID.t)}`, 'Un tag'],
]

/* ------------------------------------------------------------------ outils */

const lienRetour = (page: Page) => page.locator('main').getByRole('link', { name: /^Envoyer un retour/ })
const toast = (page: Page) => page.getByRole('status').filter({ hasText: /\S/ })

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

async function injecter(page: Page) {
  await page.goto('/')
  await expect(page.getByRole('region', { name: 'Mes grandes questions' })).toBeVisible()
  await ecrireFiches(page, fiches())
  await page.reload()
  await expect(page.getByRole('region', { name: 'Mes grandes questions' })).toBeVisible()
}

async function aller(page: Page, route: string) {
  await page.goto(`/#${route}`)
  await expect(page.locator('main')).toBeVisible()
  await expect(lienRetour(page)).toHaveCount(1)
}

/** GitHub simulé : une page vide, l'URL demandée est relevée. */
async function simulerGitHub(context: BrowserContext) {
  const urls: string[] = []
  await context.route('https://github.com/**', (r) => {
    urls.push(r.request().url())
    return r.fulfill({ status: 200, contentType: 'text/html', body: '<title>GitHub simulé</title>' })
  })
  return urls
}

/** Touche le lien et rend l'URL de la nouvelle fenêtre (l'appli reste ouverte, sur le même écran). */
async function envoyer(page: Page, context: BrowserContext): Promise<URL> {
  const lien = lienRetour(page)
  await lien.scrollIntoViewIfNeeded()
  const [popup] = await Promise.all([context.waitForEvent('page'), lien.click()])
  await popup.waitForLoadState()
  const url = new URL(popup.url())
  expect(await popup.evaluate(() => window.opener)).toBeNull() // noopener
  await popup.close()
  return url
}

/** Aucune trace des ids ni des textes de test dans l'URL, encodée ou décodée (CA-78). */
function sansFuite(url: URL) {
  const brut = url.toString()
  const lu = decodeURIComponent(brut.replace(/\+/g, ' '))
  for (const s of [brut, lu]) expect(s.toLowerCase()).not.toContain('secret')
  for (const id of Object.values(ID)) for (const f of [id, enc(id), enc(enc(id))]) expect(brut).not.toContain(f)
  expect([...url.searchParams.keys()]).toEqual(['template', 'title', 'ecran', 'contexte'])
}

/** Dernier élément focusable de `main` (visible, non désactivé). */
async function dernierFocusable(page: Page): Promise<string> {
  return page.locator('main').evaluate((main) => {
    const els = [...main.querySelectorAll<HTMLElement>('a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])')].filter(
      (e) => !(e as HTMLButtonElement).disabled && e.getClientRects().length > 0 && !e.closest('[inert]'),
    )
    const d = els.at(-1)
    return d ? `${d.tagName.toLowerCase()}.${d.className}` : ''
  })
}

/* ------------------------------------------------------------------ tests */

test.describe('Envoyer un retour : URL pré-remplie (CA-77 à CA-81)', () => {
  test('écrans de données « SECRET-123 » : libellé de la liste fermée, aucun id ni texte dans l’URL (CA-78, CA-79)', async ({ page, context }) => {
    await injecter(page)
    const urls = await simulerGitHub(context)
    for (const [route, ecran] of ECRANS_DONNEES) {
      await aller(page, route)
      // L'écran affiche bien les données « SECRET » (sinon le test ne prouverait rien).
      await expect(page.locator('main')).toContainText(SECRET)
      const url = await envoyer(page, context)
      expect(`${url.origin}${url.pathname}`, route).toBe(URL_FORMULAIRE)
      expect(url.searchParams.get('template')).toBe('retour.yml')
      expect(url.searchParams.get('title'), route).toBe(`Retour : ${ecran}`)
      expect(url.searchParams.get('ecran'), route).toBe(ecran)
      expect(url.searchParams.get('contexte')).toMatch(new RegExp(`^Écran : ${ecran.replace(/[()]/g, '\\$&')}\nVersion : (dev|[0-9a-f]{7})\nLargeur : \\d+ px\nThème : (clair|sombre)\nMode : navigateur$`))
      sansFuite(url)
      // L'appli n'a pas bougé.
      expect(new URL(page.url()).hash).toBe(`#${route}`)
    }
    expect(urls).toHaveLength(ECRANS_DONNEES.length)
    for (const u of urls) sansFuite(new URL(u))
  })

  test('écrans fixes et route inconnue (CA-79)', async ({ page, context }) => {
    await simulerGitHub(context)
    for (const [route, ecran] of [
      ['/', 'Accueil'],
      ['/filvert', 'Fil vert'],
      ['/sauvegarde', 'Sauvegarde'],
      ['/n-existe-pas', 'Autre / je ne sais pas'],
    ]) {
      await aller(page, route)
      const url = await envoyer(page, context)
      expect(url.searchParams.get('ecran'), route).toBe(ecran)
      expect(url.searchParams.get('title'), route).toBe(`Retour : ${ecran}`)
    }
  })

  test('contexte : thème sombre, largeur au moment du toucher (rotation), mode navigateur (CA-80, CA-81)', async ({ page, context }) => {
    await simulerGitHub(context)
    await page.emulateMedia({ colorScheme: 'dark' })
    await page.setViewportSize({ width: 390, height: 844 })
    await aller(page, '/filvert')
    let ctx = (await envoyer(page, context)).searchParams.get('contexte')
    // `dev` en local, 7 caractères du commit en CI (`GITHUB_SHA`, CA-80).
    expect(ctx).toMatch(/^Écran : Fil vert\nVersion : (dev|[0-9a-f]{7})\nLargeur : 390 px\nThème : sombre\nMode : navigateur$/)

    await page.emulateMedia({ colorScheme: 'light' })
    await page.setViewportSize({ width: 844, height: 390 })
    ctx = (await envoyer(page, context)).searchParams.get('contexte')
    expect(ctx).toContain('Largeur : 844 px')
    expect(ctx).toContain('Thème : clair')
  })

  test('le brouillon de saisie et l’écran d’origine sont intacts après l’envoi (CA-77)', async ({ page, context }) => {
    await simulerGitHub(context)
    await aller(page, '/')
    const champ = page.getByRole('textbox', { name: 'Noter une idée ou une question' })
    await champ.fill('Brouillon en cours')
    await envoyer(page, context)
    await expect(champ).toHaveValue('Brouillon en cours')
    expect(new URL(page.url()).hash).toBe('#/')
  })
})

test.describe('Envoyer un retour : hors ligne (CA-82)', () => {
  test('2e ligne et nom changent, toast, rien ne s’ouvre, focus gardé ; retour en ligne rétabli', async ({ page, context }) => {
    const urls = await simulerGitHub(context)
    await aller(page, '/sauvegarde')
    const lien = lienRetour(page)
    await expect(lien).toHaveAccessibleName(/Envoyer un retour.*GitHub.*autre fenêtre/)
    let pages = 0
    context.on('page', () => pages++)

    await context.setOffline(true)
    await expect(lien).toContainText("Pas de connexion pour l'instant")
    await expect(lien).toHaveAccessibleName(/^Envoyer un retour\s*Pas de connexion pour l'instant$/)

    await lien.scrollIntoViewIfNeeded()
    await lien.focus()
    await page.keyboard.press('Enter')
    await expect(toast(page)).toHaveText(/Pas de connexion\s:\sles retours partent sur GitHub\.\sRéessaie une fois connecté\./)
    await expect(lien).toBeFocused()
    await lien.click()
    await expect(toast(page)).toBeVisible()
    await page.waitForTimeout(300)
    expect(pages).toBe(0)
    expect(urls).toHaveLength(0)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()

    await context.setOffline(false)
    await expect(lien).toContainText("S'ouvre sur GitHub")
    await expect(lien).toHaveAccessibleName(/Envoyer un retour.*GitHub.*autre fenêtre/)
  })
})

test.describe('Envoyer un retour : emplacement (CA-76, DR1, DR5)', () => {
  for (const largeur of [390, 320]) {
    test(`dernier élément focusable de main, cible ≥ 44×44, à ${largeur} px`, async ({ page }) => {
      await page.setViewportSize({ width: largeur, height: 844 })
      await injecter(page)
      for (const route of ['/', `/q/${enc(ID.q)}`, `/r/${enc(ID.r)}`, '/filvert', '/chercher', '/sauvegarde', '/n-existe-pas']) {
        await aller(page, route)
        await verifierPied(page, route)
      }
      // Approfondir 1/3, puis 3/3 (au-dessus du pied « Terminer », sans le recouvrir).
      await aller(page, '/q/seed-libre-arbitre')
      await page.getByRole('button', { name: 'Approfondir', exact: true }).click()
      await expect(page.locator('.entete .etape')).toHaveAttribute('aria-label', 'Étape 1 sur 3')
      await verifierPied(page, 'approfondir 1/3')
      await page.getByRole('button', { name: 'J’ai la réponse de l’IA → étape 2' }).click()
      await page.getByRole('textbox', { name: 'Réponse de l’IA' }).fill('### QUESTIONS\n- Qu’est-ce qu’un choix libre ?\n- Peut-on être responsable sans être libre ?')
      await page.getByRole('button', { name: 'Analyser', exact: true }).click()
      await expect(page.locator('.entete .etape')).toHaveAttribute('aria-label', 'Étape 3 sur 3')
      await verifierPied(page, 'approfondir 3/3')
      const pied = await page.locator('.pied').boundingBox()
      const lien = await lienRetour(page).boundingBox()
      expect(pied && lien).toBeTruthy()
      expect(lien!.y + lien!.height).toBeLessThanOrEqual(pied!.y + 0.5)
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
    })
  }

  test('texte agrandi (200 %) à 320 px : l’icône reste sur la ligne de « retour » et grandit avec le texte', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 844 })
    await aller(page, '/sauvegarde')
    const lien = lienRetour(page)
    const avant = await lien.locator('svg').boundingBox()
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' })
    await lien.scrollIntoViewIfNeeded()
    const m = await lien.evaluate((a) => {
      const svg = a.querySelector('svg')!.getBoundingClientRect()
      const titre = a.querySelector('.lien-retour-titre')!
      // Boîte du mot « retour » (dernier mot du titre).
      const texte = [...titre.querySelectorAll('*'), titre].flatMap((e) => [...e.childNodes]).find((n) => n.nodeType === 3 && /retour/.test(n.textContent!))!
      const r = document.createRange()
      const i = texte.textContent!.indexOf('retour')
      r.setStart(texte, i)
      r.setEnd(texte, i + 'retour'.length)
      const mot = r.getBoundingClientRect()
      return { svgHaut: svg.top, svgBas: svg.bottom, svgGauche: svg.left, svgTaille: svg.height, motHaut: mot.top, motBas: mot.bottom, motDroite: mot.right }
    })
    // Même ligne : les boîtes se chevauchent verticalement, l'icône est juste à droite du mot.
    expect(m.svgHaut).toBeLessThan(m.motBas)
    expect(m.svgBas).toBeGreaterThan(m.motHaut)
    expect(m.svgGauche).toBeGreaterThanOrEqual(m.motDroite)
    expect(m.svgGauche - m.motDroite).toBeLessThan(20)
    // Taille en em : environ le double de la taille normale (16 px).
    expect(avant!.height).toBeGreaterThan(15)
    expect(avant!.height).toBeLessThan(17)
    expect(m.svgTaille).toBeGreaterThan(30)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  })

  test('absent des feuilles ; une seule fois par écran', async ({ page }) => {
    await injecter(page)
    await aller(page, `/q/${enc(ID.q)}`)
    await expect(page.getByRole('link', { name: /^Envoyer un retour/ })).toHaveCount(1)
    await page.getByRole('button', { name: /Écrire ta première réponse|Ajouter une réponse/ }).click()
    const d = page.getByRole('dialog', { name: 'Nouvelle réponse' })
    await expect(d).toBeVisible()
    await expect(d.getByRole('link', { name: /Envoyer un retour/ })).toHaveCount(0)
  })

  test('aucune couleur réservée dans le CSS du composant (D6)', async ({ page }) => {
    await aller(page, '/')
    const regles = await page.evaluate(() => {
      const out: string[] = []
      for (const f of document.styleSheets) {
        let rs: CSSRuleList
        try {
          rs = f.cssRules
        } catch {
          continue
        }
        const parcourir = (liste: CSSRuleList) => {
          for (const r of liste) {
            if (r instanceof CSSStyleRule && /pied-retour|lien-retour/.test(r.selectorText) && !/focus/.test(r.selectorText)) out.push(r.cssText)
            if ('cssRules' in r && (r as CSSGroupingRule).cssRules) parcourir((r as CSSGroupingRule).cssRules)
          }
        }
        parcourir(rs)
      }
      return out
    })
    expect(regles.length).toBeGreaterThan(0)
    for (const r of regles) expect(r).not.toMatch(/--(vert|accent|alerte)/)
  })
})

async function verifierPied(page: Page, ou: string) {
  // Les écrans paresseux (tags, pas répondues, historique, contradictions) montrent d'abord un écran d'attente qui a
  // déjà son propre lien ; le chunk chargé le remplace (nouveau `main`, nouveau lien) : un lien capturé avant est « détaché ».
  // Toutes les vérifications sont donc rejouées d'un bloc jusqu'à ce que l'écran soit stable (mêmes assertions).
  await expect(async () => {
    const lien = lienRetour(page)
    await expect(lien, ou).toHaveCount(1)
    await expect(lien, ou).toHaveAccessibleName(/Envoyer un retour.*GitHub.*autre fenêtre/)
    expect(await dernierFocusable(page), ou).toBe('a.lien-retour')
    await lien.scrollIntoViewIfNeeded({ timeout: 2000 })
    await expect(lien, ou).toBeInViewport()
    const b = await lien.boundingBox()
    expect(b!.width, ou).toBeGreaterThanOrEqual(44)
    expect(b!.height, ou).toBeGreaterThanOrEqual(44)
  }, ou).toPass({ timeout: 10000 })
}

/* ------------------------------------------------- compléments du testeur (CA-76, CA-77, CA-78) */

const TOUTES_ROUTES = [
  '/', '/idees', '/pas-repondues', '/tags', `/tags/${enc(ID.t)}`, `/q/${enc(ID.q)}`, `/q/${enc(ID.q)}/sous/racine`,
  `/q/${enc(ID.s)}/sous/${enc(ID.r)}`, `/q/${enc(ID.q)}/historique`, `/r/${enc(ID.r)}`, '/filvert', `/filvert/${enc(ID.q)}`,
  '/contradictions', '/astuces', `/a/${enc(ID.a)}`, '/chercher', '/sauvegarde', '/n-existe-pas',
]

test.describe('Envoyer un retour : tous les écrans (testeur)', () => {
  for (const largeur of [390, 320]) {
    test(`chaque route : lien en dernier focusable de main, ≥ 44×44, sans débordement, à ${largeur} px`, async ({ page }) => {
      await page.setViewportSize({ width: largeur, height: 844 })
      await injecter(page)
      for (const route of TOUTES_ROUTES) {
        await aller(page, route)
        await verifierPied(page, route)
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), route).toBe(true)
      }
    })
  }

  test('rel=noopener noreferrer, target=_blank, href valide ; route avec query et fragment inconnu : aucune fuite (CA-78)', async ({ page, context }) => {
    await injecter(page)
    const urls = await simulerGitHub(context)
    await aller(page, '/')
    const lien = lienRetour(page)
    await expect(lien).toHaveAttribute('target', '_blank')
    const rel = (await lien.getAttribute('rel')) ?? ''
    expect(rel).toContain('noopener')
    expect(rel).toContain('noreferrer')
    expect(await lien.getAttribute('href')).toMatch(/^https:\/\/github\.com\/maillotbenjamin1-laReunion\/guide-de-vie-retours\/issues\/new\?/)
    for (const route of [`/chercher?q=${SECRET}`, `/q/${enc(ID.q)}/sous/racine/${SECRET}`, `/${SECRET}`]) {
      await page.goto(`/#${route}`)
      await expect(page.locator('main')).toBeVisible()
      await expect(lienRetour(page)).toHaveCount(1)
      sansFuite(await envoyer(page, context))
    }
    for (const u of urls) sansFuite(new URL(u))
  })
})
