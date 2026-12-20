import { expect, test, type Page } from '@playwright/test'

/**
 * Tests d'acceptation de l'étape 6 : recherche (CA-48 à CA-51, CA-54 sur l'onglet Chercher).
 * Chaque test a un contexte neuf, donc une base IndexedDB vide. Les données de recherche sont injectées
 * directement dans IndexedDB (puis rechargement) ; les modifications « en direct » passent par l'interface.
 * CA-49 est vérifié ici sur question / réponse / idée (les astuces sont indexées depuis l'étape 12).
 */

const J = (j: number) => `2026-12-${String(j).padStart(2, '0')}T10:00:00.000Z`
const NOM_CHAMP_IDEE = 'Noter une idée ou une question'

type Fiches = Record<string, Array<Record<string, unknown>>>

async function ouvrir(page: Page, route = '/') {
  await page.goto(route)
  await expect(page.getByRole('navigation', { name: 'Navigation principale' })).toBeVisible()
  // Le seed est écrit au premier démarrage : on attend les grandes questions (ou l'onglet Chercher).
  await expect(page.locator('main')).toBeVisible()
}

/** Écrit des fiches dans IndexedDB (après le premier démarrage, donc après le seed) puis recharge. */
async function injecter(page: Page, fiches: Fiches, route = '/') {
  await ouvrir(page, '/')
  // Le seed doit être terminé avant d'écrire.
  await expect(page.getByRole('region', { name: 'Mes grandes questions' })).toBeVisible()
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
  await page.goto(route)
  await page.reload()
  await expect(page.getByRole('navigation', { name: 'Navigation principale' })).toBeVisible()
}

/** Une grande question « trancher », deux réponses (n°1 dans le fil vert, une écartée), une idée. */
const DONNEES: Fiches = {
  questions: [
    { id: 'q1', texte: 'Comment trancher entre raison et émotion ?', creeLe: J(1), modifieLe: J(1) },
    { id: 'q2', texte: 'Pourquoi le ciel est-il bleu ?', creeLe: J(1), modifieLe: J(1) },
  ],
  rattachements: [
    { id: 'racine>q1', questionId: 'q1', parentId: 'racine', ordre: 100, creeLe: J(1), modifieLe: J(1) },
    { id: 'racine>q2', questionId: 'q2', parentId: 'racine', ordre: 101, creeLe: J(1), modifieLe: J(1) },
  ],
  reponses: [
    { id: 'r1', questionId: 'q1', creeLe: J(2), modifieLe: J(2) },
    { id: 'r2', questionId: 'q1', creeLe: J(2), modifieLe: J(2) },
    { id: 'r3', questionId: 'q2', creeLe: J(2), modifieLe: J(2) },
  ],
  reponseVersions: [
    { id: 'v1', reponseId: 'r1', texte: 'Les émotions savent souvent avant la raison', pourquoi: 'Lu chez Damasio, une longue étude sur des patients.', creeLe: J(2) },
    { id: 'v2', reponseId: 'r2', texte: 'Il faut toujours trancher par la raison', pourquoi: '', creeLe: J(2) },
    { id: 'v3', reponseId: 'r3', texte: 'La diffusion de la lumière', pourquoi: 'Je trancherai plus tard sur le détail.', creeLe: J(2) },
  ],
  classementVersions: [
    { id: 'c1', questionId: 'q1', ordre: ['r1', '?'], ecartees: ['r2'], creeLe: J(3) },
    { id: 'c2', questionId: 'q2', ordre: ['r3', '?'], ecartees: [], creeLe: J(3) },
  ],
  idees: [{ id: 'i1', texte: 'Trancher plus vite les petites décisions', creeLe: J(4), modifieLe: J(4) }],
}

/* ------------------------------------------------------------------ outils */

/** DONNEES où les fiches de `en` remplacent celles de même id (et s'ajoutent sinon). */
function avec(en: Fiches): Fiches {
  const sortie: Fiches = {}
  for (const t of new Set([...Object.keys(DONNEES), ...Object.keys(en)])) {
    const m = new Map<unknown, Record<string, unknown>>()
    for (const f of [...(DONNEES[t] ?? []), ...(en[t] ?? [])]) m.set(f.id, f)
    sortie[t] = [...m.values()]
  }
  return sortie
}

const champ = (page: Page) => page.getByRole('searchbox', { name: 'Chercher' })
const nav = (page: Page) => page.getByRole('navigation', { name: 'Navigation principale' })
const groupe = (page: Page, titre: RegExp | string) => page.getByRole('region', { name: titre })
/** Le message « Rien trouvé pour … » visible (pas l'annonce lecteur d'écran « Rien trouvé. »). */
const rien = (page: Page, texte?: string) => page.locator('p.texte-libre', { hasText: texte ? `Rien trouvé pour « ${texte} ».` : /^Rien trouvé pour/ })
const annonce = (page: Page) => page.locator('p.sr[aria-live="polite"]')

async function ouvrirChercher(page: Page) {
  await nav(page).getByRole('button', { name: 'Chercher' }).click()
  await expect(champ(page)).toBeFocused()
}

async function chercher(page: Page, texte: string) {
  await champ(page).fill(texte)
}

async function debordement(page: Page) {
  return page.evaluate(() => {
    const el = document.documentElement
    return Math.max(el.scrollWidth, document.body.scrollWidth) - window.innerWidth
  })
}

/** Éléments interactifs visibles de moins de 44×44 px, hors zones `inert`. */
async function troPetits(page: Page, sansChamp = true) {
  const liste = await page.evaluate(() => {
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
  // Le champ de recherche (input) est vérifié à part (voir « le champ de recherche lui-même »).
  return sansChamp ? liste.filter((x) => !x.startsWith('input')) : liste
}

async function noterIdee(page: Page, texte: string) {
  const c = page.getByRole('textbox', { name: NOM_CHAMP_IDEE })
  await c.fill(texte)
  await c.press('Enter')
}

/* ------------------------------------------------------------------ CA-48 : ouverture, focus */

test.describe('Ouverture de l\'onglet Chercher (CA-48)', () => {
  test('toucher l\'onglet donne le focus au champ ; note d\'aide tant qu\'il est vide', async ({ page }) => {
    await ouvrir(page)
    await ouvrirChercher(page)
    await expect(page.getByText(/essaie « tranhcer »/)).toBeVisible()
    await expect(champ(page)).toHaveValue('')
    await expect(champ(page)).toHaveAttribute('type', 'search')
    await expect(champ(page)).toHaveAttribute('autocorrect', 'off')
    await expect(champ(page)).toHaveAttribute('autocapitalize', 'off')
    await expect(nav(page).getByRole('button', { name: 'Chercher' })).toHaveAttribute('aria-current', 'page')
  })

  test('ouverture directe par l\'adresse #/chercher : le champ a le focus', async ({ page }) => {
    await ouvrir(page, '/#/chercher')
    await expect(champ(page)).toBeFocused()
  })

  test('le champ reste utilisable : on tape, le focus ne bouge pas, la frappe est conservée', async ({ page }) => {
    await injecter(page, DONNEES, '/#/chercher')
    await expect(champ(page)).toBeFocused()
    await page.keyboard.type('tranch')
    await expect(champ(page)).toHaveValue('tranch')
    await expect(groupe(page, /^Questions \(1\)/)).toBeVisible()
    await expect(champ(page)).toBeFocused()
  })
})

/* ------------------------------------------------------------------ CA-49 : fautes, casse, accents, préfixe */

test.describe('Tolérance aux fautes, à la casse, aux accents, aux débuts de mot (CA-49)', () => {
  for (const saisie of ['tranhcer', 'TRANCHÉR', 'tranchér', 'TRANCHER', 'tranch', 'trancher', 'Trancher ']) {
    test(`« ${saisie} » trouve « trancher » (question, réponse, idée)`, async ({ page }) => {
      await injecter(page, DONNEES, '/#/chercher')
      await chercher(page, saisie)
      const q = groupe(page, /^Questions \(1\)/)
      await expect(q).toBeVisible()
      await expect(q).toContainText('Comment trancher entre raison et émotion ?')
      // Réponse (écartée) et idée contiennent aussi « trancher » ; r3 l'a seulement dans son « pourquoi ».
      await expect(groupe(page, /^Réponses \(2\)/)).toContainText('Il faut toujours trancher par la raison')
      await expect(groupe(page, /^Idées à trier \(1\)/)).toContainText('Trancher plus vite')
    })
  }

  test('un mot sans rapport ne trouve rien (pas de faux positifs sur 3 lettres)', async ({ page }) => {
    await injecter(page, DONNEES, '/#/chercher')
    await chercher(page, 'zzz')
    await expect(rien(page, 'zzz')).toBeVisible()
    await chercher(page, 'xyl')
    await expect(rien(page, 'xyl')).toBeVisible()
  })

  test('accents et ligatures : « emotion » trouve « émotions » ; « coeur » trouve « cœur »', async ({ page }) => {
    await injecter(
      page,
      { idees: [{ id: 'c', texte: 'Écouter son cœur', creeLe: J(5), modifieLe: J(5) }] },
      '/#/chercher',
    )
    await chercher(page, 'coeur')
    await expect(groupe(page, /^Idées à trier \(1\)/)).toContainText('Écouter son cœur')
    await chercher(page, 'ECOUTER')
    await expect(groupe(page, /^Idées à trier \(1\)/)).toContainText('Écouter son cœur')
  })
})

/* ------------------------------------------------------------------ plusieurs mots */

test.describe('Plusieurs mots : tous doivent être présents', () => {
  test('« trancher raison » : exclut l\'idée qui n\'a pas « raison »', async ({ page }) => {
    await injecter(page, DONNEES, '/#/chercher')
    await chercher(page, 'trancher raison')
    await expect(groupe(page, /^Questions \(1\)/)).toBeVisible()
    await expect(groupe(page, /^Réponses \(1\)/)).toContainText('Il faut toujours trancher par la raison')
    // Un groupe vide est affiché « (0) » (écart documenté par le développeur, comme la maquette) et ne contient aucune ligne.
    await expect(groupe(page, /^Idées à trier \(0\)/)).toBeVisible()
    await expect(groupe(page, /^Idées à trier \(0\)/).getByRole('button')).toHaveCount(0)
  })

  test('un mot de la requête absent partout : rien trouvé', async ({ page }) => {
    await injecter(page, DONNEES, '/#/chercher')
    await chercher(page, 'trancher volcan')
    await expect(rien(page, 'trancher volcan')).toBeVisible()
  })

  test('mots dans des champs différents d\'une même réponse (texte + pourquoi)', async ({ page }) => {
    await injecter(page, DONNEES, '/#/chercher')
    await chercher(page, 'émotions damasio')
    const r = groupe(page, /^Réponses \(1\)/)
    await expect(r).toContainText('Les émotions savent souvent avant la raison')
    await chercher(page, 'émotions diffusion')
    await expect(rien(page)).toBeVisible()
  })

  test('l\'ordre des mots et les espaces multiples ne changent rien', async ({ page }) => {
    await injecter(page, DONNEES, '/#/chercher')
    await chercher(page, 'raison   trancher')
    await expect(groupe(page, /^Questions \(1\)/)).toBeVisible()
    await expect(groupe(page, /^Réponses \(1\)/)).toBeVisible()
  })
})

/* ------------------------------------------------------------------ groupes, surlignage, extrait */

test.describe('Résultats groupés (CA-48)', () => {
  test('groupes dans l\'ordre, avec leurs nombres, mots surlignés, annonce « N résultats »', async ({ page }) => {
    await injecter(page, DONNEES, '/#/chercher')
    await chercher(page, 'trancher')
    // Étape 12 : groupe Astuces en tête, affiché « (0) » quand il est vide (comme les autres groupes).
    await expect(page.getByRole('heading', { level: 2 })).toHaveText(['Astuces (0)', 'Questions (1)', 'Réponses (2)', 'Idées à trier (1)'])
    const q = groupe(page, /^Questions/)
    await expect(q.locator('mark')).toHaveText(['trancher'])
    await expect(q).toContainText('Les émotions savent souvent avant la raison') // sa n°1
    await expect(groupe(page, /^Idées/).locator('mark')).toHaveText(['Trancher'])
    await expect(annonce(page)).toHaveText('4 résultats.')
  })

  test('annonce au singulier pour un seul résultat', async ({ page }) => {
    await injecter(page, DONNEES, '/#/chercher')
    await chercher(page, 'ciel')
    await expect(annonce(page)).toHaveText('1 résultat.')
  })

  test('réponse du fil vert : pastille, « n°1 » ; extrait du « pourquoi » quand le mot n\'est que là', async ({ page }) => {
    await injecter(page, DONNEES, '/#/chercher')
    await chercher(page, 'damasio')
    const b = groupe(page, /^Réponses \(1\)/).getByRole('button')
    await expect(b).toContainText('Fil vert')
    await expect(b).toContainText('Les émotions savent souvent avant la raison')
    await expect(b).toContainText('Pourquoi : ')
    await expect(b).toContainText('Damasio')
    await expect(b.locator('mark')).toHaveText(['Damasio'])
    await expect(b).toContainText('n°1')
    await expect(b.locator('.point')).toHaveCount(1)
  })

  test('mot dans le texte ET le pourquoi : pas d\'extrait redondant', async ({ page }) => {
    await injecter(page, DONNEES, '/#/chercher')
    await chercher(page, 'raison')
    const b = groupe(page, /^Réponses/).getByRole('button').filter({ hasText: 'Les émotions savent' })
    await expect(b).toBeVisible()
    await expect(b).not.toContainText('Pourquoi :')
  })

  test('extrait d\'un « pourquoi » long : coupé, avec le mot visible', async ({ page }) => {
    const long = `${'blablabla '.repeat(60)}ornithorynque ${'et ainsi de suite '.repeat(40)}`
    await injecter(
      page,
      {
        questions: [{ id: 'ql', texte: 'Q longue', creeLe: J(1), modifieLe: J(1) }],
        rattachements: [{ id: 'racine>ql', questionId: 'ql', parentId: 'racine', ordre: 200, creeLe: J(1), modifieLe: J(1) }],
        reponses: [{ id: 'rl', questionId: 'ql', creeLe: J(2), modifieLe: J(2) }],
        reponseVersions: [{ id: 'vl', reponseId: 'rl', texte: 'Courte', pourquoi: long, creeLe: J(2) }],
        classementVersions: [{ id: 'cl', questionId: 'ql', ordre: ['rl', '?'], ecartees: [], creeLe: J(3) }],
      },
      '/#/chercher',
    )
    await chercher(page, 'ornithorynque')
    const b = groupe(page, /^Réponses \(1\)/).getByRole('button')
    await expect(b.locator('mark')).toHaveText(['ornithorynque'])
    const txt = (await b.innerText()).replace(/\s+/g, ' ')
    expect(txt.length).toBeLessThan(400)
    expect(await debordement(page)).toBeLessThanOrEqual(0)
  })

  test('réponse écartée : trouvée et marquée « écartée » (CA-51)', async ({ page }) => {
    await injecter(page, DONNEES, '/#/chercher')
    await chercher(page, 'toujours')
    const b = groupe(page, /^Réponses \(1\)/).getByRole('button')
    await expect(b).toContainText('Il faut toujours trancher par la raison')
    await expect(b).toContainText('écartée')
    await expect(b.locator('.point')).toHaveCount(0)
    await expect(b).not.toContainText('n°')
  })

  test('seule la version courante d\'une réponse est cherchée', async ({ page }) => {
    await injecter(
      page,
      avec({ reponseVersions: [{ id: 'v1b', reponseId: 'r1', texte: 'Texte révisé sur le sommeil', pourquoi: '', creeLe: J(6) }] }),
      '/#/chercher',
    )
    await chercher(page, 'sommeil')
    await expect(groupe(page, /^Réponses \(1\)/)).toContainText('Texte révisé sur le sommeil')
    await chercher(page, 'savent')
    await expect(rien(page, 'savent')).toBeVisible()
  })

  test('une question ou une idée supprimée (logiquement) n\'est pas trouvée', async ({ page }) => {
    await injecter(
      page,
      avec({
        idees: [{ id: 'i1', texte: 'Trancher plus vite les petites décisions', creeLe: J(4), modifieLe: J(7), supprimeLe: J(7) }],
        questions: [{ id: 'q2', texte: 'Pourquoi le ciel est-il bleu ?', creeLe: J(1), modifieLe: J(7), supprimeLe: J(7) }],
      }),
      '/#/chercher',
    )
    await chercher(page, 'ciel')
    await expect(rien(page)).toBeVisible()
    await chercher(page, 'petites')
    await expect(rien(page)).toBeVisible()
  })

  test('une idée déjà rangée n\'est plus dans « Idées à trier »', async ({ page }) => {
    await injecter(
      page,
      avec({ idees: [{ id: 'i1', texte: 'Trancher plus vite les petites décisions', creeLe: J(4), modifieLe: J(7), rangeeLe: J(7) }] }),
      '/#/chercher',
    )
    await chercher(page, 'petites')
    // Selon le modèle, une idée rangée est écartée de l'index ; sinon ce test signale l'écart.
    await expect(groupe(page, /^Idées/)).toHaveCount(0)
  })
})

/* ------------------------------------------------------------------ navigation depuis un résultat */

test.describe('Ouvrir un résultat et revenir', () => {
  test('question → vue question ; retour : recherche et résultats conservés', async ({ page }) => {
    await injecter(page, DONNEES, '/#/chercher')
    await chercher(page, 'trancher')
    await groupe(page, /^Questions/).getByRole('button').click()
    await expect(page.getByRole('heading', { level: 1, name: 'Comment trancher entre raison et émotion ?' })).toBeVisible()
    await page.getByRole('button', { name: 'Retour : Chercher' }).click()
    await expect(champ(page)).toHaveValue('trancher')
    await expect(groupe(page, /^Questions \(1\)/)).toBeVisible()
    await expect(groupe(page, /^Réponses \(2\)/)).toBeVisible()
  })

  test('réponse → vue réponse ; retour', async ({ page }) => {
    await injecter(page, DONNEES, '/#/chercher')
    await chercher(page, 'damasio')
    await groupe(page, /^Réponses/).getByRole('button').click()
    await expect(page.getByRole('heading', { level: 1, name: 'Les émotions savent souvent avant la raison' })).toBeVisible()
    await page.getByRole('button', { name: /^Retour/ }).click()
    await expect(champ(page)).toHaveValue('damasio')
    await expect(groupe(page, /^Réponses \(1\)/)).toBeVisible()
  })

  test('idée → écran Idées à trier ; retour', async ({ page }) => {
    await injecter(page, DONNEES, '/#/chercher')
    await chercher(page, 'petites')
    await groupe(page, /^Idées/).getByRole('button').click()
    await expect(page.getByRole('heading', { level: 1, name: 'Idées à trier (1)' })).toBeVisible()
    await page.getByRole('button', { name: /^Retour/ }).click()
    await expect(champ(page)).toHaveValue('petites')
  })

  test('changer d\'onglet puis revenir à Chercher : la recherche est toujours là', async ({ page }) => {
    await injecter(page, DONNEES, '/#/chercher')
    await chercher(page, 'trancher')
    await expect(groupe(page, /^Questions/)).toBeVisible()
    await nav(page).getByRole('button', { name: 'Astuces' }).click()
    await nav(page).getByRole('button', { name: 'Chercher' }).click()
    await expect(champ(page)).toHaveValue('trancher')
    await expect(groupe(page, /^Questions/)).toBeVisible()
  })

  test('la recherche survit au rechargement de la page', async ({ page }) => {
    await injecter(page, DONNEES, '/#/chercher')
    await chercher(page, 'raison')
    await expect(groupe(page, /^Questions/)).toBeVisible()
    await page.reload()
    await expect(champ(page)).toHaveValue('raison')
    await expect(groupe(page, /^Questions/)).toBeVisible()
  })

  test('« Effacer la recherche » vide le champ et lui laisse le focus', async ({ page }) => {
    await injecter(page, DONNEES, '/#/chercher')
    await chercher(page, 'raison')
    await page.getByRole('button', { name: 'Effacer la recherche' }).click()
    await expect(champ(page)).toHaveValue('')
    await expect(champ(page)).toBeFocused()
    await expect(page.getByText(/essaie « tranhcer »/)).toBeVisible()
    await expect(page.getByRole('heading', { level: 2 })).toHaveCount(0)
    await expect(annonce(page)).toHaveText('')
  })

  test('un champ vidé ou fait d\'espaces : retour à la note d\'aide, pas de « Rien trouvé »', async ({ page }) => {
    await injecter(page, DONNEES, '/#/chercher')
    await chercher(page, '   ')
    await expect(page.getByText(/essaie « tranhcer »/)).toBeVisible()
    await expect(rien(page)).toHaveCount(0)
  })
})

/* ------------------------------------------------------------------ index à jour sans recharger */

test.describe('Index à jour juste après une écriture, sans recharger (CA-51)', () => {
  test('idée : ajout, modification, suppression', async ({ page }) => {
    await ouvrir(page)
    // Index déjà construit (champ ouvert, une recherche faite) avant les écritures.
    await ouvrirChercher(page)
    await chercher(page, 'quokka')
    await expect(rien(page, 'quokka')).toBeVisible()

    // Ajout depuis l'Accueil
    await nav(page).getByRole('button', { name: 'Accueil' }).click()
    await noterIdee(page, 'Un quokka sourit toujours')
    await expect(page.getByText('Idées à trier (1)')).toBeVisible()
    await nav(page).getByRole('button', { name: 'Chercher' }).click()
    await expect(champ(page)).toHaveValue('quokka')
    await expect(groupe(page, /^Idées à trier \(1\)/)).toContainText('Un quokka sourit toujours')

    // Modification
    await groupe(page, /^Idées/).getByRole('button').click()
    await page.getByRole('button', { name: /Autres actions pour/ }).click()
    await page.getByRole('dialog', { name: 'Cette idée' }).getByRole('button', { name: 'Modifier' }).click()
    const d = page.getByRole('dialog', { name: "Modifier l'idée" })
    await d.getByRole('textbox', { name: 'Idée' }).fill('Un wombat grogne souvent')
    await d.getByRole('button', { name: 'Enregistrer' }).click()
    await expect(d).toHaveCount(0)
    await page.getByRole('button', { name: /^Retour/ }).click()
    await expect(champ(page)).toHaveValue('quokka')
    await expect(rien(page, 'quokka')).toBeVisible()
    await chercher(page, 'wombat')
    await expect(groupe(page, /^Idées à trier \(1\)/)).toContainText('Un wombat grogne souvent')

    // Suppression
    await groupe(page, /^Idées/).getByRole('button').click()
    await page.getByRole('button', { name: /Autres actions pour/ }).click()
    await page.getByRole('dialog', { name: 'Cette idée' }).getByRole('button', { name: 'Supprimer' }).click()
    await expect(page.getByText('Rien à trier.')).toBeVisible()
    await page.getByRole('button', { name: /^Retour/ }).click()
    await expect(rien(page, 'wombat')).toBeVisible()
  })

  test('grande question : ajout puis suppression, trouvées / disparues aussitôt', async ({ page }) => {
    await ouvrir(page)
    await ouvrirChercher(page)
    await chercher(page, 'zeppelin')
    await expect(rien(page, 'zeppelin')).toBeVisible()

    await nav(page).getByRole('button', { name: 'Accueil' }).click()
    await page.getByRole('button', { name: 'Nouvelle grande question' }).click()
    const d = page.getByRole('dialog', { name: 'Nouvelle grande question' })
    await d.getByRole('textbox', { name: 'Question' }).fill('Pourquoi un zeppelin vole-t-il ?')
    await d.getByRole('button', { name: 'Créer' }).click()
    await expect(d).toHaveCount(0)
    await nav(page).getByRole('button', { name: 'Chercher' }).click()
    await expect(groupe(page, /^Questions \(1\)/)).toContainText('Pourquoi un zeppelin vole-t-il ?')

    await nav(page).getByRole('button', { name: 'Accueil' }).click()
    await page
      .locator('li.ligne-gq')
      .filter({ hasText: 'zeppelin' })
      .getByRole('button', { name: /^Actions pour/ })
      .click()
    await page.getByRole('dialog', { name: 'Cette grande question' }).getByRole('button', { name: 'Supprimer…' }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Supprimer', exact: true }).click()
    await expect(page.locator('li.ligne-gq').filter({ hasText: 'zeppelin' })).toHaveCount(0)
    await nav(page).getByRole('button', { name: 'Chercher' }).click()
    await expect(rien(page, 'zeppelin')).toBeVisible()
  })

  test('grande question : renommage', async ({ page }) => {
    await ouvrir(page)
    await ouvrirChercher(page)
    await chercher(page, 'mongolfière')
    await expect(rien(page)).toBeVisible()
    await nav(page).getByRole('button', { name: 'Accueil' }).click()
    await page
      .locator('li.ligne-gq')
      .filter({ hasText: 'Que penser de la mort ?' })
      .getByRole('button', { name: /^Actions pour/ })
      .click()
    await page.getByRole('dialog', { name: 'Cette grande question' }).getByRole('button', { name: 'Renommer' }).click()
    const d = page.getByRole('dialog').last()
    await d.getByRole('textbox').fill('Une mongolfière peut-elle mourir ?')
    await d.getByRole('button', { name: /Enregistrer|Renommer|Valider/ }).click()
    await nav(page).getByRole('button', { name: 'Chercher' }).click()
    await expect(groupe(page, /^Questions \(1\)/)).toContainText('Une mongolfière peut-elle mourir ?')
    await chercher(page, 'penser')
    await expect(rien(page, 'penser')).toBeVisible()
  })

  test('réponse : ajout, modification (nouvelle version) — l\'ancien texte n\'est plus trouvé', async ({ page }) => {
    await injecter(page, DONNEES, '/#/chercher')
    await chercher(page, 'katakana')
    await expect(rien(page)).toBeVisible()

    // Ajout d'une réponse à la question « trancher » (vue question), en passant par la recherche
    await chercher(page, 'trancher')
    await groupe(page, /^Questions/).getByRole('button').click()
    await page.getByRole('button', { name: 'Ajouter une réponse' }).click()
    const d = page.getByRole('dialog', { name: 'Nouvelle réponse' })
    await d.getByRole('textbox', { name: 'Réponse', exact: true }).fill('Apprendre le katakana aide à décider')
    await d.getByRole('button', { name: 'Ajouter', exact: true }).click()
    await expect(d).toHaveCount(0)
    await page.getByRole('button', { name: /^Retour/ }).click()
    await chercher(page, 'katakana')
    const r = groupe(page, /^Réponses \(1\)/)
    await expect(r).toContainText('Apprendre le katakana aide à décider')

    // Modification de cette réponse
    await r.getByRole('button').click()
    await page.getByRole('button', { name: 'Modifier', exact: true }).click()
    const m = page.getByRole('dialog', { name: 'Modifier la réponse' })
    await m.getByRole('textbox', { name: 'Réponse', exact: true }).fill('Apprendre le hiragana aide à décider')
    await m.getByRole('button', { name: 'Enregistrer' }).click()
    await expect(m).toHaveCount(0)
    await page.getByRole('button', { name: /^Retour/ }).click()
    await expect(rien(page, 'katakana')).toBeVisible()
    await chercher(page, 'hiragana')
    await expect(groupe(page, /^Réponses \(1\)/)).toContainText('Apprendre le hiragana aide à décider')
  })

  test('« Rien trouvé » → « L\'ajouter en idée » : l\'idée est trouvée aussitôt, sans recharger', async ({ page }) => {
    await ouvrir(page)
    await ouvrirChercher(page)
    await chercher(page, 'Ornithorynque bleu')
    await expect(rien(page, 'Ornithorynque bleu')).toBeVisible()
    await page.getByRole('button', { name: "L'ajouter en idée" }).click()
    await expect(page.getByRole('status').filter({ hasText: 'Ajoutée dans « Idées à trier »' })).toBeVisible()
    await expect(champ(page)).toHaveValue('')
    await expect(champ(page)).toBeFocused()
    await chercher(page, 'ornitorynque')
    await expect(groupe(page, /^Idées à trier \(1\)/)).toContainText('Ornithorynque bleu')
    // Elle est bien dans les idées à trier.
    await nav(page).getByRole('button', { name: 'Accueil' }).click()
    await expect(page.getByText('Idées à trier (1)')).toBeVisible()
  })
})

/* ------------------------------------------------------------------ CA-50 */

test.describe('Rien trouvé (CA-50)', () => {
  test('message avec la recherche entre guillemets, bouton « L\'ajouter en idée », annonce', async ({ page }) => {
    await ouvrir(page)
    await ouvrirChercher(page)
    await chercher(page, 'abracadabra')
    await expect(rien(page, 'abracadabra')).toBeVisible()
    await expect(page.getByRole('button', { name: "L'ajouter en idée" })).toBeVisible()
    await expect(annonce(page)).toHaveText('Rien trouvé.')
    expect(await troPetits(page)).toEqual([])
  })

  test('la saisie est enregistrée telle quelle (espaces extérieurs retirés) ; l\'idée est dans « Idées à trier »', async ({ page }) => {
    await ouvrir(page)
    await ouvrirChercher(page)
    await chercher(page, '  abracadabra  ')
    await page.getByRole('button', { name: "L'ajouter en idée" }).click()
    await expect(champ(page)).toHaveValue('')
    const idees = await page.evaluate(
      () =>
        new Promise<string[]>((resoudre) => {
          const r = indexedDB.open('guide-de-vie')
          r.onsuccess = () => {
            const q = r.result.transaction('idees').objectStore('idees').getAll()
            q.onsuccess = () => {
              r.result.close()
              resoudre(q.result.map((i: { texte: string }) => i.texte))
            }
          }
        }),
    )
    expect(idees).toEqual(['abracadabra'])
  })

  test('double toucher sur « L\'ajouter en idée » : une seule idée', async ({ page }) => {
    await ouvrir(page)
    await ouvrirChercher(page)
    await chercher(page, 'caramba')
    await page.getByRole('button', { name: "L'ajouter en idée" }).dblclick()
    await expect(champ(page)).toHaveValue('')
    await nav(page).getByRole('button', { name: 'Accueil' }).click()
    await expect(page.getByText('Idées à trier (1)')).toBeVisible()
  })

  test('une requête très longue sans résultat : « Rien trouvé » sur une ligne, sans débordement', async ({ page }) => {
    await ouvrir(page)
    await ouvrirChercher(page)
    await chercher(page, 'a'.repeat(300))
    await expect(rien(page)).toBeVisible()
    expect(await debordement(page)).toBeLessThanOrEqual(0)
  })
})

/* ------------------------------------------------------------------ sécurité */

test.describe('Le texte trouvé reste du texte (XSS)', () => {
  test('balises, attributs et scripts dans les textes ne s\'exécutent ni ne s\'affichent comme du HTML', async ({ page }) => {
    const piege = '<img src=x onerror="window.pirate=1"> piège <script>window.pirate=2</script>'
    await injecter(
      page,
      {
        idees: [{ id: 'x1', texte: piege, creeLe: J(1), modifieLe: J(1) }],
        questions: [{ id: 'qx', texte: '<b>piège</b> en gras ?', creeLe: J(1), modifieLe: J(1) }],
        rattachements: [{ id: 'racine>qx', questionId: 'qx', parentId: 'racine', ordre: 300, creeLe: J(1), modifieLe: J(1) }],
        reponses: [{ id: 'rx', questionId: 'qx', creeLe: J(2), modifieLe: J(2) }],
        reponseVersions: [{ id: 'vx', reponseId: 'rx', texte: '"><svg onload=window.pirate=3>', pourquoi: '<iframe srcdoc="x"></iframe> piège', creeLe: J(2) }],
        classementVersions: [{ id: 'cx', questionId: 'qx', ordre: ['rx', '?'], ecartees: [], creeLe: J(3) }],
      },
      '/#/chercher',
    )
    await chercher(page, 'piege')
    await expect(groupe(page, /^Idées/)).toContainText(piege.replace(/\s+/g, ' '))
    await expect(groupe(page, /^Questions/)).toContainText('<b>piège</b> en gras ?')
    await expect(groupe(page, /^Réponses/)).toContainText('<iframe srcdoc="x"></iframe>')
    for (const sel of ['img', 'script', 'svg[onload]', 'iframe', 'b']) {
      await expect(page.locator(`main ${sel}`), sel).toHaveCount(0)
    }
    expect(await page.evaluate(() => (window as unknown as { pirate?: number }).pirate)).toBeUndefined()
    // Chercher les caractères de balise eux-mêmes ne casse rien.
    await chercher(page, '<img')
    await expect(page.locator('main img')).toHaveCount(0)
    await chercher(page, '"><svg')
    await expect(page.locator('main svg[onload]')).toHaveCount(0)
    await chercher(page, '\\')
    await chercher(page, '*+?^$(){}[]|')
    await expect(champ(page)).toBeVisible()
  })
})

/* ------------------------------------------------------------------ 50 lignes par groupe */

test.describe('Au plus 50 lignes par groupe', () => {
  test('« … et N autres » ; le nombre du titre reste le total', async ({ page }) => {
    const idees = Array.from({ length: 57 }, (_, i) => ({ id: `z${i}`, texte: `Zèbre numéro ${i}`, creeLe: J(1), modifieLe: J(1) }))
    await injecter(page, { idees }, '/#/chercher')
    await chercher(page, 'zebre')
    const g = groupe(page, /^Idées à trier \(57\)/)
    await expect(g).toBeVisible()
    await expect(g.getByRole('listitem')).toHaveCount(50)
    await expect(g.getByText('… et 7 autres. Précise ta recherche pour les voir.')).toBeVisible()
    await expect(annonce(page)).toHaveText('57 résultats.')
    expect(await debordement(page)).toBeLessThanOrEqual(0)
    // Précise : le reste apparaît.
    await chercher(page, 'zebre numero 56')
    await expect(groupe(page, /^Idées à trier \(1\)/)).toContainText('Zèbre numéro 56')
  })

  test('exactement 50 : pas de « … et autres »', async ({ page }) => {
    const idees = Array.from({ length: 50 }, (_, i) => ({ id: `z${i}`, texte: `Zèbre numéro ${i}`, creeLe: J(1), modifieLe: J(1) }))
    await injecter(page, { idees }, '/#/chercher')
    await chercher(page, 'zebre')
    const g = groupe(page, /^Idées à trier \(50\)/)
    await expect(g.getByRole('listitem')).toHaveCount(50)
    await expect(page.getByText(/… et \d+ autre/)).toHaveCount(0)
  })
})

/* ------------------------------------------------------------------ CA-54 */

test.describe('Accessibilité et mobile (CA-54)', () => {
  test('le champ a un nom accessible ; les cibles font ≥ 44 px ; pas de défilement horizontal', async ({ page }) => {
    await injecter(page, DONNEES, '/#/chercher')
    expect(await troPetits(page), 'champ vide').toEqual([])
    await expect(page.getByRole('searchbox', { name: 'Chercher', exact: true })).toBeVisible()
    await chercher(page, 'trancher')
    await expect(groupe(page, /^Questions/)).toBeVisible()
    expect(await troPetits(page), 'avec résultats').toEqual([])
    expect(await debordement(page)).toBeLessThanOrEqual(0)
    await chercher(page, 'zzzzz')
    await expect(rien(page)).toBeVisible()
    expect(await troPetits(page), 'rien trouvé').toEqual([])
    // Police du champ ≥ 16 px (pas de zoom automatique iOS).
    const px = await champ(page).evaluate((el) => parseFloat(getComputedStyle(el).fontSize))
    expect(px).toBeGreaterThanOrEqual(16)
  })

  test('le champ de recherche lui-même fait au moins 44 px de haut', async ({ page }) => {
    await injecter(page, DONNEES, '/#/chercher')
    expect(await troPetits(page, false), 'champ vide').toEqual([])
  })

  test('chaque groupe est une région nommée ; les résultats sont des boutons avec un nom', async ({ page }) => {
    await injecter(page, DONNEES, '/#/chercher')
    await chercher(page, 'trancher')
    for (const nom of [/^Questions/, /^Réponses/, /^Idées à trier/]) {
      const g = groupe(page, nom)
      await expect(g).toBeVisible()
      for (const b of await g.getByRole('button').all()) expect(((await b.innerText()) || '').trim().length).toBeGreaterThan(0)
    }
    // La pastille du fil vert est accompagnée de texte pour lecteur d'écran (jamais la couleur seule).
    await expect(groupe(page, /^Réponses/).locator('.sr', { hasText: 'Fil vert' })).toHaveCount(1)
  })

  test('navigation au clavier : Tab depuis le champ atteint un résultat, Entrée l\'ouvre', async ({ page, isMobile }) => {
    test.skip(isMobile, 'clavier physique : ordinateur')
    await injecter(page, DONNEES, '/#/chercher')
    await chercher(page, 'ciel')
    await page.keyboard.press('Tab') // bouton « Effacer la recherche »
    await page.keyboard.press('Tab')
    await page.keyboard.press('Enter')
    await expect(page.getByRole('heading', { level: 1 })).not.toHaveText('Chercher')
  })

  for (const mode of ['light', 'dark'] as const) {
    test(`mode ${mode} : champ, résultats surlignés lisibles (AA), pas de débordement`, async ({ browser, baseURL }, testInfo) => {
      const ctx = await browser.newContext({ ...testInfo.project.use, baseURL, colorScheme: mode })
      const page = await ctx.newPage()
      await injecter(page, DONNEES, '/#/chercher')
      const bg = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--bg').trim().toLowerCase())
      expect(bg).toBe(mode === 'dark' ? '#111311' : '#f4f3ee')
      await chercher(page, 'trancher')
      await expect(groupe(page, /^Réponses/)).toBeVisible()
      const ratios = await page.evaluate(() => {
        const parse = (s: string) => {
          const m = s.match(/rgba?\(([^)]+)\)/)
          const p = (m?.[1] ?? '0,0,0').split(/[ ,/]+/).map(Number)
          return { r: p[0], g: p[1], b: p[2], a: p[3] ?? 1 }
        }
        const lin = (v: number) => {
          const c = v / 255
          return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
        }
        const lum = (c: { r: number; g: number; b: number }) => 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b)
        const fond = (el: Element) => {
          for (let e: Element | null = el; e; e = e.parentElement) {
            const c = parse(getComputedStyle(e).backgroundColor)
            if (c.a > 0.99) return c
          }
          return parse(getComputedStyle(document.body).backgroundColor)
        }
        const mesurer = (sel: string) => {
          const el = document.querySelector(sel)
          if (!el) return { sel, ratio: -1 }
          const l1 = lum(parse(getComputedStyle(el).color))
          const l2 = lum(fond(el))
          return { sel, ratio: (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05) }
        }
        return ['main mark', '.groupe-resultats .lq', '.groupe-resultats .petit', '.section-titre', '.champ-recherche input'].map(mesurer)
      })
      for (const c of ratios) expect(c.ratio, `${mode} ${c.sel}`).toBeGreaterThanOrEqual(4.5)
      expect(await debordement(page)).toBeLessThanOrEqual(0)
      await chercher(page, 'zzzzz')
      await expect(rien(page)).toBeVisible()
      expect(await debordement(page)).toBeLessThanOrEqual(0)
      await ctx.close()
    })
  }

  for (const largeur of [320, 390]) {
    test(`à ${largeur} px : pas de défilement horizontal, texte très long compris`, async ({ page }) => {
      await page.setViewportSize({ width: largeur, height: 700 })
      const mot = 'Supercalifragilisticexpialidocious'.repeat(4)
      await injecter(
        page,
        { idees: [{ id: 'l1', texte: `${mot} et sa suite`, creeLe: J(1), modifieLe: J(1) }] },
        '/#/chercher',
      )
      await chercher(page, 'supercalifragilisticexpialidocious')
      await expect(groupe(page, /^Idées/)).toBeVisible()
      expect(await debordement(page)).toBeLessThanOrEqual(0)
    })
  }
})
