import { expect, test, type Page } from '@playwright/test'

/**
 * Recette du testeur : CA-115 (retour #5), étiquette de type sur chaque carte non décidée d'Approfondir 3/3
 * (modes normal, « Préciser avec l'IA » F5, « Chercher avec l'IA » F6). 390x844 et 320x568, WebKit et Chromium,
 * clair et sombre, contraste forcé. Textes inventés.
 */

type Fiches = Record<string, Array<Record<string, unknown>>>
const T = '2026-12-10T10:00:00.000Z'
const Q = { libre: 'seed-libre-arbitre', hasard: 'seed-hasard', vie: 'seed-vie', mort: 'seed-mort' } as const

function base(): Fiches {
  const f: Fiches = { reponses: [], reponseVersions: [], classementVersions: [] }
  const rep: Array<[string, string, string]> = [
    ['r-l1', Q.libre, 'Nous sommes libres'],
    ['r-l2', Q.libre, 'Tout est déterminé'],
    ['r-h1', Q.hasard, 'Le hasard est réel'],
    ['r-h2', Q.hasard, 'Le hasard est une ignorance'],
    ['r-v1', Q.vie, 'La vie est chimie'],
    ['r-v2', Q.vie, 'La vie est un mystère'],
  ]
  for (const [id, q, texte] of rep) {
    f.reponses.push({ id, questionId: q, creeLe: T, modifieLe: T })
    f.reponseVersions.push({ id: `v-${id}`, reponseId: id, texte, pourquoi: '', creeLe: T })
  }
  f.classementVersions.push(
    { id: 'c-l', questionId: Q.libre, ordre: ['r-l1', 'r-l2', '?'], ecartees: [], creeLe: T },
    { id: 'c-h', questionId: Q.hasard, ordre: ['r-h1', 'r-h2', '?'], ecartees: [], creeLe: T },
    { id: 'c-v', questionId: Q.vie, ordre: ['r-v1', 'r-v2', '?'], ecartees: [], creeLe: T },
  )
  return f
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
          t.oncomplete = () => { b.close(); ok() }
          t.onerror = () => ko(t.error)
        }
      }),
    f,
  )
}

async function injecter(page: Page, f: Fiches, route: string) {
  await page.goto('/')
  await expect(page.getByRole('region', { name: 'Mes grandes questions' })).toBeVisible()
  await ecrireFiches(page, f)
  await page.goto(route)
  await page.reload()
  await expect(page.locator('main')).toBeVisible()
}

const debordement = (page: Page) => page.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - window.innerWidth)
const cartes = (page: Page) => page.locator('ul.liste-props > li.prop')
const carteDe = (page: Page, t: string | RegExp) => cartes(page).filter({ hasText: t })

async function coller(page: Page, texte: string) {
  await page.getByRole('button', { name: 'J’ai la réponse de l’IA → étape 2' }).click()
  await page.getByRole('textbox', { name: 'Réponse de l’IA' }).fill(texte)
  await page.getByRole('button', { name: 'Analyser', exact: true }).click()
  await expect(page.locator('.entete .etape')).toHaveAttribute('aria-label', 'Étape 3 sur 3')
}

async function ouvrirApprofondir(page: Page, route: string) {
  await page.goto(`/#${route}`)
  await expect(page.locator('main')).toBeVisible()
  await page.getByRole('button', { name: 'Approfondir', exact: true }).click()
  await expect(page.locator('.entete .etape')).toHaveAttribute('aria-label', 'Étape 1 sur 3')
}

const REP = `### QUESTIONS
- Que veut dire « choisir » si nos désirs sont causés ?
### RÉPONSES
- La liberté est une capacité qui se cultive | Source : aucune
### OBJECTIONS
- Si tout est déterminé, délibérer ne servirait à rien.
### CONTRADICTIONS
- F2 | Un hasard réel ne laisse pas de place à un déterminisme strict.
### SCIENCE
- 1 | Débattu | Les expériences de Libet sont discutées. | Sources : Libet, 1985`

const ATTENDU: Array<[string, string, string]> = [
  ['question', 'Nouvelle sous-question', 'Que veut dire'],
  ['reponse', 'Autre réponse possible', 'La liberté est une capacité'],
  ['objection', 'Objection à ta n°1', 'délibérer ne servirait'],
  ['contradiction', 'Contradiction avec ton fil vert', 'Un hasard réel'],
  ['science', 'Ce qu’en dit la science', 'Libet'],
]

/** Mesure d'une carte : libellé, premier texte, filet, contrastes (libellé / fond de carte ; filet / fond de carte). */
async function mesurer(carte: ReturnType<typeof carteDe>) {
  return carte.evaluate((li) => {
    const num = (c: string) => c.match(/[\d.]+/g)!.map(Number)
    const lum = ([r, g, b]: number[]) => {
      const f = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
    }
    const rap = (a: number[], b: number[]) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }
    const fond = (el: Element) => {
      for (let e: Element | null = el; e; e = e.parentElement) { const c = num(getComputedStyle(e).backgroundColor); if ((c[3] ?? 1) > 0.99) return c }
      return [255, 255, 255]
    }
    const et = li.querySelector('.prop-type') as HTMLElement
    const cs = getComputedStyle(li)
    const walker = document.createTreeWalker(li, NodeFilter.SHOW_TEXT)
    let premier = ''
    for (let n = walker.nextNode(); n; n = walker.nextNode()) { const t = (n.textContent ?? '').trim(); if (t) { premier = t; break } }
    const f = fond(li)
    return {
      libelle: et.textContent,
      premier,
      filetPx: parseFloat(cs.borderLeftWidth),
      filetStyle: cs.borderLeftStyle,
      couleurFiletEgaleLibelle: cs.borderLeftColor === getComputedStyle(et).color,
      ratioLibelle: rap(num(getComputedStyle(et).color), f),
      ratioFilet: rap(num(cs.borderLeftColor), f),
      couleur: getComputedStyle(et).color,
      classes: li.className,
      hauteurEtiquette: et.getBoundingClientRect().height,
      debordeLi: li.scrollWidth - li.clientWidth,
    }
  })
}

for (const mode of ['light', 'dark'] as const) {
  for (const largeur of [390, 320] as const) {
    test.describe(`${mode} ${largeur} px`, () => {
      test.use({ colorScheme: mode })
      test.beforeEach(async ({ page }) => {
        await page.setViewportSize(largeur === 390 ? { width: 390, height: 844 } : { width: 320, height: 568 })
      })

      test('mode normal : libellé exact, filet, première chose lue, AA, une couleur par type, pas de défilement horizontal', async ({ page }) => {
        await injecter(page, base(), '/')
        await ouvrirApprofondir(page, `/q/${Q.libre}`)
        await page.getByRole('switch', { name: /Inclure mon fil vert/ }).check()
        await coller(page, REP)
        await expect(cartes(page)).toHaveCount(5)
        const couleurs = new Set<string>()
        for (const [type, libelle, extrait] of ATTENDU) {
          const c = carteDe(page, extrait)
          await c.scrollIntoViewIfNeeded()
          const m = await mesurer(c)
          expect(m.libelle, type).toBe(libelle)
          expect(m.classes, type).toContain(`prop-${type}`)
          expect(m.premier, `${type} : premier texte`).toBe(libelle)
          expect(m.filetPx, type).toBe(4)
          expect(m.filetStyle).toBe('solid')
          expect(m.couleurFiletEgaleLibelle, `${type} : filet = couleur du libellé`).toBe(true)
          expect(m.ratioLibelle, `${type} libellé ${mode}`).toBeGreaterThanOrEqual(4.5)
          expect(m.ratioFilet, `${type} filet ${mode}`).toBeGreaterThanOrEqual(3)
          expect(m.debordeLi, `${type} débordement interne`).toBeLessThanOrEqual(0)
          couleurs.add(m.couleur)
          // Nom accessible de la carte : le libellé vient en premier (ordre du DOM = ordre de lecture VoiceOver).
          const texte = ((await c.innerText()) ?? '').replace(/\s+/g, ' ').trim()
          expect(texte.toLowerCase().startsWith(libelle.toLowerCase()), `${type} : ${texte.slice(0, 40)}`).toBe(true)
        }
        expect(couleurs.size, 'une couleur distincte par type').toBe(5)
        expect(await debordement(page)).toBeLessThanOrEqual(0)
      })

      test('variantes : grande question (racine), sous-question, question rangée à la racine', async ({ page }) => {
        await injecter(page, base(), '/')
        // « Que penser de la mort ? » n'a aucune réponse : la question se range à la racine par défaut.
        await ouvrirApprofondir(page, `/q/${Q.mort}`)
        await coller(page, '### QUESTIONS\n- Que reste-t-il de nous ?')
        const c = carteDe(page, 'Que reste-t-il de nous ?')
        const m = await mesurer(c)
        expect(m.libelle).toBe('Nouvelle grande question')
        expect(m.premier).toBe('Nouvelle grande question')
        expect(m.classes).toContain('prop-question')
        expect(m.ratioLibelle).toBeGreaterThanOrEqual(4.5)
        expect(await debordement(page)).toBeLessThanOrEqual(0)
      })

      test('question de réponse n°1 puis « Changer » vers les grandes questions : le libellé suit le rangement', async ({ page }) => {
        await injecter(page, base(), '/')
        await ouvrirApprofondir(page, `/q/${Q.libre}`)
        await coller(page, '### QUESTIONS\n- Que veut dire choisir ?')
        const c = carteDe(page, 'Que veut dire choisir ?')
        await expect(c.locator('.prop-type')).toHaveText('Nouvelle sous-question')
        await c.getByRole('button', { name: 'Changer l’endroit où la ranger' }).click()
        await page.getByRole('dialog', { name: 'Ranger sous quelle réponse ?' }).getByRole('button', { name: 'Dans mes grandes questions' }).click()
        await expect(c).toContainText('Se rangera sous : tes grandes questions')
        await expect(c.locator('.prop-type')).toHaveText('Nouvelle grande question')
        expect((await mesurer(c)).premier).toBe('Nouvelle grande question')
        // Retour sous une réponse : « Nouvelle sous-question » revient.
        await c.getByRole('button', { name: 'Changer l’endroit où la ranger' }).click()
        await page.getByRole('dialog', { name: 'Ranger sous quelle réponse ?' }).getByText('Tout est déterminé').first().click()
        await expect(c.locator('.prop-type')).toHaveText('Nouvelle sous-question')
        // Décidée : plus d'étiquette de type dans la ligne repliée (pas de régression d'accepter).
        await c.getByRole('button', { name: 'Accepter', exact: true }).click()
        await expect(page.locator('ul.liste-props > li.prop-faite')).toHaveCount(1)
        await expect(page.locator('ul.liste-props > li.prop-faite .prop-type')).toHaveCount(0)
      })

      test('mode Préciser (F5) : « Question précisée » violet, premier texte, AA', async ({ page }) => {
        await page.addInitScript(() => {
          Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => Promise.resolve(), readText: () => Promise.reject(new DOMException('x', 'NotAllowedError')) } })
        })
        const f: Fiches = { questions: [{ id: 'pardon', texte: 'Faut-il pardonner ?', creeLe: T, modifieLe: T }], rattachements: [{ id: 'racine>pardon', questionId: 'pardon', parentId: 'racine', ordre: -1, creeLe: T, modifieLe: T }] }
        await injecter(page, f, '/')
        await page.goto('/#/q/pardon')
        await expect(page.locator('main')).toBeVisible()
        await page.getByRole('button', { name: 'Préciser la question avec l’IA' }).click()
        await coller(page, '### PRÉCISIONS\n- Faut-il pardonner à un ami qui m’a trahi ?\n- Pardonner, est-ce oublier ?\n### QUESTIONS\n- Que reste-t-il après une trahison ?')
        const toutes = await cartes(page).evaluateAll((els) => els.map((e) => e.querySelector('.prop-type')?.textContent))
        expect(toutes.filter((t) => t === 'Question précisée')).toHaveLength(2)
        expect(toutes.filter((t) => t === 'Nouvelle grande question')).toHaveLength(1)
        const m = await mesurer(carteDe(page, 'ami qui m’a trahi'))
        expect(m.libelle).toBe('Question précisée')
        expect(m.premier).toBe('Question précisée')
        expect(m.classes).toContain('prop-precision')
        expect(m.filetPx).toBe(4)
        expect(m.ratioLibelle).toBeGreaterThanOrEqual(4.5)
        expect(await debordement(page)).toBeLessThanOrEqual(0)
      })

      test('recherche de contradictions (F6) : « Contradiction possible », couleur alerte, premier texte, AA', async ({ page }) => {
        await injecter(page, base(), '/#/contradictions')
        await page.getByRole('button', { name: "Chercher avec l'IA" }).click()
        const voir = page.getByRole('button', { name: 'Voir le texte qui sera copié' })
        if ((await voir.getAttribute('aria-expanded')) !== 'true') await voir.click()
        const prompt = (await page.locator('pre.prompt').textContent()) ?? ''
        const code = (t: string) => new RegExp(`(F\\d+)\\. .* → ${t}$`, 'm').exec(prompt)![1]
        await coller(page, `### CONTRADICTIONS\n- ${code('Nous sommes libres')} | ${code('Le hasard est réel')} | Raison inventée.`)
        await expect(cartes(page)).toHaveCount(1)
        const m = await mesurer(cartes(page).first())
        expect(m.libelle).toBe('Contradiction possible')
        expect(m.premier).toBe('Contradiction possible')
        expect(m.classes).toContain('prop-contradiction')
        expect(m.filetPx).toBe(4)
        expect(m.ratioLibelle).toBeGreaterThanOrEqual(4.5)
        expect(await debordement(page)).toBeLessThanOrEqual(0)
      })
    })
  }
}

test.describe('contraste forcé', () => {
  test('forced-colors : filet et libellé en CanvasText, le libellé reste lisible', async ({ page, browserName }) => {
    await page.emulateMedia({ forcedColors: 'active' })
    await injecter(page, base(), '/')
    await ouvrirApprofondir(page, `/q/${Q.libre}`)
    await coller(page, REP)
    const actif = await page.evaluate(() => matchMedia('(forced-colors: active)').matches)
    test.skip(!actif, `forced-colors non émulé par ${browserName}`)
    const r = await carteDe(page, 'Que veut dire').evaluate((li) => {
      const et = li.querySelector('.prop-type') as HTMLElement
      return { filet: getComputedStyle(li).borderLeftColor, texte: getComputedStyle(et).color, largeur: getComputedStyle(li).borderLeftWidth, libelle: et.textContent }
    })
    expect(r.libelle).toBe('Nouvelle sous-question')
    expect(r.largeur).toBe('4px')
    // CanvasText résolu par le navigateur ; le filet et le libellé ont la même couleur système.
    expect(r.filet).toBe(r.texte)
  })
})
