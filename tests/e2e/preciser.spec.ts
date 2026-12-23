import { expect, test, type Locator, type Page } from '@playwright/test'

/**
 * Fonctionnalité 5, étape P2 : « Préciser avec l'IA » — versions plus précises (CA-88, CA-91 à CA-99, Design F5
 * DP1, DP3, DP4, DP6, DP7, DP8, DP11). Parcours complets du plan P2, aussi à 320 px. Textes inventés uniquement.
 * Chaque test a un contexte neuf (base vide, seed de 14 grandes questions) ; le presse-papiers est simulé.
 */

type Fiches = Record<string, Array<Record<string, unknown>>>
type Dump = Record<string, Array<Record<string, any>>>

const T = '2026-12-10T10:00:00.000Z'
const VIE = "Qu'est-ce que la vie ?"
const DEPART = 'Faut-il pardonner ?'
const sp = (t: string | null) => (t ?? '').replace(/[  ]/g, ' ')

/** Réponse de l'IA type claude.ai (bloc copié par le bouton) : 4 versions, dont une recopie de la question. */
const REP_PRECISIONS = `### PRÉCISIONS
- Faut-il pardonner à un ami proche qui m'a trahi il y a longtemps ?
- Pardonner veut-il dire oublier ce qu'on m'a fait ?
- Puis-je pardonner sans reprendre contact ?
- Faut-il pardonner ?`
const V1 = "Faut-il pardonner à un ami proche qui m'a trahi il y a longtemps ?"
const V2 = "Pardonner veut-il dire oublier ce qu'on m'a fait ?"
const V3 = 'Puis-je pardonner sans reprendre contact ?'

/* ------------------------------------------------------------------ outils */

async function attendreAccueil(page: Page) {
  await expect(page.getByRole('region', { name: 'Mes grandes questions' })).toBeVisible()
}

async function ecrireFiches(page: Page, f: Fiches) {
  await page.evaluate(
    (fiches) =>
      new Promise<void>((ok, ko) => {
        const r = indexedDB.open('guide-de-vie')
        r.onerror = () => ko(r.error)
        r.onsuccess = () => {
          const b = r.result
          const noms = Object.keys(fiches).filter((n) => fiches[n].length)
          const t = b.transaction(noms, 'readwrite')
          for (const nom of noms) for (const fiche of fiches[nom]) t.objectStore(nom).put(fiche)
          t.oncomplete = () => {
            b.close()
            ok()
          }
          t.onerror = () => ko(t.error)
        }
      }),
    f,
  )
}

async function dump(page: Page): Promise<Dump> {
  return page.evaluate(
    () =>
      new Promise<Dump>((ok, ko) => {
        const r = indexedDB.open('guide-de-vie')
        r.onerror = () => ko(r.error)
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
                ok(sortie)
              }
            }
          }
        }
      }),
  )
}

async function arbreSeul(page: Page): Promise<Dump> {
  const { sessions: _s, meta: _m, ...reste } = await dump(page)
  return reste
}

/** Premier démarrage (seed), fiches écrites, puis `route`. */
async function injecter(page: Page, f: Fiches, route = '/#/') {
  await page.goto('/')
  await attendreAccueil(page)
  await ecrireFiches(page, f)
  await page.goto(route)
  await page.reload()
  await expect(page.locator('main')).toBeVisible()
}

async function simulerPresse(page: Page) {
  await page.addInitScript(() => {
    const w = window as any
    w.__copie = null
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: (t: string) => {
          w.__copie = t
          return Promise.resolve()
        },
        readText: () => Promise.reject(new DOMException('refusé', 'NotAllowedError')),
      },
    })
  })
}

const tag = (id: string, nom: string) => ({ id, nom, cle: nom.toLowerCase().normalize('NFD').replace(/\p{M}/gu, ''), creeLe: T, modifieLe: T })
const lienTag = (tagId: string, questionId: string) => ({ id: `${tagId}>${questionId}`, tagId, questionId, creeLe: T, modifieLe: T })

/**
 * « Faut-il pardonner ? » (sans réponse, tags Santé et Couple, situation inventée) rangée À DEUX ENDROITS : en tête des
 * grandes questions, et sous « La vie est chimie » (n°1 de « Qu'est-ce que la vie ? »), entre deux sous-questions.
 */
function arbrePardon({ deuxEndroits = true, situation = true } = {}): Fiches {
  const r = (questionId: string, parentId: string, ordre: number) => ({ id: `${parentId}>${questionId}`, questionId, parentId, ordre, creeLe: T, modifieLe: T })
  return {
    questions: [
      { id: 'pardon', texte: DEPART, creeLe: T, modifieLe: T, ...(situation ? { contexte: 'Un ami inventé, une brouille ancienne.', contexteLe: T } : {}) },
      { id: 'sx', texte: 'Sous-question X ?', creeLe: T, modifieLe: T },
      { id: 'sy', texte: 'Sous-question Y ?', creeLe: T, modifieLe: T },
    ],
    reponses: [{ id: 'r-v1', questionId: 'seed-vie', creeLe: T, modifieLe: T }],
    reponseVersions: [{ id: 'v-r-v1', reponseId: 'r-v1', texte: 'La vie est chimie', pourquoi: '', creeLe: T }],
    classementVersions: [{ id: 'c-vie', questionId: 'seed-vie', ordre: ['r-v1', '?'], ecartees: [], creeLe: T }],
    rattachements: [
      r('pardon', 'racine', -1),
      r('sx', 'r-v1', 0),
      ...(deuxEndroits ? [r('pardon', 'r-v1', 1)] : []),
      r('sy', 'r-v1', 2),
    ],
    tags: [tag('tag:sante', 'Santé'), tag('tag:couple', 'Couple')],
    questionTags: [lienTag('tag:sante', 'pardon'), lienTag('tag:couple', 'pardon')],
  }
}

const enTeteLabel = (page: Page) => page.locator('.entete .entete-label')
const titre = (page: Page, t: string | RegExp) => page.getByRole('heading', { level: 1, name: t })
const cartes = (page: Page) => page.locator('ul.liste-props > li.prop, ul.liste-props > li.prop-faite')
const carteDe = (page: Page, t: string | RegExp) => page.locator('ul.liste-props > li.prop').filter({ hasText: t })
const groupe = (page: Page) => page.locator('ul.liste-props > li.prop-groupe')
const caseGarder = (page: Page) => page.getByRole('checkbox', { name: 'Garder aussi la question de départ' })
const terminer = (page: Page, n: number) => page.getByRole('button', { name: `Terminer (${n} acceptée${n > 1 ? 's' : ''})`, exact: true })
const confirmation = (page: Page) => page.getByRole('alertdialog', { name: 'Terminer ?' })
const accepter = (c: Locator) => c.getByRole('button', { name: 'Accepter', exact: true }).click()
const rejeter = (c: Locator) => c.getByRole('button', { name: 'Rejeter', exact: true }).click()

async function expectEtape(page: Page, n: 1 | 2 | 3) {
  await expect(page.locator('.entete .etape')).toHaveAttribute('aria-label', `Étape ${n} sur 3`)
}

async function collerEtAnalyser(page: Page, texte: string) {
  await page.getByRole('button', { name: 'J’ai la réponse de l’IA → étape 2' }).click()
  await expectEtape(page, 2)
  await page.getByRole('textbox', { name: 'Réponse de l’IA' }).fill(texte)
  await page.getByRole('button', { name: 'Analyser', exact: true }).click()
  await expectEtape(page, 3)
}

const grandes = async (page: Page) => (await page.locator('.liste-gq .lq').allInnerTexts()).map(sp)
const sousDeChimie = async (page: Page) => {
  await page.goto('/#/r/r-v1')
  await expect(page.locator('main')).toBeVisible()
  await expect(page.locator('main .liste-sous-r')).toBeVisible()
  return (await page.locator('main .liste-sous-r .lq').allInnerTexts()).map(sp)
}

async function debordement(page: Page) {
  return page.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - window.innerWidth)
}

/** Éléments interactifs visibles (hors zones inertes) de moins de 44 × 44 px. */
async function tropPetits(page: Page, racine = 'body') {
  return page.evaluate((sel) => {
    const out: string[] = []
    for (const el of document.querySelector(sel)!.querySelectorAll<HTMLElement>('button, a[href], input, textarea')) {
      if (el.closest('[inert]')) continue
      if (el instanceof HTMLInputElement && el.closest('label')) continue
      const r = el.getBoundingClientRect()
      if (r.width && r.height && (r.width < 43.5 || r.height < 43.5))
        out.push(`${(el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 40)} ${Math.round(r.width)}x${Math.round(r.height)}`)
    }
    return out
  }, racine)
}

const versions = (d: Dump) => (d.questions ?? []).filter((q) => q.preciseDe === 'pardon')

/* ------------------------------------------------------------------ parcours du plan */

test.describe('parcours « Créer et préciser avec l’IA » (DP1.1, CA-98 a, CA-95, CA-96)', () => {
  test('nouvelle grande question → Préciser → situation → 2 versions sur 4, départ non gardée → confirmation → à sa place, avec tags et situation ; reprise après rechargement (CA-42)', async ({ page }) => {
    await simulerPresse(page)
    await page.goto('/')
    await attendreAccueil(page)
    await page.getByRole('button', { name: 'Nouvelle grande question' }).click()
    const f = page.getByRole('dialog', { name: 'Nouvelle grande question' })
    await f.getByRole('textbox').fill(DEPART)
    // L'action est SOUS la rangée Annuler / Créer (le principal ne bouge pas).
    const yCreer = (await f.getByRole('button', { name: 'Créer', exact: true }).boundingBox())!.y
    const action = f.getByRole('button', { name: 'Créer et préciser avec l’IA' })
    expect((await action.boundingBox())!.y).toBeGreaterThan(yCreer)
    await action.click()
    await expect(page.locator('.toast')).toHaveText('Grande question ajoutée')
    await expectEtape(page, 1)
    await expect(enTeteLabel(page)).toHaveText('Préciser')
    await expect(page.locator('main .note').first()).toContainText('Une IA va te proposer des versions plus précises de ta question.')
    await expect(page.getByRole('checkbox', { name: 'des versions plus précises de ma question' })).toBeChecked()
    await expect(page.getByRole('checkbox', { name: 'des questions que je ne me suis pas posées' })).not.toBeChecked()

    // « + Ajouter ma situation » (CA-88) → la carte apparaît activée, focus sur l'interrupteur.
    await page.getByRole('button', { name: 'Ajouter ma situation' }).click()
    const fs = page.getByRole('dialog', { name: 'Ma situation' })
    await fs.getByRole('textbox').fill('Un ami inventé, une brouille ancienne.')
    await fs.getByRole('button', { name: 'Enregistrer' }).click()
    const inter = page.getByRole('switch', { name: 'Inclure ma situation' })
    await expect(inter).toBeChecked()
    await expect(inter).toBeFocused()
    await page.getByRole('button', { name: 'Copier le texte' }).click()
    const copie = sp(await page.evaluate(() => (window as any).__copie as string))
    expect(copie).toContain('### PRÉCISIONS')
    expect(copie).toContain('Ma situation : « Un ami inventé, une brouille ancienne. »')
    expect(copie).toContain('Appuie-toi sur ma situation.')
    expect(copie).not.toContain('### QUESTIONS')

    // Étape 2 ; un tag est ajouté entre-temps (autre appareil, fusion) puis l'appli est rechargée : reprise en mode Préciser.
    await page.getByRole('button', { name: 'J’ai la réponse de l’IA → étape 2' }).click()
    await expectEtape(page, 2)
    const qid = (await dump(page)).questions.find((q) => q.texte === DEPART)!.id as string
    await ecrireFiches(page, { tags: [tag('tag:sante', 'Santé')], questionTags: [lienTag('tag:sante', qid)] })
    await page.reload()
    await page.getByRole('alertdialog', { name: 'Reprendre ton approfondissement ?' }).getByRole('button', { name: 'Reprendre' }).click()
    await expectEtape(page, 2)
    await expect(enTeteLabel(page)).toHaveText('Préciser')
    await page.getByRole('textbox', { name: 'Réponse de l’IA' }).fill(REP_PRECISIONS)
    await page.getByRole('button', { name: 'Analyser', exact: true }).click()
    await expectEtape(page, 3)

    // En-tête du groupe : destination et tags UNE fois ; « existe déjà : c'est la question de départ ».
    await expect(groupe(page).getByRole('heading', { level: 2 })).toHaveText(/Versions plus précises \(4\)/i)
    await expect(groupe(page)).toContainText(/rangée juste après «\sFaut-il pardonner\s\?\s» dans tes grandes questions, avec ses tags \(Santé\) et ta situation\./)
    await expect(carteDe(page, 'Faut-il pardonner ?').filter({ hasText: 'existe déjà : c’est la question de départ' })).toHaveCount(1)
    await expect(page.locator('ul.liste-props li.prop').filter({ hasText: 'Se rangera' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: /Tout accepter/ })).toHaveCount(0)

    await accepter(carteDe(page, V1))
    await accepter(carteDe(page, V2))
    await rejeter(carteDe(page, V3))
    await caseGarder(page).uncheck()
    await expect(caseGarder(page)).not.toBeChecked()
    // Reprise à 3/3 après rechargement : décisions, case et mode gardés (CA-42).
    await expect.poll(async () => (await dump(page)).sessions?.[0]?.garderDepart).toBe(false)
    await page.reload()
    await page.getByRole('alertdialog', { name: 'Reprendre ton approfondissement ?' }).getByRole('button', { name: 'Reprendre' }).click()
    await expectEtape(page, 3)
    await expect(enTeteLabel(page)).toHaveText('Préciser')
    await expect(caseGarder(page)).not.toBeChecked()
    await expect(page.locator('ul.liste-props > li.prop-faite')).toHaveCount(3)

    await terminer(page, 2).click()
    const c = confirmation(page)
    await expect(c).toContainText(/«\sFaut-il pardonner\s\?\s» sera remplacée par 2 questions\. Tu retrouveras son texte dans leur historique\./)
    await expect(c).toContainText('1 proposition non traitée sera abandonnée.')
    await expect(c.getByRole('button', { name: 'Revenir' })).toBeFocused()
    await c.getByRole('button', { name: 'Terminer quand même' }).click()
    await expect(page.locator('.toast')).toContainText(/2 questions créées à la place de «\sFaut-il pardonner\s\?\s»\./)
    await attendreAccueil(page)
    const g = await grandes(page)
    expect(g.slice(-2)).toEqual([V1, V2])
    expect(g).not.toContain(DEPART)

    const d = await dump(page)
    expect(d.questions.find((q) => q.id === qid)!.supprimeLe).toBeTruthy()
    const vs = d.questions.filter((q) => q.preciseDe === qid)
    expect(vs.map((q) => q.contexte)).toEqual(['Un ami inventé, une brouille ancienne.', 'Un ami inventé, une brouille ancienne.'])
    for (const v of vs) expect(d.questionTags.some((l) => l.questionId === v.id && l.tagId === 'tag:sante' && !l.supprimeLe)).toBe(true)

    // Historique d'une version (CA-97) : « Créée en précisant « départ » (supprimée) · via Approfondir ».
    await page.locator('.liste-gq .carte-q').filter({ hasText: V1 }).click()
    await expect(page.locator('main .ma-situation')).toContainText('Un ami inventé')
    await expect(page.locator('main .puces-tags')).toContainText('Santé')
    await page.getByRole('button', { name: /^Historique/ }).click()
    const h = page.locator('.histo > li').filter({ hasText: 'Créée en précisant' })
    await expect(h).toContainText(/«\sFaut-il pardonner\s\?\s» \(supprimée\)/)
    await expect(h).toContainText('via Approfondir')
  })
})

test.describe('question existante sans réponse, à deux endroits (DP1.2, CA-95, CA-96)', () => {
  test('« Préciser la question avec l’IA » → versions juste après elle aux 2 endroits, avec ses tags et sa situation → retour avant son écran', async ({ page }) => {
    await simulerPresse(page)
    await injecter(page, arbrePardon(), '/#/')
    await page.locator('.liste-gq .carte-q').filter({ hasText: DEPART }).click()
    await expect(titre(page, DEPART)).toBeVisible()
    const b = page.getByRole('button', { name: 'Préciser la question avec l’IA' })
    // Sous « + Écrire ta première réponse » (alternative bordée).
    expect((await b.boundingBox())!.y).toBeGreaterThan((await page.getByRole('button', { name: 'Écrire ta première réponse' }).boundingBox())!.y)
    await b.click()
    await expectEtape(page, 1)
    await expect(enTeteLabel(page)).toHaveText('Préciser')
    await collerEtAnalyser(page, REP_PRECISIONS)
    await expect(groupe(page)).toContainText(/à ses 2 endroits/)
    await expect(groupe(page).locator('li')).toHaveText([/dans tes grandes questions/, /sous «\sLa vie est chimie\s»/])
    await expect(groupe(page)).toContainText('Avec ses tags (Couple, Santé) et ta situation.')
    await accepter(carteDe(page, V1))
    await accepter(carteDe(page, V3))
    await rejeter(carteDe(page, V2))
    await rejeter(carteDe(page, 'existe déjà'))
    await caseGarder(page).uncheck()
    await terminer(page, 2).click()
    await confirmation(page).getByRole('button', { name: 'Terminer', exact: true }).click()
    // Approfondir avait été ouvert depuis l'écran de la question remplacée : on revient à l'Accueil (jamais « n'existe plus »).
    await attendreAccueil(page)
    await expect(page.locator('#titre-ecran')).toBeFocused()
    expect((await grandes(page)).slice(0, 2)).toEqual([V1, V3])
    expect(await sousDeChimie(page)).toEqual(['Sous-question X ?', V1, V3, 'Sous-question Y ?'])
    const d = await dump(page)
    expect(d.questions.find((q) => q.id === 'pardon')!.supprimeLe).toBeTruthy()
    const vs = versions(d)
    expect(vs).toHaveLength(2)
    for (const v of vs) {
      expect(v.contexte).toBe('Un ami inventé, une brouille ancienne.')
      const tags = d.questionTags.filter((l) => l.questionId === v.id && !l.supprimeLe).map((l) => l.tagId).sort()
      expect(tags).toEqual(['tag:couple', 'tag:sante'])
      const ra = d.rattachements.filter((r) => r.questionId === v.id && !r.supprimeLe)
      expect(ra.map((r) => r.parentId).sort()).toEqual(['r-v1', 'racine'])
      expect(ra.every((r) => r.via === 'approfondir')).toBe(true)
    }
  })

  test('sous une réponse seulement, départ GARDÉE : versions juste après elle, message qui le dit, retour sur elle ; « Précisée en » dans son historique', async ({ page }) => {
    await simulerPresse(page)
    const f = arbrePardon()
    f.rattachements = f.rattachements.filter((r) => r.id !== 'racine>pardon')
    await injecter(page, f, '/#/q/pardon')
    await expect(titre(page, DEPART)).toBeVisible()
    await page.getByRole('button', { name: 'Préciser la question avec l’IA' }).click()
    await collerEtAnalyser(page, REP_PRECISIONS)
    await expect(groupe(page)).toContainText(/rangée juste après «\sFaut-il pardonner\s\?\s», sous «\sLa vie est chimie\s», avec ses tags \(Couple, Santé\) et ta situation\./)
    await accepter(carteDe(page, V2))
    await rejeter(carteDe(page, V1))
    await rejeter(carteDe(page, V3))
    await rejeter(carteDe(page, 'existe déjà'))
    await terminer(page, 1).click() // case cochée, tout traité : pas de confirmation
    await expect(confirmation(page)).toHaveCount(0)
    await expect(page.locator('.toast')).toContainText(/1 version plus précise ajoutée juste après «\sFaut-il pardonner\s\?\s»\./)
    await expect(titre(page, DEPART)).toBeVisible()
    // Liste « Versions plus précises (1) » sur la question de départ gardée (CA-100), avant « Mes réponses ».
    const liste = page.getByRole('region', { name: 'Versions plus précises (1)' })
    await expect(liste).toBeVisible()
    await expect(liste.getByRole('button', { name: new RegExp(V2.replace(/[?()]/g, '.')) })).toContainText('Pas encore répondue')
    expect((await liste.boundingBox())!.y).toBeLessThan((await page.getByRole('heading', { level: 2, name: 'Mes réponses' }).boundingBox())!.y)
    expect(await sousDeChimie(page)).toEqual(['Sous-question X ?', DEPART, V2, 'Sous-question Y ?'])
    await page.goto('/#/q/pardon/historique')
    const h = page.locator('.histo > li').filter({ hasText: 'Précisée en' })
    await expect(h).toHaveCount(1)
    await h.getByRole('button', { name: V2 }).click()
    await expect(titre(page, V2)).toBeVisible()
  })
})

test.describe('question qui a des réponses (DP1.3, CA-94, CA-98 c)', () => {
  test('menu « ⋯ » → « Préciser avec l’IA… » ; la case est remplacée par « elle reste » ; la question reste', async ({ page }) => {
    await simulerPresse(page)
    await injecter(page, arbrePardon(), '/#/q/seed-vie')
    await expect(titre(page, VIE)).toBeVisible()
    await expect(page.getByRole('button', { name: 'Préciser la question avec l’IA' })).toHaveCount(0)
    await page.getByRole('button', { name: 'Actions pour cette question' }).click()
    const menu = page.getByRole('dialog', { name: 'Cette question' })
    const noms = (await menu.getByRole('button').allInnerTexts()).map(sp)
    expect(noms.indexOf('Préciser avec l’IA…')).toBe(noms.indexOf('Ranger aussi sous…') + 1)
    await menu.getByRole('button', { name: 'Préciser avec l’IA…' }).click()
    await expectEtape(page, 1)
    await expect(enTeteLabel(page)).toHaveText('Préciser')
    await collerEtAnalyser(page, "### PRÉCISIONS\n- Qu'est-ce qui distingue le vivant d'une machine ?")
    await expect(caseGarder(page)).toHaveCount(0)
    await expect(groupe(page)).toContainText(/«\sQu'est-ce que la vie\s\?\s» a des réponses\s:\selle reste\. Tu pourras la supprimer toi-même\./)
    await accepter(carteDe(page, 'distingue le vivant'))
    await terminer(page, 1).click()
    await expect(page.locator('.toast')).toContainText(/1 version plus précise ajoutée juste après «\sQu'est-ce que la vie\s\?\s»\./)
    await expect(titre(page, VIE)).toBeVisible()
  })
})

test.describe('confirmation de « Terminer » (CA-96, I3)', () => {
  test('toutes cartes traitées + remplacement : confirmation présente ; « Revenir » n’écrit rien', async ({ page }) => {
    await simulerPresse(page)
    await injecter(page, arbrePardon({ deuxEndroits: false }), '/#/q/pardon')
    await page.getByRole('button', { name: 'Préciser la question avec l’IA' }).click()
    await collerEtAnalyser(page, REP_PRECISIONS)
    await accepter(carteDe(page, V1))
    await rejeter(carteDe(page, V2))
    await rejeter(carteDe(page, V3))
    await rejeter(carteDe(page, 'existe déjà'))
    await caseGarder(page).uncheck()
    const avant = await arbreSeul(page)
    await terminer(page, 1).click()
    const c = confirmation(page)
    await expect(c).toContainText(/sera remplacée par 1 question\./)
    await expect(c).not.toContainText('non traitée')
    await c.getByRole('button', { name: 'Revenir' }).click()
    await expect(c).toHaveCount(0)
    expect(await arbreSeul(page)).toEqual(avant)
    await expectEtape(page, 3)
  })

  test('une autre réponse acceptée dans la session : phrase « recevra la réponse acceptée » annoncée, pas de confirmation, départ gardée', async ({ page }) => {
    await simulerPresse(page)
    await injecter(page, arbrePardon({ deuxEndroits: false }), '/#/q/pardon')
    await page.getByRole('button', { name: 'Préciser la question avec l’IA' }).click()
    // Option « autres réponses » cochée à la main en plus.
    await page.getByRole('checkbox', { name: 'd’autres réponses possibles' }).check()
    await collerEtAnalyser(page, `${REP_PRECISIONS}\n### RÉPONSES\n- Oui, pour se libérer soi-même | Source : aucune`)
    await caseGarder(page).uncheck()
    await accepter(carteDe(page, V1))
    for (const t of [V2, V3, 'existe déjà']) await rejeter(carteDe(page, t))
    await accepter(carteDe(page, 'pour se libérer'))
    await expect(caseGarder(page)).toHaveCount(0)
    await expect(groupe(page).getByRole('status')).toContainText('recevra la réponse acceptée plus bas : elle reste.')
    await terminer(page, 2).click()
    await expect(confirmation(page)).toHaveCount(0)
    await expect(page.locator('.toast')).toContainText(/1 question créée\. «\sFaut-il pardonner\s\?\s» a des réponses\s:\selle reste\. 1 autre ajout dans ton arbre\./)
    await expect(titre(page, DEPART)).toBeVisible()
  })
})

test.describe('option et entrées (CA-91, CA-98)', () => {
  test('« Approfondir » : option en tête, décochée ; sur une réponse : absente ; mode Approfondir par défaut', async ({ page }) => {
    await simulerPresse(page)
    await injecter(page, arbrePardon(), '/#/q/seed-vie')
    await page.getByRole('button', { name: 'Approfondir', exact: true }).click()
    await expectEtape(page, 1)
    await expect(enTeteLabel(page)).toHaveText('Approfondir')
    const premiere = page.locator('fieldset input[type="checkbox"]').first()
    await expect(premiere).toHaveAccessibleName('des versions plus précises de ma question')
    await expect(premiere).not.toBeChecked()
    await page.goto('/#/r/r-v1')
    await expect(titre(page, 'La vie est chimie')).toBeVisible()
    await page.getByRole('button', { name: 'Approfondir', exact: true }).click()
    // Une session sans contenu sur une autre cible est remplacée sans demander.
    await expectEtape(page, 1)
    await expect(page.getByRole('checkbox', { name: 'des versions plus précises de ma question' })).toHaveCount(0)
  })

  test('« Ranger en question » (idée) → « Ranger et préciser avec l’IA » ; « Renommer » n’a pas l’action', async ({ page }) => {
    await simulerPresse(page)
    await injecter(page, { idees: [{ id: 'i1', texte: 'Pardonner, vraiment ?', creeLe: T, modifieLe: T }] }, '/#/idees')
    await page.getByRole('button', { name: 'Question', exact: true }).click()
    const f = page.getByRole('dialog', { name: 'Ranger en question' })
    await f.getByRole('button', { name: 'Ranger et préciser avec l’IA' }).click()
    await expectEtape(page, 1)
    await expect(enTeteLabel(page)).toHaveText('Préciser')
    await expect(titre(page, /Pardonner, vraiment/)).toBeVisible()
  })

  test('autre approfondissement en cours : « Ta question est bien ajoutée. » ; la question reste même si on annule', async ({ page }) => {
    await simulerPresse(page)
    await injecter(page, arbrePardon(), '/#/q/seed-vie')
    await page.getByRole('button', { name: 'Approfondir', exact: true }).click()
    await collerEtAnalyser(page, '### QUESTIONS\n- Une question ?')
    await page.goto('/#/')
    await attendreAccueil(page)
    await page.getByRole('button', { name: 'Nouvelle grande question' }).click()
    const f = page.getByRole('dialog', { name: 'Nouvelle grande question' })
    await f.getByRole('textbox').fill('Faut-il tout dire ?')
    await f.getByRole('button', { name: 'Créer et préciser avec l’IA' }).click()
    const d = page.getByRole('alertdialog', { name: 'Un approfondissement est en cours' })
    await expect(d).toContainText('Ta question est bien ajoutée.')
    await d.getByRole('button', { name: 'Annuler' }).click()
    expect((await grandes(page)).at(-1)).toBe('Faut-il tout dire ?')
  })
})

/* ------------------------------------------------------------------ 320 px */

test.describe('320 px (DP11)', () => {
  test.use({ viewport: { width: 320, height: 568 } })

  test('écran Question, feuille de création, 1/3 et 3/3 en mode Préciser : pas de défilement horizontal, cibles ≥ 44 px', async ({ page }) => {
    await simulerPresse(page)
    const f0 = arbrePardon()
    f0.questions.push({ id: 'v9', texte: 'Une version déjà gardée, au texte assez long pour passer à la ligne ?', preciseDe: 'pardon', creeLe: T, modifieLe: T })
    f0.rattachements.push({ id: 'racine>v9', questionId: 'v9', parentId: 'racine', ordre: 0, creeLe: T, modifieLe: T })
    await injecter(page, f0, '/#/q/pardon')
    await expect(titre(page, DEPART)).toBeVisible()
    await expect(page.getByRole('region', { name: 'Versions plus précises (1)' })).toBeVisible()
    expect(await debordement(page)).toBeLessThanOrEqual(0)
    expect(await tropPetits(page, 'main')).toEqual([])

    await page.goto('/#/')
    await attendreAccueil(page)
    await page.getByRole('button', { name: 'Nouvelle grande question' }).click()
    const f = page.getByRole('dialog', { name: 'Nouvelle grande question' })
    const action = f.getByRole('button', { name: 'Créer et préciser avec l’IA' })
    await action.scrollIntoViewIfNeeded()
    const box = (await action.boundingBox())!
    expect(box.height).toBeGreaterThanOrEqual(43.5)
    // Une seule ligne à 320 px.
    expect(box.height).toBeLessThan(60)
    expect(await debordement(page)).toBeLessThanOrEqual(0)
    await f.getByRole('button', { name: 'Annuler' }).click()

    await page.goto('/#/q/pardon')
    await page.getByRole('button', { name: 'Préciser la question avec l’IA' }).click()
    await expectEtape(page, 1)
    expect(await debordement(page)).toBeLessThanOrEqual(0)
    expect(await tropPetits(page, 'main')).toEqual([])
    await collerEtAnalyser(page, REP_PRECISIONS)
    await expect(groupe(page)).toBeVisible()
    expect(await debordement(page)).toBeLessThanOrEqual(0)
    expect(await tropPetits(page, 'main')).toEqual([])
    await expect(cartes(page)).toHaveCount(4)
  })
})
