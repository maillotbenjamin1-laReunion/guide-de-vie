/**
 * Performance de bout en bout (relecture finale, point 5) : 2 000 questions et 6 000 réponses, WebKit seulement
 * (moteur de Safari). Données écrites directement dans IndexedDB (même état qu'après un import), puis rechargement.
 * Mesures prises DANS la page (`performance.now()`, du geste jusqu'au DOM attendu + une image peinte), pour ne pas
 * compter les allers-retours de Playwright. Les chiffres sont imprimés (et joints au rapport) ; le seuil d'échec est
 * large (l'ordinateur de test n'est pas un iPhone) : ce test signale une régression grossière, pas un réglage fin.
 */
import { expect, test, type Page } from '@playwright/test'

test.skip(({ browserName }) => browserName !== 'webkit', 'Mesure faite sur WebKit seulement.')
test.describe.configure({ mode: 'serial' })

const NB_QUESTIONS = 2_000
const SEUIL_MS = 1_500
const J0 = Date.parse('2026-12-01T10:00:00.000Z')
const date = (i: number) => new Date(J0 + i * 1000).toISOString()

const MOTS = 'vie conscience libre arbitre univers hasard vérité bonheur société mort sens corps santé émotion raison trancher décision cerveau machine évolution liberté morale justice amour amitié travail temps mémoire langage science croyance doute preuve expérience nature culture'.split(' ')
function alea(graine: number) {
  let s = graine
  return () => {
    s = (s * 1103515245 + 12345) & 0x7fffffff
    return s / 0x7fffffff
  }
}

/** 20 grandes questions, chacune avec 99 questions sous les n°1 (3 sous-questions par n°1) ; 3 réponses par question ; 1 sur 10 encore ouverte. */
function donnees() {
  const r = alea(42)
  const phrase = (n: number) => Array.from({ length: n }, () => MOTS[Math.floor(r() * MOTS.length)]).join(' ')
  const questions: object[] = []
  const rattachements: object[] = []
  const reponses: object[] = []
  const reponseVersions: object[] = []
  const classementVersions: object[] = []
  let i = 0
  const nouvelle = (parentId: string, ordre: number): { id: string; n1: string | null } => {
    const id = `pq${i}`
    const k = i++
    questions.push({ id, texte: `${phrase(5)} ${k} ?`, creeLe: date(k), modifieLe: date(k) })
    rattachements.push({ id: `${parentId}>${id}`, questionId: id, parentId, ordre, creeLe: date(k), modifieLe: date(k) })
    const rs = [0, 1, 2].map((j) => `${id}r${j}`)
    rs.forEach((rid, j) => {
      reponses.push({ id: rid, questionId: id, creeLe: date(k), modifieLe: date(k) })
      reponseVersions.push({ id: `${rid}v`, reponseId: rid, texte: `${phrase(6)} ${k}-${j}`, pourquoi: phrase(12), creeLe: date(k) })
    })
    const ouverte = k % 10 === 9
    classementVersions.push({ id: `${id}c`, questionId: id, ordre: ouverte ? ['?', ...rs] : [...rs, '?'], ecartees: [], creeLe: date(k) })
    return { id, n1: ouverte ? null : rs[0] }
  }
  const parGrande = NB_QUESTIONS / 20
  for (let g = 0; g < 20; g++) {
    const file = [nouvelle('racine', 100 + g)]
    let crees = 1
    for (let f = 0; f < file.length && crees < parGrande; f++) {
      const n1 = file[f].n1
      if (!n1) continue
      for (let o = 0; o < 3 && crees < parGrande; o++, crees++) file.push(nouvelle(n1, o))
    }
  }
  return { questions, rattachements, reponses, reponseVersions, classementVersions }
}

async function injecter(page: Page) {
  await page.goto('/')
  await expect(page.getByRole('region', { name: 'Mes grandes questions' })).toBeVisible()
  await page.evaluate(
    (f) =>
      new Promise<void>((resoudre, rejeter) => {
        const r = indexedDB.open('guide-de-vie')
        r.onerror = () => rejeter(r.error)
        r.onsuccess = () => {
          const base = r.result
          const t = base.transaction(Object.keys(f), 'readwrite')
          for (const [nom, fiches] of Object.entries(f)) for (const x of fiches as object[]) t.objectStore(nom).put(x)
          t.oncomplete = () => {
            base.close()
            resoudre()
          }
          t.onerror = () => rejeter(t.error)
        }
      }),
    donnees(),
  )
  await page.reload()
  await expect(page.getByRole('navigation', { name: 'Navigation principale' })).toBeVisible()
}

/**
 * Exécute `geste` dans la page et renvoie le délai (ms) jusqu'à ce que `pret()` soit vrai, plus une image peinte.
 * `geste` et `pret` sont des sources de fonctions (exécutées dans la page).
 */
async function mesurer(page: Page, geste: string, pret: string): Promise<number> {
  return page.evaluate(
    ({ geste, pret }) =>
      new Promise<number>((resoudre, rejeter) => {
        const faire = new Function(geste) as () => void
        const ok = new Function(`return (${pret})()`) as () => boolean
        const t0 = performance.now()
        const fin = () => requestAnimationFrame(() => requestAnimationFrame(() => resoudre(performance.now() - t0)))
        const obs = new MutationObserver(() => {
          if (ok()) {
            obs.disconnect()
            fin()
          }
        })
        obs.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true })
        setTimeout(() => {
          obs.disconnect()
          rejeter(new Error(`Pas prêt après 10 s : ${pret}`))
        }, 10_000)
        faire()
        if (ok()) {
          obs.disconnect()
          fin()
        }
      }),
    { geste, pret },
  )
}

/**
 * Exécute `geste` et renvoie le délai jusqu'à la DERNIÈRE modification du DOM qu'il provoque (rendu différé des
 * résultats compris) : on attend 150 ms sans aucune modification, puis on renvoie l'instant de la dernière.
 */
async function mesurerJusquAuCalme(page: Page, geste: string): Promise<number> {
  return page.evaluate(
    (geste) =>
      new Promise<number>((resoudre) => {
        const faire = new Function(geste) as () => void
        const t0 = performance.now()
        let derniere = t0
        let minuterie = 0
        const calme = () => {
          clearTimeout(minuterie)
          minuterie = window.setTimeout(() => {
            obs.disconnect()
            resoudre(derniere - t0)
          }, 150)
        }
        const obs = new MutationObserver(() => {
          derniere = performance.now()
          calme()
        })
        obs.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true })
        faire()
        calme()
      }),
    geste,
  )
}

const resultats: Record<string, number> = {}
function noter(nom: string, ms: number) {
  resultats[nom] = Math.round(ms)
  test.info().annotations.push({ type: 'perf', description: `${nom} : ${Math.round(ms)} ms` })
  console.log(`[perf] ${nom} : ${Math.round(ms)} ms`)
}

test.describe('Performance à 2 000 questions / 6 000 réponses (WebKit)', () => {
  test('Réordonner → Terminé → Passer, frappe dans Chercher, ouverture du Fil vert', async ({ page }) => {
    test.setTimeout(180_000)
    await injecter(page)

    /* ---------- Réordonner : la 3e réponse monte en tête, puis « Terminé » et « Passer » (écriture). ---------- */
    await page.goto('/#/q/pq0')
    await expect(page.locator('#titre-ecran')).toContainText('0 ?')
    const troisieme = (await page.locator('ol.liste-rep .rep-texte-btn .texte-libre').nth(2).textContent())!.trim()
    await page.getByRole('button', { name: 'Réordonner' }).click()
    const f = page.getByRole('dialog', { name: 'Réordonner' })
    const monter = f.getByRole('button', { name: new RegExp(`^Monter « ${troisieme.slice(0, 20).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`) })
    await monter.click() // 3e → 2e
    await monter.click() // 2e → 1re
    noter(
      'Réordonner : Terminé → « Pourquoi ? » affiché',
      await mesurer(
        page,
        `[...document.querySelectorAll('[role=dialog] button')].find((b) => b.textContent.trim() === 'Terminé').click()`,
        `() => [...document.querySelectorAll('[role=dialog] button')].some((b) => b.textContent.trim() === 'Passer')`,
      ),
    )
    noter(
      'Réordonner : Passer → nouvel ordre affiché (écriture comprise)',
      await mesurer(
        page,
        `[...document.querySelectorAll('[role=dialog] button')].find((b) => b.textContent.trim() === 'Passer').click()`,
        `() => !document.querySelector('[role=dialog]') && document.querySelector('ol.liste-rep .rep-texte-btn .texte-libre')?.textContent.trim() === ${JSON.stringify(troisieme)}`,
      ),
    )

    /* ---------- Chercher : chaque frappe (champ mis à jour), puis résultats affichés. ---------- */
    await page.getByRole('button', { name: 'Chercher' }).click()
    const champ = page.getByRole('searchbox')
    await expect(champ).toBeFocused()
    await page.waitForTimeout(500) // index préparé 300 ms après l'ouverture, comme pour B
    const requete = 'conscience'
    let saisi = ''
    const frappes: number[] = []
    for (const c of requete) {
      saisi += c
      // Frappe → dernière modification de l'écran (champ, puis résultats de ce préfixe, rendus en différé).
      const ms = await mesurerJusquAuCalme(
        page,
        `const i = document.querySelector('input[type=search]'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, ${JSON.stringify(saisi)}); i.dispatchEvent(new Event('input', { bubbles: true }));`,
      )
      frappes.push(ms)
    }
    // Résultat final complet (deferred value appliquée) : attendre que l'annonce corresponde à l'état final.
    await expect(page.locator('p.sr[aria-live]')).toHaveText(/résultat|Rien trouvé/)
    noter('Chercher : frappe → affichage (moyenne sur 10 lettres)', frappes.reduce((a, b) => a + b, 0) / frappes.length)
    noter('Chercher : frappe → affichage (pire)', Math.max(...frappes))
    noter(
      'Chercher : requête entière collée → résultats',
      await mesurer(
        page,
        `const i = document.querySelector('input[type=search]'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, 'trancher décision'); i.dispatchEvent(new Event('input', { bubbles: true }));`,
        `() => /résultat|Rien trouvé/.test(document.querySelector('p.sr[aria-live]')?.textContent ?? '') && [...document.querySelectorAll('main mark')].some((m) => /tranch|decis|décis/i.test(m.textContent))`,
      ),
    )

    /* ---------- Fil vert : toucher l'onglet → arbre affiché. ---------- */
    noter(
      'Fil vert : toucher l’onglet → arbre affiché',
      await mesurer(
        page,
        `[...document.querySelectorAll('nav button')].find((b) => b.textContent.trim() === 'Fil vert').click()`,
        `() => !!document.querySelector('ul.fv-arbre li') && !!document.querySelector('.fv-bilan')`,
      ),
    )
    // Deuxième ouverture (arbre en cache) : Chercher puis Fil vert.
    await page.getByRole('button', { name: 'Chercher' }).click()
    await expect(page.getByRole('searchbox')).toBeVisible()
    noter(
      'Fil vert : 2e ouverture',
      await mesurer(
        page,
        `[...document.querySelectorAll('nav button')].find((b) => b.textContent.trim() === 'Fil vert').click()`,
        `() => !!document.querySelector('ul.fv-arbre li') && !!document.querySelector('.fv-bilan')`,
      ),
    )

    console.log('[perf] ' + JSON.stringify(resultats))
    for (const [nom, ms] of Object.entries(resultats)) expect(ms, nom).toBeLessThan(SEUIL_MS)
  })
})
