import { expect, test, type Locator, type Page } from '@playwright/test'

/**
 * Tests d'acceptation (testeur) des retours #2 et #4 :
 * - CA-84 : « + Nouvelle grande question » fixe au-dessus des onglets (390 et 320 px, longue liste).
 * - CA-85 : « Tout accepter » par type à l'étape 3/3 d'Approfondir.
 */

type Fiches = Record<string, Array<Record<string, unknown>>>
type Dump = Record<string, Array<Record<string, any>>>

const T = '2026-12-10T10:00:00.000Z'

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

const arbreSeul = async (page: Page): Promise<Dump> => {
  const { sessions: _s, meta: _m, ...reste } = await dump(page)
  return reste
}

async function premierDemarrage(page: Page, f: Fiches = {}) {
  await page.goto('/')
  await expect(page.getByRole('region', { name: 'Mes grandes questions' })).toBeVisible()
  if (Object.keys(f).length) {
    await ecrireFiches(page, f)
    await page.reload()
    await expect(page.getByRole('region', { name: 'Mes grandes questions' })).toBeVisible()
  }
}

/* ================================================================== CA-84 */

function beaucoupDeQuestions(n: number): Fiches {
  const f: Fiches = { questions: [], rattachements: [] }
  for (let i = 0; i < n; i++) {
    const id = `gq-${i}`
    f.questions.push({ id, texte: `Grande question de test numéro ${i} avec un texte assez long pour passer à la ligne sur un petit écran ?`, creeLe: T, modifieLe: T })
    f.rattachements.push({ id: `racine>${id}`, questionId: id, parentId: 'racine', ordre: 100 + i, creeLe: T, modifieLe: T })
  }
  return f
}

const nav = (page: Page) => page.getByRole('navigation', { name: 'Navigation principale' })
const BTN_NOUVELLE = (page: Page) => page.getByRole('button', { name: 'Nouvelle grande question', exact: true })
const lienRetour = (page: Page) => page.locator('main').getByRole('link', { name: /^Envoyer un retour/ })

for (const largeur of [390, 320]) {
  test.describe(`CA-84 Accueil, ${largeur} px`, () => {
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width: largeur, height: largeur === 320 ? 568 : 780 })
    })

    test('longue liste : bouton visible sans défiler, ≥ 44 px, juste au-dessus des onglets, hors de la zone qui défile', async ({ page }) => {
      await premierDemarrage(page, beaucoupDeQuestions(60))
      const b = BTN_NOUVELLE(page)
      await expect(b).toBeVisible()
      const vp = page.viewportSize()!
      for (const defil of [0, 500, 1e6]) {
        await page.locator('main').evaluate((m, y) => (m.scrollTop = y), defil)
        const r = (await b.boundingBox())!
        const n = (await nav(page).boundingBox())!
        expect(r.height, `hauteur à ${defil}`).toBeGreaterThanOrEqual(44)
        expect(r.y).toBeGreaterThanOrEqual(0)
        expect(r.y + r.height).toBeLessThanOrEqual(vp.height)
        expect(Math.abs(n.y - (r.y + r.height)), `écart avec les onglets (défilement ${defil})`).toBeLessThanOrEqual(12)
        expect(r.x).toBeGreaterThanOrEqual(0)
        expect(r.x + r.width).toBeLessThanOrEqual(vp.width)
        // Le bouton n'est pas dans la zone qui défile.
        expect(await b.evaluate((e) => !!e.closest('main'))).toBe(false)
      }
      expect(await page.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - window.innerWidth)).toBeLessThanOrEqual(0)
    })

    test('ne masque pas la fin du contenu : « Envoyer un retour » est le dernier élément de la zone qui défile et se voit en entier au-dessus du bouton', async ({ page }) => {
      await premierDemarrage(page, beaucoupDeQuestions(60))
      await page.locator('main').evaluate((m) => (m.scrollTop = m.scrollHeight))
      const l = lienRetour(page)
      await expect(l).toBeVisible()
      const dernier = await page.locator('main').evaluate((m) => {
        const f = [...m.querySelectorAll<HTMLElement>('a[href], button, input, textarea, select, [tabindex]')].filter((e) => e.tabIndex >= 0)
        return f[f.length - 1]?.textContent ?? ''
      })
      expect(dernier).toMatch(/Envoyer un retour/)
      const rl = (await l.boundingBox())!
      const rb = (await BTN_NOUVELLE(page).boundingBox())!
      expect(rl.y + rl.height).toBeLessThanOrEqual(rb.y + 0.5)
      // Un clic réel sur le lien l'atteint (rien ne le recouvre).
      const haut = await l.evaluate((e) => {
        const r = e.getBoundingClientRect()
        const x = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
        return !!x && (x === e || e.contains(x))
      })
      expect(haut).toBe(true)
    })

    test('liste courte et état vide : le bouton reste fixe en bas, au-dessus des onglets', async ({ page }) => {
      await premierDemarrage(page)
      const r = (await BTN_NOUVELLE(page).boundingBox())!
      const n = (await nav(page).boundingBox())!
      expect(Math.abs(n.y - (r.y + r.height))).toBeLessThanOrEqual(12)
    })

    test('focus : contenu → « Envoyer un retour » → bouton → onglets ; fermeture de la feuille (annulée ou validée) → focus sur le bouton', async ({ page }) => {
      await premierDemarrage(page, beaucoupDeQuestions(5))
      await lienRetour(page).focus()
      await page.keyboard.press('Tab')
      await expect(BTN_NOUVELLE(page)).toBeFocused()
      await page.keyboard.press('Tab')
      expect(await page.evaluate(() => !!document.activeElement?.closest('nav'))).toBe(true)
      // Feuille annulée.
      await BTN_NOUVELLE(page).click()
      const feuille = page.getByRole('dialog', { name: /Nouvelle grande question/ })
      await expect(feuille).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(feuille).toHaveCount(0)
      await expect(BTN_NOUVELLE(page)).toBeFocused()
      // Feuille validée.
      await BTN_NOUVELLE(page).click()
      await feuille.getByRole('textbox').first().fill('Ma nouvelle grande question de test ?')
      await feuille.getByRole('button', { name: /^(Ajouter|Enregistrer|Créer|Valider)/ }).first().click()
      await expect(feuille).toHaveCount(0)
      await expect(BTN_NOUVELLE(page)).toBeFocused()
      await expect(page.getByText('Ma nouvelle grande question de test ?').first()).toBeVisible()
    })
  })
}

/* ================================================================== CA-85 */

const Q_LIBRE = 'seed-libre-arbitre'
const REP = (id: string, q: string, texte: string) => ({ id, questionId: q, creeLe: T, modifieLe: T, _t: texte })
function arbre(): Fiches {
  const f: Fiches = { reponses: [], reponseVersions: [], classementVersions: [] }
  const r = REP('r-l1', Q_LIBRE, 'Nous sommes libres')
  f.reponses.push({ id: r.id, questionId: Q_LIBRE, creeLe: T, modifieLe: T })
  f.reponseVersions.push({ id: 'v-r-l1', reponseId: r.id, texte: r._t, pourquoi: '', creeLe: T })
  f.classementVersions.push({ id: 'c-l', questionId: Q_LIBRE, ordre: [r.id, '?'], ecartees: [], creeLe: '2026-12-10T10:00:01.000Z' })
  return f
}

const REP3 = `### QUESTIONS
- Première question inventée ?
- Deuxième question inventée ?
- Troisième question inventée ?
### RÉPONSES
- Réponse alpha | Source : aucune
- Réponse beta | Source : aucune
- Réponse gamma | Source : aucune
### OBJECTIONS
- Objection un.
- Objection deux.
### SCIENCE
- 1 | Débattu | Avis un. | Sources : aucune
- 1 | Hypothèse | Avis deux. | Sources : aucune`

const titre = (page: Page, t: string) => page.getByRole('heading', { level: 1, name: t, exact: true })
const toast = (page: Page, t: string | RegExp) => page.getByRole('status').filter({ hasText: t })
const cartes = (page: Page) => page.locator('ul.liste-props > li:not(.prop-lot)')
const carteDe = (page: Page, t: string | RegExp) => cartes(page).filter({ hasText: t })
const lot = (page: Page, t: string | RegExp) => page.getByRole('button', { name: t })
const lots = (page: Page) => page.locator('ul.liste-props > li.prop-lot')
const rejeter = (c: Locator) => c.getByRole('button', { name: 'Rejeter', exact: true }).click()
const terminer = (page: Page, n: number) => page.getByRole('button', { name: `Terminer (${n} acceptée${n > 1 ? 's' : ''})`, exact: true })

async function sessionVerifie(page: Page, test: (s: Record<string, any>) => boolean) {
  await expect.poll(async () => { const s = (await dump(page)).sessions?.[0]; return !!s && test(s) }).toBe(true)
}

async function versCartes(page: Page, reponse: string, f: Fiches = arbre()) {
  await premierDemarrage(page, f)
  await page.goto(`/#/q/${Q_LIBRE}`)
  await expect(page.locator('main')).toBeVisible()
  await page.getByRole('button', { name: 'Approfondir', exact: true }).click()
  await page.getByRole('button', { name: 'J’ai la réponse de l’IA → étape 2' }).click()
  await page.getByRole('textbox', { name: 'Réponse de l’IA' }).fill(reponse)
  await page.getByRole('button', { name: 'Analyser', exact: true }).click()
  await expect(titre(page, 'Trier les propositions')).toBeVisible()
}

test.describe('CA-85 Tout accepter par type', () => {
  test('boutons en tête des groupes question / réponse / objection seulement : jamais science ni contradictions', async ({ page }) => {
    await versCartes(page, REP3)
    await expect(lots(page)).toHaveCount(3)
    await expect(lot(page, 'Tout accepter (3 questions)')).toBeVisible()
    await expect(lot(page, 'Tout accepter (3 autres réponses)')).toBeVisible()
    await expect(lot(page, 'Tout accepter (2 objections)')).toBeVisible()
    await expect(page.getByRole('button', { name: /Tout accepter/ })).toHaveCount(3)
    // Chaque bouton est en tête de son groupe : le suivant est une carte du bon type.
    await expect(lots(page).first().locator('xpath=following-sibling::li[1]')).toContainText('Première question')
    // cible 44 px et pas de débordement.
    for (const b of await page.getByRole('button', { name: /Tout accepter/ }).all()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    // Numérotation globale « k sur N » cohérente (le bouton ne décale pas les compteurs).
    const k = await cartes(page).evaluateAll((els) => els.map((e) => e.querySelector('.prop-entete span:last-child')?.textContent ?? ''))
    expect(k.map((s) => s.split(' ')[0])).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9', '10'])
  })

  test('contradictions : jamais de « Tout accepter », même à 2 cartes ; science : idem', async ({ page }) => {
    const rep = `### CONTRADICTIONS
- F1 | Une contradiction.
- F2 | Une autre contradiction.
### SCIENCE
- 1 | Débattu | Avis un. | Sources : aucune
- 1 | Hypothèse | Avis deux. | Sources : aucune
- 1 | Débattu | Avis trois. | Sources : aucune`
    await versCartes(page, rep)
    await expect(page.getByRole('button', { name: /Tout accepter/ })).toHaveCount(0)
    await expect(lots(page)).toHaveCount(0)
  })

  test('1 seule carte d\'un type : pas de bouton ; avec REP à 2 questions + 1 objection : seulement questions', async ({ page }) => {
    await versCartes(page, `### QUESTIONS
- Q un ?
- Q deux ?
### OBJECTIONS
- Une seule objection.
### RÉPONSES
- Une seule réponse | Source : aucune`)
    await expect(lots(page)).toHaveCount(1)
    await expect(lot(page, 'Tout accepter (2 questions)')).toBeVisible()
  })

  test('tout accepter : N cartes acceptées, toast annoncé, focus sur « Annuler » de la première, rien écrit, session persistée, autres types intacts', async ({ page }) => {
    await versCartes(page, REP3)
    const avant = await arbreSeul(page)
    await lot(page, 'Tout accepter (3 questions)').click()
    await expect(toast(page, '3 questions acceptées. Annulable carte par carte.')).toBeVisible()
    await expect(page.getByText('10 propositions · 3 acceptées')).toBeVisible()
    await expect(carteDe(page, 'Première question').getByRole('button', { name: /^Annuler la décision/ })).toBeFocused()
    for (const t of ['Première question', 'Deuxième question', 'Troisième question']) await expect(carteDe(page, t)).toContainText('Acceptée')
    await expect(carteDe(page, 'Réponse alpha')).not.toContainText('Acceptée')
    await expect(carteDe(page, 'Objection un')).not.toContainText('Acceptée')
    // Le bouton de ce type a disparu (plus rien à accepter) ; les autres restent.
    await expect(page.getByRole('button', { name: /Tout accepter \(\d+ questions\)/ })).toHaveCount(0)
    await expect(lots(page)).toHaveCount(2)
    expect(await arbreSeul(page)).toEqual(avant)
    await sessionVerifie(page, (s) => s.propositions.filter((p: any) => p.decision === 'acceptee' && p.type === 'question').length === 3 && s.propositions.filter((p: any) => p.decision === 'acceptee').length === 3)
    // CA-42 : rechargement et reprise.
    await page.reload()
    await page.getByRole('button', { name: 'Reprendre', exact: true }).click()
    await expect(page.getByText('10 propositions · 3 acceptées')).toBeVisible()
    for (const t of ['Première question', 'Deuxième question', 'Troisième question']) await expect(carteDe(page, t)).toContainText('Acceptée')
    await expect(lots(page)).toHaveCount(2)
    expect(await arbreSeul(page)).toEqual(avant)
  })

  test('une carte déjà rejetée garde sa décision ; le compteur du bouton ne compte que les non traitées', async ({ page }) => {
    await versCartes(page, REP3)
    await rejeter(carteDe(page, 'Deuxième question'))
    await expect(lot(page, 'Tout accepter (2 questions)')).toBeVisible()
    await lot(page, 'Tout accepter (2 questions)').click()
    await expect(toast(page, '2 questions acceptées')).toBeVisible()
    await expect(carteDe(page, 'Deuxième question')).toContainText('Rejetée')
    await expect(carteDe(page, 'Deuxième question')).not.toContainText('Acceptée')
    await expect(carteDe(page, 'Première question')).toContainText('Acceptée')
    await sessionVerifie(page, (s) => s.propositions.find((p: any) => p.texte.startsWith('Deuxième'))?.decision === 'rejetee')
    await page.reload()
    await page.getByRole('button', { name: 'Reprendre', exact: true }).click()
    await expect(carteDe(page, 'Deuxième question')).toContainText('Rejetée')
  })

  test('rejeter une carte jusqu\'à n\'en laisser qu\'une : le bouton disparaît (seuil 2) ; en annuler une le fait revenir', async ({ page }) => {
    await versCartes(page, REP3)
    await rejeter(carteDe(page, 'Deuxième question'))
    await rejeter(carteDe(page, 'Troisième question'))
    await expect(page.getByRole('button', { name: /Tout accepter \(\d+ questions?\)/ })).toHaveCount(0)
    await carteDe(page, 'Troisième question').getByRole('button', { name: /^Annuler la décision/ }).click()
    await expect(lot(page, 'Tout accepter (2 questions)')).toBeVisible()
  })

  test('annulation carte par carte : une seule carte revient à « non traitée », les autres restent acceptées ; le bouton réapparaît à 2', async ({ page }) => {
    await versCartes(page, REP3)
    await lot(page, 'Tout accepter (3 autres réponses)').click()
    await expect(page.getByText('10 propositions · 3 acceptées')).toBeVisible()
    await carteDe(page, 'Réponse beta').getByRole('button', { name: /^Annuler la décision/ }).click()
    await expect(page.getByText('10 propositions · 2 acceptées')).toBeVisible()
    await expect(carteDe(page, 'Réponse beta').getByRole('button', { name: 'Accepter', exact: true })).toBeVisible()
    await expect(carteDe(page, 'Réponse alpha')).toContainText('Acceptée')
    await expect(carteDe(page, 'Réponse gamma')).toContainText('Acceptée')
    await expect(page.getByRole('button', { name: /Tout accepter \(\d+ autres? réponses?\)/ })).toHaveCount(0) // 1 seule non traitée
    await carteDe(page, 'Réponse alpha').getByRole('button', { name: /^Annuler la décision/ }).click()
    await expect(lot(page, 'Tout accepter (2 autres réponses)')).toBeVisible()
  })

  test('texte modifié : accepté avec son texte modifié, écrit tel quel à « Terminer » (confirmation des non traitées)', async ({ page }) => {
    await versCartes(page, REP3)
    await carteDe(page, 'Troisième question').getByRole('button', { name: 'Modifier le texte' }).click()
    const d = page.getByRole('dialog', { name: 'Modifier la proposition' })
    await d.getByRole('textbox', { name: /Texte/ }).fill('Ma version modifiée ?')
    await d.getByRole('button', { name: 'Enregistrer' }).click()
    await lot(page, 'Tout accepter (3 questions)').click()
    await expect(carteDe(page, 'Ma version modifiée')).toContainText('Acceptée')
    await terminer(page, 3).click()
    // Des cartes non traitées restent : confirmation (CA-45).
    await page.getByRole('alertdialog', { name: 'Terminer ?' }).getByRole('button', { name: 'Terminer quand même' }).click()
    await expect(toast(page, /3 ajouts/)).toBeVisible()
    const db = await dump(page)
    const textes = db.questions.map((q) => q.texte as string)
    expect(textes).toContain('Ma version modifiée ?')
    expect(textes.some((t) => t.startsWith('Première question'))).toBe(true)
    expect(textes.some((t) => t.startsWith('Troisième question'))).toBe(false)
    expect(db.sessions ?? []).toHaveLength(0)
  })

  test('« existe déjà » : reste à trier, non comptée ; les autres sont acceptées', async ({ page }) => {
    await versCartes(page, `### QUESTIONS
- Avons-nous un libre arbitre ?
- Question neuve un ?
- Question neuve deux ?`)
    const doublon = carteDe(page, 'Avons-nous un libre arbitre')
    await expect(doublon).toContainText('existe déjà')
    await expect(lot(page, 'Tout accepter (2 questions)')).toBeVisible()
    await lot(page, 'Tout accepter (2 questions)').click()
    await expect(doublon).not.toContainText('Acceptée')
    await expect(doublon.getByRole('button', { name: 'Rejeter', exact: true })).toBeVisible()
    await expect(page.getByText('3 propositions · 2 acceptées')).toBeVisible()
  })

  test('Terminer passe toujours par la simulation CA-37 : contradiction acceptée à la main + lot de questions → alerte, rien écrit avant', async ({ page }) => {
    const f = arbre()
    // une autre grande question avec sa réponse n°1 (fil vert) pour la contradiction F1
    f.reponses.push({ id: 'r-h1', questionId: 'seed-hasard', creeLe: T, modifieLe: T })
    f.reponseVersions.push({ id: 'v-r-h1', reponseId: 'r-h1', texte: 'Le hasard est réel', pourquoi: '', creeLe: T })
    f.classementVersions.push({ id: 'c-h', questionId: 'seed-hasard', ordre: ['r-h1', '?'], ecartees: [], creeLe: '2026-12-10T10:00:01.000Z' })
    await premierDemarrage(page, f)
    await page.goto(`/#/q/${Q_LIBRE}`)
    await page.getByRole('button', { name: 'Approfondir', exact: true }).click()
    await page.getByRole('switch', { name: /Inclure mon fil vert/ }).check()
    await page.getByRole('button', { name: 'J’ai la réponse de l’IA → étape 2' }).click()
    await page.getByRole('textbox', { name: 'Réponse de l’IA' }).fill(`### QUESTIONS
- Q un ?
- Q deux ?
### CONTRADICTIONS
- F1 | Un hasard réel ne laisse pas de place à un déterminisme strict.`)
    await page.getByRole('button', { name: 'Analyser', exact: true }).click()
    await expect(titre(page, 'Trier les propositions')).toBeVisible()
    await carteDe(page, 'Contradiction avec ton fil vert').getByRole('button', { name: 'Marquer contredit', exact: true }).click()
    await lot(page, 'Tout accepter (2 questions)').click()
    const avant = await arbreSeul(page)
    await terminer(page, 3).click()
    const alerte = page.getByRole('alertdialog', { name: 'Contradiction dans ton fil vert' })
    await expect(alerte).toBeVisible()
    expect(await arbreSeul(page)).toEqual(avant)
    await alerte.getByRole('button', { name: 'Annuler mon changement' }).click()
    await expect(alerte).toHaveCount(0)
    expect(await arbreSeul(page)).toEqual(avant)
    await expect(page.getByText('3 propositions · 3 acceptées')).toBeVisible()
  })

  test('tout traité par lots : « Terminer » sans confirmation de non traitées quand il ne reste rien', async ({ page }) => {
    await versCartes(page, `### QUESTIONS
- Q un ?
- Q deux ?
### OBJECTIONS
- Obj un.
- Obj deux.`)
    await lot(page, 'Tout accepter (2 questions)').click()
    await lot(page, 'Tout accepter (2 objections)').click()
    await expect(page.getByRole('status').filter({ hasText: /objections acceptées/ })).toBeVisible()
    await expect(terminer(page, 4)).toBeVisible()
    await terminer(page, 4).click()
    await expect(toast(page, /4 ajouts/)).toBeVisible()
    expect((await dump(page)).sessions ?? []).toHaveLength(0)
  })

  for (const largeur of [390, 320]) {
    test(`${largeur} px : bouton entier visible, pas de débordement horizontal, texte non coupé`, async ({ page }) => {
      await page.setViewportSize({ width: largeur, height: 640 })
      await versCartes(page, REP3)
      const b = lot(page, 'Tout accepter (3 autres réponses)')
      await b.scrollIntoViewIfNeeded()
      const r = (await b.boundingBox())!
      expect(r.x).toBeGreaterThanOrEqual(0)
      expect(r.x + r.width).toBeLessThanOrEqual(largeur)
      expect(await b.evaluate((e) => e.scrollWidth <= e.clientWidth + 1)).toBe(true)
      expect(await page.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - window.innerWidth)).toBeLessThanOrEqual(0)
    })
  }
})
