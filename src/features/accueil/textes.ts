import { couper, surUneLigne } from '../../ui/texte'

const cite = (t: string): string => `« ${couper(surUneLigne(t), 40)} »`

/** « « A » », « « A » et « B » », « « A », « B », « C » et 2 autres ». */
export function listeCitee(textes: readonly string[]): string {
  const c = textes.slice(0, 3).map(cite)
  const reste = textes.length - c.length
  if (reste > 0) return `${c.join(', ')} et ${reste} autre${reste > 1 ? 's' : ''}`
  if (c.length <= 1) return c.join('')
  return `${c.slice(0, -1).join(', ')} et ${c[c.length - 1]}`
}

/** Sous-questions qui n'ont pas d'autre endroit : où elles iront (confirmation, CA-29). */
export function phraseOrphelins(textes: readonly string[]): string {
  if (textes.length === 0) return ''
  return textes.length === 1
    ? ` Sa sous-question ${listeCitee(textes)} n'est rangée nulle part ailleurs : elle ira dans tes grandes questions.`
    : ` Ses sous-questions ${listeCitee(textes)} ne sont rangées nulle part ailleurs : elles iront dans tes grandes questions.`
}

/** Ce qui sera masqué (CA-29 : la confirmation le dit). */
export function phraseSuppression(texte: string, nbReponses: number, orphelins: readonly string[] = []): string {
  const avec = nbReponses === 0 ? '' : nbReponses === 1 ? ', avec sa réponse' : `, avec ses ${nbReponses} réponses`
  return `« ${couper(surUneLigne(texte), 80)} » sera masquée${avec}. Rien n'est effacé : elle reste dans tes sauvegardes.${phraseOrphelins(orphelins)}`
}

/** Après coup : les questions placées d'office dans les grandes questions (CA-29 : le message les nomme). */
export function messagePlacees(textes: readonly string[]): string {
  if (textes.length === 0) return ''
  return textes.length === 1
    ? `${listeCitee(textes)} n'avait plus de place : elle est dans tes grandes questions.`
    : `${listeCitee(textes)} n'avaient plus de place : elles sont dans tes grandes questions.`
}

/** Message de confirmation suivi, s'il y en a, des questions placées d'office. */
export const avecPlacees = (message: string, textes: readonly string[]): string =>
  textes.length ? `${message}. ${messagePlacees(textes)}` : message
