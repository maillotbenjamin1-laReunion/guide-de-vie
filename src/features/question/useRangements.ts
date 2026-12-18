/** Écritures partagées des rangements (CA-28, CA-29) : placement d'office des questions sans place. */
import { ecrire } from '../../db/ecrire'
import { RACINE } from '../../db/types'
import { ErreurAction, retraitRangement, type AvecPlacement } from '../../domain/actions'
import type { Etat } from '../../domain/etat'
import { useAttendreEtat, useDonnees } from '../../ui/Donnees'
import { avecPlacees } from '../accueil/textes'

const ECHEC = 'Pas enregistré. Réessaie.'
export const messageErreur = (e: unknown): string => (e instanceof ErreurAction ? e.message : ECHEC)
export const textesDe = (etat: Etat, ids: readonly string[]): string[] => ids.map((id) => etat.questions.get(id)?.texte ?? '')

/** Écrit une action avec placement d'office, attend l'affichage, puis donne le message (questions placées nommées). */
export function useEcrirePlacement() {
  const etat = useDonnees()
  const attendre = useAttendreEtat()
  return async (r: AvecPlacement, message: string): Promise<string> => {
    await ecrire(r.ecritures)
    await attendre(r.ecritures)
    return avecPlacees(message, textesDe(etat, r.placees))
  }
}

/** Retrait immédiat quand la question est rangée ailleurs (renvoie le message à afficher). */
export function useRetirerAilleurs() {
  const etat = useDonnees()
  const ecrirePlacement = useEcrirePlacement()
  return (questionId: string, parentId: string): Promise<string> =>
    ecrirePlacement(
      retraitRangement(etat, questionId, parentId),
      parentId === RACINE ? 'Retirée des grandes questions' : "Retirée d'ici",
    )
}
