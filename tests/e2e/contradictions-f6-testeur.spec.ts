import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'

/**
 * Compléments du testeur pour F6 / C1 (390 et 320 px, WebKit et Chromium, clair et sombre) : fil vert < 2 réponses,
 * focus après retrait, contrastes, « Pourquoi » (remplacé / retiré / borné), import d'une `note` trop longue, export
 * en format 3, consigne stricte, « - aucune », au plus 10 cartes, chargement à la demande de l'écran Contradictions.
 */

type Fiches = Record<string, Array<Record<string, unknown>>>
type Dump = Record<string, Array<Record<string, any>>>

const T = '2026-12-10T10:00:00.000Z'
const T_LIEN = '2026-12-10T11:00:00.000Z'
const TXT = { l1: 'Nous sommes libres', l2: 'Tout est déterminé', h1: 'Le hasard est réel', h2: 'Le hasard est une ignorance', v1: 'La vie est chimie', v2: 'La vie est un mystère' }
const ID = { l1: 'r-l1', l2: 'r-l2', h1: 'r-h1', h2: 'r-h2', v1: 'r-v1', v2: 'r-v2' } as const
const DEFINITION = /^Une contradiction, ce sont deux réponses de ton fil vert/
const CHUNK = '**/features/contradictions/Contradictions*'
const sp = (t: string | null) => (t ?? '').replace(/[  ]/g, ' ').replace(/\s+/g, ' ').trim()

const lien = (x: string, y: string, extra: Record<string, unknown> = {}) => {
  const [a, b] = [x, y].sort()
  return { id: `${a}~${b}`, a, b, via: 'saisie', creeLe: T_LIEN, modifieLe: T_LIEN, ...extra }
}

const SEEDS_EXTRA = ['machine', 'conscience', 'univers', 'vrai', 'bien-vivre', 'bonheur', 'autres', 'corps', 'societe', 'sens', 'mort']

function repondre(f: Fiches, rid: string, qid: string, texte: string, ordre?: string[]) {
  f.reponses.push({ id: rid, questionId: qid, creeLe: T, modifieLe: T })
  f.reponseVersions.push({ id: `v-${rid}`, reponseId: rid, texte, pourquoi: '', creeLe: T })
  if (ordre) f.classementVersions.push({ id: `c-${qid}`, questionId: qid, ordre: [...ordre], ecartees: [], creeLe: '2026-12-10T10:00:01.000Z' })
}

/** `n` réponses n°1 : 0 → fil vert vide ; 1 → seulement « libre arbitre » ; 3 → libre, hasard, vie (comme F6 spec). */
function base(liens: Array<Record<string, unknown>> = [], nbFilVert: 0 | 1 | 3 = 3, extras = 0): Fiches {
  const f: Fiches = { reponses: [], reponseVersions: [], classementVersions: [], contradictions: liens }
  if (nbFilVert >= 1) {
    repondre(f, ID.l1, 'seed-libre-arbitre', TXT.l1, [ID.l1, ID.l2, '?'])
    repondre(f, ID.l2, 'seed-libre-arbitre', TXT.l2)
  }
  if (nbFilVert >= 3) {
    repondre(f, ID.h1, 'seed-hasard', TXT.h1, [ID.h1, ID.h2, '?'])
    repondre(f, ID.h2, 'seed-hasard', TXT.h2)
    repondre(f, ID.v1, 'seed-vie', TXT.v1, [ID.v1, ID.v2, '?'])
    repondre(f, ID.v2, 'seed-vie', TXT.v2)
  }
  for (let i = 0; i < extras; i++) repondre(f, `r-x${i}`, `seed-${SEEDS_EXTRA[i]}`, `Réponse extra ${i}`, [`r-x${i}`, '?'])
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
          if (!noms.length) { b.close(); resoudre(); return }
          const t = b.transaction(noms, 'readwrite')
          for (const nom of noms) for (const fiche of fiches[nom]) t.objectStore(nom).put(fiche)
          t.oncomplete = () => { b.close(); resoudre() }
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
            q.onsuccess = () => { sortie[nom] = q.result; if (--reste === 0) { b.close(); resoudre(sortie) } }
          }
        }
      }),
  )
}

async function aller(page: Page, route: string) {
  await page.goto(`/#${route}`)
  await expect(page.locator('main')).toBeVisible()
}

const titre = (page: Page, texte: string | RegExp) => page.getByRole('heading', { level: 1, name: texte, exact: typeof texte === 'string' })
const ligne = (page: Page) => page.locator('.ligne-contra .ligne-lien')
const debordement = (page: Page) => page.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - window.innerWidth)

async function approfondirQuestion(page: Page, id: string) {
  await aller(page, `/q/${id}`)
  await page.getByRole('button', { name: 'Approfondir', exact: true }).click()
  await expect(page.locator('.entete .etape')).toHaveAttribute('aria-label', 'Étape 1 sur 3')
}
async function lirePrompt(page: Page): Promise<string> {
  const voir = page.getByRole('button', { name: 'Voir le texte qui sera copié' })
  if ((await voir.getAttribute('aria-expanded')) !== 'true') await voir.click()
  return (await page.locator('pre.prompt').textContent()) ?? ''
}
async function collerEtAnalyser(page: Page, texte: string) {
  await page.getByRole('button', { name: 'J’ai la réponse de l’IA → étape 2' }).click()
  await page.getByRole('textbox', { name: 'Réponse de l’IA' }).fill(texte)
  await page.getByRole('button', { name: 'Analyser', exact: true }).click()
  await expect(titre(page, 'Trier les propositions')).toBeVisible()
}
const codeDe = (prompt: string, texte: string) => new RegExp(`(F\\d+)\\. .* → ${texte}$`, 'm').exec(prompt)![1]

/** Luminance relative et contraste WCAG entre deux couleurs « rgb(a) » (le fond translucide est fondu sur `sur`). */
const CONTRASTE = `
  const num = (c) => c.match(/[\\d.]+/g).map(Number)
  const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4 }; return .2126 * f(r) + .7152 * f(g) + .0722 * f(b) }
  const fondu = (c, sur) => { const [r, g, b, a = 1] = num(c); return [0, 1, 2].map((i) => [r, g, b][i] * a + sur[i] * (1 - a)) }
  const rapport = (x, y) => { const [a, b] = [lum(x), lum(y)].sort((p, q) => q - p); return (a + .05) / (b + .05) }
  const fondDe = (el) => { let e = el; const pile = []; while (e) { pile.push(getComputedStyle(e).backgroundColor); e = e.parentElement } let sur = [255, 255, 255]; for (const c of pile.reverse()) if (num(c).length < 4 || num(c)[3] > 0) sur = fondu(c, sur); return sur }
`

for (const largeur of [390, 320] as const) {
  test.describe(`${largeur} px`, () => {
    test.beforeEach(async ({ page }) => {
      if (largeur === 320) await page.setViewportSize({ width: 320, height: 568 })
    })

    for (const [n, nom] of [[0, 'vide'], [1, 'une seule réponse']] as const) {
      test(`fil vert ${nom} : ligne « Contradictions (0) » présente ; écran avec la note « Il faut au moins 2 réponses », sans bouton ni exemples ni ligne « à la main »`, async ({ page }) => {
        await injecter(page, base([], n), '/#/filvert')
        await expect(ligne(page)).toHaveAccessibleName('Contradictions : aucune')
        await ligne(page).click()
        await expect(titre(page, 'Contradictions (0)')).toBeVisible()
        await expect(page.getByText(/^Une contradiction, ce sont deux réponses/)).toBeVisible()
        await expect(page.getByText(/Il faut au moins 2 réponses dans ton fil vert pour y chercher des contradictions\./)).toBeVisible()
        await expect(page.getByText(/Simple tension/)).toHaveCount(0)
        await expect(page.getByText(/Deux façons d/)).toHaveCount(0)
        await expect(page.getByText(/à la main\s:/)).toHaveCount(0)
        await expect(page.getByRole('button', { name: /Chercher avec l/ })).toHaveCount(0)
        expect(await debordement(page)).toBeLessThanOrEqual(0)
      })
    }

    test('Hors fil vert (2) : section avec aria-controls ; un retrait garde la section et met le focus sur son bouton ; noms accessibles des deux réponses', async ({ page }) => {
      // l2 et h2 ne sont pas n°1 : les deux liens sont hors fil vert.
      await injecter(page, base([lien(ID.l2, ID.h1, { via: 'approfondir', note: 'A' }), lien(ID.l2, ID.v1)]), '/#/contradictions')
      await expect(titre(page, 'Contradictions (0)')).toBeVisible()
      const bouton = page.getByRole('button', { name: 'Hors fil vert (2)' })
      await expect(bouton).toHaveAttribute('aria-expanded', 'false')
      await expect(bouton).not.toHaveAttribute('aria-controls', /./)
      await bouton.click()
      const ctrl = await bouton.getAttribute('aria-controls')
      expect(ctrl).toBeTruthy()
      await expect(page.locator(`#${ctrl}`)).toBeVisible()
      // « Contradictions (0) » : état vide et section : la section reste le dernier bloc.
      const retire = page.locator('section.contra-hors').getByRole('button', { name: /^Ce n'est plus une contradiction/ })
      await expect(retire).toHaveCount(2)
      const nom = (await retire.first().getAttribute('aria-label')) ?? (await retire.first().textContent())
      expect(sp(nom)).toMatch(/Nous sommes libres|Tout est déterminé/)
      expect(sp(nom)).toMatch(/Le hasard est réel|La vie est chimie|Tout est déterminé/)
      await retire.first().click()
      const apres = page.getByRole('button', { name: 'Hors fil vert (1)' })
      await expect(apres).toBeVisible()
      await expect(apres).toBeFocused()
      await expect(apres).toHaveAttribute('aria-expanded', 'true')
      await retire.first().click()
      await expect(page.locator('section.contra-hors')).toHaveCount(0)
      await expect(page.locator('#titre-ecran')).toBeFocused()
    })

    test('« Pourquoi » : un lien retiré puis remarqué à la main perd l’ancienne explication', async ({ page }) => {
      await injecter(page, base([lien(ID.l1, ID.h1, { via: 'approfondir', note: 'ANCIENNE', supprimeLe: '2026-12-11T10:00:00.000Z', modifieLe: '2026-12-11T10:00:00.000Z' })]))
      await aller(page, `/r/${ID.l1}`)
      await page.getByRole('button', { name: 'Marquer une contradiction' }).click()
      const d = page.getByRole('dialog', { name: 'Contredit quelle réponse ?' })
      await d.getByLabel('Chercher une réponse').fill(TXT.h1)
      await d.locator('.ligne-lien').filter({ hasText: TXT.h1 }).first().click()
      const alerte = page.getByRole('alertdialog', { name: 'Contradiction dans ton fil vert' })
      await expect(alerte.locator('.contra-pourquoi')).toHaveCount(0)
      await alerte.getByRole('button', { name: 'Garder les deux, je tranche plus tard' }).click()
      await expect(page.getByRole('heading', { name: 'Contredit (1)' })).toBeVisible()
      await expect(page.locator('.contra-pourquoi')).toHaveCount(0)
      const l = (await dump(page)).contradictions.find((c) => c.id === [ID.l1, ID.h1].sort().join('~'))!
      expect(l.supprimeLe).toBeFalsy()
      expect(l.note).toBeUndefined()
      expect(l.via).toBe('saisie')
    })

    // F6 C2 (CA-112) : un lien retiré est « déjà examiné » : l'IA ne peut plus le faire remarquer (écarté à l'analyse) ;
    // la règle « remarqué depuis l'IA, il prend la nouvelle explication » reste couverte au niveau du domaine
    // (`contradictions-pourquoi.test.ts`). L'explication d'une nouvelle paire reste bornée à 500 caractères.
    test('« Pourquoi » : lien retiré proposé par l’IA → écarté (déjà examiné) ; nouvelle paire : explication bornée à 500 caractères', async ({ page }) => {
      const longue = 'Explication ' + 'x'.repeat(600) + ' FIN'
      await injecter(page, base([lien(ID.l1, ID.h1, { via: 'approfondir', note: 'ANCIENNE', supprimeLe: '2026-12-11T10:00:00.000Z', modifieLe: '2026-12-11T10:00:00.000Z' })]))
      await approfondirQuestion(page, 'seed-libre-arbitre')
      await page.getByRole('switch', { name: /Inclure mon fil vert/ }).check()
      const prompt = await lirePrompt(page)
      const code = codeDe(prompt, TXT.h1)
      expect(prompt).toContain(`Déjà examinées, ne les repropose pas : ${code}\n`)
      await collerEtAnalyser(page, `### CONTRADICTIONS\n- ${code} | ANCIENNE remarquée\n- ${codeDe(prompt, TXT.v1)} | ${longue}`)
      await expect(page.getByText('1 paire déjà examinée, non reproposée.')).toBeVisible()
      const carte = page.locator('ul.liste-props > li').filter({ hasText: 'Contradiction avec ton fil vert' })
      await expect(carte).toHaveCount(1)
      await expect(carte).not.toContainText('existe déjà')
      expect(sp(await carte.locator('.contra-pourquoi').textContent())).not.toContain('ANCIENNE')
      await carte.getByRole('button', { name: 'Marquer contredit', exact: true }).click()
      await page.getByRole('button', { name: 'Terminer (1 acceptée)', exact: true }).click()
      await page.getByRole('alertdialog', { name: 'Contradiction dans ton fil vert' }).getByRole('button', { name: 'Garder les deux, je tranche plus tard' }).click()
      // Approfondir revient seul sur la question après « Terminer » : on attend ce retour avant de lire la base.
      await expect(titre(page, 'Avons-nous un libre arbitre ?')).toBeVisible()
      const d = await dump(page)
      expect(d.contradictions.find((c) => c.id === [ID.l1, ID.h1].sort().join('~'))!.supprimeLe).toBeTruthy()
      const l = d.contradictions.find((c) => c.id === [ID.l1, ID.v1].sort().join('~'))!
      expect(l.note).toContain('Explication')
      expect(l.note.length).toBeLessThanOrEqual(500)
      await aller(page, '/contradictions')
      await expect(titre(page, 'Contradictions (1)')).toBeVisible()
      const p = page.locator('ul.liste-contra .contra-pourquoi')
      expect(sp(await p.textContent())).toBe(`Pourquoi, selon l'IA : ${l.note}`)
      expect(await debordement(page)).toBeLessThanOrEqual(0)
    })

    test('consigne stricte : seulement si les contradictions sont demandées (fil vert inclus et option cochée)', async ({ page }) => {
      await injecter(page, base())
      await approfondirQuestion(page, 'seed-libre-arbitre')
      const CONSIGNE = 'Ne retiens que de vraies contradictions'
      expect(await lirePrompt(page)).not.toContain(CONSIGNE)
      await page.getByRole('switch', { name: /Inclure mon fil vert/ }).check()
      expect(await lirePrompt(page)).toContain(CONSIGNE)
      await page.getByRole('checkbox', { name: 'les contradictions avec mon fil vert' }).uncheck()
      let p = await lirePrompt(page)
      expect(p).not.toContain(CONSIGNE)
      expect(p).not.toContain('Au plus 10')
      expect(p).toContain('Mon fil vert')
      await page.getByRole('checkbox', { name: 'les contradictions avec mon fil vert' }).check()
      await page.getByRole('switch', { name: /Inclure mon fil vert/ }).uncheck()
      p = await lirePrompt(page)
      expect(p).not.toContain(CONSIGNE)
      expect(p).not.toContain('Au plus 10')
    })

    for (const aucune of ['- aucune', '- Aucune', '- aucune.']) {
      test(`« ${aucune} » dans ### CONTRADICTIONS : pas de ligne non reconnue`, async ({ page }) => {
        await injecter(page, base())
        await approfondirQuestion(page, 'seed-libre-arbitre')
        await page.getByRole('switch', { name: /Inclure mon fil vert/ }).check()
        await collerEtAnalyser(page, `### QUESTIONS\n- Une question inédite ?\n### CONTRADICTIONS\n${aucune}`)
        const dit = sp(await page.locator('main').textContent())
        console.log('[aucune]', JSON.stringify(aucune), /non reconnue/.test(dit) ? 'COMPTÉE non reconnue' : 'ok')
        expect(dit).not.toMatch(/non reconnue/)
      })
    }

    test('une vraie ligne inconnue reste comptée (1) à côté de « - aucune »', async ({ page }) => {
      await injecter(page, base())
      await approfondirQuestion(page, 'seed-libre-arbitre')
      await page.getByRole('switch', { name: /Inclure mon fil vert/ }).check()
      await collerEtAnalyser(page, '### QUESTIONS\n- Une question inédite ?\n### CONTRADICTIONS\n- aucune\n- F999 | code inconnu')
      expect(sp(await page.locator('main').textContent())).toMatch(/1 ligne non reconnue/)
    })

    test('au plus 10 cartes contradiction ; les suivantes sont comptées', async ({ page }) => {
      await injecter(page, base([], 3, 11))
      await approfondirQuestion(page, 'seed-libre-arbitre')
      await page.getByRole('switch', { name: /Inclure mon fil vert/ }).check()
      const prompt = await lirePrompt(page)
      const codes = [codeDe(prompt, TXT.h1), codeDe(prompt, TXT.v1), ...Array.from({ length: 11 }, (_, i) => codeDe(prompt, `Réponse extra ${i}`))]
      expect(new Set(codes).size).toBe(13)
      await collerEtAnalyser(page, `### CONTRADICTIONS\n${codes.map((c, i) => `- ${c} | raison ${i}`).join('\n')}`)
      const cartes = page.locator('ul.liste-props > li').filter({ hasText: 'Contradiction avec ton fil vert' })
      await expect(cartes).toHaveCount(10)
      const dit = sp(await page.locator('main').textContent())
      // F6 C2 : plafond des contradictions annoncé avec son propre chiffre (défaut signalé en C1).
      expect(dit).toMatch(/3 contradictions de plus ignorées \(10 au plus\)\./)
      expect(dit).not.toMatch(/propositions de plus ignorées/)
      // L'ordre de l'IA est gardé : la première carte porte « raison 0 ».
      await expect(cartes.first().locator('.contra-pourquoi')).toContainText('raison 0')
      expect(await debordement(page)).toBeLessThanOrEqual(0)
    })

    test('chargement à la demande : aucune requête du chunk sur l’Accueil à 0 ; préchargé par le Fil vert ; un échec donne « Impossible d’afficher cet écran. » puis « Réessayer »', async ({ page }) => {
      const demandes: string[] = []
      page.on('request', (r) => { if (/features\/contradictions\/Contradictions/.test(r.url())) demandes.push(r.url()) })
      await injecter(page, base())
      await aller(page, '/')
      await expect(page.getByRole('region', { name: 'Mes grandes questions' })).toBeVisible()
      await page.waitForTimeout(500)
      expect(demandes, 'Accueil sans contradiction : pas de chunk').toHaveLength(0)
      await aller(page, '/filvert')
      await expect(ligne(page)).toBeVisible()
      await expect.poll(() => demandes.length, { message: 'préchargement par la ligne' }).toBeGreaterThan(0)
    })

    test('chunk bloqué : la ligne du Fil vert reste utilisable, l’écran dit « Impossible d’afficher cet écran. », « Réessayer » recharge', async ({ page }) => {
      await injecter(page, base(), '/#/filvert')
      // Le chunk n'a pas encore été demandé avec succès : on le bloque avant le premier toucher, sur une nouvelle page.
      await page.route(CHUNK, (r) => r.abort())
      await page.goto('/#/filvert')
      await page.reload()
      await expect(ligne(page)).toBeVisible()
      await expect(page.getByText("Impossible d'afficher cet écran.")).toHaveCount(0) // le préchargement raté ne se voit pas
      await ligne(page).click()
      const erreur = page.getByRole('alert').filter({ hasText: "Impossible d'afficher cet écran." })
      await expect(erreur).toBeVisible()
      await expect(titre(page, 'Contradictions')).toBeVisible()
      // L'en-tête et le retour restent utilisables.
      expect(await debordement(page)).toBeLessThanOrEqual(0)
      await page.getByRole('button', { name: 'Réessayer' }).click()
      await expect(erreur).toBeVisible() // toujours bloqué : même message, pas d'écran blanc
      await page.unroute(CHUNK)
      await page.getByRole('button', { name: 'Réessayer' }).click()
      await expect(titre(page, 'Contradictions (0)')).toBeVisible()
      await expect(page.getByText(DEFINITION)).toBeVisible()
    })

    test('hors ligne : rechargement sur #/contradictions impossible mais l’appli ne casse pas ; retour en ligne + « Réessayer » charge l’écran', async ({ page, context }) => {
      await injecter(page, base(), '/#/')
      await page.route(CHUNK, (r) => r.abort('internetdisconnected'))
      await aller(page, '/contradictions')
      await expect(page.getByRole('alert').filter({ hasText: "Impossible d'afficher cet écran." })).toBeVisible()
      await expect(page.getByRole('button', { name: 'Réessayer' })).toBeVisible()
      // La navigation reste possible.
      await page.getByRole('navigation', { name: 'Navigation principale' }).getByRole('button', { name: 'Accueil' }).click()
      await expect(page.getByRole('region', { name: 'Mes grandes questions' })).toBeVisible()
      await page.unroute(CHUNK)
      await aller(page, '/contradictions')
      await expect(titre(page, 'Contradictions (0)')).toBeVisible()
      void context
    })
  })
}

test.describe('import / export (format 3, `note` ≤ 1 000)', () => {
  const lienNote = (note: string, extra: Record<string, unknown> = {}) => lien(ID.l1, ID.h1, { via: 'approfondir', note, ...extra })

  test('export : format 3 et `note` présente ; import d’une `note` de 1 001 caractères refusé sans rien modifier ; 1 000 accepté ; l’export lui-même est ré-importable', async ({ page }) => {
    await injecter(page, base([lienNote('Explication de départ')]), '/#/sauvegarde')
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Exporter maintenant' }).click()])
    const json = JSON.parse(await readFile((await dl.path())!, 'utf8'))
    expect(json.schemaVersion).toBe(3)
    expect(json.donnees.contradictions.find((c: any) => c.note === 'Explication de départ')).toBeTruthy()
    const importer = async (obj: unknown) => {
      const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Fusionner avec mes données' }).click()])
      await chooser.setFiles({ name: 'sauvegarde.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(obj)) })
    }
    const modifie = (note: string) => {
      const f = structuredClone(json)
      const c = f.donnees.contradictions.find((x: any) => x.note)
      c.note = note
      c.modifieLe = new Date().toISOString()
      return f
    }
    const avant = await dump(page)
    await importer(modifie('y'.repeat(1001)))
    const alerte = page.getByRole('alert')
    await expect(alerte).toBeVisible()
    await expect(alerte).toContainText("Rien n'a été modifié.")
    console.log('[import 1001]', sp(await alerte.textContent()))
    expect(await dump(page)).toEqual(avant)
    await importer(modifie('z'.repeat(1000)))
    await expect(page.locator('.sv-message')).toContainText('Fusion faite')
    const apres = (await dump(page)).contradictions.find((c) => c.note?.startsWith('z'))
    expect(apres?.note).toHaveLength(1000)
    // L'export complet ré-importé tel quel est accepté.
    await importer(json)
    await expect(page.locator('.sv-message')).toContainText(/Fusion faite|déjà|Aucun/)
    await expect(page.getByRole('alert')).toHaveCount(0)
  })
})

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`thème ${scheme}`, () => {
    test.use({ colorScheme: scheme })
    test('ligne « à trancher », « Pourquoi », bouton « Hors fil vert » : contrastes ≥ 4,5 (texte) / 3 (triangle), pas de vert, pas de débordement', async ({ page }) => {
      await injecter(page, base([lien(ID.l1, ID.h1, { via: 'approfondir', note: 'Les deux ne tiennent pas ensemble.' }), lien(ID.l2, ID.v1, { via: 'approfondir', note: 'Autre raison.' })]), '/#/filvert')
      const mesure = (sel: string, fondSel: string) =>
        page.evaluate(`(() => { ${CONTRASTE}; const el = document.querySelector(${JSON.stringify(sel)}); const fond = document.querySelector(${JSON.stringify(fondSel)}); return rapport(num(getComputedStyle(el).color).slice(0, 3), fondDe(fond)) })()`) as Promise<number>
      expect(await mesure('.ligne-contra .ligne-lien', '.ligne-contra')).toBeGreaterThanOrEqual(4.5)
      expect(await mesure('.ligne-contra .attention-texte', '.ligne-contra')).toBeGreaterThanOrEqual(4.5)
      expect(await mesure('.ligne-contra .attention svg', '.ligne-contra')).toBeGreaterThanOrEqual(3)
      expect(await debordement(page)).toBeLessThanOrEqual(0)
      await ligne(page).click()
      await expect(titre(page, 'Contradictions (1)')).toBeVisible()
      await expect(page.locator('.contra-pourquoi').first()).toBeVisible()
      expect(await mesure('.contra-pourquoi', '.contra-pourquoi')).toBeGreaterThanOrEqual(4.5)
      const bouton = page.getByRole('button', { name: /Hors fil vert/ })
      await expect(bouton).toBeVisible()
      expect(await mesure('.contra-hors .btn-deplier', '.contra-hors .btn-deplier')).toBeGreaterThanOrEqual(4.5)
      await bouton.click()
      expect(await mesure('section.contra-hors .contra-pourquoi', 'section.contra-hors .contra-pourquoi')).toBeGreaterThanOrEqual(4.5)
      expect(await debordement(page)).toBeLessThanOrEqual(0)
    })
  })
}
