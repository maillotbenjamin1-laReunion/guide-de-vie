import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { importerEnFusion } from '../../db/ecrire'
import { useSuiviSauvegarde } from '../../db/etat'
import { stockageProtege } from '../../db/stockage'
import { fmtJourAnnee, ilYA } from '../../domain/dates'
import { lireFichier, nomFichierExport, TAILLE_MAX_OCTETS, type FichierExport } from '../../domain/sauvegarde'
import { Ecran } from '../../ui/Ecran'
import { Icone } from '../../ui/Icone'
import { estInstallee } from '../../ui/plateforme'
import { useToast } from '../../ui/Toast'
import { lireTexte } from './fichier'
import { messageFusion, pluriel } from './messages'
import { ConfirmerRemplacement } from './ConfirmerRemplacement'
import { useExporter } from './useExporter'

type Mode = 'fusion' | 'remplacer'

/** Écran Sauvegarde (CA-6 à CA-12, Design D5, schéma §9). */
export function Sauvegarde() {
  const suivi = useSuiviSauvegarde()
  const toast = useToast()
  const { exporter, enCours } = useExporter()
  const [protege, setProtege] = useState<boolean | null | undefined>(undefined)
  const [installee] = useState(() => estInstallee())
  const [erreur, setErreur] = useState<string | null>(null)
  const [resultat, setResultat] = useState<string | null>(null)
  const [importEnCours, setImportEnCours] = useState(false)
  const [remplacement, setRemplacement] = useState<{ fichier: FichierExport; nom: string } | null>(null)
  const champFichier = useRef<HTMLInputElement>(null)
  const mode = useRef<Mode>('fusion')

  useEffect(() => {
    let actif = true
    void stockageProtege().then((p) => actif && setProtege(p))
    return () => {
      actif = false
    }
  }, [])

  function choisirFichier(m: Mode) {
    mode.current = m
    champFichier.current?.click()
  }

  async function surFichier(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]
    // Permet de choisir à nouveau le même fichier.
    e.target.value = ''
    if (!f) return
    setErreur(null)
    setResultat(null)
    if (f.size > TAILLE_MAX_OCTETS) {
      setErreur('Ce fichier est trop gros pour être une sauvegarde du Guide de vie.')
      return
    }
    setImportEnCours(true)
    try {
      let texte: string
      try {
        texte = await lireTexte(f)
      } catch {
        setErreur("Impossible de lire ce fichier. Réessaie, ou choisis-en un autre.")
        return
      }
      const lecture = lireFichier(texte)
      if (!lecture.ok) {
        setErreur(lecture.message)
        return
      }
      if (mode.current === 'remplacer') {
        setRemplacement({ fichier: lecture.fichier, nom: f.name })
        return
      }
      try {
        const bilan = await importerEnFusion(lecture.fichier)
        const m = messageFusion(bilan.ajouts, bilan.misesAJour)
        setResultat(m)
        toast(m)
      } catch {
        setErreur('La fusion a échoué. Réessaie.')
      }
    } finally {
      setImportEnCours(false)
    }
  }

  const jamais = suivi && !suivi.derniereSauvegardeLe
  const modifs = suivi?.modifsDepuisSauvegarde ?? 0

  return (
    <Ecran titre="Sauvegarde">
      <section className="carte carte-pad" aria-labelledby="sv-derniere">
        <p className="doux" id="sv-derniere">
          Dernière sauvegarde :
        </p>
        {suivi === undefined ? (
          <p className="lq">…</p>
        ) : jamais ? (
          <p className="lq sv-date attention-texte">Jamais sauvegardé</p>
        ) : (
          <p className="lq sv-date">
            {fmtJourAnnee(suivi.derniereSauvegardeLe!)} ({ilYA(suivi.derniereSauvegardeLe!)})
          </p>
        )}
        {suivi && (
          <p className="doux">
            {modifs === 0
              ? 'Aucun changement non sauvegardé'
              : `${pluriel(modifs, 'changement')} non sauvegardé${modifs > 1 ? 's' : ''}`}
          </p>
        )}
        <button
          type="button"
          className="btn btn-principal btn-plein sv-action"
          disabled={enCours}
          onClick={() => void exporter()}
        >
          {enCours ? 'Préparation…' : 'Exporter maintenant'}
        </button>
        <p className="petit doux sv-aide">
          Crée {nomFichierExport()} → à enregistrer dans Fichiers, iCloud Drive, ou à t'envoyer par mail.
        </p>
      </section>

      <section className="carte carte-pad" aria-labelledby="sv-importer">
        <h2 className="section-titre" id="sv-importer">
          Importer un fichier
        </h2>
        {erreur && (
          <div className="alerte sv-message" role="alert">
            <Icone nom="alerte" />
            <p>
              {erreur} Rien n'a été modifié.
            </p>
          </div>
        )}
        {resultat && (
          <p className="note sv-message" role="status">
            {resultat}
          </p>
        )}
        <button
          type="button"
          className="btn btn-plein sv-action"
          disabled={importEnCours}
          onClick={() => choisirFichier('fusion')}
        >
          Fusionner avec mes données
        </button>
        <p className="petit doux sv-aide">Ajoute ce qui manque, ne perd rien.</p>
        <button
          type="button"
          className="btn btn-plein btn-danger sv-action"
          disabled={importEnCours}
          onClick={() => choisirFichier('remplacer')}
        >
          Tout remplacer
        </button>
        <p className="petit doux sv-aide">On te propose d'abord d'exporter l'état actuel.</p>
        <input
          ref={champFichier}
          type="file"
          accept=".json,application/json"
          className="sr"
          tabIndex={-1}
          aria-hidden="true"
          data-testid="champ-fichier"
          onChange={(e) => void surFichier(e)}
        />
      </section>

      <section className="carte carte-pad petit" aria-label="Protection des données">
        <p>
          Stockage protégé : <strong>{protege === undefined ? '…' : protege ? 'oui ✓' : 'non'}</strong>
        </p>
        <p className="sv-ligne">
          Appli installée sur l'écran d'accueil : <strong>{installee ? 'oui ✓' : 'non'}</strong>
        </p>
        {protege === null && (
          <p className="doux sv-ligne">Le navigateur ne le permet qu'en https (pas sur une adresse http locale).</p>
        )}
        {!installee && (
          <p className="doux sv-ligne">
            Sur iPhone, installe l'appli (Safari → Partager → Sur l'écran d'accueil) : ses données sont mieux protégées.
            Exporte quand même régulièrement.
          </p>
        )}
      </section>

      {remplacement && (
        <ConfirmerRemplacement
          fichier={remplacement.fichier}
          nom={remplacement.nom}
          onFermer={() => setRemplacement(null)}
          onFait={() => {
            setRemplacement(null)
            setResultat('Données remplacées par celles du fichier.')
            toast('Données remplacées')
          }}
        />
      )}
    </Ecran>
  )
}
