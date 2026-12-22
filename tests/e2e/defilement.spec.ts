import { expect, test, type Locator, type Page } from '@playwright/test'

/**
 * Listes en `content-visibility: auto` : la hauteur estimée des lignes (`contain-intrinsic-size`) doit être leur
 * hauteur réelle. Sinon, après un saut (scrollIntoView, retour, VoiceOver), les lignes se dessinent à leur vraie
 * taille et la liste se décale : Safari n'a pas d'ancrage du défilement, le toucher tombe à côté (bug CI du
 * 2026-12-22, run 51061766578). Lignes courtes (texte sur 1 ligne, le cas estimé), à 320 et 390 px.
 */

const D = '2026-12-20T10:00:00.000Z'
const N = 40

async function injecter(page: Page, fiches: Record<string, Array<Record<string, unknown>>>) {
  await page.evaluate(
    (f) =>
      new Promise<void>((ok, ko) => {
        const r = indexedDB.open('guide-de-vie')
        r.onerror = () => ko(r.error)
        r.onsuccess = () => {
          const base = r.result
          const t = base.transaction(Object.keys(f), 'readwrite')
          for (const nom of Object.keys(f)) for (const fiche of f[nom]) t.objectStore(nom).put(fiche)
          t.oncomplete = () => {
            base.close()
            ok()
          }
          t.onerror = () => ko(t.error)
        }
      }),
    fiches,
  )
}

/** N questions sans réponse, sous-questions de « Qu'est-ce que la vie ? » ou sans place, toutes du tag « Santé » ;
 * N tags d'une question chacun. */
async function preparer(page: Page) {
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  const questions = Array.from({ length: N }, (_, i) => ({ id: `q${i}`, texte: `Question ${i} ?`, creeLe: D, modifieLe: D }))
  const tags = Array.from({ length: N }, (_, i) => ({ id: `tag:t${i}`, nom: `Tag ${i}`, cle: `tag ${i}`, creeLe: D, modifieLe: D }))
  const lien = (tagId: string, questionId: string) => ({ id: `${tagId}>${questionId}`, tagId, questionId, creeLe: D, modifieLe: D })
  await injecter(page, {
    reponses: [{ id: 'r-vie', questionId: 'seed-vie', creeLe: D, modifieLe: D }],
    reponseVersions: [{ id: 'v-vie', reponseId: 'r-vie', texte: 'Un processus', pourquoi: '', creeLe: D }],
    questions,
    rattachements: questions
      .filter((_, i) => i % 2 === 0)
      .map((q, i) => ({ id: `r-vie>${q.id}`, questionId: q.id, parentId: 'r-vie', ordre: i, creeLe: D, modifieLe: D })),
    tags: [...tags, { id: 'tag:sante', nom: 'Santé', cle: 'sante', creeLe: D, modifieLe: D }],
    questionTags: [...questions.map((q) => lien('tag:sante', q.id)), ...tags.map((t) => lien(t.id, 'q0'))],
  })
}

/** Remonte en haut (de la page et des feuilles), saute à `cible` et renvoie son déplacement une fois les lignes dessinées. */
async function deplacementApresSaut(page: Page, cible: Locator) {
  await page.evaluate(async () => {
    // Montée de la feuille (`animation: monte`) : elle déplacerait la cible pendant la mesure.
    await Promise.all(document.getAnimations().map((a) => a.finished))
    window.scrollTo(0, 0)
    for (const el of document.querySelectorAll('*')) if (el.scrollTop) el.scrollTop = 0
  })
  await page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))))
  return cible.evaluate(
    (el) =>
      new Promise<number>((ok) => {
        el.scrollIntoView({ block: 'end' })
        const avant = el.getBoundingClientRect().top
        let n = 0
        const image = () => (++n < 4 ? requestAnimationFrame(image) : ok(el.getBoundingClientRect().top - avant))
        requestAnimationFrame(image)
      }),
  )
}

const LISTES: Array<{ nom: string; ouvrir: (page: Page) => Promise<Locator> }> = [
  {
    nom: 'Pas encore répondues',
    ouvrir: async (page) => {
      await page.goto('/#/pas-repondues')
      await page.reload()
      return page.getByRole('region', { name: /^Sans place/ }).getByRole('listitem').last()
    },
  },
  {
    nom: 'vue Tag',
    ouvrir: async (page) => {
      await page.goto('/#/tags/tag%3Asante')
      await page.reload()
      return page.getByRole('list', { name: /^Questions du tag / }).getByRole('listitem').last()
    },
  },
  {
    nom: 'écran Tags',
    ouvrir: async (page) => {
      await page.goto('/#/tags')
      await page.reload()
      return page.getByRole('list', { name: 'Tes tags' }).getByRole('listitem').last()
    },
  },
  {
    nom: 'sélecteur « Fusionner avec… »',
    ouvrir: async (page) => {
      await page.goto('/#/tags')
      await page.reload()
      await page.getByRole('button', { name: 'Actions pour le tag « Santé »' }).click()
      await page.getByRole('button', { name: /^Fusionner avec/ }).click()
      return page.getByRole('dialog').getByRole('list', { name: 'Tags' }).getByRole('listitem').last()
    },
  },
]

test.describe('Listes longues : pas de décalage quand les lignes se dessinent', () => {
  for (const { nom, ouvrir } of LISTES) {
    test(nom, async ({ page }) => {
      await preparer(page)
      for (const largeur of [320, 390]) {
        await page.setViewportSize({ width: largeur, height: 700 })
        const cible = await ouvrir(page)
        await expect(cible).toBeAttached()
        expect(Math.abs(await deplacementApresSaut(page, cible)), `${nom}, ${largeur} px`).toBeLessThanOrEqual(4)
      }
    })
  }
})
