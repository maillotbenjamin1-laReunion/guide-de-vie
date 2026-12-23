/**
 * Petits éléments partagés des contradictions : marque d'alerte (triangle `--alerte`, jamais la couleur seule),
 * ligne d'une réponse liée, bandeau « N contradictions à trancher » (CA-38, CA-39, Design D4/D6).
 */
import { rang as rangDe } from '../../domain/classement'
import { contradictionsActives, texteBandeau } from '../../domain/contradictions'
import type { Etat } from '../../domain/etat'
import { reponsesFilVert } from '../../domain/filVert'
import { texteReponse } from '../../domain/reponses'
import { usePrechargement } from '../../ui/chargeur'
import { useDonnees } from '../../ui/Donnees'
import { Icone } from '../../ui/Icone'
import { Pastille } from '../../ui/LigneN1'
import { useNavigation } from '../../ui/Navigation'
import { couper, surUneLigne, guillemets } from '../../ui/texte'
import { chargeurContradictions } from './acces'

export const CHEMIN_CONTRADICTIONS = '/contradictions'

/** Triangle d'alerte + texte (visible ou seulement pour VoiceOver). */
export function Attention({ texte, masque = false }: { texte: string; masque?: boolean }) {
  return (
    <span className="attention">
      <Icone nom="alerte" petite />
      {masque ? <span className="sr">{texte}</span> : <> {texte}</>}
    </span>
  )
}

/** Triangle seul (décoratif) : le texte « en contradiction » est donné à côté, pour VoiceOver. */
export function MarqueAlerte() {
  return (
    <span className="attention" aria-hidden="true">
      <Icone nom="alerte" petite />
    </span>
  )
}

/**
 * Contenu d'une ligne de réponse liée : « texte » (vert + pastille si dans le fil vert), puis
 * « question · n°X » (ou « écartée »), et « (hors fil vert) » ou « ⚠ à trancher » selon le lien.
 */
export function CorpsLien({
  etat,
  reponseId,
  horsFilVert = false,
  aTrancher = false,
}: {
  etat: Etat
  reponseId: string
  horsFilVert?: boolean
  /** Lien actif : « ⚠ à trancher » à la fin de la ligne d'info (vue réponse). */
  aTrancher?: boolean
}) {
  const r = etat.reponses.get(reponseId)
  const vert = reponsesFilVert(etat).has(reponseId)
  const rg = rangDe(etat, reponseId)
  const question = (r && etat.questions.get(r.questionId)?.texte) || ''
  return (
    <span className="corps">
      <span className={vert ? 'lq n1 texte-libre' : 'lq texte-libre'}>
        {vert && <Pastille />}{guillemets(texteReponse(etat, reponseId))}
      </span>
      <span className="petit doux texte-libre">
        {couper(surUneLigne(question), 50)} · {rg ? `n°${rg}` : 'écartée'}
        {horsFilVert && ' (hors fil vert)'}
        {aTrancher && (
          <>
            {' · '}
            <Attention texte="à trancher" />
          </>
        )}
      </span>
    </span>
  )
}

/**
 * Bandeau « N contradictions à trancher — Voir » (CA-38), sur l'Accueil, tant qu'au moins une contradiction est
 * active (sur le Fil vert : `LigneContradictions`, F6). Affiché au chargement de l'écran : pas de `role="status"`
 * (Design D4). Précharge l'écran Contradictions quand il est affiché (CA-105).
 */
export function BandeauContradictions() {
  const etat = useDonnees()
  const { aller } = useNavigation()
  const n = contradictionsActives(etat).length
  usePrechargement(chargeurContradictions, n > 0)
  if (!n) return null
  return (
    <div className="alerte">
      <Icone nom="alerte" />
      <p>{texteBandeau(n)}</p>
      <button type="button" className="btn" aria-label="Voir les contradictions" onClick={() => aller(CHEMIN_CONTRADICTIONS)}>
        Voir
      </button>
    </div>
  )
}

/**
 * Ligne permanente « Contradictions (N) » en haut de l'onglet Fil vert (F6, CA-101, Design DF2), à la place du
 * bandeau : présente même à 0 (discrète, sans triangle) ; à N ≥ 1, fond d'alerte, triangle et « · à trancher »
 * (jamais la couleur seule). Précharge l'écran Contradictions (CA-105).
 */
export function LigneContradictions() {
  const etat = useDonnees()
  const { aller } = useNavigation()
  const n = contradictionsActives(etat).length
  usePrechargement(chargeurContradictions)
  return (
    <div className={n ? 'carte ligne-contra a-trancher' : 'carte ligne-contra'}>
      <button
        type="button"
        className="ligne-lien"
        aria-label={n ? `Contradictions : ${n} à trancher` : 'Contradictions : aucune'}
        onClick={() => aller(CHEMIN_CONTRADICTIONS)}
      >
        <span className="corps-contra">
          <span>
            {n > 0 && <MarqueAlerte />}
            {n > 0 && ' '}Contradictions ({n})
          </span>
          {n > 0 && <span className="attention-texte"> · à trancher</span>}
        </span>
        <Icone nom="droite" />
      </button>
    </div>
  )
}
