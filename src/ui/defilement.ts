/**
 * Défilement demandé pour l'écran d'arrivée (F5, DP7) : après « Terminer » d'Approfondir qui a remplacé la question de
 * départ, l'écran où l'on revient fait défiler jusqu'à la première question créée (ligne `[data-question]`), le focus
 * restant sur son `h1`. Une seule demande à la fois, prise (et oubliée) par le premier `Ecran` qui s'affiche ensuite.
 */
let enAttente: string | null = null

export function defilerALArrivee(questionId: string): void {
  enAttente = questionId
}

/** Prend la demande en cours (et l'oublie). */
export function prendreDefilement(): string | null {
  const q = enAttente
  enAttente = null
  return q
}

/** Fait défiler `zone` jusqu'à la ligne de la question (au plus près : rien ne bouge si elle est déjà visible). */
export function defilerVersQuestion(zone: HTMLElement, questionId: string): boolean {
  const ligne = zone.querySelector<HTMLElement>(`[data-question="${CSS.escape(questionId)}"]`)
  if (!ligne || typeof ligne.scrollIntoView !== 'function') return false
  ligne.scrollIntoView({ block: 'nearest' })
  return true
}
