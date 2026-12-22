import { expect, test, type BrowserContext, type Page } from '@playwright/test'
import { DOSSIERS } from './dossiers.ts'
import { Serveur } from './serveur.ts'

/**
 * PWA sur le build de production sous /guide-de-vie/ (CA-52, CA-53, CSP, BASE_PATH).
 * Les tests d'un projet s'enchaînent dans l'ordre (même serveur) ; le dernier fait passer le serveur en v2.
 */
test.describe.configure({ mode: 'default' }) // un échec n'empêche pas les tests suivants

let serveur: Serveur
test.beforeAll(async () => {
  serveur = new Serveur()
  await serveur.demarrer(DOSSIERS.v1)
})
test.afterAll(async () => {
  await serveur.arreter()
})

const TEXTE_BANDEAU = "Une nouvelle version de l'appli est prête."
const champIdee = (p: Page) => p.getByRole('textbox', { name: 'Noter une idée ou une question' })

/** Écoute les violations de CSP (événement + console) dès le chargement de chaque page. */
async function surveiller(ctx: BrowserContext, violations: string[]) {
  await ctx.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (e) => {
      ;(window as unknown as { __csp: string[] }).__csp ??= []
      ;(window as unknown as { __csp: string[] }).__csp.push(e.violatedDirective + ' ' + e.blockedURI)
    })
  })
  ctx.on('page', (p) => {
    p.on('console', (m) => {
      if (/Content Security Policy|Refused to|violat/i.test(m.text())) violations.push('console: ' + m.text())
    })
    p.on('pageerror', (e) => violations.push('pageerror: ' + e.message))
  })
}
const violationsPage = (p: Page) => p.evaluate(() => (window as unknown as { __csp?: string[] }).__csp ?? [])

async function ouvrirControlee(page: Page) {
  await page.goto(serveur.url)
  await page.evaluate(() => navigator.serviceWorker.ready)
  if (!(await page.evaluate(() => !!navigator.serviceWorker.controller))) await page.reload()
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true)
}

async function ajouterIdee(page: Page, texte: string, total: number) {
  await champIdee(page).fill(texte)
  await page.getByRole('button', { name: 'Ajouter', exact: true }).click()
  await expect(page.getByText(`Idées à trier (${total})`)).toBeVisible()
}

test('le service worker s’active sous /guide-de-vie/ et l’appli se recharge hors connexion avec ses données', async ({ context, page }) => {
  await ouvrirControlee(page)
  const sw = await page.evaluate(async () => {
    const r = await navigator.serviceWorker.ready
    return { scope: r.scope, script: r.active?.scriptURL, etat: r.active?.state }
  })
  expect(sw.scope).toBe(serveur.url)
  expect(sw.script).toBe(serveur.url + 'sw.js')
  expect(sw.etat).toBe('activated')

  await ajouterIdee(page, 'idée avant coupure', 1)
  await context.setOffline(true)
  await page.reload()
  await expect(page.getByRole('heading', { level: 1, name: 'Guide de vie', exact: true })).toBeVisible()
  await expect(page.getByText('Idées à trier (1)')).toBeVisible()
  // Repli de navigation : une URL inconnue sous la base sert quand même l'appli.
  await page.goto(serveur.url + 'nimporte/quoi')
  await expect(page.getByRole('heading', { level: 1, name: 'Guide de vie', exact: true })).toBeVisible()
  // Tout est écrit hors ligne aussi.
  await page.goto(serveur.url)
  await ajouterIdee(page, 'idée hors ligne', 2)
  await context.setOffline(false)
  await page.reload()
  await expect(page.getByText('Idées à trier (2)')).toBeVisible()
})

test('le manifeste est complet et toutes ses icônes répondent (200, bon type, bonne taille)', async ({ page, request }) => {
  await page.goto(serveur.url)
  const href = await page.locator('link[rel=manifest]').getAttribute('href')
  const urlManifeste = new URL(href!, serveur.url).href
  expect(urlManifeste).toBe(serveur.url + 'manifest.webmanifest')
  const rep = await request.get(urlManifeste)
  expect(rep.status()).toBe(200)
  const m = await rep.json()
  expect(m).toMatchObject({ name: 'Guide de vie', short_name: 'Guide de vie', display: 'standalone', lang: 'fr' })
  expect(new URL(m.start_url, urlManifeste).href).toBe(serveur.url)
  expect(new URL(m.scope, urlManifeste).href).toBe(serveur.url)
  expect(m.background_color).toBeTruthy()
  expect(m.theme_color).toBeTruthy()
  const icones = m.icons as { src: string; sizes: string; type: string; purpose?: string }[]
  expect(icones.some((i) => i.sizes === '192x192' && i.type === 'image/png')).toBe(true)
  expect(icones.some((i) => i.sizes === '512x512' && i.type === 'image/png' && (i.purpose ?? 'any') === 'any')).toBe(true)
  expect(icones.some((i) => i.purpose === 'maskable' && i.sizes === '512x512')).toBe(true)
  for (const i of icones) {
    const r = await request.get(new URL(i.src, urlManifeste).href)
    expect(r.status(), i.src).toBe(200)
    expect(r.headers()['content-type'], i.src).toContain(i.type)
    if (i.type === 'image/png') {
      const [w, h] = i.sizes.split('x').map(Number)
      const png = await r.body()
      expect(png.readUInt32BE(16), `${i.src} largeur`).toBe(w)
      expect(png.readUInt32BE(20), `${i.src} hauteur`).toBe(h)
    }
  }
  // Le favicon PNG déclaré dans la page répond aussi.
  for (const lien of await page.locator('link[rel=icon]').all()) {
    const r = await request.get(new URL((await lien.getAttribute('href'))!, serveur.url).href)
    expect(r.status()).toBe(200)
  }
})

test('apple-touch-icon : PNG de 180 × 180 px, opaque', async ({ page, request }) => {
  await page.goto(serveur.url)
  const href = await page.locator('link[rel=apple-touch-icon]').getAttribute('href')
  const r = await request.get(new URL(href!, serveur.url).href)
  expect(r.status()).toBe(200)
  expect(r.headers()['content-type']).toContain('image/png')
  const png = await r.body()
  expect(png.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a')
  expect(png.readUInt32BE(16)).toBe(180)
  expect(png.readUInt32BE(20)).toBe(180)
  // IHDR : octet 25 = type de couleur (2 = RVB, 6 = RVBA). Pas de canal alpha : iOS noircirait la transparence.
  expect([2, 3]).toContain(png[25])
  expect(await page.locator('meta[name=apple-mobile-web-app-capable]').getAttribute('content')).toBe('yes')
})

test('la CSP est active (meta, script en ligne refusé) et un parcours complet ne produit aucune violation', async ({ context, page }) => {
  const violations: string[] = []
  await surveiller(context, violations)
  await ouvrirControlee(page)
  const csp = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content')
  expect(csp).toContain("default-src 'self'")
  expect(csp).toContain("script-src 'self'")
  expect(csp).not.toMatch(/unsafe-inline|unsafe-eval/)
  expect(csp).toContain("connect-src 'self'")

  // La CSP bloque réellement un script en ligne et une requête vers une autre origine.
  const bloque = await page.evaluate(
    () =>
      new Promise<string[]>((fin) => {
        const vus: string[] = []
        document.addEventListener('securitypolicyviolation', (e) => vus.push(e.violatedDirective))
        const s = document.createElement('script')
        s.textContent = 'window.__x = 1'
        document.body.append(s)
        fetch('https://example.org/').catch(() => undefined)
        setTimeout(() => fin(vus), 800)
      }),
  )
  expect(bloque.some((d) => d.startsWith('script-src'))).toBe(true)
  expect(bloque.some((d) => d.startsWith('connect-src'))).toBe(true)
  expect(await page.evaluate(() => (window as unknown as { __x?: number }).__x)).toBeUndefined()
  // Ces deux violations étaient voulues : on repart d'un compteur propre.
  violations.length = 0
  await page.evaluate(() => ((window as unknown as { __csp: string[] }).__csp = []))
  await page.reload()

  // Parcours : saisie, idées à trier, onglets, sauvegarde, rechargement.
  await ajouterIdee(page, 'parcours CSP', 1)
  for (const onglet of ['Fil vert', 'Astuces', 'Chercher', 'Accueil']) {
    await page.getByRole('navigation').getByRole('button', { name: onglet }).or(page.getByRole('navigation').getByRole('link', { name: onglet })).first().click()
  }
  await page.getByText('Idées à trier (1)').click()
  await page.reload()
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  expect(await violationsPage(page)).toEqual([])
  expect(violations).toEqual([])
})

test('Approfondir sur le build de production : l\'écran (chargé à la demande) marche hors connexion, analyse et écriture sans violation de CSP', async ({ context, page }) => {
  const violations: string[] = []
  await surveiller(context, violations)
  await ouvrirControlee(page)
  await expect(page.getByRole('region', { name: 'Mes grandes questions' })).toBeVisible()
  await context.setOffline(true)
  try {
    await page.evaluate(() => (location.hash = '#/q/seed-mort'))
    await expect(page.getByRole('heading', { level: 1, name: 'Que penser de la mort ?' })).toBeVisible()
    await page.getByRole('button', { name: 'Approfondir', exact: true }).click()
    await expect(page.locator('.entete .etape')).toHaveAttribute('aria-label', 'Étape 1 sur 3')
    await expect(page.getByRole('heading', { level: 1, name: '« Que penser de la mort ? »' })).toBeVisible()
    await page.getByRole('button', { name: 'Voir le texte qui sera copié' }).click()
    await expect(page.locator('pre.prompt')).toContainText('Question : « Que penser de la mort ? »')
    await page.getByRole('button', { name: 'J’ai la réponse de l’IA → étape 2' }).click()
    await page.getByRole('textbox', { name: 'Réponse de l’IA' }).fill('```\n### QUESTIONS\n- Une question de test sur la mort ?\n```')
    await page.getByRole('button', { name: 'Analyser', exact: true }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Trier les propositions' })).toBeVisible()
    await page.locator('ul.liste-props > li').getByRole('button', { name: 'Accepter', exact: true }).click()
    await page.getByRole('button', { name: 'Terminer (1 acceptée)' }).click()
    await expect(page.getByRole('status').filter({ hasText: '1 ajout dans ton arbre' })).toBeVisible()
    // La session est close, la question créée est en base ; rien n'a violé la CSP (analyse locale, aucun réseau).
    await page.reload()
    await expect(page.getByRole('alertdialog', { name: 'Reprendre ton approfondissement ?' })).toHaveCount(0)
    await page.evaluate(() => (location.hash = '#/'))
    await expect(page.getByRole('region', { name: 'Mes grandes questions' }).getByText('Une question de test sur la mort ?')).toBeVisible()
    expect(await violationsPage(page)).toEqual([])
    expect(violations).toEqual([])
  } finally {
    await context.setOffline(false)
  }
})

test('« Envoyer un retour » sur le build : lien présent, ouverture vers GitHub sans violation de CSP, hors ligne → toast (F4)', async ({ context, page }) => {
  const violations: string[] = []
  await surveiller(context, violations)
  const urls: string[] = []
  await context.route('https://github.com/**', (r) => {
    urls.push(r.request().url())
    return r.fulfill({ status: 200, contentType: 'text/html', body: '<title>GitHub simulé</title>' })
  })
  await ouvrirControlee(page)
  await page.evaluate(() => (location.hash = '#/filvert'))
  const lien = page.locator('main').getByRole('link', { name: /^Envoyer un retour/ })
  await lien.scrollIntoViewIfNeeded()
  const [popup] = await Promise.all([context.waitForEvent('page'), lien.click()])
  await popup.waitForLoadState()
  const url = new URL(popup.url())
  await popup.close()
  expect(url.searchParams.get('ecran')).toBe('Fil vert')
  expect(url.searchParams.get('contexte')).toMatch(/^Écran : Fil vert\nVersion : (dev|[0-9a-f]{7})\n/)
  expect(urls).toHaveLength(1)

  await context.setOffline(true)
  try {
    await expect(lien).toContainText("Pas de connexion pour l'instant")
    await lien.click()
    await expect(page.getByRole('status').filter({ hasText: 'Pas de connexion' })).toBeVisible()
    expect(urls).toHaveLength(1)
  } finally {
    await context.setOffline(false)
  }
  expect(await violationsPage(page)).toEqual([])
  expect(violations).toEqual([])
})

test('mise à jour v1 → v2 : bandeau sans rechargement forcé, puis v2 chargée et IndexedDB intacte', async ({ context, page }) => {
  const violations: string[] = []
  await surveiller(context, violations)
  await ouvrirControlee(page)
  await ajouterIdee(page, 'idée avant maj', 1)
  const titre = page.getByRole('heading', { level: 1, name: 'Guide de vie', exact: true })
  await expect(titre).toBeVisible()
  await page.evaluate(() => ((window as unknown as { __vivant: number }).__vivant = 1))
  const bandeau = page.getByText(TEXTE_BANDEAU)
  await expect(bandeau).toHaveCount(0)

  // Nouvelle version déployée ; un second onglet ouvert sur la v1.
  serveur.servir(DOSSIERS.v2)
  const page2 = await context.newPage()
  await page2.goto(serveur.url)
  await expect(page2.getByRole('heading', { level: 1, name: 'Guide de vie', exact: true })).toBeVisible()
  await page2.evaluate(() => ((window as unknown as { __vivant: number }).__vivant = 1))

  await page.reload() // « je rouvre l'appli »
  await expect(bandeau).toBeVisible({ timeout: 20_000 })
  await expect(page.getByRole('button', { name: 'Mettre à jour' })).toBeVisible()
  await expect(titre).toBeVisible() // toujours la v1 tant que je n'ai pas touché
  await page.evaluate(() => ((window as unknown as { __vivant: number }).__vivant = 1))
  await expect(page2.getByText(TEXTE_BANDEAU)).toBeVisible({ timeout: 20_000 })

  // Saisie en cours dans les deux onglets : aucun rechargement tout seul.
  await champIdee(page).fill('saisie en cours')
  await champIdee(page2).fill('saisie autre onglet')
  await page.waitForTimeout(4000)
  expect(await page.evaluate(() => (window as unknown as { __vivant?: number }).__vivant)).toBe(1)
  expect(await page2.evaluate(() => (window as unknown as { __vivant?: number }).__vivant)).toBe(1)
  await expect(champIdee(page)).toHaveValue('saisie en cours')
  await expect(champIdee(page2)).toHaveValue('saisie autre onglet')
  await expect(bandeau).toBeVisible()
  await champIdee(page).fill('')

  // Le geste : la v2 se charge, les données sont là, le bandeau a disparu.
  await Promise.all([page.waitForEvent('load', { timeout: 20_000 }), page.getByRole('button', { name: 'Mettre à jour' }).click()])
  await expect(page.getByRole('heading', { level: 1, name: 'Guide de vie v2', exact: true })).toBeVisible({ timeout: 15_000 })
  await expect(page.getByText('Idées à trier (1)')).toBeVisible()
  await expect(bandeau).toHaveCount(0)
  const idb = await page.evaluate(async () => {
    const dbs = await indexedDB.databases()
    return dbs.map((d) => d.name)
  })
  expect(idb).toContain('guide-de-vie')

  // L'autre onglet n'a pas été rechargé de force.
  await page2.waitForTimeout(2500)
  expect(await page2.evaluate(() => (window as unknown as { __vivant?: number }).__vivant)).toBe(1)
  await expect(champIdee(page2)).toHaveValue('saisie autre onglet')
  await Promise.all([page2.waitForEvent('load', { timeout: 20_000 }), page2.getByRole('button', { name: 'Mettre à jour' }).click()])
  await expect(page2.getByRole('heading', { level: 1, name: 'Guide de vie v2', exact: true })).toBeVisible({ timeout: 15_000 })

  // La v2 est aussi disponible hors connexion, et on peut encore écrire.
  await context.setOffline(true)
  await page.reload()
  await expect(page.getByRole('heading', { level: 1, name: 'Guide de vie v2', exact: true })).toBeVisible()
  await expect(page.getByText('Idées à trier (1)')).toBeVisible()
  await context.setOffline(false)
  expect(violations).toEqual([])
})
