/**
 * Accès à l'écran Historique d'une question (`#/q/:id/historique`, CA-30). Ce fichier est dans le bundle d'entrée ;
 * l'écran est un **chunk paresseux** (`./Historique`, F5 P1 : place pour « Ma situation » dans le budget du bundle
 * d'entrée), préchargé quand l'écran Question est affiché, pour s'ouvrir en général sans délai. `domain/historique.ts`
 * reste dans l'entrée (compteur de l'écran Question, historique de l'écran Réponse).
 */
import { creerChargeur } from '../../ui/chargeur'

export const chargeurHistorique = creerChargeur(() => import('./Historique'))
