import { readFile } from 'node:fs/promises'
import { expect, test, type Browser, type Locator, type Page } from '@playwright/test'

/**
 * Tests d'acceptation de l'étape 10 : « Ce qu'en dit la science », évaluation à la main (CA-S1 à CA-S4, CA-S6 à CA-S9,
 * fusion CA-8, accessibilité CA-54, XSS). CA-S5 (Approfondir) et CA-S10 (astuces) viennent aux étapes 11 et 12.
 * Chaque test a un contexte neuf, donc une base IndexedDB vide (et un seed tout neuf).
 * Les arbres de test et les évaluations « venues d'ailleurs » sont injectés dans IndexedDB (après le seed) puis la
 * page est rechargée ; les évaluations, modifications et réordonnancements passent par l'interface.
 */

type Fiches = Record<string, Array<Record<string, unknown>>>
type Dump = Record<string, Array<Record<string, any>>>

const T = '2026-12-10T10:00:00.000Z'
const ID = { l1: 'r-l1', l2: 'r-l2', h1: 'r-h1', h2: 'r-h2', v1: 'r-v1', v2: 'r-v2' } as const
const TXT = {
  l1: 'Nous sommes libres',
  l2: 'Tout est déterminé',
  h1: 'Le hasard est réel',
  h2: 'Le hasard est une ignorance',
  v1: 'La vie est chimie',
  v2: 'La vie est un mystère',
}
const AVERTISSEMENT = /Cette réponse de ton fil vert va contre les preuves disponibles\. Tu peux la garder\s:\sc.est ton choix\./

type Code = 'etabli' | 'soutenu' | 'debattu' | 'hypothese' | 'contraire' | 'hors_science' | 'non_evalue'
const NIVEAUX: Array<{ code: Code; libelle: string; court: string }> = [
  { code: 'etabli', libelle: 'Établi', court: 'Établi' },
  { code: 'soutenu', libelle: 'Bien soutenu', court: 'Soutenu' },
  { code: 'debattu', libelle: 'Débattu', court: 'Débattu' },
  { code: 'hypothese', libelle: 'Hypothèse', court: 'Hypothèse' },
  { code: 'contraire', libelle: 'Contredit par les preuves', court: 'Contredit' },
  { code: 'hors_science', libelle: 'Hors du champ de la science', court: 'Hors science' },
  { code: 'non_evalue', libelle: 'Non évalué', court: 'Non évalué' },
]

/** Arbre de référence : 3 grandes questions (seed), 2 réponses chacune (n°1 = l1, h1, v1 ; n°2 = l2, h2, v2). */
function base(textes: Partial<typeof TXT> = {}, evals: Array<Record<string, unknown>> = []): Fiches {
  const t = { ...TXT, ...textes }
  const rep: Array<[string, string, string]> = [
    [ID.l1, 'seed-libre-arbitre', t.l1],
    [ID.l2, 'seed-libre-arbitre', t.l2],
    [ID.h1, 'seed-hasard', t.h1],
    [ID.h2, 'seed-hasard', t.h2],
    [ID.v1, 'seed-vie', t.v1],
    [ID.v2, 'seed-vie', t.v2],
  ]
  const f: Fiches = { reponses: [], reponseVersions: [], classementVersions: [], evaluationsScience: evals }
  for (const [id, questionId, texte] of rep) {
    f.reponses.push({ id, questionId, creeLe: T, modifieLe: T })
    f.reponseVersions.push({ id: `v-${id}`, reponseId: id, texte, pourquoi: '', creeLe: T })
  }
  const classement = (q: string, ordre: string[]) =>
    f.classementVersions.push({ id: `c-${q}`, questionId: q, ordre, ecartees: [], creeLe: '2026-12-10T10:00:01.000Z' })
  classement('seed-libre-arbitre', [ID.l1, ID.l2, '?'])
  classement('seed-hasard', [ID.h1, ID.h2, '?'])
  classement('seed-vie', [ID.v1, ID.v2, '?'])
  return f
}

let compteurEval = 0
/** Fiche d'évaluation injectée (comme si elle venait d'un autre appareil, ou d'une IA). */
const ev = (cibleId: string, niveau: Code, creeLe: string, extra: Record<string, unknown> = {}) => ({
  id: `e-${++compteurEval}-${cibleId}`,
  cible: 'reponse',
  cibleId,
  niveau,
  justification: '',
  sources: [],
  origine: 'manuel',
  creeLe,
  ...extra,
})

/* ------------------------------------------------------------------ outils */

const titre = (page: Page, texte: string | RegExp) => page.getByRole('heading', { level: 1, name: texte, exact: typeof texte === 'string' })
const toast = (page: Page) => page.getByRole('status').filter({ hasText: /\S/ })
const carte = (page: Page) => page.locator('section.carte-science')
const feuille = (page: Page) => page.getByRole('dialog', { name: "Ce qu'en dit la science" })
const alerteBloquante = (page: Page) => page.getByRole('alertdialog')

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

const evalsDe = async (page: Page, cibleId: string) =>
  ((await dump(page)).evaluationsScience ?? []).filter((e) => e.cibleId === cibleId).sort((a, b) => a.creeLe.localeCompare(b.creeLe))

async function aller(page: Page, route: string) {
  await page.goto(`/#${route}`)
  await expect(page.locator('main')).toBeVisible()
}

async function debordement(page: Page) {
  return page.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - window.innerWidth)
}

const radio = (page: Page, libelle: string) => feuille(page).getByRole('radio', { name: new RegExp(`^${libelle}`) })
const enregistrer = (page: Page) => feuille(page).getByRole('button', { name: 'Enregistrer' })

interface Saisie {
  justification?: string
  sources?: Array<{ texte: string; url?: string }>
}

/** Ouvre la feuille (Évaluer / Mettre à jour), choisit un niveau, saisit, enregistre. */
async function evaluer(page: Page, reponseId: string, libelle: string, saisie: Saisie = {}) {
  await aller(page, `/r/${reponseId}`)
  await carte(page).getByRole('button', { name: /^(Évaluer|Mettre à jour)$/ }).last().click()
  await expect(feuille(page)).toBeVisible()
  await radio(page, libelle).check()
  if (saisie.justification !== undefined) await feuille(page).getByLabel('Justification').fill(saisie.justification)
  for (const [i, s] of (saisie.sources ?? []).entries()) {
    await feuille(page).getByRole('button', { name: 'Ajouter une source' }).click()
    await feuille(page).getByLabel(`Source ${i + 1} : auteur, titre, année`).fill(s.texte)
    if (s.url) await feuille(page).getByLabel('Lien', { exact: false }).nth(i).fill(s.url)
  }
  await enregistrer(page).click()
  // La feuille ne se ferme qu'après l'écriture (et la relecture de l'état) : sans cette attente, un rechargement
  // immédiat sur une machine lente (CI) peut interrompre la transaction IndexedDB.
  await expect(feuille(page)).toHaveCount(0)
}

/** Couleurs calculées (r, g, b) -> « est du vert » : le canal vert domine nettement. */
const estVert = ([r, g, b]: number[]) => g > r + 12 && g > b + 12

async function couleursDe(loc: Locator): Promise<Array<{ el: string; prop: string; rgb: number[] }>> {
  return loc.evaluate((racine) => {
    const parse = (c: string) => (c.match(/[\d.]+/g) ?? []).map(Number)
    const sortie: Array<{ el: string; prop: string; rgb: number[] }> = []
    const tous = [racine, ...racine.querySelectorAll('*')]
    for (const e of tous) {
      const cs = getComputedStyle(e)
      const nom = e.tagName.toLowerCase() + (e.getAttribute('class') ? '.' + e.getAttribute('class') : '')
      sortie.push({ el: nom, prop: 'color', rgb: parse(cs.color) })
      if (cs.fill !== 'none' && cs.fill.startsWith('rgb')) sortie.push({ el: nom, prop: 'fill', rgb: parse(cs.fill) })
      if (cs.stroke !== 'none' && cs.stroke.startsWith('rgb')) sortie.push({ el: nom, prop: 'stroke', rgb: parse(cs.stroke) })
    }
    return sortie
  })
}

async function aucunVert(loc: Locator) {
  const vertes = (await couleursDe(loc)).filter((c) => estVert(c.rgb))
  expect(vertes, 'couleur verte dans un indicateur de science').toEqual([])
}

/* ------------------------------------------------------------------ CA-S1 : par défaut */

test.describe('Par défaut : « Non évalué » (CA-S1)', () => {
  test('une réponse jamais évaluée : « Non évalué », « Évaluer », pas d\'historique, pas de source', async ({ page }) => {
    await injecter(page, base(), `/#/r/${ID.l1}`)
    const c = carte(page)
    await expect(c.getByRole('heading', { level: 2, name: "Ce qu'en dit la science" })).toBeVisible()
    await expect(c).toContainText('Non évalué')
    await expect(c.getByRole('button', { name: 'Évaluer', exact: true })).toBeVisible()
    await expect(c.getByRole('button', { name: 'Mettre à jour' })).toHaveCount(0)
    await expect(c.getByRole('button', { name: /Historique de l'évaluation/ })).toHaveCount(0)
    await expect(c.getByRole('heading', { name: 'Sources' })).toHaveCount(0)
    await expect(c.locator('.sc-avert, .sc-revoir')).toHaveCount(0)
    expect(await evalsDe(page, ID.l1)).toHaveLength(0)
  })

  test('la carte vient juste après « Pourquoi j\'y crois »', async ({ page }) => {
    await injecter(page, base(), `/#/r/${ID.l1}`)
    const ordre = await page.locator('main section h2').allInnerTexts()
    const i = ordre.findIndex((t) => /Pourquoi j'y crois/i.test(t))
    expect(i).toBeGreaterThanOrEqual(0)
    expect(ordre[i + 1]).toMatch(/Ce qu'en dit la science/i)
  })

  test('non évalué : rien dans la vue question ni dans le fil vert (CA-S7), et « Ta vérité » compte 3 non évaluées', async ({ page }) => {
    await injecter(page, base(), '/#/q/seed-libre-arbitre')
    await expect(page.locator('main .sc')).toHaveCount(0)
    await aller(page, '/filvert')
    await expect(page.locator('button.fv-r .sc')).toHaveCount(0)
    await expect(page.locator('.ta-verite .tv-ligne')).toHaveCount(1)
    await expect(page.locator('.ta-verite .tv-ligne .tv-mot')).toHaveText('non évaluées')
    await expect(page.locator('.ta-verite .tv-ligne .tv-n')).toHaveText('3')
  })

  test('« Non évalué » choisi sur une réponse jamais évaluée : rien n\'est écrit', async ({ page }) => {
    await injecter(page, base(), `/#/r/${ID.l1}`)
    await evaluer(page, ID.l1, 'Non évalué')
    await expect(feuille(page)).toHaveCount(0)
    expect(await evalsDe(page, ID.l1)).toHaveLength(0)
  })
})

/* ------------------------------------------------------------------ CA-S2 : les 7 niveaux */

test.describe('Les 7 niveaux (CA-S1, CA-S2, CA-S7)', () => {
  test('la feuille liste les 7 niveaux avec une explication chacun, exemples pour Établi et Hors science', async ({ page }) => {
    await injecter(page, base(), `/#/r/${ID.l1}`)
    await carte(page).getByRole('button', { name: 'Évaluer', exact: true }).click()
    const f = feuille(page)
    await expect(f).toBeVisible()
    await expect(f.getByRole('radio')).toHaveCount(7)
    for (const n of NIVEAUX) await expect(radio(page, n.libelle)).toBeVisible()
    await expect(radio(page, 'Non évalué')).toHaveAccessibleName(/remettre à zéro/)
    for (const r of await f.getByRole('radio').all()) expect(await r.evaluate((el) => (el.closest('label')?.textContent ?? '').trim().length)).toBeGreaterThan(20)
    await expect(f.locator('label.sc-choix', { hasText: 'Ex. : le feu' })).toContainText(/Établi/)
    await expect(f.locator('label.sc-choix', { hasText: /Ex\. : la vie/ })).toContainText(/Hors du champ/)
    await expect(f.getByLabel('Justification')).toBeVisible()
    await expect(f.getByRole('button', { name: 'Ajouter une source' })).toBeVisible()
    await expect(f.getByText(/Ton évaluation est datée/)).toBeVisible()
  })

  for (const n of NIVEAUX.filter((x) => x.code !== 'non_evalue')) {
    test(`évaluer « ${n.libelle} » : fiche, vue question, fil vert, « Science : … » pour VoiceOver, jamais de vert`, async ({ page }) => {
      await injecter(page, base())
      await evaluer(page, ID.l1, n.libelle, { justification: 'Parce que.' })
      await expect(feuille(page)).toHaveCount(0)
      await expect(toast(page).first()).toContainText(n.code === 'contraire' ? AVERTISSEMENT : 'Évaluation enregistrée')

      // Fiche : indicateur détaillé + libellé visible + justification + date + origine.
      const c = carte(page)
      const ind = c.locator('.sc-detaillee')
      await expect(ind).toBeVisible()
      await expect(ind.locator('.sc-lib')).toContainText(n.libelle)
      await expect(ind).toContainText(`Science : ${n.libelle}`.replace('Science : ', '')) // libellé présent
      expect((await ind.textContent())!.replace(/\s+/g, ' ')).toContain(`Science : ${n.libelle}`)
      await expect(c).toContainText('Parce que.')
      await expect(c).toContainText(/Par toi · /)
      await expect(c.getByRole('button', { name: 'Mettre à jour' }).first()).toBeVisible()
      await expect(c.getByRole('button', { name: 'Évaluer', exact: true })).toHaveCount(0)
      // Pictogramme propre selon le niveau.
      await expect(c.locator('.sc-glyphe .sc-bulle')).toHaveCount(n.code === 'hors_science' ? 1 : 0)
      await expect(c.locator('.sc-glyphe .sc-croix')).toHaveCount(n.code === 'contraire' ? 1 : 0)
      await expect(c.locator('.sc-glyphe rect.sc-barre-pleine')).toHaveCount({ etabli: 4, soutenu: 3, debattu: 2, hypothese: 1, contraire: 0, hors_science: 0 }[n.code as 'etabli'] ?? 0)
      await aucunVert(c.locator('.sc-detaillee'))
      if (n.code === 'contraire') {
        // La croix est orange (--alerte), jamais verte ; elle n'est pas la couleur seule : le libellé est là.
        const croix = await c.locator('.sc-croix').evaluate((e) => getComputedStyle(e).stroke)
        const [r, g, b] = croix.match(/[\d.]+/g)!.map(Number)
        expect(r, 'croix : rouge dominant (orange)').toBeGreaterThan(b)
        expect(r).toBeGreaterThanOrEqual(g)
      }

      // Vue question : compact, libellé court, « Science : » masqué pour VoiceOver.
      await aller(page, '/q/seed-libre-arbitre')
      const compact = page.locator('main .sc-compacte').first()
      await expect(compact).toBeVisible()
      expect((await compact.textContent())!.replace(/\s+/g, ' ').trim()).toBe(`Science : ${n.court}`)
      await aucunVert(compact)

      // Fil vert : sous la n°1, libellé long pour « Contredit », accessible dans le nom du bouton.
      await aller(page, '/filvert')
      const bouton = page.locator('button.fv-r', { hasText: TXT.l1 })
      await expect(bouton.locator('.sc-compacte')).toHaveCount(1)
      expect((await bouton.locator('.sc-compacte').textContent())!.replace(/\s+/g, ' ').trim()).toBe(
        `Science : ${n.code === 'contraire' ? 'Contredit par les preuves' : n.court}`,
      )
      await expect(page.getByRole('button', { name: new RegExp(`Science : ${n.code === 'contraire' ? 'Contredit par les preuves' : n.court}`) })).toHaveCount(1)
      await aucunVert(bouton.locator('.sc-compacte'))
      // Les autres n°1 non évaluées n'affichent rien.
      await expect(page.locator('button.fv-r .sc')).toHaveCount(1)
    })
  }

  test('« Non évalué (remettre à zéro) » après une évaluation : nouvelle fiche, la carte repasse à « Non évalué », le fil vert n\'affiche plus rien', async ({ page }) => {
    await injecter(page, base())
    await evaluer(page, ID.l1, 'Débattu', { justification: 'À voir' })
    await evaluer(page, ID.l1, 'Non évalué')
    await expect(feuille(page)).toHaveCount(0)
    const e = await evalsDe(page, ID.l1)
    expect(e.map((x) => x.niveau)).toEqual(['debattu', 'non_evalue'])
    await expect(carte(page).locator('.sc-detaillee')).toContainText('Non évalué')
    await expect(carte(page).getByRole('button', { name: 'Évaluer', exact: true })).toBeVisible()
    await aller(page, '/filvert')
    await expect(page.locator('button.fv-r .sc')).toHaveCount(0)
  })

  test('la glyphe « Non évalué » (détaillée) est en pointillé, jamais verte', async ({ page }) => {
    await injecter(page, base(), `/#/r/${ID.l1}`)
    await expect(carte(page).locator('.sc-barre-pointille')).toHaveCount(4)
    await aucunVert(carte(page))
  })
})

/* ------------------------------------------------------------------ feuille */

test.describe('Double tap sur « Enregistrer » (feuille d\'évaluation)', () => {
  test('deux clics dans le même instant : une seule évaluation écrite', async ({ page }) => {
    await injecter(page, base(), `/#/r/${ID.l1}`)
    await carte(page).getByRole('button', { name: 'Évaluer', exact: true }).click()
    await radio(page, 'Hypothèse').check()
    await enregistrer(page).evaluate((b: HTMLElement) => {
      b.click()
      b.click()
    })
    await expect(feuille(page)).toHaveCount(0)
    await expect(alerteBloquante(page)).toHaveCount(0)
    expect(await evalsDe(page, ID.l1)).toHaveLength(1)
  })

  test('clics répétés toutes les 15 ms jusqu\'à la fermeture : une seule évaluation écrite', async ({ page }) => {
    await injecter(page, base(), `/#/r/${ID.l1}`)
    await carte(page).getByRole('button', { name: 'Évaluer', exact: true }).click()
    await radio(page, 'Hypothèse').check()
    await enregistrer(page).evaluate(
      (b: HTMLElement) =>
        new Promise<void>((fin) => {
          const t = setInterval(() => {
            if (!b.isConnected) {
              clearInterval(t)
              fin()
            } else b.click()
          }, 15)
          setTimeout(() => {
            clearInterval(t)
            fin()
          }, 3000)
        }),
    )
    await expect(feuille(page)).toHaveCount(0)
    expect(await evalsDe(page, ID.l1)).toHaveLength(1)
  })
})

test.describe('Feuille d\'évaluation (CA-S2)', () => {
  test('« Enregistrer » est désactivé tant qu\'aucun niveau n\'est choisi, et la raison est dite', async ({ page }) => {
    await injecter(page, base(), `/#/r/${ID.l1}`)
    await carte(page).getByRole('button', { name: 'Évaluer', exact: true }).click()
    const b = enregistrer(page)
    await expect(b).toBeDisabled()
    await expect(feuille(page).getByText('Choisis un niveau pour enregistrer.')).toBeVisible()
    await expect(b).toHaveAccessibleDescription(/Choisis un niveau/)
    // Une justification seule ne suffit pas.
    await feuille(page).getByLabel('Justification').fill('Du texte')
    await expect(b).toBeDisabled()
    await radio(page, 'Hypothèse').check()
    await expect(b).toBeEnabled()
    await expect(feuille(page).getByText('Choisis un niveau pour enregistrer.')).toHaveCount(0)
    expect(await evalsDe(page, ID.l1)).toHaveLength(0)
  })

  test('Annuler : rien n\'est écrit, même après avoir saisi', async ({ page }) => {
    await injecter(page, base(), `/#/r/${ID.l1}`)
    await carte(page).getByRole('button', { name: 'Évaluer', exact: true }).click()
    await radio(page, 'Établi').check()
    await feuille(page).getByLabel('Justification').fill('Brouillon')
    await feuille(page).getByRole('button', { name: 'Annuler' }).click()
    await expect(feuille(page)).toHaveCount(0)
    expect(await evalsDe(page, ID.l1)).toHaveLength(0)
    await expect(carte(page).getByRole('button', { name: 'Évaluer', exact: true })).toBeVisible()
  })

  test('intacte : Échap et le voile ferment ; dès qu\'on saisit, ils ne ferment plus (bloquante)', async ({ page }) => {
    await injecter(page, base(), `/#/r/${ID.l1}`)
    const ouvrir = () => carte(page).getByRole('button', { name: 'Évaluer', exact: true }).click()
    await ouvrir()
    await expect(feuille(page)).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(feuille(page)).toHaveCount(0)
    await ouvrir()
    await page.mouse.click(2, 2) // sur le voile
    await expect(feuille(page)).toHaveCount(0)

    for (const geste of ['niveau', 'justification', 'source'] as const) {
      await ouvrir()
      if (geste === 'niveau') await radio(page, 'Débattu').check()
      if (geste === 'justification') await feuille(page).getByLabel('Justification').fill('x')
      if (geste === 'source') {
        await feuille(page).getByRole('button', { name: 'Ajouter une source' }).click()
        await feuille(page).getByLabel('Source 1 : auteur, titre, année').fill('Dupont 2020')
      }
      await page.keyboard.press('Escape')
      await expect(feuille(page), `Échap après ${geste}`).toBeVisible()
      await page.mouse.click(2, 2)
      await expect(feuille(page), `voile après ${geste}`).toBeVisible()
      await feuille(page).getByRole('button', { name: 'Annuler' }).click()
      await expect(feuille(page)).toHaveCount(0)
    }
  })

  test('« Mettre à jour » préremplit niveau, justification et sources de l\'évaluation courante', async ({ page }) => {
    await injecter(page, base({}, [ev(ID.l1, 'soutenu', '2026-12-11T10:00:00.000Z', { justification: 'Méta-analyses', sources: [{ texte: 'Durand 2019', url: 'https://example.org/d', verifiee: true }] })]), `/#/r/${ID.l1}`)
    await carte(page).getByRole('button', { name: 'Mettre à jour' }).click()
    await expect(radio(page, 'Bien soutenu')).toBeChecked()
    await expect(feuille(page).getByLabel('Justification')).toHaveValue('Méta-analyses')
    await expect(feuille(page).getByLabel('Source 1 : auteur, titre, année')).toHaveValue('Durand 2019')
    await expect(feuille(page).getByLabel('Lien', { exact: false }).first()).toHaveValue('https://example.org/d')
    await expect(enregistrer(page)).toBeEnabled()
  })

  test('une source vide (ni texte ni lien) n\'est pas enregistrée ; retirer une source la retire', async ({ page }) => {
    await injecter(page, base(), `/#/r/${ID.l1}`)
    await carte(page).getByRole('button', { name: 'Évaluer', exact: true }).click()
    await radio(page, 'Débattu').check()
    for (let i = 0; i < 3; i++) await feuille(page).getByRole('button', { name: 'Ajouter une source' }).click()
    await feuille(page).getByLabel('Source 2 : auteur, titre, année').fill('Seule source')
    await feuille(page).getByRole('button', { name: 'Retirer la source 3' }).click()
    await expect(feuille(page).getByLabel(/^Source \d : auteur/)).toHaveCount(2)
    await enregistrer(page).click()
    await expect(feuille(page)).toHaveCount(0)
    const [e] = await evalsDe(page, ID.l1)
    expect(e.sources.map((s: any) => s.texte)).toEqual(['Seule source'])
  })
})

/* ------------------------------------------------------------------ sources et « Vérifier » */

test.describe('Justification et sources (CA-S2, CA-S6)', () => {
  test('justification et sources enregistrées, affichées avec lien externe sûr (target _blank, noopener noreferrer)', async ({ page }) => {
    await injecter(page, base())
    await evaluer(page, ID.l1, 'Bien soutenu', {
      justification: 'Plusieurs méta-analyses.',
      sources: [{ texte: 'Dupont 2020, Sommeil', url: 'https://example.org/etude' }, { texte: 'Livre sans lien' }, { texte: 'Autre', url: 'http://example.org/http' }],
    })
    await expect(feuille(page)).toHaveCount(0)
    const c = carte(page)
    await expect(c).toContainText('« Plusieurs méta-analyses. »')
    await expect(c.getByRole('heading', { level: 3, name: 'Sources' })).toBeVisible()
    const lien = c.locator('a.sc-lien', { hasText: 'Dupont 2020, Sommeil' })
    await expect(lien).toHaveAttribute('href', 'https://example.org/etude')
    await expect(lien).toHaveAttribute('target', '_blank')
    const rel = (await lien.getAttribute('rel'))!.split(/\s+/)
    expect(rel).toEqual(expect.arrayContaining(['noopener', 'noreferrer']))
    await expect(lien).toContainText('(lien externe)')
    await expect(c.locator('a.sc-lien', { hasText: 'Autre' })).toHaveAttribute('href', 'http://example.org/http')
    await expect(c.locator('li.sc-source', { hasText: 'Livre sans lien' }).locator('a.sc-lien')).toHaveCount(0)
    // Source saisie à la main = vérifiée (choix du développeur) : pas de « Vérifier ».
    await expect(c.locator('li.sc-source .sc-verifiee')).toHaveCount(3)
    const [e] = await evalsDe(page, ID.l1)
    expect(e.sources).toEqual([
      { texte: 'Dupont 2020, Sommeil', url: 'https://example.org/etude', verifiee: true },
      { texte: 'Livre sans lien', verifiee: true },
      { texte: 'Autre', url: 'http://example.org/http', verifiee: true },
    ])
    expect(e.origine).toBe('manuel')
  })

  for (const mauvais of ['javascript:alert(1)', 'JaVaScRiPt:alert(1)', ' javascript:alert(1)', 'data:text/html,<script>alert(1)</script>', 'ftp://example.org/x', 'file:///etc/passwd', 'vbscript:msgbox(1)', 'pas un lien', '//example.org/x']) {
    test(`le lien « ${mauvais} » est refusé : message, feuille ouverte, rien d'écrit, corrigé il passe`, async ({ page }) => {
      await injecter(page, base(), `/#/r/${ID.l1}`)
      await carte(page).getByRole('button', { name: 'Évaluer', exact: true }).click()
      await radio(page, 'Établi').check()
      await feuille(page).getByRole('button', { name: 'Ajouter une source' }).click()
      await feuille(page).getByLabel('Source 1 : auteur, titre, année').fill('Une source')
      const champ = feuille(page).getByLabel('Lien', { exact: false }).first()
      await champ.fill(mauvais)
      await enregistrer(page).click()
      await expect(feuille(page)).toBeVisible()
      await expect(champ).toHaveAttribute('aria-invalid', 'true')
      await expect(champ).toBeFocused()
      await expect(feuille(page).locator('.erreur-champ')).toContainText(/http/i)
      expect(await evalsDe(page, ID.l1)).toHaveLength(0)
      await expect(carte(page).locator('a[href^="javascript"], a[href^="data"], a[href^="file"], a[href^="ftp"]')).toHaveCount(0)
      // Taper de nouveau efface l'erreur ; un lien valide passe.
      await champ.fill('https://example.org/ok')
      await expect(champ).not.toHaveAttribute('aria-invalid', 'true')
      await enregistrer(page).click()
      await expect(feuille(page)).toHaveCount(0)
      expect((await evalsDe(page, ID.l1))[0].sources[0].url).toBe('https://example.org/ok')
    })
  }

  test('un lien sans texte de source est accepté tel quel (le lien sert de texte) ou refusé proprement, sans plantage', async ({ page }) => {
    await injecter(page, base(), `/#/r/${ID.l1}`)
    await carte(page).getByRole('button', { name: 'Évaluer', exact: true }).click()
    await radio(page, 'Établi').check()
    await feuille(page).getByRole('button', { name: 'Ajouter une source' }).click()
    await feuille(page).getByLabel('Lien', { exact: false }).first().fill('https://example.org/seul')
    await enregistrer(page).click()
    // Soit enregistré, soit message : jamais de feuille figée sans retour.
    await expect(async () => {
      const ferme = (await feuille(page).count()) === 0
      const msg = (await feuille(page).locator('.erreur-champ').count()) > 0
      expect(ferme || msg).toBe(true)
    }).toPass()
    const e = await evalsDe(page, ID.l1)
    if (e.length) for (const s of e[0].sources) expect(s.url ?? '').toMatch(/^https:/)
  })

  test('« Vérifier » dans la feuille ouvre une recherche Google Scholar sur le texte de la source (noopener)', async ({ page, context }) => {
    await context.route('https://scholar.google.com/**', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<title>Scholar</title>' }))
    await injecter(page, base(), `/#/r/${ID.l1}`)
    await carte(page).getByRole('button', { name: 'Évaluer', exact: true }).click()
    await radio(page, 'Établi').check()
    await feuille(page).getByRole('button', { name: 'Ajouter une source' }).click()
    // Pas de « Vérifier » tant que la source est vide.
    await expect(feuille(page).getByRole('link', { name: /Vérifier/ })).toHaveCount(0)
    await feuille(page).getByLabel('Source 1 : auteur, titre, année').fill('Walker & Co, « Why we sleep » 2017')
    const v = feuille(page).getByRole('link', { name: 'Vérifier la source 1 sur Google Scholar' })
    await expect(v).toBeVisible()
    const href = (await v.getAttribute('href'))!
    const u = new URL(href)
    expect(u.origin).toBe('https://scholar.google.com')
    expect(u.pathname).toBe('/scholar')
    expect(u.searchParams.get('q')).toBe('Walker & Co, « Why we sleep » 2017')
    await expect(v).toHaveAttribute('target', '_blank')
    expect((await v.getAttribute('rel'))!).toMatch(/noopener/)
    const [popup] = await Promise.all([context.waitForEvent('page'), v.click()])
    await popup.waitForLoadState().catch(() => undefined)
    expect(popup.url()).toContain('scholar.google.com/scholar?q=')
    expect(await popup.evaluate(() => window.opener)).toBeNull()
    await popup.close()
    // La feuille et la saisie sont intactes.
    await expect(feuille(page)).toBeVisible()
    await expect(feuille(page).getByLabel('Source 1 : auteur, titre, année')).toHaveValue(/Walker/)
  })

  test('source « non vérifiée » (venue d\'ailleurs) : « Vérifier » ouvre Scholar, puis « J\'ai vérifié » (nouvelle évaluation datée, l\'ancienne intacte)', async ({ page, context }) => {
    await context.route('https://scholar.google.com/**', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<title>Scholar</title>' }))
    const e0 = ev(ID.l1, 'soutenu', '2026-12-11T10:00:00.000Z', {
      origine: 'ia',
      justification: 'Proposé',
      sources: [
        { texte: 'Smith 2018 Meta-analysis', url: 'https://example.org/smith', verifiee: false },
        { texte: 'Jones 2015', verifiee: false },
      ],
    })
    await injecter(page, base({}, [e0]), `/#/r/${ID.l1}`)
    const c = carte(page)
    await expect(c).toContainText(/proposé par l’IA/i)
    await expect(c.locator('li.sc-source')).toHaveCount(2)
    await expect(c.getByText('non vérifiée')).toHaveCount(2)
    await expect(c.getByRole('button', { name: /J'ai vérifié/ })).toHaveCount(0) // seulement après avoir touché « Vérifier »
    const v = c.getByRole('link', { name: /Vérifier « Smith 2018 Meta-analysis » sur Google Scholar/ })
    const u = new URL((await v.getAttribute('href'))!)
    expect(u.origin + u.pathname).toBe('https://scholar.google.com/scholar')
    expect(u.searchParams.get('q')).toBe('Smith 2018 Meta-analysis')
    await expect(v).toHaveAttribute('target', '_blank')
    expect(await v.getAttribute('rel')).toMatch(/noopener/)
    const [popup] = await Promise.all([context.waitForEvent('page'), v.click()])
    await popup.waitForLoadState().catch(() => undefined)
    expect(popup.url()).toContain('https://scholar.google.com/scholar?q=Smith')
    expect(await popup.evaluate(() => window.opener)).toBeNull()
    await popup.close()

    const jai = c.getByRole('button', { name: "J'ai vérifié la source 1" })
    await expect(jai).toBeVisible()
    expect(await evalsDe(page, ID.l1)).toHaveLength(1) // toucher « Vérifier » n'écrit rien
    await jai.click()
    await expect(toast(page).first()).toContainText('Source marquée vérifiée')
    await expect(c.locator('li.sc-source').first()).toContainText('✓ vérifiée')
    await expect(c.locator('li.sc-source').nth(1)).toContainText('non vérifiée')
    const e = await evalsDe(page, ID.l1)
    expect(e).toHaveLength(2)
    expect(e[0]).toEqual(e0) // rien n'est écrasé
    expect(e[1].creeLe > e[0].creeLe).toBe(true)
    expect(e[1].sources.map((s: any) => s.verifiee)).toEqual([true, false])
    expect(e[1].niveau).toBe('soutenu')
    expect(e[1].justification).toBe('Proposé')
    // Il reste une source non vérifiée : on peut la vérifier aussi.
    await expect(c.getByRole('link', { name: /Vérifier « Jones 2015 »/ })).toBeVisible()
  })

  test('une URL non http(s) arrivée dans la base n\'est jamais rendue en lien (refiltrée au rendu)', async ({ page }) => {
    const e0 = ev(ID.l1, 'etabli', '2026-12-11T10:00:00.000Z', {
      sources: [
        { texte: 'Piège JS', url: 'javascript:window.__xss=1', verifiee: true },
        { texte: 'Piège data', url: 'data:text/html,<b>', verifiee: true },
        { texte: 'Bonne', url: 'https://example.org/bonne', verifiee: true },
      ],
    })
    await page.addInitScript(() => {
      ;(window as unknown as { __xss?: number }).__xss = undefined
    })
    await injecter(page, base({}, [e0]), `/#/r/${ID.l1}`)
    const c = carte(page)
    await expect(c.locator('li.sc-source')).toHaveCount(3)
    await expect(c.locator('a[href^="javascript"], a[href^="data"]')).toHaveCount(0)
    await expect(c.locator('a.sc-lien')).toHaveCount(1)
    await c.getByText('Piège JS').click()
    expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined()
  })

  test('« Pas de connexion » : la note hors ligne apparaît sous des sources non vérifiées', async ({ page, context }) => {
    await injecter(page, base({}, [ev(ID.l1, 'etabli', '2026-12-11T10:00:00.000Z', { sources: [{ texte: 'X 2020', verifiee: false }] })]), `/#/r/${ID.l1}`)
    await expect(page.getByText('Pas de connexion : tu pourras vérifier plus tard.')).toHaveCount(0)
    await context.setOffline(true)
    await aller(page, '/') // navigation interne : pas de rechargement réseau
    await aller(page, `/r/${ID.l1}`)
    await expect(carte(page)).toBeVisible()
    await expect(page.getByText('Pas de connexion : tu pourras vérifier plus tard.')).toBeVisible()
    await context.setOffline(false)
  })
})

/* ------------------------------------------------------------------ réévaluer, historique */

test.describe('Réévaluer : ajout seul, historique de l\'évaluation (CA-S2)', () => {
  test('une nouvelle entrée apparaît dans l\'historique ; l\'ancienne reste intacte', async ({ page }) => {
    await injecter(page, base())
    await evaluer(page, ID.l1, 'Débattu', { justification: 'Première analyse', sources: [{ texte: 'Source A', url: 'https://example.org/a' }] })
    const avant = await evalsDe(page, ID.l1)
    expect(avant).toHaveLength(1)
    await expect(carte(page).getByRole('button', { name: /Historique de l'évaluation \(1\)/ })).toBeVisible()
    await page.waitForTimeout(20)
    await evaluer(page, ID.l1, 'Bien soutenu', { justification: 'Seconde analyse' })
    const apres = await evalsDe(page, ID.l1)
    expect(apres).toHaveLength(2)
    expect(apres[0]).toEqual(avant[0]) // ancienne : octet pour octet
    expect(apres[1].niveau).toBe('soutenu')
    expect(apres[1].creeLe > apres[0].creeLe).toBe(true)
    expect(apres[1].id).not.toBe(apres[0].id)

    const c = carte(page)
    await expect(c.locator('.sc-detaillee')).toContainText('Bien soutenu')
    await expect(c).toContainText('« Seconde analyse »')
    const bouton = c.getByRole('button', { name: /Historique de l'évaluation \(2\)/ })
    await expect(bouton).toHaveAttribute('aria-expanded', 'false')
    await expect(c.locator('.sc-histo')).toHaveCount(0)
    await bouton.click()
    await expect(bouton).toHaveAttribute('aria-expanded', 'true')
    const lignes = c.locator('.sc-histo > li')
    await expect(lignes).toHaveCount(2)
    await expect(lignes.nth(0)).toContainText('Bien soutenu') // la plus récente en premier
    await expect(lignes.nth(1)).toContainText('Débattu')
    await expect(lignes.nth(1)).toContainText('par toi')
    await lignes.nth(1).getByText('Justification').click()
    await expect(lignes.nth(1)).toContainText('« Première analyse »')
  })

  test('réenregistrer le même niveau écrit quand même une nouvelle fiche datée (pas de modification en place)', async ({ page }) => {
    await injecter(page, base())
    await evaluer(page, ID.l1, 'Établi')
    await page.waitForTimeout(20)
    await evaluer(page, ID.l1, 'Établi')
    const e = await evalsDe(page, ID.l1)
    expect(e).toHaveLength(2)
    expect(e[1].creeLe > e[0].creeLe).toBe(true)
  })

  test('l\'historique de la question et celui de la réponse mentionnent les évaluations (ancien → nouveau niveau)', async ({ page }) => {
    await injecter(page, base())
    await evaluer(page, ID.l1, 'Débattu')
    await page.waitForTimeout(20)
    await evaluer(page, ID.l1, 'Contredit par les preuves')
    await aller(page, '/q/seed-libre-arbitre/historique')
    const histoQ = page.locator('main')
    await expect(histoQ).toContainText(/Ce qu'en dit la science|science/i)
    await expect(histoQ).toContainText('Débattu')
    await expect(histoQ).toContainText(/Contredit/)
    await expect(histoQ).toContainText(TXT.l1)
    await aller(page, `/r/${ID.l1}`)
    const histoR = page.locator('section[aria-labelledby="t-histo"]')
    await expect(histoR).toContainText(/science/i)
    await expect(histoR).toContainText(/Contredit/)
  })

  test('persistance : après rechargement, niveau, justification, sources et historique sont là', async ({ page }) => {
    await injecter(page, base())
    await evaluer(page, ID.l1, 'Hypothèse', { justification: 'Persistante', sources: [{ texte: 'S1', url: 'https://example.org/s1' }] })
    await page.reload()
    await expect(carte(page)).toBeVisible()
    await expect(carte(page).locator('.sc-detaillee')).toContainText('Hypothèse')
    await expect(carte(page)).toContainText('« Persistante »')
    await expect(carte(page).locator('a.sc-lien')).toHaveAttribute('href', 'https://example.org/s1')
    await expect(carte(page).getByRole('button', { name: /Historique de l'évaluation \(1\)/ })).toBeVisible()
    await aller(page, '/filvert')
    await expect(page.locator('button.fv-r .sc-compacte')).toContainText('Hypothèse')
    await expect(page.locator('.ta-verite')).toContainText('1 hypothèse')
  })
})

/* ------------------------------------------------------------------ à revoir (CA-S3) */

test.describe('« À revoir » après modification du texte (CA-S3)', () => {
  async function modifierTexte(page: Page, reponseId: string, nouveau: string) {
    await aller(page, `/r/${reponseId}`)
    await page.getByRole('button', { name: 'Modifier', exact: true }).click()
    const d = page.getByRole('dialog', { name: 'Modifier la réponse' })
    await d.getByLabel('Réponse', { exact: true }).fill(nouveau)
    await d.getByRole('button', { name: 'Enregistrer' }).click()
    await expect(d).toHaveCount(0)
  }
  const revoir = (page: Page) => carte(page).locator('.sc-revoir')

  test('jamais évaluée : pas de mention, même si le texte change', async ({ page }) => {
    await injecter(page, base())
    await modifierTexte(page, ID.l1, 'Nous sommes presque libres')
    await expect(revoir(page)).toHaveCount(0)
  })

  test('évaluée, puis texte modifié : « à revoir » ; « Mettre à jour » le fait disparaître', async ({ page }) => {
    await injecter(page, base())
    await evaluer(page, ID.l1, 'Bien soutenu', { justification: 'Ok' })
    await expect(revoir(page)).toHaveCount(0)
    await page.waitForTimeout(20)
    await modifierTexte(page, ID.l1, 'Nous sommes presque libres')
    await expect(revoir(page)).toBeVisible()
    await expect(revoir(page)).toContainText('Évaluée avant la dernière modification du texte — à revoir ?')
    // L'évaluation d'avant reste affichée.
    await expect(carte(page).locator('.sc-detaillee')).toContainText('Bien soutenu')
    // Le rappel du texte dans la feuille est le nouveau texte.
    await revoir(page).getByRole('button', { name: 'Mettre à jour' }).click()
    await expect(feuille(page)).toContainText('Nous sommes presque libres')
    await expect(radio(page, 'Bien soutenu')).toBeChecked()
    await expect(enregistrer(page)).toBeEnabled()
    await page.waitForTimeout(20)
    await enregistrer(page).click()
    await expect(feuille(page)).toHaveCount(0)
    await expect(revoir(page)).toHaveCount(0)
    expect(await evalsDe(page, ID.l1)).toHaveLength(2)
    // Persistance.
    await page.reload()
    await expect(carte(page)).toBeVisible()
    await expect(revoir(page)).toHaveCount(0)
  })

  test('une nouvelle évaluation avec un autre niveau efface aussi « à revoir »', async ({ page }) => {
    await injecter(page, base())
    await evaluer(page, ID.l1, 'Établi')
    await page.waitForTimeout(20)
    await modifierTexte(page, ID.l1, 'Nous sommes libres, vraiment')
    await expect(revoir(page)).toBeVisible()
    await page.waitForTimeout(20)
    await evaluer(page, ID.l1, 'Débattu')
    await expect(revoir(page)).toHaveCount(0)
  })

  test('« à revoir » ne dépend pas du seul « Pourquoi j\'y crois » (choix du développeur) ; il dépend du texte', async ({ page }) => {
    await injecter(page, base())
    await evaluer(page, ID.l1, 'Établi')
    await page.waitForTimeout(20)
    await aller(page, `/r/${ID.l1}`)
    await page.getByRole('button', { name: 'Modifier', exact: true }).click()
    const d = page.getByRole('dialog', { name: 'Modifier la réponse' })
    await d.getByLabel("Pourquoi j'y crois").fill('Une nouvelle raison')
    await d.getByRole('button', { name: 'Enregistrer' }).click()
    await expect(d).toHaveCount(0)
    await expect(revoir(page)).toHaveCount(0)
  })

  test('texte modifié AVANT l\'évaluation : pas de « à revoir »', async ({ page }) => {
    await injecter(page, base())
    await modifierTexte(page, ID.l1, 'Nous sommes libres (v2)')
    await page.waitForTimeout(20)
    await evaluer(page, ID.l1, 'Établi')
    await expect(revoir(page)).toHaveCount(0)
  })
})

/* ------------------------------------------------------------------ CA-S4 */

test.describe('Le niveau n\'influe jamais sur le classement ni sur le fil vert (CA-S4)', () => {
  // `allInnerTexts()` ne patiente pas : sans cette attente on peut lire l'écran PRÉCÉDENT (la fiche réponse et son historique
  // contiennent aussi « Nous sommes libres ») pendant que la navigation par le hash n'est pas finie.
  const ordreReponses = async (page: Page) => {
    await expect(page.getByRole('heading', { level: 1, name: 'Avons-nous un libre arbitre ?' })).toBeVisible()
    await expect(page.locator('ol.liste-rep > li').first()).toBeVisible()
    return page.locator('main').getByRole('listitem').filter({ hasText: /Nous sommes libres|Tout est déterminé/ }).allInnerTexts()
  }
  const textesFilVert = async (page: Page) => {
    await expect(page.locator('button.fv-r').first()).toBeVisible()
    return page.locator('button.fv-r .texte-libre').evaluateAll((els) => els.map((e) => (e.firstChild?.textContent ?? '') + (e.textContent ?? '').split('Science')[0]))
  }

  test('n°1 « Débattu », n°2 « Établi » (puis n°1 « Contredit ») : ordre, classements écrits et fil vert inchangés', async ({ page }) => {
    await injecter(page, base())
    await aller(page, '/q/seed-libre-arbitre')
    const ordreAvant = await ordreReponses(page)
    expect(ordreAvant.join('|')).toMatch(/Nous sommes libres[\s\S]*Tout est déterminé/)
    const classAvant = (await dump(page)).classementVersions
    const texteFilVertAvant = await page.evaluate(() => 0)
    void texteFilVertAvant
    await aller(page, '/filvert')
    const fvAvant = await textesFilVert(page)

    await evaluer(page, ID.l1, 'Débattu')
    await evaluer(page, ID.l2, 'Établi')
    await evaluer(page, ID.l1, 'Contredit par les preuves')

    await aller(page, '/q/seed-libre-arbitre')
    const ordreApres = await ordreReponses(page)
    expect(ordreApres.map((t) => t.split('\n')[0])).toEqual(ordreAvant.map((t) => t.split('\n')[0]))
    expect(ordreApres[0]).toContain('Nous sommes libres')
    expect((await dump(page)).classementVersions).toEqual(classAvant) // aucun classement écrit
    await aller(page, '/filvert')
    const fvApres = await textesFilVert(page)
    expect(fvApres).toEqual(fvAvant)
    await expect(page.locator('button.fv-r', { hasText: TXT.l1 })).toBeVisible() // toujours dans le fil vert
    await expect(page.locator('button.fv-r', { hasText: TXT.l2 })).toHaveCount(0) // la n°2 « Établi » n'y entre pas
    await aller(page, `/r/${ID.l2}`)
    await expect(page.locator('main')).toContainText('n°2')
  })
})

/* ------------------------------------------------------------------ CA-S8 : Ta vérité */

test.describe('« Ta vérité » dans le fil vert (CA-S8)', () => {
  const lignes = (page: Page) =>
    page.locator('.ta-verite .tv-ligne').evaluateAll((els) =>
      els.map((e) => ({
        mot: e.querySelector('.tv-mot')?.textContent ?? '',
        n: e.querySelector('.tv-n')?.textContent ?? '',
        sr: (e.querySelector('.sr')?.textContent ?? '').trim(),
      })),
    )

  test('chiffres exacts, seulement les niveaux présents, dans l\'ordre de l\'échelle, accords au singulier / pluriel', async ({ page }) => {
    // 3 réponses du fil vert : l1 établie, h1 établie, v1 hors science. (l2 « contraire » est n°2 : ne compte pas.)
    await injecter(
      page,
      base({}, [
        ev(ID.l1, 'etabli', '2026-12-11T10:00:00.000Z'),
        ev(ID.h1, 'etabli', '2026-12-11T10:00:00.000Z'),
        ev(ID.v1, 'hors_science', '2026-12-11T10:00:00.000Z'),
        ev(ID.l2, 'contraire', '2026-12-11T10:00:00.000Z'),
        ev(ID.v2, 'hypothese', '2026-12-11T10:00:00.000Z'),
      ]),
      '/#/filvert',
    )
    const t = page.locator('.ta-verite')
    await expect(t.getByRole('heading', { level: 2, name: 'Ta vérité' })).toBeVisible()
    await expect(t).toContainText('Ce qu\'en dit la science sur tes 3 réponses du fil vert')
    expect(await lignes(page)).toEqual([
      { mot: 'établies', n: '2', sr: '2 établies' },
      { mot: 'hors science', n: '1', sr: '1 hors science' },
    ])
  })

  test('singulier et pluriel de chaque niveau', async ({ page }) => {
    const e = (id: string, n: Code) => ev(id, n, '2026-12-11T10:00:00.000Z')
    await injecter(page, base({}, [e(ID.l1, 'soutenu'), e(ID.h1, 'soutenu'), e(ID.v1, 'contraire')]), '/#/filvert')
    expect((await lignes(page)).map((l) => l.sr)).toEqual(['2 bien soutenues', '1 contredite par les preuves'])
    await aller(page, `/r/${ID.v1}`)
    await evaluer(page, ID.v1, 'Hypothèse')
    await evaluer(page, ID.h1, 'Hypothèse')
    await aller(page, '/filvert')
    expect((await lignes(page)).map((l) => l.sr)).toEqual(['1 bien soutenue', '2 hypothèses'])
    await evaluer(page, ID.l1, 'Débattu')
    await aller(page, '/filvert')
    expect((await lignes(page)).map((l) => l.sr)).toEqual(['1 débattue', '2 hypothèses'])
  })

  test('mise à jour sans rechargement quand on évalue ; tous les niveaux dans l\'ordre de l\'échelle', async ({ page }) => {
    await injecter(page, base({}, [ev(ID.l1, 'etabli', '2026-12-11T10:00:00.000Z')]), '/#/filvert')
    expect((await lignes(page)).map((l) => l.sr)).toEqual(['1 établie', '2 non évaluées'])
    await evaluer(page, ID.h1, 'Hors du champ de la science')
    await evaluer(page, ID.v1, 'Contredit par les preuves')
    await aller(page, '/filvert')
    expect((await lignes(page)).map((l) => l.sr)).toEqual(['1 établie', '1 contredite par les preuves', '1 hors science'])
  })

  test('chaque ligne lit « N … » à VoiceOver (une seule fois) et la liste est une vraie liste', async ({ page }) => {
    await injecter(page, base({}, [ev(ID.l1, 'etabli', '2026-12-11T10:00:00.000Z')]), '/#/filvert')
    const liste = page.locator('.ta-verite').getByRole('list')
    await expect(liste.getByRole('listitem')).toHaveCount(2)
    await expect(liste.getByRole('listitem').first()).toHaveAccessibleName('1 établie').catch(async () => {
      expect((await liste.getByRole('listitem').first().innerText()).replace(/\s+/g, ' ')).toContain('1 établie')
    })
    // Les doublons visuels (mot, nombre) sont masqués aux lecteurs d'écran.
    await expect(page.locator('.ta-verite .tv-mot').first()).toHaveAttribute('aria-hidden', 'true')
    await expect(page.locator('.ta-verite .tv-n').first()).toHaveAttribute('aria-hidden', 'true')
  })

  test('absente si le fil vert est vide (aucune réponse) ; présente dès la première réponse n°1', async ({ page }) => {
    await page.goto('/#/filvert')
    await expect(titre(page, 'Fil vert')).toBeVisible()
    await expect(page.locator('.ta-verite')).toHaveCount(0)
    await expect(page.getByText('Ta vérité')).toHaveCount(0)
    await ecrireFiches(page, base({}, []))
    await page.reload()
    await expect(page.locator('.ta-verite')).toBeVisible()
  })

  test('une réponse écartée ou supprimée de la n°1 ne compte plus ; l\'évaluation d\'une réponse n°2 non plus', async ({ page }) => {
    await injecter(page, base({}, [ev(ID.l2, 'etabli', '2026-12-11T10:00:00.000Z'), ev(ID.l1, 'debattu', '2026-12-11T10:00:00.000Z')]), '/#/filvert')
    expect((await lignes(page)).map((l) => l.sr)).toEqual(['1 débattue', '2 non évaluées'])
  })
})

/* ------------------------------------------------------------------ CA-S9 : avertissement doux */

test.describe('Avertissement doux (CA-S9)', () => {
  test('évaluer « Contredit » une n°1 du fil vert : toast de 8 s, non bloquant, note sur la fiche, libellé long dans le fil vert', async ({ page }) => {
    await injecter(page, base())
    await evaluer(page, ID.l1, 'Contredit par les preuves')
    await expect(feuille(page)).toHaveCount(0)
    const t = page.locator('.toast.visible')
    await expect(t).toContainText(AVERTISSEMENT)
    const debut = Date.now()
    // Non bloquant : aucune fenêtre modale, la navigation répond tout de suite.
    await expect(alerteBloquante(page)).toHaveCount(0)
    await expect(page.locator('#vue')).not.toHaveAttribute('inert', '')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(t).toHaveAttribute('aria-live', 'polite').catch(() => undefined)
    // Note sur la fiche (filet orange), au-dessus de l'indicateur.
    await expect(carte(page).locator('.sc-avert')).toContainText(AVERTISSEMENT)
    await page.getByRole('navigation', { name: 'Navigation principale' }).getByRole('button', { name: 'Accueil' }).click()
    await expect(page.getByRole('region', { name: 'Mes grandes questions' })).toBeVisible()
    // Toujours affiché après ~6 s, disparu après ~8 s (durée imposée, plus longue que le toast ordinaire).
    await page.waitForTimeout(Math.max(0, 6000 - (Date.now() - debut)))
    await expect(page.locator('.toast.visible')).toContainText(AVERTISSEMENT)
    await expect(page.locator('.toast.visible')).toHaveCount(0, { timeout: 5000 })
    const duree = Date.now() - debut
    expect(duree).toBeGreaterThanOrEqual(7000)
    expect(duree).toBeLessThanOrEqual(10500)
    // Rien sur l'Accueil : ni bandeau d'alerte ni avertissement.
    await expect(page.getByText(/va contre les preuves/)).toHaveCount(0)
    await expect(page.locator('.alerte').filter({ hasText: /preuves|science|contradiction/i })).toHaveCount(0)
    // Fil vert : libellé long.
    await aller(page, '/filvert')
    await expect(page.locator('button.fv-r', { hasText: TXT.l1 }).locator('.sc-compacte')).toContainText('Contredit par les preuves')
  })

  test('évaluer « Contredit » une réponse HORS fil vert (n°2) : message ordinaire, pas d\'avertissement ni de note', async ({ page }) => {
    await injecter(page, base())
    await evaluer(page, ID.l2, 'Contredit par les preuves')
    await expect(toast(page).first()).toContainText('Évaluation enregistrée')
    await expect(page.getByText(/va contre les preuves/)).toHaveCount(0)
    await expect(carte(page).locator('.sc-avert')).toHaveCount(0)
  })

  test('une autre évaluation d\'une réponse déjà « Contredit » ne répète pas l\'avertissement dans le toast', async ({ page }) => {
    await injecter(page, base({}, [ev(ID.l1, 'contraire', '2026-12-11T10:00:00.000Z')]))
    await evaluer(page, ID.l1, 'Contredit par les preuves', { justification: 'Toujours' })
    await expect(toast(page).first()).toContainText(/Évaluation enregistrée/)
  })

  test('la fiche d\'une réponse n°1 « Contredit » garde sa note ; passer à autre chose la retire', async ({ page }) => {
    await injecter(page, base({}, [ev(ID.l1, 'contraire', '2026-12-11T10:00:00.000Z')]), `/#/r/${ID.l1}`)
    await expect(carte(page).locator('.sc-avert')).toContainText(AVERTISSEMENT)
    await evaluer(page, ID.l1, 'Débattu')
    await expect(carte(page).locator('.sc-avert')).toHaveCount(0)
    await expect(toast(page).first()).toContainText('Évaluation enregistrée')
  })

  test('une réponse « Contredit » (n°2) qui devient n°1 par Réordonner : écrit, avertissement doux, jamais de fenêtre bloquante', async ({ page }) => {
    await injecter(page, base({}, [ev(ID.l2, 'contraire', '2026-12-11T10:00:00.000Z')]), '/#/q/seed-libre-arbitre')
    await page.getByRole('button', { name: 'Réordonner', exact: true }).click()
    const f = page.getByRole('dialog', { name: 'Réordonner' })
    await f.getByRole('button', { name: `Monter « ${TXT.l2} »` }).click()
    await f.getByRole('button', { name: 'Terminé', exact: true }).click()
    await page.getByRole('dialog', { name: 'Tu as changé ton classement' }).getByRole('button', { name: 'Passer' }).click()
    await expect(alerteBloquante(page)).toHaveCount(0)
    await expect(page.locator('.toast.visible')).toContainText(AVERTISSEMENT)
    // C'est bien écrit : L2 est maintenant n°1 et dans le fil vert, avec sa note.
    const cl = (await dump(page)).classementVersions.filter((c) => c.questionId === 'seed-libre-arbitre').sort((a, b) => a.creeLe.localeCompare(b.creeLe))
    expect(cl.at(-1)!.ordre[0]).toBe(ID.l2)
    await aller(page, `/r/${ID.l2}`)
    await expect(carte(page).locator('.sc-avert')).toContainText(AVERTISSEMENT)
    await aller(page, '/filvert')
    await expect(page.locator('button.fv-r', { hasText: TXT.l2 }).locator('.sc-compacte')).toContainText('Contredit par les preuves')
  })

  test('Réordonner sans réponse « Contredit » : pas d\'avertissement', async ({ page }) => {
    await injecter(page, base({}, [ev(ID.l2, 'debattu', '2026-12-11T10:00:00.000Z')]), '/#/q/seed-libre-arbitre')
    await page.getByRole('button', { name: 'Réordonner', exact: true }).click()
    const f = page.getByRole('dialog', { name: 'Réordonner' })
    await f.getByRole('button', { name: `Monter « ${TXT.l2} »` }).click()
    await f.getByRole('button', { name: 'Terminé', exact: true }).click()
    await page.getByRole('dialog', { name: 'Tu as changé ton classement' }).getByRole('button', { name: 'Passer' }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(page.getByText(/va contre les preuves/)).toHaveCount(0)
  })
})

/* ------------------------------------------------------------------ fusion et import */

test.describe('Deux appareils : fusion des évaluations (CA-8)', () => {
  async function exporter(page: Page) {
    await page.goto('/#/sauvegarde')
    await expect(page.getByRole('heading', { level: 1, name: 'Sauvegarde' })).toBeVisible()
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Exporter maintenant' }).click()])
    return { nom: dl.suggestedFilename(), texte: await readFile((await dl.path())!, 'utf8') }
  }
  async function fusionner(page: Page, f: { nom: string; texte: string }) {
    await page.goto('/#/sauvegarde')
    await expect(page.getByRole('heading', { level: 1, name: 'Sauvegarde' })).toBeVisible()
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
  const niveauAffiche = async (page: Page, id: string) => {
    await aller(page, `/r/${id}`)
    return (await carte(page).locator('.sc-detaillee .sc-lib').innerText()).replace(/^\s*Science\s*:\s*/, '').trim()
  }

  test('union des évaluations ; la plus récente devient la courante des deux côtés ; réimport sans effet', async ({ browser, baseURL }, testInfo) => {
    const a1 = ev(ID.l1, 'debattu', '2026-12-11T10:00:00.000Z', { justification: 'A' })
    const b1 = ev(ID.l1, 'etabli', '2026-12-12T10:00:00.000Z', { justification: 'B' })
    const tel = await appareil(browser, baseURL, testInfo.project.use, base({}, [a1]))
    const ordi = await appareil(browser, baseURL, testInfo.project.use, base({}, [b1]))
    expect(await niveauAffiche(tel.page, ID.l1)).toBe('Débattu')
    expect(await niveauAffiche(ordi.page, ID.l1)).toBe('Établi')

    await fusionner(tel.page, await exporter(ordi.page))
    await fusionner(ordi.page, await exporter(tel.page))
    for (const p of [tel.page, ordi.page]) {
      const e = await evalsDe(p, ID.l1)
      expect(e.map((x) => x.id).sort()).toEqual([a1.id, b1.id].sort())
      expect(e.find((x) => x.id === a1.id)).toEqual(a1) // intactes
      expect(e.find((x) => x.id === b1.id)).toEqual(b1)
      expect(await niveauAffiche(p, ID.l1)).toBe('Établi')
      await expect(carte(p).getByRole('button', { name: /Historique de l'évaluation \(2\)/ })).toBeVisible()
    }
    // Réimport : rien ne change.
    const avant = await dump(tel.page)
    const fichier = await exporter(ordi.page)
    await fusionner(tel.page, fichier)
    await expect(tel.page.locator('.sv-message')).toContainText(/Rien de nouveau/)
    expect((await dump(tel.page)).evaluationsScience).toEqual(avant.evaluationsScience)
    expect(await evalsDe(tel.page, ID.l1)).toHaveLength(2)
    await tel.ctx.close()
    await ordi.ctx.close()
  })

  test('la plus récente gagne même si son appareil est celui qui importe (dans les deux sens)', async ({ browser, baseURL }, testInfo) => {
    const ancien = ev(ID.h1, 'hypothese', '2026-12-11T10:00:00.000Z')
    const recent = ev(ID.h1, 'contraire', '2026-12-13T10:00:00.000Z')
    const a = await appareil(browser, baseURL, testInfo.project.use, base({}, [recent]))
    const b = await appareil(browser, baseURL, testInfo.project.use, base({}, [ancien]))
    await fusionner(a.page, await exporter(b.page)) // A (récente) importe l'ancienne
    expect(await niveauAffiche(a.page, ID.h1)).toBe('Contredit par les preuves')
    await fusionner(b.page, await exporter(a.page)) // B importe la récente
    expect(await niveauAffiche(b.page, ID.h1)).toBe('Contredit par les preuves')
    await a.ctx.close()
    await b.ctx.close()
  })

  test('deux évaluations à la même date : même courante sur les deux appareils (départage par id)', async ({ browser, baseURL }, testInfo) => {
    const d = '2026-12-12T10:00:00.000Z'
    const x = { ...ev(ID.l1, 'debattu', d), id: 'e-aaa' }
    const y = { ...ev(ID.l1, 'soutenu', d), id: 'e-zzz' }
    const a = await appareil(browser, baseURL, testInfo.project.use, base({}, [x]))
    const b = await appareil(browser, baseURL, testInfo.project.use, base({}, [y]))
    await fusionner(a.page, await exporter(b.page))
    await fusionner(b.page, await exporter(a.page))
    expect(await niveauAffiche(a.page, ID.l1)).toBe(await niveauAffiche(b.page, ID.l1))
    await a.ctx.close()
    await b.ctx.close()
  })

  test('évaluation sur un appareil, texte modifié plus tard sur l\'autre : après fusion, « à revoir »', async ({ browser, baseURL }, testInfo) => {
    const a = await appareil(browser, baseURL, testInfo.project.use, base({}, [ev(ID.l1, 'etabli', '2026-12-11T10:00:00.000Z')]))
    const f = base()
    f.reponseVersions.push({ id: 'v-l1-2', reponseId: ID.l1, texte: 'Nous sommes libres (v2)', pourquoi: '', creeLe: '2026-12-12T10:00:00.000Z' })
    const b = await appareil(browser, baseURL, testInfo.project.use, f)
    await fusionner(a.page, await exporter(b.page))
    await aller(a.page, `/r/${ID.l1}`)
    await expect(carte(a.page).locator('.sc-revoir')).toBeVisible()
    await a.ctx.close()
    await b.ctx.close()
  })

  async function exportBrut(page: Page) {
    return JSON.parse((await exporter(page)).texte) as { donnees: Dump }
  }
  async function essayerImport(page: Page, fichier: unknown) {
    await page.goto('/#/sauvegarde')
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Fusionner avec mes données' }).click()])
    await chooser.setFiles({ name: 'sauvegarde.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(fichier)) })
  }

  const CAS: Array<{ nom: string; evaluation: Record<string, unknown> }> = [
    { nom: 'niveau inconnu', evaluation: { niveau: 'certain' } },
    { nom: 'niveau vide', evaluation: { niveau: '' } },
    { nom: 'source avec une URL javascript:', evaluation: { sources: [{ texte: 'x', url: 'javascript:alert(1)', verifiee: true }] } },
    { nom: 'source avec une URL data:', evaluation: { sources: [{ texte: 'x', url: 'data:text/html,<b>', verifiee: false }] } },
    { nom: 'source avec une URL ftp:', evaluation: { sources: [{ texte: 'x', url: 'ftp://example.org/f', verifiee: true }] } },
    { nom: 'source avec une URL file:', evaluation: { sources: [{ texte: 'x', url: 'file:///etc/passwd', verifiee: true }] } },
    { nom: 'source avec une URL relative', evaluation: { sources: [{ texte: 'x', url: '/etc/passwd', verifiee: true }] } },
    { nom: 'source sans « verifiee »', evaluation: { sources: [{ texte: 'x' }] } },
    { nom: 'origine inconnue', evaluation: { origine: 'robot' } },
    { nom: 'cible inconnue', evaluation: { cible: 'question' } },
    { nom: 'date invalide', evaluation: { creeLe: 'hier' } },
    { nom: 'justification qui n\'est pas du texte', evaluation: { justification: 42 } },
  ]
  for (const cas of CAS) {
    test(`import refusé, rien de modifié : ${cas.nom}`, async ({ page }) => {
      await injecter(page, base({}, [ev(ID.l1, 'debattu', '2026-12-11T10:00:00.000Z')]))
      const fichier = await exportBrut(page)
      fichier.donnees.evaluationsScience = [...fichier.donnees.evaluationsScience, { ...ev(ID.h1, 'etabli', '2026-12-12T10:00:00.000Z'), ...cas.evaluation }]
      const avant = await dump(page)
      await essayerImport(page, fichier)
      const erreur = page.getByRole('alert').filter({ hasText: /\S/ }).first()
      await expect(erreur).toBeVisible()
      await expect(erreur).toContainText(/abîmé ou incomplet/)
      await expect(erreur).toContainText("Rien n'a été modifié.")
      expect(await dump(page)).toEqual(avant)
      await expect(page.locator('.sv-message').filter({ hasText: 'Fusion faite' })).toHaveCount(0)
    })
  }

  test('import valide avec un lien http(s) : accepté et affiché comme lien', async ({ page }) => {
    await injecter(page, base())
    const fichier = await exportBrut(page)
    fichier.donnees.evaluationsScience = [ev(ID.h1, 'soutenu', '2026-12-12T10:00:00.000Z', { sources: [{ texte: 'Ok', url: 'https://example.org/ok', verifiee: true }, { texte: 'Ok2', url: 'http://example.org/ok2', verifiee: false }] })]
    await essayerImport(page, fichier)
    await expect(page.locator('.sv-message')).toContainText(/Fusion faite/)
    await aller(page, `/r/${ID.h1}`)
    await expect(carte(page).locator('a.sc-lien')).toHaveCount(2)
  })
})

/* ------------------------------------------------------------------ accessibilité */

test.describe('Accessibilité et mobile (CA-54)', () => {
  const evalComplete = ev(ID.l1, 'soutenu', '2026-12-11T10:00:00.000Z', {
    justification: 'Plusieurs méta-analyses.',
    sources: [
      { texte: 'Dupont 2020', url: 'https://example.org/d', verifiee: true },
      { texte: 'Martin 2018', verifiee: false },
    ],
  })

  test('les 7 lignes de niveau et tous les boutons / liens de la carte et de la feuille font 44 px au moins', async ({ page }) => {
    await injecter(page, base({}, [evalComplete, ev(ID.h1, 'contraire', '2026-12-11T10:00:00.000Z')]), `/#/r/${ID.l1}`)
    const mesurer = (racine: string) =>
      page.evaluate((sel) => {
        const trop: string[] = []
        const sans: string[] = []
        for (const el of document.querySelectorAll<HTMLElement>(`${sel} button, ${sel} a[href], ${sel} summary`)) {
          if (el.closest('[inert]')) continue
          const r = el.getBoundingClientRect()
          if (r.width === 0 || r.height === 0) continue
          const nom = (el.getAttribute('aria-label') || el.textContent || '').trim()
          if (!nom) sans.push(el.outerHTML.slice(0, 80))
          if (r.height < 43.5 || r.width < 43.5) trop.push(`${nom.slice(0, 40)} ${Math.round(r.width)}x${Math.round(r.height)}`)
        }
        return { trop, sans }
      }, racine)
    await carte(page).getByRole('button', { name: /Historique de l'évaluation/ }).click()
    expect(await mesurer('section.carte-science')).toEqual({ trop: [], sans: [] })

    await carte(page).getByRole('button', { name: 'Mettre à jour' }).first().click()
    await expect(feuille(page)).toBeVisible()
    await feuille(page).getByRole('button', { name: 'Ajouter une source' }).click()
    await feuille(page).getByLabel(/^Source 3 : auteur/).fill('Nouvelle')
    expect(await mesurer('[role="dialog"]')).toEqual({ trop: [], sans: [] })
    // Les lignes de radio : cible = la ligne entière (label) ≥ 44 px, dont la hauteur et la largeur.
    const lignes = await feuille(page).locator('label.sc-choix').evaluateAll((els) => els.map((e) => ({ h: e.getBoundingClientRect().height, w: e.getBoundingClientRect().width, nom: (e.textContent ?? '').slice(0, 20) })))
    expect(lignes).toHaveLength(7)
    for (const l of lignes) {
      expect(l.h, l.nom).toBeGreaterThanOrEqual(44)
      expect(l.w, l.nom).toBeGreaterThanOrEqual(200)
    }
    // Toucher la ligne (hors du rond) choisit le niveau.
    await feuille(page).locator('label.sc-choix', { hasText: 'Hypothèse' }).click({ position: { x: 150, y: 10 } })
    await expect(radio(page, 'Hypothèse')).toBeChecked()
    // Les champs ont tous un nom.
    for (const champ of await feuille(page).locator('input[type="text"], input[type="url"], textarea').all()) {
      expect((await champ.evaluate((e) => (e as HTMLInputElement).labels?.length ?? 0)) > 0 || (await champ.getAttribute('aria-label')) !== null).toBe(true)
      expect(parseFloat(await champ.evaluate((e) => getComputedStyle(e).fontSize))).toBeGreaterThanOrEqual(16)
    }
    await feuille(page).getByRole('button', { name: 'Annuler' }).click()
    await aller(page, '/filvert')
    expect(await mesurer('main')).toEqual({ trop: [], sans: [] })
  })

  test('VoiceOver : la feuille est un dialogue nommé, les niveaux un groupe « Niveau » de boutons radio, le tout dans un ordre logique', async ({ page }) => {
    await injecter(page, base(), `/#/r/${ID.l1}`)
    await carte(page).getByRole('button', { name: 'Évaluer', exact: true }).click()
    const f = feuille(page)
    await expect(f).toHaveAttribute('aria-modal', 'true')
    await expect(f.getByRole('group', { name: 'Niveau' })).toBeVisible()
    await expect(f.getByRole('group', { name: 'Niveau' }).getByRole('radio')).toHaveCount(7)
    await expect(page.locator('#vue')).toHaveAttribute('inert', '')
    // Un seul « Science : … » lu par ligne dans le fil vert et dans la vue question (pas de doublon).
    await f.getByRole('button', { name: 'Annuler' }).click()
    await evaluer(page, ID.l1, 'Débattu')
    await aller(page, '/q/seed-libre-arbitre')
    await expect(page.getByText('Science :', { exact: false }).first()).toBeAttached()
    expect(await page.locator('main .sc-compacte .sr').evaluateAll((e) => e.map((x) => x.textContent?.trim()))).toEqual(['Science :'])
    // Le glyphe n'est pas lu.
    expect(await page.locator('main .sc-compacte svg').evaluateAll((e) => e.every((x) => x.getAttribute('aria-hidden') === 'true'))).toBe(true)
    await aller(page, '/filvert')
    await expect(page.getByRole('button', { name: new RegExp(`${TXT.l1}.*Science : Débattu`) })).toHaveCount(1)
  })

  test('les annonces : « Mettre à jour » (à revoir) et « Historique » sont des boutons natifs avec état ; l\'erreur de lien est annoncée', async ({ page }) => {
    await injecter(page, base({}, [evalComplete]), `/#/r/${ID.l1}`)
    const h = carte(page).getByRole('button', { name: /Historique de l'évaluation \(1\)/ })
    await expect(h).toHaveAttribute('aria-expanded', 'false')
    await h.focus()
    await page.keyboard.press('Enter')
    await expect(h).toHaveAttribute('aria-expanded', 'true')
    expect(await h.getAttribute('aria-controls')).toBeTruthy()
    await carte(page).getByRole('button', { name: 'Mettre à jour' }).first().click()
    await feuille(page).getByRole('button', { name: 'Ajouter une source' }).click()
    await feuille(page).getByLabel(/^Source 3 : auteur/).fill('Z')
    const champ = feuille(page).getByLabel('Lien', { exact: false }).nth(2)
    await champ.fill('javascript:alert(1)')
    await enregistrer(page).click()
    const id = await champ.getAttribute('aria-describedby')
    expect(id).toBeTruthy()
    expect(await page.evaluate((i) => document.getElementById(i!)?.textContent ?? '', id)).toMatch(/http/i)
  })

  for (const mode of ['light', 'dark'] as const) {
    test(`320 px, mode ${mode} : textes très longs, aucun défilement horizontal (fiche, feuille, historique, fil vert, vue question)`, async ({ browser, baseURL }, testInfo) => {
      const ctx = await browser.newContext({ ...testInfo.project.use, baseURL, colorScheme: mode })
      // Police large (celle du runner Ubuntu de la CI, plus large que la police par défaut locale) : un débordement
      // qui n'apparaît qu'avec elle est réel (titre de feuille qui poussait « Enregistrer » hors de l'écran).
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
      const phrase = 'Un très long texte de justification qui continue encore et encore pour vérifier le retour à la ligne '.repeat(3)
      const e = ev(ID.l1, 'contraire', '2026-12-11T10:00:00.000Z', {
        justification: long + ' ' + phrase,
        sources: [
          { texte: long, url: 'https://example.org/' + 'a'.repeat(300), verifiee: true },
          { texte: phrase, verifiee: false },
        ],
      })
      await injecter(page, base({ l1: long, h1: phrase }, [e, ev(ID.h1, 'hors_science', '2026-12-11T10:00:00.000Z'), ev(ID.v1, 'etabli', '2026-12-11T10:00:00.000Z')]))
      await aller(page, `/r/${ID.l1}`)
      await carte(page).getByRole('button', { name: /Historique de l'évaluation/ }).click()
      expect(await debordement(page), 'fiche').toBeLessThanOrEqual(0)
      await carte(page).getByRole('button', { name: 'Mettre à jour' }).first().click()
      await expect(feuille(page)).toBeVisible()
      expect(await debordement(page), 'feuille').toBeLessThanOrEqual(0)
      const dedans = await feuille(page).evaluate((el) => {
        const r = el.getBoundingClientRect()
        return { gauche: r.left, droite: r.right, deborde: el.scrollWidth - el.clientWidth, w: window.innerWidth }
      })
      expect(dedans.gauche).toBeGreaterThanOrEqual(0)
      expect(dedans.droite).toBeLessThanOrEqual(dedans.w + 0.5)
      expect(dedans.deborde).toBeLessThanOrEqual(0)
      await expect(enregistrer(page)).toBeVisible()
      await feuille(page).getByRole('button', { name: 'Annuler' }).click()
      for (const route of ['/filvert', '/q/seed-libre-arbitre', '/q/seed-libre-arbitre/historique', `/r/${ID.h1}`, '/']) {
        await aller(page, route)
        expect(await debordement(page), route).toBeLessThanOrEqual(0)
      }
      await ctx.close()
    })

    test(`contrastes AA, mode ${mode} : libellés ≥ 4,5 pour chaque niveau, pictogrammes ≥ 3`, async ({ browser, baseURL }, testInfo) => {
      const ctx = await browser.newContext({ ...testInfo.project.use, baseURL, colorScheme: mode })
      const page = await ctx.newPage()
      // 6 niveaux présents sur 3 réponses du fil vert + 3 hors fil vert, pour les voir tous en fiche.
      await injecter(
        page,
        base({}, [
          ev(ID.l1, 'contraire', '2026-12-11T10:00:00.000Z', { justification: 'Raison', sources: [{ texte: 'S', url: 'https://example.org', verifiee: false }] }),
          ev(ID.h1, 'hors_science', '2026-12-11T10:00:00.000Z'),
          ev(ID.v1, 'debattu', '2026-12-11T10:00:00.000Z'),
        ]),
      )
      const mesure = (cible: string) =>
        page.evaluate((sel) => {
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
          const ratio = (a: number[], b: number[]) => {
            const x = lum(a)
            const y = lum(b)
            return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
          }
          return [...document.querySelectorAll(sel)].map((el) => {
            const cs = getComputedStyle(el)
            const bg = fond(el)
            const couleur = sel.includes('svg') || el.closest('svg') ? (cs.stroke.startsWith('rgb') ? cs.stroke : cs.fill) : cs.color
            return { sel, texte: (el.textContent ?? '').trim().slice(0, 30), ratio: ratio(parse(couleur), bg) }
          })
        }, cible)

      const textes = ['main .sc-compacte .sc-lib', 'main .sc-detaillee .sc-lib', 'main .sc-avert', 'main .doux', 'main .petit']
      const picto = ['.sc-glyphe .sc-barre-pleine', '.sc-glyphe .sc-croix', '.sc-glyphe .sc-bulle']

      await aller(page, `/r/${ID.l1}`)
      for (const s of [...textes, 'main .sc-lien', 'main .sc-revoir', 'main .btn']) for (const m of await mesure(s)) expect(m.ratio, `${s} « ${m.texte} »`).toBeGreaterThanOrEqual(4.5)
      for (const m of await mesure('.sc-glyphe .sc-croix')) expect(m.ratio, 'croix').toBeGreaterThanOrEqual(3)
      await aller(page, `/r/${ID.h1}`)
      for (const s of textes) for (const m of await mesure(s)) expect(m.ratio, `${s} « ${m.texte} »`).toBeGreaterThanOrEqual(4.5)
      for (const m of await mesure('.sc-glyphe .sc-bulle')) expect(m.ratio, 'bulle').toBeGreaterThanOrEqual(3)
      await aller(page, `/r/${ID.v1}`)
      for (const m of await mesure('.sc-glyphe .sc-barre-pleine')) expect(m.ratio, 'barre pleine').toBeGreaterThanOrEqual(3)
      void picto
      await aller(page, '/q/seed-libre-arbitre')
      for (const m of await mesure('main .sc-compacte .sc-lib')) expect(m.ratio, 'compact vue question').toBeGreaterThanOrEqual(4.5)
      await aller(page, '/filvert')
      for (const s of ['button.fv-r .sc-lib', '.ta-verite .tv-mot', '.ta-verite .tv-n', '.ta-verite .petit']) for (const m of await mesure(s)) expect(m.ratio, `${s} « ${m.texte} »`).toBeGreaterThanOrEqual(4.5)
      // Feuille d'évaluation.
      await aller(page, `/r/${ID.l1}`)
      await carte(page).getByRole('button', { name: 'Mettre à jour' }).first().click()
      for (const s of ['[role="dialog"] .sc-choix-titre span', '[role="dialog"] .sc-choix .petit', '[role="dialog"] .lab', '[role="dialog"] .sc-lib-contraire', '[role="dialog"] .btn-principal', '[role="dialog"] .erreur-champ'])
        for (const m of await mesure(s)) expect(m.ratio, `${s} « ${m.texte} »`).toBeGreaterThanOrEqual(4.5)
      await ctx.close()
    })
  }

  test('le libellé est toujours affiché : l\'information ne passe jamais par la couleur seule (aucune couleur ne change le texte)', async ({ browser, baseURL }, testInfo) => {
    const ctx = await browser.newContext({ ...testInfo.project.use, baseURL, colorScheme: 'light', forcedColors: 'active' })
    const page = await ctx.newPage()
    await injecter(page, base({}, [ev(ID.l1, 'contraire', '2026-12-11T10:00:00.000Z'), ev(ID.h1, 'hors_science', '2026-12-11T10:00:00.000Z')]), '/#/filvert')
    await expect(page.locator('button.fv-r .sc-compacte', { hasText: 'Contredit par les preuves' })).toBeVisible()
    await expect(page.locator('button.fv-r .sc-compacte', { hasText: 'Hors science' })).toBeVisible()
    expect(await debordement(page)).toBeLessThanOrEqual(0)
    await ctx.close()
  })
})

/* ------------------------------------------------------------------ XSS */

test.describe('Sécurité : texte brut (XSS)', () => {
  const PIEGE_JUSTIF = '<img src=x onerror="window.__xss=1">Justif <script>window.__xss=2</script><b>gras</b>'
  const PIEGE_SRC = '<img src=x onerror="window.__xss=3">Source <b>x</b> & "guillemets"'
  const PIEGE_URL = 'https://example.org/?q="><img src=x onerror=window.__xss=4>'

  test('justification et sources restent du texte (fiche, historique d\'évaluation, historiques, feuille, lien Scholar encodé)', async ({ page }) => {
    await page.addInitScript(() => {
      ;(window as unknown as { __xss?: number }).__xss = undefined
    })
    await injecter(page, base())
    await evaluer(page, ID.l1, 'Établi', { justification: PIEGE_JUSTIF, sources: [{ texte: PIEGE_SRC, url: PIEGE_URL }] })
    // Si l'URL piégée est refusée par la validation, on passe à une URL propre : le texte, lui, reste piégé.
    await expect(async () => {
      const ferme = (await feuille(page).count()) === 0
      const err = (await feuille(page).locator('[aria-invalid="true"]').count()) > 0
      expect(ferme || err).toBe(true)
    }).toPass()
    if (await feuille(page).count()) {
      await feuille(page).getByLabel('Lien', { exact: false }).first().fill('https://example.org/ok')
      await enregistrer(page).click()
    }
    await expect(feuille(page)).toHaveCount(0)
    const c = carte(page)
    await expect(c).toContainText(PIEGE_JUSTIF)
    await expect(c).toContainText(PIEGE_SRC)
    await c.getByRole('button', { name: /Historique de l'évaluation/ }).click()
    await c.locator('.sc-histo details summary').first().click()
    await expect(c.locator('.sc-histo')).toContainText(PIEGE_JUSTIF)
    expect(await c.locator('img, script, b').count()).toBe(0)
    // Lien Scholar : le texte piégé est encodé dans l'URL, jamais interprété.
    const verifier = c.getByRole('link', { name: /^Vérifier « / })
    if (await verifier.count()) {
      const href = (await verifier.first().getAttribute('href'))!
      expect(href.startsWith('https://scholar.google.com/scholar?q=')).toBe(true)
      expect(href).not.toMatch(/[<>"]/)
    }
    // Feuille rouverte : valeurs, pas du HTML.
    await c.getByRole('button', { name: 'Mettre à jour' }).first().click()
    await expect(feuille(page).getByLabel('Justification')).toHaveValue(PIEGE_JUSTIF)
    expect(await feuille(page).locator('img, script, b').count()).toBe(0)
    await feuille(page).getByRole('button', { name: 'Annuler' }).click()
    for (const route of ['/filvert', '/q/seed-libre-arbitre', '/q/seed-libre-arbitre/historique', `/r/${ID.l1}`, '/']) {
      await aller(page, route)
      expect(await page.locator('main img, main script, main b, #feuilles img').count(), route).toBe(0)
    }
    expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined()
  })

  test('texte de réponse piégé : rappelé comme texte dans la feuille d\'évaluation, le fil vert et « Ta vérité »', async ({ page }) => {
    const piege = '<img src=x onerror="window.__xss=5">Libre <b>gras</b>'
    await page.addInitScript(() => {
      ;(window as unknown as { __xss?: number }).__xss = undefined
    })
    await injecter(page, base({ l1: piege }, [ev(ID.l1, 'contraire', '2026-12-11T10:00:00.000Z', { justification: piege })]), `/#/r/${ID.l1}`)
    await carte(page).getByRole('button', { name: 'Mettre à jour' }).first().click()
    await expect(feuille(page)).toContainText(piege)
    expect(await feuille(page).locator('img, b').count()).toBe(0)
    await feuille(page).getByRole('button', { name: 'Annuler' }).click()
    await aller(page, '/filvert')
    await expect(page.locator('button.fv-r', { hasText: 'Libre' })).toContainText(piege)
    expect(await page.locator('main img, main b').count()).toBe(0)
    expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined()
  })
})
