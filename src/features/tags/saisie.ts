/**
 * Logique pure de la feuille « Tags de la question » (F3, T4 ; SPEC CA-62, CA-63, Design DT6, DT10) : options
 * proposées pour un texte saisi, décision de la touche Entrée, partie trouvée à surligner, textes.
 */
import type { Tag } from '../../db/types'
import type { Etat } from '../../domain/etat'
import { normaliser } from '../../domain/recherche'
import {
  compteurs,
  longueurNom,
  nettoyerNomTag,
  NOM_TAG_MAX,
  normaliserTag,
  suggestions,
  tagsDeCle,
  tagsDeLaQuestion,
  verifierNomTag,
} from '../../domain/tags'

/** Au plus 5 tags proposés, puis « Créer » (DT6). */
export const SUGGESTIONS_MAX = 5

export type Option =
  | { type: 'tag'; tag: Tag; nb: number }
  /** `longueur` : nom trop long (option désactivée, « 40 caractères maximum (45) »). */
  | { type: 'creer'; nom: string; longueur?: number }

export interface Saisie {
  /** Nom nettoyé (ce qui serait créé) et sa clé. */
  nom: string
  cle: string
  /** Tags proposés (au plus 5, ordre de CA-62) puis « Créer » en dernier s'il y a lieu. */
  options: Option[]
  /** Tag de même clé déjà sur la question (aucune option pour lui, la ligne d'état le dit). */
  deja: Tag | null
}

export const optionActivable = (o: Option): boolean => o.type === 'tag' || o.longueur === undefined

/** Options et état de la saisie `texte` pour la question `questionId`. */
export function lireSaisie(texte: string, questionId: string, etat: Etat): Saisie {
  const nom = nettoyerNomTag(texte)
  const cle = normaliserTag(nom)
  if (!cle) return { nom, cle, options: [], deja: null }
  const s = suggestions(texte, questionId, etat)
  const n = compteurs(etat)
  const options: Option[] = s.tags.slice(0, SUGGESTIONS_MAX).map((tag) => ({ type: 'tag', tag, nb: n.get(tag.id) ?? 0 }))
  if (s.creer) options.push({ type: 'creer', nom: s.creer })
  else if (verifierNomTag(nom) === 'trop-long' && tagsDeCle(etat, cle).length === 0)
    options.push({ type: 'creer', nom, longueur: longueurNom(nom) })
  const deja = tagsDeLaQuestion(etat, questionId).find((t) => t.cle === cle) ?? null
  return { nom, cle, options, deja }
}

export const messageDeja = (t: Tag): string => `« ${t.nom} » est déjà sur cette question.`
export const messageTropLong = `${NOM_TAG_MAX} caractères maximum.`

export type DecisionEntree =
  | { type: 'ajouter'; tag: Tag }
  | { type: 'creer'; nom: string }
  | { type: 'message'; texte: string }
  | { type: 'rien' }

/**
 * Touche Entrée sans option active (CA-63 révisé, I2) : s'il y a des tags proposés, Entrée ajoute l'équivalent
 * exact s'il existe, sinon ne crée rien et le dit ; sans aucun tag proposé, Entrée crée le tag.
 */
export function decisionEntree(s: Saisie): DecisionEntree {
  if (!s.cle) return { type: 'rien' }
  const tags = s.options.flatMap((o) => (o.type === 'tag' ? [o.tag] : []))
  const creer = s.options.find((o) => o.type === 'creer')
  if (tags.length) {
    const exact = tags.find((t) => t.cle === s.cle)
    if (exact) return { type: 'ajouter', tag: exact }
    if (s.deja) return { type: 'message', texte: messageDeja(s.deja) }
    if (creer && creer.longueur === undefined)
      return { type: 'message', texte: `Choisis un tag proposé ou « Créer « ${creer.nom} » ».` }
    return { type: 'message', texte: 'Choisis un tag proposé.' }
  }
  if (creer && creer.longueur === undefined) return { type: 'creer', nom: creer.nom }
  if (s.deja) return { type: 'message', texte: messageDeja(s.deja) }
  if (creer) return { type: 'message', texte: messageTropLong }
  return { type: 'rien' }
}

/**
 * Découpe `nom` en [avant, trouvé, après] autour de la première occurrence de `cle` (comparaison sans casse ni
 * accents, œ = oe), ou `null` si `cle` n'y figure pas (approchants). Les positions sont celles du texte d'origine.
 */
export function partieTrouvee(nom: string, cle: string): [string, string, string] | null {
  if (!cle) return null
  const car = Array.from(nom)
  let plat = ''
  const origine: number[] = [] // pour chaque caractère de `plat`, l'indice du caractère d'origine
  car.forEach((c, i) => {
    for (const x of normaliser(c)) {
      plat += x
      origine.push(i)
    }
  })
  const debut = plat.indexOf(cle)
  if (debut < 0) return null
  const de = origine[debut]
  const a = origine[debut + cle.length - 1] + 1
  return [car.slice(0, de).join(''), car.slice(de, a).join(''), car.slice(a).join('')]
}

/** « 12 questions » / « 1 question » / « aucune question » (DT6). */
export const nbQuestions = (n: number): string => (n === 0 ? 'aucune question' : n === 1 ? '1 question' : `${n} questions`)

/** Annonce du nombre de suggestions (DT10), lue 500 ms après la dernière frappe ; vide s'il n'y a rien à dire. */
export function annonceSuggestions(s: Saisie): string {
  if (!s.cle) return ''
  const nbTags = s.options.filter((o) => o.type === 'tag').length
  if (nbTags) return nbTags === 1 ? '1 tag proposé' : `${nbTags} tags proposés`
  const creer = s.options.find((o) => o.type === 'creer')
  if (creer && creer.longueur === undefined) return `Aucun tag proche, tu peux créer « ${creer.nom} »`
  return ''
}
