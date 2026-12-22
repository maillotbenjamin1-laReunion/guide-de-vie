/**
 * Accès à la liste « Pas encore répondues » (`#/pas-repondues`, F3 T2). Ce fichier est dans le bundle d'entrée ; l'écran
 * est un **chunk paresseux** (`./PasRepondues`, relecture F3 : marge sur le budget du bundle d'entrée), préchargé quand
 * la ligne « Pas encore répondues (N) » de l'Accueil est affichée, pour s'ouvrir sans délai.
 */
import { creerChargeur } from '../../ui/chargeur'

export const chargeurPasRepondues = creerChargeur(() => import('./PasRepondues'))
