import { readFile } from 'node:fs/promises'
import { expect, test, type BrowserContext, type Page } from '@playwright/test'
import { DOSSIERS } from './dossiers.ts'
import { Serveur } from './serveur.ts'

/**
 * Mise à jour RÉELLE de la base, schéma v1 → v2 (fonctionnalité 3, premier changement de schéma sur les données de B),
 * sur les builds de production : l'ancienne version en ligne (`COMMIT_SCHEMA_V1`, base v1, export format 1) puis le
 * code actuel (base v2, export format 3 depuis F5 : champs « Ma situation » non indexés, base toujours v2), servis à la
 * même adresse comme un déploiement GitHub Pages.
 *
 * Des questions, réponses et idées sont créées dans l'ancienne appli (à la main et par import d'un export format 1
 * qui remplit toutes les tables) ; après « Mettre à jour », tout doit être identique, octet pour octet, dans IndexedDB.
 * Chaque test a son serveur (port, donc origine et IndexedDB, à lui).
 */
test.describe.configure({ mode: 'default' })

const TEXTE_BANDEAU = "Une nouvelle version de l'appli est prête."
const TITRE = 'Guide de vie'
const TABLES_V1 = [
  'questions',
  'rattachements',
  'reponses',
  'reponseVersions',
  'classementVersions',
  'contradictions',
  'astuces',
  'soutiens',
  'evaluationsScience',
  'idees',
]

type Brut = { version: number; tables: Record<string, Record<string, unknown>[]> }

/** Sans feuille de partage : l'export se télécharge (comportement déterministe). */
async function sansPartage(ctx: BrowserContext) {
  await ctx.addInitScript(() => {
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true })
    Object.defineProperty(navigator, 'canShare', { value: undefined, configurable: true })
  })
}

async function ouvrirControlee(page: Page, url: string) {
  await page.goto(url)
  await page.evaluate(() => navigator.serviceWorker.ready)
  if (!(await page.evaluate(() => !!navigator.serviceWorker.controller))) await page.reload()
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true)
  await expect(page.getByRole('heading', { level: 1, name: TITRE, exact: true })).toBeVisible()
}

/** Contenu brut de toutes les tables (API IndexedDB, sans le schéma de l'appli) et version IndexedDB. La connexion est refermée aussitôt. */
async function lireBrut(page: Page): Promise<Brut> {
  return page.evaluate(
    () =>
      new Promise<Brut>((ok, ko) => {
        const r = indexedDB.open('guide-de-vie')
        r.onerror = () => ko(r.error)
        r.onsuccess = () => {
          const base = r.result
          const noms = [...base.objectStoreNames]
          const tx = base.transaction(noms, 'readonly')
          const tables: Brut['tables'] = {}
          for (const n of noms) {
            const g = tx.objectStore(n).getAll()
            g.onsuccess = () => (tables[n] = g.result)
          }
          tx.oncomplete = () => {
            const version = base.version
            base.close()
            ok({ version, tables })
          }
          tx.onerror = () => ko(tx.error)
        }
      }),
  )
}

const trier = (fiches: Record<string, unknown>[] = []) =>
  [...fiches].sort((a, b) => String(a.id ?? a.cle).localeCompare(String(b.id ?? b.cle)))

async function versSauvegarde(page: Page) {
  await page.evaluate(() => (location.hash = '#/sauvegarde'))
  await expect(page.getByRole('heading', { level: 1, name: 'Sauvegarde' })).toBeVisible()
}

async function exporter(page: Page): Promise<string> {
  await versSauvegarde(page)
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Exporter maintenant' }).click()])
  return readFile((await dl.path())!, 'utf8')
}

async function fusionnerFichier(page: Page, texte: string) {
  await versSauvegarde(page)
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Fusionner avec mes données' }).click()])
  await chooser.setFiles({ name: 'sauvegarde.json', mimeType: 'application/json', buffer: Buffer.from(texte) })
}

/** Export format 1 qui remplit toutes les tables (champs facultatifs, suppressions, cycles passés, texte spécial). */
function exportFormat1(): string {
  const il = (heures: number) => new Date(Date.now() - heures * 3_600_000).toISOString()
  const m = (id: string, h: number, extra: Record<string, unknown>) => ({ id, creeLe: il(h + 1), modifieLe: il(h), ...extra })
  const donnees = {
    questions: [m('imp-q1', 50, { texte: 'Question importée « 🌱 » œuvre ?' }), m('imp-q2', 49, { texte: 'Supprimée', supprimeLe: il(49) })],
    rattachements: [
      m('racine>imp-q1', 50, { questionId: 'imp-q1', parentId: 'racine', ordre: 99 }),
      m('imp-r1>imp-q2', 40, {
        questionId: 'imp-q2',
        parentId: 'imp-r1',
        ordre: 0,
        via: 'approfondir',
        evenements: [
          { type: 'fait', le: il(48) },
          { type: 'retire', le: il(45) },
        ],
      }),
    ],
    reponses: [m('imp-r1', 48, { questionId: 'imp-q1' }), m('imp-r2', 48, { questionId: 'imp-q1' })],
    reponseVersions: [
      { id: 'imp-v1', reponseId: 'imp-r1', texte: 'Réponse importée\nsur deux lignes', pourquoi: 'parce que', creeLe: il(48) },
      { id: 'imp-v2', reponseId: 'imp-r2', texte: 'Autre réponse', pourquoi: '', raison: 'relu', via: 'idee', creeLe: il(47) },
    ],
    classementVersions: [{ id: 'imp-c1', questionId: 'imp-q1', ordre: ['imp-r1', '?', 'imp-r2'], ecartees: [], creeLe: il(46) }],
    contradictions: [m('imp-r1~imp-r2', 44, { a: 'imp-r1', b: 'imp-r2', note: 'à voir' })],
    astuces: [m('imp-a1', 43, { situation: 'Stress', astuce: 'Respirer', pourquoi: 'Vague', declencheurs: ['stress', 'peur'] })],
    soutiens: [m('imp-a1>imp-r1', 42, { astuceId: 'imp-a1', reponseId: 'imp-r1' })],
    evaluationsScience: [
      {
        id: 'imp-e1',
        cible: 'reponse',
        cibleId: 'imp-r1',
        niveau: 'soutenu',
        justification: 'méta-analyse',
        sources: [{ texte: 'Étude', url: 'https://exemple.org/a?b=c', verifiee: false }],
        origine: 'ia',
        creeLe: il(41),
      },
    ],
    idees: [m('imp-i1', 40, { texte: 'Idée importée' })],
  }
  return JSON.stringify({ app: 'guide-de-vie', schemaVersion: 1, exporteLe: il(1), donnees })
}

/** Une réponse écrite à la main dans l'écran d'une question. */
async function ajouterReponse(page: Page, texte: string, n1: boolean) {
  await page.getByRole('button', { name: /Écrire ta première réponse|Ajouter une réponse/ }).click()
  const d = page.getByRole('dialog', { name: 'Nouvelle réponse' })
  await d.getByRole('textbox', { name: 'Réponse', exact: true }).fill(texte)
  await d.getByRole('checkbox', { name: "C'est ma réponse n°1" }).setChecked(n1)
  await d.getByRole('button', { name: 'Ajouter', exact: true }).click()
  await expect(d).toHaveCount(0)
}

test('mise à jour de la base v1 → v2 avec des données : tout est intact, export format 3 réimportable, ancien export format 1 importable', async ({ browser, context, page }) => {
  test.setTimeout(150_000)
  const serveur = new Serveur()
  const ancienServeur = new Serveur()
  await serveur.demarrer(DOSSIERS.ancienne)
  await ancienServeur.demarrer(DOSSIERS.ancienne)
  try {
    await sansPartage(context)
    const erreurs: string[] = []
    page.on('pageerror', (e) => erreurs.push(e.message))

    /* ---- 1. L'ancienne appli (base v1) : données saisies à la main + import d'un export format 1 complet. ---- */
    await ouvrirControlee(page, serveur.url)
    await page.getByRole('textbox', { name: 'Noter une idée ou une question' }).fill('Idée notée avant la mise à jour')
    await page.getByRole('button', { name: 'Ajouter', exact: true }).click()
    await expect(page.getByText('Idées à trier (1)')).toBeVisible()
    await page.evaluate(() => (location.hash = '#/q/seed-mort'))
    await expect(page.getByRole('heading', { level: 1, name: 'Que penser de la mort ?' })).toBeVisible()
    await ajouterReponse(page, 'Une étape naturelle', true)
    await ajouterReponse(page, 'Un grand mystère', false)
    await fusionnerFichier(page, exportFormat1())
    await expect(page.locator('.sv-message')).toContainText('Fusion faite')
    const exportAncien = await exporter(page)
    expect(JSON.parse(exportAncien).schemaVersion).toBe(1)

    const avant = await lireBrut(page)
    expect(avant.version).toBe(10) // Dexie : version IndexedDB = 10 × version du schéma
    expect(Object.keys(avant.tables)).not.toContain('tags')
    expect(avant.tables.reponses.length).toBeGreaterThanOrEqual(4)
    expect(avant.tables.meta.length).toBeGreaterThan(0)

    /* ---- 2. Déploiement de la nouvelle version ; un second onglet reste ouvert sur l'ancienne. ---- */
    serveur.servir(DOSSIERS.v1)
    const autreOnglet = await context.newPage()
    await autreOnglet.goto(serveur.url) // servi par l'ancien service worker : encore l'ancienne appli
    await expect(autreOnglet.getByRole('heading', { level: 1, name: TITRE, exact: true })).toBeVisible()

    await page.evaluate(() => (location.hash = '#/'))
    await page.reload()
    await expect(page.getByText(TEXTE_BANDEAU)).toBeVisible({ timeout: 20_000 })
    await Promise.all([page.waitForEvent('load', { timeout: 20_000 }), page.getByRole('button', { name: 'Mettre à jour' }).click()])
    await expect(page.getByRole('heading', { level: 1, name: TITRE, exact: true })).toBeVisible({ timeout: 15_000 })
    await expect(page.getByText(TEXTE_BANDEAU)).toHaveCount(0)

    /* ---- 3. La base est passée en v2, sans rien perdre ni changer. ---- */
    await expect.poll(async () => (await lireBrut(page)).version, { timeout: 15_000 }).toBe(20)
    const apres = await lireBrut(page)
    expect(Object.keys(apres.tables).sort()).toEqual([...Object.keys(avant.tables), 'tags', 'questionTags'].sort())
    for (const t of Object.keys(avant.tables)) expect(trier(apres.tables[t]), t).toEqual(trier(avant.tables[t]))
    expect(apres.tables.tags).toEqual([])
    expect(apres.tables.questionTags).toEqual([])

    // Et l'appli les affiche.
    await expect(page.getByText('Idées à trier (2)')).toBeVisible()
    await expect(page.getByRole('region', { name: 'Mes grandes questions' }).getByText('Question importée « 🌱 » œuvre ?')).toBeVisible()
    await page.evaluate(() => (location.hash = '#/q/seed-mort'))
    await expect(page.getByRole('heading', { level: 1, name: 'Que penser de la mort ?' })).toBeVisible()
    await expect(page.locator('ol.liste-rep')).toContainText('Une étape naturelle')
    await expect(page.locator('ol.liste-rep')).toContainText('Un grand mystère')

    /* ---- 4. Export format 3 (F5), réimporté : rien ne change. ---- */
    const exportNouveau = await exporter(page)
    const json = JSON.parse(exportNouveau)
    expect(json.schemaVersion).toBe(3)
    expect(json.donnees.tags).toEqual([])
    expect(json.donnees.questionTags).toEqual([])
    for (const t of TABLES_V1) expect(trier(json.donnees[t]), t).toEqual(trier(apres.tables[t]))
    await fusionnerFichier(page, exportNouveau)
    await expect(page.locator('.sv-message')).toContainText('Rien de nouveau')

    /* ---- 5. L'export fait par l'ancienne appli s'importe encore (Fusionner) : rien de nouveau, rien de perdu. ---- */
    await fusionnerFichier(page, exportAncien)
    await expect(page.locator('.sv-message')).toContainText('Rien de nouveau')
    const fin = await lireBrut(page)
    for (const t of TABLES_V1) expect(trier(fin.tables[t]), t).toEqual(trier(apres.tables[t]))

    /*
     * ---- 6. L'onglet resté sur l'ancienne version n'a rien bloqué ; il écrit encore (Dexie 4 rouvre la base v2 sans
     * la connaître), puis un rechargement l'amène à la v2 avec toutes les données. ----
     */
    await autreOnglet.getByRole('textbox', { name: 'Noter une idée ou une question' }).fill('Notée dans l’ancien onglet')
    await autreOnglet.getByRole('button', { name: 'Ajouter', exact: true }).click()
    await expect(autreOnglet.getByText('Idées à trier (3)')).toBeVisible()
    await autreOnglet.reload()
    await expect(autreOnglet.getByRole('heading', { level: 1, name: TITRE, exact: true })).toBeVisible({ timeout: 15_000 })
    await expect(autreOnglet.getByText('Idées à trier (3)')).toBeVisible()
    const avecAncienOnglet = await lireBrut(autreOnglet)
    expect(avecAncienOnglet.version).toBe(20)
    expect(avecAncienOnglet.tables.idees.map((i) => i.texte)).toContain('Notée dans l’ancien onglet')
    expect(erreurs).toEqual([])

    /*
     * ---- 6 bis. F5 « Ma situation » sur le build de production : écrite dans la base v2 (aucune montée de version),
     * présente dans l'export format 3, réimport sans effet. ----
     */
    await page.evaluate(() => (location.hash = '#/q/seed-mort'))
    await expect(page.getByRole('heading', { level: 1, name: 'Que penser de la mort ?' })).toBeVisible()
    await page.getByRole('button', { name: 'Ajouter ma situation' }).click()
    const feuille = page.getByRole('dialog', { name: 'Ma situation' })
    await feuille.getByRole('textbox').fill('Situation inventée pour le test')
    await feuille.getByRole('button', { name: 'Enregistrer' }).click()
    await expect(feuille).toHaveCount(0)
    await expect(page.locator('.ma-situation')).toContainText('Situation inventée pour le test')
    const avecSituation = await lireBrut(page)
    expect(avecSituation.version).toBe(20)
    expect(avecSituation.tables.questions.find((q) => q.id === 'seed-mort')).toMatchObject({ contexte: 'Situation inventée pour le test' })
    const exportF3 = await exporter(page)
    expect(JSON.parse(exportF3).schemaVersion).toBe(3)
    expect(JSON.parse(exportF3).donnees.questions.find((q: { id: string }) => q.id === 'seed-mort')).toMatchObject({
      contexte: 'Situation inventée pour le test',
    })
    await fusionnerFichier(page, exportF3)
    await expect(page.locator('.sv-message')).toContainText('Rien de nouveau')

    /* ---- 7. Un export format 3 dans une appli pas encore à jour : refusé proprement, rien n'est modifié (CA-74, CA-90). ---- */
    const ancienCtx = await browser.newContext()
    try {
      const ancienne = await ancienCtx.newPage()
      await ancienne.goto(ancienServeur.url)
      await expect(ancienne.getByRole('heading', { level: 1, name: TITRE, exact: true })).toBeVisible()
      await fusionnerFichier(ancienne, exportF3)
      await expect(ancienne.getByRole('alert')).toContainText("Mets l'appli à jour")
      const brut = await lireBrut(ancienne)
      expect(brut.version).toBe(10)
      expect(brut.tables.idees).toEqual([])
    } finally {
      await ancienCtx.close()
    }
  } finally {
    await serveur.arreter()
    await ancienServeur.arreter()
  }
})
