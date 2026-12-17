/**
 * Brouillon de la feuille « Réordonner » (CA-20, CA-22, Design D4) : logique pure, sans React.
 * Rien n'est écrit tant que B n'a pas touché « Terminé » puis répondu au « Pourquoi ? ».
 */
import { JSNP } from '../../db/types'
import type { Classement } from '../../domain/classement'

export interface Brouillon {
  /** Ids de réponses + `'?'`, du plus au moins convaincant. */
  ordre: string[]
  /** Réponses à écarter à l'enregistrement (« Seront écartées », « Garder » les remet). */
  aEcarter: string[]
}

export const brouillonDepuis = (c: Classement): Brouillon => ({ ordre: [...c.ordre], aEcarter: [] })

/** Monte (-1) ou descend (+1) une ligne ; inchangé aux extrémités. */
export function deplacer(b: Brouillon, x: string, sens: -1 | 1): Brouillon {
  const i = b.ordre.indexOf(x)
  const j = i + sens
  if (i < 0 || j < 0 || j >= b.ordre.length) return b
  const ordre = [...b.ordre]
  ;[ordre[i], ordre[j]] = [ordre[j], ordre[i]]
  return { ...b, ordre }
}

/** « Écarter » (jamais « Je ne sais pas encore ») : la ligne passe dans « Seront écartées ». */
export function ecarter(b: Brouillon, x: string): Brouillon {
  if (x === JSNP || !b.ordre.includes(x)) return b
  return { ordre: b.ordre.filter((y) => y !== x), aEcarter: [...b.aEcarter, x] }
}

/** « Garder » : la réponse revient en dernier. */
export function garder(b: Brouillon, x: string): Brouillon {
  if (!b.aEcarter.includes(x)) return b
  return { ordre: [...b.ordre, x], aEcarter: b.aEcarter.filter((y) => y !== x) }
}

/** Le brouillon diffère-t-il du classement de départ ? (Sinon « Terminé » ferme sans rien demander.) */
export const aChange = (b: Brouillon, initial: Classement): boolean =>
  b.aEcarter.length > 0 || b.ordre.length !== initial.ordre.length || b.ordre.some((x, i) => x !== initial.ordre[i])

/** Classement à enregistrer : les écartées d'avant restent écartées. */
export const classementFinal = (b: Brouillon, initial: Classement): Classement => ({
  ordre: b.ordre,
  ecartees: [...initial.ecartees, ...b.aEcarter],
})

/** Rang affiché d'une ligne (« Je ne sais pas encore » ignoré), `null` pour « ? ». */
export function rangDans(ordre: readonly string[], x: string): number | null {
  if (x === JSNP) return null
  return ordre.slice(0, ordre.indexOf(x) + 1).filter((y) => y !== JSNP).length
}

/** Annonce VoiceOver après un déplacement : « « … » est maintenant en position 2, n°2. » (Design D4). */
export function annonceDeplacement(ordre: readonly string[], x: string, libelle: string): string {
  const position = ordre.indexOf(x) + 1
  const rang = rangDans(ordre, x)
  return `« ${libelle} » est maintenant en position ${position}${rang === null ? '' : `, n°${rang}`}.`
}

/**
 * Bouton qui doit garder le focus après un déplacement : la même flèche, sauf si la ligne atteint un bord
 * (la flèche se désactive) : le focus passe alors sur l'autre flèche (maquette, `roBouger`).
 */
export function flecheApres(ordre: readonly string[], x: string, sens: -1 | 1): -1 | 1 {
  const j = ordre.indexOf(x)
  return j === 0 || j === ordre.length - 1 ? (-sens as -1 | 1) : sens
}
