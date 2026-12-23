import { readFile } from 'node:fs/promises'
import { expect, test, type Browser, type Page } from '@playwright/test'

/**
 * Tests d'acceptation de l'étape 12 : astuces (CA-46, CA-47, CA-3 « Astuce », CA-49, CA-51, CA-S10), double tap,
 * fusion de deux appareils (CA-8), import refusé (CA-9), accessibilité (CA-54), XSS.
 * Chaque test a un contexte neuf, donc une base IndexedDB vide (et un seed tout neuf).
 * Les arbres de test sont injectés dans IndexedDB (après le seed) puis la page est rechargée ; les créations,
 * modifications, liens et suppressions passent par l'interface.
 */

type Fiches = Record<string, Array<Record<string, unknown>>>
type Dump = Record<string, Array<Record<string, any>>>

const T = '2026-12-10T10:00:00.000Z'
const ID = { l1: 'r-l1', l2: 'r-l2', h1: 'r-h1', h2: 'r-h2' } as const
const TXT = {
  l1: 'Nous sommes libres',
  l2: 'Tout est déterminé',
  h1: 'Le hasard est réel',
  h2: 'Le hasard est une ignorance',
}

/** 2 grandes questions du seed, 2 réponses chacune (n°1 = l1 et h1, dans le fil vert). */
function base(textes: Partial<typeof TXT> = {}, plus: Fiches = {}): Fiches {
  const t = { ...TXT, ...textes }
  const rep: Array<[string, string, string]> = [
    [ID.l1, 'seed-libre-arbitre', t.l1],
    [ID.l2, 'seed-libre-arbitre', t.l2],
    [ID.h1, 'seed-hasard', t.h1],
    [ID.h2, 'seed-hasard', t.h2],
  ]
  const f: Fiches = { reponses: [], reponseVersions: [], classementVersions: [], astuces: [], soutiens: [], contradictions: [] }
  for (const [id, questionId, texte] of rep) {
    f.reponses.push({ id, questionId, creeLe: T, modifieLe: T })
    f.reponseVersions.push({ id: `v-${id}`, reponseId: id, texte, pourquoi: '', creeLe: T })
  }
  f.classementVersions.push({ id: 'c-libre', questionId: 'seed-libre-arbitre', ordre: [ID.l1, ID.l2, '?'], ecartees: [], creeLe: '2026-12-10T10:00:01.000Z' })
  f.classementVersions.push({ id: 'c-hasard', questionId: 'seed-hasard', ordre: [ID.h1, ID.h2, '?'], ecartees: [], creeLe: '2026-12-10T10:00:01.000Z' })
  for (const [k, v] of Object.entries(plus)) f[k] = [...(f[k] ?? []), ...v]
  return f
}

const jour = (j: number, h = 10) => `2026-12-${String(j).padStart(2, '0')}T${String(h).padStart(2, '0')}:00:00.000Z`
const astuceFiche = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  situation: `Situation ${id}`,
  astuce: `Astuce ${id}`,
  pourquoi: '',
  declencheurs: [],
  creeLe: T,
  modifieLe: T,
  ...extra,
})
const soutienFiche = (astuceId: string, reponseId: string, extra: Record<string, unknown> = {}) => ({
  id: `${astuceId}>${reponseId}`,
  astuceId,
  reponseId,
  creeLe: T,
  modifieLe: T,
  ...extra,
})
let compteurEval = 0
const evalAstuce = (cibleId: string, niveau: string, creeLe = '2026-12-11T10:00:00.000Z', extra: Record<string, unknown> = {}) => ({
  id: `e-${++compteurEval}-${cibleId}`,
  cible: 'astuce',
  cibleId,
  niveau,
  justification: '',
  sources: [],
  origine: 'manuel',
  creeLe,
  ...extra,
})

/* ------------------------------------------------------------------ outils */

const nav = (page: Page) => page.getByRole('navigation', { name: 'Navigation principale' })
const titre = (page: Page, texte: string | RegExp) => page.getByRole('heading', { level: 1, name: texte, exact: typeof texte === 'string' })
const toast = (page: Page) => page.getByRole('status').filter({ hasText: /\S/ })
const dialogue = (page: Page, nom: string | RegExp) => page.getByRole('dialog', { name: nom })
const alerteBloquante = (page: Page) => page.getByRole('alertdialog')
const liste = (page: Page) => page.getByRole('list', { name: 'Tes astuces' })
const lignes = (page: Page) => liste(page).getByRole('listitem')
const filtre = (page: Page) => page.getByRole('searchbox', { name: 'Filtrer les astuces' })
const carteScience = (page: Page) => page.locator('section.carte-science')
const norm = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim()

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

const astucesDb = async (page: Page) => ((await dump(page)).astuces ?? []).sort((a, b) => a.creeLe.localeCompare(b.creeLe))
const soutiensDb = async (page: Page) => (await dump(page)).soutiens ?? []

async function aller(page: Page, route: string) {
  await page.goto(`/#${route}`)
  await expect(page.locator('main')).toBeVisible()
}

async function debordement(page: Page) {
  return page.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - window.innerWidth)
}

interface Saisie {
  situation?: string
  astuce?: string
  pourquoi?: string
  declencheurs?: string
}

async function remplir(dlg: ReturnType<typeof dialogue>, s: Saisie) {
  if (s.situation !== undefined) await dlg.getByLabel('Situation', { exact: true }).fill(s.situation)
  if (s.astuce !== undefined) await dlg.getByLabel('Astuce', { exact: true }).fill(s.astuce)
  if (s.pourquoi !== undefined) await dlg.getByLabel(/^Pourquoi ça marche/).fill(s.pourquoi)
  if (s.declencheurs !== undefined) await dlg.getByLabel(/^Mots-déclencheurs/).fill(s.declencheurs)
}

/** Onglet Astuces → « + Astuce » → saisie → Créer. */
async function creer(page: Page, s: Saisie & { situation: string; astuce: string }) {
  await aller(page, '/astuces')
  await page.getByRole('button', { name: 'Nouvelle astuce' }).click()
  const dlg = dialogue(page, 'Nouvelle astuce')
  await expect(dlg).toBeVisible()
  await remplir(dlg, s)
  await dlg.getByRole('button', { name: 'Créer', exact: true }).click()
  await expect(dlg).toHaveCount(0)
}

/** Clique deux fois dans le même instant (double tap). */
const deuxClics = (b: ReturnType<Page['getByRole']>) =>
  b.evaluate((el: HTMLElement) => {
    el.click()
    el.click()
  })

/** Clique toutes les 15 ms tant que le bouton est dans la page (3 s au plus). */
const clicsRepetes = (b: ReturnType<Page['getByRole']>) =>
  b.evaluate(
    (el: HTMLElement) =>
      new Promise<void>((fin) => {
        const t = setInterval(() => {
          if (!el.isConnected) {
            clearInterval(t)
            fin()
          } else el.click()
        }, 15)
        setTimeout(() => {
          clearInterval(t)
          fin()
        }, 3000)
      }),
  )

/** Éléments interactifs visibles de moins de 44×44 px, hors zones `inert`. */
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

/** Deux appareils : export / fusion par l'interface Sauvegarde. */
async function exporter(page: Page) {
  await page.goto('/#/sauvegarde')
  await expect(titre(page, 'Sauvegarde')).toBeVisible()
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Exporter maintenant' }).click()])
  return { nom: dl.suggestedFilename(), texte: await readFile((await dl.path())!, 'utf8') }
}
async function fusionner(page: Page, f: { nom: string; texte: string }) {
  await page.goto('/#/sauvegarde')
  await expect(titre(page, 'Sauvegarde')).toBeVisible()
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Fusionner avec mes données' }).click()])
  await chooser.setFiles({ name: f.nom, mimeType: 'application/json', buffer: Buffer.from(f.texte) })
  await expect(page.locator('.sv-message')).toBeVisible()
}
async function appareil(browser: Browser, baseURL: string | undefined, use: object, f: Fiches) {
  const ctx = await browser.newContext({ ...use, baseURL })
  const page = await ctx.newPage()
  await injecter(page, f)
  return { ctx, page }
}

/* ------------------------------------------------------------------ CA-46 : création */

test.describe('Création d\'une astuce (CA-46)', () => {
  test('onglet vide : « Astuces (0) », message d\'accueil, pas de filtre', async ({ page }) => {
    await injecter(page, base(), '/#/astuces')
    await expect(titre(page, 'Astuces (0)')).toBeVisible()
    await expect(page.getByText(/Pas encore d'astuce/)).toBeVisible()
    await expect(filtre(page)).toHaveCount(0)
    await expect(liste(page)).toHaveCount(0)
    await expect(nav(page).getByRole('button', { name: /Astuces/ })).toHaveAttribute('aria-current', 'page')
  })

  test('Situation et Astuce obligatoires : erreur sous chaque champ, focus sur le premier, rien d\'écrit', async ({ page }) => {
    await injecter(page, base(), '/#/astuces')
    await page.getByRole('button', { name: 'Nouvelle astuce' }).click()
    const dlg = dialogue(page, 'Nouvelle astuce')
    await expect(dlg.getByLabel('Situation', { exact: true })).toBeFocused()
    await dlg.getByRole('button', { name: 'Créer', exact: true }).click()
    await expect(dlg).toBeVisible()
    await expect(dlg.getByText('À remplir.')).toHaveCount(2)
    await expect(dlg.getByLabel('Situation', { exact: true })).toBeFocused()
    await expect(dlg.getByLabel('Situation', { exact: true })).toHaveAttribute('aria-invalid', 'true')
    await expect(dlg.getByLabel('Situation', { exact: true })).toHaveAccessibleDescription(/À remplir/)
    expect(await astucesDb(page)).toHaveLength(0)

    // Situation seule : l'erreur reste sur Astuce, et le focus y va.
    await remplir(dlg, { situation: 'Quand je doute' })
    await expect(dlg.getByText('À remplir.')).toHaveCount(1)
    await dlg.getByRole('button', { name: 'Créer', exact: true }).click()
    await expect(dlg.getByLabel('Astuce', { exact: true })).toBeFocused()
    expect(await astucesDb(page)).toHaveLength(0)

    // Astuce faite d'espaces seulement : toujours vide.
    await remplir(dlg, { astuce: '   \n  ' })
    await dlg.getByRole('button', { name: 'Créer', exact: true }).click()
    await expect(dlg).toBeVisible()
    await expect(dlg.getByText('À remplir.')).toHaveCount(1)
    expect(await astucesDb(page)).toHaveLength(0)

    // Pourquoi et déclencheurs sont facultatifs.
    await remplir(dlg, { astuce: 'Respirer lentement' })
    await dlg.getByRole('button', { name: 'Créer', exact: true }).click()
    await expect(dlg).toHaveCount(0)
    const a = await astucesDb(page)
    expect(a).toHaveLength(1)
    expect(a[0]).toMatchObject({ situation: 'Quand je doute', astuce: 'Respirer lentement', pourquoi: '', declencheurs: [] })
    expect(a[0].supprimeLe).toBeUndefined()
    await expect(toast(page).first()).toContainText('Astuce créée')
  })

  test('déclencheurs séparés par virgules, points-virgules et retours à la ligne ; doublons (casse, accents) retirés', async ({ page }) => {
    await injecter(page, base(), '/#/astuces')
    await creer(page, {
      situation: 'Quand je dois choisir',
      astuce: 'Faire un choix réversible',
      pourquoi: 'Le regret baisse',
      declencheurs: 'trancher, Trancher ; TRANCHÉR\nrespirer,  , #calme, CALME ,  deux   mots ',
    })
    const a = await astucesDb(page)
    expect(a[0].declencheurs).toEqual(['trancher', 'respirer', 'calme', 'deux mots'])
    expect(a[0].pourquoi).toBe('Le regret baisse')
    // En liste : une étiquette par déclencheur.
    const ligne = lignes(page).first()
    await expect(ligne).toContainText('Quand je dois choisir')
    await expect(ligne).toContainText('Faire un choix réversible')
    await expect(ligne.locator('.tag')).toHaveText(['trancher', 'respirer', 'calme', 'deux mots'])
    // Sur la fiche aussi.
    await ligne.getByRole('button').click()
    await expect(page.locator('ul.tags li.tag')).toHaveText(['trancher', 'respirer', 'calme', 'deux mots'])
  })

  test('l\'astuce créée apparaît en haut de la liste, le compteur du titre suit, le champ filtre apparaît', async ({ page }) => {
    await injecter(page, base({}, { astuces: [astuceFiche('a-vieille', { creeLe: jour(1), modifieLe: jour(1) })] }), '/#/astuces')
    await expect(titre(page, 'Astuces (1)')).toBeVisible()
    await creer(page, { situation: 'Nouvelle situation', astuce: 'Nouvelle astuce' })
    await expect(titre(page, 'Astuces (2)')).toBeVisible()
    await expect(lignes(page)).toHaveCount(2)
    await expect(lignes(page).first()).toContainText('Nouvelle situation')
    await expect(lignes(page).nth(1)).toContainText('Situation a-vieille')
    await expect(filtre(page)).toBeVisible()
  })

  test('Annuler après saisie : rien d\'écrit ; la feuille modifiée est bloquante (Échap et voile ne la ferment pas)', async ({ page }) => {
    await injecter(page, base(), '/#/astuces')
    await page.getByRole('button', { name: 'Nouvelle astuce' }).click()
    const dlg = dialogue(page, 'Nouvelle astuce')
    await page.keyboard.press('Escape') // intacte : se ferme
    await expect(dlg).toHaveCount(0)
    await page.getByRole('button', { name: 'Nouvelle astuce' }).click()
    await remplir(dlg, { situation: 'Brouillon' })
    await page.keyboard.press('Escape')
    await page.mouse.click(2, 2)
    await expect(dlg).toBeVisible()
    await expect(dlg.getByLabel('Situation', { exact: true })).toHaveValue('Brouillon')
    await dlg.getByRole('button', { name: 'Annuler' }).click()
    await expect(dlg).toHaveCount(0)
    expect(await astucesDb(page)).toHaveLength(0)
  })

  test('persistance : l\'astuce, ses déclencheurs et son lien survivent au rechargement', async ({ page }) => {
    await injecter(page, base(), '/#/astuces')
    await creer(page, { situation: 'Quand ça dure', astuce: 'Faire une pause', pourquoi: 'Le cerveau récupère', declencheurs: 'pause, repos' })
    await page.reload()
    await expect(lignes(page)).toHaveCount(1)
    await expect(lignes(page).first().locator('.tag')).toHaveText(['pause', 'repos'])
    await lignes(page).first().getByRole('button').click()
    await expect(page.getByText('Le cerveau récupère')).toBeVisible()
    expect((await astucesDb(page))[0]).toMatchObject({ situation: 'Quand ça dure', pourquoi: 'Le cerveau récupère', declencheurs: ['pause', 'repos'] })
  })
})

/* ------------------------------------------------------------------ fiche, modifier, supprimer */

test.describe('Fiche, modification, suppression', () => {
  const A1 = astuceFiche('a1', { situation: 'Quand je rumine', astuce: 'Nommer l\'émotion à voix haute', pourquoi: 'Nommer réduit l\'activation', declencheurs: ['ruminer', 'émotion'] })

  test('la fiche affiche Situation, Astuce, Pourquoi, science, déclencheurs, Soutient (0), Modifier, Supprimer', async ({ page }) => {
    await injecter(page, base({}, { astuces: [A1] }), '/#/a/a1')
    await expect(titre(page, 'Quand je rumine')).toBeVisible()
    const ordre = await page.locator('main h2').allTextContents()
    expect(ordre.map(norm)).toEqual(['Astuce', 'Pourquoi ça marche', 'Le pourquoi, selon la science', 'Mots-déclencheurs', "Réponses qu'elle soutient (0)"])
    await expect(page.getByText('Nommer l\'émotion à voix haute')).toBeVisible()
    await expect(page.getByText('Nommer réduit l\'activation')).toBeVisible()
    await expect(page.locator('ul.tags li.tag')).toHaveText(['ruminer', 'émotion'])
    await expect(page.getByRole('button', { name: 'Modifier' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Soutenir une réponse' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Supprimer cette astuce…' })).toBeVisible()
  })

  test('sans pourquoi ni déclencheur : textes d\'attente ; la fiche inconnue ou supprimée est « introuvable »', async ({ page }) => {
    await injecter(page, base({}, { astuces: [astuceFiche('a-nue'), astuceFiche('a-morte', { supprimeLe: jour(11) })] }), '/#/a/a-nue')
    await expect(page.getByText('Pas encore écrit.')).toBeVisible()
    await expect(page.getByText(/Aucun mot-déclencheur/)).toBeVisible()
    await aller(page, '/a/n-existe-pas')
    await expect(page.getByRole('button', { name: 'Modifier' })).toHaveCount(0)
    await aller(page, '/a/a-morte')
    await expect(page.getByRole('button', { name: 'Modifier' })).toHaveCount(0)
    await expect(page.getByText('Situation a-morte')).toHaveCount(0)
  })

  test('Modifier : champs pré-remplis, nouvelle fiche à la même identité, modifieLe avancé, création intacte', async ({ page }) => {
    await injecter(page, base({}, { astuces: [A1] }), '/#/a/a1')
    await page.getByRole('button', { name: 'Modifier' }).click()
    const dlg = dialogue(page, "Modifier l'astuce")
    await expect(dlg.getByLabel('Situation', { exact: true })).toHaveValue('Quand je rumine')
    await expect(dlg.getByLabel('Astuce', { exact: true })).toHaveValue("Nommer l'émotion à voix haute")
    await expect(dlg.getByLabel(/^Pourquoi ça marche/)).toHaveValue("Nommer réduit l'activation")
    await expect(dlg.getByLabel(/^Mots-déclencheurs/)).toHaveValue('ruminer, émotion')
    await remplir(dlg, { situation: 'Quand je rumine la nuit', declencheurs: 'ruminer, nuit, RUMINER' })
    await dlg.getByRole('button', { name: 'Enregistrer' }).click()
    await expect(dlg).toHaveCount(0)
    await expect(toast(page).first()).toContainText('Astuce modifiée')
    await expect(titre(page, 'Quand je rumine la nuit')).toBeVisible()
    await expect(page.locator('ul.tags li.tag')).toHaveText(['ruminer', 'nuit'])
    const a = await astucesDb(page)
    expect(a).toHaveLength(1)
    expect(a[0]).toMatchObject({ id: 'a1', creeLe: T, astuce: A1.astuce, pourquoi: A1.pourquoi, declencheurs: ['ruminer', 'nuit'] })
    expect(Date.parse(a[0].modifieLe)).toBeGreaterThan(Date.parse(T))
  })

  test('Modifier sans rien changer : rien n\'est écrit (modifieLe identique) ; vider Situation est refusé', async ({ page }) => {
    await injecter(page, base({}, { astuces: [A1] }), '/#/a/a1')
    await page.getByRole('button', { name: 'Modifier' }).click()
    const dlg = dialogue(page, "Modifier l'astuce")
    await dlg.getByRole('button', { name: 'Enregistrer' }).click()
    await expect(dlg).toHaveCount(0)
    expect((await astucesDb(page))[0].modifieLe).toBe(T)
    await page.getByRole('button', { name: 'Modifier' }).click()
    await remplir(dlg, { situation: '  ' })
    await dlg.getByRole('button', { name: 'Enregistrer' }).click()
    await expect(dlg.getByText('À remplir.')).toBeVisible()
    await expect(dlg).toBeVisible()
    expect((await astucesDb(page))[0]).toMatchObject({ situation: 'Quand je rumine', modifieLe: T })
  })

  test('Supprimer : confirmation d\'abord ; Annuler ne fait rien ; Supprimer retire de la liste, de Chercher, garde la fiche en base', async ({ page }) => {
    await injecter(page, base({}, { astuces: [A1, astuceFiche('a2')] }), '/#/astuces')
    await lignes(page).filter({ hasText: 'Quand je rumine' }).getByRole('button').click()
    await page.getByRole('button', { name: 'Supprimer cette astuce…' }).click()
    const conf = alerteBloquante(page)
    await expect(conf).toBeVisible()
    await expect(conf).toContainText('Supprimer cette astuce ?')
    await expect(conf).toContainText('Rien n\'est effacé')
    await expect(conf.getByRole('button', { name: 'Annuler' })).toBeFocused()
    await conf.getByRole('button', { name: 'Annuler' }).click()
    await expect(conf).toHaveCount(0)
    expect((await astucesDb(page)).find((a) => a.id === 'a1')!.supprimeLe).toBeUndefined()

    await page.getByRole('button', { name: 'Supprimer cette astuce…' }).click()
    await conf.getByRole('button', { name: 'Supprimer' }).click()
    await expect(titre(page, 'Astuces (1)')).toBeVisible()
    await expect(toast(page).first()).toContainText('Astuce supprimée')
    await expect(lignes(page)).toHaveCount(1)
    await expect(page.getByText('Quand je rumine')).toHaveCount(0)
    const db = await astucesDb(page)
    expect(db).toHaveLength(2) // rien d'effacé
    expect(db.find((a) => a.id === 'a1')!.supprimeLe).toBeTruthy()
    // Plus trouvée par Chercher.
    await nav(page).getByRole('button', { name: 'Chercher' }).click()
    await page.getByRole('searchbox', { name: 'Chercher' }).fill('ruminer')
    await expect(page.getByText('Rien trouvé pour « ruminer ».')).toBeVisible()
    await expect(page.getByRole('heading', { level: 2 })).toHaveCount(0)
  })

  test('une suppression annulée par Échap ne supprime rien', async ({ page }) => {
    await injecter(page, base({}, { astuces: [A1] }), '/#/a/a1')
    await page.getByRole('button', { name: 'Supprimer cette astuce…' }).click()
    await expect(alerteBloquante(page)).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(alerteBloquante(page)).toHaveCount(0)
    expect((await astucesDb(page))[0].supprimeLe).toBeUndefined()
  })
})

/* ------------------------------------------------------------------ liste */

test.describe('Liste des astuces', () => {
  test('de la plus récente à la plus ancienne (même date : ordre stable)', async ({ page }) => {
    await injecter(
      page,
      base({}, {
        astuces: [
          astuceFiche('a-b', { situation: 'B milieu', creeLe: jour(5) }),
          astuceFiche('a-a', { situation: 'A ancienne', creeLe: jour(2) }),
          astuceFiche('a-c', { situation: 'C récente', creeLe: jour(9) }),
        ],
      }),
      '/#/astuces',
    )
    await expect(lignes(page)).toHaveCount(3)
    await expect(lignes(page).nth(0)).toContainText('C récente')
    await expect(lignes(page).nth(1)).toContainText('B milieu')
    await expect(lignes(page).nth(2)).toContainText('A ancienne')
  })

  test('une ligne = situation, « → astuce », déclencheurs, « soutient N », indicateur science compact', async ({ page }) => {
    await injecter(
      page,
      base({}, {
        astuces: [
          astuceFiche('a1', { situation: 'Situation un', astuce: 'Faire un', declencheurs: ['alpha', 'beta'], creeLe: jour(3) }),
          astuceFiche('a2', { situation: 'Situation deux', astuce: 'Faire deux', creeLe: jour(2) }),
          astuceFiche('a3', { situation: 'Situation trois', astuce: 'Faire trois', creeLe: jour(1) }),
        ],
        soutiens: [soutienFiche('a1', ID.l1), soutienFiche('a1', ID.h1), soutienFiche('a2', ID.l1)],
        evaluationsScience: [evalAstuce('a1', 'debattu'), evalAstuce('a2', 'contraire'), evalAstuce('a3', 'soutenu'), evalAstuce('a3', 'non_evalue', '2026-12-12T10:00:00.000Z')],
      }),
      '/#/astuces',
    )
    const l1 = lignes(page).nth(0)
    await expect(l1).toContainText('Situation un')
    await expect(l1.locator('.ast-fleche')).toContainText('→ Faire un')
    await expect(l1.locator('.tag')).toHaveText(['alpha', 'beta'])
    await expect(l1).toContainText('soutient 2 réponses')
    await expect(l1.locator('.sc-compacte')).toHaveCount(1)
    expect(norm(await l1.locator('.sc-compacte').textContent())).toBe('Science : Débattu')

    const l2 = lignes(page).nth(1)
    await expect(l2).toContainText('soutient 1 réponse')
    await expect(l2).not.toContainText('soutient 1 réponses')
    expect(norm(await l2.locator('.sc-compacte').textContent())).toBe('Science : Contredit')

    // Remise à zéro (non évalué le plus récent) : rien, ni soutien, ni étiquette.
    const l3 = lignes(page).nth(2)
    await expect(l3.locator('.sc-compacte')).toHaveCount(0)
    await expect(l3).not.toContainText('soutient')
    await expect(l3.locator('.tag')).toHaveCount(0)
    // Nom accessible de la ligne : tout y est (VoiceOver).
    const nom = norm(await l1.getByRole('button').evaluate((b) => (b as HTMLElement).innerText))
    expect(nom).toContain('alpha')
    await expect(page.getByRole('button', { name: /Situation un.*Déclencheurs.*alpha.*soutient 2 réponses.*Science : Débattu/s })).toBeVisible()
  })

  test('filtre tolérant (fautes, accents, majuscules, préfixe), par déclencheur ou par texte ; surlignage ; « Aucune astuce pour… »', async ({ page }) => {
    await injecter(
      page,
      base({}, {
        astuces: [
          astuceFiche('a-t', { situation: 'Quand je dois décider', astuce: 'Choisir vite', declencheurs: ['trancher'], creeLe: jour(3) }),
          astuceFiche('a-r', { situation: 'Quand je suis tendu', astuce: 'Respirer par le ventre', pourquoi: 'Le rythme cardiaque ralentit', creeLe: jour(2) }),
        ],
      }),
      '/#/astuces',
    )
    for (const q of ['tranhcer', 'TRANCHÉR', 'tranch', 'TRANCHER']) {
      await filtre(page).fill(q)
      await expect(lignes(page), q).toHaveCount(1)
      await expect(lignes(page).first(), q).toContainText('Quand je dois décider')
    }
    await filtre(page).fill('cardiaque')
    await expect(lignes(page)).toHaveCount(1)
    await expect(lignes(page).first()).toContainText('Respirer par le ventre')
    await filtre(page).fill('respirer')
    await expect(lignes(page).first().locator('mark')).toHaveText(['Respirer'])
    await filtre(page).fill('zzzzqq')
    await expect(lignes(page)).toHaveCount(0)
    await expect(page.getByText('Aucune astuce pour « zzzzqq ».')).toBeVisible()
    await filtre(page).fill('')
    await expect(lignes(page)).toHaveCount(2)
    // Le titre garde le total, pas le nombre filtré.
    await expect(titre(page, 'Astuces (2)')).toBeVisible()
  })

  test('le filtre est conservé en ouvrant une astuce puis en revenant (et après un rechargement)', async ({ page }) => {
    await injecter(
      page,
      base({}, {
        astuces: [
          astuceFiche('a-t', { situation: 'Quand je dois décider', declencheurs: ['trancher'], creeLe: jour(3) }),
          astuceFiche('a-r', { situation: 'Quand je suis tendu', creeLe: jour(2) }),
        ],
      }),
      '/#/astuces',
    )
    await filtre(page).fill('tranhcer')
    await expect(lignes(page)).toHaveCount(1)
    await lignes(page).first().getByRole('button').click()
    await expect(titre(page, 'Quand je dois décider')).toBeVisible()
    await page.getByRole('button', { name: /^Retour/ }).click()
    await expect(titre(page, /^Astuces/)).toBeVisible()
    await expect(filtre(page)).toHaveValue('tranhcer')
    await expect(lignes(page)).toHaveCount(1)
    await page.reload()
    await expect(filtre(page)).toHaveValue('tranhcer')
    await expect(lignes(page)).toHaveCount(1)
    // Effacer : toute la liste.
    await page.getByRole('button', { name: /Effacer la recherche/ }).click()
    await expect(lignes(page)).toHaveCount(2)
  })

  test('plus de 100 astuces : 100 d\'abord, « Afficher plus (N autres) » complète ; un filtre repart de la première page', async ({ page }) => {
    const toutes = Array.from({ length: 105 }, (_, i) => astuceFiche(`m${String(i).padStart(3, '0')}`, { situation: `Cas numéro ${i}`, creeLe: new Date(Date.UTC(2026, 10, 1) + i * 60_000).toISOString() }))
    await injecter(page, base({}, { astuces: toutes }), '/#/astuces')
    await expect(titre(page, 'Astuces (105)')).toBeVisible()
    await expect(lignes(page)).toHaveCount(100)
    await expect(lignes(page).first()).toContainText('Cas numéro 104') // la plus récente
    const plus = page.getByRole('button', { name: 'Afficher plus (5 autres)' })
    await expect(plus).toBeVisible()
    await plus.click()
    await expect(lignes(page)).toHaveCount(105)
    await expect(plus).toHaveCount(0)
    await expect(lignes(page).last()).toContainText('Cas numéro 0')
    // Filtre : 105 correspondances, de nouveau 100 puis « plus ».
    await filtre(page).fill('cas')
    await expect(lignes(page)).toHaveCount(100)
    await expect(page.getByRole('button', { name: 'Afficher plus (5 autres)' })).toBeVisible()
    await filtre(page).fill('numéro 7')
    await expect(page.getByRole('button', { name: /Afficher plus/ })).toHaveCount(0)
  })

  test('exactement 100 astuces : pas de « Afficher plus »', async ({ page }) => {
    const toutes = Array.from({ length: 100 }, (_, i) => astuceFiche(`n${String(i).padStart(3, '0')}`, { creeLe: new Date(Date.UTC(2026, 10, 1) + i * 60_000).toISOString() }))
    await injecter(page, base({}, { astuces: toutes }), '/#/astuces')
    await expect(lignes(page)).toHaveCount(100)
    await expect(page.getByRole('button', { name: /Afficher plus/ })).toHaveCount(0)
  })

  test('une astuce supprimée n\'est pas dans la liste ni dans le total', async ({ page }) => {
    await injecter(page, base({}, { astuces: [astuceFiche('a1'), astuceFiche('a2', { supprimeLe: jour(11) })] }), '/#/astuces')
    await expect(titre(page, 'Astuces (1)')).toBeVisible()
    await expect(lignes(page)).toHaveCount(1)
  })
})

/* ------------------------------------------------------------------ CA-47 : soutient */

test.describe('Lien « soutient » (CA-47)', () => {
  const A1 = astuceFiche('a1', { situation: 'Quand je doute', astuce: 'Respirer', declencheurs: ['doute'] })
  const A2 = astuceFiche('a2', { situation: 'Quand je rumine', astuce: 'Marcher', creeLe: jour(11) })

  const selecteurReponse = (page: Page) => dialogue(page, 'Soutenir quelle réponse ?')
  const selecteurAstuce = (page: Page) => dialogue(page, 'Accrocher quelle astuce ?')

  test('depuis l\'astuce : « Soutenir une réponse » → la réponse (cherchée) ; visible côté astuce, côté réponse, vue question, liste', async ({ page }) => {
    await injecter(page, base({}, { astuces: [A1] }), '/#/a/a1')
    await page.getByRole('button', { name: 'Soutenir une réponse' }).click()
    const sel = selecteurReponse(page)
    await expect(sel).toBeVisible()
    await expect(sel.getByRole('searchbox', { name: 'Chercher une réponse' })).toBeFocused()
    await sel.getByRole('searchbox').fill('libre')
    await expect(sel.getByRole('listitem')).toHaveCount(1)
    await sel.getByRole('button', { name: new RegExp(TXT.l1) }).click()
    await expect(sel).toHaveCount(0)
    await expect(toast(page).first()).toContainText("L'astuce soutient maintenant cette réponse")

    // Côté astuce.
    await expect(page.getByRole('heading', { level: 2, name: "Réponses qu'elle soutient (1)" })).toBeVisible()
    await expect(page.locator('section[aria-labelledby="t-soutient"]')).toContainText(TXT.l1)
    // Base : id déterministe.
    const s = await soutiensDb(page)
    expect(s).toHaveLength(1)
    expect(s[0]).toMatchObject({ id: `a1>${ID.l1}`, astuceId: 'a1', reponseId: ID.l1 })
    expect(s[0].supprimeLe).toBeUndefined()

    // Côté réponse.
    await page.locator('section[aria-labelledby="t-soutient"]').getByRole('button', { name: new RegExp(TXT.l1) }).first().click()
    await expect(titre(page, TXT.l1)).toBeVisible()
    await expect(page.getByRole('heading', { level: 2, name: 'Astuces qui la soutiennent (1)' })).toBeVisible()
    const bloc = page.locator('section[aria-labelledby="t-soutenue"]')
    await expect(bloc).toContainText('Quand je doute')
    await expect(bloc).toContainText('→ Respirer')
    // Vue question : « 1 astuce » dans la ligne méta de la réponse.
    await aller(page, '/q/seed-libre-arbitre')
    const ligneReponse = page.locator('li.rep', { hasText: TXT.l1 })
    expect(norm(await ligneReponse.locator('.rep-meta').textContent())).toBe('1 astuce')
    await expect(page.locator('li.rep', { hasText: TXT.l2 }).locator('.rep-meta')).toHaveCount(0)
    // Liste des astuces.
    await aller(page, '/astuces')
    await expect(lignes(page).first()).toContainText('soutient 1 réponse')
  })

  test('depuis la réponse : « Accrocher une astuce » (astuces récentes d\'abord, déjà liées exclues) ; visible des deux côtés', async ({ page }) => {
    await injecter(page, base({}, { astuces: [A1, A2], soutiens: [soutienFiche('a1', ID.l1)] }), `/#/r/${ID.l1}`)
    await expect(page.getByRole('heading', { level: 2, name: 'Astuces qui la soutiennent (1)' })).toBeVisible()
    await page.getByRole('button', { name: 'Accrocher une astuce' }).click()
    const sel = selecteurAstuce(page)
    await expect(sel).toBeVisible()
    await expect(sel.getByRole('searchbox', { name: 'Chercher une astuce' })).toBeFocused()
    // a1 est déjà liée : seule a2 est proposée.
    await expect(sel.getByRole('listitem')).toHaveCount(1)
    await expect(sel.getByRole('listitem').first()).toContainText('Quand je rumine')
    await sel.getByRole('searchbox').fill('zzzz')
    await expect(sel.getByText('Aucune astuce trouvée.')).toBeVisible()
    await sel.getByRole('searchbox').fill('rumin')
    await sel.getByRole('button', { name: /Quand je rumine/ }).click()
    await expect(sel).toHaveCount(0)
    await expect(page.getByRole('heading', { level: 2, name: 'Astuces qui la soutiennent (2)' })).toBeVisible()
    const bloc = page.locator('section[aria-labelledby="t-soutenue"]')
    await expect(bloc).toContainText('Quand je rumine')
    await expect(bloc).toContainText('Quand je doute')
    // Côté astuce.
    await aller(page, '/a/a2')
    await expect(page.getByRole('heading', { level: 2, name: "Réponses qu'elle soutient (1)" })).toBeVisible()
    await expect(page.locator('section[aria-labelledby="t-soutient"]')).toContainText(TXT.l1)
    // Vue question : « 2 astuces ».
    await aller(page, '/q/seed-libre-arbitre')
    expect(norm(await page.locator('li.rep', { hasText: TXT.l1 }).locator('.rep-meta').textContent())).toBe('2 astuces')
  })

  test('le sélecteur d\'astuce ne propose pas les astuces supprimées ; celui de réponse exclut les réponses déjà soutenues', async ({ page }) => {
    await injecter(page, base({}, { astuces: [A1, A2, astuceFiche('a-morte', { supprimeLe: jour(12), situation: 'Fantôme' })], soutiens: [soutienFiche('a1', ID.l1)] }), `/#/r/${ID.h1}`)
    await page.getByRole('button', { name: 'Accrocher une astuce' }).click()
    const sel = selecteurAstuce(page)
    await expect(sel.getByRole('listitem')).toHaveCount(2)
    await expect(sel).not.toContainText('Fantôme')
    await sel.getByRole('button', { name: 'Annuler' }).click()
    await aller(page, '/a/a1')
    await page.getByRole('button', { name: 'Soutenir une réponse' }).click()
    const selR = selecteurReponse(page)
    await expect(selR).toBeVisible()
    await expect(selR).toContainText(TXT.h1)
    await expect(selR).not.toContainText(TXT.l1)
  })

  test('« Retirer » des deux côtés ; refaire le lien reprend la même fiche (même id, jamais deux)', async ({ page }) => {
    await injecter(page, base({}, { astuces: [A1], soutiens: [soutienFiche('a1', ID.l1)] }), '/#/a/a1')
    // Retirer côté astuce.
    await page.getByRole('button', { name: /^Retirer le lien avec/ }).click()
    await expect(page.getByRole('heading', { level: 2, name: "Réponses qu'elle soutient (0)" })).toBeVisible()
    await expect(toast(page).first()).toContainText('Lien « soutient » retiré')
    await expect(page.getByRole('button', { name: 'Soutenir une réponse' })).toBeFocused()
    let s = await soutiensDb(page)
    expect(s).toHaveLength(1)
    expect(s[0].supprimeLe).toBeTruthy()
    await aller(page, `/r/${ID.l1}`)
    await expect(page.getByRole('heading', { level: 2, name: 'Astuces qui la soutiennent (0)' })).toBeVisible()
    await aller(page, '/q/seed-libre-arbitre')
    await expect(page.locator('li.rep', { hasText: TXT.l1 }).locator('.rep-meta')).toHaveCount(0)

    // Refaire depuis la réponse : même fiche reprise.
    await aller(page, `/r/${ID.l1}`)
    await page.getByRole('button', { name: 'Accrocher une astuce' }).click()
    await selecteurAstuce(page).getByRole('button', { name: /Quand|Situation/ }).first().click()
    await expect(page.getByRole('heading', { level: 2, name: 'Astuces qui la soutiennent (1)' })).toBeVisible()
    s = await soutiensDb(page)
    expect(s).toHaveLength(1)
    expect(s[0].id).toBe(`a1>${ID.l1}`)
    expect(s[0].supprimeLe).toBeUndefined()

    // Retirer côté réponse, puis refaire côté astuce : toujours une seule fiche.
    await page.getByRole('button', { name: /^Retirer le lien avec l'astuce/ }).click()
    await expect(page.getByRole('heading', { level: 2, name: 'Astuces qui la soutiennent (0)' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Accrocher une astuce' })).toBeFocused()
    await aller(page, '/a/a1')
    await page.getByRole('button', { name: 'Soutenir une réponse' }).click()
    await selecteurReponse(page).getByRole('searchbox').fill('libres')
    await selecteurReponse(page).getByRole('button', { name: new RegExp(TXT.l1) }).click()
    await expect(page.getByRole('heading', { level: 2, name: "Réponses qu'elle soutient (1)" })).toBeVisible()
    s = await soutiensDb(page)
    expect(s).toHaveLength(1)
    expect(s[0].supprimeLe).toBeUndefined()
  })

  test('une astuce peut soutenir plusieurs réponses, une réponse plusieurs astuces', async ({ page }) => {
    await injecter(page, base({}, { astuces: [A1, A2], soutiens: [soutienFiche('a1', ID.l1), soutienFiche('a1', ID.h1), soutienFiche('a2', ID.l1)] }), '/#/a/a1')
    await expect(page.getByRole('heading', { level: 2, name: "Réponses qu'elle soutient (2)" })).toBeVisible()
    await aller(page, `/r/${ID.l1}`)
    await expect(page.getByRole('heading', { level: 2, name: 'Astuces qui la soutiennent (2)' })).toBeVisible()
    await aller(page, `/r/${ID.h1}`)
    await expect(page.getByRole('heading', { level: 2, name: 'Astuces qui la soutiennent (1)' })).toBeVisible()
  })

  test('le soutien n\'a aucun effet sur le classement, le fil vert, ni les contradictions', async ({ page }) => {
    // l1 (n°1 de « libre arbitre ») et h1 (n°1 de « hasard ») : contradiction ACTIVE (les deux dans le fil vert).
    const contra = { id: `${ID.h1}~${ID.l1}`, a: ID.h1, b: ID.l1, creeLe: T, modifieLe: T }
    await injecter(page, base({}, { astuces: [A1, A2], contradictions: [contra] }), '/#/filvert')
    const etatAvant = async () => {
      const d = await dump(page)
      return {
        classements: d.classementVersions,
        reponses: d.reponses,
        versions: d.reponseVersions,
        contradictions: d.contradictions,
        questions: d.questions,
        rattachements: d.rattachements,
      }
    }
    const filVert = async () => {
      await aller(page, '/filvert')
      return norm(await page.locator('main').innerText())
    }
    const avantDb = await etatAvant()
    const avantFv = await filVert()
    expect(avantFv).toContain(TXT.l1)
    const bandeauxAvant = await page.getByText(/contradiction/i).count()

    // Soutenir la n°1 (en contradiction), puis la n°2, puis la n°1 de l'autre question ; depuis les deux côtés.
    await aller(page, '/a/a1')
    for (const [filtreTxt, texte] of [['libres', TXT.l1], ['déterminé', TXT.l2], ['hasard est réel', TXT.h1]]) {
      await page.getByRole('button', { name: 'Soutenir une réponse' }).click()
      const sel = selecteurReponse(page)
      await sel.getByRole('searchbox').fill(filtreTxt)
      await sel.getByRole('button', { name: new RegExp(texte) }).first().click()
      await expect(sel).toHaveCount(0)
      await expect(alerteBloquante(page)).toHaveCount(0)
    }
    await aller(page, `/r/${ID.l1}`)
    await page.getByRole('button', { name: 'Accrocher une astuce' }).click()
    await selecteurAstuce(page).getByRole('button', { name: /Quand je rumine/ }).click()
    await expect(alerteBloquante(page)).toHaveCount(0)
    await expect(page.getByRole('heading', { level: 2, name: 'Astuces qui la soutiennent (2)' })).toBeVisible()

    const apresDb = await etatAvant()
    expect(apresDb).toEqual(avantDb) // classements, réponses, versions, contradictions : intacts
    expect(await filVert()).toBe(avantFv)
    expect(await page.getByText(/contradiction/i).count()).toBe(bandeauxAvant)
    // Le classement affiché d'une question est inchangé aussi.
    await aller(page, '/q/seed-libre-arbitre')
    const rangs = await page.locator('li.rep').allInnerTexts()
    expect(norm(rangs[0])).toContain(TXT.l1)
    expect(norm(rangs[1])).toContain(TXT.l2)
    // Retirer ne change rien non plus.
    await aller(page, '/a/a1')
    await page.getByRole('button', { name: /^Retirer le lien avec/ }).first().click()
    await expect(alerteBloquante(page)).toHaveCount(0)
    expect(await etatAvant()).toEqual(avantDb)
  })

  test('astuce supprimée : ses liens sont ignorés (réponse, vue question), sans être réécrits ; réponse supprimée : ignorée côté astuce', async ({ page }) => {
    await injecter(page, base({}, { astuces: [A1, A2], soutiens: [soutienFiche('a1', ID.l1), soutienFiche('a2', ID.l1), soutienFiche('a2', ID.h1)] }), '/#/a/a1')
    await page.getByRole('button', { name: 'Supprimer cette astuce…' }).click()
    await expect(alerteBloquante(page)).toContainText('Elle n\'apparaîtra plus sur la réponse qu\'elle soutient.')
    await alerteBloquante(page).getByRole('button', { name: 'Supprimer' }).click()
    await expect(titre(page, /^Astuces/)).toBeVisible()
    await aller(page, `/r/${ID.l1}`)
    await expect(page.getByRole('heading', { level: 2, name: 'Astuces qui la soutiennent (1)' })).toBeVisible()
    await expect(page.locator('section[aria-labelledby="t-soutenue"]')).not.toContainText('Quand je doute')
    await aller(page, '/q/seed-libre-arbitre')
    expect(norm(await page.locator('li.rep', { hasText: TXT.l1 }).locator('.rep-meta').textContent())).toBe('1 astuce')
    expect((await soutiensDb(page)).filter((s) => !s.supprimeLe)).toHaveLength(3) // rien réécrit

    // Réponse supprimée (logique) : l'astuce ne la liste plus.
    await ecrireFiches(page, { reponses: [{ id: ID.h1, questionId: 'seed-hasard', creeLe: T, modifieLe: jour(13), supprimeLe: jour(13) }] })
    await page.reload()
    await aller(page, '/a/a2')
    await expect(page.getByRole('heading', { level: 2, name: "Réponses qu'elle soutient (1)" })).toBeVisible()
    await expect(page.locator('section[aria-labelledby="t-soutient"]')).not.toContainText(TXT.h1)
  })

  test('« Retirer » : nom accessible précis ; liens cliquables vers la réponse et vers l\'astuce', async ({ page }) => {
    await injecter(page, base({}, { astuces: [A1], soutiens: [soutienFiche('a1', ID.l1)] }), '/#/a/a1')
    await expect(page.getByRole('button', { name: `Retirer le lien avec « ${TXT.l1} »` })).toBeVisible()
    await aller(page, `/r/${ID.l1}`)
    await expect(page.getByRole('button', { name: "Retirer le lien avec l'astuce « Quand je doute »" })).toBeVisible()
    await page.locator('section[aria-labelledby="t-soutenue"]').getByRole('button', { name: /Quand je doute/ }).first().click()
    await expect(titre(page, 'Quand je doute')).toBeVisible()
  })
})

/* ------------------------------------------------------------------ CA-3 : ranger une idée */

test.describe('Ranger une idée en astuce (CA-3)', () => {
  const IDEE = { id: 'i1', texte: 'Respirer en comptant jusqu\'à quatre', creeLe: jour(4), modifieLe: jour(4) }

  test('« Astuce » ouvre « Ranger en astuce », idée dans Astuce ; Situation obligatoire ; l\'idée quitte la liste et pointe vers l\'astuce', async ({ page }) => {
    await injecter(page, base({}, { idees: [IDEE, { id: 'i2', texte: 'Autre idée', creeLe: jour(5), modifieLe: jour(5) }] }), '/#/idees')
    await expect(page.getByText('Le rangement en astuce arrivera')).toHaveCount(0)
    const groupe = page.getByRole('group', { name: /Ranger « Respirer en comptant/ })
    await groupe.getByRole('button', { name: 'Astuce', exact: true }).click()
    const dlg = dialogue(page, 'Ranger en astuce')
    await expect(dlg).toBeVisible()
    await expect(dlg.getByLabel('Astuce', { exact: true })).toHaveValue(IDEE.texte)
    await expect(dlg.getByLabel('Situation', { exact: true })).toHaveValue('')
    await dlg.getByRole('button', { name: 'Ranger', exact: true }).click()
    await expect(dlg.getByText('À remplir.')).toBeVisible()
    expect(await astucesDb(page)).toHaveLength(0)
    await remplir(dlg, { situation: 'Quand je panique', pourquoi: 'Ralentit le cœur', declencheurs: 'panique, stress' })
    await dlg.getByRole('button', { name: 'Ranger', exact: true }).click()
    await expect(dlg).toHaveCount(0)
    await expect(toast(page).first()).toContainText('Idée rangée en astuce')
    // L'idée quitte la liste ; l'autre reste.
    await expect(page.getByText(IDEE.texte)).toHaveCount(0)
    await expect(page.getByText('Autre idée')).toBeVisible()
    // Base : une astuce, l'idée marquée rangée avec le lien.
    const d = await dump(page)
    expect(d.astuces).toHaveLength(1)
    expect(d.astuces[0]).toMatchObject({ situation: 'Quand je panique', astuce: IDEE.texte, pourquoi: 'Ralentit le cœur', declencheurs: ['panique', 'stress'] })
    const idee = d.idees.find((i) => i.id === 'i1')!
    expect(idee.rangeeLe).toBeTruthy()
    expect(idee.rangeeEn).toEqual({ type: 'astuce', id: d.astuces[0].id })
    expect(d.idees.find((i) => i.id === 'i2')!.rangeeLe).toBeUndefined()
    // L'astuce est dans l'onglet.
    await aller(page, '/astuces')
    await expect(lignes(page)).toHaveCount(1)
    await expect(lignes(page).first()).toContainText('Quand je panique')
  })

  test('Annuler : l\'idée reste à trier, aucune astuce', async ({ page }) => {
    await injecter(page, base({}, { idees: [IDEE] }), '/#/idees')
    await page.getByRole('button', { name: 'Astuce', exact: true }).click()
    await dialogue(page, 'Ranger en astuce').getByRole('button', { name: 'Annuler' }).click()
    await expect(page.getByText(IDEE.texte)).toBeVisible()
    expect(await astucesDb(page)).toHaveLength(0)
  })

  test('ranger depuis le texte saisi par la saisie express (bout en bout)', async ({ page }) => {
    await injecter(page, base())
    const c = page.getByRole('textbox', { name: 'Noter une idée ou une question' })
    await c.fill('Marcher dix minutes dehors')
    await c.press('Enter')
    await aller(page, '/idees')
    await page.getByRole('button', { name: 'Astuce', exact: true }).click()
    const dlg = dialogue(page, 'Ranger en astuce')
    await expect(dlg.getByLabel('Astuce', { exact: true })).toHaveValue('Marcher dix minutes dehors')
    await remplir(dlg, { situation: 'Quand je suis bloqué' })
    await dlg.getByRole('button', { name: 'Ranger', exact: true }).click()
    await expect(page.getByText('Rien à trier')).toBeVisible()
  })

  test('double tap sur « Ranger » : une seule astuce créée', async ({ page }) => {
    await injecter(page, base({}, { idees: [IDEE] }), '/#/idees')
    await page.getByRole('button', { name: 'Astuce', exact: true }).click()
    const dlg = dialogue(page, 'Ranger en astuce')
    await remplir(dlg, { situation: 'Quand je panique' })
    await deuxClics(dlg.getByRole('button', { name: 'Ranger', exact: true }))
    await expect(dlg).toHaveCount(0)
    expect(await astucesDb(page)).toHaveLength(1)
  })
})

/* ------------------------------------------------------------------ Chercher (CA-48, CA-49, CA-51) */

test.describe('Chercher : les astuces (CA-49)', () => {
  const AT = astuceFiche('a-t', {
    situation: 'Quand je dois décider vite',
    astuce: 'Choisir sans attendre',
    pourquoi: 'Le doute fatigue',
    declencheurs: ['trancher', 'décision'],
    creeLe: jour(6),
  })
  const donnees = base({}, {
    astuces: [AT],
    questions: [{ id: 'q-tr', texte: 'Comment trancher entre raison et émotion ?', creeLe: jour(1), modifieLe: jour(1) }],
    rattachements: [{ id: 'racine>q-tr', questionId: 'q-tr', parentId: 'racine', ordre: 900, creeLe: jour(1), modifieLe: jour(1) }],
  })
  const champ = (page: Page) => page.getByRole('searchbox', { name: 'Chercher' })

  for (const requete of ['tranchér', 'TRANCHER', 'tranhcer', 'tranch', 'TRANCHÉR', 'Trancher']) {
    test(`« ${requete} » trouve l'astuce par son déclencheur, groupe Astuces en tête, déclencheur surligné`, async ({ page }) => {
      await injecter(page, donnees, '/#/chercher')
      await expect(champ(page)).toBeFocused()
      await champ(page).fill(requete)
      await expect(page.getByRole('heading', { level: 2 }).first()).toHaveText('Astuces (1)')
      const titres = await page.getByRole('heading', { level: 2 }).allTextContents()
      expect(titres.map(norm)).toEqual(['Astuces (1)', 'Questions (1)']) // groupes vides masqués (Design, phase 2)
      const g = page.getByRole('region', { name: 'Astuces (1)' })
      await expect(g).toContainText('Quand je dois décider vite')
      await expect(g).toContainText('→ Choisir sans attendre')
      await expect(g.locator('.tag')).toHaveText(['trancher']) // seul le déclencheur trouvé
      await expect(g.locator('.tag mark').first()).toBeVisible()
      await expect(g).not.toContainText('décision')
      // Pas d'indicateur science dans les résultats (D9.2).
      await expect(g.locator('.sc')).toHaveCount(0)
    })
  }

  test('un résultat ouvre la fiche ; texte, pourquoi et autres déclencheurs sont aussi cherchés', async ({ page }) => {
    await injecter(page, donnees, '/#/chercher')
    await champ(page).fill('fatigue')
    const g = page.getByRole('region', { name: 'Astuces (1)' })
    await expect(g).toContainText('Pourquoi :')
    await expect(g.locator('mark')).toHaveText(['fatigue'])
    await champ(page).fill('decision')
    await expect(page.getByRole('heading', { level: 2, name: 'Astuces (1)' })).toBeVisible()
    await champ(page).fill('attendre')
    await g.getByRole('button').click()
    await expect(titre(page, 'Quand je dois décider vite')).toBeVisible()
  })

  test('une astuce créée, modifiée ou supprimée dans l\'appli est aussitôt (dé)trouvée', async ({ page }) => {
    await injecter(page, base(), '/#/astuces')
    await creer(page, { situation: 'Quand je remets à demain', astuce: 'Deux minutes', declencheurs: 'procrastiner' })
    await nav(page).getByRole('button', { name: 'Chercher' }).click()
    await champ(page).fill('procrastiner')
    await expect(page.getByRole('heading', { level: 2, name: 'Astuces (1)' })).toBeVisible()
    // Modifier le déclencheur : l'ancien n'est plus trouvé.
    await nav(page).getByRole('button', { name: /Astuces/ }).click()
    await lignes(page).first().getByRole('button').click()
    await page.getByRole('button', { name: 'Modifier' }).click()
    await remplir(dialogue(page, "Modifier l'astuce"), { declencheurs: 'reporter' })
    await dialogue(page, "Modifier l'astuce").getByRole('button', { name: 'Enregistrer' }).click()
    await nav(page).getByRole('button', { name: 'Chercher' }).click()
    await champ(page).fill('procrastiner')
    await expect(page.getByText('Rien trouvé pour « procrastiner ».')).toBeVisible()
    await champ(page).fill('reporter')
    await expect(page.getByRole('heading', { level: 2, name: 'Astuces (1)' })).toBeVisible()
  })

  test('sans résultat : « Rien trouvé » et « L\'ajouter en idée » (CA-50) ; les astuces ne sont pas bloquantes', async ({ page }) => {
    await injecter(page, donnees, '/#/chercher')
    await champ(page).fill('qwertyuiop')
    await expect(page.getByText(/Rien trouvé pour\s«\sqwertyuiop\s»/)).toBeVisible()
    await expect(page.getByRole('button', { name: /L'ajouter en idée/ })).toBeVisible()
  })
})

/* ------------------------------------------------------------------ CA-S10 : la science du « pourquoi » */

test.describe('Le pourquoi, selon la science (CA-S10)', () => {
  const A1 = astuceFiche('a1', { situation: 'Quand je rumine', astuce: 'Nommer l\'émotion', pourquoi: 'Nommer réduit l\'activation' })
  const feuille = (page: Page) => page.getByRole('dialog', { name: "Ce qu'en dit la science" })

  test('non évaluée : carte titrée, « Non évalué », « Évaluer » ; rien en compact dans la liste', async ({ page }) => {
    await injecter(page, base({}, { astuces: [A1] }), '/#/a/a1')
    const c = carteScience(page)
    await expect(c.getByRole('heading', { level: 2, name: 'Le pourquoi, selon la science' })).toBeVisible()
    await expect(c).toContainText('Non évalué')
    await expect(c.getByRole('button', { name: 'Évaluer', exact: true })).toBeVisible()
    // Elle vient juste après « Pourquoi ça marche ».
    const ordre = (await page.locator('main h2').allTextContents()).map(norm)
    expect(ordre.indexOf('Le pourquoi, selon la science')).toBe(ordre.indexOf('Pourquoi ça marche') + 1)
    await aller(page, '/astuces')
    await expect(lignes(page).first().locator('.sc')).toHaveCount(0)
  })

  test('évaluer à la main (comme CA-S2) : nouvelle fiche cible « astuce », indicateur détaillé, compact en liste ; mise à jour = nouvelle fiche', async ({ page }) => {
    await injecter(page, base({}, { astuces: [A1] }), '/#/a/a1')
    await carteScience(page).getByRole('button', { name: 'Évaluer', exact: true }).click()
    await expect(feuille(page)).toBeVisible()
    await expect(feuille(page).getByRole('radio')).toHaveCount(7)
    await expect(feuille(page).getByRole('button', { name: 'Enregistrer' })).toBeDisabled()
    await feuille(page).getByRole('radio', { name: /^Débattu/ }).check()
    await feuille(page).getByLabel('Justification').fill('Résultats mitigés selon les études')
    await feuille(page).getByRole('button', { name: 'Ajouter une source' }).click()
    await feuille(page).getByLabel(/^Source 1 : auteur/).fill('Lieberman 2007')
    await feuille(page).getByRole('button', { name: 'Enregistrer' }).click()
    await expect(feuille(page)).toHaveCount(0)
    const c = carteScience(page)
    await expect(c.locator('.sc-detaillee')).toContainText('Débattu')
    await expect(c).toContainText('Résultats mitigés selon les études')
    await expect(c).toContainText('Lieberman 2007')
    await expect(c).toContainText(/Par toi · /)
    await expect(c.getByRole('button', { name: 'Mettre à jour' }).first()).toBeVisible()
    let e = ((await dump(page)).evaluationsScience ?? []).filter((x) => x.cibleId === 'a1')
    expect(e).toHaveLength(1)
    expect(e[0]).toMatchObject({ cible: 'astuce', cibleId: 'a1', niveau: 'debattu', origine: 'manuel' })

    // Liste : indicateur compact dans la ligne.
    await aller(page, '/astuces')
    expect(norm(await lignes(page).first().locator('.sc-compacte').textContent())).toBe('Science : Débattu')

    // Mise à jour : une nouvelle fiche, l'ancienne reste dans l'historique de l'évaluation.
    await lignes(page).first().getByRole('button').click()
    await carteScience(page).getByRole('button', { name: 'Mettre à jour' }).first().click()
    await feuille(page).getByRole('radio', { name: /^Établi/ }).check()
    await feuille(page).getByRole('button', { name: 'Enregistrer' }).click()
    await expect(feuille(page)).toHaveCount(0)
    e = ((await dump(page)).evaluationsScience ?? []).filter((x) => x.cibleId === 'a1')
    expect(e.map((x) => x.niveau).sort()).toEqual(['debattu', 'etabli'])
    await expect(carteScience(page).getByRole('button', { name: /Historique de l'évaluation \(2\)/ })).toBeVisible()
    // Les réponses ne sont pas touchées.
    expect(((await dump(page)).evaluationsScience ?? []).filter((x) => x.cible === 'reponse')).toHaveLength(0)
  })

  test('« Contredit par les preuves » : indicateur détaillé et compact, sans vert', async ({ page }) => {
    await injecter(page, base({}, { astuces: [A1], evaluationsScience: [evalAstuce('a1', 'contraire')] }), '/#/a/a1')
    await expect(carteScience(page).locator('.sc-detaillee')).toContainText('Contredit par les preuves')
    await expect(carteScience(page).locator('.sc-croix')).toHaveCount(1)
    await aller(page, '/astuces')
    expect(norm(await lignes(page).first().locator('.sc-compacte').textContent())).toBe('Science : Contredit')
    const vert = await lignes(page).first().locator('.sc-compacte').evaluate((r) => {
      const parse = (c: string) => (c.match(/[\d.]+/g) ?? []).map(Number)
      return [r, ...r.querySelectorAll('*')].some((e) => {
        const cs = getComputedStyle(e)
        return [cs.color, cs.fill, cs.stroke].some((c) => {
          if (!c.startsWith('rgb')) return false
          const [rr, g, b] = parse(c)
          return g > rr + 12 && g > b + 12
        })
      })
    })
    expect(vert).toBe(false)
  })

  test('modifier le texte de l\'astuce ne provoque pas de « à revoir » ; l\'évaluation reste la courante', async ({ page }) => {
    await injecter(page, base({}, { astuces: [A1], evaluationsScience: [evalAstuce('a1', 'soutenu', '2026-12-10T12:00:00.000Z')] }), '/#/a/a1')
    await page.getByRole('button', { name: 'Modifier' }).click()
    await remplir(dialogue(page, "Modifier l'astuce"), { pourquoi: 'Un tout autre pourquoi' })
    await dialogue(page, "Modifier l'astuce").getByRole('button', { name: 'Enregistrer' }).click()
    // La feuille se ferme après la mise à jour de l'écran : attendre sa fermeture (sinon 2 « Un tout autre pourquoi »).
    await expect(dialogue(page, "Modifier l'astuce")).toHaveCount(0)
    await expect(page.getByText('Un tout autre pourquoi')).toBeVisible()
    await expect(carteScience(page).locator('.sc-detaillee')).toContainText('Bien soutenu')
    await expect(carteScience(page).locator('.sc-revoir')).toHaveCount(0)
  })

  test('« Non évalué » (remise à zéro) : la liste n\'affiche plus rien', async ({ page }) => {
    await injecter(page, base({}, { astuces: [A1], evaluationsScience: [evalAstuce('a1', 'etabli')] }), '/#/a/a1')
    await carteScience(page).getByRole('button', { name: 'Mettre à jour' }).first().click()
    await feuille(page).getByRole('radio', { name: /^Non évalué/ }).check()
    await feuille(page).getByRole('button', { name: 'Enregistrer' }).click()
    await expect(feuille(page)).toHaveCount(0)
    await aller(page, '/astuces')
    await expect(lignes(page).first().locator('.sc')).toHaveCount(0)
  })

  test('l\'évaluation d\'une astuce ne change pas le fil vert ni « Ta vérité »', async ({ page }) => {
    await injecter(page, base({}, { astuces: [A1] }), '/#/filvert')
    const avant = norm(await page.locator('main').innerText())
    await aller(page, '/a/a1')
    await carteScience(page).getByRole('button', { name: 'Évaluer', exact: true }).click()
    await feuille(page).getByRole('radio', { name: /^Contredit/ }).check()
    await feuille(page).getByRole('button', { name: 'Enregistrer' }).click()
    await expect(feuille(page)).toHaveCount(0)
    await expect(alerteBloquante(page)).toHaveCount(0)
    await aller(page, '/filvert')
    expect(norm(await page.locator('main').innerText())).toBe(avant)
  })
})

/* ------------------------------------------------------------------ double tap */

test.describe('Double tap (verrou)', () => {
  const A1 = astuceFiche('a1', { situation: 'Quand je doute', astuce: 'Respirer' })

  test('« Créer » : deux clics dans le même instant → une seule astuce', async ({ page }) => {
    await injecter(page, base(), '/#/astuces')
    await page.getByRole('button', { name: 'Nouvelle astuce' }).click()
    const dlg = dialogue(page, 'Nouvelle astuce')
    await remplir(dlg, { situation: 'Quand je doute', astuce: 'Respirer' })
    await deuxClics(dlg.getByRole('button', { name: 'Créer', exact: true }))
    await expect(dlg).toHaveCount(0)
    expect(await astucesDb(page)).toHaveLength(1)
    await expect(lignes(page)).toHaveCount(1)
  })

  test('« Créer » : clics toutes les 15 ms jusqu\'à la fermeture → une seule astuce', async ({ page }) => {
    await injecter(page, base(), '/#/astuces')
    await page.getByRole('button', { name: 'Nouvelle astuce' }).click()
    const dlg = dialogue(page, 'Nouvelle astuce')
    await remplir(dlg, { situation: 'Quand je doute', astuce: 'Respirer' })
    await clicsRepetes(dlg.getByRole('button', { name: 'Créer', exact: true }))
    await expect(dlg).toHaveCount(0)
    expect(await astucesDb(page)).toHaveLength(1)
  })

  test('« Enregistrer » (modifier) deux fois : une seule écriture, pas d\'erreur', async ({ page }) => {
    await injecter(page, base({}, { astuces: [A1] }), '/#/a/a1')
    await page.getByRole('button', { name: 'Modifier' }).click()
    const dlg = dialogue(page, "Modifier l'astuce")
    await remplir(dlg, { astuce: 'Respirer lentement' })
    await deuxClics(dlg.getByRole('button', { name: 'Enregistrer' }))
    await expect(dlg).toHaveCount(0)
    await expect(page.getByRole('alert')).toHaveCount(0)
    expect((await astucesDb(page))[0].astuce).toBe('Respirer lentement')
  })

  test('soutien : deux taps sur la réponse choisie → un seul lien, message de succès (pas « déjà »)', async ({ page }) => {
    await injecter(page, base({}, { astuces: [A1] }), '/#/a/a1')
    await page.getByRole('button', { name: 'Soutenir une réponse' }).click()
    const sel = dialogue(page, 'Soutenir quelle réponse ?')
    await sel.getByRole('searchbox').fill('libres')
    await deuxClics(sel.getByRole('button', { name: new RegExp(TXT.l1) }))
    await expect(sel).toHaveCount(0)
    await expect(page.getByRole('heading', { level: 2, name: "Réponses qu'elle soutient (1)" })).toBeVisible()
    await expect(toast(page).first()).toContainText("L'astuce soutient maintenant cette réponse")
    await expect(toast(page).first()).not.toContainText('déjà')
    const s = await soutiensDb(page)
    expect(s).toHaveLength(1)
    expect(s[0].supprimeLe).toBeUndefined()
  })

  test('accrocher : deux taps → un seul lien, message de succès', async ({ page }) => {
    await injecter(page, base({}, { astuces: [A1] }), `/#/r/${ID.l1}`)
    await page.getByRole('button', { name: 'Accrocher une astuce' }).click()
    const sel = dialogue(page, 'Accrocher quelle astuce ?')
    await deuxClics(sel.getByRole('button', { name: /Quand je doute/ }))
    await expect(sel).toHaveCount(0)
    await expect(page.getByRole('heading', { level: 2, name: 'Astuces qui la soutiennent (1)' })).toBeVisible()
    await expect(toast(page).first()).not.toContainText('déjà')
    expect(await soutiensDb(page)).toHaveLength(1)
  })

  test('soutien : taps répétés toutes les 15 ms jusqu\'à la fermeture → un seul lien', async ({ page }) => {
    await injecter(page, base({}, { astuces: [A1] }), '/#/a/a1')
    await page.getByRole('button', { name: 'Soutenir une réponse' }).click()
    const sel = dialogue(page, 'Soutenir quelle réponse ?')
    await sel.getByRole('searchbox').fill('libres')
    await clicsRepetes(sel.getByRole('button', { name: new RegExp(TXT.l1) }))
    await expect(sel).toHaveCount(0)
    expect(await soutiensDb(page)).toHaveLength(1)
    await expect(page.getByRole('alert')).toHaveCount(0)
  })

  test('« Retirer » deux fois : retiré une fois, aucune erreur affichée, lien refait ensuite sans problème', async ({ page }) => {
    await injecter(page, base({}, { astuces: [A1], soutiens: [soutienFiche('a1', ID.l1)] }), '/#/a/a1')
    await deuxClics(page.getByRole('button', { name: /^Retirer le lien avec/ }))
    await expect(page.getByRole('heading', { level: 2, name: "Réponses qu'elle soutient (0)" })).toBeVisible()
    await expect(page.getByRole('alert')).toHaveCount(0)
    const s = await soutiensDb(page)
    expect(s).toHaveLength(1)
    expect(s[0].supprimeLe).toBeTruthy()
    // Le verrou est bien relâché : on peut refaire un lien tout de suite.
    await page.getByRole('button', { name: 'Soutenir une réponse' }).click()
    await dialogue(page, 'Soutenir quelle réponse ?').getByRole('button', { name: new RegExp(TXT.l1) }).click()
    await expect(page.getByRole('heading', { level: 2, name: "Réponses qu'elle soutient (1)" })).toBeVisible()
  })

  test('« Retirer » côté réponse deux fois : aucune erreur', async ({ page }) => {
    await injecter(page, base({}, { astuces: [A1], soutiens: [soutienFiche('a1', ID.l1)] }), `/#/r/${ID.l1}`)
    await deuxClics(page.getByRole('button', { name: /^Retirer le lien avec l'astuce/ }))
    await expect(page.getByRole('heading', { level: 2, name: 'Astuces qui la soutiennent (0)' })).toBeVisible()
    await expect(page.getByRole('alert')).toHaveCount(0)
  })

  test('« Supprimer » deux fois : supprimée une fois, retour à la liste, pas d\'erreur', async ({ page }) => {
    await injecter(page, base({}, { astuces: [A1, astuceFiche('a2')] }), '/#/a/a1')
    await page.getByRole('button', { name: 'Supprimer cette astuce…' }).click()
    await deuxClics(alerteBloquante(page).getByRole('button', { name: 'Supprimer' }))
    await expect(titre(page, 'Astuces (1)')).toBeVisible()
    await expect(page.getByRole('alert')).toHaveCount(0)
    const a = (await astucesDb(page)).find((x) => x.id === 'a1')!
    expect(a.supprimeLe).toBeTruthy()
  })
})

/* ------------------------------------------------------------------ deux appareils (CA-8) et import (CA-9) */

test.describe('Deux appareils : fusion des astuces et des liens', () => {
  const A1 = astuceFiche('a1', { situation: 'Quand je doute', astuce: 'Respirer', declencheurs: ['doute'] })

  test('astuce et lien créés sur un appareil : après fusion, visibles des deux côtés sur l\'autre ; réimport sans effet', async ({ browser, baseURL }, testInfo) => {
    const tel = await appareil(browser, baseURL, testInfo.project.use, base())
    const ordi = await appareil(browser, baseURL, testInfo.project.use, base())
    await creer(tel.page, { situation: 'Quand je rumine', astuce: 'Marcher', pourquoi: 'Bouger aide', declencheurs: 'ruminer' })
    const id = (await astucesDb(tel.page))[0].id
    await aller(tel.page, `/a/${id}`)
    await tel.page.getByRole('button', { name: 'Soutenir une réponse' }).click()
    await dialogue(tel.page, 'Soutenir quelle réponse ?').getByRole('button', { name: new RegExp(TXT.l1) }).click()
    await expect(tel.page.getByRole('heading', { level: 2, name: "Réponses qu'elle soutient (1)" })).toBeVisible()

    await fusionner(ordi.page, await exporter(tel.page))
    expect(await astucesDb(ordi.page)).toHaveLength(1)
    expect(await soutiensDb(ordi.page)).toHaveLength(1)
    await aller(ordi.page, '/astuces')
    await expect(lignes(ordi.page)).toHaveCount(1)
    await expect(lignes(ordi.page).first()).toContainText('soutient 1 réponse')
    await expect(lignes(ordi.page).first().locator('.tag')).toHaveText(['ruminer'])
    await aller(ordi.page, `/r/${ID.l1}`)
    await expect(ordi.page.getByRole('heading', { level: 2, name: 'Astuces qui la soutiennent (1)' })).toBeVisible()
    await aller(ordi.page, '/q/seed-libre-arbitre')
    expect(norm(await ordi.page.locator('li.rep', { hasText: TXT.l1 }).locator('.rep-meta').textContent())).toBe('1 astuce')

    // Réimport : rien ne change.
    const avant = await dump(ordi.page)
    await fusionner(ordi.page, await exporter(tel.page))
    await expect(ordi.page.locator('.sv-message')).toContainText(/Rien de nouveau/)
    const apres = await dump(ordi.page)
    expect(apres.astuces).toEqual(avant.astuces)
    expect(apres.soutiens).toEqual(avant.soutiens)
    await tel.ctx.close()
    await ordi.ctx.close()
  })

  test('le même lien créé sur les deux appareils : une seule fiche (même id) de chaque côté', async ({ browser, baseURL }, testInfo) => {
    const tel = await appareil(browser, baseURL, testInfo.project.use, base({}, { astuces: [A1] }))
    const ordi = await appareil(browser, baseURL, testInfo.project.use, base({}, { astuces: [A1] }))
    for (const p of [tel.page, ordi.page]) {
      await aller(p, '/a/a1')
      await p.getByRole('button', { name: 'Soutenir une réponse' }).click()
      await dialogue(p, 'Soutenir quelle réponse ?').getByRole('button', { name: new RegExp(TXT.l1) }).click()
      await expect(p.getByRole('heading', { level: 2, name: "Réponses qu'elle soutient (1)" })).toBeVisible()
    }
    await fusionner(tel.page, await exporter(ordi.page))
    await fusionner(ordi.page, await exporter(tel.page))
    for (const p of [tel.page, ordi.page]) {
      const s = await soutiensDb(p)
      expect(s).toHaveLength(1)
      expect(s[0].id).toBe(`a1>${ID.l1}`)
      await aller(p, `/r/${ID.l1}`)
      await expect(p.getByRole('heading', { level: 2, name: 'Astuces qui la soutiennent (1)' })).toBeVisible()
    }
    await tel.ctx.close()
    await ordi.ctx.close()
  })

  test('retrait d\'un lien sur un appareil : propagé à l\'autre ; l\'ancien export ne le ressuscite pas', async ({ browser, baseURL }, testInfo) => {
    const f = base({}, { astuces: [A1], soutiens: [soutienFiche('a1', ID.l1)] })
    const tel = await appareil(browser, baseURL, testInfo.project.use, f)
    const ordi = await appareil(browser, baseURL, testInfo.project.use, f)
    const ancien = await exporter(ordi.page) // l'ordinateur, avant le retrait
    await aller(tel.page, '/a/a1')
    await tel.page.getByRole('button', { name: /^Retirer le lien avec/ }).click()
    await expect(tel.page.getByRole('heading', { level: 2, name: "Réponses qu'elle soutient (0)" })).toBeVisible()

    await fusionner(ordi.page, await exporter(tel.page))
    await aller(ordi.page, `/r/${ID.l1}`)
    await expect(ordi.page.getByRole('heading', { level: 2, name: 'Astuces qui la soutiennent (0)' })).toBeVisible()
    expect((await soutiensDb(ordi.page))[0].supprimeLe).toBeTruthy()
    // L'ancien export (lien encore actif) importé sur le téléphone : le retrait, plus récent, gagne.
    await fusionner(tel.page, ancien)
    await aller(tel.page, '/a/a1')
    await expect(tel.page.getByRole('heading', { level: 2, name: "Réponses qu'elle soutient (0)" })).toBeVisible()
    expect((await soutiensDb(tel.page))[0].supprimeLe).toBeTruthy()
    await tel.ctx.close()
    await ordi.ctx.close()
  })

  test('même astuce modifiée sur les deux appareils : la modification la plus récente gagne partout, dans les deux sens', async ({ browser, baseURL }, testInfo) => {
    const tel = await appareil(browser, baseURL, testInfo.project.use, base({}, { astuces: [A1] }))
    const ordi = await appareil(browser, baseURL, testInfo.project.use, base({}, { astuces: [A1] }))
    const modifier = async (p: Page, situation: string) => {
      await aller(p, '/a/a1')
      await p.getByRole('button', { name: 'Modifier' }).click()
      const dlg = dialogue(p, "Modifier l'astuce")
      await remplir(dlg, { situation })
      await dlg.getByRole('button', { name: 'Enregistrer' }).click()
      await expect(titre(p, situation)).toBeVisible()
    }
    await modifier(tel.page, 'Version du téléphone')
    await tel.page.waitForTimeout(50)
    await modifier(ordi.page, 'Version de l\'ordinateur (plus récente)')
    await fusionner(tel.page, await exporter(ordi.page))
    await fusionner(ordi.page, await exporter(tel.page))
    for (const p of [tel.page, ordi.page]) {
      const a = await astucesDb(p)
      expect(a).toHaveLength(1)
      expect(a[0].situation).toBe('Version de l\'ordinateur (plus récente)')
      await aller(p, '/a/a1')
      await expect(titre(p, 'Version de l\'ordinateur (plus récente)')).toBeVisible()
    }
    // Dans l'autre sens : l'ancienne importée sur la récente ne change rien.
    const tel2 = await appareil(browser, baseURL, testInfo.project.use, base({}, { astuces: [A1] }))
    await modifier(tel2.page, 'Très ancienne')
    const ancienne = await exporter(tel2.page)
    await modifier(ordi.page, 'Toute dernière')
    await fusionner(ordi.page, ancienne)
    expect((await astucesDb(ordi.page))[0].situation).toBe('Toute dernière')
    await tel.ctx.close()
    await ordi.ctx.close()
    await tel2.ctx.close()
  })

  test('astuce supprimée sur un appareil : supprimée aussi sur l\'autre après fusion, liens ignorés', async ({ browser, baseURL }, testInfo) => {
    const f = base({}, { astuces: [A1], soutiens: [soutienFiche('a1', ID.l1)] })
    const tel = await appareil(browser, baseURL, testInfo.project.use, f)
    const ordi = await appareil(browser, baseURL, testInfo.project.use, f)
    await aller(tel.page, '/a/a1')
    await tel.page.getByRole('button', { name: 'Supprimer cette astuce…' }).click()
    await alerteBloquante(tel.page).getByRole('button', { name: 'Supprimer' }).click()
    await expect(toast(tel.page).first()).toContainText('Astuce supprimée')
    await fusionner(ordi.page, await exporter(tel.page))
    await aller(ordi.page, '/astuces')
    await expect(titre(ordi.page, 'Astuces (0)')).toBeVisible()
    await aller(ordi.page, `/r/${ID.l1}`)
    await expect(ordi.page.getByRole('heading', { level: 2, name: 'Astuces qui la soutiennent (0)' })).toBeVisible()
    await tel.ctx.close()
    await ordi.ctx.close()
  })

  test('import d\'un « Soutien » à l\'id incohérent : refusé en bloc, rien n\'est modifié (CA-9)', async ({ page }) => {
    await injecter(page, base({}, { astuces: [A1] }), '/#/astuces')
    const bon = await exporter(page)
    const avant = await dump(page)

    const essayer = async (soutien: Record<string, unknown>, extraAstuce = true) => {
      const j = JSON.parse(bon.texte)
      if (extraAstuce) j.donnees.astuces.push(astuceFiche('a-nouvelle', { situation: 'Ne doit pas arriver', creeLe: jour(14), modifieLe: jour(14) }))
      j.donnees.soutiens.push(soutien)
      await fusionner(page, { nom: bon.nom, texte: JSON.stringify(j) })
      const msg = page.locator('.sv-message')
      await expect(msg).toHaveAttribute('role', 'alert')
      await expect(msg).toContainText("Rien n'a été modifié")
      const apres = await dump(page)
      expect(apres.astuces).toEqual(avant.astuces)
      expect(apres.soutiens).toEqual(avant.soutiens)
      expect(apres.idees).toEqual(avant.idees)
    }
    await essayer({ id: 'faux-id', astuceId: 'a1', reponseId: ID.l1, creeLe: T, modifieLe: T })
    await essayer({ id: `${ID.l1}>a1`, astuceId: 'a1', reponseId: ID.l1, creeLe: T, modifieLe: T }) // sens inversé
    await essayer({ id: `a1>${ID.h1}`, astuceId: 'a1', reponseId: ID.l1, creeLe: T, modifieLe: T }) // mauvaise réponse
    // Un lien cohérent, lui, est accepté (le refus ne vient pas du reste du fichier).
    const j = JSON.parse(bon.texte)
    j.donnees.soutiens.push(soutienFiche('a1', ID.l1))
    await fusionner(page, { nom: bon.nom, texte: JSON.stringify(j) })
    await expect(page.locator('.sv-message')).toHaveAttribute('role', 'status')
    expect(await soutiensDb(page)).toHaveLength(1)
  })

  test('import d\'une astuce avec une date plus de 24 h dans le futur : refusé', async ({ page }) => {
    await injecter(page, base(), '/#/astuces')
    const bon = await exporter(page)
    const j = JSON.parse(bon.texte)
    const futur = new Date(Date.now() + 3 * 86_400_000).toISOString()
    j.donnees.astuces.push(astuceFiche('a-futur', { creeLe: futur, modifieLe: futur }))
    await fusionner(page, { nom: bon.nom, texte: JSON.stringify(j) })
    await expect(page.locator('.sv-message')).toContainText("Rien n'a été modifié")
    expect(await astucesDb(page)).toHaveLength(0)
  })

  test('« Tout remplacer » par un export : les astuces et les liens sont restaurés', async ({ browser, baseURL }, testInfo) => {
    const f = base({}, { astuces: [A1], soutiens: [soutienFiche('a1', ID.l1)] })
    const a = await appareil(browser, baseURL, testInfo.project.use, f)
    const fichier = await exporter(a.page)
    // Suppression de l'astuce, puis restauration complète.
    await aller(a.page, '/a/a1')
    await a.page.getByRole('button', { name: 'Supprimer cette astuce…' }).click()
    await alerteBloquante(a.page).getByRole('button', { name: 'Supprimer' }).click()
    await expect(toast(a.page).first()).toContainText('Astuce supprimée')
    await a.page.goto('/#/sauvegarde')
    const [chooser] = await Promise.all([a.page.waitForEvent('filechooser'), a.page.getByRole('button', { name: /Tout remplacer/ }).click()])
    await chooser.setFiles({ name: fichier.nom, mimeType: 'application/json', buffer: Buffer.from(fichier.texte) })
    const conf = a.page.getByRole('alertdialog')
    await expect(conf).toBeVisible()
    const champ = conf.getByRole('textbox')
    if (await champ.count()) await champ.fill(/« (.+?) »|"(.+?)"/.exec(await conf.innerText())?.[1] ?? 'REMPLACER')
    await conf.getByRole('button', { name: /Tout remplacer|Remplacer/ }).last().click()
    await expect(conf).toHaveCount(0)
    await aller(a.page, '/astuces')
    await expect(titre(a.page, 'Astuces (1)')).toBeVisible()
    await a.ctx.close()
  })
})

/* ------------------------------------------------------------------ accessibilité (CA-54) */

test.describe('Accessibilité mobile', () => {
  const riche = () => {
    const toutes = [
      astuceFiche('a1', { situation: 'Quand je doute', astuce: 'Respirer lentement', pourquoi: 'Le rythme cardiaque ralentit', declencheurs: ['doute', 'respiration', 'calme'], creeLe: jour(3) }),
      astuceFiche('a2', { situation: 'Quand je rumine', astuce: 'Marcher', creeLe: jour(2) }),
    ]
    return base({}, {
      astuces: toutes,
      soutiens: [soutienFiche('a1', ID.l1), soutienFiche('a1', ID.h1), soutienFiche('a2', ID.l1)],
      evaluationsScience: [evalAstuce('a1', 'debattu', '2026-12-11T10:00:00.000Z', { justification: 'Raison', sources: [{ texte: 'Dupont 2020', url: 'https://example.org/d', verifiee: true }, { texte: 'Martin', verifiee: false }] })],
      idees: [{ id: 'i1', texte: 'Une idée', creeLe: jour(4), modifieLe: jour(4) }],
    })
  }

  test('cibles d\'au moins 44 px : liste, fiche, formulaires, sélecteurs, vue réponse, vue question, idées, Chercher', async ({ page }) => {
    await injecter(page, riche(), '/#/astuces')
    expect(await troPetits(page), 'liste').toEqual([])
    await filtre(page).fill('doute')
    expect(await troPetits(page), 'liste filtrée').toEqual([])
    await filtre(page).fill('')

    await aller(page, '/a/a1')
    await carteScience(page).getByRole('button', { name: /Historique de l'évaluation/ }).click()
    expect(await troPetits(page), 'fiche').toEqual([])
    await page.getByRole('button', { name: 'Modifier' }).click()
    expect(await troPetits(page), 'formulaire modifier').toEqual([])
    await dialogue(page, "Modifier l'astuce").getByRole('button', { name: 'Annuler' }).click()
    await page.getByRole('button', { name: 'Soutenir une réponse' }).click()
    expect(await troPetits(page), 'sélecteur de réponse').toEqual([])
    await dialogue(page, 'Soutenir quelle réponse ?').getByRole('button', { name: 'Annuler' }).click()
    await page.getByRole('button', { name: 'Supprimer cette astuce…' }).click()
    expect(await troPetits(page), 'confirmation').toEqual([])
    await alerteBloquante(page).getByRole('button', { name: 'Annuler' }).click()

    await aller(page, `/r/${ID.l1}`)
    expect(await troPetits(page), 'vue réponse').toEqual([])
    await page.getByRole('button', { name: 'Accrocher une astuce' }).click()
    expect(await troPetits(page), 'sélecteur d\'astuce').toEqual([])
    await dialogue(page, 'Accrocher quelle astuce ?').getByRole('button', { name: 'Annuler' }).click()
    await aller(page, '/q/seed-libre-arbitre')
    expect(await troPetits(page), 'vue question').toEqual([])
    await aller(page, '/idees')
    expect(await troPetits(page), 'idées').toEqual([])
    await page.getByRole('button', { name: 'Astuce', exact: true }).click()
    expect(await troPetits(page), 'ranger en astuce').toEqual([])
    await dialogue(page, 'Ranger en astuce').getByRole('button', { name: 'Annuler' }).click()
    await aller(page, '/chercher')
    await page.getByRole('searchbox', { name: 'Chercher' }).fill('doute')
    await expect(page.getByRole('heading', { level: 2, name: 'Astuces (1)' })).toBeVisible()
    expect(await troPetits(page), 'Chercher').toEqual([])
  })

  test('onglet vide : le bouton « + Astuce » et celui de l\'en-tête font 44 px', async ({ page }) => {
    await injecter(page, base(), '/#/astuces')
    expect(await troPetits(page)).toEqual([])
  })

  test('noms accessibles : le bouton « + Astuce », les champs, les sections ; focus à l\'ouverture et au retour', async ({ page }) => {
    await injecter(page, riche(), '/#/astuces')
    // Feuille : focus sur Situation ; à la fermeture le focus revient sur le bouton qui l'a ouverte.
    const nouveau = page.getByRole('button', { name: 'Nouvelle astuce' })
    await nouveau.click()
    await expect(dialogue(page, 'Nouvelle astuce').getByLabel('Situation', { exact: true })).toBeFocused()
    await expect(dialogue(page, 'Nouvelle astuce').getByLabel(/^Mots-déclencheurs/)).toHaveAccessibleDescription(/Séparés par des virgules/)
    await page.keyboard.press('Escape')
    await expect(dialogue(page, 'Nouvelle astuce')).toHaveCount(0)
    await expect(nouveau).toBeFocused()
    // Fiche : le titre reçoit le focus.
    await lignes(page).first().getByRole('button').click()
    await expect(page.locator('#titre-ecran')).toBeFocused()
    // Retirer un lien : le focus passe sur « Soutenir une réponse ».
    await page.getByRole('button', { name: /^Retirer le lien avec/ }).first().click()
    await expect(page.getByRole('button', { name: 'Soutenir une réponse' })).toBeFocused()
    // Chaque section de la fiche est nommée par son titre.
    for (const nom of ['Astuce', 'Pourquoi ça marche', 'Mots-déclencheurs', /^Réponses qu.elle soutient/]) await expect(page.getByRole('region', { name: nom })).toHaveCount(1)
    // Un seul h1.
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1)
  })

  test('au clavier : les boutons de la fiche et du formulaire montrent un contour de focus', async ({ page }) => {
    await injecter(page, riche(), '/#/a/a1')
    await page.keyboard.press('Tab')
    const sansContour: string[] = []
    for (let i = 0; i < 14; i++) {
      const info = await page.evaluate(() => {
        const e = document.activeElement as HTMLElement | null
        if (!e || e === document.body) return null
        const s = getComputedStyle(e)
        return { nom: (e.getAttribute('aria-label') || e.textContent || e.tagName).trim().slice(0, 30), contour: s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0, ombre: s.boxShadow !== 'none', focusVisible: e.matches(':focus-visible') }
      })
      if (info && info.focusVisible && !info.contour && !info.ombre) sansContour.push(info.nom)
      await page.keyboard.press('Tab')
    }
    expect(sansContour).toEqual([])
  })

  for (const mode of ['light', 'dark'] as const) {
    test(`320 px, mode ${mode}, police DejaVu Sans : textes très longs, aucun défilement horizontal partout`, async ({ browser, baseURL }, testInfo) => {
      const ctx = await browser.newContext({ ...testInfo.project.use, baseURL, colorScheme: mode })
      // Police large (celle du runner Ubuntu de la CI) : un débordement qui n'apparaît qu'avec elle est réel.
      await ctx.addInitScript(() => {
        document.addEventListener('DOMContentLoaded', () => {
          const style = document.createElement('style')
          style.textContent = '* { font-family: "DejaVu Sans", "Liberation Sans", sans-serif !important; }'
          document.head.appendChild(style)
        })
      })
      const page = await ctx.newPage()
      await page.setViewportSize({ width: 320, height: 640 })
      const long = 'Supercalifragilisticexpialidocious'.repeat(4)
      const phrase = 'Un très long texte qui continue encore et encore pour vérifier le retour à la ligne '.repeat(3)
      const A = astuceFiche('a1', {
        situation: `${long} ${phrase}`,
        astuce: `${phrase} ${long}`,
        pourquoi: `${long} ${phrase}`,
        declencheurs: [long, 'court', phrase.trim(), 'un autre mot déclencheur assez long', 'quatrième', 'cinquième', 'sixième'],
        creeLe: jour(3),
      })
      await injecter(
        page,
        base({ l1: `${long} ${phrase}`, h1: phrase }, {
          astuces: [A, astuceFiche('a2', { situation: long, astuce: long, creeLe: jour(2) })],
          soutiens: [soutienFiche('a1', ID.l1), soutienFiche('a1', ID.h1), soutienFiche('a2', ID.l1)],
          evaluationsScience: [evalAstuce('a1', 'contraire', '2026-12-11T10:00:00.000Z', { justification: long + ' ' + phrase, sources: [{ texte: long, url: 'https://example.org/' + 'a'.repeat(300), verifiee: true }] }), evalAstuce('a2', 'hors_science')],
          idees: [{ id: 'i1', texte: long + phrase, creeLe: jour(4), modifieLe: jour(4) }],
        }),
      )
      for (const route of ['/astuces', '/a/a1', '/a/a2', `/r/${ID.l1}`, '/q/seed-libre-arbitre', '/chercher', '/idees', '/']) {
        await aller(page, route)
        expect(await debordement(page), route).toBeLessThanOrEqual(0)
      }
      // Liste filtrée avec surlignage de mots très longs.
      await aller(page, '/astuces')
      await filtre(page).fill('supercalifragilisticexpialidocious')
      await expect(lignes(page).first()).toBeVisible()
      expect(await debordement(page), 'liste filtrée').toBeLessThanOrEqual(0)
      await filtre(page).fill('')
      // Chercher avec le mot long.
      await aller(page, '/chercher')
      await page.getByRole('searchbox', { name: 'Chercher' }).fill('supercalifragilisticexpialidocious')
      await expect(page.getByRole('heading', { level: 2, name: /^Astuces \([1-9]/ })).toBeVisible()
      expect(await debordement(page), 'chercher').toBeLessThanOrEqual(0)
      // Feuilles : création, modification (textes longs), sélecteurs, confirmation.
      const feuilleDansEcran = async (nom: string) => {
        const f = await dialogue(page, nom).evaluate((el) => {
          const r = el.getBoundingClientRect()
          return { gauche: r.left, droite: r.right, deborde: el.scrollWidth - el.clientWidth, w: window.innerWidth }
        })
        expect(f.gauche, nom).toBeGreaterThanOrEqual(0)
        expect(f.droite, nom).toBeLessThanOrEqual(f.w + 0.5)
        expect(f.deborde, nom).toBeLessThanOrEqual(0)
        expect(await debordement(page), nom).toBeLessThanOrEqual(0)
      }
      await aller(page, '/a/a1')
      await page.getByRole('button', { name: 'Modifier' }).click()
      await feuilleDansEcran("Modifier l'astuce")
      await expect(dialogue(page, "Modifier l'astuce").getByRole('button', { name: 'Enregistrer' })).toBeVisible()
      await dialogue(page, "Modifier l'astuce").getByRole('button', { name: 'Annuler' }).click()
      await page.getByRole('button', { name: 'Soutenir une réponse' }).click()
      await feuilleDansEcran('Soutenir quelle réponse ?')
      await dialogue(page, 'Soutenir quelle réponse ?').getByRole('button', { name: 'Annuler' }).click()
      await page.getByRole('button', { name: 'Supprimer cette astuce…' }).click()
      expect(await debordement(page), 'confirmation').toBeLessThanOrEqual(0)
      await alerteBloquante(page).getByRole('button', { name: 'Annuler' }).click()
      await aller(page, `/r/${ID.h1}`)
      await page.getByRole('button', { name: 'Accrocher une astuce' }).click()
      await feuilleDansEcran('Accrocher quelle astuce ?')
      await dialogue(page, 'Accrocher quelle astuce ?').getByRole('button', { name: 'Annuler' }).click()
      await aller(page, '/idees')
      await page.getByRole('button', { name: 'Astuce', exact: true }).click()
      await feuilleDansEcran('Ranger en astuce')
      await expect(dialogue(page, 'Ranger en astuce').getByRole('button', { name: 'Ranger', exact: true })).toBeVisible()
      await ctx.close()
    })

    test(`contrastes AA, mode ${mode} : étiquettes, « soutient N », science compacte, titres, textes de la fiche`, async ({ browser, baseURL }, testInfo) => {
      const ctx = await browser.newContext({ ...testInfo.project.use, baseURL, colorScheme: mode })
      const page = await ctx.newPage()
      await injecter(page, riche())
      const mesure = (sel: string) =>
        page.evaluate((s) => {
          const parse = (c: string) => (c.match(/[\d.]+/g) ?? []).map(Number)
          const lum = ([r, g, b]: number[]) => {
            const f = (v: number) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)
            return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
          }
          const fond = (el: Element | null): number[] => {
            for (let e = el; e; e = e.parentElement) {
              const c = parse(getComputedStyle(e).backgroundColor)
              if ((c[3] ?? 1) > 0.99) return c
            }
            return parse(getComputedStyle(document.body).backgroundColor)
          }
          return [...document.querySelectorAll(s)].map((el) => {
            const a = lum(parse(getComputedStyle(el).color))
            const b = lum(fond(el))
            return { texte: (el.textContent ?? '').trim().slice(0, 30), ratio: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) }
          })
        }, sel)
      const verifier = async (sels: string[], contexte: string) => {
        for (const s of sels) for (const m of await mesure(s)) expect(m.ratio, `${contexte} ${s} « ${m.texte} »`).toBeGreaterThanOrEqual(4.5)
      }
      await aller(page, '/astuces')
      await verifier(['main .lq', 'main .ast-fleche', 'main .tag', 'main .tags-ligne', 'main .sc-compacte .sc-lib', 'main .petit', 'main .doux', 'main h1', 'main .btn'], 'liste')
      await aller(page, '/a/a1')
      await verifier(['main .texte-section', 'main .tag', 'main .section-titre', 'main .sc-lib', 'main .doux', 'main .btn-texte', 'main .btn-danger', 'main .sc-lien'], 'fiche')
      await aller(page, `/r/${ID.l1}`)
      await verifier(['section[aria-labelledby="t-soutenue"] .lq', 'section[aria-labelledby="t-soutenue"] .ast-fleche', 'section[aria-labelledby="t-soutenue"] .btn-texte', 'section[aria-labelledby="t-soutenue"] .tag'], 'réponse')
      await aller(page, '/q/seed-libre-arbitre')
      await verifier(['main .rep-meta'], 'question')
      await aller(page, '/chercher')
      await page.getByRole('searchbox', { name: 'Chercher' }).fill('doute')
      await expect(page.getByRole('heading', { level: 2, name: 'Astuces (1)' })).toBeVisible()
      await verifier(['main .lq', 'main .ast-fleche', 'main .tag', 'main mark'], 'chercher')
      await aller(page, '/a/a1')
      await page.getByRole('button', { name: 'Modifier' }).click()
      await verifier(['[role="dialog"] .lab', '[role="dialog"] .aide-champ', '[role="dialog"] .btn-principal', '[role="dialog"] .btn'], 'formulaire')
      await ctx.close()
    })
  }

  test('lecteur d\'écran : la ligne de liste annonce situation, astuce, déclencheurs et soutien', async ({ page }) => {
    await injecter(page, riche(), '/#/astuces')
    const nom = await lignes(page).first().getByRole('button').evaluate((b) => (b as HTMLElement).innerText)
    expect(norm(nom)).toMatch(/Quand je doute/)
    expect(norm(nom)).toMatch(/Respirer lentement/)
    expect(norm(nom)).toMatch(/doute/)
    expect(norm(nom)).toMatch(/soutient 2 réponses/)
  })
})

/* ------------------------------------------------------------------ XSS */

test.describe('Sécurité : texte brut (XSS)', () => {
  const P = {
    situation: '<img src=x onerror="window.__xss=1">Situation <b>gras</b>',
    astuce: '<script>window.__xss=2</script>Astuce <i>italique</i>',
    pourquoi: '<svg onload="window.__xss=3"></svg>Pourquoi <u>souligné</u> & "guillemets"',
    declencheurs: '<img src=x onerror=window.__xss=4>, <b>piège</b>',
  }

  async function aucuneBalise(page: Page, contexte: string) {
    expect(await page.locator('main img, main script, main b, main i, main u, main svg[onload], #feuilles img, [role="dialog"] img, [role="dialog"] b').count(), contexte).toBe(0)
  }
  const xss = (page: Page) => page.evaluate(() => (window as unknown as { __xss?: number }).__xss)

  test('tout reste du texte : création, liste, fiche, formulaire, sélecteurs, vue réponse, Chercher, idées, filtre', async ({ page }) => {
    await page.addInitScript(() => {
      ;(window as unknown as { __xss?: number }).__xss = undefined
    })
    await injecter(page, base(), '/#/astuces')
    await creer(page, P)
    expect((await astucesDb(page))[0]).toMatchObject({ situation: P.situation, astuce: P.astuce, pourquoi: P.pourquoi })
    await expect(lignes(page).first()).toContainText(P.situation)
    await expect(lignes(page).first()).toContainText(P.astuce)
    await aucuneBalise(page, 'liste')

    // Filtre sur du HTML : surlignage sans interprétation.
    await filtre(page).fill('<img')
    await aucuneBalise(page, 'liste filtrée')
    await filtre(page).fill('')

    await lignes(page).first().getByRole('button').click()
    await expect(page.locator('main')).toContainText(P.situation)
    await expect(page.locator('main')).toContainText(P.pourquoi)
    await aucuneBalise(page, 'fiche')

    // Évaluation science avec justification piégée.
    await carteScience(page).getByRole('button', { name: 'Évaluer', exact: true }).click()
    const fs = page.getByRole('dialog', { name: "Ce qu'en dit la science" })
    await expect(fs).toContainText(P.pourquoi)
    expect(await fs.locator('svg[onload], u, img').count()).toBe(0)
    await fs.getByRole('radio', { name: /^Débattu/ }).check()
    await fs.getByLabel('Justification').fill(P.situation)
    await fs.getByRole('button', { name: 'Enregistrer' }).click()
    await expect(fs).toHaveCount(0)
    await expect(carteScience(page)).toContainText(P.situation)
    await aucuneBalise(page, 'carte science')

    // Formulaire de modification : valeurs, pas du HTML.
    await page.getByRole('button', { name: 'Modifier' }).click()
    const dlg = dialogue(page, "Modifier l'astuce")
    await expect(dlg.getByLabel('Situation', { exact: true })).toHaveValue(P.situation)
    await expect(dlg.getByLabel(/^Mots-déclencheurs/)).toHaveValue('<img src=x onerror=window.__xss=4>, <b>piège</b>')
    await aucuneBalise(page, 'formulaire')
    await dlg.getByRole('button', { name: 'Annuler' }).click()

    // Lien avec une réponse : de chaque côté, titre de la fiche rappelé comme texte.
    await page.getByRole('button', { name: 'Soutenir une réponse' }).click()
    await dialogue(page, 'Soutenir quelle réponse ?').getByRole('button', { name: new RegExp(TXT.l1) }).click()
    await expect(page.getByRole('heading', { level: 2, name: "Réponses qu'elle soutient (1)" })).toBeVisible()
    await aucuneBalise(page, 'fiche liée')
    await aller(page, `/r/${ID.l1}`)
    await expect(page.locator('section[aria-labelledby="t-soutenue"]')).toContainText(P.situation)
    await expect(page.getByRole('button', { name: /^Retirer le lien avec l'astuce/ })).toBeVisible()
    await aucuneBalise(page, 'réponse')
    await page.getByRole('button', { name: 'Accrocher une astuce' }).click() // astuce déjà liée : sélecteur vide, mais sans HTML
    await aucuneBalise(page, 'sélecteur')
    await dialogue(page, 'Accrocher quelle astuce ?').getByRole('button', { name: 'Annuler' }).click()

    // Chercher (déclencheur piégé, texte piégé).
    await aller(page, '/chercher')
    for (const q of ['piège', 'souligné', 'img', 'Situation']) {
      await page.getByRole('searchbox', { name: 'Chercher' }).fill(q)
      await aucuneBalise(page, `chercher « ${q} »`)
    }
    await aller(page, '/q/seed-libre-arbitre')
    await aucuneBalise(page, 'question')
    expect(await xss(page)).toBeUndefined()
  })

  test('une idée piégée rangée en astuce reste du texte', async ({ page }) => {
    await page.addInitScript(() => {
      ;(window as unknown as { __xss?: number }).__xss = undefined
    })
    await injecter(page, base({}, { idees: [{ id: 'i1', texte: P.astuce, creeLe: jour(4), modifieLe: jour(4) }] }), '/#/idees')
    await expect(page.locator('main')).toContainText(P.astuce)
    await aucuneBalise(page, 'idées')
    await page.getByRole('button', { name: 'Astuce', exact: true }).click()
    const dlg = dialogue(page, 'Ranger en astuce')
    await expect(dlg.getByLabel('Astuce', { exact: true })).toHaveValue(P.astuce)
    await remplir(dlg, { situation: P.situation })
    await dlg.getByRole('button', { name: 'Ranger', exact: true }).click()
    await expect(dlg).toHaveCount(0)
    await aller(page, '/astuces')
    await aucuneBalise(page, 'liste')
    expect(await xss(page)).toBeUndefined()
  })

  test('une astuce piégée importée (fusion) reste du texte', async ({ page }) => {
    await page.addInitScript(() => {
      ;(window as unknown as { __xss?: number }).__xss = undefined
    })
    await injecter(page, base(), '/#/astuces')
    const bon = await exporter(page)
    const j = JSON.parse(bon.texte)
    j.donnees.astuces.push(astuceFiche('a-piege', { situation: P.situation, astuce: P.astuce, pourquoi: P.pourquoi, declencheurs: ['<img src=x onerror=window.__xss=5>'], creeLe: jour(14), modifieLe: jour(14) }))
    await fusionner(page, { nom: bon.nom, texte: JSON.stringify(j) })
    await aller(page, '/astuces')
    await expect(lignes(page).first()).toContainText(P.situation)
    await aucuneBalise(page, 'liste importée')
    await aller(page, '/a/a-piege')
    await aucuneBalise(page, 'fiche importée')
    expect(await xss(page)).toBeUndefined()
  })
})
