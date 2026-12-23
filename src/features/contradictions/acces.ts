/**
 * Accès à l'écran Contradictions (`#/contradictions`, CA-38, F6 CA-105). Ce fichier est dans le bundle d'entrée ;
 * l'écran est un **chunk paresseux** (`./Contradictions`, F6 C1 : place dans le budget du bundle d'entrée), préchargé
 * quand la ligne « Contradictions (N) » du Fil vert ou le bandeau de l'Accueil est affiché, pour s'ouvrir sans délai.
 */
import { creerChargeur } from '../../ui/chargeur'

export const chargeurContradictions = creerChargeur(() => import('./Contradictions'))
