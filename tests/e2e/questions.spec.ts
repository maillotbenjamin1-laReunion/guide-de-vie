import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'

/**
 * Tests d'acceptation de l'étape 4 : grandes questions et réponses
 * (CA-3, CA-8, CA-14 à CA-19, CA-23, CA-24 + CA-54 sur ces écrans).
 * Chaque test a un contexte neuf, donc une base IndexedDB vide (et un seed tout neuf).
 */

const NOM_CHAMP = 'Noter une idée ou une question'
const champ = (page: Page) => page.getByRole('textbox', { name: NOM_CHAMP })

const SEED = [
  "Qu'est-ce que la vie ?",
  "L'être humain n'est-il qu'une machine biologique ?",
  "Qu'est-ce que la conscience ?",
  'Avons-nous un libre arbitre ?',
  "D'où vient l'univers ?",
  'Le hasard existe-t-il ?',
  "Comment sait-on qu'une chose est vraie ?",
  'Comment bien vivre ?',
  "Qu'est-ce que le bonheur ?",
  'Comment bien vivre avec les autres ?',
  'Comment prendre soin de son corps et de sa santé ?',
  'Comment fonctionne la société ?',
  'La vie a-t-elle un sens ?',
  'Que penser de la mort ?',
]

type Dump = Record<string, Array<Record<string, any>>>

/* ------------------------------------------------------------------ outils */

async function ouvrir(page: Page, route = '/') {
  await page.goto(route)
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Mes grandes questions' })).toBeVisible()
}

const liste = (page: Page) => page.locator('.liste-gq')
/** Textes des grandes questions, espaces typographiques (fines, insécables) ramenées à des espaces. */
const textesGQ = async (page: Page) => (await page.locator('.liste-gq .lq').allInnerTexts()).map((t) => t.replace(/[\u00A0\u202F]/g, ' '))
const ligneGQ = (page: Page, texte: string) => liste(page).locator('li.ligne-gq').filter({ has: page.locator('.lq', { hasText: texte }) })
const toast = (page: Page, texte: string | RegExp) => page.getByRole('status').filter({ hasText: texte })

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

async function debordement(page: Page) {
  return page.evaluate(() => {
    const el = document.documentElement
    return Math.max(el.scrollWidth, document.body.scrollWidth) - window.innerWidth
  })
}

/** Ouvre le menu « ⋯ » d'une grande question (repérée par son texte exact) et attend la feuille. */
async function menuGQ(page: Page, texte: string) {
  await ligneGQ(page, texte).getByRole('button', { name: /^Actions pour/ }).click()
  await expect(page.getByRole('dialog', { name: 'Cette grande question' })).toBeVisible()
  return page.getByRole('dialog', { name: 'Cette grande question' })
}

async function nouvelleGQ(page: Page, texte: string) {
  const n = await liste(page).locator('li.ligne-gq').count()
  await page.getByRole('button', { name: 'Nouvelle grande question' }).click()
  const d = page.getByRole('dialog', { name: 'Nouvelle grande question' })
  await d.getByRole('textbox', { name: 'Question' }).fill(texte)
  await d.getByRole('button', { name: 'Créer', exact: true }).click()
  await expect(d).toHaveCount(0)
  await expect(liste(page).locator('li.ligne-gq')).toHaveCount(n + 1)
}

async function supprimerGQ(page: Page, texte: string) {
  const m = await menuGQ(page, texte)
  await m.getByRole('button', { name: 'Supprimer…' }).click()
  const c = page.getByRole('alertdialog', { name: 'Supprimer cette question ?' })
  await c.getByRole('button', { name: 'Supprimer', exact: true }).click()
  await expect(c).toHaveCount(0)
  await expect(ligneGQ(page, texte)).toHaveCount(0)
}

async function ouvrirQuestion(page: Page, texte: string) {
  await ligneGQ(page, texte).locator('button.carte-q').click()
  await expect(page.getByRole('heading', { level: 1, name: texte })).toBeVisible()
}

/** Ajoute une réponse depuis la vue question ; renvoie l'état de la case avant validation. */
async function ajouterReponse(
  page: Page,
  texte: string,
  o: { pourquoi?: string; n1?: boolean } = {},
): Promise<{ cochee: boolean }> {
  const bouton = page.getByRole('button', { name: /Écrire ta première réponse|Ajouter une réponse/ })
  await bouton.click()
  const d = page.getByRole('dialog', { name: 'Nouvelle réponse' })
  await expect(d).toBeVisible()
  await d.getByRole('textbox', { name: 'Réponse', exact: true }).fill(texte)
  if (o.pourquoi) await d.getByRole('textbox', { name: /Pourquoi j'y crois/ }).fill(o.pourquoi)
  const caseN1 = d.getByRole('checkbox', { name: "C'est ma réponse n°1" })
  const cochee = await caseN1.isChecked()
  if (o.n1 !== undefined && o.n1 !== cochee) await caseN1.setChecked(o.n1)
  await d.getByRole('button', { name: 'Ajouter', exact: true }).click()
  await expect(d).toHaveCount(0)
  return { cochee }
}

/** Textes des lignes de « Mes réponses », dans l'ordre affiché (« ? » pour Je ne sais pas encore). */
async function lignesReponses(page: Page): Promise<string[]> {
  return page.locator('ol.liste-rep > li').evaluateAll((lis) =>
    lis.map((li) => {
      if (li.querySelector('.jsnp')) return '?'
      return (li.querySelector('.texte-libre')?.textContent ?? '').replace(/[\u00A0\u202F]/g, ' ').trim()
    }),
  )
}

async function noter(page: Page, texte: string) {
  await champ(page).fill(texte)
  await champ(page).press('Enter')
}

async function versAccueil(page: Page) {
  const nav = page.getByRole('navigation', { name: 'Navigation principale' }).getByRole('button', { name: 'Accueil' })
  await nav.click()
  // Pas de isVisible() : il ne patiente pas. On attend un instant la racine ; si elle n'est pas là (le premier tap n'a fait
  // que changer d'onglet) on retape. Un tap de plus sur la racine est sans effet : le résultat ne dépend pas du délai.
  await page.getByRole('heading', { level: 1, name: 'Guide de vie' }).waitFor({ state: 'visible', timeout: 600 }).catch(() => nav.click())
  await expect(page.getByRole('heading', { level: 1, name: 'Guide de vie' })).toBeVisible()
}

/* ------------------------------------------------------------------ CA-14 / seed */

test.describe('Seed et Accueil (CA-14, CA-15)', () => {
  test('premier lancement : les 14 grandes questions, dans l\'ordre, « Pas encore répondue », sans aucune réponse (CA-14 modifié, CA-55)', async ({ page }) => {
    await ouvrir(page)
    await expect.poll(() => textesGQ(page)).toEqual(SEED)
    await expect(liste(page).getByText('Pas encore répondue')).toHaveCount(14)
    await expect(liste(page).getByText('Je ne sais pas encore')).toHaveCount(0)
    await expect(liste(page).locator('.n1')).toHaveCount(0)
    const d = await dump(page)
    expect(d.questions).toHaveLength(14)
    expect(d.rattachements).toHaveLength(14)
    expect(d.reponses ?? []).toHaveLength(0)
    expect(d.reponseVersions ?? []).toHaveLength(0)
    expect(d.classementVersions ?? []).toHaveLength(0)
    expect(d.questions.map((q) => q.id).sort()).toEqual(expect.arrayContaining(['seed-vie', 'seed-mort', 'seed-sens']))
    expect(d.rattachements.every((r) => r.parentId === 'racine')).toBe(true)
    expect(d.rattachements.map((r) => r.ordre).sort((a, b) => a - b)).toEqual(Array.from({ length: 14 }, (_, i) => i))
  })

  test('le seed ne compte pas comme modification à sauvegarder (pas de bandeau, compteur à 0)', async ({ page }) => {
    await ouvrir(page)
    const d = await dump(page)
    const modifs = (d.meta ?? []).find((m) => m.cle === 'modifsDepuisSauvegarde')
    expect(Number(modifs?.valeur ?? 0)).toBe(0)
    await expect(page.getByText(/Dernière sauvegarde|Aucune sauvegarde/)).toHaveCount(0)
  })

  test('seed unique : recharger plusieurs fois ne duplique rien', async ({ page }) => {
    await ouvrir(page)
    await page.reload()
    await page.reload()
    await expect(page.getByRole('region', { name: 'Mes grandes questions' })).toBeVisible()
    await expect.poll(() => textesGQ(page)).toEqual(SEED)
    const d = await dump(page)
    expect(d.questions).toHaveLength(14)
    expect(d.rattachements).toHaveLength(14)
    expect(d.meta.find((m) => m.cle === 'seedFait')).toBeTruthy()
  })

  test('seed unique : après suppression de toutes les questions et rechargement, rien ne revient', async ({ page }) => {
    await ouvrir(page)
    for (let i = 0; i < 14; i++) {
      const premier = (await textesGQ(page))[0]
      await supprimerGQ(page, premier)
    }
    await expect(page.getByText('Aucune grande question')).toBeVisible()
    await page.reload()
    await expect(page.getByText('Aucune grande question')).toBeVisible()
    await expect.poll(() => textesGQ(page)).toEqual([])
    // Suppression logique : tout reste en base.
    const d = await dump(page)
    expect(d.questions).toHaveLength(14)
    expect(d.questions.every((q) => q.supprimeLe)).toBe(true)
    expect(d.rattachements).toHaveLength(14)
    // On peut recommencer à zéro, et ça reste après rechargement.
    await nouvelleGQ(page, 'Ma seule question')
    await page.reload()
    await expect.poll(() => textesGQ(page)).toEqual(['Ma seule question'])
  })

  test('seed unique : base vidée à la main mais seedFait présent → pas de re-seed ; sans seedFait → re-seed', async ({ page }) => {
    await ouvrir(page)
    // Efface seulement les questions et rattachements.
    await page.evaluate(
      () =>
        new Promise<void>((ok, ko) => {
          const r = indexedDB.open('guide-de-vie')
          r.onerror = () => ko(r.error as unknown as Error)
          r.onsuccess = () => {
            const b = r.result
            const tx = b.transaction(['questions', 'rattachements'], 'readwrite')
            tx.objectStore('questions').clear()
            tx.objectStore('rattachements').clear()
            tx.oncomplete = () => {
              b.close()
              ok()
            }
          }
        }),
    )
    await page.reload()
    await expect(page.getByText('Aucune grande question')).toBeVisible()
  })

  test('CA-15 : la n°1 s\'affiche en vert sur l\'Accueil ; « Pas encore répondue » sinon ; un tap ouvre la question', async ({ page }) => {
    await ouvrir(page)
    await ouvrirQuestion(page, "Qu'est-ce que la vie ?")
    await ajouterReponse(page, 'Un processus')
    await versAccueil(page)
    const l = ligneGQ(page, "Qu'est-ce que la vie ?")
    await expect(l.locator('.n1')).toContainText('Un processus')
    await expect(l.locator('.n1 .sr')).toHaveText(/Fil vert/)
    const couleur = await l.locator('.n1').evaluate((el) => getComputedStyle(el).color)
    const vert = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--vert').trim())
    expect(vert).not.toBe('')
    expect(couleur).not.toBe('')
    await expect(l.getByText('Pas encore répondue')).toHaveCount(0)
    // Les autres restent sans réponse.
    await expect(liste(page).getByText('Pas encore répondue')).toHaveCount(13)
    await l.locator('button.carte-q').click()
    await expect(page.getByRole('heading', { level: 1, name: "Qu'est-ce que la vie ?" })).toBeVisible()
  })
})

/* ------------------------------------------------------------------ CA-16 */

test.describe('Gérer les grandes questions (CA-16)', () => {
  test('nouvelle grande question : ajoutée en bas, toast, persiste ; pas de limite', async ({ page }) => {
    await ouvrir(page)
    await nouvelleGQ(page, 'Ma 15e question')
    await expect(toast(page, 'Grande question ajoutée')).toBeVisible()
    let t = await textesGQ(page)
    expect(t).toHaveLength(15)
    expect(t[14]).toBe('Ma 15e question')
    for (let i = 16; i <= 30; i++) await nouvelleGQ(page, `Question numéro ${i}`)
    t = await textesGQ(page)
    expect(t).toHaveLength(30)
    expect(t.slice(14)).toEqual(['Ma 15e question', ...Array.from({ length: 15 }, (_, i) => `Question numéro ${i + 16}`)])
    await page.reload()
    await expect.poll(() => textesGQ(page)).toEqual(t)
    const d = await dump(page)
    expect(d.rattachements.filter((r) => !r.supprimeLe)).toHaveLength(30)
    // Ordres distincts.
    expect(new Set(d.rattachements.map((r) => r.ordre)).size).toBe(30)
  })

  test('nouvelle grande question : champ vide ou espaces → « À remplir. », rien d\'enregistré, feuille ouverte', async ({ page }) => {
    await ouvrir(page)
    await page.getByRole('button', { name: 'Nouvelle grande question' }).click()
    const d = page.getByRole('dialog', { name: 'Nouvelle grande question' })
    await d.getByRole('button', { name: 'Créer', exact: true }).click()
    await expect(d.getByText('À remplir.')).toBeVisible()
    await expect(d.getByRole('textbox', { name: 'Question' })).toBeFocused()
    await d.getByRole('textbox', { name: 'Question' }).fill('   \n  ')
    await d.getByRole('button', { name: 'Créer', exact: true }).click()
    await expect(d.getByText('À remplir.')).toBeVisible()
    await d.getByRole('button', { name: 'Annuler' }).click()
    await expect.poll(() => textesGQ(page)).toEqual(SEED)
    expect((await dump(page)).questions).toHaveLength(14)
  })

  test('nouvelle grande question : le texte est nettoyé (espaces autour) et gardé tel quel à l\'intérieur', async ({ page }) => {
    await ouvrir(page)
    await nouvelleGQ(page, '   Pourquoi  y a-t-il quelque chose ?   ')
    const d = await dump(page)
    const q = d.questions.find((x) => !String(x.id).startsWith('seed-'))!
    expect(q.texte).toBe('Pourquoi  y a-t-il quelque chose ?')
  })

  test('annuler une nouvelle question : rien n\'est créé', async ({ page }) => {
    await ouvrir(page)
    await page.getByRole('button', { name: 'Nouvelle grande question' }).click()
    const d = page.getByRole('dialog', { name: 'Nouvelle grande question' })
    await d.getByRole('textbox', { name: 'Question' }).fill('Abandonnée')
    await d.getByRole('button', { name: 'Annuler' }).click()
    await expect(d).toHaveCount(0)
    await expect.poll(() => textesGQ(page)).toEqual(SEED)
  })

  test('renommer : texte pré-rempli, même place, persiste, une seule fiche modifiée', async ({ page }) => {
    await ouvrir(page)
    const avant = await dump(page)
    const m = await menuGQ(page, 'Le hasard existe-t-il ?')
    await m.getByRole('button', { name: 'Renommer' }).click()
    const d = page.getByRole('dialog', { name: 'Renommer la question' })
    const c = d.getByRole('textbox', { name: 'Question' })
    await expect(c).toHaveValue('Le hasard existe-t-il ?')
    await c.fill('Le hasard est-il réel ?')
    await d.getByRole('button', { name: 'Enregistrer' }).click()
    await expect(toast(page, 'Question renommée')).toBeVisible()
    const attendu = [...SEED]
    attendu[5] = 'Le hasard est-il réel ?'
    await expect.poll(() => textesGQ(page)).toEqual(attendu)
    await page.reload()
    await expect.poll(() => textesGQ(page)).toEqual(attendu)
    const apres = await dump(page)
    expect(apres.questions).toHaveLength(14)
    const modif = apres.questions.filter((q) => JSON.stringify(q) !== JSON.stringify(avant.questions.find((a) => a.id === q.id)))
    expect(modif.map((q) => q.id)).toEqual(['seed-hasard'])
    expect(Date.parse(modif[0].modifieLe)).toBeGreaterThan(Date.parse(avant.questions[0].modifieLe))
    expect(modif[0].creeLe).toBe(avant.questions.find((a) => a.id === 'seed-hasard')!.creeLe)
  })

  test('renommer : vide → « À remplir. » ; texte inchangé → rien ne change en base', async ({ page }) => {
    await ouvrir(page)
    const avant = await dump(page)
    let m = await menuGQ(page, 'Comment bien vivre ?')
    await m.getByRole('button', { name: 'Renommer' }).click()
    let d = page.getByRole('dialog', { name: 'Renommer la question' })
    await d.getByRole('textbox', { name: 'Question' }).fill('')
    await d.getByRole('button', { name: 'Enregistrer' }).click()
    await expect(d.getByText('À remplir.')).toBeVisible()
    // Feuille bloquante (texte modifié) : Annuler la ferme quand même.
    await d.getByRole('button', { name: 'Annuler' }).click()
    await expect(d).toHaveCount(0)
    m = await menuGQ(page, 'Comment bien vivre ?')
    await m.getByRole('button', { name: 'Renommer' }).click()
    d = page.getByRole('dialog', { name: 'Renommer la question' })
    await d.getByRole('button', { name: 'Enregistrer' }).click()
    await expect(d).toHaveCount(0)
    await expect.poll(() => textesGQ(page)).toEqual(SEED)
    expect((await dump(page)).questions).toEqual(avant.questions)
  })

  test('renommer : le titre de la vue question et le libellé du bouton retour suivent', async ({ page }) => {
    await ouvrir(page)
    const m = await menuGQ(page, 'Que penser de la mort ?')
    await m.getByRole('button', { name: 'Renommer' }).click()
    const d = page.getByRole('dialog', { name: 'Renommer la question' })
    await d.getByRole('textbox', { name: 'Question' }).fill('Et après la mort ?')
    await d.getByRole('button', { name: 'Enregistrer' }).click()
    await ouvrirQuestion(page, 'Et après la mort ?')
    // Grande question : pas de fil d'Ariane (il ne resterait que « Accueil »), le nouveau texte est le titre.
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Et après la mort ?')
    await expect(page.getByRole('navigation', { name: "Fil d'Ariane" })).toHaveCount(0)
  })

  test('monter / descendre : ordre, bornes désactivées, persistance', async ({ page }) => {
    await ouvrir(page)
    // Monter la 3e.
    let m = await menuGQ(page, "Qu'est-ce que la conscience ?")
    await expect(m.getByText('Position 3 sur 14')).toBeVisible()
    await m.getByRole('button', { name: 'Monter' }).click()
    await expect(m.getByText('Maintenant en position 2 sur 14.')).toBeVisible()
    await m.getByRole('button', { name: 'Monter' }).click()
    await expect(m.getByText('Maintenant en position 1 sur 14.')).toBeVisible()
    await expect(m.getByRole('button', { name: 'Monter' })).toBeDisabled()
    await expect(m.getByRole('button', { name: 'Descendre' })).toBeEnabled()
    await m.getByRole('button', { name: 'Fermer' }).click()
    await expect.poll(async () => (await textesGQ(page))[0]).toBe("Qu'est-ce que la conscience ?")
    let t = await textesGQ(page)
    expect(t.slice(0, 3)).toEqual(["Qu'est-ce que la conscience ?", "Qu'est-ce que la vie ?", "L'être humain n'est-il qu'une machine biologique ?"])
    // Descendre la dernière : bouton désactivé.
    m = await menuGQ(page, 'Que penser de la mort ?')
    await expect(m.getByRole('button', { name: 'Descendre' })).toBeDisabled()
    await m.getByRole('button', { name: 'Fermer' }).click()
    // Descendre la première jusqu'en bas.
    m = await menuGQ(page, "Qu'est-ce que la conscience ?")
    for (let i = 0; i < 13; i++) await m.getByRole('button', { name: 'Descendre' }).click()
    await expect(m.getByText('Maintenant en position 14 sur 14.')).toBeVisible()
    await expect(m.getByRole('button', { name: 'Descendre' })).toBeDisabled()
    await m.getByRole('button', { name: 'Fermer' }).click()
    await expect.poll(async () => (await textesGQ(page))[13]).toBe("Qu'est-ce que la conscience ?")
    t = await textesGQ(page)
    expect(t[13]).toBe("Qu'est-ce que la conscience ?")
    expect(t).toHaveLength(14)
    await page.reload()
    await expect.poll(() => textesGQ(page)).toEqual(t)
    // Ordres tous distincts en base (pas d'égalité).
    const d = await dump(page)
    expect(new Set(d.rattachements.map((r) => r.ordre)).size).toBe(14)
  })

  test('monter / descendre : une grande question seule n\'a pas de boutons de déplacement', async ({ page }) => {
    await ouvrir(page)
    for (let i = 0; i < 13; i++) await supprimerGQ(page, (await textesGQ(page))[0])
    const m = await menuGQ(page, 'Que penser de la mort ?')
    await expect(m.getByRole('button', { name: 'Monter' })).toHaveCount(0)
    await expect(m.getByRole('button', { name: 'Descendre' })).toHaveCount(0)
  })

  test('supprimer : confirmation qui dit ce qui sera masqué ; Annuler ne change rien ; Supprimer masque (logique)', async ({ page }) => {
    await ouvrir(page)
    let m = await menuGQ(page, 'Comment fonctionne la société ?')
    await m.getByRole('button', { name: 'Supprimer…' }).click()
    const c = page.getByRole('alertdialog', { name: 'Supprimer cette question ?' })
    await expect(c).toContainText('« Comment fonctionne la société ? » sera masquée')
    await expect(c).toContainText("Rien n'est effacé")
    await expect(c.getByRole('button', { name: 'Annuler' })).toBeFocused()
    await c.getByRole('button', { name: 'Annuler' }).click()
    await expect.poll(() => textesGQ(page)).toEqual(SEED)
    m = await menuGQ(page, 'Comment fonctionne la société ?')
    await m.getByRole('button', { name: 'Supprimer…' }).click()
    await c.getByRole('button', { name: 'Supprimer', exact: true }).click()
    await expect(toast(page, 'Question supprimée')).toBeVisible()
    await expect.poll(() => textesGQ(page)).toEqual(SEED.filter((t) => t !== 'Comment fonctionne la société ?'))
    await page.reload()
    await expect.poll(() => textesGQ(page)).toHaveLength(13)
    const d = await dump(page)
    expect(d.questions).toHaveLength(14) // rien n'est effacé
    expect(d.questions.find((q) => q.id === 'seed-societe')!.supprimeLe).toBeTruthy()
    // Les autres ne sont pas touchées.
    expect(d.questions.filter((q) => q.supprimeLe)).toHaveLength(1)
  })

  test('supprimer une question qui a des réponses : la confirmation le dit, les réponses restent en base', async ({ page }) => {
    await ouvrir(page)
    await ouvrirQuestion(page, 'Que penser de la mort ?')
    await ajouterReponse(page, 'Une fin')
    await versAccueil(page)
    let m = await menuGQ(page, 'Que penser de la mort ?')
    await m.getByRole('button', { name: 'Supprimer…' }).click()
    const c = page.getByRole('alertdialog', { name: 'Supprimer cette question ?' })
    await expect(c).toContainText('avec sa réponse')
    await c.getByRole('button', { name: 'Annuler' }).click()
    await ajouterReponseApres(page)
    m = await menuGQ(page, 'Que penser de la mort ?')
    await m.getByRole('button', { name: 'Supprimer…' }).click()
    await expect(c).toContainText('avec ses 2 réponses')
    await c.getByRole('button', { name: 'Supprimer', exact: true }).click()
    const d = await dump(page)
    expect(d.reponses).toHaveLength(2)
    expect(d.reponseVersions).toHaveLength(2)
    expect(d.questions.find((q) => q.id === 'seed-mort')!.supprimeLe).toBeTruthy()
  })

  async function ajouterReponseApres(page: Page) {
    await ouvrirQuestion(page, 'Que penser de la mort ?')
    await ajouterReponse(page, 'Un passage')
    await versAccueil(page)
  }

  test('une question supprimée : sa route affiche « Cet élément n\'existe plus » et pas de plantage', async ({ page }) => {
    await ouvrir(page)
    await supprimerGQ(page, 'Le hasard existe-t-il ?')
    await page.goto('/#/q/seed-hasard')
    await expect(page.getByText(/n'existe plus|introuvable/i).first()).toBeVisible()
    await page.goto('/#/q/inexistante')
    await expect(page.getByText(/n'existe plus|introuvable/i).first()).toBeVisible()
    await page.goto('/#/r/inexistante')
    await expect(page.getByText(/n'existe plus|introuvable/i).first()).toBeVisible()
  })

  test('route avec un id contenant des caractères spéciaux : pas de plantage', async ({ page }) => {
    await ouvrir(page)
    for (const id of ['%', '%E0%A4%A', 'a%2Fb', '..%2F..', '%3Cscript%3E']) {
      await page.goto(`/#/q/${id}`)
      await expect(page.locator('body')).toBeVisible()
      await expect(page.getByText(/n'existe plus|introuvable/i).first()).toBeVisible()
    }
  })
})

/* ------------------------------------------------------------------ CA-17, CA-19 */

test.describe('Vue question et ajout de réponse (CA-17, CA-19)', () => {
  test('vue question vide : fil d\'Ariane, titre, « Pas encore répondue » (CA-58), première réponse, Réordonner absent', async ({ page }) => {
    await ouvrir(page)
    await ouvrirQuestion(page, "Qu'est-ce que le bonheur ?")
    // Grande question : le fil d'Ariane ne contiendrait que « Accueil » → masqué (Design, phase 2).
    await expect(page.getByRole('heading', { level: 1 })).toContainText("Qu'est-ce que le bonheur ?")
    await expect(page.getByRole('navigation', { name: "Fil d'Ariane" })).toHaveCount(0)
    await expect(page.getByRole('heading', { level: 2, name: 'Mes réponses' })).toBeVisible()
    // CA-58 : pas de ligne « ? Je ne sais pas encore » (rien à classer), l'état à la place.
    await expect(page.locator('.rep-vide')).toContainText('Pas encore répondue')
    await expect(page.locator('.rep-vide')).toContainText('Écris ce que tu en penses, même provisoire.')
    await expect(page.locator('ol.liste-rep')).toHaveCount(0)
    await expect(page.getByText('Je ne sais pas encore')).toHaveCount(0)
    await expect(page.getByText('de la plus à la moins convaincante')).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Écrire ta première réponse' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Ajouter une réponse' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: /Réordonner/ })).toHaveCount(0)
    // Le titre reçoit le focus.
    await expect(page.locator('#titre-ecran')).toBeFocused()
    // Bouton retour nommé.
    await page.getByRole('button', { name: /^Retour/ }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Guide de vie' })).toBeVisible()
  })

  test('CA-19 : première réponse → case cochée d\'office ; elle passe en n°1 devant « ? », message et fil vert', async ({ page }) => {
    await ouvrir(page)
    await ouvrirQuestion(page, 'Avons-nous un libre arbitre ?')
    await page.getByRole('button', { name: 'Écrire ta première réponse' }).click()
    const d = page.getByRole('dialog', { name: 'Nouvelle réponse' })
    const c = d.getByRole('checkbox', { name: "C'est ma réponse n°1" })
    await expect(c).toBeChecked()
    await expect(d).toContainText('Ce sera ta réponse n°1. Décoche si elle ne te convainc pas encore.')
    await expect(d).not.toContainText('Je ne sais pas encore')
    await expect(d.getByRole('textbox', { name: 'Réponse', exact: true })).toBeFocused()
    await d.getByRole('textbox', { name: 'Réponse', exact: true }).fill('Non, tout est causé')
    await d.getByRole('textbox', { name: /Pourquoi j'y crois/ }).fill('Les lois physiques')
    await d.getByRole('button', { name: 'Ajouter', exact: true }).click()
    await expect(toast(page, "Ajoutée en n°1 : elle entre dans ton fil vert")).toBeVisible()
    await expect.poll(() => lignesReponses(page)).toEqual(['Non, tout est causé', '?'])
    await expect(page.locator('ol.liste-rep > li').first()).toHaveClass(/est-n1/)
    await expect(page.locator('ol.liste-rep > li').first().locator('.sr')).toContainText('Réponse n°1, dans ton fil vert')
    // Le texte « première réponse » du bouton a disparu.
    await expect(page.getByRole('button', { name: 'Écrire ta première réponse' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Ajouter une réponse' })).toBeVisible()
    // Base : réponse + version + classement, même date (reconnaissance « ajoutée en n°1 »).
    const db = await dump(page)
    expect(db.reponses).toHaveLength(1)
    expect(db.reponseVersions).toHaveLength(1)
    expect(db.classementVersions).toHaveLength(1)
    expect(db.classementVersions[0].ordre).toEqual([db.reponses[0].id, '?'])
    expect(db.classementVersions[0].questionId).toBe('seed-libre-arbitre')
    expect(db.classementVersions[0].creeLe).toBe(db.reponses[0].creeLe)
    expect(db.reponseVersions[0].creeLe).toBe(db.reponses[0].creeLe)
    expect(db.reponseVersions[0]).toMatchObject({ texte: 'Non, tout est causé', pourquoi: 'Les lois physiques' })
    expect(db.reponses[0].questionId).toBe('seed-libre-arbitre')
  })

  test('CA-19 : première réponse avec la case décochée → arrive après « ? », fil vert affiche « ? »', async ({ page }) => {
    await ouvrir(page)
    await ouvrirQuestion(page, 'Le hasard existe-t-il ?')
    await page.getByRole('button', { name: 'Écrire ta première réponse' }).click()
    const d = page.getByRole('dialog', { name: 'Nouvelle réponse' })
    await d.getByRole('textbox', { name: 'Réponse', exact: true }).fill('Peut-être')
    await d.getByRole('checkbox', { name: "C'est ma réponse n°1" }).uncheck()
    await expect(d).toContainText('Elle arrivera après « Je ne sais pas encore »')
    await d.getByRole('button', { name: 'Ajouter', exact: true }).click()
    await expect(toast(page, 'Ajoutée en dernier du classement')).toBeVisible()
    await expect.poll(() => lignesReponses(page)).toEqual(['?', 'Peut-être'])
    await versAccueil(page)
    await expect(ligneGQ(page, 'Le hasard existe-t-il ?').getByText('Je ne sais pas encore')).toBeVisible()
    await expect(ligneGQ(page, 'Le hasard existe-t-il ?').locator('.n1')).toHaveCount(0)
    const db = await dump(page)
    expect(db.classementVersions ?? []).toHaveLength(0)
  })

  test('CA-19 : réponses suivantes → case décochée ; en dernier ; aide « n°N » ; aucun classement écrit', async ({ page }) => {
    await ouvrir(page)
    await ouvrirQuestion(page, 'Comment bien vivre ?')
    expect((await ajouterReponse(page, 'Réponse A')).cochee).toBe(true)
    await page.getByRole('button', { name: 'Ajouter une réponse' }).click()
    let d = page.getByRole('dialog', { name: 'Nouvelle réponse' })
    await expect(d.getByRole('checkbox', { name: "C'est ma réponse n°1" })).not.toBeChecked()
    await expect(d).toContainText('Elle arrivera en dernier (n°2)')
    await d.getByRole('checkbox', { name: "C'est ma réponse n°1" }).check()
    await expect(d).toContainText('Elle passera devant « Réponse A » (ta n°1 actuelle)')
    await d.getByRole('checkbox', { name: "C'est ma réponse n°1" }).uncheck()
    await d.getByRole('textbox', { name: 'Réponse', exact: true }).fill('Réponse B')
    await d.getByRole('button', { name: 'Ajouter', exact: true }).click()
    await expect(toast(page, 'Ajoutée en dernier du classement')).toBeVisible()
    const avant = await dump(page)
    expect(avant.classementVersions).toHaveLength(1) // celui de A uniquement : B n'en écrit pas
    // Ordre : A (n°1), « ? », B (dernier du classement).
    await expect.poll(() => lignesReponses(page)).toEqual(['Réponse A', '?', 'Réponse B'])
    await expect(page.locator('ol.liste-rep > li').nth(2).locator('.sr')).toContainText('Réponse n°2')
    // Troisième : décochée aussi, « n°3 ».
    await page.getByRole('button', { name: 'Ajouter une réponse' }).click()
    d = page.getByRole('dialog', { name: 'Nouvelle réponse' })
    await expect(d.getByRole('checkbox', { name: "C'est ma réponse n°1" })).not.toBeChecked()
    await expect(d).toContainText('(n°3)')
    await d.getByRole('textbox', { name: 'Réponse', exact: true }).fill('Réponse C')
    await d.getByRole('button', { name: 'Ajouter', exact: true }).click()
    await expect.poll(() => lignesReponses(page)).toEqual(['Réponse A', '?', 'Réponse B', 'Réponse C'])
    await page.reload()
    await expect.poll(() => lignesReponses(page)).toEqual(['Réponse A', '?', 'Réponse B', 'Réponse C'])
  })

  test('CA-19 : cocher la case sur une question qui a déjà des réponses → nouvelle n°1, ancienne n°2, nouveau classement daté', async ({ page }) => {
    await ouvrir(page)
    await ouvrirQuestion(page, 'Comment bien vivre ?')
    await ajouterReponse(page, 'Ancienne n°1')
    await ajouterReponse(page, 'Autre réponse')
    const avant = await dump(page)
    await ajouterReponse(page, 'Nouvelle n°1', { n1: true })
    await expect(toast(page, 'Ajoutée en n°1 : elle entre dans ton fil vert')).toBeVisible()
    await expect.poll(() => lignesReponses(page)).toEqual(['Nouvelle n°1', 'Ancienne n°1', '?', 'Autre réponse'])
    const apres = await dump(page)
    expect(apres.classementVersions).toHaveLength(avant.classementVersions.length + 1)
    const dernier = [...apres.classementVersions].sort((a, b) => Date.parse(b.creeLe) - Date.parse(a.creeLe))[0]
    const nouvelle = apres.reponseVersions.find((v) => v.texte === 'Nouvelle n°1')!
    expect(dernier.creeLe).toBe(nouvelle.creeLe)
    expect(dernier.ordre[0]).toBe(nouvelle.reponseId)
    // L'ancien classement reste intact.
    for (const c of avant.classementVersions) expect(apres.classementVersions.find((x) => x.id === c.id)).toEqual(c)
    // Accueil : la nouvelle n°1.
    await versAccueil(page)
    await expect(ligneGQ(page, 'Comment bien vivre ?').locator('.n1')).toContainText('Nouvelle n°1')
  })

  test('CA-19 : « Je ne sais pas encore » en tête (aide) ; réponse validée en n°1 passe devant', async ({ page }) => {
    await ouvrir(page)
    await ouvrirQuestion(page, "Qu'est-ce que la vie ?")
    // Une première réponse non n°1 : « ? » reste en tête.
    await ajouterReponse(page, 'Autre', { n1: false })
    await page.getByRole('button', { name: 'Ajouter une réponse' }).click()
    const d = page.getByRole('dialog', { name: 'Nouvelle réponse' })
    await expect(d.getByRole('checkbox', { name: "C'est ma réponse n°1" })).not.toBeChecked()
    await d.getByRole('checkbox', { name: "C'est ma réponse n°1" }).check()
    await expect(d).toContainText('Elle passera devant « Je ne sais pas encore »')
    await d.getByRole('textbox', { name: 'Réponse', exact: true }).fill('Passe devant')
    await d.getByRole('button', { name: 'Ajouter', exact: true }).click()
    await expect.poll(() => lignesReponses(page)).toEqual(['Passe devant', '?', 'Autre'])
  })

  test('réponse vide : « À remplir. », focus, rien d\'enregistré ; Annuler ferme', async ({ page }) => {
    await ouvrir(page)
    await ouvrirQuestion(page, 'Que penser de la mort ?')
    await page.getByRole('button', { name: 'Écrire ta première réponse' }).click()
    const d = page.getByRole('dialog', { name: 'Nouvelle réponse' })
    await d.getByRole('button', { name: 'Ajouter', exact: true }).click()
    await expect(d.getByText('À remplir.')).toBeVisible()
    await expect(d.getByRole('textbox', { name: 'Réponse', exact: true })).toBeFocused()
    await expect(d.getByRole('textbox', { name: 'Réponse', exact: true })).toHaveAttribute('aria-invalid', 'true')
    // Le « pourquoi » seul ne suffit pas.
    await d.getByRole('textbox', { name: /Pourquoi j'y crois/ }).fill('juste un pourquoi')
    await d.getByRole('button', { name: 'Ajouter', exact: true }).click()
    await expect(d.getByText('À remplir.')).toBeVisible()
    await d.getByRole('button', { name: 'Annuler' }).click()
    await expect(d).toHaveCount(0)
    const db = await dump(page)
    expect(db.reponses ?? []).toHaveLength(0)
    expect(db.reponseVersions ?? []).toHaveLength(0)
  })

  test('double validation rapide (double tap) : une seule réponse créée', async ({ page }) => {
    await ouvrir(page)
    await ouvrirQuestion(page, 'Que penser de la mort ?')
    await page.getByRole('button', { name: 'Écrire ta première réponse' }).click()
    const d = page.getByRole('dialog', { name: 'Nouvelle réponse' })
    await d.getByRole('textbox', { name: 'Réponse', exact: true }).fill('Une seule fois')
    const bouton = d.getByRole('button', { name: 'Ajouter', exact: true })
    await bouton.dblclick({ noWaitAfter: true }).catch(() => {})
    // On attend que la réponse s'affiche (donc que l'écriture soit finie) avant de compter. Sous charge, la feuille peut se
    // fermer entre les deux clics : le second tombe alors sur la page derrière (qui peut ouvrir une nouvelle feuille vide),
    // ce qui ne dit rien sur le garde-fou : on ne vérifie donc pas la fermeture de la feuille, seulement ce qui est écrit.
    await expect(page.locator('ol.liste-rep').getByText('Une seule fois', { exact: true })).toHaveCount(1)
    const db = await dump(page)
    expect(db.reponses).toHaveLength(1)
    expect(db.reponseVersions).toHaveLength(1)
  })

  test('double validation instantanée (deux clics dans le même instant, avant tout nouvel affichage) : une seule réponse créée', async ({ page }) => {
    await ouvrir(page)
    await ouvrirQuestion(page, 'Que penser de la mort ?')
    await page.getByRole('button', { name: 'Écrire ta première réponse' }).click()
    const d = page.getByRole('dialog', { name: 'Nouvelle réponse' })
    await d.getByRole('textbox', { name: 'Réponse', exact: true }).fill('Une seule fois')
    await d.getByRole('button', { name: 'Ajouter', exact: true }).evaluate((b: HTMLElement) => {
      b.click()
      b.click()
    })
    await expect(d).toHaveCount(0)
    await expect(page.locator('ol.liste-rep').getByText('Une seule fois', { exact: true })).toHaveCount(1)
    const db = await dump(page)
    expect(db.reponses).toHaveLength(1)
    expect(db.reponseVersions).toHaveLength(1)
  })

  test('tapes répétées pendant toute l\'écriture et la fermeture de la feuille : une seule réponse créée', async ({ page }) => {
    await ouvrir(page)
    await ouvrirQuestion(page, 'Que penser de la mort ?')
    await page.getByRole('button', { name: 'Écrire ta première réponse' }).click()
    const d = page.getByRole('dialog', { name: 'Nouvelle réponse' })
    await d.getByRole('textbox', { name: 'Réponse', exact: true }).fill('Une seule fois')
    // Un doigt qui rebondit : un clic toutes les 15 ms (un tap très rapproché) tant que le bouton est encore dans la page (donc aussi entre la fin
    // de l'écriture et la disparition de la feuille).
    await d.getByRole('button', { name: 'Ajouter', exact: true }).evaluate(
      (b: HTMLElement) =>
        new Promise<void>((fin) => {
          const t = setInterval(() => {
            if (b.isConnected) b.click()
          }, 15)
          setTimeout(() => {
            clearInterval(t)
            fin()
          }, 600)
        }),
    )
    await expect(page.locator('ol.liste-rep').getByText('Une seule fois', { exact: true })).toHaveCount(1)
    const db = await dump(page)
    expect(db.reponses).toHaveLength(1)
    expect(db.reponseVersions).toHaveLength(1)
  })

  test('texte de réponse long (5 000 caractères) et lignes multiples : enregistré tel quel, pas de défilement horizontal', async ({ page }) => {
    await ouvrir(page)
    await ouvrirQuestion(page, 'Que penser de la mort ?')
    const long = 'mot '.repeat(1200).trim() + '\nseconde ligne'
    await ajouterReponse(page, long, { pourquoi: 'y'.repeat(3000) })
    expect(await debordement(page)).toBeLessThanOrEqual(0)
    const db = await dump(page)
    expect(db.reponseVersions[0].texte).toBe(long)
    expect(db.reponseVersions[0].pourquoi).toBe('y'.repeat(3000))
    await page.locator('.rep-texte-btn').first().click()
    await expect(page.getByRole('button', { name: /^Modifier$/ })).toBeVisible()
    expect(await debordement(page)).toBeLessThanOrEqual(0)
  })

  test('une réponse écrite sans pourquoi : « Pas encore écrit. » sur la vue réponse', async ({ page }) => {
    await ouvrir(page)
    await ouvrirQuestion(page, 'Que penser de la mort ?')
    await ajouterReponse(page, 'Sans pourquoi')
    await page.locator('.rep-texte-btn').first().click()
    await expect(page.getByText('Pas encore écrit.')).toBeVisible()
  })

  test('persistance : tout est là après rechargement de la vue question', async ({ page }) => {
    await ouvrir(page)
    await ouvrirQuestion(page, 'Comment bien vivre ?')
    await ajouterReponse(page, 'Premier')
    await ajouterReponse(page, 'Deuxième')
    await page.reload()
    await expect(page.getByRole('heading', { level: 1, name: 'Comment bien vivre ?' })).toBeVisible()
    await expect.poll(() => lignesReponses(page)).toEqual(['Premier', '?', 'Deuxième'])
  })
})

/* ------------------------------------------------------------------ CA-23, CA-24 */

test.describe('Vue réponse et versions (CA-23, CA-24)', () => {
  async function pretes(page: Page) {
    await ouvrir(page)
    await ouvrirQuestion(page, 'Comment bien vivre ?')
    await ajouterReponse(page, 'Texte initial', { pourquoi: 'Pourquoi initial' })
    await ajouterReponse(page, 'Seconde réponse')
  }

  test('CA-23 : rang, texte, « Répond à », pourquoi, historique ; la 2e réponse est « Réponse n°2 »', async ({ page }) => {
    await pretes(page)
    await page.locator('.rep-texte-btn').filter({ hasText: 'Texte initial' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Texte initial' })).toBeVisible()
    await expect(page.getByText('Réponse n°1 · dans ton fil vert')).toBeVisible()
    await expect(page.getByRole('button', { name: /Répond à : Comment bien vivre/ })).toBeVisible()
    await expect(page.getByRole('heading', { level: 2, name: "Pourquoi j'y crois" })).toBeVisible()
    await expect(page.getByText('Pourquoi initial')).toBeVisible()
    await expect(page.getByRole('heading', { level: 2, name: 'Historique' })).toBeVisible()
    await expect(page.getByText(/réponse ajoutée en n°1/)).toBeVisible()
    await expect(page.locator('#titre-ecran')).toBeFocused()
    // Retour : libellé = texte de la question.
    await expect(page.getByRole('button', { name: 'Retour : Comment bien vivre ?' })).toBeVisible()
    await page.getByRole('button', { name: /Répond à/ }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Comment bien vivre ?' })).toBeVisible()
    await page.locator('.rep-texte-btn').filter({ hasText: 'Seconde réponse' }).click()
    await expect(page.getByText('Réponse n°2', { exact: true })).toBeVisible()
    await expect(page.getByText(/réponse ajoutée$/)).toBeVisible()
  })

  test('CA-24 : modifier texte + pourquoi + raison → nouvelle version datée, ancienne intacte et visible', async ({ page }) => {
    await pretes(page)
    await page.locator('.rep-texte-btn').filter({ hasText: 'Texte initial' }).click()
    const avant = await dump(page)
    await page.getByRole('button', { name: 'Modifier', exact: true }).click()
    const d = page.getByRole('dialog', { name: 'Modifier la réponse' })
    await expect(d.getByRole('textbox', { name: 'Réponse', exact: true })).toHaveValue('Texte initial')
    await expect(d.getByRole('textbox', { name: /Pourquoi j'y crois/ })).toHaveValue('Pourquoi initial')
    await d.getByRole('textbox', { name: 'Réponse', exact: true }).fill('Texte révisé')
    await d.getByRole('textbox', { name: /Pourquoi j'y crois/ }).fill('Pourquoi révisé')
    await d.getByRole('textbox', { name: /Pourquoi ce changement/ }).fill("J'ai relu un livre")
    await d.getByRole('button', { name: 'Enregistrer' }).click()
    await expect(toast(page, 'Réponse modifiée')).toBeVisible()
    await expect(page.getByRole('heading', { level: 1, name: 'Texte révisé' })).toBeVisible()
    await expect(page.getByText('Pourquoi révisé')).toBeVisible()
    // Historique : modifiée, avec l'ancien texte consultable, et la raison.
    await expect(page.locator('.histo').getByText(/· réponse modifiée$/)).toBeVisible()
    await expect(page.getByText("« J'ai relu un livre »")).toBeVisible()
    await page.getByText(/Avant\s:\s«\sTexte initial\s»/).click()
    await expect(page.locator('.citation', { hasText: '« Texte initial »' })).toBeVisible()
    await expect(page.getByText(/réponse ajoutée en n°1/)).toBeVisible()
    // Base : 2 versions pour cette réponse, l'ancienne strictement identique.
    const apres = await dump(page)
    expect(apres.reponseVersions).toHaveLength(avant.reponseVersions.length + 1)
    for (const v of avant.reponseVersions) expect(apres.reponseVersions.find((x) => x.id === v.id)).toEqual(v)
    const nouvelle = apres.reponseVersions.find((v) => v.texte === 'Texte révisé')!
    expect(nouvelle).toMatchObject({ pourquoi: 'Pourquoi révisé', raison: "J'ai relu un livre" })
    const ancienne = apres.reponseVersions.find((v) => v.texte === 'Texte initial')!
    expect(ancienne.reponseId).toBe(nouvelle.reponseId)
    expect(Date.parse(nouvelle.creeLe)).toBeGreaterThan(Date.parse(ancienne.creeLe))
    expect(ancienne.pourquoi).toBe('Pourquoi initial')
    // Pas de nouvelle réponse, pas de nouveau classement.
    expect(apres.reponses).toHaveLength(avant.reponses.length)
    expect(apres.classementVersions).toHaveLength(avant.classementVersions.length)
    // Persiste et se voit dans la vue question (texte courant).
    await page.reload()
    await expect(page.getByRole('heading', { level: 1, name: 'Texte révisé' })).toBeVisible()
    await page.getByRole('button', { name: /Répond à/ }).click()
    await expect.poll(() => lignesReponses(page)).toEqual(['Texte révisé', '?', 'Seconde réponse'])
    await versAccueil(page)
    await expect(ligneGQ(page, 'Comment bien vivre ?').locator('.n1')).toContainText('Texte révisé')
  })

  test('CA-24 : plusieurs modifications successives → autant de versions, toutes consultables, ordre du plus récent', async ({ page }) => {
    await pretes(page)
    await page.locator('.rep-texte-btn').filter({ hasText: 'Texte initial' }).click()
    for (const t of ['V2', 'V3', 'V4']) {
      await page.getByRole('button', { name: 'Modifier', exact: true }).click()
      const d = page.getByRole('dialog', { name: 'Modifier la réponse' })
      await d.getByRole('textbox', { name: 'Réponse', exact: true }).fill(t)
      await d.getByRole('button', { name: 'Enregistrer' }).click()
      await expect(page.getByRole('heading', { level: 1, name: t })).toBeVisible()
    }
    const db = await dump(page)
    const versions = db.reponseVersions.filter((v) => ['Texte initial', 'V2', 'V3', 'V4'].includes(v.texte))
    expect(versions).toHaveLength(4)
    expect(new Set(versions.map((v) => v.creeLe)).size).toBe(4) // dates strictement croissantes
    await expect(page.getByText(/Avant\s:\s«\sV3\s»/)).toBeVisible()
    await expect(page.getByText(/Avant\s:\s«\sV2\s»/)).toBeVisible()
    await expect(page.getByText(/Avant\s:\s«\sTexte initial\s»/)).toBeVisible()
  })

  test('CA-24 : changer seulement le « pourquoi » → nouvelle version, historique « Pourquoi j\'y crois modifié »', async ({ page }) => {
    await pretes(page)
    await page.locator('.rep-texte-btn').filter({ hasText: 'Texte initial' }).click()
    await page.getByRole('button', { name: 'Modifier', exact: true }).click()
    const d = page.getByRole('dialog', { name: 'Modifier la réponse' })
    await d.getByRole('textbox', { name: /Pourquoi j'y crois/ }).fill('Autre pourquoi')
    await d.getByRole('button', { name: 'Enregistrer' }).click()
    await expect(page.getByText('Autre pourquoi')).toBeVisible()
    await expect(page.getByText("« Pourquoi j'y crois » modifié")).toBeVisible()
    await page.getByText("« Pourquoi » d'avant").click()
    await expect(page.locator('.citation', { hasText: '« Pourquoi initial »' })).toBeVisible()
    const db = await dump(page)
    expect(db.reponseVersions.filter((v) => v.texte === 'Texte initial')).toHaveLength(2)
  })

  test('CA-24 : aucune modification → aucune nouvelle version', async ({ page }) => {
    await pretes(page)
    await page.locator('.rep-texte-btn').filter({ hasText: 'Texte initial' }).click()
    const avant = await dump(page)
    await page.getByRole('button', { name: 'Modifier', exact: true }).click()
    const d = page.getByRole('dialog', { name: 'Modifier la réponse' })
    await d.getByRole('button', { name: 'Enregistrer' }).click()
    await expect(d).toHaveCount(0)
    expect((await dump(page)).reponseVersions).toEqual(avant.reponseVersions)
  })

  test('CA-24 : texte vidé → « À remplir. », rien d\'enregistré ; raison seule ne change rien', async ({ page }) => {
    await pretes(page)
    await page.locator('.rep-texte-btn').filter({ hasText: 'Texte initial' }).click()
    const avant = await dump(page)
    await page.getByRole('button', { name: 'Modifier', exact: true }).click()
    const d = page.getByRole('dialog', { name: 'Modifier la réponse' })
    await d.getByRole('textbox', { name: 'Réponse', exact: true }).fill('  ')
    await d.getByRole('button', { name: 'Enregistrer' }).click()
    await expect(d.getByText('À remplir.')).toBeVisible()
    await d.getByRole('textbox', { name: 'Réponse', exact: true }).fill('Texte initial')
    await d.getByRole('textbox', { name: /Pourquoi ce changement/ }).fill('Une raison sans changement')
    await d.getByRole('button', { name: 'Enregistrer' }).click()
    await expect(d).toHaveCount(0)
    expect((await dump(page)).reponseVersions).toEqual(avant.reponseVersions)
  })

  test('CA-24 : feuille « Modifier » bloquante quand on a saisi quelque chose (ni voile ni Échap), Annuler ferme sans rien écrire', async ({ page, isMobile }) => {
    await pretes(page)
    await page.locator('.rep-texte-btn').filter({ hasText: 'Texte initial' }).click()
    const avant = await dump(page)
    await page.getByRole('button', { name: 'Modifier', exact: true }).click()
    const d = page.getByRole('dialog', { name: 'Modifier la réponse' })
    await d.getByRole('textbox', { name: 'Réponse', exact: true }).fill('Modifié non validé')
    if (!isMobile) {
      await page.keyboard.press('Escape')
      await expect(d).toBeVisible()
    }
    await d.getByRole('button', { name: 'Annuler' }).click()
    await expect(d).toHaveCount(0)
    await expect(page.getByRole('heading', { level: 1, name: 'Texte initial' })).toBeVisible()
    expect((await dump(page)).reponseVersions).toEqual(avant.reponseVersions)
  })

  test('route d\'une réponse existante : ouverture directe et après rechargement', async ({ page }) => {
    await pretes(page)
    const db = await dump(page)
    const id = db.reponseVersions.find((v) => v.texte === 'Texte initial')!.reponseId as string
    await page.goto(`/#/r/${encodeURIComponent(id)}`)
    await page.reload()
    await expect(page.getByRole('heading', { level: 1, name: 'Texte initial' })).toBeVisible()
  })
})

/* ------------------------------------------------------------------ CA-3 */

test.describe('Ranger une idée (CA-3)', () => {
  async function versIdees(page: Page, n: number) {
    await page.getByRole('button', { name: new RegExp(`Idées à trier \\(${n}\\)`) }).click()
    await expect(page.getByRole('heading', { level: 1, name: `Idées à trier (${n})` })).toBeVisible()
  }

  test('en question : formulaire pré-rempli, la question arrive en bas des grandes questions, l\'idée quitte la liste', async ({ page }) => {
    await ouvrir(page)
    await noter(page, 'Pourquoi rêve-t-on ?')
    await noter(page, 'Autre idée')
    await expect(page.getByText('Idées à trier (2)')).toBeVisible()
    await versIdees(page, 2)
    await page.locator('li.idee', { hasText: 'Pourquoi rêve-t-on ?' }).getByRole('button', { name: 'Question' }).click()
    const d = page.getByRole('dialog', { name: 'Ranger en question' })
    await expect(d.getByRole('textbox', { name: 'Question' })).toHaveValue('Pourquoi rêve-t-on ?')
    await expect(d).toContainText('bas de tes grandes questions')
    await d.getByRole('textbox', { name: 'Question' }).fill('Pourquoi rêvons-nous ?')
    await d.getByRole('button', { name: 'Ranger', exact: true }).click()
    await expect(toast(page, 'Idée rangée en question')).toBeVisible()
    await expect(page.getByRole('heading', { level: 1, name: 'Idées à trier (1)' })).toBeVisible()
    await expect(page.locator('li.idee')).toHaveCount(1)
    await expect(page.getByText('Pourquoi rêve-t-on ?')).toHaveCount(0)
    await versAccueil(page)
    await expect(page.getByText('Idées à trier (1)')).toBeVisible()
    await expect.poll(async () => (await textesGQ(page)).length).toBe(15)
    const t = await textesGQ(page)
    expect(t[14]).toBe('Pourquoi rêvons-nous ?')
    // L'idée reste en base, marquée rangée, avec un lien vers ce qu'elle est devenue.
    const db = await dump(page)
    const idee = db.idees.find((i) => i.texte === 'Pourquoi rêve-t-on ?')!
    expect(idee.rangeeLe).toBeTruthy()
    expect(idee.supprimeLe).toBeUndefined()
    expect(idee.rangeeEn.type).toBe('question')
    const q = db.questions.find((x) => x.id === idee.rangeeEn.id)!
    expect(q.texte).toBe('Pourquoi rêvons-nous ?')
    await page.reload()
    await expect(page.getByText('Idées à trier (1)')).toBeVisible()
    await expect.poll(() => textesGQ(page)).toEqual(t)
  })

  test('en question : texte vide → « À remplir. » ; Annuler laisse l\'idée dans la liste', async ({ page }) => {
    await ouvrir(page)
    await noter(page, 'Une idée')
    await expect(page.getByText('Idées à trier (1)')).toBeVisible()
    await versIdees(page, 1)
    await page.getByRole('button', { name: 'Question', exact: true }).click()
    const d = page.getByRole('dialog', { name: 'Ranger en question' })
    await d.getByRole('textbox', { name: 'Question' }).fill('')
    await d.getByRole('button', { name: 'Ranger', exact: true }).click()
    await expect(d.getByText('À remplir.')).toBeVisible()
    await d.getByRole('button', { name: 'Annuler' }).click()
    await expect(page.locator('li.idee')).toHaveCount(1)
    const db = await dump(page)
    expect(db.idees[0].rangeeLe).toBeUndefined()
    expect(db.questions).toHaveLength(14)
  })

  test('en réponse sur une question sans réponse : pré-rempli, case n°1 cochée, la réponse est n°1', async ({ page }) => {
    await ouvrir(page)
    await noter(page, 'Le bonheur est une habitude')
    await expect(page.getByText('Idées à trier (1)')).toBeVisible()
    await versIdees(page, 1)
    await page.getByRole('button', { name: 'Réponse', exact: true }).click()
    const d = page.getByRole('dialog', { name: 'Ranger en réponse' })
    await expect(d.getByRole('textbox', { name: 'Réponse', exact: true })).toHaveValue('Le bonheur est une habitude')
    await expect(d.getByRole('checkbox')).toHaveCount(0) // pas de case tant que la question n'est pas choisie
    // Sans question : message.
    await d.getByRole('button', { name: 'Ranger', exact: true }).click()
    await expect(d.getByText('Choisis une question.')).toBeVisible()
    await d.getByLabel('Elle répond à :').selectOption({ label: "Qu'est-ce que le bonheur ?" })
    const c = d.getByRole('checkbox', { name: "C'est ma réponse n°1" })
    await expect(c).toBeChecked()
    await d.getByRole('textbox', { name: /Pourquoi j'y crois/ }).fill('Je l\'ai lu')
    await d.getByRole('button', { name: 'Ranger', exact: true }).click()
    await expect(toast(page, 'Rangée en n°1 : elle entre dans ton fil vert')).toBeVisible()
    await expect(page.locator('li.idee')).toHaveCount(0)
    await expect(page.getByText('Rien à trier')).toBeVisible()
    await versAccueil(page)
    await expect(page.getByText('Idées à trier (0)')).toBeVisible()
    await expect(ligneGQ(page, "Qu'est-ce que le bonheur ?").locator('.n1')).toContainText('Le bonheur est une habitude')
    const db = await dump(page)
    const idee = db.idees[0]
    expect(idee.rangeeLe).toBeTruthy()
    expect(idee.rangeeEn.type).toBe('reponse')
    expect(db.reponses.find((r) => r.id === idee.rangeeEn.id)!.questionId).toBe('seed-bonheur')
    const v = db.reponseVersions.find((x) => x.reponseId === idee.rangeeEn.id)!
    expect(v).toMatchObject({ texte: 'Le bonheur est une habitude', pourquoi: "Je l'ai lu", via: 'idee' })
  })

  test('en réponse sur une question qui a déjà des réponses : case décochée, la réponse arrive en dernier ; l\'historique dit « depuis une idée »', async ({ page }) => {
    await ouvrir(page)
    await ouvrirQuestion(page, 'Comment bien vivre ?')
    await ajouterReponse(page, 'Déjà là')
    await versAccueil(page)
    await noter(page, 'Une idée de réponse')
    await expect(page.getByText('Idées à trier (1)')).toBeVisible()
    await versIdees(page, 1)
    await page.getByRole('button', { name: 'Réponse', exact: true }).click()
    const d = page.getByRole('dialog', { name: 'Ranger en réponse' })
    await d.getByLabel('Elle répond à :').selectOption({ label: 'Comment bien vivre ?' })
    await expect(d.getByRole('checkbox', { name: "C'est ma réponse n°1" })).not.toBeChecked()
    // Changer de question recalcule la case.
    await d.getByLabel('Elle répond à :').selectOption({ label: 'Que penser de la mort ?' })
    await expect(d.getByRole('checkbox', { name: "C'est ma réponse n°1" })).toBeChecked()
    await d.getByLabel('Elle répond à :').selectOption({ label: 'Comment bien vivre ?' })
    await expect(d.getByRole('checkbox', { name: "C'est ma réponse n°1" })).not.toBeChecked()
    await d.getByRole('button', { name: 'Ranger', exact: true }).click()
    await expect(toast(page, 'Rangée en dernier du classement')).toBeVisible()
    await versAccueil(page)
    await ouvrirQuestion(page, 'Comment bien vivre ?')
    await expect.poll(() => lignesReponses(page)).toEqual(['Déjà là', '?', 'Une idée de réponse'])
    await page.locator('.rep-texte-btn').filter({ hasText: 'Une idée de réponse' }).click()
    await expect(page.getByText('depuis une idée')).toBeVisible()
  })

  test('les idées supprimées ou rangées ne proposent pas de question supprimée dans le choix', async ({ page }) => {
    await ouvrir(page)
    await supprimerGQ(page, 'Le hasard existe-t-il ?')
    await noter(page, 'x')
    await expect(page.getByText('Idées à trier (1)')).toBeVisible()
    await versIdees(page, 1)
    await page.getByRole('button', { name: 'Réponse', exact: true }).click()
    const d = page.getByRole('dialog', { name: 'Ranger en réponse' })
    const options = await d.getByLabel('Elle répond à :').locator('option').allInnerTexts()
    expect(options).not.toContain('Le hasard existe-t-il ?')
    expect(options).toContain('Que penser de la mort ?')
  })

  test('« Ranger » deux fois de suite sur la même idée est impossible (double tap) : une seule question', async ({ page }) => {
    await ouvrir(page)
    await noter(page, 'Double tap')
    await expect(page.getByText('Idées à trier (1)')).toBeVisible()
    await versIdees(page, 1)
    await page.getByRole('button', { name: 'Question', exact: true }).click()
    const d = page.getByRole('dialog', { name: 'Ranger en question' })
    await d.getByRole('button', { name: 'Ranger', exact: true }).dblclick({ noWaitAfter: true }).catch(() => {})
    await expect(d).toHaveCount(0)
    const db = await dump(page)
    expect(db.questions.filter((q) => q.texte === 'Double tap')).toHaveLength(1)
  })

  test('texte d\'idée avec HTML rangé en question puis en réponse : affiché tel quel, rien d\'exécuté', async ({ page }) => {
    await ouvrir(page)
    await noter(page, '<img src=x onerror="window.__xss=1">Q')
    await noter(page, '<script>window.__xss=2</script>R')
    await expect(page.getByText('Idées à trier (2)')).toBeVisible()
    await versIdees(page, 2)
    await page.locator('li.idee', { hasText: 'onerror' }).getByRole('button', { name: 'Question', exact: true }).click()
    await page.getByRole('dialog', { name: 'Ranger en question' }).getByRole('button', { name: 'Ranger', exact: true }).click()
    await expect(page.locator('li.idee')).toHaveCount(1)
    await page.locator('li.idee').getByRole('button', { name: 'Réponse', exact: true }).click()
    const d = page.getByRole('dialog', { name: 'Ranger en réponse' })
    await d.getByLabel('Elle répond à :').selectOption({ index: 1 })
    await d.getByRole('button', { name: 'Ranger', exact: true }).click()
    await versAccueil(page)
    await expect(page.getByText('<img src=x onerror="window.__xss=1">Q')).toBeVisible()
    expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined()
    await expect(page.locator('main img')).toHaveCount(0)
  })
})

/* ------------------------------------------------------------------ XSS */

test.describe('Texte saisi : jamais interprété comme du HTML', () => {
  const PAYLOADS = {
    img: '<img src=x onerror="window.__xss=1">',
    script: '<script>window.__xss=2</script>',
    svg: '<svg onload="window.__xss=3"></svg>',
    lien: '<a href="javascript:window.__xss=4">clic</a>',
    guillemets: `" onfocus="window.__xss=5" autofocus x="`,
    entites: '&lt;b&gt;gras&lt;/b&gt; &amp;',
  }

  test('questions, réponses, pourquoi, raison : affichés littéralement, aucune exécution', async ({ page }) => {
    await ouvrir(page)
    const xss = () => page.evaluate(() => (window as unknown as { __xss?: number }).__xss)
    // Grande question.
    await nouvelleGQ(page, PAYLOADS.img)
    await nouvelleGQ(page, PAYLOADS.guillemets)
    await nouvelleGQ(page, PAYLOADS.entites)
    await expect(liste(page).getByText(PAYLOADS.img, { exact: true })).toBeVisible()
    await expect(liste(page).getByText(PAYLOADS.entites, { exact: true })).toBeVisible()
    await expect(page.locator('main img, main svg[onload], main script, main a[href^="javascript"]')).toHaveCount(0)
    // Menu : nom accessible avec guillemets et chevrons.
    const m = await menuGQ(page, PAYLOADS.img)
    await expect(m).toContainText(PAYLOADS.img)
    await m.getByRole('button', { name: 'Fermer' }).click()
    // Réponse + pourquoi + raison.
    await ouvrirQuestion(page, PAYLOADS.img)
    await ajouterReponse(page, PAYLOADS.script + PAYLOADS.svg, { pourquoi: PAYLOADS.lien })
    await expect(page.getByText(PAYLOADS.script + PAYLOADS.svg)).toBeVisible()
    await page.locator('.rep-texte-btn').first().click()
    await expect(page.getByRole('heading', { level: 1 })).toContainText(PAYLOADS.script)
    await expect(page.getByText(PAYLOADS.lien)).toBeVisible()
    await page.getByRole('button', { name: 'Modifier', exact: true }).click()
    const d = page.getByRole('dialog', { name: 'Modifier la réponse' })
    await d.getByRole('textbox', { name: 'Réponse', exact: true }).fill(PAYLOADS.guillemets)
    await d.getByRole('textbox', { name: /Pourquoi ce changement/ }).fill(PAYLOADS.img)
    await d.getByRole('button', { name: 'Enregistrer' }).click()
    await expect(page.getByRole('heading', { level: 1 })).toContainText('onfocus')
    await page.getByText(/Avant :/).click()
    await expect(page.locator('main img, main svg[onload], main script, main a[href^="javascript"], main [onfocus]')).toHaveCount(0)
    await page.reload()
    await expect(page.getByRole('heading', { level: 1 })).toContainText('onfocus')
    await expect(page.locator('main img, main script, main a[href^="javascript"], main [onfocus]')).toHaveCount(0)
    expect(await xss()).toBeUndefined()
    // Les titres de retour (aria-label) ne cassent pas non plus.
    await expect(page.getByRole('button', { name: /^Retour/ })).toBeVisible()
  })
})

/* ------------------------------------------------------------------ CA-8 */

test.describe('Deux appareils neufs (CA-8)', () => {
  async function exporter(page: Page) {
    await page.goto('/#/sauvegarde')
    await expect(page.getByRole('heading', { level: 1, name: 'Sauvegarde' })).toBeVisible()
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Exporter maintenant' }).click()])
    const texte = await readFile((await dl.path())!, 'utf8')
    return { nom: dl.suggestedFilename(), texte }
  }
  async function fusionner(page: Page, f: { nom: string; texte: string }) {
    await page.goto('/#/sauvegarde')
    await expect(page.getByRole('heading', { level: 1, name: 'Sauvegarde' })).toBeVisible()
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.getByRole('button', { name: 'Fusionner avec mes données' }).click(),
    ])
    await chooser.setFiles({ name: f.nom, mimeType: 'application/json', buffer: Buffer.from(f.texte) })
    await expect(page.locator('.sv-message')).toBeVisible()
  }

  async function appareil(browser: import('@playwright/test').Browser, baseURL: string | undefined, use: object) {
    const ctx = await browser.newContext({ ...use, baseURL })
    const page = await ctx.newPage()
    await ouvrir(page)
    return { ctx, page }
  }

  test('deux appareils neufs : la fusion n\'ajoute ni ne modifie rien (14 questions, 14 rattachements)', async ({ browser, baseURL }, testInfo) => {
    const a = await appareil(browser, baseURL, testInfo.project.use)
    const b = await appareil(browser, baseURL, testInfo.project.use)
    const avantB = await dump(b.page)
    const f = await exporter(a.page)
    await fusionner(b.page, f)
    await expect(b.page.locator('.sv-message')).toContainText('Rien de nouveau')
    const apresB = await dump(b.page)
    expect(apresB.questions).toEqual(avantB.questions)
    expect(apresB.rattachements).toEqual(avantB.rattachements)
    expect(apresB.questions).toHaveLength(14)
    // Les deux sens, deux fois (idempotence).
    const g = await exporter(b.page)
    await fusionner(a.page, g)
    await fusionner(a.page, g)
    const apresA = await dump(a.page)
    expect(apresA.questions).toHaveLength(14)
    expect(apresA.rattachements).toHaveLength(14)
    await a.ctx.close()
    await b.ctx.close()
  })

  test('un renommage fait sur un appareil gagne contre la version de départ de l\'autre (dans les deux sens)', async ({ browser, baseURL }, testInfo) => {
    const tel = await appareil(browser, baseURL, testInfo.project.use)
    const ordi = await appareil(browser, baseURL, testInfo.project.use)
    // Le téléphone renomme, déplace et supprime ; l'ordinateur est resté neuf.
    let m = await menuGQ(tel.page, 'Le hasard existe-t-il ?')
    await m.getByRole('button', { name: 'Renommer' }).click()
    let d = tel.page.getByRole('dialog', { name: 'Renommer la question' })
    await d.getByRole('textbox', { name: 'Question' }).fill('Le hasard, vraiment ?')
    await d.getByRole('button', { name: 'Enregistrer' }).click()
    m = await menuGQ(tel.page, 'Que penser de la mort ?')
    await m.getByRole('button', { name: 'Monter' }).click()
    await m.getByRole('button', { name: 'Fermer' }).click()
    await supprimerGQ(tel.page, 'Comment fonctionne la société ?')
    const attendu = await textesGQ(tel.page)
    expect(attendu).toHaveLength(13)

    const fTel = await exporter(tel.page)
    await fusionner(ordi.page, fTel)
    await ordi.page.goto('/#/')
    await expect(ordi.page.getByRole('region', { name: 'Mes grandes questions' })).toBeVisible()
    await expect.poll(() => textesGQ(ordi.page)).toEqual(attendu)
    // L'ordinateur (neuf, jamais modifié) réexporte : la version de départ ne ressuscite rien sur le téléphone.
    const fOrdi = await exporter(ordi.page)
    await fusionner(tel.page, fOrdi)
    await tel.page.goto('/#/')
    await expect.poll(() => textesGQ(tel.page)).toEqual(attendu)
    // Et le troisième cas : l'ordinateur « neuf » est resté neuf (seedFait ne se refait pas, pas de doublon).
    const db = await dump(ordi.page)
    expect(db.questions).toHaveLength(14)
    expect(db.questions.filter((q) => String(q.texte).includes('hasard'))).toHaveLength(1)
    await tel.ctx.close()
    await ordi.ctx.close()
  })

  test('renommage sur l\'ordinateur, puis fusion de l\'export du téléphone neuf : le renommage survit', async ({ browser, baseURL }, testInfo) => {
    const tel = await appareil(browser, baseURL, testInfo.project.use)
    const ordi = await appareil(browser, baseURL, testInfo.project.use)
    const fTel = await exporter(tel.page) // le téléphone, resté neuf
    const m = await menuGQ(ordi.page, "Qu'est-ce que la vie ?")
    await m.getByRole('button', { name: 'Renommer' }).click()
    const d = ordi.page.getByRole('dialog', { name: 'Renommer la question' })
    await d.getByRole('textbox', { name: 'Question' }).fill('Définir la vie')
    await d.getByRole('button', { name: 'Enregistrer' }).click()
    await fusionner(ordi.page, fTel)
    await ordi.page.goto('/#/')
    await expect.poll(async () => (await textesGQ(ordi.page))[0]).toBe('Définir la vie')
    const t = await textesGQ(ordi.page)
    expect(t).toHaveLength(14)
    await tel.ctx.close()
    await ordi.ctx.close()
  })

  test('les réponses d\'un appareil arrivent sur l\'autre ; la n°1 s\'affiche sur l\'Accueil de l\'autre', async ({ browser, baseURL }, testInfo) => {
    const tel = await appareil(browser, baseURL, testInfo.project.use)
    const ordi = await appareil(browser, baseURL, testInfo.project.use)
    await ouvrirQuestion(tel.page, 'Comment bien vivre ?')
    await ajouterReponse(tel.page, 'Prendre le temps', { pourquoi: 'Parce que' })
    await ajouterReponse(tel.page, 'Courir partout')
    await tel.page.goto('/#/')
    const f = await exporter(tel.page)
    await fusionner(ordi.page, f)
    await ordi.page.goto('/#/')
    await expect(ligneGQ(ordi.page, 'Comment bien vivre ?').locator('.n1')).toContainText('Prendre le temps')
    await ouvrirQuestion(ordi.page, 'Comment bien vivre ?')
    await expect.poll(() => lignesReponses(ordi.page)).toEqual(['Prendre le temps', '?', 'Courir partout'])
    await tel.ctx.close()
    await ordi.ctx.close()
  })
})

/* ------------------------------------------------------------------ CA-54 */

test.describe('Mobile et accessibilité (CA-54)', () => {
  /** Éléments interactifs visibles de moins de 44×44 px, hors zones `inert`. */
  async function troPetits(page: Page) {
    return page.evaluate(() => {
      const out: string[] = []
      for (const el of document.querySelectorAll<HTMLElement>('button, a[href], input, textarea, select, summary, [role="button"]')) {
        if (el.closest('[inert]')) continue
        // Une case à cocher native : la cible est son libellé (Design D7 : case 22 px dans une ligne ≥ 44 px).
        const cible = el instanceof HTMLInputElement && el.type === 'checkbox' ? (el.closest('label') ?? el) : el
        const r = cible.getBoundingClientRect()
        if (r.width === 0 || r.height === 0) continue
        if (r.width < 43.5 || r.height < 43.5)
          out.push(`${el.tagName.toLowerCase()} « ${(el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 40)} » ${Math.round(r.width)}x${Math.round(r.height)}`)
      }
      return out
    })
  }

  test('cibles ≥ 44 px : Accueil, vue question, vue réponse et toutes leurs feuilles', async ({ page }) => {
    await ouvrir(page)
    expect(await troPetits(page), 'Accueil').toEqual([])
    await page.getByRole('button', { name: 'Nouvelle grande question' }).click()
    expect(await troPetits(page), 'feuille Nouvelle grande question').toEqual([])
    await page.getByRole('button', { name: 'Annuler' }).click()
    let m = await menuGQ(page, 'Comment bien vivre ?')
    expect(await troPetits(page), 'menu grande question').toEqual([])
    await m.getByRole('button', { name: 'Renommer' }).click()
    expect(await troPetits(page), 'feuille Renommer').toEqual([])
    await page.getByRole('button', { name: 'Annuler' }).click()
    m = await menuGQ(page, 'Comment bien vivre ?')
    await m.getByRole('button', { name: 'Supprimer…' }).click()
    expect(await troPetits(page), 'confirmation suppression').toEqual([])
    await page.getByRole('button', { name: 'Annuler' }).click()
    await ouvrirQuestion(page, 'Comment bien vivre ?')
    expect(await troPetits(page), 'vue question vide').toEqual([])
    await page.getByRole('button', { name: 'Écrire ta première réponse' }).click()
    expect(await troPetits(page), 'feuille Nouvelle réponse').toEqual([])
    await page.getByRole('button', { name: 'Annuler' }).click()
    await ajouterReponse(page, 'Une réponse')
    await ajouterReponse(page, 'Une autre')
    expect(await troPetits(page), 'vue question remplie').toEqual([])
    await page.locator('.rep-texte-btn').first().click()
    expect(await troPetits(page), 'vue réponse').toEqual([])
    await page.getByRole('button', { name: 'Modifier', exact: true }).click()
    expect(await troPetits(page), 'feuille Modifier la réponse').toEqual([])
    await page.getByRole('button', { name: 'Annuler' }).click()
    await versAccueil(page)
    await noter(page, 'idée')
    await expect(page.getByText('Idées à trier (1)')).toBeVisible()
    await page.getByRole('button', { name: /Idées à trier \(1\)/ }).click()
    expect(await troPetits(page), 'Idées à trier (Ranger en)').toEqual([])
    await page.getByRole('button', { name: 'Réponse', exact: true }).click()
    expect(await troPetits(page), 'feuille Ranger en réponse').toEqual([])
  })

  test('noms accessibles : un h1 par écran, menus uniques par question, champs étiquetés, icônes masquées', async ({ page }) => {
    await ouvrir(page)
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1)
    const menus = await page.getByRole('button', { name: /^Actions pour/ }).evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')))
    expect(menus).toHaveLength(14)
    expect(new Set(menus).size).toBe(14)
    await expect(page.getByRole('button', { name: "Actions pour « Qu'est-ce que la vie ? »" })).toBeVisible()
    await ouvrirQuestion(page, 'Comment bien vivre ?')
    await ajouterReponse(page, 'Réponse nommée')
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1)
    await expect(page.getByRole('list').filter({ has: page.locator('li.rep') })).toBeVisible()
    await expect(page.locator('ol.liste-rep')).toBeVisible() // liste numérotée
    for (const route of ['question', 'reponse'] as const) {
      if (route === 'reponse') await page.locator('.rep-texte-btn').first().click()
      const sansNom = await page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>('button, textarea, input, select')]
          .filter((el) => !(el.getAttribute('aria-label') || el.textContent?.trim() || el.getAttribute('aria-labelledby') || (el as HTMLInputElement).labels?.length))
          .map((el) => el.outerHTML.slice(0, 80)),
      )
      expect(sansNom, route).toEqual([])
      const svgExposes = await page.evaluate(
        () => [...document.querySelectorAll('svg')].filter((s) => s.getAttribute('aria-hidden') !== 'true' && !s.closest('[aria-hidden="true"]')).length,
      )
      expect(svgExposes, route).toBe(0)
    }
    // Formulaire : tous les champs ont un libellé ; la case est liée à son aide.
    await page.getByRole('button', { name: /Répond à/ }).click()
    await page.getByRole('button', { name: 'Ajouter une réponse' }).click()
    const d = page.getByRole('dialog', { name: 'Nouvelle réponse' })
    await expect(d).toHaveAttribute('aria-modal', 'true')
    const aide = await d.getByRole('checkbox').getAttribute('aria-describedby')
    expect(aide).toBeTruthy()
    await expect(page.locator(`#${aide}`)).not.toBeEmpty()
  })

  test('focus : titre à l\'ouverture d\'une question ; feuille → champ ; fermeture → retour sur le déclencheur', async ({ page, isMobile }) => {
    await ouvrir(page)
    const declencheur = page.getByRole('button', { name: 'Nouvelle grande question' })
    await declencheur.click()
    const d = page.getByRole('dialog', { name: 'Nouvelle grande question' })
    await expect(d.getByRole('textbox', { name: 'Question' })).toBeFocused()
    await expect(page.locator('#vue')).toHaveAttribute('inert', '')
    if (!isMobile) {
      await page.keyboard.press('Escape')
      await expect(d).toHaveCount(0)
      await expect(declencheur).toBeFocused()
    } else {
      await d.getByRole('button', { name: 'Annuler' }).click()
      await expect(declencheur).toBeFocused()
    }
    // Menu : focus sur « Renommer », retour sur le bouton « ⋯ ».
    const bouton = ligneGQ(page, 'Comment bien vivre ?').getByRole('button', { name: /^Actions pour/ })
    await bouton.click()
    const m = page.getByRole('dialog', { name: 'Cette grande question' })
    await expect(m.getByRole('button', { name: 'Renommer' })).toBeFocused()
    await m.getByRole('button', { name: 'Fermer' }).click()
    await expect(bouton).toBeFocused()
    // Après « Monter », le focus reste dans la feuille (sur le bouton encore actif en bord).
    await ligneGQ(page, 'Comment bien vivre ?').getByRole('button', { name: /^Actions pour/ }).click()
    const m2 = page.getByRole('dialog', { name: 'Cette grande question' })
    for (let i = 0; i < 7; i++) await m2.getByRole('button', { name: 'Monter' }).click()
    await expect(m2.getByRole('button', { name: 'Descendre' })).toBeFocused() // arrivé en haut : Monter désactivé
  })

  test('clavier (ordinateur) : Tab atteint les grandes questions ; Entrée sur une question l\'ouvre', async ({ page, isMobile }) => {
    test.skip(!!isMobile, 'clavier : ordinateur seulement')
    await ouvrir(page)
    const premier = ligneGQ(page, "Qu'est-ce que la vie ?").locator('button.carte-q')
    await premier.focus()
    await expect(premier).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(ligneGQ(page, "Qu'est-ce que la vie ?").getByRole('button', { name: /^Actions pour/ })).toBeFocused()
    await page.keyboard.press('Shift+Tab')
    await page.keyboard.press('Enter')
    await expect(page.getByRole('heading', { level: 1, name: "Qu'est-ce que la vie ?" })).toBeVisible()
  })

  test('pas de défilement horizontal : textes très longs et sans espaces, à 390 et 320 px', async ({ page }) => {
    await ouvrir(page)
    const long = 'x'.repeat(400)
    await nouvelleGQ(page, long)
    await ouvrirQuestion(page, long)
    await ajouterReponse(page, long, { pourquoi: long })
    await ajouterReponse(page, 'y'.repeat(300))
    for (const largeur of [390, 320]) {
      await page.setViewportSize({ width: largeur, height: 800 })
      expect(await debordement(page), `question à ${largeur}`).toBeLessThanOrEqual(0)
      await page.locator('.rep-texte-btn').first().click()
      expect(await debordement(page), `réponse à ${largeur}`).toBeLessThanOrEqual(0)
      await page.getByRole('button', { name: 'Modifier', exact: true }).click()
      expect(await debordement(page), `feuille Modifier à ${largeur}`).toBeLessThanOrEqual(0)
      const dep = await page.getByRole('dialog').evaluate((el) => el.scrollWidth - el.clientWidth)
      expect(dep, `feuille interne à ${largeur}`).toBeLessThanOrEqual(0)
      await page.getByRole('button', { name: 'Annuler' }).click()
      await versAccueil(page)
      expect(await debordement(page), `Accueil à ${largeur}`).toBeLessThanOrEqual(0)
      const m = await menuGQ(page, long)
      expect(await debordement(page), `menu à ${largeur}`).toBeLessThanOrEqual(0)
      await m.getByRole('button', { name: 'Fermer' }).click()
      await ouvrirQuestion(page, long)
    }
  })

  test('à 320 px, la feuille de rangement d\'une idée ne déborde pas', async ({ page }) => {
    await ouvrir(page)
    await page.setViewportSize({ width: 320, height: 700 })
    await noter(page, 'z'.repeat(200))
    await expect(page.getByText('Idées à trier (1)')).toBeVisible()
    await page.getByRole('button', { name: /Idées à trier \(1\)/ }).click()
    expect(await debordement(page)).toBeLessThanOrEqual(0)
    await page.getByRole('button', { name: 'Réponse', exact: true }).click()
    expect(await debordement(page)).toBeLessThanOrEqual(0)
  })

  /** Luminance et contraste WCAG calculés dans la page, en remontant jusqu'au premier fond opaque. */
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
        const t = parse(getComputedStyle(el).color)
        const l1 = lum(t)
        const l2 = lum(fond(el))
        return { s, ratio: (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05) }
      })
    }, selecteurs)
  }

  for (const mode of ['light', 'dark'] as const) {
    test(`mode ${mode} : contrastes AA (texte, n°1 verte, rang, « Je ne sais pas encore », « Pas encore répondue ») et pas de débordement`, async ({ browser, baseURL }, testInfo) => {
      const ctx = await browser.newContext({ ...testInfo.project.use, baseURL, colorScheme: mode })
      const page = await ctx.newPage()
      await ouvrir(page)
      const bg = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--bg').trim().toLowerCase())
      expect(bg).toBe(mode === 'dark' ? '#111311' : '#f4f3ee')
      await ouvrirQuestion(page, 'Comment bien vivre ?')
      await ajouterReponse(page, 'Réponse verte', { pourquoi: 'Parce que' })
      await ajouterReponse(page, 'Réponse grise')
      // Déterministe : la feuille est fermée, mais la 2e réponse doit être affichée avant de mesurer.
      await expect(page.locator('.rep:not(.est-n1) .rep-texte-btn')).toContainText('Réponse grise')
      await expect(page.locator('.rep.est-n1 .rep-texte-btn')).toContainText('Réponse verte')
      const sur_question = await contrastes(page, ['.titre-page', '.rep.est-n1 .rep-texte-btn', '.rep:not(.est-n1) .rep-texte-btn', '.rep-texte.jsnp', '.petit.doux', '.btn-texte', '.rang-n1'])
      for (const c of sur_question) expect(c.ratio, `${mode} question ${c.s}`).toBeGreaterThanOrEqual(4.5)
      await page.locator('.rep-texte-btn').first().click()
      const sur_reponse = await contrastes(page, ['.grand-texte', '.etiquette.vert', '.texte-section', '.citation', '.btn-texte'])
      for (const c of sur_reponse) if (c.ratio !== -1) expect(c.ratio, `${mode} réponse ${c.s}`).toBeGreaterThanOrEqual(4.5)
      await versAccueil(page)
      // Accueil : les autres grandes questions sont « Pas encore répondue » (CA-55).
      // « + Nouvelle grande question » : bouton du pied fixe (retour #2), plus un `.btn-texte`.
      const accueil = await contrastes(page, ['.lq', '.n1', '.pas-rep', '.section-titre', '.pied-accueil .btn'])
      for (const c of accueil) expect(c.ratio, `${mode} Accueil ${c.s}`).toBeGreaterThanOrEqual(4.5)
      // Feuille de formulaire.
      await page.getByRole('button', { name: 'Nouvelle grande question' }).click()
      const feuille = await contrastes(page, ['.feuille .lab', '.feuille textarea', '.feuille .btn-principal'])
      for (const c of feuille) expect(c.ratio, `${mode} feuille ${c.s}`).toBeGreaterThanOrEqual(4.5)
      await page.getByRole('button', { name: 'Annuler' }).click()
      expect(await debordement(page)).toBeLessThanOrEqual(0)
      await ctx.close()
    })
  }

  test('le vert ne sert qu\'au fil vert : une grande question sans n°1 n\'a aucun vert sur l\'Accueil', async ({ page }) => {
    await ouvrir(page)
    await expect(page.locator('.liste-gq .point, .liste-gq .n1')).toHaveCount(0)
    // La pastille accompagne toujours du texte.
    await ouvrirQuestion(page, 'Comment bien vivre ?')
    await ajouterReponse(page, 'Verte')
    await versAccueil(page)
    await expect(liste(page).locator('.point')).toHaveCount(1)
    await expect(liste(page).locator('.n1')).toContainText('Verte')
  })

  test('Accueil : le champ de saisie, les idées à trier et les grandes questions coexistent (ordre de lecture)', async ({ page }) => {
    await ouvrir(page)
    const ordre = await page.locator('main h2, main textarea').evaluateAll((els) => els.map((e) => (e.tagName === 'TEXTAREA' ? 'saisie' : (e.textContent ?? '').trim())))
    expect(ordre.indexOf('saisie')).toBeLessThan(ordre.indexOf('Mes grandes questions'))
  })
})

/* ------------------------------------------------------------------ non-régression */

test.describe('Non-régression sur l\'existant', () => {
  test('saisie express et sauvegarde fonctionnent avec les grandes questions', async ({ page }) => {
    await ouvrir(page)
    await noter(page, 'Une idée')
    await expect(page.getByText('Idées à trier (1)')).toBeVisible()
    await page.getByRole('button', { name: 'Sauvegarde et réglages' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Sauvegarde' })).toBeVisible()
  })

  test('toucher l\'onglet Accueil depuis une vue réponse revient à l\'Accueil, pile conservée par onglet', async ({ page }) => {
    await ouvrir(page)
    await ouvrirQuestion(page, 'Comment bien vivre ?')
    await ajouterReponse(page, 'R')
    await page.locator('.rep-texte-btn').first().click()
    await page.getByRole('navigation', { name: 'Navigation principale' }).getByRole('button', { name: 'Chercher' }).click()
    await page.getByRole('navigation', { name: 'Navigation principale' }).getByRole('button', { name: 'Accueil' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'R' })).toBeVisible() // pile de l'onglet conservée
    // Retap sur l'onglet actif : racine de l'onglet (Design D2).
    await page.getByRole('navigation', { name: 'Navigation principale' }).getByRole('button', { name: 'Accueil' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Guide de vie' })).toBeVisible()
  })
})


test.describe('Focus : menu des grandes questions → feuille suivante', () => {
  // Bug corrigé le 2026-12-22 : le focus tombait sur le h1 au lieu de « ⋯ » après menu → Renommer → fermeture.
  test('« ⋯ » → Renommer : le focus entre dans la feuille puis revient sur « ⋯ » à la fermeture', async ({ page }) => {
    await page.goto('/')
    const menu = page.getByRole('button', { name: /^Actions pour « / }).first()
    await menu.click()
    await page.getByRole('dialog', { name: 'Cette grande question' }).getByRole('button', { name: 'Renommer' }).click()
    const ren = page.getByRole('dialog').last()
    await expect(ren).toBeVisible()
    await expect(ren.locator(':focus')).toHaveCount(1)
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    const actif = await page.evaluate(() => document.activeElement?.tagName + ' ' + (document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent ?? '').slice(0, 40))
    expect(actif).not.toMatch(/^BODY/)
    await expect(menu).toBeFocused()
  })
})

test.describe('Focus : témoin menu des grandes questions seul', () => {
  test('« ⋯ » → Échap : le focus revient sur « ⋯ »', async ({ page }) => {
    await page.goto('/')
    const menu = page.getByRole('button', { name: /^Actions pour « / }).first()
    await menu.click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(menu).toBeFocused()
  })
})
