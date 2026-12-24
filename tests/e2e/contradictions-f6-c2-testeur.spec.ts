import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'

/**
 * Compléments du testeur pour F6 / C2 (390 et 320 px, WebKit et Chromium) : variantes de paires CA-109 (F12 ≠ F1),
 * plafond de 10 cartes, fil vert de plus de 150 réponses, « Ma situation » / pourquoi / réponses non n°1 jamais copiés,
 * texte copié = texte affiché, refus hors export / fusion / « Tout remplacer » et sans modification à sauvegarder,
 * lien retiré à la main = déjà examiné, lien vivant dans l'Approfondir existant, abandon sans refus, reprise à 1/3 et
 * 2/3, défilement jusqu'à la première paire ajoutée (320 × 568), alerte multi-paires.
 */

type Fiches = Record<string, Array<Record<string, unknown>>>
type Dump = Record<string, Array<Record<string, any>>>

const T = '2026-12-10T10:00:00.000Z'
const T_LIEN = '2026-12-10T11:00:00.000Z'
const CLE_REFUS = 'contradictionsRefusees'
const SEEDS = ['vie', 'machine', 'conscience', 'libre-arbitre', 'univers', 'hasard', 'vrai', 'bien-vivre', 'bonheur', 'autres', 'corps', 'societe', 'sens', 'mort']
const sp = (t: string | null) => (t ?? '').replace(/[  ]/g, ' ').replace(/\s+/g, ' ').trim()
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
const liensEnBase = async (page: Page) => (await dump(page)).contradictions.filter((c) => !c.retireLe).map((c) => c.id).sort()
const titre = (page: Page, texte: string | RegExp) => page.getByRole('heading', { level: 1, name: texte, exact: typeof texte === 'string' })
const toast = (page: Page, texte: string | RegExp) => page.getByRole('status').filter({ hasText: texte })
const debordement = (page: Page) => page.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - window.innerWidth)
/** Quitte la recherche depuis n'importe quelle étape : « Retour » jusqu'à 1/3, puis « Abandonner » (confirmation). */
async function abandonner(page: Page) {
  for (let i = 0; i < 2; i++) {
    const r = page.getByRole('button', { name: /^Retour à l’étape/ })
    if (await r.count()) await r.click()
  }
  await page.getByRole('button', { name: /^Retour : / }).click()
  await page.getByRole('alertdialog', { name: 'Abandonner cet approfondissement ?' }).getByRole('button', { name: 'Abandonner' }).click()
}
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

for (const largeur of [390, 320] as const) {
  test.describe(`${largeur} px`, () => {
    test.beforeEach(async ({ page }) => {
      if (largeur === 320) await page.setViewportSize({ width: 320, height: 568 })
    })

    test('variantes de CA-109 avec 12+ réponses : F12 n’est jamais lu F1, 8 cartes, bonnes paires, prose ignorée', async ({ page }) => {
      await injecter(page, base(13), '/#/contradictions')
      await ouvrirRecherche(page)
      const p = await lirePrompt(page)
      const F = (i: number) => code(p, i)
      // Les codes suivent l'ordre de l'arbre (= ordre des questions seed) : F12 existe bien.
      expect(F(12)).toBe('F12')
      expect(F(1)).toBe('F1')
      const attendues = [[3, 7], [3, 8], [2, 9], [4, 10], [5, 11], [6, 12], [1, 12], [12, 2]]
      const reponse = [
        `Voici mes pistes :\n### CONTRADICTIONS`,
        `- ${F(3)} | ${F(7)} | barre verticale`,
        `1. ${F(3)} et ${F(8)} | avec « et »`,
        `* ${F(2)} ↔ ${F(9)} : flèche double`,
        `- ${F(4)}/${F(10)} - barre oblique`,
        `- ${F(5)} - ${F(11)}`,
        `- [${F(6)}] | [${F(12)}]`,
        `- ${F(1)} <-> ${F(12)}`,
        `- ${F(12)} | ${F(2)} | F12 contre F2, pas F1`,
        `- ${F(7)} - ${F(3)}`, // doublon dans l'autre ordre
        `- ${F(13)} | ${F(13)} | même code`,
        `- F99 | ${F(2)} | code inconnu`,
        `Je pense que ${F(3)} et ${F(4)} sont liées, mais ce n'est qu'une phrase.`,
      ].join('\n')
      await collerEtAnalyser(page, reponse)
      await expect(titre(page, 'Trier les paires')).toBeVisible()
      await expect(cartes(page)).toHaveCount(attendues.length)
      const vues: string[] = []
      for (let k = 0; k < attendues.length; k++) {
        const reps = await cartes(page).nth(k).locator('.citation-rep').allTextContents()
        const nums = reps.map((t) => Number(/numéro (\d+)/.exec(t)![1])).sort((a, b) => a - b)
        vues.push(nums.join('-'))
      }
      expect(vues.sort()).toEqual(attendues.map(([a, b]) => [a, b].sort((x, y) => x - y).join('-')).sort())
      // Les 3 lignes invalides (même code, inconnu, phrase) sont comptées, pas transformées en cartes.
      await expect(page.getByText(/lignes? non reconnues?/).first()).toBeVisible()
      expect(await debordement(page)).toBeLessThanOrEqual(0)
    })

    test('12 paires proposées : 10 cartes dans l’ordre de l’IA, « 2 contradictions de plus ignorées (10 au plus). »', async ({ page }) => {
      await injecter(page, base(14), '/#/contradictions')
      await ouvrirRecherche(page)
      const p = await lirePrompt(page)
      const ps = Array.from({ length: 12 }, (_, k) => [k + 1, k + 2] as const)
      await collerEtAnalyser(page, `### CONTRADICTIONS\n${ps.map(([a, b], k) => `- ${code(p, a)} | ${code(p, b)} | raison ${k}`).join('\n')}`)
      await expect(cartes(page)).toHaveCount(10)
      await expect(page.getByText('2 contradictions de plus ignorées (10 au plus).')).toBeVisible()
      await expect(page.getByText(/propositions? de plus ignorées?/)).toHaveCount(0)
      await expect(cartes(page).first().locator('.prop-entete')).toContainText('1 sur 10')
      await expect(cartes(page).last().locator('.contra-pourquoi')).toContainText('raison 9')
      await expect(page.getByText('raison 10')).toHaveCount(0)
    })

    test('« Ma situation », pourquoi, réponse non n°1 : jamais dans le texte ; texte exact = texte copié (presse-papiers, Chromium)', async ({ page, context, browserName }) => {
      if (browserName === 'chromium') await context.grantPermissions(['clipboard-read', 'clipboard-write'])
      const f = base(3)
      await injecter(page, f, '/#/')
      // Ma situation sur une question du fil vert.
      await page.evaluate(
        () =>
          new Promise<void>((ok, ko) => {
            const r = indexedDB.open('guide-de-vie')
            r.onerror = () => ko(r.error)
            r.onsuccess = () => {
              const t = r.result.transaction('questions', 'readwrite')
              const s = t.objectStore('questions')
              const g = s.get('seed-vie')
              g.onsuccess = () => s.put({ ...g.result, situation: 'SITUATION SECRÈTE ABC' })
              t.oncomplete = () => ok()
              t.onerror = () => ko(t.error)
            }
          }),
      )
      await page.goto('/#/contradictions')
      await page.reload()
      await ouvrirRecherche(page)
      await expect(page.getByText(/Ma situation\s*»\s*n'est jamais envoyée\./)).toBeVisible()
      const affiche = await lirePrompt(page)
      for (const interdit of ['SITUATION SECRÈTE', 'Ma situation', 'Pourquoi secret', 'Réponse non numéro un', 'r-1', 'seed-'])
        expect(affiche, interdit).not.toContain(interdit)
      expect(affiche).toContain('### CONTRADICTIONS')
      expect(affiche).toMatch(/Ne retiens que de vraies contradictions/)
      expect(affiche).not.toContain('Paires déjà examinées')
      await page.getByRole('button', { name: 'Copier le texte' }).click()
      if (browserName === 'chromium') {
        await expect(page.getByRole('button', { name: /Copié/ })).toBeVisible()
        const presse = await page.evaluate(() => navigator.clipboard.readText())
        expect(sp(presse)).toBe(sp(affiche))
        expect(presse).not.toContain('SITUATION SECRÈTE')
      }
    })

    test('153 réponses : seules 150 sont envoyées, annonce dans la carte et dernière ligne « (et 3 autres, non recopiées) »', async ({ page }) => {
      const f = base(3)
      // 150 sous-questions sous la n°1 de « Qu'est-ce que la vie ? ».
      for (let i = 0; i < 150; i++) {
        f.questions = f.questions ?? []
        f.rattachements = f.rattachements ?? []
        f.questions.push({ id: `pq${i}`, texte: `Sous-question ${i} ?`, creeLe: T, modifieLe: T })
        f.rattachements.push({ id: `${rid(1)}>pq${i}`, questionId: `pq${i}`, parentId: rid(1), ordre: i, creeLe: T, modifieLe: T })
        f.reponses.push({ id: `pr${i}`, questionId: `pq${i}`, creeLe: T, modifieLe: T })
        f.reponseVersions.push({ id: `pv${i}`, reponseId: `pr${i}`, texte: `Sous-réponse ${i}`, pourquoi: '', creeLe: T })
        f.classementVersions.push({ id: `pc${i}`, questionId: `pq${i}`, ordre: [`pr${i}`, '?'], ecartees: [], creeLe: T })
      }
      await injecter(page, f, '/#/contradictions')
      await ouvrirRecherche(page)
      await expect(page.getByText('Ton fil vert a 153 réponses : seules les 150 premières sont envoyées.')).toBeVisible()
      await expect(page.getByText(/Tout ton fil vert \(153 réponses\)/)).toBeVisible()
      const p = await lirePrompt(page)
      expect(p).toMatch(/\(et 3 autres, non recopiées\)/)
      expect(p).not.toContain('F151.')
      expect(p).toContain('F150.')
      expect(await debordement(page)).toBeLessThanOrEqual(0)
    })

    test('refus : jamais dans l’export, intacts après fusion et « Tout remplacer », sans « modification à sauvegarder »', async ({ page }) => {
      test.skip(largeur === 320, 'Même logique qu’à 390 px')
      await injecter(page, base(4), '/#/sauvegarde')
      // Export à vide pour remettre le compteur à zéro.
      const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Exporter maintenant' }).click()])
      const exportAvant = await readFile((await dl.path())!, 'utf8')
      await expect.poll(async () => meta(page, 'modifsDepuisSauvegarde')).toBeFalsy()
      await page.goto('/#/contradictions')
      await ouvrirRecherche(page)
      const p = await lirePrompt(page)
      await collerEtAnalyser(page, `### CONTRADICTIONS\n- ${code(p, 1)} | ${code(p, 2)} | A\n- ${code(p, 3)} | ${code(p, 4)} | B`)
      await cartes(page).nth(0).getByRole('button', { name: 'Rejeter' }).click()
      await cartes(page).nth(0).getByRole('button', { name: 'Rejeter' }).click()
      await page.locator('.pied').getByRole('button', { name: /^Terminer/ }).click()
      const conf = page.getByRole('alertdialog', { name: 'Terminer ?' }).or(page.getByRole('dialog', { name: 'Terminer ?' }))
      if (await conf.isVisible().catch(() => false)) await conf.getByRole('button', { name: /^Terminer/ }).click()
      await expect.poll(async () => (await meta(page, CLE_REFUS))?.length).toBe(2)
      // Aucune modification à sauvegarder n'a été comptée par les refus.
      expect(await meta(page, 'modifsDepuisSauvegarde') ?? 0).toBe(0)
      // Export : pas de trace.
      await page.goto('/#/sauvegarde')
      const [dl2] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Exporter maintenant' }).click()])
      const exportApres = await readFile((await dl2.path())!, 'utf8')
      expect(exportApres).not.toContain(CLE_REFUS)
      expect(exportApres).not.toContain(paire(1, 2))
      expect(exportApres).not.toContain(paire(3, 4))
      expect(Object.keys(JSON.parse(exportApres).donnees)).not.toContain('meta')
      expect(JSON.parse(exportApres).donnees.contradictions).toEqual(JSON.parse(exportAvant).donnees.contradictions)
      // Fusion puis « Tout remplacer » avec ce fichier : les refus restent.
      for (const mode of ['Fusionner avec mes données', 'Tout remplacer'] as const) {
        const [ch] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: mode }).click()])
        await ch.setFiles({ name: 'sauvegarde.json', mimeType: 'application/json', buffer: Buffer.from(exportApres) })
        if (mode === 'Tout remplacer') await page.getByRole('alertdialog', { name: 'Tout remplacer ?' }).getByRole('button', { name: 'Remplacer sans exporter' }).click()
        await page.waitForTimeout(800)
        expect((await meta(page, CLE_REFUS))?.length, mode).toBe(2)
      }
    })

    test('lien retiré par « Ce n’est plus une contradiction » = déjà examiné : texte copié ET Approfondir existant ; lien vivant = « existe déjà » + Rejeter seul', async ({ page }) => {
      await injecter(page, base(4, [lien(1, 2, { note: 'ancienne' }), lien(3, 4)]), '/#/contradictions')
      await expect(titre(page, 'Contradictions (2)')).toBeVisible()
      await page.getByRole('button', { name: /^Ce n'est plus une contradiction : « Réponse numéro 1/ }).click()
      await expect(titre(page, 'Contradictions (1)')).toBeVisible()
      await ouvrirRecherche(page)
      await expect(page.getByText('2 paires déjà examinées ne te seront pas reproposées.')).toBeVisible()
      const p = await lirePrompt(page)
      expect(p).toMatch(/Paires déjà examinées, ne les repropose pas : F\d+-F\d+, F\d+-F\d+/)
      await collerEtAnalyser(page, `### CONTRADICTIONS\n- ${code(p, 1)} | ${code(p, 2)} | revenue\n- ${code(p, 3)} | ${code(p, 4)} | vivante\n- ${code(p, 1)} | ${code(p, 3)} | nouvelle`)
      await expect(page.getByText('2 paires déjà examinées, non reproposées.')).toBeVisible()
      await expect(cartes(page)).toHaveCount(1)
      await expect(cartes(page).first()).toContainText('nouvelle')
      // Approfondir existant sur la question de la réponse 1 : la paire retirée est écartée, la vivante reste « existe déjà ».
      await abandonner(page)
      await expect(titre(page, 'Contradictions (1)')).toBeVisible()
      await page.goto('/#/q/seed-conscience')
      await page.getByRole('button', { name: 'Approfondir', exact: true }).click()
      await page.getByRole('switch', { name: /Inclure mon fil vert/ }).check()
      const p2 = await lirePrompt(page)
      const c4 = code(p2, 4)
      await page.getByRole('button', { name: 'J’ai la réponse de l’IA → étape 2' }).click()
      await page.getByRole('textbox', { name: 'Réponse de l’IA' }).fill(`### CONTRADICTIONS\n- ${c4} | vivante\n- ${code(p2, 1)} | autre`)
      await page.getByRole('button', { name: 'Analyser', exact: true }).click()
      await expect(titre(page, 'Trier les propositions')).toBeVisible()
      const existe = cartes(page).filter({ hasText: 'existe déjà' })
      await expect(existe).toHaveCount(1)
      await expect(existe.getByRole('button')).toHaveText(['Rejeter'])
    })

    test('« Abandonner » et cartes non traitées ne mémorisent aucun refus ; reprise à 1/3 et à 2/3 (CA-42)', async ({ page }) => {
      await injecter(page, base(4), '/#/contradictions')
      await ouvrirRecherche(page)
      await page.waitForTimeout(400)
      await page.reload()
      let reprise = page.getByRole('alertdialog', { name: 'Reprendre ton approfondissement ?' })
      await expect(reprise.getByText(/^Sur\s«\sContradictions de ton fil vert\s»,\sétape 1 sur 3\.$/)).toBeVisible()
      await reprise.getByRole('button', { name: 'Reprendre' }).click()
      await expect(titre(page, 'Chercher des contradictions')).toBeVisible()
      const p = await lirePrompt(page)
      await page.getByRole('button', { name: 'J’ai la réponse de l’IA → étape 2' }).click()
      await page.getByRole('textbox', { name: 'Réponse de l’IA' }).fill(`### CONTRADICTIONS\n- ${code(p, 1)} | ${code(p, 2)} | A`)
      await page.waitForTimeout(600)
      await page.reload()
      reprise = page.getByRole('alertdialog', { name: 'Reprendre ton approfondissement ?' })
      await expect(reprise.getByText(/étape 2 sur 3\.$/)).toBeVisible()
      await reprise.getByRole('button', { name: 'Reprendre' }).click()
      await expect(page.getByRole('textbox', { name: 'Réponse de l’IA' })).toHaveValue(/F\d+ \| F\d+ \| A/)
      await page.getByRole('button', { name: 'Analyser', exact: true }).click()
      await expect(cartes(page)).toHaveCount(1)
      await cartes(page).first().getByRole('button', { name: 'Rejeter' }).click()
      await abandonner(page)
      await expect(page.getByRole('region', { name: 'Mes grandes questions' })).toBeVisible()
      expect(await meta(page, CLE_REFUS)).toBeFalsy()
      expect((await dump(page)).sessions).toEqual([])
      expect(await liensEnBase(page)).toEqual([])
    })

    test('Terminer avec cartes non traitées : confirmation, puis alerte ; défilement jusqu’à la 1re paire ajoutée sous beaucoup de liens', async ({ page }) => {
      const LONG = 'Cette explication est volontairement longue pour que la liste des contradictions existantes dépasse nettement la hauteur de la fenêtre, même sur un grand téléphone.'
      const liens = [lien(1, 2, { note: LONG }), lien(1, 3, { note: LONG }), lien(1, 4, { note: LONG }), lien(2, 3, { note: LONG }), lien(2, 4, { note: LONG }), lien(3, 4, { note: LONG })]
      await injecter(page, base(8, liens), '/#/contradictions')
      await expect(titre(page, 'Contradictions (6)')).toBeVisible()
      await ouvrirRecherche(page)
      const p = await lirePrompt(page)
      await collerEtAnalyser(page, `### CONTRADICTIONS\n- ${code(p, 5)} | ${code(p, 6)} | Cinq six\n- ${code(p, 7)} | ${code(p, 8)} | Sept huit\n- ${code(p, 5)} | ${code(p, 8)} | non traitée`)
      await cartes(page).nth(0).getByRole('button', { name: 'Marquer contredit' }).click()
      await cartes(page).nth(0).getByRole('button', { name: 'Marquer contredit' }).click() // la carte décidée passe en bas
      await page.getByRole('button', { name: 'Terminer (2 acceptées)' }).click()
      const conf = page.getByRole('dialog', { name: 'Terminer ?' }).or(page.getByRole('alertdialog', { name: 'Terminer ?' }))
      await expect(conf).toContainText(/1 (carte|proposition|paire)/)
      await conf.getByRole('button', { name: 'Terminer quand même' }).click()
      const alerte = page.getByRole('alertdialog', { name: '2 contradictions dans ton fil vert' })
      await expect(alerte).toBeVisible()
      await expect(alerte.getByRole('button')).toHaveText(['Les garder, je tranche plus tard', 'Revenir aux paires'])
      await expect(alerte.getByText(/^Elle contredit ta n°1|^Tu viens de marquer/).first()).toBeVisible()
      await alerte.getByRole('button', { name: 'Les garder, je tranche plus tard' }).click()
      await expect(titre(page, 'Contradictions (8)')).toBeVisible()
      await expect(page.locator('#titre-ecran')).toBeFocused()
      const premiere = `[data-contra="${paire(5, 6)}"]`
      await expect(page.locator(premiere)).toBeVisible()
      await expect.poll(() => page.evaluate((s) => { const r = document.querySelector(s)!.getBoundingClientRect(); return r.top >= 0 && r.top < window.innerHeight - 40 }, premiere)).toBe(true)
      expect(await page.evaluate(() => (document.querySelector('main')?.scrollTop ?? 0) + window.scrollY)).toBeGreaterThan(0)
      await expect(toast(page, '2 contradictions ajoutées')).toBeVisible()
      expect(await liensEnBase(page)).toContain(paire(5, 6))
      expect(await liensEnBase(page)).toContain(paire(7, 8))
      expect(await liensEnBase(page)).not.toContain(paire(5, 8))
      expect(await debordement(page)).toBeLessThanOrEqual(0)
    })

    test('3/3 puis une réponse supprimée et une autre sortie du fil vert avant « Terminer » : « Réponse supprimée » (Marquer désactivé), « (hors fil vert) » sans vert ; la paire hors fil vert s’écrit sans alerte', async ({ page }) => {
      await injecter(page, base(5), '/#/contradictions')
      await ouvrirRecherche(page)
      const p = await lirePrompt(page)
      await collerEtAnalyser(
        page,
        `### CONTRADICTIONS\n- ${code(p, 1)} | ${code(p, 2)} | première\n- ${code(p, 3)} | ${code(p, 4)} | deuxième\n- ${code(p, 4)} | ${code(p, 5)} | troisième`,
      )
      await expect(cartes(page)).toHaveCount(3)
      await page.waitForTimeout(600)
      // Entre-temps : r-2 supprimée ; r-3 n'est plus la n°1 de sa question.
      await ecrireFiches(page, {
        reponses: [{ id: rid(2), questionId: 'seed-machine', creeLe: T, modifieLe: '2026-12-11T10:00:00.000Z', supprimeLe: '2026-12-11T10:00:00.000Z' }],
        classementVersions: [{ id: 'c-neuf', questionId: 'seed-conscience', ordre: ['?', rid(3)], ecartees: [], creeLe: '2026-12-11T10:00:00.000Z' }],
      })
      await page.reload()
      await page.getByRole('alertdialog', { name: 'Reprendre ton approfondissement ?' }).getByRole('button', { name: 'Reprendre' }).click()
      await expect(cartes(page)).toHaveCount(3)
      const c1 = cartes(page).filter({ hasText: 'première' })
      await expect(c1).toContainText('Réponse supprimée')
      await expect(c1.getByRole('button', { name: 'Marquer contredit' })).toBeDisabled()
      await expect(c1.getByText('Une des deux réponses n’existe plus.').or(c1.getByText("Une des deux réponses n'existe plus."))).toHaveCount(1)
      const c2 = cartes(page).filter({ hasText: 'deuxième' })
      await expect(c2).toContainText('(hors fil vert)')
      expect(await debordement(page)).toBeLessThanOrEqual(0)
      await c1.getByRole('button', { name: 'Rejeter' }).click()
      await cartes(page).filter({ hasText: 'deuxième' }).getByRole('button', { name: 'Marquer contredit' }).click()
      await cartes(page).filter({ hasText: 'troisième' }).getByRole('button', { name: 'Marquer contredit' }).click()
      await page.locator('.pied').getByRole('button', { name: /^Terminer/ }).click()
      // Une seule paire devient active (4-5) : titre singulier ; la paire hors fil vert est écrite quand même.
      const alerte = page.getByRole('alertdialog', { name: 'Contradiction dans ton fil vert' })
      await expect(alerte).toBeVisible()
      await alerte.getByRole('button', { name: 'Garder les deux, je tranche plus tard' }).click()
      await expect.poll(() => liensEnBase(page)).toEqual([paire(3, 4), paire(4, 5)].sort())
      // Après un rechargement la pile est perdue : retour à l'Accueil (comportement de la reprise d'Approfondir).
      await expect(page.getByRole('region', { name: 'Mes grandes questions' })).toBeVisible()
      await page.goto('/#/contradictions')
      await expect(titre(page, 'Contradictions (1)')).toBeVisible()
      await expect(page.getByRole('button', { name: /^Hors fil vert \(1\)/ })).toBeVisible()
    })

    test('texte collé vide ou sans section : message, rien de créé ; réponse de l’IA recollée = texte copié', async ({ page }) => {
      await injecter(page, base(4), '/#/contradictions')
      await ouvrirRecherche(page)
      const p = await lirePrompt(page)
      await page.getByRole('button', { name: 'J’ai la réponse de l’IA → étape 2' }).click()
      const analyser = page.getByRole('button', { name: 'Analyser', exact: true })
      await analyser.click()
      await expect(page.getByText('Colle d’abord la réponse de l’IA.')).toBeVisible()
      await page.getByRole('textbox', { name: 'Réponse de l’IA' }).fill('Bonjour, je ne vois aucune section ici.')
      await analyser.click()
      await expect(page.getByText(/### CONTRADICTIONS/).first()).toBeVisible()
      await expect(page.getByText(/### QUESTIONS/)).toHaveCount(0)
      await page.getByRole('textbox', { name: 'Réponse de l’IA' }).fill(p)
      await analyser.click()
      await expect(page.getByText(/### CONTRADICTIONS/).first()).toBeVisible()
      expect(await liensEnBase(page)).toEqual([])
    })
  })
}
