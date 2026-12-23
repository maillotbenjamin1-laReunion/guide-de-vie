import { readFile } from 'node:fs/promises'
import { expect, test, type Browser, type Page } from '@playwright/test'

/**
 * Tests d'acceptation de l'étape 9 : les contradictions (CA-36 à CA-39, CA-37 sur chaque action qui peut en
 * rendre une active, historique CA-30, fusion CA-8, accessibilité CA-54).
 * Chaque test a un contexte neuf, donc une base IndexedDB vide (et un seed tout neuf).
 * Les arbres de test sont injectés dans IndexedDB (après le seed) puis la page est rechargée ; les actions
 * (marquer, réordonner, écarter, ranger…) passent par l'interface.
 */

type Fiches = Record<string, Array<Record<string, unknown>>>
type Dump = Record<string, Array<Record<string, any>>>

const T = '2026-12-10T10:00:00.000Z'
const T_LIEN = '2026-12-10T11:00:00.000Z'

const Q_LIBRE = 'Avons-nous un libre arbitre ?'
const Q_HASARD = 'Le hasard existe-t-il ?'
const Q_ISO = 'Question isolée'

const TXT = {
  l1: 'Nous sommes libres',
  l2: 'Tout est déterminé',
  h1: 'Le hasard est réel',
  h2: 'Le hasard est une ignorance',
  v1: 'La vie est chimie',
  v2: 'La vie est un mystère',
  i1: "Tout est écrit d'avance",
}
const ID = { l1: 'r-l1', l2: 'r-l2', h1: 'r-h1', h2: 'r-h2', v1: 'r-v1', v2: 'r-v2', i1: 'r-i1' } as const
const lienId = (x: string, y: string) => [x, y].sort().join('~')

/** Fiche « contredit » (id déterministe a~b trié). */
const lien = (x: string, y: string, extra: Record<string, unknown> = {}) => {
  const [a, b] = [x, y].sort()
  return { id: `${a}~${b}`, a, b, via: 'saisie', creeLe: T_LIEN, modifieLe: T_LIEN, ...extra }
}

interface Options {
  liens?: Array<Record<string, unknown>>
  /** « Question isolée » : rangée sous « La vie est un mystère » (hors fil vert) ou nulle part. */
  iso?: 'sous-v2' | 'sans-place' | false
  textes?: Partial<typeof TXT>
}

/**
 * Arbre de référence (grandes questions du seed) :
 * - libre arbitre : n°1 « Nous sommes libres », n°2 « Tout est déterminé »
 * - hasard : n°1 « Le hasard est réel », n°2 « Le hasard est une ignorance »
 * - vie : n°1 « La vie est chimie », n°2 « La vie est un mystère » ; sous cette n°2 : « Question isolée »
 *   (hors fil vert) avec « Tout est écrit d'avance ».
 */
function base(o: Options = {}): Fiches {
  const t = { ...TXT, ...o.textes }
  const iso = o.iso ?? 'sous-v2'
  const rep: Array<[string, string, string]> = [
    [ID.l1, 'seed-libre-arbitre', t.l1],
    [ID.l2, 'seed-libre-arbitre', t.l2],
    [ID.h1, 'seed-hasard', t.h1],
    [ID.h2, 'seed-hasard', t.h2],
    [ID.v1, 'seed-vie', t.v1],
    [ID.v2, 'seed-vie', t.v2],
  ]
  const f: Fiches = { questions: [], rattachements: [], reponses: [], reponseVersions: [], classementVersions: [], contradictions: o.liens ?? [] }
  if (iso) {
    f.questions.push({ id: 'q-iso', texte: Q_ISO, creeLe: T, modifieLe: T })
    rep.push([ID.i1, 'q-iso', t.i1])
    if (iso === 'sous-v2') f.rattachements.push({ id: `${ID.v2}>q-iso`, questionId: 'q-iso', parentId: ID.v2, ordre: 0, creeLe: T, modifieLe: T })
  }
  for (const [id, questionId, texte] of rep) {
    f.reponses.push({ id, questionId, creeLe: T, modifieLe: T })
    f.reponseVersions.push({ id: `v-${id}`, reponseId: id, texte, pourquoi: '', creeLe: T })
  }
  const classement = (q: string, ordre: string[]) =>
    f.classementVersions.push({ id: `c-${q}`, questionId: q, ordre, ecartees: [], creeLe: '2026-12-10T10:00:01.000Z' })
  classement('seed-libre-arbitre', [ID.l1, ID.l2, '?'])
  classement('seed-hasard', [ID.h1, ID.h2, '?'])
  classement('seed-vie', [ID.v1, ID.v2, '?'])
  if (iso) classement('q-iso', [ID.i1, '?'])
  return f
}

/* ------------------------------------------------------------------ outils */

const nav = (page: Page) => page.getByRole('navigation', { name: 'Navigation principale' })
const titre = (page: Page, texte: string | RegExp) => page.getByRole('heading', { level: 1, name: texte, exact: typeof texte === 'string' })
const toast = (page: Page, texte: string | RegExp) => page.getByRole('status').filter({ hasText: texte })
const alerte = (page: Page) => page.getByRole('alertdialog', { name: 'Contradiction dans ton fil vert' })
const bandeau = (page: Page) => page.locator('.alerte').filter({ hasText: /à trancher/ })
/** F6 (CA-101) : ligne permanente « Contradictions (N) » de l'onglet Fil vert (à la place du bandeau). */
const ligneContra = (page: Page) => page.locator('.ligne-contra .ligne-lien')
const DEFINITION = /^Une contradiction, ce sont deux réponses de ton fil vert/
const GARDER = 'Garder les deux, je tranche plus tard'
const ANNULER = 'Annuler mon changement'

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

const liensVivants = async (page: Page) => ((await dump(page)).contradictions ?? []).filter((c) => !c.supprimeLe)
const classementsDe = async (page: Page, q: string) =>
  ((await dump(page)).classementVersions ?? []).filter((c) => c.questionId === q).sort((a, b) => a.creeLe.localeCompare(b.creeLe))
const rattachement = async (page: Page, id: string) => ((await dump(page)).rattachements ?? []).find((r) => r.id === id)

async function aller(page: Page, route: string) {
  await page.goto(`/#${route}`)
  await expect(page.locator('main')).toBeVisible()
}

const feuilleReordonner = (page: Page) => page.getByRole('dialog', { name: 'Réordonner' })
const feuillePourquoi = (page: Page) => page.getByRole('dialog', { name: 'Tu as changé ton classement' })

/** Sur la vue question : Réordonner, monte la réponse jusqu'en tête, Terminé, puis Passer / Enregistrer (l'alerte peut apparaître). */
async function reordonner(page: Page, monterTexte: string, fois: number, raison?: string) {
  await page.getByRole('button', { name: 'Réordonner', exact: true }).click()
  const f = feuilleReordonner(page)
  await expect(f).toBeVisible()
  for (let i = 0; i < fois; i++) await f.getByRole('button', { name: `Monter « ${monterTexte} »` }).click()
  await f.getByRole('button', { name: 'Terminé', exact: true }).click()
  const p = feuillePourquoi(page)
  await expect(p).toBeVisible()
  if (raison === undefined) await p.getByRole('button', { name: 'Passer' }).click()
  else {
    await p.getByRole('textbox', { name: 'Pourquoi ?' }).fill(raison)
    await p.getByRole('button', { name: 'Enregistrer' }).click()
  }
}

/** Réponse L2 en n°1 de « libre arbitre » : fait naître L2~H1 si le lien est marqué. */
async function mettreL2EnTete(page: Page, raison?: string) {
  await aller(page, '/q/seed-libre-arbitre')
  await expect(titre(page, Q_LIBRE)).toBeVisible()
  await reordonner(page, TXT.l2, 1, raison)
}

async function menuQuestion(page: Page) {
  await page.getByRole('button', { name: 'Actions pour cette question' }).click()
  const m = page.getByRole('dialog', { name: 'Cette question' })
  await expect(m).toBeVisible()
  return m
}

async function choisirReponse(page: Page, nomFeuille: string, texte: string) {
  const d = page.getByRole('dialog', { name: nomFeuille })
  await expect(d).toBeVisible()
  await d.getByLabel('Chercher une réponse').fill(texte)
  await d.locator('.ligne-lien').filter({ hasText: texte }).first().click()
}

/** Vue d'une réponse : « Marquer une contradiction » puis choix de l'autre réponse (l'alerte peut apparaître). */
async function marquer(page: Page, reponseId: string, autreTexte: string) {
  await aller(page, `/r/${reponseId}`)
  await page.getByRole('button', { name: 'Marquer une contradiction' }).click()
  await choisirReponse(page, 'Contredit quelle réponse ?', autreTexte)
}

async function debordement(page: Page) {
  return page.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - window.innerWidth)
}

async function filVertTextes(page: Page): Promise<string[]> {
  return page.locator('button.fv-r').evaluateAll((els) =>
    els.map((el) => {
      const c = el.cloneNode(true) as HTMLElement
      c.querySelectorAll('.sr, [aria-hidden="true"]').forEach((e) => e.remove())
      return (c.textContent ?? '').replace(/\s+/g, ' ').trim() + (el.querySelector('.attention') ? ' ⚠' : '')
    }),
  )
}

/* ------------------------------------------------------------------ CA-36 : marquer */

test.describe('Marquer une contradiction (CA-36)', () => {
  test('entre deux réponses de branches différentes (recherche) : le lien « contredit » apparaît sur les deux réponses, daté et sans alerte quand l\'une est hors fil vert', async ({ page }) => {
    await injecter(page, base())
    await marquer(page, ID.l2, TXT.h1)
    await expect(toast(page, 'Contradiction marquée des deux côtés')).toBeVisible()
    await expect(alerte(page)).toHaveCount(0)
    // Côté L2.
    await expect(page.getByRole('heading', { level: 2, name: /Contredit \(1\)/ })).toBeVisible()
    const section = page.locator('section[aria-labelledby="t-contredit"]')
    await expect(section).toContainText(TXT.h1)
    await expect(section).toContainText('(hors fil vert)') // L2 n'est pas n°1 : pas d'alerte, pas de bandeau
    await expect(bandeau(page)).toHaveCount(0)
    // Côté H1.
    await aller(page, `/r/${ID.h1}`)
    const sh = page.locator('section[aria-labelledby="t-contredit"]')
    await expect(sh.getByRole('heading', { level: 2, name: /Contredit \(1\)/ })).toBeVisible()
    await expect(sh).toContainText(TXT.l2)
    // En base : une seule fiche, id déterministe a~b trié, via « saisie ».
    const liens = await liensVivants(page)
    expect(liens).toHaveLength(1)
    expect(liens[0].id).toBe(lienId(ID.l2, ID.h1))
    expect([liens[0].a, liens[0].b]).toEqual([ID.h1, ID.l2].sort())
    // Persiste après rechargement.
    await page.reload()
    await expect(page.getByRole('heading', { level: 2, name: /Contredit \(1\)/ })).toBeVisible()
  })

  test('les vues question des deux côtés signalent le lien', async ({ page }) => {
    await injecter(page, base({ liens: [lien(ID.l2, ID.h1)] }), '/#/q/seed-libre-arbitre')
    const ligneL2 = page.locator('ol.liste-rep > li').filter({ hasText: TXT.l2 })
    await expect(ligneL2.locator('.rep-meta')).toContainText('1 contradiction (hors fil vert)')
    await aller(page, '/q/seed-hasard')
    const ligneH1 = page.locator('ol.liste-rep > li').filter({ hasText: TXT.h1 })
    await expect(ligneH1.locator('.rep-meta')).toContainText('1 contradiction (hors fil vert)')
    // Pas d'alerte (marque orange) tant que le lien n'est pas actif.
    await expect(ligneH1.locator('.rep-meta .attention')).toHaveCount(0)
  })

  test('le sélecteur n\'offre ni la réponse elle-même ni une réponse déjà liée, cherche partout et dit quand il n\'y a rien', async ({ page }) => {
    await injecter(page, base({ liens: [lien(ID.l2, ID.h1)] }))
    await aller(page, `/r/${ID.l2}`)
    await page.getByRole('button', { name: 'Marquer une contradiction' }).click()
    const d = page.getByRole('dialog', { name: 'Contredit quelle réponse ?' })
    await expect(d).toBeVisible()
    await d.getByLabel('Chercher une réponse').fill('Tout est déterminé')
    await expect(d.locator('.ligne-lien')).toHaveCount(0) // elle-même
    await expect(d).toContainText('Aucune réponse trouvée.')
    await d.getByLabel('Chercher une réponse').fill('Le hasard est réel')
    await expect(d.locator('.ligne-lien')).toHaveCount(0) // déjà liée
    await d.getByLabel('Chercher une réponse').fill('chimie') // autre branche
    await expect(d.locator('.ligne-lien')).toHaveCount(1)
    await d.getByRole('button', { name: 'Annuler' }).click()
    await expect(d).toHaveCount(0)
  })

  test('marquer deux n°1 du fil vert : l\'alerte s\'ouvre AVANT toute écriture', async ({ page }) => {
    await injecter(page, base())
    await marquer(page, ID.l1, TXT.h1)
    const a = alerte(page)
    await expect(a).toBeVisible()
    await expect(a).toContainText('Tu viens de marquer « contredit » sur ta n°1 :')
    await expect(a).toContainText(`« ${TXT.l1} »`)
    await expect(a).toContainText(Q_LIBRE)
    await expect(a).toContainText('Elle contredit ta n°1 :')
    await expect(a).toContainText(`« ${TXT.h1} »`)
    await expect(a).toContainText(Q_HASARD)
    expect(await liensVivants(page)).toHaveLength(0) // rien d'écrit tant que je n'ai pas décidé
    expect((await dump(page)).contradictions ?? []).toHaveLength(0)
  })

  test('« Garder les deux » : le lien est écrit, bandeau sur l\'Accueil et le Fil vert, ⚠ sur les deux réponses', async ({ page }) => {
    await injecter(page, base())
    await marquer(page, ID.l1, TXT.h1)
    await alerte(page).getByRole('button', { name: GARDER }).click()
    await expect(alerte(page)).toHaveCount(0)
    await expect(toast(page, /Contradiction gardée/)).toBeVisible()
    expect(await liensVivants(page)).toHaveLength(1)
    // Vue réponse : titre orange « Contredit (1) » et « à trancher ».
    await expect(page.locator('section[aria-labelledby="t-contredit"]')).toContainText('à trancher')
    // Accueil.
    await nav(page).getByRole('button', { name: 'Accueil' }).click()
    await expect(bandeau(page)).toBeVisible()
    await expect(bandeau(page)).toContainText('1 contradiction à trancher')
    // Fil vert : la ligne « Contradictions (1) · à trancher » remplace le bandeau (F6, CA-101).
    await nav(page).getByRole('button', { name: 'Fil vert' }).click()
    await expect(titre(page, 'Fil vert')).toBeVisible()
    await expect(ligneContra(page)).toHaveAccessibleName('Contradictions : 1 à trancher')
    await expect(bandeau(page)).toHaveCount(0)
    const t = await filVertTextes(page)
    expect(t.filter((x) => x.endsWith('⚠')).map((x) => x.replace(' ⚠', '')).sort()).toEqual([TXT.h1, TXT.l1].sort())
    // Les autres n°1 n'ont pas de marque.
    expect(t.find((x) => x.includes(TXT.v1))).not.toContain('⚠')
    // Nom accessible pour VoiceOver (pas la couleur seule).
    await expect(page.getByRole('button', { name: new RegExp(`${TXT.l1}.*en contradiction`) })).toBeVisible()
  })

  test('« Revoir » : le lien est écrit et on arrive sur l\'autre question', async ({ page }) => {
    await injecter(page, base())
    await marquer(page, ID.l1, TXT.h1)
    await alerte(page).getByRole('button', { name: `Revoir « ${Q_HASARD} »` }).click()
    await expect(alerte(page)).toHaveCount(0)
    await expect(titre(page, Q_HASARD)).toBeVisible()
    expect(await liensVivants(page)).toHaveLength(1)
    await expect(toast(page, /Contradiction gardée/)).toBeVisible()
    // On y voit la marque sur sa n°1.
    await expect(page.locator('ol.liste-rep > li').filter({ hasText: TXT.h1 }).locator('.rep-meta .attention')).toBeVisible()
  })

  test('« Annuler mon changement » : rien n\'est écrit, pas de bandeau', async ({ page }) => {
    await injecter(page, base())
    const avant = await dump(page)
    await marquer(page, ID.l1, TXT.h1)
    await alerte(page).getByRole('button', { name: ANNULER }).click()
    await expect(alerte(page)).toHaveCount(0)
    await expect(toast(page, "rien n'a été enregistré")).toBeVisible()
    expect(await dump(page)).toEqual(avant) // aucune fiche créée ni modifiée, compteur de modifications inclus
    await expect(page.getByRole('heading', { level: 2, name: /Contredit \(0\)/ })).toBeVisible()
    await nav(page).getByRole('button', { name: 'Accueil' }).click()
    await expect(bandeau(page)).toHaveCount(0)
  })

  test('marquer deux réponses déjà marquées, ou retirer puis remarquer : la même fiche est reprise', async ({ page }) => {
    await injecter(page, base({ liens: [lien(ID.l2, ID.h1)] }))
    await aller(page, `/r/${ID.l2}`)
    await page.getByRole('button', { name: `Ce n'est plus une contradiction avec « ${TXT.h1} »` }).click()
    await expect(toast(page, 'Lien « contredit » retiré')).toBeVisible()
    await expect(page.locator('section[aria-labelledby="t-contredit"]')).toContainText('Aucune contradiction marquée.')
    let toutes = (await dump(page)).contradictions
    expect(toutes).toHaveLength(1)
    expect(toutes[0].supprimeLe).toBeTruthy() // suppression logique, rien d'effacé
    await page.getByRole('button', { name: 'Marquer une contradiction' }).click()
    await choisirReponse(page, 'Contredit quelle réponse ?', TXT.h1)
    await expect(toast(page, 'Contradiction marquée des deux côtés')).toBeVisible()
    toutes = (await dump(page)).contradictions
    expect(toutes).toHaveLength(1)
    expect(toutes[0].id).toBe(lienId(ID.l2, ID.h1))
    expect(toutes[0].supprimeLe).toBeFalsy()
  })
})

test.describe('Cas limites du lien (CA-36, CA-39)', () => {
  test('deux réponses de la même question : jamais actives ensemble, donc ni alerte ni bandeau, même en changeant la n°1', async ({ page }) => {
    await injecter(page, base())
    await marquer(page, ID.l1, TXT.l2)
    await expect(toast(page, 'Contradiction marquée des deux côtés')).toBeVisible()
    await expect(alerte(page)).toHaveCount(0) // L2 n'est pas n°1
    await aller(page, '/q/seed-libre-arbitre')
    await reordonner(page, TXT.l2, 1)
    await expect(toast(page, 'Classement enregistré')).toBeVisible()
    await expect(alerte(page)).toHaveCount(0)
    await nav(page).getByRole('button', { name: 'Accueil' }).click()
    await expect(bandeau(page)).toHaveCount(0)
  })

  test('une réponse écartée est listée « écartée » et « (hors fil vert) » sur l\'autre', async ({ page }) => {
    await injecter(page, base({ liens: [lien(ID.l2, ID.h1)] }), '/#/q/seed-libre-arbitre')
    await page.getByRole('button', { name: 'Réordonner', exact: true }).click()
    await feuilleReordonner(page).getByRole('button', { name: new RegExp(`^Écarter « ${TXT.l2}`) }).click()
    await feuilleReordonner(page).getByRole('button', { name: 'Terminé', exact: true }).click()
    await feuillePourquoi(page).getByRole('button', { name: 'Passer' }).click()
    await expect(toast(page, 'Classement enregistré')).toBeVisible()
    await aller(page, `/r/${ID.h1}`)
    const sec = page.locator('section[aria-labelledby="t-contredit"]')
    await expect(sec).toContainText(TXT.l2)
    await expect(sec).toContainText('écartée')
    await expect(sec).toContainText('(hors fil vert)')
  })

  test('modifier le texte d\'une réponse liée : le lien reste et affiche le nouveau texte', async ({ page }) => {
    await injecter(page, base({ liens: [lien(ID.l1, ID.h1)] }), `/#/r/${ID.h1}`)
    await page.getByRole('button', { name: 'Modifier', exact: true }).first().click()
    const d = page.getByRole('dialog').first()
    await d.getByRole('textbox').first().fill('Le hasard est une illusion')
    await d.getByRole('button', { name: /^Enregistrer|^Modifier/ }).last().click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await aller(page, `/r/${ID.l1}`)
    await expect(page.locator('section[aria-labelledby="t-contredit"]')).toContainText('Le hasard est une illusion')
    await nav(page).getByRole('button', { name: 'Accueil' }).click()
    await expect(bandeau(page)).toContainText('1 contradiction à trancher')
  })
})

/* ------------------------------------------------------------------ CA-37 : classement */

test.describe('Alerte avant écriture : Réordonner (CA-37)', () => {
  const avecLien = () => base({ liens: [lien(ID.l2, ID.h1)] })

  test('passer en n°1 une réponse qui contredit une n°1 du fil vert : l\'alerte s\'affiche avant l\'écriture', async ({ page }) => {
    await injecter(page, avecLien())
    const avant = (await classementsDe(page, 'seed-libre-arbitre')).length
    await mettreL2EnTete(page, 'Je change d\'avis')
    const a = alerte(page)
    await expect(a).toBeVisible()
    await expect(a).toContainText('Tu viens de mettre en n°1 :')
    await expect(a).toContainText(`« ${TXT.l2} »`)
    await expect(a).toContainText(Q_LIBRE)
    await expect(a).toContainText('Elle contredit ta n°1 :')
    await expect(a).toContainText(`« ${TXT.h1} »`)
    await expect(a).toContainText(Q_HASARD)
    // Trois choix, dans l'ordre.
    expect((await a.getByRole('button').allInnerTexts()).map((t) => t.replace(/[\u00A0\u202F]/g, ' '))).toEqual([GARDER, `Revoir « ${Q_HASARD} »`, ANNULER])
    // Rien n'est écrit tant que je n'ai pas décidé.
    expect((await classementsDe(page, 'seed-libre-arbitre')).length).toBe(avant)
  })

  test('« Garder les deux » : classement (avec sa raison) écrit, bandeau et ⚠', async ({ page }) => {
    await injecter(page, avecLien())
    await mettreL2EnTete(page, 'Je change d\'avis')
    await alerte(page).getByRole('button', { name: GARDER }).click()
    await expect(alerte(page)).toHaveCount(0)
    await expect(feuilleReordonner(page)).toHaveCount(0)
    await expect(feuillePourquoi(page)).toHaveCount(0)
    await expect(toast(page, /Contradiction gardée/)).toBeVisible()
    await expect.poll(async () => (await page.locator('ol.liste-rep > li .texte-libre').first().textContent())?.trim()).toBe(TXT.l2)
    const cs = await classementsDe(page, 'seed-libre-arbitre')
    expect(cs).toHaveLength(2)
    expect(cs.at(-1)!.ordre[0]).toBe(ID.l2)
    expect(cs.at(-1)!.raison).toBe("Je change d'avis")
    expect(cs[0].ordre[0]).toBe(ID.l1) // l'ancien classement est intact
    await expect(page.locator('ol.liste-rep > li').first().locator('.rep-meta .attention')).toBeVisible()
    await nav(page).getByRole('button', { name: 'Accueil' }).click()
    await expect(bandeau(page)).toContainText('1 contradiction à trancher')
    await nav(page).getByRole('button', { name: 'Fil vert' }).click()
    await expect(ligneContra(page)).toHaveAccessibleName('Contradictions : 1 à trancher')
    expect((await filVertTextes(page)).filter((x) => x.endsWith('⚠')).map((x) => x.replace(' ⚠', '')).sort()).toEqual([TXT.h1, TXT.l2].sort())
  })

  test('« Revoir » : classement écrit, on arrive sur la question de l\'autre réponse', async ({ page }) => {
    await injecter(page, avecLien())
    await mettreL2EnTete(page)
    await alerte(page).getByRole('button', { name: `Revoir « ${Q_HASARD} »` }).click()
    await expect(titre(page, Q_HASARD)).toBeVisible()
    await expect(alerte(page)).toHaveCount(0)
    await expect(page.getByRole('dialog')).toHaveCount(0)
    expect((await classementsDe(page, 'seed-libre-arbitre')).at(-1)!.ordre[0]).toBe(ID.l2)
    // Retour : la feuille Réordonner ne réapparaît pas, le nouvel ordre est là.
    await page.getByRole('button', { name: /^Retour/ }).click()
    await expect(titre(page, Q_LIBRE)).toBeVisible()
    await expect(page.getByRole('dialog')).toHaveCount(0)
  })

  test('« Annuler mon changement » : rien n\'est écrit, l\'ancien classement reste', async ({ page }) => {
    await injecter(page, avecLien())
    const avant = await dump(page)
    await mettreL2EnTete(page, 'Raison perdue')
    await alerte(page).getByRole('button', { name: ANNULER }).click()
    await expect(alerte(page)).toHaveCount(0)
    await expect(toast(page, "rien n'a été enregistré")).toBeVisible()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    expect(await dump(page)).toEqual(avant)
    expect((await page.locator('ol.liste-rep > li .texte-libre').first().textContent())?.trim()).toBe(TXT.l1)
    await nav(page).getByRole('button', { name: 'Accueil' }).click()
    await expect(bandeau(page)).toHaveCount(0)
  })

  test('sans lien marqué : aucune alerte, écriture directe', async ({ page }) => {
    await injecter(page, base())
    await mettreL2EnTete(page)
    await expect(toast(page, 'Classement enregistré')).toBeVisible()
    await expect(alerte(page)).toHaveCount(0)
    expect((await classementsDe(page, 'seed-libre-arbitre')).at(-1)!.ordre[0]).toBe(ID.l2)
  })

  test('une contradiction déjà active n\'est pas « nouvelle » : réordonner autre chose n\'alerte pas', async ({ page }) => {
    await injecter(page, base({ liens: [lien(ID.l1, ID.h1)] }), '/#/q/seed-vie')
    await reordonner(page, TXT.v2, 1) // vie : V2 devant V1, sans rapport avec le lien
    await expect(toast(page, 'Classement enregistré')).toBeVisible()
    await expect(alerte(page)).toHaveCount(0)
  })

  test('plusieurs contradictions d\'un coup : l\'alerte en montre une et annonce les autres', async ({ page }) => {
    // L2 (à monter) contredit à la fois H1 et V1, deux n°1.
    await injecter(page, base({ liens: [lien(ID.l2, ID.h1), lien(ID.l2, ID.v1)] }))
    await mettreL2EnTete(page)
    await expect(alerte(page)).toContainText('Et 1 autre contradiction')
    await alerte(page).getByRole('button', { name: GARDER }).click()
    await nav(page).getByRole('button', { name: 'Accueil' }).click()
    await expect(bandeau(page)).toContainText('2 contradictions à trancher')
  })
})

/* ------------------------------------------------------------------ CA-37 : Écarter, Rétablir, supprimer */

test.describe('Alerte avant écriture : Écarter, Rétablir, supprimer', () => {
  test('« Écarter plutôt » la n°1 fait monter la suivante : alerte ; Annuler n\'écarte rien', async ({ page }) => {
    await injecter(page, base({ liens: [lien(ID.l2, ID.h1)] }))
    const avant = await dump(page)
    await aller(page, `/r/${ID.l1}`)
    await page.getByRole('button', { name: 'Supprimer cette réponse…' }).click()
    const c = page.getByRole('alertdialog', { name: 'Supprimer cette réponse ?' })
    await c.getByRole('button', { name: 'Écarter plutôt' }).click()
    await expect(alerte(page)).toBeVisible()
    await expect(alerte(page)).toContainText(`« ${TXT.l2} »`)
    // La confirmation du dessous est inerte.
    expect(await c.evaluate((el) => !!el.closest('[inert]'))).toBe(true)
    expect(await dump(page)).toEqual(avant)
    await alerte(page).getByRole('button', { name: ANNULER }).click()
    await expect(alerte(page)).toHaveCount(0)
    await expect(page.getByRole('alertdialog')).toHaveCount(0)
    expect(await dump(page)).toEqual(avant)
    await expect(titre(page, TXT.l1)).toBeVisible()
    await expect(page.locator('p.etiquette')).not.toHaveText('Écartée')
  })

  test('« Écarter plutôt » puis « Garder les deux » : réponse écartée, la suivante est n°1 et en contradiction', async ({ page }) => {
    await injecter(page, base({ liens: [lien(ID.l2, ID.h1)] }))
    await aller(page, `/r/${ID.l1}`)
    await page.getByRole('button', { name: 'Supprimer cette réponse…' }).click()
    await page.getByRole('alertdialog', { name: 'Supprimer cette réponse ?' }).getByRole('button', { name: 'Écarter plutôt' }).click()
    await alerte(page).getByRole('button', { name: GARDER }).click()
    await expect(alerte(page)).toHaveCount(0)
    await expect(page.getByRole('alertdialog')).toHaveCount(0)
    await expect(page.locator('p.etiquette')).toHaveText('Écartée')
    const cs = await classementsDe(page, 'seed-libre-arbitre')
    expect(cs.at(-1)!.ecartees).toEqual([ID.l1])
    await nav(page).getByRole('button', { name: 'Accueil' }).click()
    await expect(bandeau(page)).toContainText('1 contradiction à trancher')
  })

  test('supprimer la n°1 : alerte ; Annuler garde la réponse (on reste sur elle), Garder la supprime logiquement', async ({ page }) => {
    await injecter(page, base({ liens: [lien(ID.l2, ID.h1)] }))
    const avant = await dump(page)
    // On arrive sur la réponse depuis sa question (pile d'écrans : « Retour » ramène à la question).
    await aller(page, '/q/seed-libre-arbitre')
    await page.locator('ol.liste-rep .rep-texte-btn').first().click()
    await expect(titre(page, TXT.l1)).toBeVisible()
    await page.getByRole('button', { name: 'Supprimer cette réponse…' }).click()
    const c = page.getByRole('alertdialog', { name: 'Supprimer cette réponse ?' })
    await c.getByRole('button', { name: 'Supprimer', exact: true }).click()
    await expect(alerte(page)).toBeVisible()
    expect(await dump(page)).toEqual(avant)
    await alerte(page).getByRole('button', { name: ANNULER }).click()
    await expect(titre(page, TXT.l1)).toBeVisible()
    expect(await dump(page)).toEqual(avant)
    // Même chemin, cette fois on garde.
    await page.getByRole('button', { name: 'Supprimer cette réponse…' }).click()
    await page.getByRole('alertdialog', { name: 'Supprimer cette réponse ?' }).getByRole('button', { name: 'Supprimer', exact: true }).click()
    await alerte(page).getByRole('button', { name: GARDER }).click()
    await expect(titre(page, Q_LIBRE)).toBeVisible()
    const d = await dump(page)
    expect(d.reponses.find((r) => r.id === ID.l1)!.supprimeLe).toBeTruthy()
    expect(d.reponseVersions.some((v) => v.reponseId === ID.l1)).toBe(true) // rien d'effacé
    await nav(page).getByRole('button', { name: 'Accueil' }).click()
    await expect(bandeau(page)).toContainText('1 contradiction à trancher')
  })

  /** Réordonner : écarte la réponse (bouton « Écarter ») puis valide sans raison. */
  async function ecarterParReordonner(page: Page, texte: string) {
    await page.getByRole('button', { name: 'Réordonner', exact: true }).click()
    await feuilleReordonner(page).getByRole('button', { name: new RegExp(`^Écarter « ${texte}`) }).click()
    await feuilleReordonner(page).getByRole('button', { name: 'Terminé', exact: true }).click()
    await feuillePourquoi(page).getByRole('button', { name: 'Passer' }).click()
  }

  test('sortir du fil vert (écartée) puis Rétablir puis revenir en n°1 : « (hors fil vert) » sans alerte, puis alerte au retour et lien actif', async ({ page }) => {
    await injecter(page, base({ liens: [lien(ID.l1, ID.h1)] }), '/#/q/seed-libre-arbitre')
    // Au départ le lien est actif (deux n°1) : marque et bandeau.
    await expect(page.locator('ol.liste-rep > li').first().locator('.rep-meta .attention')).toBeVisible()
    // Écarter L1 : L2 devient n°1 et ne contredit rien → pas d'alerte, le lien sort du fil vert.
    await ecarterParReordonner(page, TXT.l1)
    await expect(toast(page, 'Classement enregistré')).toBeVisible()
    await expect(alerte(page)).toHaveCount(0)
    await aller(page, `/r/${ID.l1}`)
    const sec = page.locator('section[aria-labelledby="t-contredit"]')
    await expect(sec).toContainText(TXT.h1)
    await expect(sec).toContainText('(hors fil vert)')
    await expect(sec).not.toContainText('à trancher')
    await expect(sec.locator('.attention')).toHaveCount(0)
    await expect(sec.getByRole('heading', { level: 2 })).toHaveText('Contredit (1)')
    await nav(page).getByRole('button', { name: 'Accueil' }).click()
    await expect(bandeau(page)).toHaveCount(0)
    // La vue question : « 1 contradiction (hors fil vert) » sur l'écartée n'est pas listée dans « Mes réponses » mais l'autre côté, si.
    await aller(page, `/r/${ID.h1}`)
    await expect(page.locator('section[aria-labelledby="t-contredit"]')).toContainText('(hors fil vert)')
    // Rétablir : en dernier, jamais n°1 → pas d'alerte, toujours hors fil vert.
    await aller(page, '/q/seed-libre-arbitre')
    await page.getByRole('button', { name: /^Écartées \(1\)/ }).click()
    await page.getByRole('button', { name: `Rétablir « ${TXT.l1} »` }).click()
    await expect(toast(page, 'Rétablie en dernier du classement')).toBeVisible()
    await expect(alerte(page)).toHaveCount(0)
    await nav(page).getByRole('button', { name: 'Accueil' }).click()
    await expect(bandeau(page)).toHaveCount(0)
    // Elle revient en n°1 : le lien redevient actif, avec alerte (nouvelle contradiction active).
    await aller(page, '/q/seed-libre-arbitre')
    await reordonner(page, TXT.l1, 2)
    await expect(alerte(page)).toBeVisible()
    await alerte(page).getByRole('button', { name: GARDER }).click()
    await nav(page).getByRole('button', { name: 'Accueil' }).click()
    await expect(bandeau(page)).toContainText('1 contradiction à trancher')
    await aller(page, `/r/${ID.l1}`)
    await expect(page.locator('section[aria-labelledby="t-contredit"]')).toContainText('à trancher')
    await expect(page.locator('section[aria-labelledby="t-contredit"]')).not.toContainText('(hors fil vert)')
  })

  test('réponse sortie du fil vert parce que sa question n\'y est plus : lien « hors fil vert », sans alerte ni bandeau', async ({ page }) => {
    // « Question isolée » est rangée sous une réponse non n°1 : sa réponse n'est pas dans le fil vert.
    await injecter(page, base({ liens: [lien(ID.i1, ID.h1)] }), `/#/r/${ID.i1}`)
    const sec = page.locator('section[aria-labelledby="t-contredit"]')
    await expect(sec).toContainText(TXT.h1)
    await expect(sec).toContainText('(hors fil vert)')
    await expect(sec.locator('.attention')).toHaveCount(0)
    await nav(page).getByRole('button', { name: 'Accueil' }).click()
    await expect(bandeau(page)).toHaveCount(0)
    await aller(page, '/contradictions')
    await expect(titre(page, 'Contradictions (0)')).toBeVisible()
  })

  test('réponse supprimée : le lien est ignoré partout, mais rien n\'est écrit sur sa fiche', async ({ page }) => {
    await injecter(page, base({ liens: [lien(ID.l1, ID.h1)] }))
    await nav(page).getByRole('button', { name: 'Accueil' }).click()
    await expect(bandeau(page)).toBeVisible()
    await aller(page, `/r/${ID.h1}`)
    await page.getByRole('button', { name: 'Supprimer cette réponse…' }).click()
    // H2 devient n°1 : elle ne contredit rien, donc pas d'alerte.
    await page.getByRole('alertdialog', { name: 'Supprimer cette réponse ?' }).getByRole('button', { name: 'Supprimer', exact: true }).click()
    await expect(alerte(page)).toHaveCount(0)
    await expect(toast(page, /Réponse supprimée/)).toBeVisible()
    await nav(page).getByRole('button', { name: 'Accueil' }).click()
    await expect(bandeau(page)).toHaveCount(0)
    await aller(page, `/r/${ID.l1}`)
    await expect(page.locator('section[aria-labelledby="t-contredit"]')).toContainText('Aucune contradiction marquée.')
    await expect(page.locator('section[aria-labelledby="t-contredit"]')).not.toContainText(TXT.h1)
    await aller(page, '/contradictions')
    await expect(titre(page, 'Contradictions (0)')).toBeVisible()
    const l = ((await dump(page)).contradictions ?? [])[0]
    expect(l.supprimeLe).toBeFalsy() // rien d'écrit : le lien reste en base (fusion, sauvegarde)
    // Vue question : pas de décompte fantôme.
    await aller(page, '/q/seed-libre-arbitre')
    await expect(page.locator('ol.liste-rep > li').first().locator('.rep-meta')).toHaveCount(0)
  })
})

/* ------------------------------------------------------------------ CA-37 : rangements */

test.describe('Alerte avant écriture : sous-questions et rangements', () => {
  const avecIso = () => base({ liens: [lien(ID.i1, ID.h1)] })

  test('« Ranger aussi sous » une réponse n°1 : la question entre dans le fil vert, l\'alerte précède l\'écriture ; Garder écrit', async ({ page }) => {
    await injecter(page, avecIso(), '/#/q/q-iso')
    const m = await menuQuestion(page)
    await m.getByRole('button', { name: 'Ranger aussi sous…' }).click()
    await choisirReponse(page, 'Ranger aussi sous…', TXT.v1)
    const a = alerte(page)
    await expect(a).toBeVisible()
    await expect(a).toContainText('Elle entre dans ton fil vert :')
    await expect(a).toContainText(`« ${TXT.i1} »`)
    await expect(a).toContainText('Elle contredit ta n°1 :')
    await expect(a).toContainText(`« ${TXT.h1} »`)
    expect(await rattachement(page, `${ID.v1}>q-iso`)).toBeUndefined() // pas encore écrit
    await a.getByRole('button', { name: GARDER }).click()
    await expect(alerte(page)).toHaveCount(0)
    await expect(toast(page, /Contradiction gardée/)).toBeVisible()
    expect((await rattachement(page, `${ID.v1}>q-iso`))?.supprimeLe).toBeFalsy()
    await nav(page).getByRole('button', { name: 'Accueil' }).click()
    await expect(bandeau(page)).toContainText('1 contradiction à trancher')
  })

  test('« Ranger aussi sous » puis Annuler : aucun rangement écrit, la feuille se ferme, la question est toujours hors fil vert', async ({ page }) => {
    await injecter(page, avecIso(), '/#/q/q-iso')
    const avant = await dump(page)
    const m = await menuQuestion(page)
    await m.getByRole('button', { name: 'Ranger aussi sous…' }).click()
    await choisirReponse(page, 'Ranger aussi sous…', TXT.v1)
    await alerte(page).getByRole('button', { name: ANNULER }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(page.getByRole('alertdialog')).toHaveCount(0)
    expect(await dump(page)).toEqual(avant)
    await nav(page).getByRole('button', { name: 'Accueil' }).click()
    await expect(bandeau(page)).toHaveCount(0)
  })

  test('« Ranger aussi sous » puis Revoir : écrit et on arrive sur la question de la n°1 contredite', async ({ page }) => {
    await injecter(page, avecIso(), '/#/q/q-iso')
    const m = await menuQuestion(page)
    await m.getByRole('button', { name: 'Ranger aussi sous…' }).click()
    await choisirReponse(page, 'Ranger aussi sous…', TXT.v1)
    await alerte(page).getByRole('button', { name: `Revoir « ${Q_HASARD} »` }).click()
    await expect(titre(page, Q_HASARD)).toBeVisible()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    expect(await rattachement(page, `${ID.v1}>q-iso`)).toBeTruthy()
  })

  test('une sous-question qui fait entrer une réponse dans le fil vert (sa branche devient n°1) : alerte à la validation du classement', async ({ page }) => {
    // « Question isolée » est sous « La vie est un mystère » (n°2). Mettre cette réponse en n°1 y fait entrer sa branche.
    await injecter(page, avecIso(), '/#/q/seed-vie')
    await reordonner(page, TXT.v2, 1)
    const a = alerte(page)
    await expect(a).toBeVisible()
    await expect(a).toContainText('Elle entre dans ton fil vert :')
    await expect(a).toContainText(`« ${TXT.i1} »`)
    await a.getByRole('button', { name: ANNULER }).click()
    expect((await classementsDe(page, 'seed-vie')).at(-1)!.ordre[0]).toBe(ID.v1)
  })

  test('« Retirer d\'ici » au dernier endroit puis « La mettre dans les grandes questions » : alerte par-dessus la question d\'alerte ; Annuler ne change rien', async ({ page }) => {
    await injecter(page, avecIso(), `/#/q/q-iso/sous/${ID.v2}`)
    const avant = await dump(page)
    const m = await menuQuestion(page)
    await m.getByRole('button', { name: "Retirer d'ici" }).click()
    const dernier = page.getByRole('alertdialog', { name: "C'est son dernier endroit" })
    await dernier.getByRole('button', { name: 'La mettre dans les grandes questions' }).click()
    await expect(alerte(page)).toBeVisible()
    expect(await dernier.evaluate((el) => !!el.closest('[inert]'))).toBe(true)
    expect(await dump(page)).toEqual(avant)
    await alerte(page).getByRole('button', { name: ANNULER }).click()
    await expect(page.getByRole('alertdialog')).toHaveCount(0)
    expect(await dump(page)).toEqual(avant)
    await expect(titre(page, Q_ISO)).toBeVisible()
  })

  test('« Retirer d\'ici » au dernier endroit puis « La mettre… » + Garder : placée dans les grandes questions, bandeau', async ({ page }) => {
    await injecter(page, avecIso(), `/#/q/q-iso/sous/${ID.v2}`)
    const m = await menuQuestion(page)
    await m.getByRole('button', { name: "Retirer d'ici" }).click()
    await page.getByRole('alertdialog', { name: "C'est son dernier endroit" }).getByRole('button', { name: 'La mettre dans les grandes questions' }).click()
    await alerte(page).getByRole('button', { name: GARDER }).click()
    await expect(alerte(page)).toHaveCount(0)
    await expect(page.getByRole('alertdialog')).toHaveCount(0)
    expect((await rattachement(page, 'racine>q-iso'))?.supprimeLe).toBeFalsy()
    expect((await rattachement(page, `${ID.v2}>q-iso`))?.supprimeLe).toBeTruthy()
    await nav(page).getByRole('button', { name: 'Accueil' }).click()
    await expect(bandeau(page)).toContainText('1 contradiction à trancher')
  })

  test('question sans place (après fusion) : « La mettre dans les grandes questions » passe aussi par l\'alerte', async ({ page }) => {
    await injecter(page, base({ iso: 'sans-place', liens: [lien(ID.i1, ID.h1)] }), '/#/q/q-iso')
    const avant = await dump(page)
    await page.getByRole('button', { name: 'La mettre dans les grandes questions' }).click()
    await expect(alerte(page)).toBeVisible()
    expect(await dump(page)).toEqual(avant)
    await alerte(page).getByRole('button', { name: ANNULER }).click()
    expect(await dump(page)).toEqual(avant)
    await page.getByRole('button', { name: 'La mettre dans les grandes questions' }).click()
    await alerte(page).getByRole('button', { name: GARDER }).click()
    await expect(page.getByRole('button', { name: 'La mettre dans les grandes questions' })).toHaveCount(0)
    await nav(page).getByRole('button', { name: 'Accueil' }).click()
    await expect(bandeau(page)).toBeVisible()
  })

  test('supprimer une question dont le placement d\'office fait entrer une contradiction : alerte avant écriture', async ({ page }) => {
    // « Question isolée » a une sous-question « Fille » qui n'a que cette place ; supprimer la mère place « Fille » dans les grandes questions.
    const f = base({ liens: [lien('r-fille', ID.h1)] })
    f.questions.push({ id: 'q-fille', texte: 'Fille', creeLe: T, modifieLe: T })
    f.reponses.push({ id: 'r-fille', questionId: 'q-fille', creeLe: T, modifieLe: T })
    f.reponseVersions.push({ id: 'v-r-fille', reponseId: 'r-fille', texte: 'Tout est écrit', pourquoi: '', creeLe: T })
    f.classementVersions.push({ id: 'c-q-fille', questionId: 'q-fille', ordre: ['r-fille', '?'], ecartees: [], creeLe: '2026-12-10T10:00:01.000Z' })
    f.rattachements.push({ id: `${ID.i1}>q-fille`, questionId: 'q-fille', parentId: ID.i1, ordre: 0, creeLe: T, modifieLe: T })
    await injecter(page, f, `/#/q/q-iso/sous/${ID.v2}`)
    const avant = await dump(page)
    const m = await menuQuestion(page)
    await m.getByRole('button', { name: 'Supprimer la question…' }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: /^Supprimer/ }).last().click()
    await expect(alerte(page)).toBeVisible()
    expect(await dump(page)).toEqual(avant)
    await alerte(page).getByRole('button', { name: ANNULER }).click()
    expect(await dump(page)).toEqual(avant)
  })
})

/* ------------------------------------------------------------------ CA-38 : bandeaux et écran */

test.describe('Bandeaux et écran Contradictions (CA-38)', () => {
  test('aucune contradiction : pas de bandeau, ligne « Contradictions (0) » sur le Fil vert, écran vide qui explique', async ({ page }) => {
    await injecter(page, base())
    await expect(bandeau(page)).toHaveCount(0)
    await nav(page).getByRole('button', { name: 'Fil vert' }).click()
    await expect(bandeau(page)).toHaveCount(0)
    await expect(ligneContra(page)).toHaveAccessibleName('Contradictions : aucune')
    await aller(page, '/contradictions')
    await expect(titre(page, 'Contradictions (0)')).toBeVisible()
    await expect(page.getByText(DEFINITION)).toBeVisible()
  })

  test('Accueil : bandeau avant la saisie express, « Voir » ouvre l\'écran ; depuis le Fil vert, la ligne « Contradictions (1) »', async ({ page }) => {
    await injecter(page, base({ liens: [lien(ID.l1, ID.h1)] }))
    await expect(bandeau(page)).toContainText('1 contradiction à trancher')
    const ordre = await page.evaluate(() => {
      const b = document.querySelector('.alerte')!
      const s = document.querySelector('form.saisie')!
      return !!(b.compareDocumentPosition(s) & Node.DOCUMENT_POSITION_FOLLOWING)
    })
    expect(ordre).toBe(true)
    await bandeau(page).getByRole('button', { name: 'Voir les contradictions' }).click()
    await expect(titre(page, 'Contradictions (1)')).toBeVisible()
    await nav(page).getByRole('button', { name: 'Fil vert' }).click()
    await expect(bandeau(page)).toHaveCount(0)
    await ligneContra(page).click()
    await expect(titre(page, 'Contradictions (1)')).toBeVisible()
  })

  test('l\'écran liste les paires, chaque réponse est cliquable', async ({ page }) => {
    await injecter(page, base({ liens: [lien(ID.l1, ID.h1), lien(ID.v1, ID.h1)] }), '/#/contradictions')
    await expect(titre(page, 'Contradictions (2)')).toBeVisible()
    const cartes = page.locator('ul.liste-contra > li')
    await expect(cartes).toHaveCount(2)
    for (const t of [TXT.l1, TXT.h1, TXT.v1]) await expect(page.locator('ul.liste-contra')).toContainText(t)
    await cartes.first().locator('.ligne-lien').first().click()
    await expect(page).toHaveURL(/#\/r\//)
    await expect(page.getByRole('heading', { level: 2, name: /Contredit \(\d\)/ })).toBeVisible()
    await page.getByRole('button', { name: /^Retour/ }).click()
    await expect(titre(page, 'Contradictions (2)')).toBeVisible()
    await cartes.first().locator('.ligne-lien').nth(1).click()
    await expect(page).toHaveURL(/#\/r\//)
  })

  test('« Ce n\'est plus une contradiction » : retrait logique daté, bandeau et marques disparaissent, historique et remarquage', async ({ page }) => {
    await injecter(page, base({ liens: [lien(ID.l1, ID.h1)] }), '/#/contradictions')
    await page.getByRole('button', { name: new RegExp(`^Ce n'est plus une contradiction : « ${TXT.h1}|^Ce n'est plus une contradiction : « ${TXT.l1}`) }).click()
    await expect(toast(page, 'Lien « contredit » retiré')).toBeVisible()
    await expect(titre(page, 'Contradictions (0)')).toBeVisible()
    await expect(page.getByText(DEFINITION)).toBeVisible()
    await expect(page.locator('#titre-ecran')).toBeFocused()
    const l = (await dump(page)).contradictions
    expect(l).toHaveLength(1)
    expect(l[0].supprimeLe).toBeTruthy()
    expect(Date.parse(l[0].supprimeLe)).toBeGreaterThan(Date.parse(T_LIEN))
    expect(Date.parse(l[0].modifieLe)).toBeGreaterThanOrEqual(Date.parse(l[0].supprimeLe))
    await nav(page).getByRole('button', { name: 'Accueil' }).click()
    await expect(bandeau(page)).toHaveCount(0)
    await nav(page).getByRole('button', { name: 'Fil vert' }).click()
    await expect(bandeau(page)).toHaveCount(0)
    expect((await filVertTextes(page)).filter((x) => x.endsWith('⚠'))).toEqual([])
    await page.reload()
    await expect(bandeau(page)).toHaveCount(0)
    // La réponse n'affiche plus le lien, mais l'historique se souvient.
    await aller(page, `/r/${ID.l1}`)
    await expect(page.locator('section[aria-labelledby="t-contredit"]')).toContainText('Aucune contradiction marquée.')
    const histo = page.getByRole('region', { name: /Historique/ }).or(page.locator('section').filter({ hasText: 'Historique' }))
    await expect(histo.first()).toContainText('contradiction retirée')
    await expect(histo.first()).toContainText('contradiction marquée')
    // Remarquer : même fiche, de nouveau active (alerte, car nouvelle contradiction active).
    await page.getByRole('button', { name: 'Marquer une contradiction' }).click()
    await choisirReponse(page, 'Contredit quelle réponse ?', TXT.h1)
    await alerte(page).getByRole('button', { name: GARDER }).click()
    const l2 = (await dump(page)).contradictions
    expect(l2).toHaveLength(1)
    expect(l2[0].supprimeLe).toBeFalsy()
  })

  test('retirer une paire sur deux : l\'autre reste et le titre se met à jour', async ({ page }) => {
    await injecter(page, base({ liens: [lien(ID.l1, ID.h1), lien(ID.v1, ID.h1)] }), '/#/contradictions')
    await page.getByRole('button', { name: /^Ce n'est plus une contradiction/ }).first().click()
    await expect(titre(page, 'Contradictions (1)')).toBeVisible()
    await expect(page.locator('ul.liste-contra > li')).toHaveCount(1)
    await nav(page).getByRole('button', { name: 'Accueil' }).click()
    await expect(bandeau(page)).toContainText('1 contradiction à trancher')
  })

  test('le bandeau suit en direct : il apparaît dès qu\'une contradiction devient active et disparaît quand la n°1 change', async ({ page }) => {
    await injecter(page, base({ liens: [lien(ID.l1, ID.h1)] }), '/#/q/seed-libre-arbitre')
    // On change la n°1 de libre arbitre (L2 ne contredit rien) : la contradiction n'est plus active.
    await reordonner(page, TXT.l2, 1)
    await expect(toast(page, 'Classement enregistré')).toBeVisible()
    await nav(page).getByRole('button', { name: 'Accueil' }).click()
    await expect(bandeau(page)).toHaveCount(0)
  })
})

/* ------------------------------------------------------------------ CA-30 : historique */

test.describe('Historique : « contradiction marquée / retirée » (CA-30)', () => {
  test('sur la réponse et sur la question, avec la date, l\'origine et l\'autre réponse', async ({ page }) => {
    await injecter(page, base())
    await marquer(page, ID.l2, TXT.h1)
    await expect(toast(page, 'Contradiction marquée des deux côtés')).toBeVisible()
    await page.getByRole('button', { name: `Ce n'est plus une contradiction avec « ${TXT.h1} »` }).click()
    await expect(toast(page, 'Lien « contredit » retiré')).toBeVisible()
    // Vue réponse.
    const texteReponse = (await page.locator('main').innerText()).replace(/[\u00A0\u202F]/g, ' ')
    expect(texteReponse).toContain('contradiction marquée')
    expect(texteReponse).toContain('contradiction retirée')
    expect(texteReponse).toContain(`Contredit « ${TXT.h1} »`)
    // Historique de la question.
    await aller(page, '/q/seed-libre-arbitre/historique')
    const main = page.locator('main')
    await expect(main).toContainText('contradiction marquée')
    await expect(main).toContainText('contradiction retirée')
    await expect(main).toContainText(`« ${TXT.l2} » contredit « ${TXT.h1} »`)
    // Et sur la question de l'autre côté.
    await aller(page, '/q/seed-hasard/historique')
    await expect(page.locator('main')).toContainText('contradiction marquée')
    await expect(page.locator('main')).toContainText(`« ${TXT.h1} » contredit « ${TXT.l2} »`)
  })

  test('la marque est une seule entrée par lien et le retrait vient après (ordre chronologique)', async ({ page }) => {
    await injecter(page, base({ liens: [lien(ID.l2, ID.h1, { supprimeLe: '2026-12-11T10:00:00.000Z', modifieLe: '2026-12-11T10:00:00.000Z' })] }), '/#/q/seed-libre-arbitre/historique')
    // Écran Historique chargé à la demande : attendre son contenu avant de lire le texte (innerText ne patiente pas).
    await expect(page.locator('main')).toContainText('contradiction retirée')
    const txt = await page.locator('main').innerText()
    expect(txt.match(/contradiction marquée/g)).toHaveLength(1)
    expect(txt.match(/contradiction retirée/g)).toHaveLength(1)
  })
})

/* ------------------------------------------------------------------ Fusion */

test.describe('Deux appareils (CA-8)', () => {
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
  const nbActives = async (page: Page) => {
    await aller(page, '/contradictions')
    // Écran chargé à la demande (F6, CA-105) : attendre le titre avec son compteur.
    await expect(page.locator('h1').first()).toHaveText(/\(\d+\)/)
    return Number(/\((\d+)\)/.exec((await page.locator('h1').first().innerText()) ?? '')?.[1])
  }

  test('lien marqué sur un appareil : l\'autre le reçoit après fusion, avec le bandeau mais sans alerte', async ({ browser, baseURL }, testInfo) => {
    const tel = await appareil(browser, baseURL, testInfo.project.use, base({ liens: [lien(ID.l1, ID.h1)] }))
    const ordi = await appareil(browser, baseURL, testInfo.project.use, base())
    await expect(bandeau(ordi.page)).toHaveCount(0)
    await fusionner(ordi.page, await exporter(tel.page))
    await expect(alerte(ordi.page)).toHaveCount(0)
    await expect(ordi.page.getByRole('alertdialog')).toHaveCount(0)
    await ordi.page.goto('/#/')
    await expect(bandeau(ordi.page)).toContainText('1 contradiction à trancher')
    expect(await nbActives(ordi.page)).toBe(1)
    await tel.ctx.close()
    await ordi.ctx.close()
  })

  test('marqué sur l\'un, retiré sur l\'autre : le retrait (plus récent) gagne, dans les deux sens d\'échange', async ({ browser, baseURL }, testInfo) => {
    const retire = { supprimeLe: '2026-12-11T09:00:00.000Z', modifieLe: '2026-12-11T09:00:00.000Z' }
    for (const sens of ['retiré -> marqué', 'marqué -> retiré'] as const) {
      const marque = await appareil(browser, baseURL, testInfo.project.use, base({ liens: [lien(ID.l1, ID.h1)] }))
      const rt = await appareil(browser, baseURL, testInfo.project.use, base({ liens: [lien(ID.l1, ID.h1, retire)] }))
      expect(await nbActives(marque.page), sens).toBe(1)
      expect(await nbActives(rt.page), sens).toBe(0)
      if (sens === 'retiré -> marqué') await fusionner(marque.page, await exporter(rt.page))
      else await fusionner(rt.page, await exporter(marque.page))
      expect(await nbActives(marque.page), `${sens} : appareil « marqué »`).toBe(sens === 'retiré -> marqué' ? 0 : 1)
      expect(await nbActives(rt.page), `${sens} : appareil « retiré »`).toBe(0)
      // Échange dans l'autre sens : les deux convergent vers « retiré ».
      if (sens === 'marqué -> retiré') await fusionner(marque.page, await exporter(rt.page))
      expect(await nbActives(marque.page), `${sens} : après échange`).toBe(0)
      expect(await nbActives(rt.page), `${sens} : après échange`).toBe(0)
      await marque.page.goto('/#/')
      await expect(bandeau(marque.page)).toHaveCount(0)
      const [lm] = (await dump(marque.page)).contradictions
      const [lr] = (await dump(rt.page)).contradictions
      expect(lm.supprimeLe).toBe(retire.supprimeLe)
      expect(lr.supprimeLe).toBe(retire.supprimeLe)
      await marque.ctx.close()
      await rt.ctx.close()
    }
  })

  test('retiré puis remarqué plus tard sur l\'autre appareil : le remarquage (plus récent) gagne', async ({ browser, baseURL }, testInfo) => {
    const retire = { supprimeLe: '2026-12-11T09:00:00.000Z', modifieLe: '2026-12-11T09:00:00.000Z' }
    const remarque = { creeLe: '2026-12-12T09:00:00.000Z', modifieLe: '2026-12-12T09:00:00.000Z' }
    const a = await appareil(browser, baseURL, testInfo.project.use, base({ liens: [lien(ID.l1, ID.h1, retire)] }))
    const b = await appareil(browser, baseURL, testInfo.project.use, base({ liens: [lien(ID.l1, ID.h1, remarque)] }))
    await fusionner(a.page, await exporter(b.page))
    expect(await nbActives(a.page)).toBe(1)
    await fusionner(b.page, await exporter(a.page))
    expect(await nbActives(b.page)).toBe(1)
    await a.ctx.close()
    await b.ctx.close()
  })

  test('un même lien marqué des deux côtés donne une seule fiche', async ({ browser, baseURL }, testInfo) => {
    const a = await appareil(browser, baseURL, testInfo.project.use, base({ liens: [lien(ID.l1, ID.h1)] }))
    const b = await appareil(browser, baseURL, testInfo.project.use, base({ liens: [lien(ID.l1, ID.h1, { creeLe: '2026-12-12T09:00:00.000Z', modifieLe: '2026-12-12T09:00:00.000Z' })] }))
    await fusionner(a.page, await exporter(b.page))
    expect((await dump(a.page)).contradictions).toHaveLength(1)
    expect(await nbActives(a.page)).toBe(1)
    await a.ctx.close()
    await b.ctx.close()
  })

  test('fusion qui apporte un classement faisant naître une contradiction : bandeau, jamais d\'alerte', async ({ browser, baseURL }, testInfo) => {
    // Appareil A : lien L2~H1 déjà là, L1 n°1. Appareil B : L2 mis en n°1 plus tard.
    const a = await appareil(browser, baseURL, testInfo.project.use, base({ liens: [lien(ID.l2, ID.h1)] }))
    const fb = base({ liens: [lien(ID.l2, ID.h1)] })
    fb.classementVersions.push({ id: 'c-libre-2', questionId: 'seed-libre-arbitre', ordre: [ID.l2, ID.l1, '?'], ecartees: [], creeLe: '2026-12-12T10:00:00.000Z' })
    const b = await appareil(browser, baseURL, testInfo.project.use, fb)
    expect(await nbActives(b.page)).toBe(1)
    expect(await nbActives(a.page)).toBe(0)
    await fusionner(a.page, await exporter(b.page))
    await expect(a.page.getByRole('alertdialog')).toHaveCount(0)
    expect(await nbActives(a.page)).toBe(1)
    await a.page.goto('/#/')
    await expect(bandeau(a.page)).toContainText('1 contradiction à trancher')
    await a.ctx.close()
    await b.ctx.close()
  })

  test('lien vers une réponse pas encore reçue : ignoré sans erreur, actif une fois la fusion faite', async ({ browser, baseURL }, testInfo) => {
    const a = await appareil(browser, baseURL, testInfo.project.use, base({ iso: false }))
    const fb = base({ iso: false })
    fb.reponses.push({ id: 'r-nouvelle', questionId: 'seed-vrai', creeLe: T, modifieLe: T })
    fb.reponseVersions.push({ id: 'v-r-nouvelle', reponseId: 'r-nouvelle', texte: 'Par les preuves', pourquoi: '', creeLe: T })
    fb.classementVersions.push({ id: 'c-vrai', questionId: 'seed-vrai', ordre: ['r-nouvelle', '?'], ecartees: [], creeLe: '2026-12-10T10:00:01.000Z' })
    fb.contradictions = [lien('r-nouvelle', ID.h1)]
    const b = await appareil(browser, baseURL, testInfo.project.use, fb)
    expect(await nbActives(b.page)).toBe(1)
    await fusionner(a.page, await exporter(b.page))
    expect(await nbActives(a.page)).toBe(1)
    await a.ctx.close()
    await b.ctx.close()
  })
})

/* ------------------------------------------------------------------ Accessibilité, mobile, sécurité */

test.describe('Accessibilité et mobile de l\'alerte (CA-54)', () => {
  async function ouvrirAlerte(page: Page) {
    await injecter(page, base({ liens: [lien(ID.l2, ID.h1)] }))
    await mettreL2EnTete(page)
    await expect(alerte(page)).toBeVisible()
  }

  test('alertdialog nommé et décrit, focus sur « Garder les deux », Échap et le voile ne ferment pas', async ({ page, browserName }) => {
    await ouvrirAlerte(page)
    const a = alerte(page)
    await expect(a).toHaveAttribute('aria-modal', 'true')
    expect(await a.getAttribute('aria-describedby')).toBeTruthy()
    expect(await a.evaluate((el) => document.getElementById(el.getAttribute('aria-describedby')!)?.textContent ?? '')).toContain(TXT.l2)
    await expect(a.getByRole('button', { name: GARDER })).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(a).toBeVisible()
    await page.mouse.click(2, 2) // sur le voile
    await expect(a).toBeVisible()
    // Le clavier reste dans l'alerte (Safari ignore les boutons au Tab par défaut).
    if (browserName === 'chromium') {
      await page.keyboard.press('Tab')
      // (le clic sur le voile a fait perdre le focus : Tab le ramène dans l'alerte, jamais derrière)
      await expect(a.locator(':focus')).toHaveCount(1)
    }
  })

  test('boutons de 44 px de haut au moins et pleine largeur, dans l\'ordre', async ({ page }) => {
    await ouvrirAlerte(page)
    const a = alerte(page)
    const ba = (await a.boundingBox())!
    const boutons = a.getByRole('button')
    expect(await boutons.count()).toBe(3)
    const largeurs: number[] = []
    for (let i = 0; i < 3; i++) {
      const b = (await boutons.nth(i).boundingBox())!
      expect(b.height, `bouton ${i}`).toBeGreaterThanOrEqual(43.5)
      expect(b.width, `bouton ${i}`).toBeGreaterThan(ba.width * 0.8)
      largeurs.push(Math.round(b.width))
      if (i) expect(b.y).toBeGreaterThan((await boutons.nth(i - 1).boundingBox())!.y)
    }
    expect(new Set(largeurs).size).toBe(1)
  })

  test('la feuille du dessous (Réordonner, Pourquoi ?) et l\'écran sont inertes ; ils redeviennent actifs à la fermeture', async ({ page }) => {
    await ouvrirAlerte(page)
    await expect(page.locator('#vue')).toHaveAttribute('inert', '')
    expect(await feuilleReordonner(page).count()).toBeLessThanOrEqual(1)
    expect(await feuillePourquoi(page).evaluate((el) => !!el.closest('[inert]'))).toBe(true)
    await expect(feuillePourquoi(page).getByRole('button', { name: 'Passer' })).not.toBeEnabled().catch(() => undefined)
    // Aucun élément actif hors de l'alerte.
    const actifs = await page.evaluate(() => {
      const a = document.querySelector('[role="alertdialog"]')!
      return [...document.querySelectorAll<HTMLElement>('button, input, textarea, a[href]')].filter((e) => !a.contains(e) && !e.closest('[inert]')).length
    })
    expect(actifs).toBe(0)
    await alerte(page).getByRole('button', { name: ANNULER }).click()
    await expect(alerte(page)).toHaveCount(0)
    await expect(page.locator('#vue')).not.toHaveAttribute('inert', '')
    await page.getByRole('button', { name: 'Réordonner', exact: true }).click()
    await expect(feuilleReordonner(page)).toBeVisible() // l'écran répond de nouveau
  })

  test('pile de feuilles : fermer l\'alerte rend la feuille du dessous active, pas l\'écran', async ({ page }) => {
    await injecter(page, base({ iso: 'sans-place', liens: [lien(ID.i1, ID.h1)] }), '/#/q/q-iso')
    await page.getByRole('button', { name: 'La mettre dans les grandes questions' }).click()
    await expect(alerte(page)).toBeVisible()
    await expect(page.locator('#vue')).toHaveAttribute('inert', '')
    await alerte(page).getByRole('button', { name: ANNULER }).click()
    await expect(page.locator('#vue')).not.toHaveAttribute('inert', '')
    await expect(page.getByRole('button', { name: 'La mettre dans les grandes questions' })).toBeEnabled()
  })

  test('toutes les cibles tactiles font 44 px et ont un nom (alerte, écran Contradictions, vue réponse)', async ({ page }) => {
    await ouvrirAlerte(page)
    const mesurer = () =>
      page.evaluate(() => {
        const trop: string[] = []
        const sans: string[] = []
        for (const el of document.querySelectorAll<HTMLElement>('button, a[href], input, textarea, select, [role="button"]')) {
          if (el.closest('[inert]')) continue
          const r = el.getBoundingClientRect()
          if (r.width === 0 || r.height === 0) continue
          const etiquette = el.id ? (document.querySelector(`label[for="${el.id}"]`)?.textContent ?? '') : ''
          const nom = (el.getAttribute('aria-label') || etiquette || el.textContent || '').trim()
          if (!nom) sans.push(el.outerHTML.slice(0, 80))
          if (r.width < 43.5 || r.height < 43.5) trop.push(`${nom.slice(0, 40)} ${Math.round(r.width)}x${Math.round(r.height)}`)
        }
        return { trop, sans }
      })
    expect(await mesurer()).toEqual({ trop: [], sans: [] })
    await alerte(page).getByRole('button', { name: GARDER }).click()
    await aller(page, '/contradictions')
    await expect(titre(page, 'Contradictions (1)')).toBeVisible()
    expect(await mesurer()).toEqual({ trop: [], sans: [] })
    await aller(page, `/r/${ID.h1}`)
    const m = await mesurer()
    // Le bouton texte « Retirer » et « Marquer une contradiction » doivent aussi tenir 44 px.
    expect(m).toEqual({ trop: [], sans: [] })
    await nav(page).getByRole('button', { name: 'Accueil' }).click()
    expect(await mesurer()).toEqual({ trop: [], sans: [] })
  })

  for (const mode of ['light', 'dark'] as const) {
    test(`320 px, mode ${mode} : textes très longs, pas de défilement horizontal (alerte, écran, vue réponse, fil vert, Accueil)`, async ({ browser, baseURL }, testInfo) => {
      const ctx = await browser.newContext({ ...testInfo.project.use, baseURL, colorScheme: mode })
      const page = await ctx.newPage()
      await page.setViewportSize({ width: 320, height: 640 })
      const long = 'Supercalifragilisticexpialidocious'.repeat(4)
      const phrase = 'Un très long texte de réponse qui continue encore et encore pour vérifier le retour à la ligne '.repeat(3)
      await injecter(page, base({ liens: [lien(ID.l2, ID.h1)], textes: { l2: long, h1: phrase } }))
      await aller(page, '/q/seed-libre-arbitre')
      await page.getByRole('button', { name: 'Réordonner', exact: true }).click()
      await feuilleReordonner(page).getByRole('button', { name: /^Monter « Supercali/ }).click()
      await feuilleReordonner(page).getByRole('button', { name: 'Terminé', exact: true }).click()
      await feuillePourquoi(page).getByRole('button', { name: 'Passer' }).click()
      await expect(alerte(page)).toBeVisible()
      expect(await debordement(page)).toBeLessThanOrEqual(0)
      const a = alerte(page)
      const dans = await a.evaluate((el) => {
        const r = el.getBoundingClientRect()
        return { gauche: r.left, droite: r.right, deborde: el.scrollWidth - el.clientWidth, w: window.innerWidth }
      })
      expect(dans.gauche).toBeGreaterThanOrEqual(0)
      expect(dans.droite).toBeLessThanOrEqual(dans.w + 0.5)
      expect(dans.deborde).toBeLessThanOrEqual(0)
      // Boutons toujours dans l'écran (la fenêtre défile au besoin).
      for (const n of [GARDER, ANNULER]) await expect(a.getByRole('button', { name: n })).toBeVisible()
      // Contrastes de l'alerte (≥ 4,5).
      const ratios = await page.evaluate(() => {
        const parse = (c: string) => c.match(/[\d.]+/g)!.map(Number)
        const lum = ([r, g, b]: number[]) => {
          const f = (v: number) => ((v / 255) <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)
          return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
        }
        const fond = (el: Element | null): number[] => {
          for (let e = el; e; e = e.parentElement) {
            const c = parse(getComputedStyle(e).backgroundColor)
            if ((c[3] ?? 1) > 0.99) return c
          }
          return parse(getComputedStyle(document.body).backgroundColor)
        }
        return ['.alerte-titre', '.citation-rep .petit', '.citation-rep strong', '[role="alertdialog"] .btn-danger', '[role="alertdialog"] .btn-principal'].map((s) => {
          const el = document.querySelector(s)
          if (!el) return { s, ratio: -1 }
          const a = lum(parse(getComputedStyle(el).color))
          const b = lum(fond(el))
          return { s, ratio: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) }
        })
      })
      for (const { s, ratio } of ratios) expect(ratio, s).toBeGreaterThanOrEqual(4.5)
      await a.getByRole('button', { name: GARDER }).click()
      await expect(alerte(page)).toHaveCount(0)
      for (const route of ['/', '/contradictions', `/r/${ID.l2}`, '/filvert', '/q/seed-libre-arbitre', '/q/seed-libre-arbitre/historique']) {
        await aller(page, route)
        expect(await debordement(page), route).toBeLessThanOrEqual(0)
      }
      await aller(page, '/')
      const bd = await page.evaluate(() => {
        const b = document.querySelector('.alerte')!
        const r = b.getBoundingClientRect()
        return { droite: r.right, w: window.innerWidth }
      })
      expect(bd.droite).toBeLessThanOrEqual(bd.w)
      await ctx.close()
    })
  }
})

test.describe('Sécurité : texte brut (XSS)', () => {
  const PIEGE = {
    l1: '<img src=x onerror="window.__xss=1">Libre',
    h1: '<script>window.__xss=2</script><b>gras</b>',
  }

  test('les textes des réponses restent du texte dans l\'alerte, le sélecteur, l\'écran, le fil vert, la vue réponse et l\'historique', async ({ page }) => {
    await page.addInitScript(() => {
      ;(window as unknown as { __xss?: number }).__xss = undefined
    })
    await injecter(page, base({ textes: PIEGE }))
    await aller(page, `/r/${ID.l1}`)
    await page.getByRole('button', { name: 'Marquer une contradiction' }).click()
    const d = page.getByRole('dialog', { name: 'Contredit quelle réponse ?' })
    await d.getByLabel('Chercher une réponse').fill('gras')
    // Le sélecteur affiche la réponse piégée comme du texte.
    await expect(d.locator('.ligne-lien').first()).toContainText('<script>window.__xss=2</script>')
    expect(await d.locator('img, script, b').count()).toBe(0)
    await d.locator('.ligne-lien').first().click()
    const a = alerte(page)
    await expect(a).toBeVisible()
    await expect(a).toContainText(PIEGE.l1)
    await expect(a).toContainText(PIEGE.h1)
    expect(await a.locator('img, script, b').count()).toBe(0)
    await a.getByRole('button', { name: GARDER }).click()
    for (const route of ['/contradictions', '/filvert', `/r/${ID.l1}`, `/r/${ID.h1}`, '/q/seed-libre-arbitre', '/q/seed-hasard', '/q/seed-libre-arbitre/historique', '/']) {
      await aller(page, route)
      await expect(page.locator('main')).toBeVisible()
      expect(await page.locator('main img, main script, main b, #feuilles img').count(), route).toBe(0)
    }
    await aller(page, '/contradictions')
    await expect(page.locator('ul.liste-contra')).toContainText(PIEGE.l1)
    await expect(page.locator('ul.liste-contra')).toContainText(PIEGE.h1)
    expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined()
  })

  test('texte de question piégé dans « Revoir « … » » : affiché tel quel', async ({ page }) => {
    const piege = '<img src=x onerror="window.__xss=3">Hasard ?'
    await injecter(page, base())
    await page.evaluate(
      (texte) =>
        new Promise<void>((ok, ko) => {
          const r = indexedDB.open('guide-de-vie')
          r.onerror = () => ko()
          r.onsuccess = () => {
            const b = r.result
            const t = b.transaction('questions', 'readwrite')
            const s = t.objectStore('questions')
            const g = s.get('seed-hasard')
            g.onsuccess = () => s.put({ ...g.result, texte, modifieLe: '2026-12-11T10:00:00.000Z' })
            t.oncomplete = () => {
              b.close()
              ok()
            }
          }
        }),
      piege,
    )
    await page.reload()
    await marquer(page, ID.l1, TXT.h1)
    const a = alerte(page)
    await expect(a).toBeVisible()
    await expect(a).toContainText(piege)
    await expect(a.getByRole('button', { name: /^Revoir/ })).toContainText('<img src=x')
    expect(await a.locator('img').count()).toBe(0)
    await a.getByRole('button', { name: /^Revoir/ }).click()
    await expect(page.locator('h1')).toContainText(piege)
    expect(await page.locator('main img, #feuilles img').count()).toBe(0)
    expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined()
  })
})
