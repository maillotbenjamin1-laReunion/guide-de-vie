import { texteDeSession } from '../../ui/session'

/** La recherche en cours survit à l'ouverture d'un résultat et au retour (et au rechargement). */
export const requeteGardee = texteDeSession('guide-de-vie:recherche')
