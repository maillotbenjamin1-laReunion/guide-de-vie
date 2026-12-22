/**
 * Gérer un tag (F3, T7 ; CA-69 à CA-71, Design DT8) : menu « ⋯ » (Renommer · Fusionner avec… · Supprimer…), feuille
 * « Renommer », `SelecteurTag`, confirmations de fusion et de suppression. Utilisé par l'écran Tags (menu de chaque
 * ligne, « Les fusionner » des doublons) et par l'en-tête de la vue Tag. Aucune de ces actions ne touche au classement
 * ni au fil vert : écriture directe par `ecrire()`. Le parent décide de la suite (focus, navigation) via `onFait`.
 */
import { useEffect, useId, useRef, useState } from 'react'
import { ecrire } from '../../db/ecrire'
import type { Tag } from '../../db/types'
import { ErreurAction, ErreurNomTag, fusionnerTags, renommerTag, supprimerTag } from '../../domain/actions'
import type { Ecritures } from '../../domain/etat'
import { NOM_TAG_MAX, questionsDuTag } from '../../domain/tags'
import { useAttendreEtat, useDonnees } from '../../ui/Donnees'
import { Feuille } from '../../ui/Feuille'
import { guillemets } from '../../ui/texte'
import { useToast } from '../../ui/Toast'
import { useVerrou } from '../../ui/verrou'
import { questionsCommunes, texteDoublon, texteFusion, texteSuppression } from './gestion'
import { SelecteurTag } from './SelecteurTag'

const ECHEC = 'Pas enregistré. Réessaie.'

export type EtapeGestion =
  | { type: 'menu' }
  | { type: 'renommer' }
  | { type: 'choisir' }
  | { type: 'fusion'; cible: Tag; doublon?: boolean }
  | { type: 'supprimer' }

export type FaitGestion = { type: 'renomme' } | { type: 'fusionne'; cible: Tag } | { type: 'supprime' }

interface Props {
  tag: Tag
  /** Étape d'ouverture : le menu (« ⋯ ») ou directement la confirmation (« Les fusionner »). */
  initiale?: EtapeGestion
  /**
   * Vue du tag : après une fusion ou une suppression, l'écran est quitté (`onFait`) dès l'écriture faite, sans
   * attendre le nouvel état (sinon la vue afficherait un instant « Ce tag n'existe plus. »).
   */
  quitteApres?: boolean
  onFait: (f: FaitGestion) => void
  onFermer: () => void
}

function messageNom(e: ErreurNomTag): string {
  if (e.motif === 'vide') return 'À remplir.'
  if (e.motif === 'trop-long') return `${NOM_TAG_MAX} caractères maximum.`
  return `Un tag ${guillemets(e.tagExistant?.nom ?? '')} existe déjà.`
}

export function GestionTag({ tag, initiale = { type: 'menu' }, quitteApres = false, onFait, onFermer }: Props) {
  const etat = useDonnees()
  const attendre = useAttendreEtat()
  const toast = useToast()
  // Chaque succès ferme la feuille (le parent démonte ce composant) : le verrou n'est relâché qu'après un échec.
  const verrou = useVerrou()
  const [etape, setEtape] = useState<EtapeGestion>(initiale)
  const [echec, setEchec] = useState('')

  const aller = (e: EtapeGestion) => {
    setEchec('')
    setEtape(e)
  }

  async function executer(ecritures: () => Ecritures, fait: FaitGestion, message: string, quitter: boolean) {
    if (!verrou.prendre()) return
    try {
      const e = ecritures()
      if (e.length) {
        await ecrire(e)
        if (!quitter) await attendre(e)
      }
      onFait(fait)
      if (e.length) toast(message)
    } catch (err) {
      verrou.relacher()
      setEchec(err instanceof ErreurAction ? err.message : ECHEC)
    }
  }

  if (etape.type === 'renommer')
    return (
      <RenommerTag
        tag={tag}
        onFusionner={(cible) => aller({ type: 'fusion', cible })}
        onFait={(nom) => {
          onFait({ type: 'renomme' })
          if (nom) toast(`Renommé en ${guillemets(nom)}`)
        }}
        onFermer={onFermer}
      />
    )

  if (etape.type === 'choisir')
    return <SelecteurTag source={tag} onChoisir={(cible) => aller({ type: 'fusion', cible })} onFermer={onFermer} />

  // Une `key` par étape : chaque feuille est montée à neuf (focus initial sur `[data-focus]`, voile et `inert`).
  const erreur = echec && (
    <p className="erreur-champ" role="alert">
      {echec}
    </p>
  )

  if (etape.type === 'fusion') {
    const { cible, doublon } = etape
    const nbSource = questionsDuTag(etat, tag.id).length
    const texte = doublon
      ? texteDoublon(tag, nbSource, questionsDuTag(etat, cible.id).length)
      : texteFusion(tag, cible, nbSource, questionsCommunes(etat, tag.id, cible.id))
    return (
      <Feuille
        key="fusion"
        titre={doublon ? `Fusionner les deux ${guillemets(cible.nom)} ?` : `Fusionner ${guillemets(tag.nom)} dans ${guillemets(cible.nom)} ?`}
        onFermer={onFermer}
        centre
      >
        <p className="texte-libre">{texte}</p>
        {erreur}
        <div className="rangee-btn">
          <button type="button" className="btn" data-focus onClick={onFermer}>
            Annuler
          </button>
          <button
            type="button"
            className="btn btn-principal"
            onClick={() =>
              void executer(
                () => fusionnerTags(etat, tag.id, cible.id),
                { type: 'fusionne', cible },
                `${guillemets(tag.nom)} fusionné dans ${guillemets(cible.nom)}`,
                quitteApres,
              )
            }
          >
            Fusionner
          </button>
        </div>
      </Feuille>
    )
  }

  if (etape.type === 'supprimer')
    return (
      <Feuille key="supprimer" titre={`Supprimer le tag ${guillemets(tag.nom)} ?`} onFermer={onFermer} centre>
        <p className="texte-libre">{texteSuppression(tag, questionsDuTag(etat, tag.id).length)}</p>
        {erreur}
        <div className="rangee-btn">
          <button type="button" className="btn" data-focus onClick={onFermer}>
            Annuler
          </button>
          <button
            type="button"
            className="btn btn-principal btn-danger"
            onClick={() =>
              void executer(() => supprimerTag(etat, tag.id), { type: 'supprime' }, `Tag ${guillemets(tag.nom)} supprimé`, quitteApres)
            }
          >
            Supprimer
          </button>
        </div>
      </Feuille>
    )

  return (
    <Feuille key="menu" titre={guillemets(tag.nom)} onFermer={onFermer}>
      <button type="button" className="btn btn-plein" data-focus onClick={() => aller({ type: 'renommer' })}>
        Renommer
      </button>
      <button type="button" className="btn btn-plein" onClick={() => aller({ type: 'choisir' })}>
        Fusionner avec…
      </button>
      <button type="button" className="btn btn-plein btn-danger" onClick={() => aller({ type: 'supprimer' })}>
        Supprimer…
      </button>
      <button type="button" className="btn-texte" onClick={onFermer}>
        Fermer
      </button>
    </Feuille>
  )
}

/**
 * Feuille « Renommer » (CA-69, DT8) : champ « Nouveau nom » prérempli et sélectionné. Erreurs sous le champ ; nom
 * déjà pris par un autre tag → refus + « Fusionner avec « x » » (confirmation de fusion directe). Même nom → ferme
 * sans écrire (`onFait(null)`) ; un changement de casse seule est un vrai renommage.
 */
function RenommerTag({
  tag,
  onFusionner,
  onFait,
  onFermer,
}: {
  tag: Tag
  onFusionner: (cible: Tag) => void
  onFait: (nom: string | null) => void
  onFermer: () => void
}) {
  const etat = useDonnees()
  const attendre = useAttendreEtat()
  const verrou = useVerrou()
  const id = useId()
  const champ = useRef<HTMLInputElement>(null)
  const [texte, setTexte] = useState(tag.nom)
  const [erreur, setErreur] = useState('')
  const [pris, setPris] = useState<Tag | null>(null)
  const [echec, setEchec] = useState(false)

  // Après la `Feuille` (son effet place le focus sur le champ) : tout le nom est sélectionné, prêt à être remplacé.
  useEffect(() => {
    champ.current?.select()
  }, [])

  async function valider() {
    if (!verrou.prendre()) return
    try {
      const e = renommerTag(etat, tag.id, texte)
      if (e.length) {
        await ecrire(e)
        await attendre(e)
      }
      const fiche = e[0]?.fiche as Tag | undefined
      onFait(fiche ? fiche.nom : null)
    } catch (err) {
      verrou.relacher()
      if (err instanceof ErreurNomTag) {
        setErreur(messageNom(err))
        setPris(err.motif === 'pris' ? (err.tagExistant ?? null) : null)
        champ.current?.focus()
      } else if (err instanceof ErreurAction) setErreur(err.message)
      else setEchec(true)
    }
  }

  const decrit = erreur ? `${id}-erreur` : undefined
  return (
    <Feuille titre="Renommer le tag" onFermer={onFermer} bloquante={texte !== tag.nom}>
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          void valider()
        }}
      >
        <label className="lab" htmlFor={`${id}-nom`}>
          Nouveau nom
        </label>
        <input
          id={`${id}-nom`}
          ref={champ}
          type="text"
          className="champ"
          lang="fr"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          enterKeyHint="done"
          data-focus
          value={texte}
          aria-invalid={!!erreur}
          aria-describedby={decrit}
          onChange={(e) => {
            setTexte(e.target.value)
            setErreur('')
            setPris(null)
            setEchec(false)
          }}
        />
        {erreur && (
          <p className="erreur-champ texte-libre" id={`${id}-erreur`} role="alert">
            {erreur}
          </p>
        )}
        {pris && (
          <button type="button" className="btn btn-plein" onClick={() => onFusionner(pris)}>
            Fusionner avec {guillemets(pris.nom)}
          </button>
        )}
        {echec && (
          <p className="erreur-champ" role="alert">
            {ECHEC}
          </p>
        )}
        <div className="rangee-btn">
          <button type="button" className="btn" onClick={onFermer}>
            Annuler
          </button>
          <button type="submit" className="btn btn-principal">
            Renommer
          </button>
        </div>
      </form>
    </Feuille>
  )
}
