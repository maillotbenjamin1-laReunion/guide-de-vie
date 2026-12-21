import { useState } from 'react'
import { useSuiviSauvegarde } from '../../db/etat'
import { bandeauSauvegarde } from '../../domain/sauvegarde'
import { useExporter } from '../sauvegarde/useExporter'
import { Feuille } from '../../ui/Feuille'
import { Icone } from '../../ui/Icone'
import { estInstallee, estIOS } from '../../ui/plateforme'
import { typo } from '../../ui/texte'

/**
 * CA-13 : appli ouverte dans un onglet Safari sur iOS (pas en mode installé).
 * Sur iOS, l'appli installée a un stockage séparé de Safari.
 */
export function BandeauSafari() {
  const [visible] = useState(() => estIOS() && !estInstallee())
  const [aide, setAide] = useState(false)
  if (!visible) return null
  return (
    <>
      <div className="alerte">
        <Icone nom="alerte" />
        <p>{typo("Safari : ces données sont séparées de l'appli installée.")}</p>
        <button type="button" className="btn" onClick={() => setAide(true)}>
          Comment installer
        </button>
      </div>
      {aide && (
        <Feuille titre="Installer l'appli" onFermer={() => setAide(false)}>
          <ol className="etapes">
            <li>Dans Safari, touche le bouton Partager (le carré avec une flèche vers le haut).</li>
            <li>Choisis « Sur l'écran d'accueil », puis « Ajouter ».</li>
            <li>Ouvre ensuite le Guide de vie depuis son icône, et notes-y tes vraies données.</li>
          </ol>
          <p className="note">
            Ce que tu as noté dans Safari n'apparaîtra pas dans l'appli installée. Pour le garder : Sauvegarde →
            Exporter ici, puis Fusionner ce fichier dans l'appli installée.
          </p>
          <button type="button" className="btn btn-plein" data-focus onClick={() => setAide(false)}>
            J'ai compris
          </button>
        </Feuille>
      )}
    </>
  )
}

/** CA-11 : plus de 7 jours sans export ET des modifications depuis → « Sauvegarder » en un tap. */
export function BandeauSauvegarde() {
  const suivi = useSuiviSauvegarde()
  const { exporter, enCours } = useExporter()
  const b = suivi ? bandeauSauvegarde(suivi) : null
  if (!b) return null
  return (
    <div className="alerte">
      <Icone nom="alerte" />
      <p>{b.jamais ? `Aucune sauvegarde depuis ${b.jours} jours` : `Dernière sauvegarde : il y a ${b.jours} jours`}</p>
      <button type="button" className="btn" disabled={enCours} onClick={() => void exporter()}>
        {enCours ? 'Préparation…' : 'Sauvegarder'}
      </button>
    </div>
  )
}
