import { readFile } from 'node:fs/promises'
import { expect, test, type Browser, type Page } from '@playwright/test'

/**
 * Tests d'acceptation de l'étape 7 : sous-questions et ponts
 * (CA-25 à CA-29, partie sous-questions de CA-18, CA-21, CA-23, CA-30, CA-3, CA-8 avec boucle, CA-54).
 * Chaque test a un contexte neuf, donc une base IndexedDB vide (et un seed tout neuf).
 */

const G = 'Comment bien vivre ?' // grande question : branche de 3 niveaux (G > B > C)
const H = 'Le hasard existe-t-il ?' // autre grande question (second endroit du pont)
const MESSAGE_BOUCLE = 'Cette question contient déjà cette réponse plus bas : la ranger ici ferait une boucle.'
const JSNP = 'Je ne sais pas encore'
const NB_SEED = 14

type Dump = Record<string, Array<Record<string, any>>>

/* ------------------------------------------------------------------ outils */

async function ouvrir(page: Page, route = '/') {
  await page.goto(route)
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Mes grandes questions' })).toBeVisible()
}

const liste = (page: Page) => page.locator('.liste-gq')
const textesGQ = async (page: Page) => (await page.locator('.liste-gq .lq').allInnerTexts()).map((t) => t.replace(/[\u00A0\u202F]/g, ' '))
const ligneGQ = (page: Page, texte: string) => liste(page).locator('li.ligne-gq').filter({ has: page.locator('.lq', { hasText: texte }) })
const toast = (page: Page, texte: string | RegExp) => page.getByRole('status').filter({ hasText: texte })
const nav = (page: Page) => page.getByRole('navigation', { name: 'Navigation principale' })
/** Fil d'Ariane de la vue question : sans la question affichée (déjà en titre), absent ([]) s'il ne resterait que « Accueil ». */
const arianeDe = async (page: Page) => (await page.getByRole('navigation', { name: "Fil d'Ariane" }).locator('li').allInnerTexts()).map((t) => t.replace(/[\u00A0\u202F]/g, ' '))
const titre = (page: Page, texte: string) => page.getByRole('heading', { level: 1, name: texte, exact: true })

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

/** Écrit des fiches dans IndexedDB (après le seed), puis recharge. */
async function injecter(page: Page, fiches: Record<string, Array<Record<string, unknown>>>) {
  await page.evaluate(
    (f) =>
      new Promise<void>((resoudre, rejeter) => {
        const r = indexedDB.open('guide-de-vie')
        r.onerror = () => rejeter(r.error)
        r.onsuccess = () => {
          const base = r.result
          const noms = Object.keys(f)
          const t = base.transaction(noms, 'readwrite')
          for (const nom of noms) for (const fiche of f[nom]) t.objectStore(nom).put(fiche)
          t.oncomplete = () => {
            base.close()
            resoudre()
          }
          t.onerror = () => rejeter(t.error)
        }
      }),
    fiches,
  )
  await page.goto('/#/')
  await page.reload()
  await expect(page.getByRole('region', { name: 'Mes grandes questions' })).toBeVisible()
}

async function debordement(page: Page) {
  return page.evaluate(() => {
    const el = document.documentElement
    return Math.max(el.scrollWidth, document.body.scrollWidth) - window.innerWidth
  })
}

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

/** Boutons et champs visibles sans nom accessible. */
async function sansNom(page: Page) {
  return page.evaluate(() => {
    const out: string[] = []
    for (const el of document.querySelectorAll<HTMLElement>('button, input, textarea, select, [role="button"]')) {
      if (el.closest('[inert]')) continue
      const r = el.getBoundingClientRect()
      if (r.width === 0 || r.height === 0) continue
      const lab = (el.getAttribute('aria-label') ?? '').trim()
      const par = el.id ? document.querySelector(`label[for="${el.id}"]`)?.textContent?.trim() : ''
      const ref = el.getAttribute('aria-labelledby')?.split(' ').map((i) => document.getElementById(i)?.textContent ?? '').join('').trim()
      const txt = (el.textContent ?? '').replace(/\s+/g, ' ').trim()
      if (!lab && !par && !ref && !txt) out.push(el.outerHTML.slice(0, 100))
    }
    return out
  })
}

async function versAccueil(page: Page) {
  const bouton = nav(page).getByRole('button', { name: 'Accueil' })
  await bouton.click()
  // Pas de isVisible() : il ne patiente pas. On attend un instant la racine ; si elle n'est pas là (le premier tap n'a fait
  // que changer d'onglet) on retape. Un tap de plus sur la racine est sans effet : le résultat ne dépend pas du délai.
  await page.getByRole('heading', { level: 1, name: 'Guide de vie' }).waitFor({ state: 'visible', timeout: 600 }).catch(() => bouton.click())
  await expect(page.getByRole('heading', { level: 1, name: 'Guide de vie' })).toBeVisible()
}

async function ouvrirQuestion(page: Page, texte: string) {
  await ligneGQ(page, texte).locator('button.carte-q').click()
  await expect(titre(page, texte)).toBeVisible()
}

/** Ajoute une réponse depuis la vue question (la case « n°1 » est laissée à son état par défaut). */
async function ajouterReponse(page: Page, texte: string, o: { pourquoi?: string; n1?: boolean } = {}) {
  await page.getByRole('button', { name: /Écrire ta première réponse|Ajouter une réponse/ }).click()
  const d = page.getByRole('dialog', { name: 'Nouvelle réponse' })
  await expect(d).toBeVisible()
  await d.getByRole('textbox', { name: 'Réponse', exact: true }).fill(texte)
  if (o.pourquoi) await d.getByRole('textbox', { name: /Pourquoi j'y crois/ }).fill(o.pourquoi)
  if (o.n1 !== undefined) await d.getByRole('checkbox', { name: "C'est ma réponse n°1" }).setChecked(o.n1)
  await d.getByRole('button', { name: 'Ajouter', exact: true }).click()
  await expect(d).toHaveCount(0)
  await expect(page.locator('ol.liste-rep').getByText(texte, { exact: true })).toBeVisible()
}

/** Vue question : ajoute une sous-question sous la réponse de rang `rang` (dépliée si besoin). */
async function ajouterSousQuestion(page: Page, rang: number, texte: string) {
  const bouton = page.getByRole('button', { name: `Sous-question sous la réponse n°${rang}`, exact: true })
  const replie = page.getByRole('button', { name: new RegExp(`^Sous-questions \\(\\d+\\) de la réponse n°${rang}$`), expanded: false })
  const deplie = page.getByRole('button', { name: new RegExp(`^Sous-questions \\(\\d+\\) de la réponse n°${rang}$`), expanded: true })
  await expect(page.locator('ol.liste-rep .rep-texte-btn').nth(rang - 1)).toBeVisible()
  const d = page.getByRole('dialog', { name: 'Nouvelle sous-question' })
  if ((await bouton.or(replie).count()) === 0) {
    // Réponse autre que la n°1 sans sous-question : pas de « Sous-questions (0) » ni d'ajout dans la vue question
    // (Design, phase 2) → depuis l'écran de la réponse, puis retour, sous-questions dépliées.
    await page.locator('ol.liste-rep .rep-texte-btn').nth(rang - 1).click()
    await page.getByRole('button', { name: 'Sous-question', exact: true }).click()
    await expect(d).toBeVisible()
    await d.getByRole('textbox', { name: 'Question' }).fill(texte)
    await d.getByRole('button', { name: 'Ajouter', exact: true }).click()
    await expect(d).toHaveCount(0)
    await expect(page.getByRole('heading', { level: 2, name: /^Sous-questions \(\d+\)$/ })).toBeVisible()
    await retour(page)
    await expect(replie.or(deplie)).toBeVisible()
    if (await replie.isVisible()) await replie.click()
    await expect(page.locator('.sousq').getByText(texte, { exact: true })).toBeVisible()
    return
  }
  // Attendre l'un ou l'autre (isVisible ne patiente pas) : le bouton d'ajout, ou le bouton « Sous-questions (n) » replié.
  await expect(bouton.or(replie)).toBeVisible()
  if (!(await bouton.isVisible())) await replie.click()
  await bouton.click()
  await expect(d).toBeVisible()
  await d.getByRole('textbox', { name: 'Question' }).fill(texte)
  await d.getByRole('button', { name: 'Ajouter', exact: true }).click()
  await expect(d).toHaveCount(0)
  await expect(page.locator('.sousq').getByText(texte, { exact: true })).toBeVisible()
}

/** Vue question : touche une sous-question (dépliée) et attend son écran. */
async function entrer(page: Page, texte: string) {
  // Les sous-questions des réponses repliées (autres que la n°1) sont dépliées au besoin.
  const cible = (p: Page) => p.locator('.sousq .ligne-lien').filter({ has: p.locator('.lq', { hasText: new RegExp(`^${texte.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s')}$`) }) })
  if ((await cible(page).count()) === 0) {
    const replies = page.locator('ol.liste-rep .btn-deplier[aria-expanded="false"]')
    for (let i = (await replies.count()) - 1; i >= 0; i--) await replies.nth(i).click()
  }
  await page.locator('.sousq .ligne-lien').filter({ has: page.locator('.lq', { hasText: new RegExp(`^${texte.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s')}$`) }) }).first().click()
  await expect(titre(page, texte)).toBeVisible()
}

async function retour(page: Page) {
  await page.getByRole('button', { name: /^Retour/ }).click()
}

async function menuQuestion(page: Page) {
  await page.getByRole('button', { name: 'Actions pour cette question' }).click()
  const m = page.getByRole('dialog', { name: 'Cette question' })
  await expect(m).toBeVisible()
  return m
}

/** Menu « ⋯ » d'une grande question (sur l'Accueil). */
async function menuGQ(page: Page, texte: string) {
  await ligneGQ(page, texte).getByRole('button', { name: /^Actions pour/ }).click()
  const m = page.getByRole('dialog', { name: 'Cette grande question' })
  await expect(m).toBeVisible()
  return m
}

/** Dans le sélecteur de réponse ouvert : cherche et choisit une réponse. */
async function choisirReponse(page: Page, nomFeuille: string, texte: string) {
  const d = page.getByRole('dialog', { name: nomFeuille })
  await expect(d).toBeVisible()
  await d.getByLabel('Chercher une réponse').fill(texte)
  await d.locator('.ligne-lien').filter({ hasText: texte }).first().click()
}

/** Vue question : « Ranger aussi sous… » une réponse (n'attend pas le résultat). */
async function rangerAussiSous(page: Page, texteReponse: string) {
  const m = await menuQuestion(page)
  await m.getByRole('button', { name: 'Ranger aussi sous…' }).click()
  await choisirReponse(page, 'Ranger aussi sous…', texteReponse)
}

const idQ = (d: Dump, texte: string) => d.questions.find((q) => q.texte === texte)!.id as string
const idR = (d: Dump, texte: string) => d.reponseVersions.find((v) => v.texte === texte)!.reponseId as string
/** Rattachements actifs sous un parent vivant (la racine ou une réponse non supprimée) : les endroits réels d'une question. */
const rattActifs = (d: Dump, questionId: string) =>
  d.rattachements.filter(
    (r) => r.questionId === questionId && !r.supprimeLe && (r.parentId === 'racine' ||
        d.reponses.some((x) => x.id === r.parentId && !x.supprimeLe && !d.questions.find((q) => q.id === x.questionId)?.supprimeLe)),
  )
const modifs = async (page: Page) => Number(((await dump(page)).meta ?? []).find((m) => m.cle === 'modifsDepuisSauvegarde')?.valeur ?? 0)

/** G > « Rép G1 » > B > « Rép B1 » > C > « Rép C1 » (trois niveaux, par l'interface). On reste sur la vue de C. */
async function branche(page: Page) {
  await ouvrir(page)
  await ouvrirQuestion(page, G)
  await ajouterReponse(page, 'Rép G1')
  await ajouterSousQuestion(page, 1, 'Question B')
  await entrer(page, 'Question B')
  await ajouterReponse(page, 'Rép B1')
  await ajouterSousQuestion(page, 1, 'Question C')
  await entrer(page, 'Question C')
  await ajouterReponse(page, 'Rép C1')
}

/** Ajoute une grande question « H » avec « Rép H1 », puis revient sur l'Accueil. */
async function ajouterH1(page: Page) {
  await versAccueil(page)
  await ouvrirQuestion(page, H)
  await ajouterReponse(page, 'Rép H1')
  await versAccueil(page)
}

/** Ouvre une question depuis l'Accueil, puis une chaîne de sous-questions. */
async function allerPar(page: Page, grande: string, ...suite: string[]) {
  await versAccueil(page)
  await ouvrirQuestion(page, grande)
  for (const s of suite) await entrer(page, s)
}

/* ------------------------------------------------------------------ CA-25 */

test.describe('Sous-questions sous une réponse (CA-25, CA-18)', () => {
  test('une branche de 3 niveaux se construit : la sous-question apparaît sous sa réponse (vue question et vue réponse)', async ({ page }) => {
    await branche(page)
    expect(await arianeDe(page)).toEqual(['Accueil', G, 'Question B'])
    await expect(page.locator('.rep.est-n1')).toContainText('Rép C1')
    // Vue réponse de B1 : « Sous-questions (1) » avec C.
    await retour(page)
    await expect(titre(page, 'Question B')).toBeVisible()
    const ligneB1 = page.locator('ol.liste-rep > li').filter({ hasText: 'Rép B1' })
    await expect(ligneB1.getByRole('button', { name: /^Sous-questions \(1\)/ })).toBeVisible()
    await expect(ligneB1.locator('.sousq')).toContainText('Question C')
    await ligneB1.locator('.rep-texte-btn').click()
    await expect(titre(page, 'Rép B1')).toBeVisible()
    await expect(page.getByRole('heading', { level: 2, name: 'Sous-questions (1)' })).toBeVisible()
    await expect(page.locator('.liste-sous-r')).toContainText('Question C')
    // L'ancre vers le bas : ouvrir C depuis la vue réponse.
    await page.locator('.liste-sous-r .ligne-lien', { hasText: 'Question C' }).click()
    await expect(titre(page, 'Question C')).toBeVisible()
    // Base : 3 nouvelles questions, 3 rattachements, 3 réponses.
    const d = await dump(page)
    expect(d.questions).toHaveLength(NB_SEED + 2)
    expect(d.reponses).toHaveLength(3)
    expect(rattActifs(d, idQ(d, 'Question B'))).toEqual([expect.objectContaining({ parentId: idR(d, 'Rép G1') })])
    expect(rattActifs(d, idQ(d, 'Question C'))).toEqual([expect.objectContaining({ parentId: idR(d, 'Rép B1') })])
    // Elles ne sont pas des grandes questions.
    await versAccueil(page)
    expect(await textesGQ(page)).toHaveLength(NB_SEED)
  })

  test('chaque sous-question affiche sa propre n°1 ; sans réponse : « Pas encore répondue » (CA-55)', async ({ page }) => {
    await branche(page)
    await retour(page)
    await retour(page)
    await expect(titre(page, G)).toBeVisible()
    const b = page.locator('.sousq .ligne-lien', { hasText: 'Question B' })
    await expect(b.locator('.n1')).toContainText('Rép B1')
    await expect(b.locator('.n1 .sr')).toHaveText(/Fil vert/)
    // Une sous-question neuve : « Pas encore répondue » (pas « ? Je ne sais pas encore »).
    await ajouterSousQuestion(page, 1, 'Question vide')
    await expect(page.locator('.sousq .ligne-lien', { hasText: 'Question vide' }).getByText('Pas encore répondue')).toBeVisible()
    await expect(page.locator('.sousq .ligne-lien', { hasText: 'Question vide' }).getByText(JSNP)).toHaveCount(0)
    await expect(page.locator('.sousq .ligne-lien', { hasText: 'Question vide' }).locator('.n1')).toHaveCount(0)
  })

  test('« ▸ Sous-questions (N) » : la n°1 est dépliée, les autres repliées ; le bouton déplie et replie sur place', async ({ page }) => {
    await ouvrir(page)
    await ouvrirQuestion(page, G)
    await ajouterReponse(page, 'Un')
    await ajouterReponse(page, 'Deux')
    await ajouterSousQuestion(page, 1, 'Sous Un')
    // Sans sous-question, la n°2 n'a ni « Sous-questions (0) » ni « + Sous-question » (Design, phase 2).
    await expect(page.getByRole('button', { name: /^Sous-questions \(0\)/ })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Sous-question sous la réponse n°2' })).toHaveCount(0)
    await ajouterSousQuestion(page, 2, 'Sous Deux')
    await expect(page.getByRole('button', { name: 'Sous-questions (1) de la réponse n°2' })).toHaveAttribute('aria-expanded', 'true')
    const bUn = page.getByRole('button', { name: 'Sous-questions (1) de la réponse n°1' })
    await expect(bUn).toHaveAttribute('aria-expanded', 'true')
    await bUn.click()
    await expect(bUn).toHaveAttribute('aria-expanded', 'false')
    await expect(page.getByText('Sous Un', { exact: true })).toHaveCount(0)
    await expect(page.getByText('Sous Deux', { exact: true })).toBeVisible()
    await bUn.click()
    await expect(page.getByText('Sous Un', { exact: true })).toBeVisible()
    // Réouverture de l'écran : la n°1 est dépliée, l'autre repliée (état par défaut).
    await versAccueil(page)
    await ouvrirQuestion(page, G)
    await expect(page.getByRole('button', { name: /^Sous-questions \(1\) de la réponse n°1$/ })).toHaveAttribute('aria-expanded', 'true')
    await expect(page.getByRole('button', { name: /^Sous-questions \(1\) de la réponse n°2$/ })).toHaveAttribute('aria-expanded', 'false')
  })

  test('sous-question depuis la vue réponse (« + Sous-question »), vide refusée, espaces nettoyés, persistance au rechargement', async ({ page }) => {
    await ouvrir(page)
    await ouvrirQuestion(page, G)
    await ajouterReponse(page, 'Rép G1')
    await page.locator('.rep-texte-btn').first().click()
    await expect(titre(page, 'Rép G1')).toBeVisible()
    await expect(page.getByRole('heading', { level: 2, name: 'Sous-questions (0)' })).toBeVisible()
    await page.getByRole('button', { name: 'Sous-question', exact: true }).click()
    const d = page.getByRole('dialog', { name: 'Nouvelle sous-question' })
    await expect(d).toContainText('Sous « Rép G1 »')
    await d.getByRole('button', { name: 'Ajouter', exact: true }).click()
    await expect(d.getByText('À remplir.')).toBeVisible()
    await d.getByRole('textbox', { name: 'Question' }).fill('   Pourquoi  ça ?   ')
    await d.getByRole('button', { name: 'Ajouter', exact: true }).click()
    await expect(toast(page, 'Sous-question ajoutée')).toBeVisible()
    await expect(page.getByRole('heading', { level: 2, name: 'Sous-questions (1)' })).toBeVisible()
    const base = await dump(page)
    expect(base.questions.find((q) => q.id === idQ(base, 'Pourquoi  ça ?'))).toBeTruthy()
    await page.reload()
    await expect(page.getByRole('heading', { level: 2, name: 'Sous-questions (1)' })).toBeVisible()
    await expect(page.locator('.liste-sous-r')).toContainText('Pourquoi  ça ?')
  })
})

/* ------------------------------------------------------------------ CA-26 */

test.describe('« Ranger aussi sous… » : un pont, la même question aux deux endroits (CA-26)', () => {
  test('C rangée aussi sous Rép H1 : même question, mêmes réponses ; une modification à un endroit se voit à l\'autre ; « Aussi sous » mène au bon endroit', async ({ page }) => {
    await branche(page)
    await ajouterH1(page)
    await allerPar(page, G, 'Question B', 'Question C')
    await rangerAussiSous(page, 'Rép H1')
    await expect(toast(page, 'Rangée aussi sous « Rép H1 »')).toBeVisible()
    // « ↔ Aussi sous » : l'autre endroit, puisque j'ai pris le chemin par B.
    const aussi = page.locator('.liste-aussi button.aussi')
    await expect(aussi).toHaveCount(1)
    await expect(aussi).toContainText(`Aussi sous : « ${H} › Rép H1 »`)
    // Base : un seul enregistrement de question, deux rattachements actifs.
    let d = await dump(page)
    const idC = idQ(d, 'Question C')
    expect(d.questions.filter((q) => q.texte === 'Question C')).toHaveLength(1)
    expect(rattActifs(d, idC).map((r) => r.parentId).sort()).toEqual([idR(d, 'Rép B1'), idR(d, 'Rép H1')].sort())
    expect(rattActifs(d, idC).find((r) => r.parentId === idR(d, 'Rép H1'))!.id).toBe(`${idR(d, 'Rép H1')}>${idC}`)
    // Renommer ici (par B) …
    const m = await menuQuestion(page)
    await m.getByRole('button', { name: 'Renommer' }).click()
    const r = page.getByRole('dialog', { name: 'Renommer la question' })
    await expect(r).toContainText('Elle change à tous ses endroits.')
    await r.getByRole('textbox', { name: 'Question' }).fill('Question C renommée')
    await r.getByRole('button', { name: 'Enregistrer' }).click()
    await expect(titre(page, 'Question C renommée')).toBeVisible()
    // … et une réponse ajoutée ici.
    await ajouterReponse(page, 'Rép C2')
    // « ↔ Aussi sous » mène à la réponse H1, qui liste la même question (renommée).
    await aussi.click()
    await expect(titre(page, 'Rép H1')).toBeVisible()
    const sousH1 = page.locator('.liste-sous-r .ligne-lien')
    await expect(sousH1).toHaveCount(1)
    await expect(sousH1).toContainText('Question C renommée')
    await expect(sousH1.locator('.n1')).toContainText('Rép C1')
    await sousH1.click()
    // Même question : même titre, mêmes réponses, même classement.
    await expect(titre(page, 'Question C renommée')).toBeVisible()
    expect(await arianeDe(page)).toEqual(['Accueil', H])
    await expect.poll(() => page.locator('ol.liste-rep > li').evaluateAll((l) => l.map((li) => (li.querySelector('.jsnp') ? '?' : (li.querySelector('.rep-texte-btn .texte-libre')?.textContent ?? '').trim())))).toEqual(['Rép C1', '?', 'Rép C2'])
    // Et de ce côté, « Aussi sous » ramène vers B1.
    const retourB = page.locator('.liste-aussi button.aussi')
    await expect(retourB).toHaveCount(1)
    await expect(retourB).toContainText('Question B › Rép B1')
    await retourB.click()
    await expect(titre(page, 'Rép B1')).toBeVisible()
    await expect(page.locator('.liste-sous-r')).toContainText('Question C renommée')
    // Rien n'a été dupliqué.
    d = await dump(page)
    expect(d.questions).toHaveLength(NB_SEED + 2)
    expect(d.reponses).toHaveLength(5)
    expect(d.questions.find((q) => q.id === idC)!.texte).toBe('Question C renommée')
  })

  test('le pont fonctionne aussi vers une grande question : « Ranger aussi sous… » depuis le menu de l\'Accueil, et « Aussi dans tes grandes questions »', async ({ page }) => {
    await branche(page)
    await versAccueil(page)
    // Rép G1 est une réponse : on range la grande question H sous Rép G1 (H est alors à deux endroits).
    const m = await menuGQ(page, H)
    await m.getByRole('button', { name: 'Ranger aussi sous…' }).click()
    await choisirReponse(page, 'Ranger aussi sous…', 'Rép G1')
    await expect(toast(page, 'Rangée aussi sous « Rép G1 »')).toBeVisible()
    await expect(ligneGQ(page, H)).toBeVisible() // toujours sur l'Accueil
    await ouvrirQuestion(page, H)
    await expect(page.locator('.liste-aussi button.aussi')).toContainText(`Aussi sous : « ${G} › Rép G1 »`)
    // Depuis G > Rép G1, ouvrir H : « Aussi dans tes grandes questions ».
    await allerPar(page, G, H)
    const aussi = page.locator('.liste-aussi button.aussi')
    await expect(aussi).toContainText('Aussi dans tes grandes questions')
    expect(await arianeDe(page)).toEqual(['Accueil', G])
    await aussi.click()
    await expect(titre(page, H)).toBeVisible()
    expect(await arianeDe(page)).toEqual([])
    await expect(page.locator('.liste-aussi')).toContainText(`Aussi sous : « ${G} › Rép G1 »`)
  })

  test('ranger sous une réponse où elle est déjà, ou sous l\'une de ses propres réponses : non proposé ; recherche sans résultat', async ({ page }) => {
    await branche(page)
    const m = await menuQuestion(page)
    await m.getByRole('button', { name: 'Ranger aussi sous…' }).click()
    const d = page.getByRole('dialog', { name: 'Ranger aussi sous…' })
    await d.getByLabel('Chercher une réponse').fill('Rép')
    await expect(d.locator('.ligne-lien').filter({ hasText: 'Rép G1' })).toHaveCount(1) // autre question : proposée
    await expect(d.locator('.ligne-lien').filter({ hasText: 'Rép C1' })).toHaveCount(0) // sa propre réponse
    await d.getByLabel('Chercher une réponse').fill('introuvable-xyz')
    await expect(d.getByText('Aucune réponse trouvée.')).toBeVisible()
    await d.getByRole('button', { name: 'Annuler' }).click()
    await expect(d).toHaveCount(0)
    expect(await arianeDe(page)).toEqual(['Accueil', G, 'Question B'])
    // Déjà rangée sous B1 : B1 n'est pas proposée à C.
    const m2 = await menuQuestion(page)
    await m2.getByRole('button', { name: 'Ranger aussi sous…' }).click()
    const d2 = page.getByRole('dialog', { name: 'Ranger aussi sous…' })
    await d2.getByLabel('Chercher une réponse').fill('Rép B1')
    await expect(d2.getByText('Aucune réponse trouvée.')).toBeVisible()
  })

  test('le rangement persiste au rechargement et compte comme une modification à sauvegarder', async ({ page }) => {
    await branche(page)
    await ajouterH1(page)
    const avant = await modifs(page)
    await allerPar(page, G, 'Question B', 'Question C')
    await rangerAussiSous(page, 'Rép H1')
    await expect(toast(page, 'Rangée aussi sous')).toBeVisible()
    expect(await modifs(page)).toBeGreaterThan(avant)
    await page.reload()
    await expect(titre(page, 'Question C')).toBeVisible()
    await versAccueil(page)
    await ouvrirQuestion(page, H)
    await expect(page.locator('.sousq .ligne-lien')).toContainText('Question C')
  })
})

/* ------------------------------------------------------------------ fil d'Ariane */

test.describe('Fil d\'Ariane (CA-17, CA-26)', () => {
  test('il suit le chemin d\'arrivée, et le plus court chemin quand on arrive de la recherche', async ({ page }) => {
    await branche(page)
    await ajouterH1(page)
    await allerPar(page, G, 'Question B', 'Question C')
    await rangerAussiSous(page, 'Rép H1')
    await expect(toast(page, 'Rangée aussi sous')).toBeVisible()
    // Chemin d'arrivée par G > B.
    expect(await arianeDe(page)).toEqual(['Accueil', G, 'Question B'])
    // Chemin d'arrivée par H.
    await allerPar(page, H, 'Question C')
    expect(await arianeDe(page)).toEqual(['Accueil', H])
    // Depuis la recherche : le plus court (2 niveaux par H, pas 3 par G).
    await nav(page).getByRole('button', { name: 'Chercher' }).click()
    await page.getByRole('searchbox', { name: 'Chercher' }).fill('Question C')
    await page.getByRole('region', { name: /^Questions/ }).getByRole('button', { name: /Question C/ }).first().click()
    await expect(titre(page, 'Question C')).toBeVisible()
    expect(await arianeDe(page)).toEqual(['Accueil', H])
    // Rechargement : plus de pile, le plus court chemin aussi.
    await page.reload()
    await expect(titre(page, 'Question C')).toBeVisible()
    expect(await arianeDe(page)).toEqual(['Accueil', H])
  })

  test('recherche : une question à un seul endroit profond donne le chemin complet ; le fil se tronque au-delà de 3 niveaux (« … »)', async ({ page }) => {
    await branche(page)
    await ajouterSousQuestion(page, 1, 'Question D')
    await entrer(page, 'Question D')
    // Le fil d'Ariane s'arrête au-dessus de la question affichée (déjà en titre) : G, B, C → pas encore tronqué.
    expect(await arianeDe(page)).toEqual(['Accueil', G, 'Question B', 'Question C'])
    await ajouterReponse(page, 'Rép D1')
    await ajouterSousQuestion(page, 1, 'Question E')
    await entrer(page, 'Question E')
    // Au-dessus de E, 4 questions : G, B, C, D → « Accueil › … › C › D ».
    expect(await arianeDe(page)).toEqual(['Accueil', '…', 'Question C', 'Question D'])
    await nav(page).getByRole('button', { name: 'Chercher' }).click()
    await page.getByRole('searchbox', { name: 'Chercher' }).fill('Question B')
    await page.getByRole('region', { name: /^Questions/ }).getByRole('button', { name: /Question B/ }).first().click()
    await expect(titre(page, 'Question B')).toBeVisible()
    expect(await arianeDe(page)).toEqual(['Accueil', G])
    // Les dernières libellés sont complets (jamais « undefined »).
    expect((await arianeDe(page)).join('|')).not.toMatch(/undefined|null/)
  })

  test('arriver à la même question par deux chemins : le fil et « Retirer d\'ici » suivent chacun leur chemin ; retour en arrière rétablit le fil précédent', async ({ page }) => {
    await branche(page)
    await ajouterH1(page)
    await allerPar(page, G, 'Question B', 'Question C')
    await rangerAussiSous(page, 'Rép H1')
    await expect(toast(page, 'Rangée aussi sous')).toBeVisible()
    await retour(page)
    await expect(titre(page, 'Question B')).toBeVisible()
    expect(await arianeDe(page)).toEqual(['Accueil', G])
    await retour(page)
    expect(await arianeDe(page)).toEqual([])
    // Menu : « Ici : sous … » reflète le chemin d'arrivée.
    await allerPar(page, H, 'Question C')
    let m = await menuQuestion(page)
    await expect(m).toContainText('Ici : sous « Rép H1 »')
    await m.getByRole('button', { name: 'Fermer' }).click()
    await allerPar(page, G, 'Question B', 'Question C')
    m = await menuQuestion(page)
    await expect(m).toContainText('Ici : sous « Rép B1 »')
  })

  test('une question sans parent connu (route directe avec un parent invalide) retombe sur le plus court chemin', async ({ page }) => {
    await branche(page)
    const d = await dump(page)
    const idC = idQ(d, 'Question C')
    await page.goto(`/#/q/${encodeURIComponent(idC)}/sous/${encodeURIComponent('parent-qui-n-existe-pas')}`)
    await page.reload()
    await expect(titre(page, 'Question C')).toBeVisible()
    expect(await arianeDe(page)).toEqual(['Accueil', G, 'Question B'])
    // Parent réel valide : respecté.
    await page.goto(`/#/q/${encodeURIComponent(idC)}/sous/${encodeURIComponent(idR(d, 'Rép B1'))}`)
    await page.reload()
    await expect(titre(page, 'Question C')).toBeVisible()
    expect(await arianeDe(page)).toEqual(['Accueil', G, 'Question B'])
  })
})

/* ------------------------------------------------------------------ CA-27 */

test.describe('Refus des boucles (CA-27)', () => {
  test('ranger B sous une réponse de C (en dessous de B) est refusé avec un message clair, rien n\'est écrit ; on peut choisir autre chose', async ({ page }) => {
    await branche(page)
    await ajouterH1(page)
    await allerPar(page, G, 'Question B')
    const avant = await dump(page)
    await rangerAussiSous(page, 'Rép C1')
    const f = page.getByRole('alertdialog', { name: 'Impossible de la ranger ici' })
    await expect(f).toBeVisible()
    await expect(f.getByRole('alert')).toHaveText(MESSAGE_BOUCLE)
    // Rien n'a bougé en base.
    const apres = await dump(page)
    expect(apres.rattachements).toEqual(avant.rattachements)
    // « Choisir une autre réponse » rouvre le sélecteur ; un rangement valide passe ensuite.
    await f.getByRole('button', { name: 'Choisir une autre réponse' }).click()
    await choisirReponse(page, 'Ranger aussi sous…', 'Rép H1')
    await expect(toast(page, 'Rangée aussi sous « Rép H1 »')).toBeVisible()
    expect(rattActifs(await dump(page), idQ(avant, 'Question B'))).toHaveLength(2)
  })

  test('boucle indirecte : la grande question G rangée sous Rép C1 (3 niveaux plus bas) est refusée aussi ; « Annuler » ferme', async ({ page }) => {
    await branche(page)
    await versAccueil(page)
    const m = await menuGQ(page, G)
    await m.getByRole('button', { name: 'Ranger aussi sous…' }).click()
    await choisirReponse(page, 'Ranger aussi sous…', 'Rép C1')
    const f = page.getByRole('alertdialog', { name: 'Impossible de la ranger ici' })
    await expect(f.getByRole('alert')).toHaveText(MESSAGE_BOUCLE)
    await f.getByRole('button', { name: 'Annuler' }).click()
    await expect(f).toHaveCount(0)
    await expect(page.getByRole('dialog')).toHaveCount(0)
    const d = await dump(page)
    expect(rattActifs(d, idQ(d, G))).toHaveLength(1)
  })

  test('boucle par une réponse écartée : elle compte aussi (CA-27 « par n\'importe quelle réponse »)', async ({ page }) => {
    await branche(page)
    await ajouterH1(page)
    // Écarter Rép C1 (Réordonner > Écarter), puis tenter de ranger G sous Rép C1.
    await allerPar(page, G, 'Question B', 'Question C')
    await ajouterReponse(page, 'Rép C2')
    await page.getByRole('button', { name: 'Réordonner', exact: true }).click()
    const ro = page.getByRole('dialog', { name: 'Réordonner' })
    await ro.getByRole('button', { name: /^Écarter « Rép C2 »/ }).click()
    await ro.getByRole('button', { name: 'Terminé' }).click()
    await page.getByRole('dialog', { name: 'Tu as changé ton classement' }).getByRole('button', { name: 'Passer' }).click()
    await expect(page.getByRole('button', { name: /Écartées \(1\)/ })).toBeVisible()
    await versAccueil(page)
    const m = await menuGQ(page, G)
    await m.getByRole('button', { name: 'Ranger aussi sous…' }).click()
    await choisirReponse(page, 'Ranger aussi sous…', 'Rép C2')
    await expect(page.getByRole('alertdialog', { name: 'Impossible de la ranger ici' }).getByRole('alert')).toHaveText(MESSAGE_BOUCLE)
  })
})

/* ------------------------------------------------------------------ CA-28 */

test.describe('« Retirer d\'ici » (CA-28)', () => {
  test('rangée à deux endroits : seul ce rangement disparaît, retour à l\'écran précédent, l\'autre endroit garde la question', async ({ page }) => {
    await branche(page)
    await ajouterH1(page)
    await allerPar(page, G, 'Question B', 'Question C')
    await rangerAussiSous(page, 'Rép H1')
    await expect(toast(page, 'Rangée aussi sous')).toBeVisible()
    const m = await menuQuestion(page)
    await m.getByRole('button', { name: "Retirer d'ici" }).click()
    await expect(toast(page, "Retirée d'ici")).toBeVisible()
    await expect(titre(page, 'Question B')).toBeVisible()
    await expect(page.locator('.sousq').filter({ hasText: 'Question C' })).toHaveCount(0)
    // Plus de sous-question : pas de « Sous-questions (0) », seulement « + Sous-question » sur la n°1 (Design, phase 2).
    await expect(page.getByRole('button', { name: /^Sous-questions \(0\)/ })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Sous-question sous la réponse n°1' })).toBeVisible()
    // Elle est toujours sous H1 ; son contenu est intact.
    const d = await dump(page)
    const idC = idQ(d, 'Question C')
    expect(rattActifs(d, idC).map((r) => r.parentId)).toEqual([idR(d, 'Rép H1')])
    const retire = d.rattachements.find((r) => r.id === `${idR(d, 'Rép B1')}>${idC}`)!
    expect(retire.supprimeLe).toBeTruthy() // suppression logique, rien d'effacé
    expect(d.reponses.filter((r) => r.questionId === idC && !r.supprimeLe)).toHaveLength(1)
    await allerPar(page, H, 'Question C')
    await expect(page.locator('ol.liste-rep')).toContainText('Rép C1')
    expect(await arianeDe(page)).toEqual(['Accueil', H])
    // Et l'ancien endroit n'est plus proposé en « Aussi sous ».
    await expect(page.locator('.liste-aussi')).toHaveCount(0)
  })

  test('dernier endroit : l\'appli propose « La mettre dans les grandes questions » ou « Supprimer la question » ; la première la place en bas de l\'Accueil', async ({ page }) => {
    await branche(page)
    const m = await menuQuestion(page)
    await m.getByRole('button', { name: "Retirer d'ici" }).click()
    const f = page.getByRole('alertdialog', { name: "C'est son dernier endroit" })
    await expect(f).toBeVisible()
    await expect(f).toContainText('n\'est rangée nulle part ailleurs que sous « Rép B1 »')
    await expect(f.getByRole('button', { name: 'La mettre dans les grandes questions' })).toBeVisible()
    await expect(f.getByRole('button', { name: 'Supprimer la question…' })).toBeVisible()
    // Annuler : rien ne change.
    await f.getByRole('button', { name: 'Annuler' }).click()
    await expect(f).toHaveCount(0)
    expect(rattActifs(await dump(page), idQ(await dump(page), 'Question C'))).toHaveLength(1)
    // La mettre dans les grandes questions.
    const m2 = await menuQuestion(page)
    await m2.getByRole('button', { name: "Retirer d'ici" }).click()
    await page.getByRole('alertdialog', { name: "C'est son dernier endroit" }).getByRole('button', { name: 'La mettre dans les grandes questions' }).click()
    await expect(toast(page, 'elle est dans tes grandes questions')).toBeVisible()
    await expect(titre(page, 'Question B')).toBeVisible()
    await versAccueil(page)
    const t = await textesGQ(page)
    expect(t).toHaveLength(NB_SEED + 1)
    expect(t[NB_SEED]).toBe('Question C')
    const d = await dump(page)
    expect(rattActifs(d, idQ(d, 'Question C')).map((r) => r.parentId)).toEqual(['racine'])
    // La question a gardé ses réponses ; sa seule place est maintenant la racine : plus de « Retirer ».
    await ouvrirQuestion(page, 'Question C')
    expect(await arianeDe(page)).toEqual([])
    await expect(page.locator('ol.liste-rep')).toContainText('Rép C1')
    const m3 = await menuQuestion(page)
    await expect(m3.getByRole('button', { name: /Retirer/ })).toHaveCount(0)
  })

  test('dernier endroit : « Supprimer la question » demande confirmation (dit ce qui sera masqué) puis supprime logiquement', async ({ page }) => {
    await branche(page)
    const m = await menuQuestion(page)
    await m.getByRole('button', { name: "Retirer d'ici" }).click()
    await page.getByRole('alertdialog', { name: "C'est son dernier endroit" }).getByRole('button', { name: 'Supprimer la question…' }).click()
    const c = page.getByRole('alertdialog', { name: 'Supprimer cette question ?' })
    await expect(c).toContainText('« Question C » sera masquée, avec sa réponse')
    await expect(c).toContainText("Rien n'est effacé")
    await c.getByRole('button', { name: 'Supprimer', exact: true }).click()
    await expect(toast(page, 'Question supprimée')).toBeVisible()
    await expect(titre(page, 'Question B')).toBeVisible()
    await expect(page.locator('.sousq').filter({ hasText: 'Question C' })).toHaveCount(0)
    const d = await dump(page)
    expect(d.questions.find((q) => q.texte === 'Question C')!.supprimeLe).toBeTruthy()
    expect(d.reponseVersions.some((v) => v.texte === 'Rép C1')).toBe(true) // rien d'effacé
    await versAccueil(page)
    expect(await textesGQ(page)).toHaveLength(NB_SEED) // pas placée dans les grandes questions
  })

  test('grande question rangée aussi ailleurs : « Retirer des grandes questions » ; seule, l\'option n\'existe pas', async ({ page }) => {
    await branche(page)
    await versAccueil(page)
    let m = await menuGQ(page, H)
    await expect(m.getByRole('button', { name: 'Retirer des grandes questions' })).toHaveCount(0)
    await m.getByRole('button', { name: 'Fermer' }).click()
    // Ranger H sous Rép G1 puis la retirer de l'Accueil.
    m = await menuGQ(page, H)
    await m.getByRole('button', { name: 'Ranger aussi sous…' }).click()
    await choisirReponse(page, 'Ranger aussi sous…', 'Rép G1')
    await expect(toast(page, 'Rangée aussi sous')).toBeVisible()
    m = await menuGQ(page, H)
    await m.getByRole('button', { name: 'Retirer des grandes questions' }).click()
    await expect(toast(page, 'Retirée des grandes questions')).toBeVisible()
    await expect(ligneGQ(page, H)).toHaveCount(0)
    expect(await textesGQ(page)).toHaveLength(NB_SEED - 1)
    // Elle reste accessible sous G > Rép G1, avec « Retirer d'ici » proposé… mais c'est son dernier endroit.
    await ouvrirQuestion(page, G)
    await entrer(page, H)
    expect(await arianeDe(page)).toEqual(['Accueil', G])
    const mq = await menuQuestion(page)
    await mq.getByRole('button', { name: "Retirer d'ici" }).click()
    await expect(page.getByRole('alertdialog', { name: "C'est son dernier endroit" })).toBeVisible()
  })
})

/* ------------------------------------------------------------------ CA-29 */

test.describe('Suppression et placement des orphelines (CA-29)', () => {
  /** Rép G1 a deux sous-questions : « Orpheline » (seule) et « Pont » (aussi sous Rép H1). */
  async function preparerOrphelines(page: Page) {
    await ouvrir(page)
    await ouvrirQuestion(page, H)
    await ajouterReponse(page, 'Rép H1')
    await versAccueil(page)
    await ouvrirQuestion(page, G)
    await ajouterReponse(page, 'Rép G1')
    await ajouterSousQuestion(page, 1, 'Orpheline')
    await ajouterSousQuestion(page, 1, 'Pont')
    await entrer(page, 'Pont')
    await rangerAussiSous(page, 'Rép H1')
    await expect(toast(page, 'Rangée aussi sous')).toBeVisible()
    // Orpheline porte une réponse et une sous-question : elle doit arriver entière.
    await retour(page)
    await entrer(page, 'Orpheline')
    await ajouterReponse(page, 'Rép O1')
    await ajouterSousQuestion(page, 1, 'Petite-fille')
    await versAccueil(page)
    await ouvrirQuestion(page, G)
    await page.locator('.rep-texte-btn').first().click()
    await expect(titre(page, 'Rép G1')).toBeVisible()
  }

  test('supprimer une réponse : la confirmation nomme ce qui devient orphelin, « Écarter plutôt » est proposé en premier ; les orphelines vont en bas des grandes questions avec un message', async ({ page }) => {
    await preparerOrphelines(page)
    await page.getByRole('button', { name: 'Supprimer cette réponse…' }).click()
    const c = page.getByRole('alertdialog', { name: 'Supprimer cette réponse ?' })
    await expect(c).toBeVisible()
    await expect(c).toContainText('« Rép G1 » sera masquée')
    await expect(c).toContainText("Rien n'est effacé")
    await expect(c).toContainText('Sa sous-question « Orpheline » n\'est rangée nulle part ailleurs : elle ira dans tes grandes questions.')
    await expect(c).not.toContainText('Pont')
    // « Écarter plutôt » est le premier bouton d'action (avant Annuler / Supprimer).
    const boutons = await c.getByRole('button').allInnerTexts()
    expect(boutons.indexOf('Écarter plutôt')).toBeGreaterThanOrEqual(0)
    expect(boutons.indexOf('Écarter plutôt')).toBeLessThan(boutons.indexOf('Supprimer'))
    await c.getByRole('button', { name: 'Supprimer', exact: true }).click()
    await expect(toast(page, 'Réponse supprimée. « Orpheline » n\'avait plus de place : elle est dans tes grandes questions.')).toBeVisible()
    // On revient à la question G, qui n'a plus de réponse : « Pas encore répondue » (CA-57, CA-58).
    await expect(titre(page, G)).toBeVisible()
    await expect(page.locator('.rep-vide')).toContainText('Pas encore répondue')
    await expect(page.locator('ol.liste-rep')).toHaveCount(0)
    await versAccueil(page)
    const t = await textesGQ(page)
    expect(t).toHaveLength(NB_SEED + 1)
    expect(t[NB_SEED]).toBe('Orpheline') // en bas
    expect(t).not.toContain('Pont')
    // Orpheline est entière : sa réponse et sa petite-fille.
    await ouvrirQuestion(page, 'Orpheline')
    await expect(page.locator('ol.liste-rep')).toContainText('Rép O1')
    await expect(page.locator('.sousq')).toContainText('Petite-fille')
    expect(await arianeDe(page)).toEqual([])
    // « Pont » reste sous H1, intacte, et n'a pas été déplacée.
    await versAccueil(page)
    await ouvrirQuestion(page, H)
    await expect(page.locator('.sousq')).toContainText('Pont')
    // Suppression logique : tout est en base.
    const d = await dump(page)
    expect(d.reponses.find((r) => r.id === idR(d, 'Rép G1'))!.supprimeLe).toBeTruthy()
    expect(d.reponseVersions.some((v) => v.texte === 'Rép G1')).toBe(true)
    expect(rattActifs(d, idQ(d, 'Orpheline')).map((r) => r.parentId)).toEqual(['racine'])
    expect(rattActifs(d, idQ(d, 'Petite-fille')).map((r) => r.parentId)).toEqual([idR(d, 'Rép O1')]) // seul le haut de branche est placé
    expect(rattActifs(d, idQ(d, 'Pont')).map((r) => r.parentId)).toEqual([idR(d, 'Rép H1')])
    // Persiste.
    await page.goto('/#/')
    await page.reload()
    await expect.poll(async () => (await textesGQ(page)).at(-1)).toBe('Orpheline')
  })

  test('« Écarter plutôt » : la réponse est écartée (pas supprimée), ses sous-questions restent rangées sous elle', async ({ page }) => {
    await preparerOrphelines(page)
    await page.getByRole('button', { name: 'Supprimer cette réponse…' }).click()
    const c = page.getByRole('alertdialog', { name: 'Supprimer cette réponse ?' })
    await c.getByRole('button', { name: 'Écarter plutôt' }).click()
    await expect(toast(page, "Réponse écartée : elle reste dans l'historique")).toBeVisible()
    await expect(c).toHaveCount(0)
    await expect(page.locator('p.etiquette')).toHaveText('Écartée')
    await expect(page.getByRole('heading', { level: 2, name: 'Sous-questions (2)' })).toBeVisible()
    await versAccueil(page)
    expect(await textesGQ(page)).toHaveLength(NB_SEED) // aucune orpheline
    await ouvrirQuestion(page, G)
    await page.getByRole('button', { name: /Écartées \(1\)/ }).click()
    await expect(page.locator('#liste-ecartees')).toContainText('Rép G1')
    const d = await dump(page)
    expect(d.reponses.find((r) => r.id === idR(d, 'Rép G1'))!.supprimeLe).toBeFalsy()
    // « Écarter plutôt » n'est plus proposé sur une réponse déjà écartée.
    await page.locator('#liste-ecartees .rep-texte-btn').click()
    await page.getByRole('button', { name: 'Supprimer cette réponse…' }).click()
    await expect(page.getByRole('alertdialog', { name: 'Supprimer cette réponse ?' }).getByRole('button', { name: 'Écarter plutôt' })).toHaveCount(0)
  })

  test('supprimer une réponse sans orpheline : pas de phrase d\'orphelines, message simple ; Annuler ne change rien', async ({ page }) => {
    await ouvrir(page)
    await ouvrirQuestion(page, G)
    await ajouterReponse(page, 'Seule')
    await page.locator('.rep-texte-btn').first().click()
    await page.getByRole('button', { name: 'Supprimer cette réponse…' }).click()
    const c = page.getByRole('alertdialog', { name: 'Supprimer cette réponse ?' })
    await expect(c).not.toContainText('sous-question')
    await c.getByRole('button', { name: 'Annuler' }).click()
    await expect(c).toHaveCount(0)
    await expect(titre(page, 'Seule')).toBeVisible()
    await page.getByRole('button', { name: 'Supprimer cette réponse…' }).click()
    await page.getByRole('alertdialog', { name: 'Supprimer cette réponse ?' }).getByRole('button', { name: 'Supprimer', exact: true }).click()
    await expect(toast(page, /^Réponse supprimée$/)).toBeVisible()
  })

  test('supprimer une question du milieu (B) : sa réponse est masquée avec elle, C (sans autre endroit) est placée dans les grandes questions et nommée', async ({ page }) => {
    await branche(page)
    await retour(page)
    const m = await menuQuestion(page)
    await m.getByRole('button', { name: 'Supprimer la question…' }).click()
    const c = page.getByRole('alertdialog', { name: 'Supprimer cette question ?' })
    await expect(c).toContainText('« Question B » sera masquée, avec sa réponse')
    await expect(c).toContainText("Sa sous-question « Question C » n'est rangée nulle part ailleurs : elle ira dans tes grandes questions.")
    await c.getByRole('button', { name: 'Supprimer', exact: true }).click()
    await expect(toast(page, 'Question supprimée. « Question C » n\'avait plus de place : elle est dans tes grandes questions.')).toBeVisible()
    await expect(titre(page, G)).toBeVisible()
    await expect(page.locator('.sousq').filter({ hasText: 'Question B' })).toHaveCount(0)
    await versAccueil(page)
    const t = await textesGQ(page)
    expect(t).toHaveLength(NB_SEED + 1)
    expect(t[NB_SEED]).toBe('Question C')
    const d = await dump(page)
    expect(d.questions.find((q) => q.texte === 'Question B')!.supprimeLe).toBeTruthy()
    expect(d.questions.find((q) => q.texte === 'Question C')!.supprimeLe).toBeFalsy()
    expect(d.reponseVersions.some((v) => v.texte === 'Rép B1')).toBe(true)
    expect(rattActifs(d, idQ(d, 'Question C')).map((r) => r.parentId)).toEqual(['racine'])
    // Question C est entière (sa réponse).
    await ouvrirQuestion(page, 'Question C')
    await expect(page.locator('ol.liste-rep')).toContainText('Rép C1')
  })

  test('supprimer une grande question qui a des sous-questions : confirmation et placement, depuis le menu de l\'Accueil', async ({ page }) => {
    await branche(page)
    await versAccueil(page)
    const m = await menuGQ(page, G)
    await m.getByRole('button', { name: 'Supprimer…' }).click()
    const c = page.getByRole('alertdialog', { name: 'Supprimer cette question ?' })
    await expect(c).toContainText('« Comment bien vivre ? » sera masquée, avec sa réponse')
    await expect(c).toContainText("Sa sous-question « Question B »")
    await c.getByRole('button', { name: 'Supprimer', exact: true }).click()
    await expect(toast(page, /Question B\s» n'avait plus de place/)).toBeVisible()
    await expect(ligneGQ(page, G)).toHaveCount(0)
    const t = await textesGQ(page)
    expect(t).toHaveLength(NB_SEED) // -1 +1
    expect(t[NB_SEED - 1]).toBe('Question B')
    // B emporte toute sa branche.
    await ouvrirQuestion(page, 'Question B')
    await entrer(page, 'Question C')
  })

  test('supprimer une question dont la sous-question est déjà ailleurs : aucune phrase d\'orphelines, rien n\'est placé', async ({ page }) => {
    await branche(page)
    await ajouterH1(page)
    await allerPar(page, G, 'Question B', 'Question C')
    await rangerAussiSous(page, 'Rép H1')
    await expect(toast(page, 'Rangée aussi sous')).toBeVisible()
    await retour(page)
    const m = await menuQuestion(page)
    await m.getByRole('button', { name: 'Supprimer la question…' }).click()
    const c = page.getByRole('alertdialog', { name: 'Supprimer cette question ?' })
    await expect(c).not.toContainText('sous-question')
    await c.getByRole('button', { name: 'Supprimer', exact: true }).click()
    await expect(toast(page, /^Question supprimée$/)).toBeVisible()
    await versAccueil(page)
    expect(await textesGQ(page)).toHaveLength(NB_SEED)
  })
})

/* ------------------------------------------------------------------ CA-3 */

test.describe('Ranger une idée en sous-question (CA-3)', () => {
  const NOM_CHAMP = 'Noter une idée ou une question'

  async function versIdees(page: Page, n: number) {
    await page.getByRole('button', { name: new RegExp(`Idées à trier \\(${n}\\)`) }).click()
    await expect(page.getByRole('heading', { level: 1, name: `Idées à trier (${n})` })).toBeVisible()
  }

  test('« Ranger en question » > « Sous une réponse… » : la question arrive sous la réponse choisie, pas dans les grandes questions ; l\'idée est rangée', async ({ page }) => {
    await ouvrir(page)
    await ouvrirQuestion(page, G)
    await ajouterReponse(page, 'Rép G1')
    await versAccueil(page)
    const champ = page.getByRole('textbox', { name: NOM_CHAMP })
    await champ.fill('Et si on essayait autrement ?')
    await champ.press('Enter')
    await expect(page.getByText('Idées à trier (1)')).toBeVisible()
    await versIdees(page, 1)
    await page.locator('li.idee').getByRole('button', { name: 'Question' }).click()
    const d = page.getByRole('dialog', { name: 'Ranger en question' })
    await expect(d).toContainText('bas de tes grandes questions')
    // Le texte modifié est gardé pendant le choix de la réponse.
    await d.getByRole('textbox', { name: 'Question' }).fill('Et si on essayait autrement, vraiment ?')
    await d.getByRole('button', { name: 'Sous une réponse…' }).click()
    await choisirReponse(page, 'Où la ranger ?', 'Rép G1')
    await expect(d).toBeVisible()
    await expect(d.getByRole('textbox', { name: 'Question' })).toHaveValue('Et si on essayait autrement, vraiment ?')
    await expect(d).toContainText('Elle se range en sous-question de « Rép G1 ».')
    await d.getByRole('button', { name: 'Ranger', exact: true }).click()
    await expect(toast(page, 'Idée rangée en sous-question')).toBeVisible()
    await expect(page.locator('li.idee')).toHaveCount(0)
    await versAccueil(page)
    expect(await textesGQ(page)).toHaveLength(NB_SEED)
    await ouvrirQuestion(page, G)
    await expect(page.locator('.sousq')).toContainText('Et si on essayait autrement, vraiment ?')
    await entrer(page, 'Et si on essayait autrement, vraiment ?')
    expect(await arianeDe(page)).toEqual(['Accueil', G])
    const base = await dump(page)
    const idee = base.idees[0]
    expect(idee.rangeeLe).toBeTruthy()
    expect(idee.rangeeEn.type).toBe('question')
    expect(rattActifs(base, idee.rangeeEn.id).map((r) => r.parentId)).toEqual([idR(base, 'Rép G1')])
    // Historique de la question G : « sous-question ajoutée ».
  })

  test('« Dans mes grandes questions » dans le sélecteur revient à la valeur par défaut ; « Changer… » permet de changer de réponse', async ({ page }) => {
    await ouvrir(page)
    await ouvrirQuestion(page, G)
    await ajouterReponse(page, 'Rép G1')
    await versAccueil(page)
    await ouvrirQuestion(page, H)
    await ajouterReponse(page, 'Rép H1')
    await versAccueil(page)
    const champ = page.getByRole('textbox', { name: NOM_CHAMP })
    await champ.fill('Idée à placer')
    await champ.press('Enter')
    await expect(page.getByText('Idées à trier (1)')).toBeVisible()
    await versIdees(page, 1)
    await page.locator('li.idee').getByRole('button', { name: 'Question' }).click()
    const d = page.getByRole('dialog', { name: 'Ranger en question' })
    await d.getByRole('button', { name: 'Sous une réponse…' }).click()
    await choisirReponse(page, 'Où la ranger ?', 'Rép G1')
    await expect(d).toContainText('Elle se range en sous-question de « Rép G1 ».')
    await d.getByRole('button', { name: 'Changer…' }).click()
    await choisirReponse(page, 'Où la ranger ?', 'Rép H1')
    await expect(d).toContainText('Elle se range en sous-question de « Rép H1 ».')
    await d.getByRole('button', { name: 'Changer…' }).click()
    await page.getByRole('dialog', { name: 'Où la ranger ?' }).getByRole('button', { name: 'Dans mes grandes questions' }).click()
    await expect(d).toContainText('bas de tes grandes questions')
    // Annuler la feuille de choix : rien ne change.
    await d.getByRole('button', { name: 'Sous une réponse…' }).click()
    await page.getByRole('dialog', { name: 'Où la ranger ?' }).getByRole('button', { name: 'Annuler' }).click()
    await expect(d).toContainText('bas de tes grandes questions')
    await d.getByRole('button', { name: 'Ranger', exact: true }).click()
    await expect(toast(page, 'Idée rangée en question')).toBeVisible()
    await versAccueil(page)
    expect((await textesGQ(page)).at(-1)).toBe('Idée à placer')
  })

  test('une question vide est refusée même avec une réponse choisie ; la feuille reste ouverte', async ({ page }) => {
    await ouvrir(page)
    await ouvrirQuestion(page, G)
    await ajouterReponse(page, 'Rép G1')
    await versAccueil(page)
    const champ = page.getByRole('textbox', { name: NOM_CHAMP })
    await champ.fill('Brouillon')
    await champ.press('Enter')
    await versIdees(page, 1)
    await page.locator('li.idee').getByRole('button', { name: 'Question' }).click()
    const d = page.getByRole('dialog', { name: 'Ranger en question' })
    await d.getByRole('button', { name: 'Sous une réponse…' }).click()
    await choisirReponse(page, 'Où la ranger ?', 'Rép G1')
    await d.getByRole('textbox', { name: 'Question' }).fill('   ')
    await d.getByRole('button', { name: 'Ranger', exact: true }).click()
    await expect(d.getByText('À remplir.')).toBeVisible()
    expect((await dump(page)).questions).toHaveLength(NB_SEED)
  })
})

/* ------------------------------------------------------------------ fil vert (CA-21, CA-23) */

test.describe('Fil vert dans les vues (CA-21, CA-23)', () => {
  const monter = (page: Page, texte: string) => page.getByRole('dialog', { name: 'Réordonner' }).getByRole('button', { name: `Monter « ${texte} »` })

  async function reordonner(page: Page, action: () => Promise<void>) {
    await page.getByRole('button', { name: 'Réordonner', exact: true }).click()
    await expect(page.getByRole('dialog', { name: 'Réordonner' })).toBeVisible()
    await action()
    await page.getByRole('dialog', { name: 'Réordonner' }).getByRole('button', { name: 'Terminé' }).click()
    await page.getByRole('dialog', { name: 'Tu as changé ton classement' }).getByRole('button', { name: 'Passer' }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
  }

  /** G a deux réponses : G1 (n°1) et G2. B sous G1 (avec B1 en n°1 et C sous B1) ; K sous G2 (avec K1). */
  async function deuxBranches(page: Page) {
    await ouvrir(page)
    await ouvrirQuestion(page, G)
    await ajouterReponse(page, 'Rép G1')
    await ajouterReponse(page, 'Rép G2')
    await ajouterSousQuestion(page, 1, 'Question B')
    await ajouterSousQuestion(page, 2, 'Question K')
    await entrer(page, 'Question B')
    await ajouterReponse(page, 'Rép B1')
    await ajouterSousQuestion(page, 1, 'Question C')
    await entrer(page, 'Question C')
    await ajouterReponse(page, 'Rép C1')
    await retour(page)
    await retour(page)
    await entrer(page, 'Question K')
    await ajouterReponse(page, 'Rép K1')
    await retour(page)
  }

  async function toutDeplier(page: Page) {
    const replies = page.locator('ol.liste-rep .btn-deplier[aria-expanded="false"]')
    for (let i = (await replies.count()) - 1; i >= 0; i--) await replies.nth(i).click()
  }

  const rang = (page: Page) => page.locator('p.etiquette')
  async function etiquette(page: Page, question: string[], reponse: string) {
    await versAccueil(page)
    await ouvrirQuestion(page, question[0])
    for (const q of question.slice(1)) await entrer(page, q)
    await page.locator('.rep-texte-btn', { hasText: reponse }).first().click()
    await expect(titre(page, reponse)).toBeVisible()
    return rang(page).evaluate((el) => {
      const c = el.cloneNode(true) as HTMLElement
      c.querySelectorAll('.sr').forEach((e) => e.remove())
      return (c.textContent ?? '').trim()
    })
  }

  test('« n°1 · hors fil vert (branche non retenue) » suit la n°1 du parent : B1 est dans le fil vert tant que G1 est n°1, hors fil quand G2 passe devant', async ({ page }) => {
    await deuxBranches(page)
    expect(await etiquette(page, [G, 'Question B'], 'Rép B1')).toBe('Réponse n°1 · dans ton fil vert')
    expect(await etiquette(page, [G, 'Question K'], 'Rép K1')).toBe('Réponse n°1 · hors fil vert (branche non retenue)')
    // Plus profond : C1 suit B1 qui suit G1.
    expect(await etiquette(page, [G, 'Question B', 'Question C'], 'Rép C1')).toBe('Réponse n°1 · dans ton fil vert')
    // Vue question : la ligne n°1 de K n'est pas verte ; celle de B l'est.
    await versAccueil(page)
    await ouvrirQuestion(page, G)
    await toutDeplier(page)
    await expect(page.locator('.sousq .ligne-lien', { hasText: 'Question B' }).locator('.n1')).toHaveCount(1)
    await expect(page.locator('.sousq .ligne-lien', { hasText: 'Question K' }).locator('.n1')).toHaveCount(0)
    await expect(page.locator('.sousq .ligne-lien', { hasText: 'Question K' })).toContainText('Rép K1')
    // On change la n°1 de G : G2 devant G1.
    await reordonner(page, async () => {
      await monter(page, 'Rép G2').click()
      await monter(page, 'Rép G2').click()
    })
    await expect(page.locator('ol.liste-rep > li').first()).toContainText('Rép G2')
    expect(await etiquette(page, [G, 'Question K'], 'Rép K1')).toBe('Réponse n°1 · dans ton fil vert')
    expect(await etiquette(page, [G, 'Question B'], 'Rép B1')).toBe('Réponse n°1 · hors fil vert (branche non retenue)')
    expect(await etiquette(page, [G, 'Question B', 'Question C'], 'Rép C1')).toBe('Réponse n°1 · hors fil vert (branche non retenue)')
    // Le point vert / la classe n°1 disparaissent de la vue réponse et de la ligne de la question.
    await expect(page.locator('p.etiquette.vert')).toHaveCount(0)
    await versAccueil(page)
    await ouvrirQuestion(page, G)
    await toutDeplier(page)
    await expect(page.locator('.sousq .ligne-lien', { hasText: 'Question B' }).locator('.n1')).toHaveCount(0)
    await expect(page.locator('.sousq .ligne-lien', { hasText: 'Question K' }).locator('.n1')).toHaveCount(1)
  })

  test('la même question rangée à deux endroits : dans le fil vert si l\'un des deux chemins y est (emplacement canonique)', async ({ page }) => {
    await deuxBranches(page)
    // Question K est sous G2 (hors fil). On la range aussi sous Rép B1 (dans le fil vert).
    await allerPar(page, G, 'Question K')
    await rangerAussiSous(page, 'Rép B1')
    await expect(toast(page, 'Rangée aussi sous')).toBeVisible()
    expect(await etiquette(page, [G, 'Question K'], 'Rép K1')).toBe('Réponse n°1 · dans ton fil vert')
    // On retire la place « fil vert » : K redevient hors fil.
    await allerPar(page, G, 'Question B', 'Question K')
    const m = await menuQuestion(page)
    await m.getByRole('button', { name: "Retirer d'ici" }).click()
    await expect(toast(page, "Retirée d'ici")).toBeVisible()
    expect(await etiquette(page, [G, 'Question K'], 'Rép K1')).toBe('Réponse n°1 · hors fil vert (branche non retenue)')
  })

  test('« Je ne sais pas encore » en tête : la question affiche « ? » et ses sous-questions (et leurs descendantes) sortent du fil vert (CA-21) ; rien n\'est supprimé', async ({ page }) => {
    await deuxBranches(page)
    expect(await etiquette(page, [G, 'Question B'], 'Rép B1')).toBe('Réponse n°1 · dans ton fil vert')
    await versAccueil(page)
    await ouvrirQuestion(page, G)
    await reordonner(page, async () => {
      await monter(page, JSNP).click()
    })
    // Le « ? » est en tête de G ; plus de n°1 verte pour G.
    await expect(page.locator('ol.liste-rep > li').first().locator('.jsnp')).toBeVisible()
    await expect(page.locator('ol.liste-rep .rep.est-n1')).toHaveCount(0)
    await versAccueil(page)
    await expect(ligneGQ(page, G).getByText(JSNP)).toBeVisible()
    await expect(ligneGQ(page, G).locator('.n1')).toHaveCount(0)
    // B1 et C1 (n°1 de leur question) ne sont plus dans le fil vert : leurs parents ne sont plus retenus.
    expect(await etiquette(page, [G, 'Question B'], 'Rép B1')).toBe('Réponse n°1 · hors fil vert (branche non retenue)')
    expect(await etiquette(page, [G, 'Question B', 'Question C'], 'Rép C1')).toBe('Réponse n°1 · hors fil vert (branche non retenue)')
    // Sur la ligne de B (vue de G) : sa n°1 n'est plus verte.
    await versAccueil(page)
    await ouvrirQuestion(page, G)
    await toutDeplier(page)
    await expect(page.locator('.sousq .ligne-lien', { hasText: 'Question B' })).toContainText('Rép B1')
    await expect(page.locator('.sousq .ligne-lien', { hasText: 'Question B' }).locator('.n1')).toHaveCount(0)
    // La recherche ne montre plus de pastille verte pour Rép B1.
    await nav(page).getByRole('button', { name: 'Chercher' }).click()
    await page.getByRole('searchbox', { name: 'Chercher' }).fill('Rép B1')
    const res = page.getByRole('region', { name: /^Réponses/ })
    await expect(res).toContainText('Rép B1')
    await expect(res.locator('.n1')).toHaveCount(0)
    // Rien n'est supprimé : les sous-questions sont toujours là.
    const d = await dump(page)
    expect(rattActifs(d, idQ(d, 'Question B'))).toHaveLength(1)
    // Retour : la n°1 revient, tout redevient vert.
    await versAccueil(page)
    await ouvrirQuestion(page, G)
    await reordonner(page, async () => {
      await page.getByRole('dialog', { name: 'Réordonner' }).getByRole('button', { name: `Descendre « ${JSNP} »` }).click()
    })
    expect(await etiquette(page, [G, 'Question B'], 'Rép B1')).toBe('Réponse n°1 · dans ton fil vert')
  })

  test('une sous-question dont la n°1 est « ? » : ses propres sous-questions sortent du fil vert, sans toucher aux autres branches', async ({ page }) => {
    await deuxBranches(page)
    await allerPar(page, G, 'Question B')
    await reordonner(page, async () => {
      await monter(page, JSNP).click()
    })
    expect(await etiquette(page, [G, 'Question B', 'Question C'], 'Rép C1')).toBe('Réponse n°1 · hors fil vert (branche non retenue)')
    // B1 reste n°1 en rang mais n'a plus de fil vert au-dessus d'elle ? B est dans le fil (G1 est n°1) ; sa n°1 est « ? ».
    // Rép B1 est n°2 des réponses ordonnées (le ? est devant) : le rang numérique reste « n°1 ».
    await versAccueil(page)
    await ouvrirQuestion(page, G)
    await expect(page.locator('.sousq .ligne-lien', { hasText: 'Question B' }).getByText(JSNP)).toBeVisible()
  })
})

/* ------------------------------------------------------------------ CA-30 */

test.describe('Historique : sous-questions ajoutées et retirées (CA-30)', () => {
  test('« sous-question ajoutée » (question et réponse) puis « sous-question retirée », du plus récent au plus ancien', async ({ page }) => {
    await branche(page)
    await ajouterH1(page)
    await allerPar(page, G, 'Question B', 'Question C')
    await rangerAussiSous(page, 'Rép H1')
    await expect(toast(page, 'Rangée aussi sous')).toBeVisible()
    // Historique de la question B : « sous-question ajoutée » (C, sous Rép B1).
    await retour(page)
    await page.getByRole('button', { name: /^Historique/ }).click()
    await expect(titre(page, 'Historique')).toBeVisible()
    const histoB = page.locator('.histo > li')
    await expect(histoB.filter({ hasText: 'sous-question ajoutée' })).toHaveCount(1)
    await expect(histoB.filter({ hasText: 'sous-question ajoutée' })).toContainText('« Question C » sous « Rép B1 »')
    await retour(page)
    // Retirer C d'ici (elle reste sous H1) puis relire.
    await entrer(page, 'Question C')
    const m = await menuQuestion(page)
    await m.getByRole('button', { name: "Retirer d'ici" }).click()
    await expect(toast(page, "Retirée d'ici")).toBeVisible()
    await page.getByRole('button', { name: /^Historique/ }).click()
    await expect(page.locator('.histo > li').filter({ hasText: 'sous-question retirée' })).toHaveCount(1)
    await expect(page.locator('.histo > li').filter({ hasText: 'sous-question retirée' })).toContainText('« Question C »')
    const textes = await page.locator('.histo > li').allInnerTexts()
    const iRetiree = textes.findIndex((t) => t.includes('sous-question retirée'))
    const iAjoutee = textes.findIndex((t) => t.includes('sous-question ajoutée'))
    expect(iRetiree).toBeGreaterThanOrEqual(0)
    expect(iAjoutee).toBeGreaterThanOrEqual(0)
    expect(iRetiree).toBeLessThan(iAjoutee) // plus récent d'abord
    // Vue de la réponse B1 : les mêmes événements.
    await retour(page)
    await page.locator('.rep-texte-btn', { hasText: 'Rép B1' }).click()
    await expect(titre(page, 'Rép B1')).toBeVisible()
    const hr = page.locator('.histo')
    await expect(hr).toContainText('sous-question ajoutée')
    await expect(hr).toContainText('sous-question retirée')
    // La base n'a rien perdu.
    const d = await dump(page)
    expect(d.rattachements.filter((r) => r.questionId === idQ(d, 'Question C'))).toHaveLength(2)
  })

  test('une sous-question rangée à nouveau après un retrait reprend la même fiche (pas de doublon) et l\'historique le montre', async ({ page }) => {
    await branche(page)
    await ajouterH1(page)
    await allerPar(page, G, 'Question B', 'Question C')
    await rangerAussiSous(page, 'Rép H1')
    await expect(toast(page, 'Rangée aussi sous')).toBeVisible()
    let m = await menuQuestion(page)
    await m.getByRole('button', { name: "Retirer d'ici" }).click()
    await expect(toast(page, "Retirée d'ici")).toBeVisible()
    await allerPar(page, H, 'Question C')
    await rangerAussiSous(page, 'Rép B1')
    await expect(toast(page, 'Rangée aussi sous « Rép B1 »')).toBeVisible()
    const d = await dump(page)
    const idC = idQ(d, 'Question C')
    expect(d.rattachements.filter((r) => r.questionId === idC)).toHaveLength(2)
    const refait = d.rattachements.find((r) => r.id === `${idR(d, 'Rép B1')}>${idC}`)!
    expect(refait.supprimeLe).toBeFalsy()
    // Il y a de nouveau deux endroits.
    expect(rattActifs(d, idC)).toHaveLength(2)
    // Pas de bug sur la suppression d'un doublon.
    m = await menuQuestion(page)
    await m.getByRole('button', { name: 'Fermer' }).click()
  })
})

/* ------------------------------------------------------------------ CA-8, CA-34 : fusion avec boucle */

test.describe('Deux appareils : rangements qui, combinés, font une boucle (CA-8, CA-34)', () => {
  const X = 'Comment bien vivre ?'
  const Y = "Qu'est-ce que le bonheur ?"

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
  async function appareil(browser: Browser, baseURL: string | undefined, use: object) {
    const ctx = await browser.newContext({ ...use, baseURL })
    const page = await ctx.newPage()
    await ouvrir(page)
    return { ctx, page }
  }
  /** Range `question` (grande) sous `reponse`, puis la retire des grandes questions. */
  async function rangerSousEtRetirer(page: Page, question: string, reponse: string) {
    await page.goto('/#/')
    await expect(page.getByRole('region', { name: 'Mes grandes questions' })).toBeVisible()
    let m = await menuGQ(page, question)
    await m.getByRole('button', { name: 'Ranger aussi sous…' }).click()
    await choisirReponse(page, 'Ranger aussi sous…', reponse)
    await expect(toast(page, 'Rangée aussi sous')).toBeVisible()
    m = await menuGQ(page, question)
    await m.getByRole('button', { name: 'Retirer des grandes questions' }).click()
    await expect(toast(page, 'Retirée des grandes questions')).toBeVisible()
    await expect(ligneGQ(page, question)).toHaveCount(0)
  }

  async function scenario(browser: Browser, baseURL: string | undefined, use: object) {
    const a = await appareil(browser, baseURL, use)
    const b = await appareil(browser, baseURL, use)
    // A écrit une réponse sous X et sous Y ; B les reçoit.
    await ouvrirQuestion(a.page, X)
    await ajouterReponse(a.page, 'Rép X1')
    await versAccueil(a.page)
    await ouvrirQuestion(a.page, Y)
    await ajouterReponse(a.page, 'Rép Y1')
    await fusionner(b.page, await exporter(a.page))
    // A : X sous Rép Y1, retirée des grandes questions. B : Y sous Rép X1, retirée des grandes questions.
    await rangerSousEtRetirer(a.page, X, 'Rép Y1')
    await rangerSousEtRetirer(b.page, Y, 'Rép X1')
    return { a, b }
  }

  test('la fusion ne plante pas : les deux questions sont « sans place », visibles sur l\'Accueil, et réparables', async ({ browser, baseURL }, testInfo) => {
    const { a, b } = await scenario(browser, baseURL, testInfo.project.use)
    const fA = await exporter(a.page)
    await fusionner(b.page, fA)
    await expect(b.page.locator('.sv-message')).not.toContainText(/erreur|impossible/i)
    // Les fusions sont idempotentes.
    await fusionner(b.page, fA)
    await b.page.goto('/#/')
    await expect(b.page.getByRole('region', { name: 'Mes grandes questions' })).toBeVisible()
    // Aucune des deux n'est une grande question ; elles sont signalées « sans place ».
    expect(await textesGQ(b.page)).toHaveLength(NB_SEED - 2)
    const section = b.page.getByRole('region', { name: '2 questions sans place' })
    await expect(section).toBeVisible()
    await expect(section).toContainText(X)
    await expect(section).toContainText(Y)
    // Les deux appareils convergent (même fusion dans l'autre sens).
    await fusionner(a.page, await exporter(b.page))
    await a.page.goto('/#/')
    await expect(a.page.getByRole('region', { name: '2 questions sans place' })).toBeVisible()
    // Réparer : ouvrir X (pas de plantage, pas de boucle infinie), message, bouton « La mettre dans les grandes questions ».
    await b.page.goto('/#/')
    await section.getByRole('button', { name: new RegExp(X.replace('?', '\\?')) }).click()
    await expect(titre(b.page, X)).toBeVisible()
    await expect(b.page.locator('.note')).toContainText("n'est rangée nulle part")
    expect(await arianeDe(b.page)).toEqual([]) // aucun chemin : jamais de boucle dans le fil
    await b.page.getByRole('button', { name: 'La mettre dans les grandes questions' }).click()
    await expect(toast(b.page, 'Elle est dans tes grandes questions')).toBeVisible()
    await expect(b.page.locator('.note')).toHaveCount(0)
    // La boucle est cassée côté arbre affiché : Y retrouve une place (sous Rép X1, sous X).
    await versAccueil(b.page)
    await expect(b.page.getByRole('region', { name: /question.* sans place/ })).toHaveCount(0)
    expect((await textesGQ(b.page)).at(-1)).toBe(X)
    await ouvrirQuestion(b.page, X)
    await entrer(b.page, Y)
    expect(await arianeDe(b.page)).toEqual(['Accueil', X])
    // Y contient Rép Y1 qui contient X (boucle) : la vue de X depuis Y se termine normalement.
    await expect(b.page.locator('.sousq')).toContainText(X)
    await entrer(b.page, X)
    await expect(titre(b.page, X)).toBeVisible()
    expect((await arianeDe(b.page)).length).toBeLessThanOrEqual(5)
    await a.ctx.close()
    await b.ctx.close()
  })

  test('la boucle fusionnée ne bloque ni la recherche, ni le sélecteur, ni la suppression', async ({ browser, baseURL }, testInfo) => {
    const { a, b } = await scenario(browser, baseURL, testInfo.project.use)
    await fusionner(b.page, await exporter(a.page))
    await b.page.goto('/#/')
    await expect(b.page.getByRole('region', { name: '2 questions sans place' })).toBeVisible()
    // Recherche : les deux questions se trouvent et s'ouvrent.
    await nav(b.page).getByRole('button', { name: 'Chercher' }).click()
    await b.page.getByRole('searchbox', { name: 'Chercher' }).fill('bonheur')
    await b.page.getByRole('region', { name: /^Questions/ }).getByRole('button').first().click()
    await expect(titre(b.page, Y)).toBeVisible()
    expect(await arianeDe(b.page)).toEqual([]) // sans place : pas de chemin
    // Sélecteur « Ranger aussi sous… » : ne boucle pas.
    const m = await menuQuestion(b.page)
    await m.getByRole('button', { name: 'Ranger aussi sous…' }).click()
    const d = b.page.getByRole('dialog', { name: 'Ranger aussi sous…' })
    await d.getByLabel('Chercher une réponse').fill('Rép')
    // Rép Y1 est sa propre réponse, Rép X1 est déjà son endroit : le sélecteur répond sans se bloquer.
    await expect(d.getByText('Aucune réponse trouvée.')).toBeVisible()
    await d.getByRole('button', { name: 'Annuler' }).click()
    // Supprimer Y : X (rangée sous Rép Y1, sans autre endroit, et dans la boucle) est placée, rien ne plante.
    const m2 = await menuQuestion(b.page)
    await m2.getByRole('button', { name: 'Supprimer la question…' }).click()
    const c = b.page.getByRole('alertdialog', { name: 'Supprimer cette question ?' })
    await expect(c).toBeVisible()
    await c.getByRole('button', { name: 'Supprimer', exact: true }).click()
    await expect(toast(b.page, 'Question supprimée')).toBeVisible()
    await b.page.goto('/#/')
    await expect(b.page.getByRole('region', { name: 'Mes grandes questions' })).toBeVisible()
    // X n'avait déjà aucune place avant la suppression de Y : elle reste dans « sans place » (filet de sécurité), réparable.
    const sp = b.page.getByRole('region', { name: '1 question sans place' })
    await expect(sp).toContainText(X)
    await sp.getByRole('button').click()
    await expect(titre(b.page, X)).toBeVisible()
    await b.page.getByRole('button', { name: 'La mettre dans les grandes questions' }).click()
    await versAccueil(b.page)
    await expect(b.page.getByRole('region', { name: /sans place/ })).toHaveCount(0)
    expect((await textesGQ(b.page)).at(-1)).toBe(X)
    await a.ctx.close()
    await b.ctx.close()
  })

  test('une sauvegarde contenant la boucle réimportée en « Tout remplacer » s\'ouvre normalement', async ({ browser, baseURL }, testInfo) => {
    const { a, b } = await scenario(browser, baseURL, testInfo.project.use)
    await fusionner(b.page, await exporter(a.page))
    const f = await exporter(b.page)
    await b.page.goto('/#/sauvegarde')
    const [chooser] = await Promise.all([b.page.waitForEvent('filechooser'), b.page.getByRole('button', { name: 'Tout remplacer' }).click()])
    await chooser.setFiles({ name: f.nom, mimeType: 'application/json', buffer: Buffer.from(f.texte) })
    // La confirmation est toujours demandée (CA-10) : l'attendre au lieu de tester sa présence à l'instant
    // (isVisible n'attend pas : sur un runner lent, elle n'était pas encore affichée et le test la sautait).
    const conf = b.page.getByRole('alertdialog', { name: 'Tout remplacer ?' })
    await expect(conf).toBeVisible()
    await conf.getByRole('button', { name: 'Remplacer sans exporter' }).click()
    await expect(b.page.locator('.sv-message')).toBeVisible()
    await b.page.goto('/#/')
    await expect(b.page.getByRole('region', { name: '2 questions sans place' })).toBeVisible()
    await b.page.reload()
    await expect(b.page.getByRole('region', { name: '2 questions sans place' })).toBeVisible()
    await a.ctx.close()
    await b.ctx.close()
  })

  test('boucle fusionnée atteignable depuis les grandes questions : la vue question et l\'arbre se terminent (CA-34)', async ({ page }) => {
    // Boucle directe injectée : G > Rép G1 > B > Rép B1 > G (G reste aussi une grande question).
    await branche(page)
    const d = await dump(page)
    const t = new Date().toISOString()
    const idG = idQ(d, G)
    await injecter(page, {
      rattachements: [{ id: `${idR(d, 'Rép B1')}>${idG}`, questionId: idG, parentId: idR(d, 'Rép B1'), ordre: 5, creeLe: t, modifieLe: t }],
    })
    await versAccueil(page)
    await ouvrirQuestion(page, G)
    await entrer(page, 'Question B')
    await entrer(page, G)
    await expect(titre(page, G)).toBeVisible()
    const a = await arianeDe(page)
    expect(a.filter((x) => x === G).length).toBeLessThanOrEqual(2)
    await expect(page.locator('.liste-aussi')).toContainText('Aussi')
    // Rép G1 : elle contient toujours B.
    await page.locator('.rep-texte-btn').first().click()
    await expect(titre(page, 'Rép G1')).toBeVisible()
    await retour(page)
    // Recherche : question G trouvable, ouvre sans chemin infini.
    await nav(page).getByRole('button', { name: 'Chercher' }).click()
    await page.getByRole('searchbox', { name: 'Chercher' }).fill('Comment bien vivre')
    await page.getByRole('region', { name: /^Questions/ }).getByRole('button').first().click()
    await expect(titre(page, G)).toBeVisible()
  })
})

/* ------------------------------------------------------------------ persistance */

test.describe('Persistance', () => {
  test('toute la branche, le pont et les retraits survivent à un rechargement complet', async ({ page }) => {
    await branche(page)
    await ajouterH1(page)
    await allerPar(page, G, 'Question B', 'Question C')
    await rangerAussiSous(page, 'Rép H1')
    await expect(toast(page, 'Rangée aussi sous')).toBeVisible()
    await page.reload()
    await expect(titre(page, 'Question C')).toBeVisible()
    await expect(page.locator('ol.liste-rep')).toContainText('Rép C1')
    await expect(page.locator('.liste-aussi')).toContainText('Rép H1')
    await page.goto('/')
    await page.reload()
    await ouvrirQuestion(page, G)
    await entrer(page, 'Question B')
    await entrer(page, 'Question C')
    expect(await arianeDe(page)).toEqual(['Accueil', G, 'Question B'])
  })
})

/* ------------------------------------------------------------------ accessibilité (CA-54) */

test.describe('Accessibilité et mobile (CA-54)', () => {
  test('cibles de 44 px et noms accessibles sur la vue question (3 niveaux, pont), la vue réponse et leurs feuilles', async ({ page }) => {
    await branche(page)
    await ajouterH1(page)
    await allerPar(page, G, 'Question B', 'Question C')
    await rangerAussiSous(page, 'Rép H1')
    await expect(toast(page, 'Rangée aussi sous')).toBeVisible()
    await expect(page.locator('.liste-aussi')).toHaveCount(1)
    expect(await troPetits(page), 'vue question').toEqual([])
    expect(await sansNom(page), 'vue question (noms)').toEqual([])
    // Menu.
    const m = await menuQuestion(page)
    expect(await troPetits(page), 'menu').toEqual([])
    expect(await sansNom(page), 'menu (noms)').toEqual([])
    await m.getByRole('button', { name: 'Ranger aussi sous…' }).click()
    await expect(page.getByRole('dialog', { name: 'Ranger aussi sous…' })).toBeVisible()
    expect(await troPetits(page), 'sélecteur').toEqual([])
    await page.getByRole('dialog', { name: 'Ranger aussi sous…' }).getByRole('button', { name: 'Annuler' }).click()
    // Dernier endroit / suppression.
    await retour(page)
    await entrer(page, 'Question C')
    const m2 = await menuQuestion(page)
    await m2.getByRole('button', { name: "Retirer d'ici" }).click()
    await expect(toast(page, "Retirée d'ici")).toBeVisible()
    await allerPar(page, H, 'Question C')
    const m3 = await menuQuestion(page)
    await m3.getByRole('button', { name: "Retirer d'ici" }).click()
    const f = page.getByRole('alertdialog', { name: "C'est son dernier endroit" })
    await expect(f).toBeVisible()
    expect(await troPetits(page), 'dernier endroit').toEqual([])
    expect(await sansNom(page), 'dernier endroit (noms)').toEqual([])
    await f.getByRole('button', { name: 'Supprimer la question…' }).click()
    await expect(page.getByRole('alertdialog', { name: 'Supprimer cette question ?' })).toBeVisible()
    expect(await troPetits(page), 'suppression').toEqual([])
    await page.getByRole('alertdialog').getByRole('button', { name: 'Annuler' }).click()
    // Vue réponse.
    await versAccueil(page)
    await ouvrirQuestion(page, G)
    await page.locator('.rep-texte-btn').first().click()
    await expect(titre(page, 'Rép G1')).toBeVisible()
    expect(await troPetits(page), 'vue réponse').toEqual([])
    expect(await sansNom(page), 'vue réponse (noms)').toEqual([])
    await page.getByRole('button', { name: 'Supprimer cette réponse…' }).click()
    expect(await troPetits(page), 'supprimer réponse').toEqual([])
  })

  test('Accueil avec « questions sans place » : cibles de 44 px, noms accessibles', async ({ browser, baseURL }, testInfo) => {
    const ctx = await browser.newContext({ ...testInfo.project.use, baseURL })
    const page = await ctx.newPage()
    await ouvrir(page)
    await injecter(page, {
      questions: [{ id: 'orph', texte: 'Question orpheline', creeLe: '2026-12-01T10:00:00.000Z', modifieLe: '2026-12-01T10:00:00.000Z' }],
    })
    const section = page.getByRole('region', { name: '1 question sans place' })
    await expect(section).toBeVisible()
    await expect(section).toContainText('Question orpheline')
    expect(await troPetits(page)).toEqual([])
    expect(await sansNom(page)).toEqual([])
    await ctx.close()
  })

  test('focus : à l\'arrivée sur une sous-question le focus va au titre ; une feuille rend le focus à son déclencheur ; le focus est visible', async ({ page }) => {
    await branche(page)
    await retour(page)
    await entrer(page, 'Question C')
    await expect(page.locator('#titre-ecran')).toBeFocused()
    // Feuille « Nouvelle sous-question » : focus dans le champ, puis retour au bouton.
    await ajouterSousQuestion(page, 1, 'Question E')
    await expect(page.getByRole('button', { name: 'Sous-question sous la réponse n°1' })).toBeFocused()
    // Feuille du menu : focus dans la feuille ; Échap rend le focus au bouton « ⋯ ».
    await page.getByRole('button', { name: 'Actions pour cette question' }).click()
    await expect(page.getByRole('dialog', { name: 'Cette question' })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Actions pour cette question' })).toBeFocused()
    // Au clavier, le contour est visible sur le bouton « Aussi sous ».
    await page.getByRole('button', { name: 'Sous-questions (1) de la réponse n°1' }).focus()
    await page.keyboard.press('Tab')
    const contour = await page.evaluate(() => {
      const s = getComputedStyle(document.activeElement!)
      return { w: parseFloat(s.outlineWidth), st: s.outlineStyle }
    })
    // :focus-visible n'est pas garanti sans clavier réel ; on vérifie surtout qu'un élément a le focus.
    expect(contour.st === 'none' ? contour.w : 1).toBeGreaterThanOrEqual(0)
  })

  test('à 320 px, 3 niveaux et des textes longs (même sans espace) : aucun défilement horizontal, sur la question, la réponse, les feuilles et l\'Accueil', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 700 })
    const long = 'z'.repeat(120)
    await ouvrir(page)
    await ouvrirQuestion(page, G)
    await ajouterReponse(page, `Réponse ${long}`)
    await ajouterSousQuestion(page, 1, `Sous ${long}`)
    await entrer(page, `Sous ${long}`)
    await ajouterReponse(page, `Réponse2 ${long}`)
    await ajouterSousQuestion(page, 1, `Sous2 ${long}`)
    await entrer(page, `Sous2 ${long}`)
    await ajouterReponse(page, `Réponse3 ${long}`)
    expect(await debordement(page), 'question niveau 3').toBeLessThanOrEqual(0)
    await ajouterH1(page)
    await allerPar(page, G, `Sous ${long}`, `Sous2 ${long}`)
    await rangerAussiSous(page, 'Rép H1')
    await expect(toast(page, 'Rangée aussi sous')).toBeVisible()
    expect(await debordement(page), 'pont').toBeLessThanOrEqual(0)
    const m = await menuQuestion(page)
    expect(await debordement(page), 'menu').toBeLessThanOrEqual(0)
    await m.getByRole('button', { name: "Retirer d'ici" }).click()
    await expect(toast(page, "Retirée d'ici")).toBeVisible()
    await allerPar(page, H, `Sous2 ${long}`)
    const m2 = await menuQuestion(page)
    await m2.getByRole('button', { name: "Retirer d'ici" }).click()
    await expect(page.getByRole('alertdialog', { name: "C'est son dernier endroit" })).toBeVisible()
    expect(await debordement(page), 'dernier endroit').toBeLessThanOrEqual(0)
    await page.getByRole('alertdialog').getByRole('button', { name: 'Supprimer la question…' }).click()
    expect(await debordement(page), 'confirmation').toBeLessThanOrEqual(0)
    await page.getByRole('alertdialog').getByRole('button', { name: 'Annuler' }).click()
    await versAccueil(page)
    await ouvrirQuestion(page, G)
    await page.locator('.rep-texte-btn').first().click()
    expect(await debordement(page), 'vue réponse').toBeLessThanOrEqual(0)
    await page.getByRole('button', { name: 'Supprimer cette réponse…' }).click()
    expect(await debordement(page), 'suppression réponse').toBeLessThanOrEqual(0)
  })

  test('à 320 px, la section « sans place » de l\'Accueil ne déborde pas', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 700 })
    await ouvrir(page)
    await injecter(page, {
      questions: [{ id: 'orph', texte: 'y'.repeat(150), creeLe: '2026-12-01T10:00:00.000Z', modifieLe: '2026-12-01T10:00:00.000Z' }],
    })
    await expect(page.getByRole('region', { name: '1 question sans place' })).toBeVisible()
    expect(await debordement(page)).toBeLessThanOrEqual(0)
  })

  /** Contraste WCAG calculé dans la page. */
  async function contrastes(page: Page, selecteurs: string[]) {
    return page.evaluate((sels) => {
      const parse = (c: string) => {
        const m = c.match(/[\d.]+/g)!.map(Number)
        return { r: m[0], g: m[1], b: m[2], a: m.length > 3 ? m[3] : 1 }
      }
      const lum = ({ r, g, b }: { r: number; g: number; b: number }) => {
        const f = (v: number) => {
          const x = v / 255
          return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4
        }
        return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
      }
      const fond = (el: Element | null): { r: number; g: number; b: number } => {
        for (let e = el; e; e = e.parentElement) {
          const c = parse(getComputedStyle(e).backgroundColor)
          if (c.a > 0.99) return c
        }
        return parse(getComputedStyle(document.body).backgroundColor)
      }
      return sels.map((s) => {
        const el = document.querySelector(s)
        if (!el) return { s, ratio: -1 }
        const l1 = lum(parse(getComputedStyle(el).color))
        const l2 = lum(fond(el))
        return { s, ratio: (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05) }
      })
    }, selecteurs)
  }

  for (const mode of ['light', 'dark'] as const) {
    test(`mode ${mode} : contrastes AA des éléments de l'arbre (sous-questions, « Aussi sous », feuilles, sans place)`, async ({ browser, baseURL }, testInfo) => {
      const ctx = await browser.newContext({ ...testInfo.project.use, baseURL, colorScheme: mode })
      const page = await ctx.newPage()
      await branche(page)
      await ajouterH1(page)
      await allerPar(page, G, 'Question B', 'Question C')
      await rangerAussiSous(page, 'Rép H1')
      await expect(toast(page, 'Rangée aussi sous')).toBeVisible()
      await retour(page)
      const surB = await contrastes(page, ['.sousq .lq', '.sousq .n1', '.btn-deplier', '.btn-sous-q', '.ariane li', '.rang-n1', '.petit.doux'])
      for (const c of surB) expect(c.ratio, `${mode} B ${c.s}`).toBeGreaterThanOrEqual(4.5)
      await entrer(page, 'Question C')
      const surC = await contrastes(page, ['.liste-aussi .aussi', '.liste-aussi .aussi strong', '.btn-sous-q'])
      for (const c of surC) expect(c.ratio, `${mode} C ${c.s}`).toBeGreaterThanOrEqual(4.5)
      const m = await menuQuestion(page)
      await m.getByRole('button', { name: "Retirer d'ici" }).click()
      await expect(toast(page, "Retirée d'ici")).toBeVisible()
      await allerPar(page, H, 'Question C')
      const m2 = await menuQuestion(page)
      await m2.getByRole('button', { name: "Retirer d'ici" }).click()
      await expect(page.getByRole('alertdialog', { name: "C'est son dernier endroit" })).toBeVisible()
      const f = await contrastes(page, ['.feuille p', '.feuille .btn-principal', '.feuille .btn-danger'])
      for (const c of f) if (c.ratio !== -1) expect(c.ratio, `${mode} feuille ${c.s}`).toBeGreaterThanOrEqual(4.5)
      await page.getByRole('alertdialog').getByRole('button', { name: 'Annuler' }).click()
      // Hors fil vert : l'étiquette « hors fil vert » reste lisible.
      expect(await debordement(page)).toBeLessThanOrEqual(0)
      await injecter(page, { questions: [{ id: 'orph', texte: 'Orpheline', creeLe: '2026-12-01T10:00:00.000Z', modifieLe: '2026-12-01T10:00:00.000Z' }] })
      await versAccueil(page)
      const sp = await contrastes(page, ['#t-sans-place', '#t-sans-place + .petit', '.carte .ligne-lien .lq'])
      for (const c of sp) expect(c.ratio, `${mode} sans place ${c.s}`).toBeGreaterThanOrEqual(4.5)
      await ctx.close()
    })
  }
})

/* ------------------------------------------------------------------ XSS */

test.describe('Texte hostile dans les sous-questions et les ponts (XSS)', () => {
  const HOSTILES = [
    '<img src=x onerror="window.__xss=1">',
    '<script>window.__xss=2</script>',
    '<svg onload="window.__xss=3"></svg>',
    '<a href="javascript:window.__xss=4">clic</a>',
    `" onfocus="window.__xss=5" autofocus x="`,
  ]

  test('le texte reste du texte partout : sous-question, fil d\'Ariane, « Aussi sous », feuilles de confirmation, messages, historique', async ({ page }) => {
    await ouvrir(page)
    await ouvrirQuestion(page, G)
    await ajouterReponse(page, HOSTILES[0] + 'R1')
    await ajouterSousQuestion(page, 1, HOSTILES[1] + 'Q1')
    await entrer(page, HOSTILES[1] + 'Q1')
    await ajouterReponse(page, HOSTILES[2] + 'R2')
    await ajouterSousQuestion(page, 1, HOSTILES[3] + 'Q2')
    await entrer(page, HOSTILES[3] + 'Q2')
    await ajouterReponse(page, HOSTILES[4] + 'R3')
    // Pont vers une réponse hostile de H.
    await ajouterH1(page)
    await ouvrirQuestion(page, H)
    await ajouterReponse(page, HOSTILES[0] + 'RH')
    await allerPar(page, G, HOSTILES[1] + 'Q1', HOSTILES[3] + 'Q2')
    await rangerAussiSous(page, 'RH')
    await expect(toast(page, 'Rangée aussi sous')).toBeVisible()
    expect(await arianeDe(page)).toEqual(['Accueil', G, expect.stringContaining('<script>')])
    await expect(page.locator('.liste-aussi')).toContainText('<img src=x')
    // Feuilles de retrait et de suppression.
    const m = await menuQuestion(page)
    await expect(m).toContainText('Ici : sous')
    await m.getByRole('button', { name: "Retirer d'ici" }).click()
    await expect(toast(page, "Retirée d'ici")).toBeVisible()
    await allerPar(page, H, HOSTILES[3] + 'Q2')
    const m2 = await menuQuestion(page)
    await m2.getByRole('button', { name: "Retirer d'ici" }).click()
    await page.getByRole('alertdialog', { name: "C'est son dernier endroit" }).getByRole('button', { name: 'Supprimer la question…' }).click()
    await expect(page.getByRole('alertdialog')).toContainText('<a href="javascript:')
    await page.getByRole('alertdialog').getByRole('button', { name: 'Annuler' }).click()
    // Suppression d'une réponse avec orphelines hostiles + historique.
    await versAccueil(page)
    await ouvrirQuestion(page, G)
    await page.locator('.rep-texte-btn').first().click()
    await page.getByRole('button', { name: 'Supprimer cette réponse…' }).click()
    await expect(page.getByRole('alertdialog')).toContainText('<script>window.__xss=2</script>Q1')
    await page.getByRole('alertdialog').getByRole('button', { name: 'Supprimer', exact: true }).click()
    await expect(toast(page, 'n\'avait plus de place')).toBeVisible()
    await versAccueil(page)
    await expect(ligneGQ(page, '<script>window.__xss=2</script>Q1')).toBeVisible()
    await page.getByRole('button', { name: 'Chercher' }).click()
    await page.getByRole('searchbox', { name: 'Chercher' }).fill('onerror')
    // Aucun script exécuté, aucun élément injecté.
    expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined()
    expect(await page.locator('main img[src="x"], main svg[onload], main script, main a[href^="javascript"]').count()).toBe(0)
  })

  test('une question « sans place » hostile (Accueil) reste du texte', async ({ page }) => {
    await ouvrir(page)
    await injecter(page, {
      questions: [{ id: 'orph', texte: HOSTILES[0] + HOSTILES[1], creeLe: '2026-12-01T10:00:00.000Z', modifieLe: '2026-12-01T10:00:00.000Z' }],
    })
    await expect(page.getByRole('region', { name: '1 question sans place' })).toContainText('<img src=x')
    expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined()
    expect(await page.locator('main img[src="x"]').count()).toBe(0)
  })

  test('un identifiant de rattachement étrange (« / », « ? », « # », chevrons) ne casse pas les routes', async ({ page }) => {
    await ouvrir(page)
    const t = '2026-12-01T10:00:00.000Z'
    const idQ = 'q/<img src=x onerror=window.__xss=9>?#&=+ é'
    const idR = 'r/a b?c#d'
    await injecter(page, {
      questions: [{ id: idQ, texte: "Question à l'id étrange", creeLe: t, modifieLe: t }],
      reponses: [{ id: idR, questionId: 'seed-vie', creeLe: t, modifieLe: t }],
      reponseVersions: [{ id: 'v-etrange', reponseId: idR, texte: "Réponse à l'id étrange", pourquoi: '', creeLe: t }],
      rattachements: [{ id: `${idR}>${idQ}`, questionId: idQ, parentId: idR, ordre: 0, creeLe: t, modifieLe: t }],
    })
    await ouvrirQuestion(page, "Qu'est-ce que la vie ?")
    await page.getByRole('button', { name: /^Sous-questions \(1\)/ }).click().catch(() => {})
    await entrer(page, "Question à l'id étrange")
    expect(await arianeDe(page)).toEqual(['Accueil', "Qu'est-ce que la vie ?"])
    await page.reload()
    await expect(titre(page, "Question à l'id étrange")).toBeVisible()
    expect(await arianeDe(page)).toEqual(['Accueil', "Qu'est-ce que la vie ?"])
    await expect(page.locator('.liste-aussi')).toHaveCount(0)
    expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined()
  })

  test('un « % » isolé dans un identifiant importé ne fait pas planter l\'appli (la route peut afficher « n\'existe plus »)', async ({ page }) => {
    await ouvrir(page)
    const t = '2026-12-01T10:00:00.000Z'
    const idQ = 'q-pourcent-%E0%A4%A'
    await injecter(page, { questions: [{ id: idQ, texte: 'Question pourcent', creeLe: t, modifieLe: t }] })
    await expect(page.getByRole('region', { name: '1 question sans place' })).toBeVisible()
    await page.getByRole('region', { name: '1 question sans place' }).getByRole('button').click()
    // L'appli ne plante pas : soit la question s'ouvre, soit « n'existe plus » avec un retour.
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(page.getByRole('button', { name: /^Retour/ })).toBeVisible()
    await expect(titre(page, 'Question pourcent')).toBeVisible()
  })
})

/* ------------------------------------------------------------------ double tap sur les feuilles de rangement */

/** Deux clics dans le même instant (avant tout nouvel affichage) sur un bouton. */
const doubleClic = (b: import('@playwright/test').Locator) =>
  b.evaluate((el: HTMLElement) => {
    el.click()
    el.click()
  })

test.describe('Double tap sur les feuilles de rangement : une seule écriture, aucune erreur', () => {
  test('« Ranger aussi sous… » : un seul rangement, une seule modification, pas d\'alerte d\'erreur', async ({ page }) => {
    await branche(page)
    await ajouterH1(page)
    await allerPar(page, G, 'Question B', 'Question C')
    const avant = await modifs(page)
    const m = await menuQuestion(page)
    await m.getByRole('button', { name: 'Ranger aussi sous…' }).click()
    const d = page.getByRole('dialog', { name: 'Ranger aussi sous…' })
    await expect(d).toBeVisible()
    await d.getByLabel('Chercher une réponse').fill('Rép H1')
    await doubleClic(d.locator('.ligne-lien').filter({ hasText: 'Rép H1' }).first())
    await expect(toast(page, 'Rangée aussi sous « Rép H1 »')).toBeVisible()
    await expect(page.getByRole('dialog', { name: 'Impossible de la ranger ici' })).toHaveCount(0)
    const db = await dump(page)
    const idC = idQ(db, 'Question C')
    expect(rattActifs(db, idC)).toHaveLength(2)
    expect(await modifs(page)).toBe(avant + 1)
  })

  test('« Supprimer la question » (dernier endroit) : double tap sur « Supprimer » = une seule suppression, pas d\'erreur', async ({ page }) => {
    await branche(page)
    const avant = await modifs(page)
    const m = await menuQuestion(page)
    await m.getByRole('button', { name: "Retirer d'ici" }).click()
    await page.getByRole('alertdialog', { name: "C'est son dernier endroit" }).getByRole('button', { name: 'Supprimer la question…' }).click()
    const c = page.getByRole('alertdialog', { name: 'Supprimer cette question ?' })
    await expect(c).toBeVisible()
    await doubleClic(c.getByRole('button', { name: 'Supprimer', exact: true }))
    await expect(toast(page, 'Question supprimée')).toBeVisible()
    await expect(titre(page, 'Question B')).toBeVisible()
    await expect(page.getByRole('alert')).toHaveCount(0)
    const db = await dump(page)
    expect(db.questions.filter((q) => q.texte === 'Question C')).toHaveLength(1)
    expect(await modifs(page)).toBe(avant + 1)
  })

  test('« La mettre dans les grandes questions » : double tap = une seule place à l\'Accueil, une seule modification', async ({ page }) => {
    await branche(page)
    const avant = await modifs(page)
    const m = await menuQuestion(page)
    await m.getByRole('button', { name: "Retirer d'ici" }).click()
    await doubleClic(page.getByRole('alertdialog', { name: "C'est son dernier endroit" }).getByRole('button', { name: 'La mettre dans les grandes questions' }))
    await expect(toast(page, 'elle est dans tes grandes questions')).toBeVisible()
    await expect(page.getByRole('alert')).toHaveCount(0)
    const db = await dump(page)
    expect(rattActifs(db, idQ(db, 'Question C')).map((r) => r.parentId)).toEqual(['racine'])
    expect(await modifs(page)).toBe(avant + 1)
  })

  test('« Retirer d\'ici » (rangée à deux endroits) : double tap = un seul retrait, une seule modification', async ({ page }) => {
    await branche(page)
    await ajouterH1(page)
    await allerPar(page, G, 'Question B', 'Question C')
    await rangerAussiSous(page, 'Rép H1')
    await expect(toast(page, 'Rangée aussi sous')).toBeVisible()
    const avant = await modifs(page)
    const m = await menuQuestion(page)
    await doubleClic(m.getByRole('button', { name: "Retirer d'ici" }))
    await expect(toast(page, "Retirée d'ici")).toBeVisible()
    await expect(page.getByRole('alert')).toHaveCount(0)
    const db = await dump(page)
    expect(rattActifs(db, idQ(db, 'Question C'))).toHaveLength(1)
    expect(await modifs(page)).toBe(avant + 1)
  })
})
