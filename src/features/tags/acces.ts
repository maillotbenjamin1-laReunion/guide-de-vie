/**
 * Accès aux écrans des tags (F3, T5 : écran Tags `#/tags`, vue Tag `#/tags/:id`). Ce fichier est dans le bundle
 * d'entrée ; les écrans eux-mêmes sont un **chunk paresseux** (`./Ecrans`), préchargé quand un accès est affiché
 * (ligne « Tags (N) » de l'Accueil, puces d'une question) pour s'ouvrir sans délai.
 */
import { creerChargeur } from '../../ui/chargeur'

export const chargeurEcransTags = creerChargeur(() => import('./Ecrans'))
