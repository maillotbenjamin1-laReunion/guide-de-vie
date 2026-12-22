/**
 * Accès aux écrans des tags (F3, T5 : écran Tags `#/tags`, vue Tag `#/tags/:id`). Ce fichier est dans le bundle
 * d'entrée ; les écrans eux-mêmes sont un **chunk paresseux** (`./Ecrans`), préchargé quand un accès est affiché
 * (ligne « Tags (N) » de l'Accueil, puces d'une question) pour s'ouvrir sans délai.
 */
import { creerChargeur } from '../../ui/chargeur'
import { texteDeSession } from '../../ui/session'

export const chargeurEcransTags = creerChargeur(() => import('./Ecrans'))

/**
 * Texte de « Filtrer les tags » (écran Tags), gardé au retour d'une vue Tag, comme le filtre des Astuces ; vidé quand on
 * arrive depuis l'Accueil (`ouvrirEcranTags`, Design phase 2 F3). Ici (bundle d'entrée) pour que l'Accueil le vide
 * sans charger le chunk.
 */
export const filtreTagsGarde = texteDeSession('guide-de-vie:filtre-tags')

/** Ouvre l'écran Tags depuis l'Accueil : filtre vidé. */
export function ouvrirEcranTags(aller: (chemin: string) => void): void {
  filtreTagsGarde.ecrire('')
  aller('/tags')
}
