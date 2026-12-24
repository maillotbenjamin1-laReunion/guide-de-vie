import { expect, test, type Page } from '@playwright/test'

/**
 * Étape C2 de la fonctionnalité 6 (tests de l'étape, 390 et 320 px) : « Chercher avec l'IA » depuis l'écran
 * Contradictions (CA-106 à CA-111), refus mémorisés (CA-112) et « déjà examinées » dans l'Approfondir existant (CA-113).
 * Les fiches (et la clé `meta` des refus) sont injectées dans IndexedDB après le seed, puis la page est rechargée.
 */

type Fiches = Record<string, Array<Record<string, unknown>>>
type Dump = Record<string, Array<Record<string, any>>>

const T = '2026-12-10T10:00:00.000Z'
const T_LIEN = '2026-12-10T11:00:00.000Z'
const CLE_REFUS = 'contradictionsRefusees'
/** Six réponses n°1 (fil vert) et une n°2 ; textes inventés. */
const TXT = {
  v1: 'La vie est chimie',
  l1: 'Nous sommes libres',
  l2: 'Tout est déterminé',
  h1: 'Le hasard est réel',
  w1: 'Le vrai se prouve par l’expérience',
  b1: 'Bien vivre, c’est aider',
  u1: 'L’univers a toujours existé',
}
const QUESTION: Record<keyof typeof TXT, string> = {
  v1: 'seed-vie',
  l1: 'seed-libre-arbitre',
  l2: 'seed-libre-arbitre',
  h1: 'seed-hasard',
  w1: 'seed-vrai',
  b1: 'seed-bien-vivre',
  u1: 'seed-univers',
}
const ID = (k: keyof typeof TXT) => `r-${k}`
const paire = (x: keyof typeof TXT, y: keyof typeof TXT) => [ID(x), ID(y)].sort().join('~')
/** Explication longue (inventée) : jamais coupée, même à 320 px. */
const LONGUE =
  'Si tout ce qui arrive était fixé d’avance par les lois de la nature, aucun événement ne pourrait être vraiment dû au hasard, et réciproquement un hasard réel suffirait à rompre la chaîne des causes.'
const sp = (t: string | null) => (t ?? '').replace(/[  ]/g, ' ').replace(/\s+/g, ' ').trim()

const lien = (x: keyof typeof TXT, y: keyof typeof TXT, extra: Record<string, unknown> = {}) => {
  const [a, b] = [ID(x), ID(y)].sort()
  return { id: `${a}~${b}`, a, b, via: 'approfondir', creeLe: T_LIEN, modifieLe: T_LIEN, ...extra }
}

function base(liens: Array<Record<string, unknown>> = [], refus: string[] = []): Fiches {
  const f: Fiches = { reponses: [], reponseVersions: [], classementVersions: [], contradictions: liens, meta: [] }
  for (const k of Object.keys(TXT) as (keyof typeof TXT)[]) {
    f.reponses.push({ id: ID(k), questionId: QUESTION[k], creeLe: T, modifieLe: T })
    f.reponseVersions.push({ id: `v-${ID(k)}`, reponseId: ID(k), texte: TXT[k], pourquoi: '', creeLe: T })
  }
  const ordres: Record<string, string[]> = {}
  for (const k of Object.keys(TXT) as (keyof typeof TXT)[]) (ordres[QUESTION[k]] ??= []).push(ID(k))
  for (const [q, ordre] of Object.entries(ordres))
    f.classementVersions.push({ id: `c-${q}`, questionId: q, ordre: [...ordre, '?'], ecartees: [], creeLe: '2026-12-10T10:00:01.000Z' })
  if (refus.length) f.meta.push({ cle: CLE_REFUS, valeur: refus })
  return f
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

const refusEnBase = async (page: Page) => (await dump(page)).meta.find((m) => m.cle === CLE_REFUS)?.valeur
const liensEnBase = async (page: Page) => (await dump(page)).contradictions.map((c) => c.id).sort()

const titre = (page: Page, texte: string | RegExp) => page.getByRole('heading', { level: 1, name: texte, exact: typeof texte === 'string' })
const toast = (page: Page, texte: string | RegExp) => page.getByRole('status').filter({ hasText: texte })
const debordement = (page: Page) =>
  page.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - window.innerWidth)
const coupes = (page: Page, sel: string) =>
  page.evaluate((s) => [...document.querySelectorAll(s)].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent), sel)
/** L'élément est-il entièrement (ou au moins par son haut) dans la fenêtre ? */
const dansLaFenetre = (page: Page, sel: string) =>
  page.evaluate((s) => {
    const r = document.querySelector(s)!.getBoundingClientRect()
    return r.top >= 0 && r.top < window.innerHeight - 40
  }, sel)

async function lirePrompt(page: Page): Promise<string> {
  const voir = page.getByRole('button', { name: 'Voir le texte qui sera copié' })
  if ((await voir.getAttribute('aria-expanded')) !== 'true') await voir.click()
  return (await page.locator('pre.prompt').textContent()) ?? ''
}
const codeDe = (prompt: string, texte: string) => new RegExp(`(F\\d+)\\. .* → ${texte}$`, 'm').exec(prompt)![1]

async function ouvrirRecherche(page: Page) {
  await page.getByRole('button', { name: "Chercher avec l'IA" }).click()
  await expect(titre(page, 'Chercher des contradictions')).toBeVisible()
  await expect(page.locator('.entete .etape')).toHaveAttribute('aria-label', 'Étape 1 sur 3')
}

async function collerEtAnalyser(page: Page, texte: string) {
  await page.getByRole('button', { name: 'J’ai la réponse de l’IA → étape 2' }).click()
  await page.getByRole('textbox', { name: 'Réponse de l’IA' }).fill(texte)
  await page.getByRole('button', { name: 'Analyser', exact: true }).click()
}

const cartes = (page: Page) => page.locator('ul.liste-props > li.prop')

for (const largeur of [390, 320] as const) {
  test.describe(`${largeur} px`, () => {
    test.beforeEach(async ({ page }) => {
      if (largeur === 320) await page.setViewportSize({ width: 320, height: 568 })
    })

    test('parcours complet : Fil vert → Contradictions → Chercher → copier → coller 4 paires (1 déjà refusée) → rejeter 1, accepter 2 → alerte → « Revenir aux paires » puis « Les garder » ; 2e recherche', async ({ page, context, browserName }) => {
      if (browserName === 'chromium') await context.grantPermissions(['clipboard-read', 'clipboard-write'])
      // Deux paires actives existantes (longues) ; une paire déjà refusée sur cet appareil.
      await injecter(page, base([lien('l1', 'h1', { note: LONGUE }), lien('v1', 'u1', { note: LONGUE })], [paire('w1', 'b1')]), '/#/filvert')
      await page.locator('.ligne-contra .ligne-lien').click()
      await expect(titre(page, 'Contradictions (2)')).toBeVisible()
      await expect(page.getByRole('heading', { level: 2, name: "En trouver d'autres" })).toBeVisible()
      const chercher = page.getByRole('button', { name: "Chercher avec l'IA" })
      await expect(chercher).not.toHaveClass(/btn-principal/)
      expect((await chercher.boundingBox())!.height).toBeGreaterThanOrEqual(44)
      await ouvrirRecherche(page)
      await expect(page.locator('.entete-label')).toHaveText('Contradictions')
      await expect(page.getByText(/^Tout ton fil vert \(6 réponses\) part chez le service d'IA choisi/)).toBeVisible()
      // 2 liens existants + 1 refus, tous codés.
      await expect(page.getByText('3 paires déjà examinées ne te seront pas reproposées.')).toBeVisible()
      await expect(page.getByRole('checkbox')).toHaveCount(0)
      await expect(page.getByRole('switch')).toHaveCount(0)
      const prompt = await lirePrompt(page)
      expect(prompt.split('\n')[0]).toBe('Tu m’aides à repérer les contradictions de ma réflexion personnelle.')
      expect(prompt).not.toContain(TXT.l2)
      expect(prompt).toMatch(/^Paires déjà examinées, ne les repropose pas : F\d+-F\d+, F\d+-F\d+, F\d+-F\d+$/m)
      expect(await debordement(page)).toBeLessThanOrEqual(0)
      await page.getByRole('button', { name: 'Copier le texte' }).click()
      await expect(page.getByRole('button', { name: /Copié ✓|Copier le texte/ }).or(page.getByLabel('Texte à copier'))).toBeVisible()

      const c = (k: keyof typeof TXT) => codeDe(prompt, TXT[k])
      await collerEtAnalyser(
        page,
        `\`\`\`\n### CONTRADICTIONS\n- ${c('v1')} | ${c('w1')} | La chimie suffit, l’expérience aussi.\n- ${c('h1')} et ${c('b1')} | ${LONGUE}\n- ${c('l1')} ↔ ${c('u1')} : Sans rapport.\n- ${c('w1')}/${c('b1')} - Déjà refusée.\n\`\`\``,
      )
      await expect(titre(page, 'Trier les paires')).toBeVisible()
      await expect(page.getByText('1 paire déjà examinée, non reproposée.')).toBeVisible()
      await expect(page.getByText(/^Marquer une paire ne change pas ton fil vert/)).toBeVisible()
      await expect(cartes(page)).toHaveCount(3)
      await expect(cartes(page).first().locator('.prop-entete')).toContainText('Contradiction possible')
      await expect(cartes(page).first().locator('.prop-entete')).toContainText('1 sur 3')
      await expect(page.getByText('Déjà refusée.')).toHaveCount(0)
      expect(await coupes(page, '.prop .citation-rep, .prop .contra-pourquoi')).toEqual([])
      expect(await debordement(page)).toBeLessThanOrEqual(0)

      await cartes(page).nth(2).getByRole('button', { name: 'Rejeter' }).click()
      await cartes(page).nth(0).getByRole('button', { name: 'Marquer contredit' }).click()
      await cartes(page).nth(0).getByRole('button', { name: 'Marquer contredit' }).click()
      const terminer = page.getByRole('button', { name: 'Terminer (2 acceptées)' })
      await terminer.click()

      let alerte = page.getByRole('alertdialog', { name: '2 contradictions dans ton fil vert' })
      await expect(alerte).toBeVisible()
      await expect(alerte.getByRole('button', { name: /^Revoir/ })).toHaveCount(0)
      const garder = alerte.getByRole('button', { name: 'Les garder, je tranche plus tard' })
      await expect(garder).toBeFocused()
      // La fenêtre reste en haut : la paire est visible à l'ouverture (320 × 568 compris).
      expect(await page.evaluate(() => document.querySelector('[role="alertdialog"]')!.scrollTop)).toBe(0)
      expect(await dansLaFenetre(page, '[role="alertdialog"] .citation-rep')).toBe(true)
      await expect(alerte.getByText(/^Et 1 autre contradiction/)).toBeVisible()
      const revenir = alerte.getByRole('button', { name: 'Revenir aux paires' })
      await expect(revenir).not.toHaveClass(/btn-danger/)
      // Boutons atteignables (la fenêtre défile à 320 × 568).
      await revenir.scrollIntoViewIfNeeded()
      await expect(revenir).toBeInViewport()
      await revenir.click()
      await expect(alerte).toHaveCount(0)
      await expect(toast(page, "Changement annulé : rien n'a été enregistré")).toBeVisible()
      await expect(terminer).toBeFocused()
      expect(await liensEnBase(page)).toEqual([paire('l1', 'h1'), paire('v1', 'u1')].sort())
      expect(await refusEnBase(page)).toEqual([paire('w1', 'b1')])

      await terminer.click()
      alerte = page.getByRole('alertdialog', { name: '2 contradictions dans ton fil vert' })
      await alerte.getByRole('button', { name: 'Les garder, je tranche plus tard' }).click()
      await expect(titre(page, 'Contradictions (4)')).toBeVisible()
      await expect(page.locator('#titre-ecran')).toBeFocused()
      await expect(toast(page, '2 contradictions ajoutées')).toBeVisible()
      // Défilé jusqu'à la première paire ajoutée (I7).
      const premiere = `[data-contra="${paire('v1', 'w1')}"]`
      expect(await dansLaFenetre(page, premiere)).toBe(true)
      await expect(page.locator(premiere).locator('.contra-pourquoi')).toContainText("Pourquoi, selon l'IA : La chimie suffit, l’expérience aussi.")
      expect(await liensEnBase(page)).toEqual([paire('l1', 'h1'), paire('v1', 'u1'), paire('v1', 'w1'), paire('h1', 'b1')].sort())
      expect(await refusEnBase(page)).toEqual([paire('w1', 'b1'), paire('l1', 'u1')])
      expect((await dump(page)).sessions).toEqual([])
      expect(await debordement(page)).toBeLessThanOrEqual(0)

      // 2e recherche : la paire rejetée est « déjà examinée » et n'est pas reproposée.
      await ouvrirRecherche(page)
      await expect(page.getByText('6 paires déjà examinées ne te seront pas reproposées.')).toBeVisible()
      const prompt2 = await lirePrompt(page)
      const [x, y] = [codeDe(prompt2, TXT.l1), codeDe(prompt2, TXT.u1)].sort((p, q) => Number(p.slice(1)) - Number(q.slice(1)))
      expect(prompt2).toContain(`${x}-${y}`)
      await collerEtAnalyser(page, `### CONTRADICTIONS\n- ${codeDe(prompt2, TXT.l1)} | ${codeDe(prompt2, TXT.u1)} | Encore.`)
      await expect(page.getByText('L’IA n’a trouvé aucune nouvelle contradiction.')).toBeVisible()
      await expect(page.getByText('1 paire déjà examinée, non reproposée.')).toBeVisible()
      await expect(cartes(page)).toHaveCount(0)
      await page.getByRole('button', { name: 'Terminer', exact: true }).click()
      await expect(toast(page, 'Rien ajouté')).toBeVisible()
      await expect(titre(page, 'Contradictions (4)')).toBeVisible()
    })

    test('une seule paire : « Contradiction dans ton fil vert », « Garder les deux, je tranche plus tard », deux boutons seulement', async ({ page }) => {
      await injecter(page, base(), '/#/contradictions')
      await expect(page.getByRole('button', { name: "Chercher avec l'IA" })).toHaveClass(/btn-principal/)
      await ouvrirRecherche(page)
      const prompt = await lirePrompt(page)
      await collerEtAnalyser(page, `### CONTRADICTIONS\n- ${codeDe(prompt, TXT.l1)} | ${codeDe(prompt, TXT.h1)} | Raison courte.`)
      await page.getByRole('button', { name: 'Marquer contredit' }).click()
      await page.getByRole('button', { name: 'Terminer (1 acceptée)' }).click()
      const alerte = page.getByRole('alertdialog', { name: 'Contradiction dans ton fil vert' })
      await expect(alerte.getByRole('button')).toHaveText(['Garder les deux, je tranche plus tard', 'Revenir aux paires'])
      await expect(alerte.locator('.contra-pourquoi')).toContainText('Raison courte.')
      await alerte.getByRole('button', { name: 'Garder les deux, je tranche plus tard' }).click()
      await expect(titre(page, 'Contradictions (1)')).toBeVisible()
      await expect(toast(page, '1 contradiction ajoutée')).toBeVisible()
    })

    test('« - aucune » : 3/3 sans carte, « Terminer » n’écrit rien et revient à l’écran Contradictions', async ({ page }) => {
      await injecter(page, base(), '/#/contradictions')
      await ouvrirRecherche(page)
      await collerEtAnalyser(page, '### CONTRADICTIONS\n- aucune')
      await expect(titre(page, 'Trier les paires')).toBeVisible()
      await expect(page.getByText('L’IA n’a trouvé aucune nouvelle contradiction.')).toBeVisible()
      await expect(page.getByText(/ligne non reconnue/)).toHaveCount(0)
      await page.getByRole('button', { name: 'Terminer', exact: true }).click()
      await expect(toast(page, 'Rien ajouté')).toBeVisible()
      await expect(titre(page, 'Contradictions (0)')).toBeVisible()
      expect(await liensEnBase(page)).toEqual([])
    })

    test('rechargement à 3/3 : « Reprendre ton approfondissement ? » nomme la recherche ; mêmes cartes et décisions', async ({ page }) => {
      await injecter(page, base(), '/#/contradictions')
      await ouvrirRecherche(page)
      const prompt = await lirePrompt(page)
      await collerEtAnalyser(page, `### CONTRADICTIONS\n- ${codeDe(prompt, TXT.l1)} | ${codeDe(prompt, TXT.h1)} | A.\n- ${codeDe(prompt, TXT.v1)} | ${codeDe(prompt, TXT.w1)} | B.`)
      await cartes(page).first().getByRole('button', { name: 'Marquer contredit' }).click()
      await expect(page.getByText(/^Acceptée ✓/)).toBeVisible()
      await page.waitForTimeout(300) // la session s'écrit après chaque décision
      await page.reload()
      const reprise = page.getByRole('alertdialog', { name: 'Reprendre ton approfondissement ?' })
      await expect(reprise).toBeVisible()
      await expect(reprise.getByText(/^Sur\s«\sContradictions de ton fil vert\s»,\sétape 3 sur 3\.$/)).toBeVisible()
      await reprise.getByRole('button', { name: 'Reprendre' }).click()
      await expect(titre(page, 'Trier les paires')).toBeVisible()
      await expect(page.getByText(/^Acceptée ✓/)).toBeVisible()
      await expect(cartes(page)).toHaveCount(1)
      await expect(page.getByText(/n’a plus d’objet/)).toHaveCount(0)
    })

    test('session Approfondir en cours avec du contenu → « Un approfondissement est en cours » ; « Le remplacer » ouvre la recherche', async ({ page }) => {
      await injecter(page, base(), '/#/q/seed-hasard')
      await page.getByRole('button', { name: 'Approfondir', exact: true }).click()
      await page.getByRole('button', { name: 'J’ai la réponse de l’IA → étape 2' }).click()
      await page.getByRole('textbox', { name: 'Réponse de l’IA' }).fill('du texte')
      await page.waitForTimeout(300)
      await page.goto('/#/contradictions')
      await page.reload()
      // Reprise au démarrage : on la ferme par « Reprendre » puis on revient sur l'écran Contradictions.
      const reprise = page.getByRole('alertdialog', { name: 'Reprendre ton approfondissement ?' })
      await reprise.getByRole('button', { name: 'Reprendre' }).click()
      await page.goto('/#/contradictions')
      await page.getByRole('button', { name: "Chercher avec l'IA" }).click()
      const demande = page.getByRole('alertdialog', { name: 'Un approfondissement est en cours' })
      await expect(demande).toContainText(/Sur\s«\sLe hasard existe-t-il\s\?\s»,\sétape 2 sur 3/)
      await demande.getByRole('button', { name: 'Le remplacer' }).click()
      await expect(titre(page, 'Chercher des contradictions')).toBeVisible()
    })

    test('Approfondir existant : consigne stricte et « Déjà examinées, ne les repropose pas » ; la paire refusée est écartée', async ({ page }) => {
      await injecter(page, base([], [paire('l1', 'h1')]), '/#/q/seed-libre-arbitre')
      await page.getByRole('button', { name: 'Approfondir', exact: true }).click()
      await page.getByRole('switch', { name: /Inclure mon fil vert/ }).check()
      const prompt = await lirePrompt(page)
      const h1 = codeDe(prompt, TXT.h1)
      expect(prompt).toContain('Ne retiens que de vraies contradictions')
      expect(prompt).toContain(`\nDéjà examinées, ne les repropose pas : ${h1}\n`)
      await page.getByRole('button', { name: 'J’ai la réponse de l’IA → étape 2' }).click()
      await page.getByRole('textbox', { name: 'Réponse de l’IA' }).fill(`### QUESTIONS\n- Une question inédite ?\n### CONTRADICTIONS\n- ${h1} | refusée\n- ${codeDe(prompt, TXT.w1)} | nouvelle`)
      await page.getByRole('button', { name: 'Analyser', exact: true }).click()
      await expect(titre(page, 'Trier les propositions')).toBeVisible()
      await expect(page.getByText('1 paire déjà examinée, non reproposée.')).toBeVisible()
      const contra = cartes(page).filter({ hasText: 'Contradiction avec ton fil vert' })
      await expect(contra).toHaveCount(1)
      await contra.getByRole('button', { name: 'Rejeter' }).click()
      await page.getByRole('button', { name: /^Terminer/ }).click()
      await page.getByRole('button', { name: 'Terminer quand même' }).click()
      await expect.poll(() => refusEnBase(page)).toEqual([paire('l1', 'h1'), paire('l1', 'w1')])
      expect(sp(await page.locator('body').textContent())).not.toContain('n’a plus d’objet')
    })
  })
}
