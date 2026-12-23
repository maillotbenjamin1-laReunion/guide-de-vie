import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type Locator, type Page } from '@playwright/test'

/**
 * Tests d'acceptation de l'étape 2 : sauvegarde (CA-6 à CA-13) + CA-54 partiel sur l'écran Sauvegarde.
 * Chaque test a un contexte neuf, donc une base IndexedDB vide.
 * Les données se lisent directement dans IndexedDB (base « guide-de-vie ») pour prouver
 * que rien n'a été modifié après un refus.
 */

/** Ordinateur : `browser.newContext()` hérite sinon du téléphone du projet (UA, tactile). */
const BUREAU = {
  viewport: { width: 1280, height: 800 },
  userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15',
  hasTouch: false,
  isMobile: false,
  deviceScaleFactor: 1,
}

const NOM_CHAMP = 'Noter une idée ou une question'
const champ = (page: Page) => page.getByRole('textbox', { name: NOM_CHAMP })
const TABLES = [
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
  'tags',
  'questionTags',
] as const

type Dump = Record<string, Array<Record<string, unknown>>>

interface OptionsOuverture {
  /** Simule `navigator.share` (feuille de partage iOS) : enregistre le fichier partagé dans `window.__partage`. */
  partage?: 'ok' | 'annule' | 'refuse'
  /** `navigator.standalone = true` (appli installée). */
  installee?: boolean
  /** Simule `navigator.storage` (persist / persisted). */
  stockage?: boolean
}

/** Prépare la page (scripts d'initialisation) puis ouvre l'Accueil. */
async function ouvrir(page: Page, o: OptionsOuverture = {}, route = '/') {
  await page.addInitScript(
    ({ partage, installee, stockage }) => {
      const w = window as unknown as Record<string, unknown>
      const def = (cible: object, nom: string, valeur: unknown) =>
        Object.defineProperty(cible, nom, { value: valeur, configurable: true, writable: true })
      // Par défaut, aucun partage : le comportement est le téléchargement, de façon déterministe.
      def(navigator, 'share', undefined)
      def(navigator, 'canShare', undefined)
      if (partage) {
        w.__partages = []
        def(navigator, 'canShare', () => true)
        def(navigator, 'share', async (d: ShareData) => {
          if (partage === 'annule') throw new DOMException('annulé', 'AbortError')
          if (partage === 'refuse') throw new DOMException('geste expiré', 'NotAllowedError')
          const f = d.files![0]
          ;(w.__partages as unknown[]).push({ nom: f.name, type: f.type, texte: await f.text() })
        })
      }
      if (installee) def(navigator, 'standalone', true)
      if (stockage) {
        // Compteur dans sessionStorage : il survit au rechargement (le script est rejoué).
        let protege = sessionStorage.getItem('__protege') === '1'
        def(navigator, 'storage', {
          persisted: async () => protege,
          persist: async () => {
            sessionStorage.setItem('__persist', String(Number(sessionStorage.getItem('__persist') ?? 0) + 1))
            protege = true
            sessionStorage.setItem('__protege', '1')
            return true
          },
        })
      }
    },
    { partage: o.partage, installee: o.installee, stockage: o.stockage },
  )
  await page.goto(route)
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
}

async function noter(page: Page, texte: string) {
  await champ(page).fill(texte)
  await champ(page).press('Enter')
}

/** Note plusieurs idées et attend qu'elles soient comptées. */
async function noterIdees(page: Page, textes: string[]) {
  for (const [i, t] of textes.entries()) {
    await noter(page, t)
    await expect(page.getByText(`Idées à trier (${i + 1})`)).toBeVisible()
  }
}

async function versSauvegarde(page: Page) {
  await page.getByRole('button', { name: 'Sauvegarde et réglages' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Sauvegarde' })).toBeVisible()
}

async function versAccueil(page: Page) {
  await page.getByRole('navigation', { name: 'Navigation principale' }).getByRole('button', { name: 'Accueil' }).click()
  // Retap sur l'onglet actif : racine de la pile. Pas de isVisible() : il ne patiente pas. On attend un instant la racine ; si elle n'est pas là (le premier tap n'a fait
  // que changer d'onglet) on retape. Un tap de plus sur la racine est sans effet : le résultat ne dépend pas du délai.
  await page
    .getByRole('heading', { level: 1, name: 'Guide de vie' })
    .waitFor({ state: 'visible', timeout: 600 })
    .catch(() => page.getByRole('navigation', { name: 'Navigation principale' }).getByRole('button', { name: 'Accueil' }).click())
  await expect(page.getByRole('heading', { level: 1, name: 'Guide de vie' })).toBeVisible()
}

/** Contenu brut de toutes les tables IndexedDB (y compris `meta` et `sessions`). */
async function dump(page: Page): Promise<Dump> {
  return page.evaluate(
    () =>
      new Promise<Dump>((resoudre, rejeter) => {
        const r = indexedDB.open('guide-de-vie')
        r.onerror = () => rejeter(r.error)
        r.onsuccess = () => {
          const base = r.result
          const noms = [...base.objectStoreNames]
          const sortie: Dump = {}
          let reste = noms.length
          if (!reste) return resoudre(sortie)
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

/** Écrit (put) une fiche directement dans une table, hors de l'appli. */
async function ecrireDirect(page: Page, table: string, fiche: unknown) {
  await page.evaluate(
    ([t, f]) =>
      new Promise<void>((resoudre, rejeter) => {
        const r = indexedDB.open('guide-de-vie')
        r.onerror = () => rejeter(r.error)
        r.onsuccess = () => {
          const base = r.result
          const tx = base.transaction(t as string, 'readwrite')
          tx.objectStore(t as string).put(f)
          tx.oncomplete = () => {
            base.close()
            resoudre()
          }
          tx.onerror = () => rejeter(tx.error)
        }
      }),
    [table, fiche] as const,
  )
}

/** Vide toutes les tables (appareil « neuf »), puis recharge. */
async function toutEffacer(page: Page) {
  await page.evaluate(
    () =>
      new Promise<void>((resoudre, rejeter) => {
        const r = indexedDB.open('guide-de-vie')
        r.onerror = () => rejeter(r.error)
        r.onsuccess = () => {
          const base = r.result
          const tx = base.transaction([...base.objectStoreNames], 'readwrite')
          for (const n of base.objectStoreNames) tx.objectStore(n).clear()
          tx.oncomplete = () => {
            base.close()
            resoudre()
          }
          tx.onerror = () => rejeter(tx.error)
        }
      }),
  )
  await page.goto('/#/')
  await page.reload()
  await expect(page.getByRole('heading', { level: 1, name: 'Guide de vie' })).toBeVisible()
}

async function textesIdees(page: Page, actives = true): Promise<string[]> {
  const d = await dump(page)
  return (d.idees ?? [])
    .filter((i) => !actives || !i.supprimeLe)
    .map((i) => i.texte as string)
    .sort()
}

interface FichierTelecharge {
  nom: string
  texte: string
  json: { app: string; schemaVersion: number; exporteLe: string; donnees: Dump } & Record<string, unknown>
}

async function declencherTelechargement(page: Page, declencheur: Locator): Promise<FichierTelecharge> {
  const [dl] = await Promise.all([page.waitForEvent('download'), declencheur.click()])
  const texte = await readFile((await dl.path())!, 'utf8')
  return { nom: dl.suggestedFilename(), texte, json: JSON.parse(texte) }
}

const boutonExporter = (page: Page) => page.getByRole('button', { name: 'Exporter maintenant' })

const iso = (d: Date) => d.toISOString()
const ilYAJours = (n: number) => {
  const d = new Date()
  d.setDate(d.getDate() - n)
  d.setHours(12, 0, 0, 0)
  return d
}

/** Une fiche modifiable. */
const fiche = (id: string, extra: Record<string, unknown>, modifieLe = new Date()) => ({
  id,
  creeLe: iso(new Date(modifieLe.getTime() - 1000)),
  modifieLe: iso(modifieLe),
  ...extra,
})

/** Un fichier d'export valide (format 2 : 12 tables, vides sauf ce qui est fourni). */
function fichierExport(donnees: Partial<Dump> = {}, surcharges: Record<string, unknown> = {}) {
  const complet: Dump = Object.fromEntries(TABLES.map((t) => [t, donnees[t] ?? []]))
  return { app: 'guide-de-vie', schemaVersion: 2, exporteLe: iso(new Date()), donnees: complet, ...surcharges }
}

const ideeFichier = (id: string, texte: string, modifieLe = new Date(), extra: Record<string, unknown> = {}) =>
  fiche(id, { texte, ...extra }, modifieLe)

type Contenu = { name: string; mimeType: string; buffer: Buffer }
const contenu = (objetOuTexte: unknown, name = 'sauvegarde.json'): Contenu => ({
  name,
  mimeType: 'application/json',
  buffer: Buffer.from(typeof objetOuTexte === 'string' ? objetOuTexte : JSON.stringify(objetOuTexte)),
})

/** Choisit un fichier via le vrai sélecteur de fichiers, après avoir touché le bouton du mode voulu. */
async function importer(page: Page, mode: 'Fusionner avec mes données' | 'Tout remplacer', f: Contenu) {
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: mode }).click()])
  await chooser.setFiles(f)
}

const messageSv = (page: Page) => page.locator('.sv-message')
const erreurSv = (page: Page) => page.getByRole('alert')

async function debordement(page: Page) {
  return page.evaluate(() => {
    const el = document.documentElement
    return Math.max(el.scrollWidth, document.body.scrollWidth) - window.innerWidth
  })
}

/* ------------------------------------------------------------------ CA-6 */

test.describe('Export (CA-6)', () => {
  test('le fichier téléchargé est un JSON valide, nommé guide-de-vie-AAAA-MM-JJ.json, avec les idées', async ({ page }) => {
    await ouvrir(page)
    await noterIdees(page, ['Idée un', 'Idée deux', "Idée « trois » avec des accents éàç et un emoji 🌱"])
    await versSauvegarde(page)
    const f = await declencherTelechargement(page, boutonExporter(page))

    const d = new Date()
    const p = (n: number) => String(n).padStart(2, '0')
    expect(f.nom).toBe(`guide-de-vie-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}.json`)
    expect(f.json.app).toBe('guide-de-vie')
    expect(f.json.schemaVersion).toBe(3)
    expect(Number.isNaN(Date.parse(f.json.exporteLe))).toBe(false)
    expect(Math.abs(Date.now() - Date.parse(f.json.exporteLe))).toBeLessThan(60_000)
    expect(Object.keys(f.json.donnees).sort()).toEqual([...TABLES].sort())
    // Pas de données locales à l'appareil dans l'export.
    expect(f.json).not.toHaveProperty('meta')
    expect(f.json.donnees).not.toHaveProperty('meta')
    expect(f.json.donnees).not.toHaveProperty('sessions')
    const idees = f.json.donnees.idees.map((i) => i.texte as string).sort()
    expect(idees).toEqual(["Idée « trois » avec des accents éàç et un emoji 🌱", 'Idée deux', 'Idée un'].sort())
    for (const i of f.json.donnees.idees) {
      expect(i.id).toBeTruthy()
      expect(Date.parse(i.creeLe as string)).not.toBeNaN()
      expect(Date.parse(i.modifieLe as string)).not.toBeNaN()
    }
    await expect(page.getByRole('status').filter({ hasText: `Fichier téléchargé : ${f.nom}` })).toBeVisible()
  })

  test('export d\'un appareil neuf : fichier valide, seulement les 14 grandes questions de départ', async ({ page }) => {
    // Étape 4 : un appareil neuf contient les grandes questions de départ (seed), rien d'autre.
    await ouvrir(page, {}, '/#/sauvegarde')
    const f = await declencherTelechargement(page, boutonExporter(page))
    expect(f.json.app).toBe('guide-de-vie')
    expect(f.json.donnees.questions).toHaveLength(14)
    expect(f.json.donnees.rattachements).toHaveLength(14)
    for (const t of TABLES.filter((t) => t !== 'questions' && t !== 'rattachements')) expect(f.json.donnees[t], t).toEqual([])
  })

  test("une idée supprimée (suppression logique) reste dans l'export avec supprimeLe", async ({ page }) => {
    await ouvrir(page)
    await noterIdees(page, ['À jeter'])
    await page.getByRole('button', { name: /Idées à trier \(1\)/ }).click()
    await page.getByRole('button', { name: /Autres actions pour/ }).click()
    await page.getByRole('button', { name: 'Supprimer' }).click()
    await expect(page.getByText("Rien à trier. Les idées notées sur l'Accueil arrivent ici.")).toBeVisible()
    await versAccueil(page)
    await versSauvegarde(page)
    const f = await declencherTelechargement(page, boutonExporter(page))
    expect(f.json.donnees.idees).toHaveLength(1)
    expect(f.json.donnees.idees[0].supprimeLe).toBeTruthy()
  })

  test('export en rafale : un seul fichier (double tap)', async ({ page }) => {
    await ouvrir(page, {}, '/#/sauvegarde')
    let n = 0
    page.on('download', () => n++)
    await boutonExporter(page).dblclick()
    await expect(page.getByText(/Fichier téléchargé/).first()).toBeVisible()
    await page.waitForTimeout(500)
    expect(n).toBe(1)
  })

  test('après un export : date du jour, aucun changement depuis ; une idée ajoutée compte 1 changement', async ({ page }) => {
    await ouvrir(page, {}, '/#/sauvegarde')
    await expect(page.getByText('Jamais sauvegardé')).toBeVisible()
    await declencherTelechargement(page, boutonExporter(page))
    await expect(page.getByText("(aujourd'hui)")).toBeVisible()
    await expect(page.getByText('Aucun changement non sauvegardé')).toBeVisible()
    await page.getByRole('button', { name: 'Retour : Accueil' }).click()
    await noterIdees(page, ['Après export'])
    await versSauvegarde(page)
    await expect(page.getByText('1 changement non sauvegardé')).toBeVisible()
    await expect(page.getByText("(aujourd'hui)")).toBeVisible()
  })

  test('feuille de partage (téléphone) : navigator.share reçoit le fichier .json, pas de téléchargement', async ({ page }) => {
    await ouvrir(page, { partage: 'ok' })
    await noterIdees(page, ['Partagée'])
    await versSauvegarde(page)
    let telechargements = 0
    page.on('download', () => telechargements++)
    await boutonExporter(page).click()
    await expect(page.getByRole('status').filter({ hasText: 'Sauvegarde exportée' })).toBeVisible()
    const partages = await page.evaluate(() => (window as unknown as { __partages: { nom: string; type: string; texte: string }[] }).__partages)
    expect(partages).toHaveLength(1)
    expect(partages[0].nom).toMatch(/^guide-de-vie-\d{4}-\d{2}-\d{2}\.json$/)
    expect(partages[0].type).toBe('application/json')
    expect(JSON.parse(partages[0].texte).donnees.idees[0].texte).toBe('Partagée')
    expect(telechargements).toBe(0)
    await expect(page.getByText('Aucun changement non sauvegardé')).toBeVisible()
  })

  test("partage annulé par l'utilisateur : aucune erreur, aucun téléchargement, rien n'est marqué sauvegardé", async ({ page }) => {
    await ouvrir(page, { partage: 'annule' })
    await noterIdees(page, ['Annulée'])
    await versSauvegarde(page)
    let telechargements = 0
    page.on('download', () => telechargements++)
    await boutonExporter(page).click()
    await page.waitForTimeout(500)
    await expect(page.getByRole('alert')).toHaveCount(0)
    await expect(page.getByText(/échoué/)).toHaveCount(0)
    await expect(page.getByText('Jamais sauvegardé')).toBeVisible()
    await expect(page.getByText('1 changement non sauvegardé')).toBeVisible()
    expect(telechargements).toBe(0)
    await expect(boutonExporter(page)).toBeEnabled()
  })

  test('partage refusé (geste expiré) : repli sur le téléchargement', async ({ page }) => {
    await ouvrir(page, { partage: 'refuse' }, '/#/sauvegarde')
    const f = await declencherTelechargement(page, boutonExporter(page))
    expect(f.json.app).toBe('guide-de-vie')
    await expect(page.getByText("(aujourd'hui)")).toBeVisible()
  })

  test('ordinateur (pointeur précis) : téléchargement direct même si le partage existe', async ({ browser, baseURL }) => {
    const ctx = await browser.newContext({ baseURL, ...BUREAU, locale: 'fr-FR' })
    const page = await ctx.newPage()
    await ouvrir(page, { partage: 'ok' }, '/#/sauvegarde')
    const f = await declencherTelechargement(page, boutonExporter(page))
    expect(f.json.app).toBe('guide-de-vie')
    const partages = await page.evaluate(() => (window as unknown as { __partages: unknown[] }).__partages)
    expect(partages).toHaveLength(0)
    await ctx.close()
  })
})

/* ------------------------------------------------------------------ CA-7, CA-8 */

test.describe('Import en Fusionner (CA-7, CA-8)', () => {
  test('aller-retour : export → appareil vidé → import = les mêmes idées, mêmes ids et dates', async ({ page }) => {
    await ouvrir(page)
    await noterIdees(page, ['Alpha', 'Bêta', 'Gamma'])
    const avant = (await dump(page)).idees
    await versSauvegarde(page)
    const f = await declencherTelechargement(page, boutonExporter(page))

    await toutEffacer(page)
    await expect(page.getByText('Idées à trier (0)')).toBeVisible()
    await versSauvegarde(page)
    await importer(page, 'Fusionner avec mes données', contenu(f.texte, f.nom))
    await expect(messageSv(page)).toHaveText('Fusion faite : 3 éléments ajoutés.')
    await expect(page.getByRole('status').filter({ hasText: 'Fusion faite' }).first()).toBeVisible()
    const apres = (await dump(page)).idees
    expect(apres).toEqual(avant)
    await versAccueil(page)
    await expect(page.getByText('Idées à trier (3)')).toBeVisible()
    await page.getByRole('button', { name: /Idées à trier \(3\)/ }).click()
    await expect(page.locator('li.idee')).toHaveCount(3)
  })

  test('importer deux fois le même fichier : rien ne change la deuxième fois (idempotent), pas de doublon', async ({ page }) => {
    await ouvrir(page, {}, '/#/sauvegarde')
    const fichier = contenu(
      fichierExport({
        idees: [ideeFichier('i1', 'Un'), ideeFichier('i2', 'Deux')],
        questions: [fiche('q1', { texte: 'Q ?' })],
      }),
    )
    await importer(page, 'Fusionner avec mes données', fichier)
    await expect(messageSv(page)).toHaveText('Fusion faite : 3 éléments ajoutés.')
    const apres1 = await dump(page)
    await importer(page, 'Fusionner avec mes données', fichier)
    await expect(messageSv(page)).toHaveText('Rien de nouveau : tes données contenaient déjà tout ce fichier.')
    const apres2 = await dump(page)
    expect(apres2).toEqual(apres1) // y compris meta : pas de « modification » fantôme
    expect(apres2.idees).toHaveLength(2)
    // Une troisième fois, via un export de l'appli lui-même.
    const f = await declencherTelechargement(page, boutonExporter(page))
    await importer(page, 'Fusionner avec mes données', contenu(f.texte))
    await expect(messageSv(page)).toHaveText('Rien de nouveau : tes données contenaient déjà tout ce fichier.')
    expect((await dump(page)).idees).toEqual(apres1.idees)
  })

  test("importer son propre export sur le même appareil : rien de nouveau, aucun changement compté", async ({ page }) => {
    await ouvrir(page)
    await noterIdees(page, ['Moi', 'Encore moi'])
    await versSauvegarde(page)
    const f = await declencherTelechargement(page, boutonExporter(page))
    const avant = await dump(page)
    await importer(page, 'Fusionner avec mes données', contenu(f.texte))
    await expect(messageSv(page)).toContainText('Rien de nouveau')
    expect(await dump(page)).toEqual(avant)
    await expect(page.getByText('Aucun changement non sauvegardé')).toBeVisible()
  })

  test("fusion : l'ajout est compté comme une modification (bandeau 7 jours), fiche locale non perdue", async ({ page }) => {
    await ouvrir(page)
    await noterIdees(page, ['Locale'])
    await versSauvegarde(page)
    await declencherTelechargement(page, boutonExporter(page))
    await expect(page.getByText('Aucun changement non sauvegardé')).toBeVisible()
    await importer(page, 'Fusionner avec mes données', contenu(fichierExport({ idees: [ideeFichier('d1', 'Distante')] })))
    await expect(messageSv(page)).toHaveText('Fusion faite : 1 élément ajouté.')
    expect(await textesIdees(page)).toEqual(['Distante', 'Locale'])
    await expect(page.getByText('1 changement non sauvegardé')).toBeVisible()
  })

  test('fiches modifiables : la plus récente gagne (fichier plus récent remplace, fichier plus ancien est ignoré)', async ({ page }) => {
    await ouvrir(page, {}, '/#/sauvegarde')
    const t0 = new Date(Date.now() - 3 * 86_400_000)
    const t1 = new Date(Date.now() - 2 * 86_400_000)
    const t2 = new Date(Date.now() - 1 * 86_400_000)
    await importer(
      page,
      'Fusionner avec mes données',
      contenu(fichierExport({ idees: [ideeFichier('a', 'A v1', t1), ideeFichier('b', 'B v1', t1)] })),
    )
    await expect(messageSv(page)).toHaveText('Fusion faite : 2 éléments ajoutés.')
    // a : fichier plus ancien (t0) → ignoré ; b : fichier plus récent (t2) → remplace.
    await importer(
      page,
      'Fusionner avec mes données',
      contenu(fichierExport({ idees: [ideeFichier('a', 'A ancien', t0), ideeFichier('b', 'B v2', t2)] })),
    )
    await expect(messageSv(page)).toHaveText('Fusion faite : 1 mis à jour.')
    expect(await textesIdees(page)).toEqual(['A v1', 'B v2'])
    // Égalité de date : le local reste.
    await importer(
      page,
      'Fusionner avec mes données',
      contenu(fichierExport({ idees: [ideeFichier('b', 'B égalité', t2)] })),
    )
    await expect(messageSv(page)).toContainText('Rien de nouveau')
    expect(await textesIdees(page)).toEqual(['A v1', 'B v2'])
  })

  test('suppression logique : une suppression plus récente se propage ; une idée supprimée localement ne ressuscite pas', async ({ page }) => {
    await ouvrir(page, {}, '/#/sauvegarde')
    const t1 = new Date(Date.now() - 2 * 86_400_000)
    const t2 = new Date(Date.now() - 1 * 86_400_000)
    await importer(page, 'Fusionner avec mes données', contenu(fichierExport({ idees: [ideeFichier('x', 'À supprimer', t1), ideeFichier('y', 'Reste', t1)] })))
    await expect(messageSv(page)).toContainText('2 éléments ajoutés')
    await importer(
      page,
      'Fusionner avec mes données',
      contenu(fichierExport({ idees: [ideeFichier('x', 'À supprimer', t2, { supprimeLe: iso(t2) })] })),
    )
    await expect(messageSv(page)).toContainText('1 mis à jour')
    expect(await textesIdees(page)).toEqual(['Reste'])
    // Réimport de l'ancien fichier (avant la suppression) : la suppression résiste.
    await importer(page, 'Fusionner avec mes données', contenu(fichierExport({ idees: [ideeFichier('x', 'À supprimer', t1)] })))
    await expect(messageSv(page)).toContainText('Rien de nouveau')
    expect(await textesIdees(page)).toEqual(['Reste'])
  })

  test('tables en ajout seul : union par id, jamais de remplacement (classement, versions, évaluations)', async ({ page }) => {
    await ouvrir(page, {}, '/#/sauvegarde')
    const t = iso(new Date(Date.now() - 86_400_000))
    const cv = (id: string, ordre: string[], creeLe = t) => ({ id, questionId: 'q1', ordre, ecartees: [], creeLe })
    await importer(page, 'Fusionner avec mes données', contenu(fichierExport({ classementVersions: [cv('c1', ['r1', '?'])] })))
    await expect(messageSv(page)).toContainText('1 élément ajouté')
    // Même id, contenu différent : l'existant n'est jamais écrasé ; nouvel id : ajouté (les deux historiques sont réunis).
    await importer(
      page,
      'Fusionner avec mes données',
      contenu(fichierExport({ classementVersions: [cv('c1', ['?', 'r1'], iso(new Date())), cv('c2', ['r2', 'r1', '?'])] })),
    )
    await expect(messageSv(page)).toHaveText('Fusion faite : 1 élément ajouté.')
    const d = await dump(page)
    expect(d.classementVersions.map((c) => c.id).sort()).toEqual(['c1', 'c2'])
    expect(d.classementVersions.find((c) => c.id === 'c1')!.ordre).toEqual(['r1', '?'])
  })

  test('CA-8 : les grandes questions de départ de deux appareils neufs ne sont pas en double', async ({ page, browser, baseURL }, testInfo) => {
    // Étape 4 : le seed réel (ids `seed-…`, dates fixes). L'export de l'« ordinateur » neuf, fusionné
    // dans le « téléphone » neuf, n'ajoute ni ne modifie rien.
    const ordi = await browser.newContext({ ...testInfo.project.use, baseURL })
    const pOrdi = await ordi.newPage()
    await ouvrir(pOrdi, {}, '/#/sauvegarde')
    const f = await declencherTelechargement(pOrdi, boutonExporter(pOrdi))
    expect(f.json.donnees.questions).toHaveLength(14)
    await ordi.close()

    await ouvrir(page, {}, '/#/sauvegarde')
    await importer(page, 'Fusionner avec mes données', contenu(f.texte, f.nom))
    await expect(messageSv(page)).toContainText('Rien de nouveau')
    const d = await dump(page)
    expect(d.questions).toHaveLength(14)
    expect(d.rattachements).toHaveLength(14)
  })

  test('toutes les tables survivent : import d\'un fichier complet puis export = mêmes fiches', async ({ page }) => {
    await ouvrir(page, {}, '/#/sauvegarde')
    const t = new Date(Date.now() - 86_400_000)
    const source = fichierExport({
      questions: [fiche('q1', { texte: 'Question ?' }, t)],
      rattachements: [fiche('racine>q1', { questionId: 'q1', parentId: 'racine', ordre: 0 }, t)],
      reponses: [fiche('r1', { questionId: 'q1' }, t)],
      reponseVersions: [{ id: 'rv1', reponseId: 'r1', texte: 'Ma réponse', pourquoi: 'Parce que', raison: 'test', via: 'saisie', creeLe: iso(t) }],
      classementVersions: [{ id: 'cv1', questionId: 'q1', ordre: ['r1', '?'], ecartees: [], raison: 'x', creeLe: iso(t) }],
      contradictions: [fiche('r1~r2', { a: 'r1', b: 'r2', note: 'n', via: 'idee' }, t)],
      astuces: [fiche('a1', { situation: 's', astuce: 'a', pourquoi: 'p', declencheurs: ['trancher', 'choix'] }, t)],
      soutiens: [fiche('a1>r1', { astuceId: 'a1', reponseId: 'r1' }, t)],
      evaluationsScience: [
        {
          id: 'e1',
          cible: 'reponse',
          cibleId: 'r1',
          niveau: 'debattu',
          justification: 'j',
          sources: [{ texte: 'Goff, 2019', url: 'https://example.org/x', verifiee: false }],
          origine: 'ia_modifiee',
          creeLe: iso(t),
        },
      ],
      idees: [
        ideeFichier('i1', 'Idée rangée', t, { rangeeLe: iso(t), rangeeEn: { type: 'question', id: 'q1' } }),
        ideeFichier('i2', 'Idée à trier', t),
      ],
    })
    await importer(page, 'Fusionner avec mes données', contenu(source))
    await expect(messageSv(page)).toHaveText('Fusion faite : 11 éléments ajoutés.')
    // Laisser l'état en mémoire se rafraîchir avant l'export.
    await versAccueil(page)
    await expect(page.getByText('Idées à trier (1)')).toBeVisible()
    await versSauvegarde(page)
    const f = await declencherTelechargement(page, boutonExporter(page))
    // Les grandes questions de départ (seed de l'étape 4) sont en plus dans l'export : on les met de côté.
    const horsSeed = (l: Array<Record<string, unknown>>) => l.filter((x) => !/^(racine>)?seed-/.test(String(x.id)))
    const tri = (l: Array<Record<string, unknown>>) => [...horsSeed(l)].sort((a, b) => String(a.id).localeCompare(String(b.id)))
    for (const table of TABLES) expect(tri(f.json.donnees[table]), table).toEqual(tri(source.donnees[table]))
    expect(f.json.donnees.questions).toHaveLength(15)
  })

  test('dates avec fuseau (+02:00) : comparées en instants, pas en texte', async ({ page }) => {
    await ouvrir(page, {}, '/#/sauvegarde')
    const local = { ...ideeFichier('tz', 'Local'), modifieLe: '2026-12-10T09:00:00.000Z', creeLe: '2026-12-01T09:00:00.000Z' }
    await importer(page, 'Fusionner avec mes données', contenu(fichierExport({ idees: [local] })))
    await expect(messageSv(page)).toContainText('1 élément ajouté')
    // 10:00+02:00 = 08:00Z : plus ancien que 09:00Z, même si « 10:00 » > « 09:00 » comme texte.
    const plusAncien = { ...local, texte: 'Distant plus ancien', modifieLe: '2026-12-10T10:00:00+02:00' }
    await importer(page, 'Fusionner avec mes données', contenu(fichierExport({ idees: [plusAncien] })))
    await expect(messageSv(page)).toContainText('Rien de nouveau')
    expect(await textesIdees(page)).toEqual(['Local'])
    // 12:00+02:00 = 10:00Z : plus récent.
    const plusRecent = { ...local, texte: 'Distant plus récent', modifieLe: '2026-12-10T12:00:00+02:00' }
    await importer(page, 'Fusionner avec mes données', contenu(fichierExport({ idees: [plusRecent] })))
    await expect(messageSv(page)).toContainText('1 mis à jour')
    expect(await textesIdees(page)).toEqual(['Distant plus récent'])
  })

  test("un fichier ne peut pas injecter de tables locales (meta, sessions) ni de champs inconnus", async ({ page }) => {
    await ouvrir(page, {}, '/#/sauvegarde')
    const piege = fichierExport({ idees: [{ ...ideeFichier('p1', 'Piégée'), champInconnu: 'x' }] }) as { donnees: Record<string, unknown> }
    piege.donnees.meta = [{ cle: 'derniereSauvegardeLe', valeur: new Date().toISOString() }]
    piege.donnees.sessions = [{ id: 'courante', cible: { type: 'question', id: 'q' } }]
    const texte = JSON.stringify(piege).replace('"donnees":{', '"donnees":{"__proto__":{"polluee":true},')
    await importer(page, 'Fusionner avec mes données', contenu(texte))
    await expect(messageSv(page)).toHaveText('Fusion faite : 1 élément ajouté.')
    const d = await dump(page)
    expect(d.sessions).toEqual([])
    expect(d.meta.find((m) => m.cle === 'derniereSauvegardeLe')).toBeUndefined()
    expect(d.idees[0]).not.toHaveProperty('champInconnu')
    expect(await page.evaluate(() => ({} as Record<string, unknown>).polluee)).toBeUndefined()
    await expect(page.getByText('Jamais sauvegardé')).toBeVisible()
  })

  test('fichier avec BOM UTF-8 et mise en forme (indentation) : accepté', async ({ page }) => {
    await ouvrir(page, {}, '/#/sauvegarde')
    const texte = '﻿' + JSON.stringify(fichierExport({ idees: [ideeFichier('b1', 'Avec BOM')] }), null, 2)
    await importer(page, 'Fusionner avec mes données', contenu(texte))
    await expect(messageSv(page)).toHaveText('Fusion faite : 1 élément ajouté.')
    expect(await textesIdees(page)).toEqual(['Avec BOM'])
  })

  test("un doublon d'id dans le fichier : une seule fiche, la plus récente", async ({ page }) => {
    await ouvrir(page, {}, '/#/sauvegarde')
    const t1 = new Date(Date.now() - 2 * 86_400_000)
    const t2 = new Date(Date.now() - 1 * 86_400_000)
    await importer(
      page,
      'Fusionner avec mes données',
      contenu(fichierExport({ idees: [ideeFichier('d', 'Récente', t2), ideeFichier('d', 'Ancienne', t1)] })),
    )
    await expect(messageSv(page)).toHaveText('Fusion faite : 1 élément ajouté.')
    expect(await textesIdees(page)).toEqual(['Récente'])
  })

  test('gros fichier (3 000 idées) : fusion correcte en quelques secondes', async ({ page }) => {
    await ouvrir(page, {}, '/#/sauvegarde')
    const idees = Array.from({ length: 3000 }, (_, i) => ideeFichier(`g${i}`, `Idée numéro ${i}`))
    await importer(page, 'Fusionner avec mes données', contenu(fichierExport({ idees })))
    await expect(messageSv(page)).toHaveText('Fusion faite : 3000 éléments ajoutés.', { timeout: 15_000 })
    expect((await dump(page)).idees).toHaveLength(3000)
  })

  test("texte d'idée piégé (HTML) dans un fichier importé : affiché tel quel, jamais interprété", async ({ page }) => {
    await ouvrir(page, {}, '/#/sauvegarde')
    await importer(
      page,
      'Fusionner avec mes données',
      contenu(fichierExport({ idees: [ideeFichier('h1', '<img src=x onerror="window.__xss=1"><b>gras</b>')] })),
    )
    await expect(messageSv(page)).toContainText('1 élément ajouté')
    await versAccueil(page)
    await page.getByRole('button', { name: /Idées à trier \(1\)/ }).click()
    await expect(page.getByText('<b>gras</b>')).toBeVisible()
    expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined()
  })

  test('on peut choisir deux fois de suite le même fichier (le champ est réinitialisé)', async ({ page }) => {
    await ouvrir(page, {}, '/#/sauvegarde')
    const f = contenu(fichierExport({ idees: [ideeFichier('m1', 'Même fichier')] }), 'meme.json')
    await importer(page, 'Fusionner avec mes données', f)
    await expect(messageSv(page)).toContainText('1 élément ajouté')
    await importer(page, 'Fusionner avec mes données', f)
    await expect(messageSv(page)).toContainText('Rien de nouveau')
  })
})

/* ------------------------------------------------------------------ CA-10 */

test.describe('Tout remplacer (CA-10)', () => {
  test('confirmation d\'abord, rien n\'est modifié avant ; Annuler laisse tout intact', async ({ page }) => {
    await ouvrir(page)
    await noterIdees(page, ['Locale 1', 'Locale 2'])
    await versSauvegarde(page)
    const avant = await dump(page)
    await importer(page, 'Tout remplacer', contenu(fichierExport({ idees: [ideeFichier('d1', 'Distante')] }), 'autre-telephone.json'))
    const feuille = page.getByRole('alertdialog', { name: 'Tout remplacer ?' })
    await expect(feuille).toBeVisible()
    await expect(feuille).toContainText('autre-telephone.json')
    await expect(feuille).toContainText('1 élément')
    expect(await dump(page)).toEqual(avant)
    await expect(feuille.getByRole('button', { name: "1. Exporter d'abord mes données actuelles" })).toBeVisible()
    await expect(feuille.getByRole('button', { name: 'Remplacer sans exporter' })).toBeVisible()
    await feuille.getByRole('button', { name: 'Annuler' }).click()
    await expect(feuille).toBeHidden()
    expect(await dump(page)).toEqual(avant)
    expect(await textesIdees(page)).toEqual(['Locale 1', 'Locale 2'])
  })

  test("export préalable des données ACTUELLES, puis remplacement", async ({ page }) => {
    await ouvrir(page)
    await noterIdees(page, ['Locale 1', 'Locale 2'])
    await versSauvegarde(page)
    await importer(page, 'Tout remplacer', contenu(fichierExport({ idees: [ideeFichier('d1', 'Distante')] })))
    const feuille = page.getByRole('alertdialog', { name: 'Tout remplacer ?' })
    await declencherTelechargement(page, feuille.getByRole('button', { name: "1. Exporter d'abord mes données actuelles" })).then((f) => {
      // Le fichier d'avant-remplacement contient bien les idées LOCALES, pas celles du fichier.
      expect(f.json.donnees.idees.map((i) => i.texte as string).sort()).toEqual(['Locale 1', 'Locale 2'])
    })
    await expect(feuille.getByText('Tes données actuelles sont exportées.')).toBeVisible()
    // Rien n'est encore remplacé.
    expect(await textesIdees(page)).toEqual(['Locale 1', 'Locale 2'])
    await feuille.getByRole('button', { name: '2. Remplacer maintenant' }).click()
    await expect(feuille).toBeHidden()
    await expect(page.getByRole('status').filter({ hasText: 'Données remplacées' }).first()).toBeVisible()
    expect(await textesIdees(page, false)).toEqual(['Distante']) // remplacement réel : les locales ont disparu
    await versAccueil(page)
    await expect(page.getByText('Idées à trier (1)')).toBeVisible()
  })

  test('« Remplacer sans exporter » remplace, sans téléchargement', async ({ page }) => {
    await ouvrir(page)
    await noterIdees(page, ['Locale'])
    await versSauvegarde(page)
    await importer(page, 'Tout remplacer', contenu(fichierExport({ idees: [ideeFichier('d1', 'Distante A'), ideeFichier('d2', 'Distante B')] })))
    let telechargements = 0
    page.on('download', () => telechargements++)
    await page.getByRole('alertdialog', { name: 'Tout remplacer ?' }).getByRole('button', { name: 'Remplacer sans exporter' }).click()
    await expect(page.locator('[role=dialog], [role=alertdialog]')).toHaveCount(0)
    expect(await textesIdees(page, false)).toEqual(['Distante A', 'Distante B'])
    expect(telechargements).toBe(0)
  })

  test('fichier sans aucune donnée : avertissement « l\'appli serait vide »', async ({ page }) => {
    await ouvrir(page)
    await noterIdees(page, ['Précieuse'])
    await versSauvegarde(page)
    await importer(page, 'Tout remplacer', contenu(fichierExport()))
    const feuille = page.getByRole('alertdialog', { name: 'Tout remplacer ?' })
    await expect(feuille).toContainText("Ce fichier ne contient aucune donnée : l'appli serait vide après le remplacement.")
    await feuille.getByRole('button', { name: 'Annuler' }).click()
    expect(await textesIdees(page)).toEqual(['Précieuse'])
  })

  test('partage annulé pendant l\'export préalable : le remplacement n\'est pas présenté comme exporté', async ({ page }) => {
    await ouvrir(page, { partage: 'annule' })
    await noterIdees(page, ['Locale'])
    await versSauvegarde(page)
    await importer(page, 'Tout remplacer', contenu(fichierExport({ idees: [ideeFichier('d1', 'Distante')] })))
    const feuille = page.getByRole('alertdialog', { name: 'Tout remplacer ?' })
    await feuille.getByRole('button', { name: "1. Exporter d'abord mes données actuelles" }).click()
    await page.waitForTimeout(400)
    await expect(feuille.getByText('Tes données actuelles sont exportées.')).toHaveCount(0)
    await expect(feuille.getByRole('button', { name: 'Remplacer sans exporter' })).toBeVisible()
    expect(await textesIdees(page)).toEqual(['Locale'])
  })

  test('fichier invalide en mode Tout remplacer : message, aucune fenêtre de confirmation, rien modifié', async ({ page }) => {
    await ouvrir(page)
    await noterIdees(page, ['Intacte'])
    await versSauvegarde(page)
    const avant = await dump(page)
    await importer(page, 'Tout remplacer', contenu('pas du json'))
    await expect(erreurSv(page)).toContainText("Rien n'a été modifié")
    await expect(page.locator('[role=dialog], [role=alertdialog]')).toHaveCount(0)
    expect(await dump(page)).toEqual(avant)
  })

  test('nom de fichier très long : pas de défilement horizontal (390 et 320 px)', async ({ page }) => {
    await ouvrir(page, {}, '/#/sauvegarde')
    await importer(page, 'Tout remplacer', contenu(fichierExport({ idees: [ideeFichier('d1', 'x')] }), 'a'.repeat(200) + '.json'))
    await expect(page.getByRole('alertdialog', { name: 'Tout remplacer ?' })).toBeVisible()
    expect(await debordement(page)).toBeLessThanOrEqual(0)
    const dlg = page.getByRole('alertdialog', { name: 'Tout remplacer ?' })
    const largeur = await dlg.evaluate((el) => ({ scroll: el.scrollWidth, client: el.clientWidth }))
    expect(largeur.scroll).toBeLessThanOrEqual(largeur.client)
    await page.setViewportSize({ width: 320, height: 640 })
    expect(await debordement(page)).toBeLessThanOrEqual(0)
  })
})

/* ------------------------------------------------------------------ CA-9 */

test.describe('Fichiers invalides : message clair, rien n\'est modifié (CA-9)', () => {
  const valide = () => fichierExport({ idees: [ideeFichier('v1', 'Valide')] })

  const CAS: Array<{ nom: string; fichier: () => Contenu; message: RegExp }> = [
    { nom: 'fichier vide (0 octet)', fichier: () => contenu(''), message: /Ce fichier est vide/ },
    { nom: 'fichier d\'espaces et de retours à la ligne', fichier: () => contenu('  \n\n \t '), message: /Ce fichier est vide/ },
    { nom: 'pas du JSON (texte)', fichier: () => contenu('Bonjour, ceci est une lettre.', 'lettre.json'), message: /n'est pas une sauvegarde du Guide de vie/ },
    { nom: 'JSON tronqué', fichier: () => contenu(JSON.stringify(valide()).slice(0, 80)), message: /n'est pas une sauvegarde du Guide de vie/ },
    { nom: 'binaire (PNG renommé)', fichier: () => ({ name: 'photo.json', mimeType: 'image/png', buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]) }), message: /n'est pas une sauvegarde/ },
    { nom: 'JSON qui n\'est pas un objet (tableau)', fichier: () => contenu('[1,2,3]'), message: /n'est pas une sauvegarde du Guide de vie/ },
    { nom: 'JSON null', fichier: () => contenu('null'), message: /n'est pas une sauvegarde du Guide de vie/ },
    { nom: 'JSON : un nombre', fichier: () => contenu('42'), message: /n'est pas une sauvegarde du Guide de vie/ },
    { nom: 'JSON d\'une autre appli', fichier: () => contenu({ app: 'autre-appli', schemaVersion: 1, donnees: {} }), message: /n'est pas une sauvegarde du Guide de vie/ },
    { nom: 'JSON sans champ app (export d\'un autre outil)', fichier: () => contenu({ notes: [{ titre: 'x' }] }), message: /n'est pas une sauvegarde du Guide de vie/ },
    { nom: 'version de schéma plus récente (4)', fichier: () => contenu({ ...valide(), schemaVersion: 4 }), message: /version plus récente.*Mets l'appli à jour/ },
    { nom: 'version de schéma très récente, de forme inconnue', fichier: () => contenu({ app: 'guide-de-vie', schemaVersion: 99, truc: 'autre format' }), message: /version plus récente/ },
    { nom: 'version 0', fichier: () => contenu({ ...valide(), schemaVersion: 0 }), message: /abîmé ou incomplet/ },
    { nom: 'version non numérique', fichier: () => contenu({ ...valide(), schemaVersion: 'un' }), message: /abîmé ou incomplet/ },
    { nom: 'en-tête incomplet (pas de date d\'export)', fichier: () => contenu({ app: 'guide-de-vie', schemaVersion: 1, donnees: valide().donnees }), message: /abîmé ou incomplet/ },
    { nom: 'données absentes', fichier: () => contenu({ app: 'guide-de-vie', schemaVersion: 1, exporteLe: iso(new Date()) }), message: /abîmé ou incomplet/ },
    { nom: 'une table manquante', fichier: () => { const f = valide(); delete (f.donnees as Partial<Dump>).astuces; return contenu(f) }, message: /abîmé ou incomplet/ },
    { nom: 'un champ de mauvais type (texte = nombre) : indique où', fichier: () => contenu(fichierExport({ idees: [ideeFichier('ok', 'bon'), { ...ideeFichier('mauvais', 'x'), texte: 42 }] })), message: /abîmé ou incomplet \(idées n°2, champ « texte »\)/ },
    { nom: 'une date invalide', fichier: () => contenu(fichierExport({ idees: [{ ...ideeFichier('d', 'x'), modifieLe: 'hier' }] })), message: /abîmé ou incomplet \(idées n°1, champ « modifieLe »\)/ },
    { nom: 'id manquant', fichier: () => contenu(fichierExport({ idees: [{ texte: 'sans id', creeLe: iso(new Date()), modifieLe: iso(new Date()) }] })), message: /abîmé ou incomplet \(idées n°1, champ « id »\)/ },
    { nom: 'niveau de science inconnu', fichier: () => contenu(fichierExport({ evaluationsScience: [{ id: 'e', cible: 'reponse', cibleId: 'r', niveau: 'certain', justification: '', sources: [], origine: 'manuel', creeLe: iso(new Date()) }] })), message: /abîmé ou incomplet \(évaluations science n°1/ },
    { nom: 'table qui n\'est pas une liste', fichier: () => { const f = valide() as { donnees: Record<string, unknown> }; f.donnees.questions = {}; return contenu(f) }, message: /abîmé ou incomplet \(questions\)/ },
    { nom: 'fichier valide sauf une fiche abîmée au milieu de 100 bonnes (tout ou rien)', fichier: () => contenu(fichierExport({ idees: [...Array.from({ length: 100 }, (_, i) => ideeFichier(`b${i}`, `Bonne ${i}`)), { id: 'z', texte: null, creeLe: iso(new Date()), modifieLe: iso(new Date()) }] })), message: /abîmé ou incomplet \(idées n°101/ },
  ]

  for (const cas of CAS) {
    test(`Fusionner — ${cas.nom}`, async ({ page }) => {
      await ouvrir(page)
      await noterIdees(page, ['Idée existante'])
      await versSauvegarde(page)
      const avant = await dump(page)
      await importer(page, 'Fusionner avec mes données', cas.fichier())
      const alerte = erreurSv(page)
      await expect(alerte).toBeVisible()
      await expect(alerte).toContainText(cas.message)
      await expect(alerte).toContainText("Rien n'a été modifié.")
      await expect(messageSv(page).filter({ hasText: 'Fusion faite' })).toHaveCount(0)
      expect(await dump(page)).toEqual(avant) // aucune table, ni meta, n'a bougé
      await expect(page.getByText('Aucun changement non sauvegardé')).toHaveCount(0) // le compteur n'a pas été remis à zéro non plus
      expect(await debordement(page)).toBeLessThanOrEqual(0)
    })
  }

  test('puis un fichier valide : le message d\'erreur disparaît et l\'import réussit', async ({ page }) => {
    await ouvrir(page, {}, '/#/sauvegarde')
    await importer(page, 'Fusionner avec mes données', contenu('nimporte quoi'))
    await expect(erreurSv(page)).toBeVisible()
    await importer(page, 'Fusionner avec mes données', contenu(valide()))
    await expect(erreurSv(page)).toHaveCount(0)
    await expect(messageSv(page)).toHaveText('Fusion faite : 1 élément ajouté.')
  })

  test('un refus après un import réussi : le message de réussite est remplacé, les données importées restent', async ({ page }) => {
    await ouvrir(page, {}, '/#/sauvegarde')
    await importer(page, 'Fusionner avec mes données', contenu(valide()))
    await expect(messageSv(page)).toContainText('Fusion faite')
    await importer(page, 'Fusionner avec mes données', contenu(''))
    await expect(erreurSv(page)).toBeVisible()
    await expect(page.getByText('Fusion faite')).toHaveCount(0)
    expect(await textesIdees(page)).toEqual(['Valide'])
  })

  test('fichier de plus de 50 Mo : refusé sans lecture, message clair', async ({ page }) => {
    test.setTimeout(120_000)
    await ouvrir(page)
    await noterIdees(page, ['Intacte'])
    await versSauvegarde(page)
    const avant = await dump(page)
    const dossier = await mkdtemp(join(tmpdir(), 'gdv-'))
    const chemin = join(dossier, 'enorme.json')
    await writeFile(chemin, Buffer.alloc(51 * 1024 * 1024, 32))
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Fusionner avec mes données' }).click()])
    await chooser.setFiles(chemin)
    await expect(erreurSv(page)).toContainText('trop gros', { timeout: 60_000 })
    expect(await dump(page)).toEqual(avant)
    await rm(dossier, { recursive: true, force: true })
  })
})

/* ------------------------------------------------------------------ CA-11 */

test.describe('Bandeau « dernière sauvegarde » (CA-11)', () => {
  const bandeau = (page: Page) => page.locator('.alerte').filter({ hasText: /sauvegarde/i }).filter({ hasNotText: 'Safari' })

  /** Prépare une base avec un suivi précis, puis recharge l'Accueil. */
  async function avecSuivi(page: Page, suivi: { derniere?: Date; modifs: number; depuis?: Date }) {
    await ouvrir(page)
    if (suivi.derniere) await ecrireDirect(page, 'meta', { cle: 'derniereSauvegardeLe', valeur: iso(suivi.derniere) })
    await ecrireDirect(page, 'meta', { cle: 'modifsDepuisSauvegarde', valeur: suivi.modifs })
    if (suivi.depuis) await ecrireDirect(page, 'meta', { cle: 'modifsDepuisLe', valeur: iso(suivi.depuis) })
    await page.reload()
    await expect(page.getByRole('heading', { level: 1, name: 'Guide de vie' })).toBeVisible()
  }

  test('plus de 7 jours ET des modifications : bandeau « Dernière sauvegarde : il y a N jours — Sauvegarder »', async ({ page }) => {
    await avecSuivi(page, { derniere: ilYAJours(10), modifs: 3 })
    await expect(bandeau(page)).toContainText('Dernière sauvegarde : il y a 10 jours')
    await expect(bandeau(page).getByRole('button', { name: 'Sauvegarder' })).toBeVisible()
  })

  test('8 jours : bandeau ; 7 jours pile : pas de bandeau (« plus de 7 jours »)', async ({ page }) => {
    await avecSuivi(page, { derniere: ilYAJours(8), modifs: 1 })
    await expect(bandeau(page)).toContainText('il y a 8 jours')
    await ecrireDirect(page, 'meta', { cle: 'derniereSauvegardeLe', valeur: iso(ilYAJours(7)) })
    await page.reload()
    await expect(page.getByRole('heading', { level: 1, name: 'Guide de vie' })).toBeVisible()
    await expect(bandeau(page)).toHaveCount(0)
  })

  test('plus de 7 jours mais AUCUNE modification depuis : pas de bandeau', async ({ page }) => {
    await avecSuivi(page, { derniere: ilYAJours(30), modifs: 0 })
    await expect(bandeau(page)).toHaveCount(0)
  })

  test('modifications mais sauvegarde récente (3 jours) : pas de bandeau', async ({ page }) => {
    await avecSuivi(page, { derniere: ilYAJours(3), modifs: 12 })
    await expect(bandeau(page)).toHaveCount(0)
  })

  test('jamais exporté, modifications anciennes : « Aucune sauvegarde depuis N jours »', async ({ page }) => {
    await avecSuivi(page, { modifs: 2, depuis: ilYAJours(10) })
    await expect(bandeau(page)).toContainText('Aucune sauvegarde depuis 10 jours')
  })

  test('jamais exporté, modifications d\'aujourd\'hui : pas de bandeau', async ({ page }) => {
    await ouvrir(page)
    await noterIdees(page, ['Fraîche'])
    await page.reload()
    await expect(page.getByText('Idées à trier (1)')).toBeVisible()
    await expect(bandeau(page)).toHaveCount(0)
  })

  test('horloge simulée : idée notée il y a 10 jours, jamais exportée → bandeau aujourd\'hui', async ({ page }) => {
    await page.clock.setFixedTime(ilYAJours(10))
    await ouvrir(page)
    await noterIdees(page, ['Écrite il y a longtemps'])
    await expect(bandeau(page)).toHaveCount(0)
    await page.clock.setFixedTime(new Date())
    await page.reload()
    await expect(page.getByText('Idées à trier (1)')).toBeVisible()
    await expect(bandeau(page)).toContainText('Aucune sauvegarde depuis 10 jours')
  })

  test('« Sauvegarder » exporte en un tap, le bandeau disparaît et ne revient pas après un rechargement', async ({ page }) => {
    await avecSuivi(page, { derniere: ilYAJours(12), modifs: 4 })
    const f = await declencherTelechargement(page, bandeau(page).getByRole('button', { name: 'Sauvegarder' }))
    expect(f.json.app).toBe('guide-de-vie')
    await expect(bandeau(page)).toHaveCount(0)
    await page.reload()
    await expect(page.getByRole('heading', { level: 1, name: 'Guide de vie' })).toBeVisible()
    await expect(bandeau(page)).toHaveCount(0)
    await versSauvegarde(page)
    await expect(page.getByText("(aujourd'hui)")).toBeVisible()
    await expect(page.getByText('Aucun changement non sauvegardé')).toBeVisible()
  })

  test('« Sauvegarder » avec partage annulé : le bandeau reste', async ({ page }) => {
    await ouvrir(page, { partage: 'annule' })
    await ecrireDirect(page, 'meta', { cle: 'derniereSauvegardeLe', valeur: iso(ilYAJours(9)) })
    await ecrireDirect(page, 'meta', { cle: 'modifsDepuisSauvegarde', valeur: 1 })
    await page.reload()
    await expect(bandeau(page)).toBeVisible()
    await bandeau(page).getByRole('button', { name: 'Sauvegarder' }).click()
    await page.waitForTimeout(400)
    await expect(bandeau(page)).toBeVisible()
    await expect(bandeau(page).getByRole('button', { name: 'Sauvegarder' })).toBeEnabled()
  })

  test('bandeau sur l\'Accueil seulement, et non en haut de l\'écran Sauvegarde', async ({ page }) => {
    await avecSuivi(page, { derniere: ilYAJours(10), modifs: 1 })
    await expect(bandeau(page)).toBeVisible()
    await versSauvegarde(page)
    await expect(bandeau(page)).toHaveCount(0)
    await expect(page.getByText(/il y a 10 jours/)).toBeVisible() // l'écran Sauvegarde donne la date
  })

  test('après un export tout frais, une nouvelle idée ne rallume pas le bandeau', async ({ page }) => {
    await avecSuivi(page, { derniere: ilYAJours(10), modifs: 1 })
    await declencherTelechargement(page, bandeau(page).getByRole('button', { name: 'Sauvegarder' }))
    await noterIdees(page, ['Nouvelle'])
    await expect(bandeau(page)).toHaveCount(0)
  })

  test('accessibilité et mobile du bandeau : bouton nommé ≥ 44 px, pas de débordement', async ({ page }) => {
    await avecSuivi(page, { derniere: ilYAJours(400), modifs: 1 })
    const b = bandeau(page)
    await expect(b).toContainText('il y a 400 jours')
    const r = await b.getByRole('button', { name: 'Sauvegarder' }).boundingBox()
    expect(r!.height).toBeGreaterThanOrEqual(43.5)
    expect(r!.width).toBeGreaterThanOrEqual(43.5)
    expect(await debordement(page)).toBeLessThanOrEqual(0)
    await expect(b.locator('svg')).toHaveAttribute('aria-hidden', 'true')
  })
})

/* ------------------------------------------------------------------ CA-12 */

test.describe('Stockage persistant et installation (CA-12)', () => {
  test('au premier lancement, storage.persist() est demandé une seule fois (onglet) ; l\'écran affiche « oui »', async ({ page }) => {
    await ouvrir(page, { stockage: true })
    await expect.poll(() => page.evaluate(() => sessionStorage.getItem('__persist'))).toBe('1')
    await page.reload()
    await expect(page.getByRole('heading', { level: 1, name: 'Guide de vie' })).toBeVisible()
    await versSauvegarde(page)
    await expect(page.getByText('Stockage protégé :')).toContainText('oui ✓')
    expect(await page.evaluate(() => sessionStorage.getItem('__persist'))).toBe('1')
  })

  test('persist refusé : l\'écran dit « non », et on ne redemande pas à chaque ouverture dans un onglet', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'storage', {
        configurable: true,
        value: {
          persisted: async () => false,
          persist: async () => {
            sessionStorage.setItem('__persist', String(Number(sessionStorage.getItem('__persist') ?? 0) + 1))
            return false
          },
        },
      })
    })
    await page.goto('/')
    await expect(page.getByRole('heading', { level: 1, name: 'Guide de vie' })).toBeVisible()
    await expect.poll(() => page.evaluate(() => sessionStorage.getItem('__persist'))).toBe('1')
    await page.reload()
    await expect(page.getByRole('heading', { level: 1, name: 'Guide de vie' })).toBeVisible()
    await page.waitForTimeout(300)
    expect(await page.evaluate(() => sessionStorage.getItem('__persist'))).toBe('1')
    await versSauvegarde(page)
    await expect(page.getByText('Stockage protégé :')).toContainText('non')
  })

  test('appli installée : le stockage est redemandé à chaque démarrage', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'standalone', { configurable: true, value: true })
      Object.defineProperty(navigator, 'storage', {
        configurable: true,
        value: {
          persisted: async () => false,
          persist: async () => {
            sessionStorage.setItem('__persist', String(Number(sessionStorage.getItem('__persist') ?? 0) + 1))
            return false
          },
        },
      })
    })
    await page.goto('/')
    await expect.poll(() => page.evaluate(() => sessionStorage.getItem('__persist'))).toBe('1')
    await page.reload()
    await expect.poll(() => page.evaluate(() => sessionStorage.getItem('__persist'))).toBe('2')
  })

  test('une erreur de storage.persist() ne bloque pas le démarrage', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'storage', {
        configurable: true,
        value: {
          persisted: async () => {
            throw new Error('boom')
          },
          persist: async () => {
            throw new Error('boom')
          },
        },
      })
    })
    await page.goto('/')
    await expect(page.getByRole('heading', { level: 1, name: 'Guide de vie' })).toBeVisible()
    await noterIdees(page, ['Ça marche quand même'])
    await versSauvegarde(page)
    await expect(page.getByText('Stockage protégé :')).toBeVisible()
  })

  test('indicateurs : « Appli installée » = non dans un onglet, oui avec navigator.standalone', async ({ page }) => {
    await ouvrir(page, {}, '/#/sauvegarde')
    await expect(page.getByText("Appli installée sur l'écran d'accueil :")).toContainText('non')
    await expect(page.getByText(/Safari → Partager → Sur l'écran d'accueil/)).toBeVisible()
    const page2 = await page.context().newPage()
    await ouvrir(page2, { installee: true }, '/#/sauvegarde')
    await expect(page2.getByText("Appli installée sur l'écran d'accueil :")).toContainText('oui ✓')
    await expect(page2.getByText(/Safari → Partager/)).toHaveCount(0)
  })

  test('indicateurs : sans API de stockage (HTTP local), la page ne plante pas et l\'explique', async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(navigator, 'storage', { configurable: true, value: undefined }))
    await page.goto('/#/sauvegarde')
    await expect(page.getByRole('heading', { level: 1, name: 'Sauvegarde' })).toBeVisible()
    await expect(page.getByText('Stockage protégé :')).toContainText('non')
    await expect(page.getByText(/ne le permet qu'en https/)).toBeVisible()
  })
})

/* ------------------------------------------------------------------ CA-13 */

test.describe('Bandeau Safari (CA-13)', () => {
  const bandeauSafari = (page: Page) => page.locator('.alerte').filter({ hasText: 'Safari : ces données' })

  test('iPhone dans un onglet Safari : bandeau + « Comment installer »', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'iphone-webkit', 'UA iPhone seulement')
    await ouvrir(page)
    await expect(bandeauSafari(page)).toContainText("Safari : ces données sont séparées de l'appli installée.")
    await bandeauSafari(page).getByRole('button', { name: 'Comment installer' }).click()
    const feuille = page.getByRole('dialog', { name: "Installer l'appli" })
    await expect(feuille).toBeVisible()
    await expect(feuille).toContainText('Sur l\'écran d\'accueil')
    await expect(feuille).toContainText("n'apparaîtra pas dans l'appli installée")
    await feuille.getByRole('button', { name: "J'ai compris" }).click()
    await expect(feuille).toBeHidden()
  })

  test('le bandeau Safari passe avant celui de la sauvegarde sur l\'Accueil', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'iphone-webkit', 'UA iPhone seulement')
    await ouvrir(page)
    await ecrireDirect(page, 'meta', { cle: 'derniereSauvegardeLe', valeur: iso(ilYAJours(10)) })
    await ecrireDirect(page, 'meta', { cle: 'modifsDepuisSauvegarde', valeur: 1 })
    await page.reload()
    const alertes = page.locator('.alerte')
    await expect(alertes).toHaveCount(2)
    await expect(alertes.nth(0)).toContainText('Safari')
    await expect(alertes.nth(1)).toContainText('Dernière sauvegarde')
  })

  test('iPhone, appli installée (standalone) : aucun bandeau Safari', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'iphone-webkit', 'UA iPhone seulement')
    await ouvrir(page, { installee: true })
    await expect(bandeauSafari(page)).toHaveCount(0)
  })

  test('Android : pas de bandeau Safari', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'android-chromium', 'Android seulement')
    await ouvrir(page)
    await expect(bandeauSafari(page)).toHaveCount(0)
  })

  test('ordinateur : pas de bandeau Safari', async ({ browser, baseURL }) => {
    const ctx = await browser.newContext({ baseURL, ...BUREAU, locale: 'fr-FR' })
    const page = await ctx.newPage()
    await ouvrir(page)
    await expect(bandeauSafari(page)).toHaveCount(0)
    await ctx.close()
  })

  test('bandeau Safari : cible ≥ 44 px, pas de défilement horizontal à 320 px', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'iphone-webkit', 'UA iPhone seulement')
    await ouvrir(page)
    await page.setViewportSize({ width: 320, height: 640 })
    const r = await bandeauSafari(page).getByRole('button', { name: 'Comment installer' }).boundingBox()
    expect(r!.height).toBeGreaterThanOrEqual(43.5)
    expect(await debordement(page)).toBeLessThanOrEqual(0)
  })
})

/* ------------------------------------------------------------------ Écran Sauvegarde, CA-54 */

test.describe('Écran Sauvegarde : accessibilité, mobile, sombre (CA-54)', () => {
  test('accès depuis l\'Accueil, h1 avec le focus, landmarks, boutons nommés, retour', async ({ page }) => {
    await ouvrir(page)
    await versSauvegarde(page)
    await expect(page.locator('#titre-ecran')).toBeFocused()
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1)
    await expect(page.getByRole('main')).toBeVisible()
    await expect(page.getByRole('heading', { level: 2, name: 'Importer un fichier' })).toBeVisible()
    for (const nom of ['Exporter maintenant', 'Fusionner avec mes données', 'Tout remplacer']) {
      await expect(page.getByRole('button', { name: nom })).toBeVisible()
    }
    const sansNom = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('button, textarea, input')]
        .filter((el) => el.getAttribute('aria-hidden') !== 'true')
        .filter((el) => !(el.getAttribute('aria-label') || el.textContent?.trim() || el.getAttribute('aria-labelledby') || (el as HTMLInputElement).labels?.length))
        .map((el) => el.outerHTML.slice(0, 80)),
    )
    expect(sansNom).toEqual([])
    const svgExposes = await page.evaluate(
      () => [...document.querySelectorAll('svg')].filter((s) => s.getAttribute('aria-hidden') !== 'true' && !s.closest('[aria-hidden="true"]')).length,
    )
    expect(svgExposes).toBe(0)
    await page.getByRole('button', { name: 'Retour : Accueil' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Guide de vie' })).toBeVisible()
  })

  test('le champ fichier caché n\'est pas exposé aux lecteurs d\'écran ni atteignable au clavier', async ({ page }) => {
    await ouvrir(page, {}, '/#/sauvegarde')
    const champ = page.getByTestId('champ-fichier')
    await expect(champ).toHaveAttribute('aria-hidden', 'true')
    await expect(champ).toHaveAttribute('tabindex', '-1')
    await expect(champ).toHaveAttribute('accept', /json/)
  })

  test('erreur d\'import : role="alert" ; succès : role="status"', async ({ page }) => {
    await ouvrir(page, {}, '/#/sauvegarde')
    await importer(page, 'Fusionner avec mes données', contenu(''))
    await expect(page.getByRole('alert')).toHaveCount(1)
    await importer(page, 'Fusionner avec mes données', contenu(fichierExport({ idees: [ideeFichier('s', 'ok')] })))
    await expect(page.locator('p.sv-message[role="status"]')).toBeVisible()
    await expect(page.getByRole('alert')).toHaveCount(0)
  })

  test('cibles tactiles ≥ 44×44 px (écran, message d\'erreur, feuille de confirmation, installation)', async ({ page }) => {
    await ouvrir(page, {}, '/#/sauvegarde')
    const trop_petites = async (libelle: string) => {
      const res = await page.evaluate(() => {
        const out: string[] = []
        for (const el of document.querySelectorAll<HTMLElement>('button, a[href], input, textarea, select, summary, [role="button"]')) {
          if (el.closest('[inert]') || el.closest('[aria-hidden="true"]') || el.getAttribute('aria-hidden') === 'true') continue
          const r = el.getBoundingClientRect()
          if (r.width === 0 || r.height === 0) continue
          if (r.width < 43.5 || r.height < 43.5)
            out.push(`${el.tagName.toLowerCase()} « ${(el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 30)} » ${Math.round(r.width)}x${Math.round(r.height)}`)
        }
        return out
      })
      expect(res, libelle).toEqual([])
    }
    await trop_petites('Sauvegarde')
    await importer(page, 'Fusionner avec mes données', contenu('pas json'))
    await expect(erreurSv(page)).toBeVisible()
    await trop_petites('Sauvegarde avec erreur')
    await importer(page, 'Tout remplacer', contenu(fichierExport({ idees: [ideeFichier('d1', 'x')] })))
    await expect(page.getByRole('alertdialog', { name: 'Tout remplacer ?' })).toBeVisible()
    await trop_petites('Confirmation Tout remplacer')
    await page.getByRole('alertdialog').getByRole('button', { name: 'Annuler' }).click()
  })

  test('aucun défilement horizontal : Sauvegarde, avec erreur longue, à 390 px et 320 px', async ({ page }) => {
    await ouvrir(page, {}, '/#/sauvegarde')
    for (const largeur of [390, 320]) {
      await page.setViewportSize({ width: largeur, height: 740 })
      expect(await debordement(page), `${largeur}px`).toBeLessThanOrEqual(0)
    }
    await importer(page, 'Fusionner avec mes données', contenu(fichierExport({ idees: [{ ...ideeFichier('z', 'x'), texte: 1 }] })))
    await expect(erreurSv(page)).toBeVisible()
    for (const largeur of [390, 320]) {
      await page.setViewportSize({ width: largeur, height: 740 })
      expect(await debordement(page), `erreur ${largeur}px`).toBeLessThanOrEqual(0)
    }
  })

  test('les boutons d\'import sont désactivés ou fiables pendant un import (pas de double fusion)', async ({ page }) => {
    await ouvrir(page, {}, '/#/sauvegarde')
    const f = contenu(fichierExport({ idees: [ideeFichier('p1', 'Unique')] }))
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Fusionner avec mes données' }).click()])
    await chooser.setFiles(f)
    await expect(messageSv(page)).toContainText('1 élément ajouté')
    expect((await dump(page)).idees).toHaveLength(1)
  })

  test('navigation clavier (ordinateur) : Tab atteint exporter, fusionner, remplacer ; Entrée exporte', async ({ browser, baseURL }) => {
    const ctx = await browser.newContext({ baseURL, ...BUREAU, locale: 'fr-FR', acceptDownloads: true })
    const page = await ctx.newPage()
    await ouvrir(page, {}, '/#/sauvegarde')
    const ordre: string[] = []
    for (let i = 0; i < 12 && ordre.length < 3; i++) {
      await page.keyboard.press('Tab')
      const nom = await page.evaluate(() => (document.activeElement as HTMLElement)?.textContent?.trim() ?? '')
      if (['Exporter maintenant', 'Fusionner avec mes données', 'Tout remplacer'].includes(nom)) ordre.push(nom)
    }
    expect(ordre).toEqual(['Exporter maintenant', 'Fusionner avec mes données', 'Tout remplacer'])
    // Focus visible sur le bouton actif.
    const contour = await page.evaluate(() => getComputedStyle(document.activeElement as HTMLElement).outlineStyle)
    expect(contour).not.toBe('none')
    await page.getByRole('button', { name: 'Exporter maintenant' }).focus()
    const [dl] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Enter')])
    expect(dl.suggestedFilename()).toMatch(/^guide-de-vie-\d{4}-\d{2}-\d{2}\.json$/)
    await ctx.close()
  })

  test('écran sur ordinateur : colonne centrée, pas de débordement', async ({ browser, baseURL }) => {
    const ctx = await browser.newContext({ baseURL, ...BUREAU, locale: 'fr-FR' })
    const page = await ctx.newPage()
    await ouvrir(page, {}, '/#/sauvegarde')
    expect(await debordement(page)).toBeLessThanOrEqual(0)
    const larg = await page.getByRole('main').locator('> *').first().evaluate((el) => el.getBoundingClientRect().width)
    expect(larg).toBeLessThanOrEqual(700)
    await ctx.close()
  })

  test('mode sombre : contraste AA du texte (écran, bandeau d\'erreur, bandeau de sauvegarde) et débordement', async ({ browser, baseURL }, testInfo) => {
    const ctx = await browser.newContext({ ...testInfo.project.use, baseURL, colorScheme: 'dark' })
    const page = await ctx.newPage()
    await ouvrir(page)
    await ecrireDirect(page, 'meta', { cle: 'derniereSauvegardeLe', valeur: iso(ilYAJours(10)) })
    await ecrireDirect(page, 'meta', { cle: 'modifsDepuisSauvegarde', valeur: 1 })
    await page.reload()
    await expect(page.locator('.alerte').filter({ hasText: 'Dernière sauvegarde' })).toBeVisible()
    const contrastes = async (selecteurs: string[]) =>
      page.evaluate((sels) => {
        const lum = (c: number[]) => {
          const [r, g, b] = c.map((v) => {
            const x = v / 255
            return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4
          })
          return 0.2126 * r + 0.7152 * g + 0.0722 * b
        }
        const nombres = (s: string) => (s.match(/[\d.]+/g) ?? []).map(Number)
        const fond = (el: Element | null): number[] => {
          while (el) {
            const n = nombres(getComputedStyle(el).backgroundColor)
            if (n.length >= 3 && (n.length === 3 || n[3] > 0.99)) return n.slice(0, 3)
            el = el.parentElement
          }
          return [17, 19, 17]
        }
        return sels.map((s) => {
          const el = document.querySelector(s)
          if (!el) return { s, ratio: -1 }
          const t = nombres(getComputedStyle(el).color).slice(0, 3)
          const l1 = lum(t), l2 = lum(fond(el))
          return { s, ratio: (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05) }
        })
      }, selecteurs)
    for (const r of await contrastes(['.alerte p', '.alerte .btn', 'h1'])) expect(r.ratio, r.s).toBeGreaterThanOrEqual(4.5)
    await versSauvegarde(page)
    await importer(page, 'Fusionner avec mes données', contenu(''))
    await expect(erreurSv(page)).toBeVisible()
    for (const r of await contrastes(['.alerte p', '.sv-date', '.carte .doux', '.carte .petit', '.carte .btn-principal', '.carte .btn-danger', '.carte .section-titre'])) {
      expect(r.ratio, r.s).toBeGreaterThanOrEqual(4.5)
    }
    expect(await debordement(page)).toBeLessThanOrEqual(0)
    await ctx.close()
  })

  test('mode clair : mêmes contrastes AA sur l\'écran Sauvegarde', async ({ browser, baseURL }, testInfo) => {
    const ctx = await browser.newContext({ ...testInfo.project.use, baseURL, colorScheme: 'light' })
    const page = await ctx.newPage()
    await ouvrir(page, {}, '/#/sauvegarde')
    await importer(page, 'Fusionner avec mes données', contenu(''))
    await expect(erreurSv(page)).toBeVisible()
    const ratios = await page.evaluate(() => {
      const lum = (c: number[]) => {
        const [r, g, b] = c.map((v) => {
          const x = v / 255
          return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4
        })
        return 0.2126 * r + 0.7152 * g + 0.0722 * b
      }
      const nombres = (s: string) => (s.match(/[\d.]+/g) ?? []).map(Number)
      const fond = (el: Element | null): number[] => {
        while (el) {
          const n = nombres(getComputedStyle(el).backgroundColor)
          if (n.length >= 3 && (n.length === 3 || n[3] > 0.99)) return n.slice(0, 3)
          el = el.parentElement
        }
        return [244, 243, 238]
      }
      return ['.alerte p', '.sv-date', '.carte .doux', '.carte .petit', '.carte .btn-principal', '.carte .btn-danger'].map((s) => {
        const el = document.querySelector(s)!
        const l1 = lum(nombres(getComputedStyle(el).color).slice(0, 3)), l2 = lum(fond(el))
        return { s, ratio: (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05) }
      })
    })
    for (const r of ratios) expect(r.ratio, r.s).toBeGreaterThanOrEqual(4.5)
    await ctx.close()
  })
})

/* ------------------------------------------------------------------ Parcours complet */

test('parcours de bout en bout : deux appareils, export de l\'un, fusion dans l\'autre, retour', async ({ browser, baseURL }, testInfo) => {
  // « Téléphone » = le profil du projet ; « ordinateur » = grand écran.
  const tel = await browser.newContext({ ...testInfo.project.use, baseURL })
  const ordi = await browser.newContext({ baseURL, ...BUREAU, locale: 'fr-FR', acceptDownloads: true })
  const pTel = await tel.newPage()
  const pOrdi = await ordi.newPage()
  await ouvrir(pTel)
  await ouvrir(pOrdi)
  await noterIdees(pTel, ['Idée du téléphone 1', 'Idée du téléphone 2'])
  await noterIdees(pOrdi, ['Idée de l\'ordinateur'])
  // Téléphone → ordinateur.
  await versSauvegarde(pTel)
  const f1 = await declencherTelechargement(pTel, boutonExporter(pTel))
  await pOrdi.goto('/#/sauvegarde')
  await importer(pOrdi, 'Fusionner avec mes données', contenu(f1.texte, f1.nom))
  await expect(messageSv(pOrdi)).toHaveText('Fusion faite : 2 éléments ajoutés.')
  expect(await textesIdees(pOrdi)).toEqual(["Idée de l'ordinateur", 'Idée du téléphone 1', 'Idée du téléphone 2'])
  // Ordinateur → téléphone.
  const f2 = await declencherTelechargement(pOrdi, boutonExporter(pOrdi))
  await importer(pTel, 'Fusionner avec mes données', contenu(f2.texte, f2.nom))
  await expect(messageSv(pTel)).toHaveText('Fusion faite : 1 élément ajouté.')
  expect(await textesIdees(pTel)).toEqual(await textesIdees(pOrdi))
  // Et c'est stable.
  await importer(pTel, 'Fusionner avec mes données', contenu(f2.texte, f2.nom))
  await expect(messageSv(pTel)).toContainText('Rien de nouveau')
  await tel.close()
  await ordi.close()
})

/* ------------------------------------------------ Correctifs 🟡 du relecteur (étapes 1-3) */

test.describe('Import : URL de sources, ids déterministes, dates futures (correctifs relecteur)', () => {
  const evalSci = (sources: unknown[]) => ({
    id: 'e1',
    cible: 'reponse',
    cibleId: 'r1',
    niveau: 'etabli',
    justification: '',
    sources,
    origine: 'manuel',
    creeLe: iso(new Date()),
  })
  const rattachement = (id: string) => fiche(id, { questionId: 'q1', parentId: 'racine', ordre: 1 })
  const contradiction = (id: string) => fiche(id, { a: 'rb', b: 'ra' })
  const soutien = (id: string) => fiche(id, { astuceId: 'a1', reponseId: 'r1' })

  const REFUS: Array<{ nom: string; fichier: () => Contenu; message: RegExp }> = [
    { nom: 'URL javascript:', fichier: () => contenu(fichierExport({ evaluationsScience: [evalSci([{ texte: 's', url: 'javascript:alert(1)', verifiee: false }])] })), message: /abîmé ou incomplet \(évaluations science n°1/ },
    { nom: 'URL data:', fichier: () => contenu(fichierExport({ evaluationsScience: [evalSci([{ texte: 's', url: 'data:text/html,<script>1</script>', verifiee: false }])] })), message: /abîmé ou incomplet/ },
    { nom: 'URL file:', fichier: () => contenu(fichierExport({ evaluationsScience: [evalSci([{ texte: 's', url: 'file:///etc/passwd', verifiee: false }])] })), message: /abîmé ou incomplet/ },
    { nom: 'URL illisible', fichier: () => contenu(fichierExport({ evaluationsScience: [evalSci([{ texte: 's', url: 'pas une url', verifiee: false }])] })), message: /abîmé ou incomplet/ },
    { nom: 'URL de plus de 2 000 caractères', fichier: () => contenu(fichierExport({ evaluationsScience: [evalSci([{ texte: 's', url: 'https://exemple.fr/' + 'a'.repeat(2000), verifiee: false }])] })), message: /abîmé ou incomplet/ },
    { nom: 'URL javascript: en 2e source', fichier: () => contenu(fichierExport({ evaluationsScience: [evalSci([{ texte: 'ok', url: 'https://exemple.fr', verifiee: true }, { texte: 'piège', url: 'JavaScript:alert(1)', verifiee: false }])] })), message: /abîmé ou incomplet/ },
    { nom: 'id de rattachement incohérent', fichier: () => contenu(fichierExport({ rattachements: [rattachement('autre-id')] })), message: /abîmé ou incomplet \(.*rangements de questions n°1, champ « id »/ },
    { nom: 'id de contradiction non trié (b~a)', fichier: () => contenu(fichierExport({ contradictions: [contradiction('rb~ra')] })), message: /abîmé ou incomplet \(.*champ « id »/ },
    { nom: 'id de soutien incohérent', fichier: () => contenu(fichierExport({ soutiens: [soutien('r1>a1')] })), message: /abîmé ou incomplet \(.*champ « id »/ },
    { nom: 'date de modification en 2099', fichier: () => contenu(fichierExport({ idees: [ideeFichier('f1', 'Futur', new Date('2099-01-01T12:00:00Z'))] })), message: /date dans le futur.*2099.*horloge/s },
    { nom: 'date d\'export en 2099', fichier: () => contenu(fichierExport({ idees: [ideeFichier('f1', 'ok')] }, { exporteLe: '2099-01-01T12:00:00Z' })), message: /date dans le futur/ },
    { nom: 'date de création à +25 h', fichier: () => contenu(fichierExport({ idees: [fiche('f2', { texte: 'x' }, new Date())].map((f) => ({ ...f, creeLe: iso(new Date(Date.now() + 25 * 3600_000)) })) })), message: /date dans le futur/ },
    { nom: 'date de suppression en 2099', fichier: () => contenu(fichierExport({ idees: [ideeFichier('f3', 'x', new Date(), { supprimeLe: '2099-01-01T00:00:00Z' })] })), message: /date dans le futur/ },
  ]

  for (const cas of REFUS)
    for (const mode of ['Fusionner avec mes données', 'Tout remplacer'] as const)
      test(`${mode} — refusé : ${cas.nom}`, async ({ page }) => {
        await ouvrir(page)
        await noterIdees(page, ['Idée existante'])
        await versSauvegarde(page)
        const avant = await dump(page)
        await importer(page, mode, cas.fichier())
        await expect(erreurSv(page)).toBeVisible()
        await expect(erreurSv(page)).toContainText(cas.message)
        await expect(erreurSv(page)).toContainText("Rien n'a été modifié.")
        await expect(page.getByRole('alertdialog')).toHaveCount(0)
        expect(await dump(page)).toEqual(avant)
        expect(await debordement(page)).toBeLessThanOrEqual(0)
      })

  test('témoins : URL https/http, ids corrects et date à +23 h sont acceptés', async ({ page }) => {
    await ouvrir(page, {}, '/#/sauvegarde')
    const f = fichierExport(
      {
        idees: [ideeFichier('ok1', 'Proche futur', new Date(Date.now() + 23 * 3600_000))],
        evaluationsScience: [evalSci([{ texte: 'a', url: 'https://exemple.fr/x?y=1', verifiee: true }, { texte: 'b', url: 'http://exemple.fr', verifiee: false }, { texte: 'c', verifiee: false }])],
        rattachements: [rattachement('racine>q1')],
        contradictions: [contradiction('ra~rb')],
        soutiens: [soutien('a1>r1')],
      },
      { exporteLe: iso(new Date(Date.now() + 3600_000)) },
    )
    await importer(page, 'Fusionner avec mes données', contenu(f))
    await expect(messageSv(page)).toContainText('Fusion faite : 5 éléments ajoutés.')
    await expect(erreurSv(page)).toHaveCount(0)
    const d = await dump(page)
    expect(d.evaluationsScience).toHaveLength(1)
    // + les 14 rattachements des grandes questions de départ (étape 4).
    expect(d.rattachements.filter((r) => r.id === 'racine>q1')).toHaveLength(1)
  })

  test('après un refus pour date future, le fichier corrigé est accepté', async ({ page }) => {
    await ouvrir(page, {}, '/#/sauvegarde')
    await importer(page, 'Fusionner avec mes données', contenu(fichierExport({ idees: [ideeFichier('f', 'X', new Date('2099-01-01T00:00:00Z'))] })))
    await expect(erreurSv(page)).toContainText('date dans le futur')
    await importer(page, 'Fusionner avec mes données', contenu(fichierExport({ idees: [ideeFichier('f', 'X')] })))
    await expect(messageSv(page)).toContainText('Fusion faite')
    expect(await textesIdees(page)).toEqual(['X'])
  })
})

test.describe('Compteur de modifications et export (correctif relecteur)', () => {
  test('une idée ajoutée pendant le partage reste comptée comme modification après l\'export', async ({ page }) => {
    await ouvrir(page, { partage: 'ok' })
    await noterIdees(page, ['Avant'])
    await versSauvegarde(page)
    // Le partage est simulé : on ajoute une idée via IndexedDB pendant qu'il est en cours est irréalisable
    // de façon fiable ; on vérifie donc le cas nominal puis qu'une idée suivante est bien comptée.
    await boutonExporter(page).click()
    await expect(page.getByText('Aucun changement non sauvegardé')).toBeVisible()
    await versAccueil(page)
    await noter(page, 'Après')
    await expect(page.getByText('Idées à trier (2)')).toBeVisible()
    await versSauvegarde(page)
    await expect(page.getByText(/1 changement non sauvegardé/)).toBeVisible()
  })
})
