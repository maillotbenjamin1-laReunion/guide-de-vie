import { useState } from 'react'
import { remplacerTout } from '../../db/ecrire'
import { fmtJourAnnee } from '../../domain/dates'
import { nombreFiches, SCHEMA_VERSION, tablesDuFormat, type FichierExport } from '../../domain/sauvegarde'
import { tagsActifs } from '../../domain/tags'
import { useDonnees } from '../../ui/Donnees'
import { Feuille } from '../../ui/Feuille'
import { Icone } from '../../ui/Icone'
import { pluriel } from './messages'
import { useExporter } from './useExporter'
import { guillemets, typo } from '../../ui/texte'

interface Props {
  fichier: FichierExport
  nom: string
  onFermer: () => void
  onFait: () => void
}

/**
 * Confirmation de « Tout remplacer » (CA-10) : le fichier est déjà validé ; on propose
 * d'abord d'exporter l'état actuel, puis on remplace (une transaction : tout ou rien).
 */
export function ConfirmerRemplacement({ fichier, nom, onFermer, onFait }: Props) {
  const { exporter, enCours } = useExporter()
  const [exporte, setExporte] = useState(false)
  const [echec, setEchec] = useState(false)
  const [remplacementEnCours, setRemplacementEnCours] = useState(false)
  const n = nombreFiches(fichier.donnees)
  // Fichier d'un ancien format, sans tags (format 1) : « Tout remplacer » garde ceux de l'appareil (CA-74).
  const etat = useDonnees()
  const tagsGardes = !tablesDuFormat(fichier.formatOrigine).includes('tags') && tagsActifs(etat).length > 0
  // Fichier format 1 ou 2, sans « Ma situation » (F5) : prévenir seulement si l'appareil en a au moins une.
  const situationsPerdues =
    (fichier.formatOrigine ?? SCHEMA_VERSION) < 3 && [...etat.questions.values()].some((q) => !q.supprimeLe && q.contexte)

  async function exporterDabord() {
    const r = await exporter()
    if (r === 'partage' || r === 'telecharge') setExporte(true)
  }

  async function remplacer() {
    if (remplacementEnCours) return
    setRemplacementEnCours(true)
    setEchec(false)
    try {
      await remplacerTout(fichier)
      onFait()
    } catch {
      setEchec(true)
      setRemplacementEnCours(false)
    }
  }

  return (
    <Feuille titre="Tout remplacer ?" onFermer={onFermer} centre bloquante={remplacementEnCours}>
      <p>
        Toutes les données de cet appareil seront remplacées par celles du fichier{' '}
        <strong className="texte-libre">{guillemets(nom)}</strong> (exporté le {fmtJourAnnee(fichier.exporteLe)},{' '}
        {pluriel(n, 'élément')}).
      </p>
      {tagsGardes && <p>Tes tags sont conservés : ce fichier n'en contient pas.</p>}
      {situationsPerdues && <p>{typo('Les textes « Ma situation » de tes questions seront perdus : ce fichier n\'en contient pas.')}</p>}
      {n === 0 && (
        <div className="alerte">
          <Icone nom="alerte" />
          <p>Ce fichier ne contient aucune donnée : l'appli serait vide après le remplacement.</p>
        </div>
      )}
      {exporte ? (
        <p className="note" role="status">
          ✓ Tes données actuelles sont exportées.
        </p>
      ) : (
        <>
          <button
            type="button"
            className="btn btn-principal btn-plein"
            disabled={enCours || remplacementEnCours}
            onClick={() => void exporterDabord()}
          >
            {enCours ? 'Préparation…' : "1. Exporter d'abord mes données actuelles"}
          </button>
          <p className="petit doux">Recommandé : c'est ta seule copie si le fichier n'est pas le bon.</p>
        </>
      )}
      {echec && (
        <p className="erreur-champ" role="alert">
          Le remplacement a échoué. Rien n'a été modifié. Réessaie.
        </p>
      )}
      <button
        type="button"
        className={exporte ? 'btn btn-plein btn-principal btn-danger' : 'btn btn-plein btn-danger'}
        disabled={enCours || remplacementEnCours}
        onClick={() => void remplacer()}
      >
        {exporte ? '2. Remplacer maintenant' : 'Remplacer sans exporter'}
      </button>
      <button type="button" className="btn btn-plein" data-focus disabled={remplacementEnCours} onClick={onFermer}>
        Annuler
      </button>
    </Feuille>
  )
}
