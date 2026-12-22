/**
 * Test de performance (plan, étape 6 ; CA-48 : < 100 ms pour 2 000 éléments sur iPhone).
 * L'ordinateur de test est plus rapide qu'un iPhone : on exige ici une marge (≤ 25 ms par frappe en moyenne)
 * pour garder de la place pour un téléphone 3 à 4 fois plus lent.
 */
import { describe, expect, it } from 'vitest'
import { RACINE, type Idee, type Question, type QuestionTag, type Rattachement, type Reponse, type ReponseVersion, type Tag } from '../db/types'
import { renommerTag } from './actions'
import { appliquer, construireEtat, type Etat } from './etat'
import { grouper, IndexRecherche } from './recherche'

const MOTS = (
  'vie conscience libre arbitre univers hasard vérité bonheur société mort sens corps santé émotion raison ' +
  'trancher décision cerveau machine biologique évolution liberté morale justice amour amitié travail temps ' +
  'mémoire langage science croyance doute preuve expérience nature culture énergie matière esprit âme'
).split(' ')

/** Générateur pseudo-aléatoire déterministe (mêmes données à chaque exécution). */
function alea(graine: number) {
  let s = graine
  return () => {
    s = (s * 1103515245 + 12345) & 0x7fffffff
    return s / 0x7fffffff
  }
}

const SYLLABES = 'ba be bi bo bu cha che chi co cu da de di do fa fe fi fo ga ge gi la le li lo lu ma me mi mo na ne ni no pa pe pi po ra re ri ro sa se si so ta te ti to tra tre tri va ve vi vo'.split(' ')

/**
 * 2 000 éléments : 300 questions, 1 400 réponses (texte + pourquoi), 300 idées.
 * Vocabulaire réaliste : ~6 000 mots inventés (2 à 4 syllabes) en plus des mots courants, car le coût
 * de la recherche tolérante dépend surtout du nombre de mots différents.
 */
function etat2000(): Etat {
  const r = alea(42)
  const vocabulaire = [...MOTS]
  for (let i = 0; i < 6000; i++) {
    const n = 2 + Math.floor(r() * 3)
    vocabulaire.push(Array.from({ length: n }, () => SYLLABES[Math.floor(r() * SYLLABES.length)]).join(''))
  }
  const mot = () => (r() < 0.3 ? MOTS[Math.floor(r() * MOTS.length)] : vocabulaire[Math.floor(r() * vocabulaire.length)])
  const phrase = (n: number) => Array.from({ length: n }, mot).join(' ')
  const d = '2026-12-01T10:00:00.000Z'
  const questions: Question[] = []
  const rattachements: Rattachement[] = []
  const reponses: Reponse[] = []
  const reponseVersions: ReponseVersion[] = []
  const idees: Idee[] = []
  for (let i = 0; i < 300; i++) {
    questions.push({ id: `q${i}`, texte: `${phrase(6)} ?`, creeLe: d, modifieLe: d })
    rattachements.push({ id: `${RACINE}>q${i}`, questionId: `q${i}`, parentId: RACINE, ordre: i, creeLe: d, modifieLe: d })
  }
  for (let i = 0; i < 1400; i++) {
    reponses.push({ id: `r${i}`, questionId: `q${i % 300}`, creeLe: d, modifieLe: d })
    reponseVersions.push({ id: `v${i}`, reponseId: `r${i}`, texte: phrase(10), pourquoi: phrase(25), creeLe: d })
  }
  for (let i = 0; i < 300; i++) idees.push({ id: `i${i}`, texte: phrase(12), creeLe: d, modifieLe: d })
  return construireEtat({ questions, rattachements, reponses, reponseVersions, idees })
}

const mesurer = (f: () => void): number => {
  const t = performance.now()
  f()
  return performance.now() - t
}

describe('performance sur 2 000 éléments', () => {
  it('construction, frappe par frappe et mise à jour incrémentale restent rapides', () => {
    const etat = etat2000()
    const index = new IndexRecherche()
    const construction = mesurer(() => index.synchroniser(etat))
    expect(index.taille).toBe(2000)

    // Échauffement (compilation JIT), puis la saisie de « tranhcer » lettre par lettre, et d'autres requêtes.
    index.chercher('raison')
    const frappes = ['t', 'tr', 'tra', 'tran', 'tranh', 'tranhc', 'tranhce', 'tranhcer', 'conscience libre', 'émotion raison', 'zzzz']
    const durees = frappes.map((f) => mesurer(() => grouper(index.chercher(f))))
    const moyenne = durees.reduce((a, b) => a + b, 0) / durees.length
    expect(index.chercher('tranhcer').length).toBeGreaterThan(0)

    // Une écriture : seule la fiche modifiée est réindexée.
    const apres = appliquer([{ table: 'idees', fiche: { id: 'i0', texte: 'xylophonique', creeLe: '2026-12-02T10:00:00.000Z', modifieLe: '2026-12-02T10:00:00.000Z' } }], etat)
    const incr = mesurer(() => index.synchroniser(apres))
    expect(index.chercher('xylophonique').map((t) => t.id)).toEqual(['i0'])

    console.info(
      `[perf recherche 2000] construction ${construction.toFixed(1)} ms · frappe moyenne ${moyenne.toFixed(1)} ms · ` +
        `pire ${Math.max(...durees).toFixed(1)} ms · mise à jour après une écriture ${incr.toFixed(1)} ms`,
    )
    expect(moyenne).toBeLessThan(25)
    expect(Math.max(...durees)).toBeLessThan(60)
    expect(incr).toBeLessThan(construction)
    expect(construction).toBeLessThan(1500)
  })
})

/**
 * F3, T6 (CA-75) : 2 000 questions, 300 tags, 6 000 liens ; « Tag 000 » porte 500 questions. Le renommage de ce tag ne
 * réindexe que lui et ses 500 questions ; la frappe reste dans les mêmes seuils.
 */
function etatTags(): Etat {
  const base = etat2000()
  const d = '2026-12-01T10:00:00.000Z'
  const r = alea(7)
  const ecritures: Parameters<typeof appliquer>[0] = []
  const ids = [...base.questions.keys()]
  for (let i = 300; i < 2000; i++) {
    const texte = `${MOTS[Math.floor(r() * MOTS.length)]} ${MOTS[Math.floor(r() * MOTS.length)]} ${i} ?`
    ecritures.push({ table: 'questions', fiche: { id: `q${i}`, texte, creeLe: d, modifieLe: d } satisfies Question })
    ids.push(`q${i}`)
  }
  const tags: Tag[] = Array.from({ length: 300 }, (_, i) => {
    const nom = `Tag ${String(i).padStart(3, '0')} ${MOTS[i % MOTS.length]}`
    return { id: `t${i}`, nom, cle: nom.toLowerCase(), creeLe: d, modifieLe: d }
  })
  for (const t of tags) ecritures.push({ table: 'tags', fiche: t })
  const liens = new Map<string, QuestionTag>()
  const lier = (t: number, q: string) => liens.set(`t${t}>${q}`, { id: `t${t}>${q}`, tagId: `t${t}`, questionId: q, creeLe: d, modifieLe: d })
  for (let i = 0; i < 500; i++) lier(0, ids[i])
  for (let k = 0; liens.size < 6000; k++) lier(1 + (k % 299), ids[(k * 7) % ids.length])
  for (const l of liens.values()) ecritures.push({ table: 'questionTags', fiche: l })
  return appliquer(ecritures, base)
}

describe('performance avec 300 tags et 6 000 liens (F3, T6)', () => {
  it('frappe toujours rapide ; renommer un tag de 500 questions ne réindexe que 501 documents', () => {
    const etat = etatTags()
    const index = new IndexRecherche()
    const construction = mesurer(() => index.synchroniser(etat))
    expect(index.taille).toBe(2000 + 1700 + 300)

    index.chercher('raison')
    const frappes = ['t', 'ta', 'tag', 'tag 0', 'sant', 'santé', 'snaté', 'tranhcer', 'conscience libre', 'zzzz']
    const durees = frappes.map((f) => mesurer(() => grouper(index.chercher(f))))
    const moyenne = durees.reduce((a, b) => a + b, 0) / durees.length
    expect(grouper(index.chercher('sante')).get('tag')!.length).toBeGreaterThan(0)

    const apres = appliquer(renommerTag(etat, 't0', 'Xylophonique'), etat)
    const renommage = mesurer(() => index.synchroniser(apres))
    expect(index.derniersChangements).toBe(501)
    expect(index.chercher('xylophonique', { types: ['question'] }).length).toBe(500)
    expect(index.chercher('xylophonique', { types: ['tag'] }).map((t) => t.id)).toEqual(['t0'])

    console.info(
      `[perf recherche tags] construction ${construction.toFixed(1)} ms · frappe moyenne ${moyenne.toFixed(1)} ms · ` +
        `pire ${Math.max(...durees).toFixed(1)} ms · renommage (500 questions) ${renommage.toFixed(1)} ms`,
    )
    expect(moyenne).toBeLessThan(25)
    expect(Math.max(...durees)).toBeLessThan(60)
    expect(renommage).toBeLessThan(construction)
    expect(construction).toBeLessThan(2500)
  })
})
