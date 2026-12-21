/** Textes de la case « C'est ma réponse n°1 » et du message de confirmation (CA-19, Design D7). */
import { classementEffectif, nombreClassees, sansReponse } from '../../domain/classement'
import type { Etat } from '../../domain/etat'
import { questionDansFilVert } from '../../domain/filVert'
import { texteReponse } from '../../domain/reponses'
import { couper, surUneLigne } from '../../ui/texte'
import { JSNP } from '../../db/types'

/** Cochée d'office seulement quand la question n'a encore aucune réponse (ni classée ni écartée). */
export const caseN1ParDefaut = (etat: Etat, questionId: string): boolean => sansReponse(etat, questionId)

/** Aide sous la case, selon son état. */
export function aideCaseN1(etat: Etat, questionId: string, coche: boolean): string {
  const apresJsnp = 'Elle arrivera après « Je ne sais pas encore ». Tu pourras la classer avec Réordonner.'
  if (sansReponse(etat, questionId))
    // « Pas encore répondue » (F3) : pas de « Je ne sais pas encore » à dépasser tant qu'il n'y a aucune réponse.
    return coche ? 'Ce sera ta réponse n°1. Décoche si elle ne te convainc pas encore.' : apresJsnp
  // Seulement des réponses écartées : elle serait la seule classée, mais derrière « Je ne sais pas encore ».
  if (!coche && nombreClassees(etat, questionId) === 0) return apresJsnp
  if (!coche) return `Elle arrivera en dernier (n°${nombreClassees(etat, questionId) + 1}). Tu pourras la classer avec Réordonner.`
  const tete = classementEffectif(etat, questionId).ordre[0]
  if (tete === JSNP) return 'Elle passera devant « Je ne sais pas encore ».'
  return `Elle passera devant « ${couper(surUneLigne(texteReponse(etat, tete)), 60)} » (ta n°1 actuelle).`
}

/** Message après l'ajout (calculé sur l'état d'avant l'écriture). */
export function messageAjout(etat: Etat, questionId: string, enN1: boolean, verbe: 'Ajoutée' | 'Rangée' = 'Ajoutée'): string {
  if (!enN1) return `${verbe} en dernier du classement`
  return questionDansFilVert(etat, questionId) ? `${verbe} en n°1 : elle entre dans ton fil vert` : `${verbe} en n°1`
}
