import { readFile } from 'node:fs/promises'
import { expect, test, type BrowserContext, type Page } from '@playwright/test'

/**
 * Testeur, F5 P1 : compléments d'acceptation de « Ma situation » (CA-86 à CA-90) en plus de `situation.spec.ts` :
 * seuils exacts (899/900/1 000/1 001), retrait sans effacer avant « Enregistrer », texte identique = rien d'écrit,
 * bandeau de sauvegarde (CA-11), absence dans les sous-questions / vue Tag / sélecteurs, texte réellement copié avec
 * et sans situation, « Copié ✓ », fusion dans les deux sens (renommage d'un côté + situation de l'autre, retrait).
 * Textes inventés ; « SECRET-123 » prouve l'absence ailleurs.
 */

const SECRET = 'SECRET-123'
const T = '2026-12-10T10:00:00.000Z'

const ajouter = (page: Page) => page.getByRole('button', { name: 'Ajouter ma situation' })
const modifier = (page: Page) => page.getByRole('button', { name: 'Modifier ma situation' })
const feuille = (page: Page) => page.getByRole('dialog', { name: 'Ma situation' })
const champ = (page: Page) => feuille(page).getByRole('textbox')
const bloc = (page: Page) => page.locator('main .ma-situation')
const toast = (page: Page) => page.locator('.toast')
const compteur = (page: Page) => feuille(page).locator('p[aria-hidden="true"]')

async function ouvrirQuestion(page: Page, id = 'seed-vie') {
  await page.goto(`/#/q/${id}`)
  await expect(page.locator('#titre-ecran')).toBeVisible()
}

async function ecrireSituation(page: Page, texte: string) {
  // L'un des deux boutons doit être rendu avant de choisir (sinon `count()` lu trop tôt vaut 0 : course sous CPU bridé).
  await expect(ajouter(page).or(modifier(page)).first()).toBeVisible()
  await ((await ajouter(page).count()) ? ajouter(page) : modifier(page)).click()
  await expect(champ(page)).toBeFocused()
  await champ(page).fill(texte)
  await feuille(page).getByRole('button', { name: 'Enregistrer' }).click()
  await expect(feuille(page)).toHaveCount(0)
}

async function lire(page: Page, store: string, cle: string): Promise<any> {
  return page.evaluate(
    ([s, k]) =>
      new Promise((ok, ko) => {
        const r = indexedDB.open('guide-de-vie')
        r.onerror = () => ko(r.error)
        r.onsuccess = () => {
          const g = r.result.transaction(s).objectStore(s).get(k)
          g.onsuccess = () => {
            r.result.close()
            ok(g.result)
          }
        }
      }),
    [store, cle],
  )
}
const question = (page: Page, id = 'seed-vie') => lire(page, 'questions', id)
const modifs = async (page: Page) => (await lire(page, 'meta', 'modifsDepuisSauvegarde'))?.valeur ?? 0

async function ecrireFiches(page: Page, f: Record<string, Array<Record<string, unknown>>>) {
  await page.evaluate(
    (fiches) =>
      new Promise<void>((ok, ko) => {
        const r = indexedDB.open('guide-de-vie')
        r.onerror = () => ko(r.error)
        r.onsuccess = () => {
          const noms = Object.keys(fiches).filter((n) => fiches[n].length)
          const t = r.result.transaction(noms, 'readwrite')
          for (const n of noms) for (const x of fiches[n]) t.objectStore(n).put(x)
          t.oncomplete = () => {
            r.result.close()
            ok()
          }
          t.onerror = () => ko(t.error)
        }
      }),
    f,
  )
}

async function sansPartage(ctx: BrowserContext) {
  await ctx.addInitScript(() => {
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true })
    Object.defineProperty(navigator, 'canShare', { value: undefined, configurable: true })
  })
}

async function exporter(page: Page) {
  await page.goto('/#/sauvegarde')
  await expect(page.getByRole('heading', { level: 1, name: 'Sauvegarde' })).toBeVisible()
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Exporter maintenant' }).click()])
  return { name: dl.suggestedFilename(), mimeType: 'application/json', buffer: await readFile((await dl.path())!) }
}

async function importer(page: Page, f: { name: string; mimeType: string; buffer: Buffer }) {
  await page.goto('/#/sauvegarde')
  await expect(page.getByRole('heading', { level: 1, name: 'Sauvegarde' })).toBeVisible()
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Fusionner avec mes données' }).click()])
  await chooser.setFiles(f)
  await expect(page.locator('.sv-message')).toBeVisible()
}

async function renommer(page: Page, titre: string) {
  await page.getByRole('button', { name: 'Actions pour cette question' }).click()
  await page.getByRole('button', { name: 'Renommer' }).click()
  const f = page.getByRole('dialog', { name: 'Renommer la question' })
  await f.getByRole('textbox').fill(titre)
  await f.getByRole('button', { name: 'Enregistrer' }).click()
  await expect(page.locator('#titre-ecran')).toHaveText(titre)
}

/** Deux appareils (contextes séparés, chacun avec son seed). */
async function deuxAppareils(browser: import('@playwright/test').Browser, page: Page, context: BrowserContext) {
  await sansPartage(context)
  const ctx2 = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  await sansPartage(ctx2)
  const ordi = await ctx2.newPage()
  await ouvrirQuestion(page)
  await ouvrirQuestion(ordi)
  return { ordi, ctx2 }
}

async function simulerPresse(page: Page) {
  await page.addInitScript(() => {
    const w = window as any
    w.__copies = []
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: (t: string) => {
          w.__copies.push(t)
          return Promise.resolve()
        },
      },
    })
  })
}

/* ------------------------------------------------------------------ tests */

test.describe('Feuille « Ma situation » : seuils et retrait (CA-86)', () => {
  test('seuils exacts : pas de compteur à 899, compteur à 900, 1 000 accepté, 1 001 refusé', async ({ page }) => {
    await ouvrirQuestion(page)
    await ajouter(page).click()
    await champ(page).fill('a'.repeat(899))
    await expect(compteur(page)).toHaveCount(0)
    await champ(page).fill('a'.repeat(900))
    await expect(compteur(page)).toHaveText(/^900\s\/\s1\s000$/)
    await champ(page).fill('a'.repeat(1001))
    await feuille(page).getByRole('button', { name: 'Enregistrer' }).click()
    await expect(feuille(page).getByText(/^1\s000 caractères au plus \(1\s001\)\.$/)).toBeVisible()
    expect((await question(page)).contexte).toBeUndefined()
    // Une frappe corrige : l'erreur disparaît ; 1 000 exactement passe.
    await champ(page).fill('a'.repeat(1000))
    await expect(feuille(page).getByText(/caractères au plus/)).toHaveCount(0)
    await feuille(page).getByRole('button', { name: 'Enregistrer' }).click()
    await expect(toast(page)).toHaveText('Situation enregistrée')
    expect((await question(page)).contexte).toHaveLength(1000)
  })

  test('« Retirer ma situation » n’efface rien avant « Enregistrer » ; Annuler la garde ; texte seulement blanc = retrait', async ({ page }) => {
    await ouvrirQuestion(page)
    await ecrireSituation(page, 'Situation inventée à garder')
    await modifier(page).click()
    await feuille(page).getByRole('button', { name: 'Retirer ma situation' }).click()
    await expect(champ(page)).toHaveValue('')
    expect((await question(page)).contexte).toBe('Situation inventée à garder')
    await expect(bloc(page)).toContainText('Situation inventée à garder') // derrière la feuille
    await feuille(page).getByRole('button', { name: 'Annuler' }).click()
    await expect(feuille(page)).toHaveCount(0)
    expect((await question(page)).contexte).toBe('Situation inventée à garder')
    await expect(bloc(page)).toContainText('Situation inventée à garder')
    await expect(toast(page)).not.toHaveText('Situation retirée')

    // Que des espaces et retours à la ligne : retrait.
    await modifier(page).click()
    await champ(page).fill('   \n  \n ')
    await feuille(page).getByRole('button', { name: 'Enregistrer' }).click()
    await expect(toast(page)).toHaveText('Situation retirée')
    expect((await question(page)).contexte).toBe('')
    await expect(ajouter(page)).toBeVisible()
  })

  test('texte identique ou retrait d’une situation absente : rien d’écrit, pas de toast, bandeau de sauvegarde inchangé', async ({ page }) => {
    await ouvrirQuestion(page)
    await ecrireSituation(page, 'Une situation')
    const avant = await question(page)
    const n = await modifs(page)
    expect(n).toBeGreaterThan(0) // CA-11 : la modification compte
    await expect(toast(page)).toBeVisible()
    await page.waitForTimeout(100)
    // Identique, à des espaces de bord près.
    await modifier(page).click()
    await champ(page).fill('  Une situation  ')
    await feuille(page).getByRole('button', { name: 'Enregistrer' }).click()
    await expect(feuille(page)).toHaveCount(0)
    expect(await question(page)).toEqual(avant)
    expect(await modifs(page)).toBe(n)
    // Retrait d'une situation déjà absente (question jamais renseignée).
    await ouvrirQuestion(page, 'seed-hasard')
    await ajouter(page).click()
    await champ(page).fill('   ')
    await feuille(page).getByRole('button', { name: 'Enregistrer' }).click()
    await expect(feuille(page)).toHaveCount(0)
    expect((await question(page, 'seed-hasard')).contexte).toBeUndefined()
    expect(await modifs(page)).toBe(n)
  })

  test('une situation ne change ni le titre ni modifieLe ; elle compte pour le bandeau (CA-11)', async ({ page }) => {
    await ouvrirQuestion(page)
    const avant = await question(page)
    const n = await modifs(page)
    await ecrireSituation(page, 'Situation inventée')
    const apres = await question(page)
    expect(apres.texte).toBe(avant.texte)
    expect(apres.modifieLe).toBe(avant.modifieLe)
    expect(apres.contexteLe).toBeTruthy()
    expect(await modifs(page)).toBe(n + 1)
  })
})

test.describe('Situation absente des autres écrans (CA-87)', () => {
  test('sous-question, vue Tag, liste des tags, Idées, Chercher, sélecteurs : jamais le texte', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByRole('region', { name: 'Mes grandes questions' })).toBeVisible()
    await ecrireFiches(page, {
      reponses: [{ id: 'r-v1', questionId: 'seed-vie', creeLe: T, modifieLe: T }],
      reponseVersions: [{ id: 'v-r-v1', reponseId: 'r-v1', texte: 'La vie est chimie', pourquoi: '', creeLe: T }],
      classementVersions: [{ id: 'c-vie', questionId: 'seed-vie', ordre: ['r-v1', '?'], ecartees: [], creeLe: '2026-12-10T10:00:01.000Z' }],
      questions: [{ id: 'sq1', texte: 'Sous-question inventée', contexte: `${SECRET} sous-question`, contexteLe: T, creeLe: T, modifieLe: T }],
      rattachements: [{ id: 'r-v1>sq1', questionId: 'sq1', parentId: 'r-v1', ordre: 0, creeLe: T, modifieLe: T }],
      tags: [{ id: 'tg1', nom: 'Pardon', cle: 'pardon', creeLe: T, modifieLe: T }],
      questionTags: [{ id: 'tg1>sq1', tagId: 'tg1', questionId: 'sq1', creeLe: T, modifieLe: T }],
    })
    await page.reload()
    await ouvrirQuestion(page)
    await expect(page.locator('main')).toContainText('Sous-question inventée')
    await expect(page.locator('body')).not.toContainText(SECRET)
    // Écran de la sous-question : le texte y est (et seulement là).
    await ouvrirQuestion(page, 'sq1')
    await expect(bloc(page)).toContainText(SECRET)
    for (const route of ['/tags', '/tags/tg1', '/idees', '/pas-repondues', '/q/seed-vie/historique', '/q/sq1/historique', '/filvert']) {
      await page.goto(`/#${route}`)
      await expect(page.locator('main')).toBeVisible()
      await expect(page.locator('#titre-ecran')).toBeVisible()
      await expect(page.locator('body')).not.toContainText(SECRET)
    }
    await page.goto('/#/tags/tg1')
    await expect(page.locator('main')).toContainText('Sous-question inventée')
    // Chercher : ni par le texte de la situation, ni par un mot qui n'y figure qu'elle.
    await page.goto('/#/chercher')
    await page.getByRole('searchbox').fill('sous-question')
    await expect(page.locator('main')).toContainText('Sous-question inventée')
    await expect(page.locator('body')).not.toContainText(SECRET)
    await page.getByRole('searchbox').fill(SECRET)
    await expect(page.getByText(/Rien trouvé pour/)).toBeVisible()
    // Sélecteur « Ranger aussi sous… » depuis une autre question.
    await ouvrirQuestion(page, 'seed-hasard')
    await page.getByRole('button', { name: 'Actions pour cette question' }).click()
    await page.getByRole('button', { name: /Ranger aussi sous/ }).click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await expect(page.locator('body')).not.toContainText(SECRET)
  })
})

test.describe('Texte réellement copié (CA-88)', () => {
  test('« Copier le texte » : avec la situation (activée par défaut), puis sans ; « Copié ✓ » suit la situation incluse', async ({ page }) => {
    await simulerPresse(page)
    await ouvrirQuestion(page)
    // Sans situation : pas de carte.
    await page.getByRole('button', { name: 'Approfondir' }).click()
    await expect(page.getByRole('switch', { name: 'Inclure ma situation' })).toHaveCount(0)
    await ouvrirQuestion(page)
    await ecrireSituation(page, `Situation « inventée »\nligne 2`)
    await page.getByRole('button', { name: 'Approfondir' }).click()
    const sw = page.getByRole('switch', { name: 'Inclure ma situation' })
    await expect(sw).toBeChecked()
    await page.getByRole('button', { name: 'Copier le texte' }).click()
    await expect(page.getByRole('button', { name: /Copié/ })).toBeVisible()
    const copies = () => page.evaluate(() => (window as any).__copies as string[])
    const c1 = (await copies()).at(-1)!
    expect(c1.replace(/[  ]/g, ' ')).toContain('Ma situation : « Situation « inventée » ligne 2 »')
    expect(c1).toContain("Qu'est-ce que la vie ?")
    // Cocher/décocher une AUTRE option ne remet pas « Copié ✓ » à zéro (écart voulu), basculer la situation, si.
    await sw.click()
    await expect(page.getByRole('button', { name: 'Copier le texte' })).toBeVisible()
    await page.getByRole('button', { name: 'Copier le texte' }).click()
    const c2 = (await copies()).at(-1)!
    expect(c2).not.toContain('Ma situation')
    expect(c2).not.toContain('inventée')
    expect(c2.length).toBeLessThan(c1.length)
    // La différence entre les deux textes est la seule ligne de situation (+ la mention dans la note du bas).
    const ligne = c1.split('\n').filter((l) => !c2.split('\n').includes(l))
    expect(ligne.some((l) => l.startsWith('Ma situation'))).toBe(true)
  })

  test('interrupteur éteint, puis situation retirée depuis Approfondir : la carte disparaît et le texte reste sans situation', async ({ page }) => {
    await simulerPresse(page)
    await ouvrirQuestion(page)
    await ecrireSituation(page, 'À retirer')
    await page.getByRole('button', { name: 'Approfondir' }).click()
    await page.getByRole('button', { name: 'Modifier ma situation' }).click()
    await feuille(page).getByRole('button', { name: 'Retirer ma situation' }).click()
    await feuille(page).getByRole('button', { name: 'Enregistrer' }).click()
    await expect(feuille(page)).toHaveCount(0)
    await expect(page.getByRole('switch', { name: 'Inclure ma situation' })).toHaveCount(0)
    await page.getByRole('button', { name: 'Voir le texte qui sera copié' }).click()
    await expect(page.locator('pre.prompt')).not.toContainText('Ma situation')
  })

  test('Approfondir sur une réponse : situation de SA question incluse', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByRole('region', { name: 'Mes grandes questions' })).toBeVisible()
    await ecrireFiches(page, {
      reponses: [{ id: 'r-v1', questionId: 'seed-vie', creeLe: T, modifieLe: T }],
      reponseVersions: [{ id: 'v-r-v1', reponseId: 'r-v1', texte: 'La vie est chimie', pourquoi: '', creeLe: T }],
      classementVersions: [{ id: 'c-vie', questionId: 'seed-vie', ordre: ['r-v1', '?'], ecartees: [], creeLe: '2026-12-10T10:00:01.000Z' }],
      questions: [{ id: 'seed-vie', texte: "Qu'est-ce que la vie ?", contexte: 'Ma situation de réponse', contexteLe: T, creeLe: T, modifieLe: T }],
    })
    await page.reload()
    await page.goto('/#/r/r-v1')
    await expect(page.locator('#titre-ecran')).toBeVisible()
    await page.getByRole('button', { name: 'Approfondir', exact: true }).click()
    await expect(page.getByRole('switch', { name: 'Inclure ma situation' })).toBeChecked()
    await page.getByRole('button', { name: 'Voir le texte qui sera copié' }).click()
    await expect(page.locator('pre.prompt')).toContainText('Ma situation : « Ma situation de réponse »')
  })
})

test.describe('Fusion entre appareils dans les deux sens (CA-89)', () => {
  test('inverse : question renommée sur le téléphone, situation écrite ensuite sur l’ordinateur', async ({ browser, page, context }) => {
    const { ordi, ctx2 } = await deuxAppareils(browser, page, context)
    try {
      await renommer(page, 'Vie renommée sur le tel')
      await ecrireSituation(ordi, 'Situation écrite sur l’ordi')
      const duTel = await exporter(page)
      const deLOrdi = await exporter(ordi)
      await importer(page, deLOrdi)
      await importer(ordi, duTel)
      for (const p of [page, ordi]) {
        await ouvrirQuestion(p)
        await expect(p.locator('#titre-ecran')).toHaveText('Vie renommée sur le tel')
        await expect(bloc(p)).toContainText('Situation écrite sur l’ordi')
      }
      // Idempotent : réimporter ne change plus rien.
      const avant = await question(page)
      await importer(page, deLOrdi)
      await expect(page.locator('.sv-message')).toContainText('Rien de nouveau')
      expect(await question(page)).toEqual(avant)
    } finally {
      await ctx2.close()
    }
  })

  test('retrait : une situation retirée sur un appareil reste retirée si c’est son changement le plus récent', async ({ browser, page, context }) => {
    const { ordi, ctx2 } = await deuxAppareils(browser, page, context)
    try {
      await ecrireSituation(page, 'Situation à retirer plus tard')
      await importer(ordi, await exporter(page))
      await ouvrirQuestion(ordi)
      await expect(bloc(ordi)).toContainText('Situation à retirer plus tard')
      // Retrait sur l'ordinateur (après), question renommée sur le téléphone entre-temps (modifieLe plus récent que le retrait ? non : avant).
      await ouvrirQuestion(page)
      await renommer(page, 'Vie renommée tel')
      await ordi.getByRole('button', { name: 'Modifier ma situation' }).click()
      await ordi.getByRole('dialog', { name: 'Ma situation' }).getByRole('button', { name: 'Retirer ma situation' }).click()
      await ordi.getByRole('dialog', { name: 'Ma situation' }).getByRole('button', { name: 'Enregistrer' }).click()
      await expect(ordi.getByRole('button', { name: 'Ajouter ma situation' })).toBeVisible()
      const deLOrdi = await exporter(ordi)
      const duTel = await exporter(page)
      await importer(page, deLOrdi)
      await ouvrirQuestion(page)
      await expect(page.locator('#titre-ecran')).toHaveText('Vie renommée tel')
      await expect(bloc(page)).toHaveCount(0) // retrait propagé, titre gardé
      await importer(ordi, duTel)
      await ouvrirQuestion(ordi)
      await expect(ordi.locator('#titre-ecran')).toHaveText('Vie renommée tel')
      await expect(bloc(ordi)).toHaveCount(0) // le retrait ne ressuscite pas
      // Une nouvelle situation encore plus récente l'emporte sur le retrait.
      await ecrireSituation(page, 'Situation revenue')
      await importer(ordi, await exporter(page))
      await ouvrirQuestion(ordi)
      await expect(bloc(ordi)).toContainText('Situation revenue')
    } finally {
      await ctx2.close()
    }
  })

  test('situation modifiée des deux côtés : la plus récente gagne, même résultat dans les deux sens', async ({ browser, page, context }) => {
    const { ordi, ctx2 } = await deuxAppareils(browser, page, context)
    try {
      await ecrireSituation(page, 'Version du téléphone')
      await ecrireSituation(ordi, 'Version de l’ordinateur (plus récente)')
      const duTel = await exporter(page)
      const deLOrdi = await exporter(ordi)
      await importer(page, deLOrdi)
      await importer(ordi, duTel)
      expect((await question(page)).contexte).toBe('Version de l’ordinateur (plus récente)')
      expect((await question(ordi)).contexte).toBe('Version de l’ordinateur (plus récente)')
    } finally {
      await ctx2.close()
    }
  })
})

test.describe('Formats d’export (CA-90)', () => {
  test('export format 3 : situations dans le fichier, schemaVersion 3, aucune donnée annexe cassée', async ({ page, context }) => {
    await sansPartage(context)
    await ouvrirQuestion(page)
    await ecrireSituation(page, 'Dans le fichier')
    const f = JSON.parse((await exporter(page)).buffer.toString('utf8'))
    expect(f.schemaVersion).toBe(3)
    expect(f.app).toBe('guide-de-vie')
    expect(f.donnees.questions.find((q: any) => q.id === 'seed-vie')).toMatchObject({ contexte: 'Dans le fichier' })
    expect(f.donnees.questions.find((q: any) => q.id === 'seed-vie').contexteLe).toBeTruthy()
  })

  test('fichier format 2 (ancienne appli) : fusion acceptée, situations locales intactes, nouvelles questions importées', async ({ page, context }) => {
    await sansPartage(context)
    await ouvrirQuestion(page)
    const f = await exporter(page)
    const base = JSON.parse(f.buffer.toString('utf8'))
    const q = base.donnees.questions.find((x: any) => x.id === 'seed-vie')
    // Fichier « ancien » : format 2, la question n'a jamais eu de situation, une question en plus.
    delete q.contexte
    delete q.contexteLe
    base.donnees.questions.push({ id: 'nouvelle-q2', texte: 'Question venue du format 2', creeLe: T, modifieLe: T })
    base.schemaVersion = 2
    await ouvrirQuestion(page)
    await ecrireSituation(page, 'Situation locale à garder')
    await importer(page, { ...f, buffer: Buffer.from(JSON.stringify(base)) })
    await expect(page.getByRole('alert')).toHaveCount(0)
    expect((await question(page)).contexte).toBe('Situation locale à garder')
    expect(await question(page, 'nouvelle-q2')).toMatchObject({ texte: 'Question venue du format 2' })
  })

  test('format 3 mal formé (situation trop longue ou de mauvais type) : refusé, rien n’est modifié', async ({ page, context }) => {
    await sansPartage(context)
    await ouvrirQuestion(page)
    const f = await exporter(page)
    for (const mauvais of ['a'.repeat(1001), 42]) {
      const base = JSON.parse(f.buffer.toString('utf8'))
      base.donnees.questions.find((x: any) => x.id === 'seed-vie').contexte = mauvais
      base.donnees.questions.find((x: any) => x.id === 'seed-vie').contexteLe = '2999-01-01T00:00:00.000Z'
      await page.goto('/#/sauvegarde')
      const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Fusionner avec mes données' }).click()])
      await chooser.setFiles({ ...f, buffer: Buffer.from(JSON.stringify(base)) })
      await expect(page.getByRole('alert')).toBeVisible()
      expect((await question(page)).contexte).toBeUndefined()
    }
  })
})
