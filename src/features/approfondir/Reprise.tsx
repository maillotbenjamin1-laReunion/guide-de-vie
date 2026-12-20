import { useEffect, useLayoutEffect, useRef } from 'react'
import { lireSession } from '../../db/etat'
import { useNavigation } from '../../ui/Navigation'
import { CHEMIN_APPROFONDIR, marquerReprise } from './reprise'

/**
 * Au démarrage de l'appli : s'il reste une session Approfondir, ouvrir l'écran Approfondir (CA-42, SPEC §4).
 * Monté une seule fois dans la coquille ; ne fait rien s'il n'y a pas de session.
 */
export function RepriseAuDemarrage() {
  const { chemin, aller } = useNavigation()
  const cheminCourant = useRef(chemin)
  useLayoutEffect(() => {
    cheminCourant.current = chemin
  })
  const fait = useRef(false)
  useEffect(() => {
    if (fait.current) return
    fait.current = true
    void lireSession().then((s) => {
      if (!s) return
      marquerReprise()
      if (cheminCourant.current !== CHEMIN_APPROFONDIR) aller(CHEMIN_APPROFONDIR)
    })
  }, [aller])
  return null
}
