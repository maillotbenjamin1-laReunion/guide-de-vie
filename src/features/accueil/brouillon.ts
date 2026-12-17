/**
 * Brouillon de la saisie express dans `sessionStorage` (propre à l'onglet / à l'appli installée,
 * conservé au rechargement, effacé à la fermeture). Écrit à chaque frappe : aucun besoin
 * d'intercepter le rechargement (`beforeunload`/`pagehide` ne sont pas fiables sur iOS).
 * Stockage indisponible ou plein : on continue sans brouillon, sans erreur.
 */
import { texteDeSession } from '../../ui/session'

export const CLE_BROUILLON = 'guide-de-vie:brouillon-saisie'

export const brouillon = texteDeSession(CLE_BROUILLON)
