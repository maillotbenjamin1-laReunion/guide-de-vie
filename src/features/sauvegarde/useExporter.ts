import { useCallback, useRef, useState } from 'react'
import { marquerSauvegarde } from '../../db/ecrire'
import { construireExport, donneesDepuisEtat, nomFichierExport, serialiser } from '../../domain/sauvegarde'
import { useDonnees, useModifsDeLEtat } from '../../ui/Donnees'
import { estTactile } from '../../ui/plateforme'
import { useToast } from '../../ui/Toast'
import { exporterFichier, telechargerParLien, type OutilsExport, type ResultatExport } from './fichier'

function outilsDuNavigateur(): OutilsExport {
  const n = navigator as Navigator & Partial<Pick<Navigator, 'share' | 'canShare'>>
  return {
    share: typeof n.share === 'function' ? (d) => n.share!(d) : undefined,
    canShare: typeof n.canShare === 'function' ? (d) => n.canShare!(d) : undefined,
    preferePartage: estTactile(),
    telecharger: telechargerParLien,
  }
}

export type ResultatExportUI = ResultatExport | 'echec'

/**
 * Export de toutes les données (CA-6), depuis l'écran Sauvegarde, le bandeau de l'Accueil
 * ou avant « Tout remplacer ». Le fichier est construit depuis l'état en mémoire, sans attendre
 * la base, pour garder le geste de l'utilisateur (exigé par la feuille de partage iOS).
 */
export function useExporter(): { exporter: () => Promise<ResultatExportUI>; enCours: boolean } {
  const etat = useDonnees()
  const modifs = useModifsDeLEtat()
  const toast = useToast()
  const [enCours, setEnCours] = useState(false)
  const verrou = useRef(false)

  const exporter = useCallback(async (): Promise<ResultatExportUI> => {
    if (verrou.current) return 'annule'
    verrou.current = true
    setEnCours(true)
    try {
      const maintenant = new Date()
      // Compteur lu dans la même transaction que `etat` : exactement les modifications contenues dans ce fichier.
      const modifsExportees = modifs
      const contenu = serialiser(construireExport(donneesDepuisEtat(etat), maintenant.toISOString()))
      const nom = nomFichierExport(maintenant)
      let resultat: ResultatExport
      try {
        resultat = await exporterFichier(nom, contenu, outilsDuNavigateur())
      } catch {
        toast("L'export a échoué. Réessaie.")
        return 'echec'
      }
      if (resultat === 'annule') return resultat
      try {
        await marquerSauvegarde(maintenant.toISOString(), undefined, modifsExportees)
      } catch {
        // Le fichier est produit ; seul le suivi n'a pas pu être noté (le bandeau restera).
      }
      toast(resultat === 'partage' ? 'Sauvegarde exportée' : `Fichier téléchargé : ${nom}`)
      return resultat
    } finally {
      verrou.current = false
      setEnCours(false)
    }
  }, [etat, modifs, toast])

  return { exporter, enCours }
}
