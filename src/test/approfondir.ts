/** État de test d'Approfondir (tests unitaires seulement). */
import { construireEtat, type Etat } from '../domain/etat'
import { donneesDepuisEtat } from '../domain/sauvegarde'
import { graphe } from './graphe'

export const TEXTES_QUESTIONS: Record<string, string> = {
  machine: 'L’être humain n’est-il qu’une machine biologique ?',
  libre: 'Avons-nous un libre arbitre ?',
  vrai: 'Comment sait-on qu’une chose est vraie ?',
  vivre: 'Comment bien vivre ?',
}

export const TEXTES_REPONSES: Record<string, string> = {
  m1: 'Non : la conscience dépasse la chimie du cerveau',
  m2: 'Oui, nous sommes des machines très complexes',
  l1: 'Non, tout est déterminé',
  l2: 'Oui, nous choisissons vraiment',
  v1: 'Quand elle résiste aux tests',
  w1: 'Prendre soin de quelques proches',
}

/**
 * - machine : m1 (n°1), m2, puis « ? » ; libre : l1 (n°1), l2 ; vrai : v1 ; vivre : w1.
 * Fil vert hors « machine » : F1 = l1, F2 = v1, F3 = w1.
 */
export function etatApprofondir(): Etat {
  const e = graphe({
    racines: ['machine', 'libre', 'vrai', 'vivre'],
    reponses: { machine: ['m1', 'm2'], libre: ['l1', 'l2'], vrai: ['v1'], vivre: ['w1'] },
    sous: {},
  })
  const d = donneesDepuisEtat(e)
  d.questions = d.questions.map((q) => ({ ...q, texte: TEXTES_QUESTIONS[q.id] ?? q.texte }))
  d.reponseVersions = d.reponseVersions.map((v) => ({ ...v, texte: TEXTES_REPONSES[v.reponseId] ?? v.texte }))
  return construireEtat(d)
}
