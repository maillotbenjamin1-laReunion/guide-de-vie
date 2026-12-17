/**
 * Test de performance (plan, étape 6 ; CA-48 : < 100 ms pour 2 000 éléments sur iPhone).
 * L'ordinateur de test est plus rapide qu'un iPhone : on exige ici une marge (≤ 25 ms par frappe en moyenne)
 * pour garder de la place pour un téléphone 3 à 4 fois plus lent.
 */
import { describe, expect, it } from 'vitest'
import { RACINE, type Idee, type Question, type Rattachement, type Reponse, type ReponseVersion } from '../db/types'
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
