import { texteDeSession } from '../../ui/session'

/** Le filtre de l'onglet Astuces survit à l'ouverture d'une astuce et au retour (et au rechargement). */
export const filtreGarde = texteDeSession('guide-de-vie:filtre-astuces')

/** Lignes affichées d'un coup (SPEC §6 « listes > 500 éléments paginées ») ; « Afficher plus » pour la suite. */
export const PAR_PAGE = 100

/** Message après un nouveau lien « soutient », des deux côtés (CA-47). */
export const MESSAGE_SOUTIEN = "L'astuce soutient maintenant cette réponse"
