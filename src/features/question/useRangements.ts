/** Écritures partagées des rangements (CA-28, CA-29) : placement d'office des questions sans place. */
import { RACINE } from '../../db/types'
import { ErreurAction, retraitRangement, type AvecPlacement } from '../../domain/actions'
import type { Etat } from '../../domain/etat'
import { useDonnees } from '../../ui/Donnees'
import { avecPlacees } from '../accueil/textes'
import { useEcritureControlee, type Issue } from '../contradictions/ecritureControlee'

const ECHEC = 'Pas enregistré. Réessaie.'
export const messageErreur = (e: unknown): string => (e instanceof ErreurAction ? e.message : ECHEC)
export const textesDe = (etat: Etat, ids: readonly string[]): string[] => ids.map((id) => etat.questions.get(id)?.texte ?? '')

/** Résultat d'une écriture de rangement : son issue (alerte de contradiction) et le message à afficher. */
export interface Ecrit {
  issue: Issue
  /** Message à afficher si `issue === 'ecrit'` (les autres cas ont déjà leur message). */
  message: string
}

/**
 * Écrit une action avec placement d'office, attend l'affichage, puis donne le message (questions placées nommées).
 * Une question placée dans les grandes questions fait entrer sa n°1 dans le fil vert : l'écriture est simulée
 * d'abord (alerte de contradiction, CA-37).
 */
export function useEcrirePlacement() {
  const etat = useDonnees()
  const ecrireControle = useEcritureControlee()
  return async (r: AvecPlacement, message: string): Promise<Ecrit> => {
    const complet = avecPlacees(message, textesDe(etat, r.placees))
    const issue = await ecrireControle(r.ecritures, { origine: { type: 'changement' }, message: complet })
    return { issue, message: complet }
  }
}

/** Retrait immédiat quand la question est rangée ailleurs. */
export function useRetirerAilleurs() {
  const etat = useDonnees()
  const ecrirePlacement = useEcrirePlacement()
  return (questionId: string, parentId: string): Promise<Ecrit> =>
    ecrirePlacement(
      retraitRangement(etat, questionId, parentId),
      parentId === RACINE ? 'Retirée des grandes questions' : "Retirée d'ici",
    )
}
