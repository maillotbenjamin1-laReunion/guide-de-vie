/**
 * Défilement demandé pour l'écran d'arrivée (F5, DP7 ; F6, I7) : après « Terminer » d'Approfondir qui a remplacé la
 * question de départ, l'écran où l'on revient fait défiler jusqu'à la première question créée (ligne
 * `[data-question]`) ; après « Terminer » de « Chercher avec l'IA », l'écran Contradictions défile jusqu'à la première
 * paire ajoutée (carte `[data-contra]`). Le focus reste sur le `h1`. Une seule demande à la fois, prise (et oubliée)
 * par le premier `Ecran` qui s'affiche ensuite — sauf l'écran de chargement d'un chunk paresseux (`EcranParesseux`,
 * prop `garderDefilement`) : la demande attend l'écran chargé.
 */
let enAttente: string | null = null

/** Demande de défilement vers l'élément `[data-<attribut>="<id>"]` du prochain écran. */
export function defilerALArrivee(id: string, attribut: 'question' | 'contra' = 'question'): void {
  enAttente = `[data-${attribut}="${CSS.escape(id)}"]`
}

/** Prend la demande en cours (un sélecteur CSS) et l'oublie. */
export function prendreDefilement(): string | null {
  const q = enAttente
  enAttente = null
  return q
}

/**
 * Fait défiler `zone` jusqu'à l'élément demandé, aligné en haut (même s'il est déjà visible : on voit ce qui a été
 * ajouté en premier, suivi du reste), à `scroll-margin-top` près (base.css : sous le toast qui s'affiche au retour).
 * Seule `zone` défile : `scrollIntoView({ block: 'start' })` ferait aussi défiler `.app` (overflow hidden, mais
 * défilable par script) et le document quand l'élément est en fin de liste, ce qui sortait l'en-tête de l'écran.
 */
export function defilerVers(zone: HTMLElement, selecteur: string): boolean {
  const ligne = zone.querySelector<HTMLElement>(selecteur)
  if (!ligne) return false
  const marge = parseFloat(getComputedStyle(ligne).scrollMarginTop) || 0
  zone.scrollTop += ligne.getBoundingClientRect().top - zone.getBoundingClientRect().top - marge
  return true
}
