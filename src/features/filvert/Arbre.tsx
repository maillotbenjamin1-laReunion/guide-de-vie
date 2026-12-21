import { useId } from 'react'
import { RACINE } from '../../db/types'
import { parents } from '../../domain/arbre'
import { sansReponse } from '../../domain/classement'
import { enContradiction } from '../../domain/contradictions'
import type { Etat } from '../../domain/etat'
import {
  enfantsAffiches,
  estMasqueDansLArbre,
  questionsPlusLoin,
  type NoeudDeveloppe,
  type NoeudFilVert,
  type NoeudRenvoi,
} from '../../domain/filVert'
import { texteReponse } from '../../domain/reponses'
import { niveauCourant } from '../../domain/science'
import { useDonnees } from '../../ui/Donnees'
import { Icone } from '../../ui/Icone'
import { IndicateurScience } from '../../ui/IndicateurScience'
import { cheminBrancheFilVert, cheminQuestion, cheminReponse } from '../../ui/libelleEcran'
import { PasRepondue } from '../../ui/EtatQuestion'
import { Jsnp, Pastille } from '../../ui/LigneN1'
import { useNavigation } from '../../ui/Navigation'
import { couper, surUneLigne, guillemets, typo } from '../../ui/texte'
import { MarqueAlerte } from '../contradictions/Marques'
import { estReplie, useReplis, type Replis } from './replis'

/**
 * Profondeur affichée (décision de B : 2 niveaux). Niveau 1 = grandes questions dans le fil vert, 2 = leurs
 * sous-questions ; dans une branche, la question d'entrée est au niveau 0. Au-delà : « N questions plus loin ».
 */
export const NIVEAU_MAX = 2

interface Contexte {
  etat: Etat
  replis: Replis
  basculer: (questionId: string) => void
  aller: (chemin: string) => void
}

const texteQuestion = (etat: Etat, id: string): string => etat.questions.get(id)?.texte ?? ''

/** « ↔ » après une question rangée à plusieurs endroits (maquette), lu « rangée à plusieurs endroits ». */
function MarquePartagee({ etat, questionId }: { etat: Etat; questionId: string }) {
  if (parents(etat, questionId).length < 2) return null
  return (
    <>
      {' '}
      <span className="doux" aria-hidden="true">
        ↔
      </span>
      <span className="sr"> (rangée à plusieurs endroits)</span>
    </>
  )
}

/** Où une question est développée, pour le renvoi : « tes grandes questions » ou « « question parente » ». */
function lieuDeveloppement(etat: Etat, n: NoeudRenvoi): string {
  if (n.developpeeSous === RACINE) return 'tes grandes questions'
  const q = etat.reponses.get(n.developpeeSous)?.questionId
  return `« ${couper(surUneLigne(q ? texteQuestion(etat, q) : ''), 60)} »`
}

/**
 * Question déjà développée ailleurs (pont, boucle après fusion, CA-33/CA-34) : une seule ligne-bouton
 * qui entre dans la branche où elle est développée.
 */
function Renvoi({ n, c }: { n: NoeudRenvoi; c: Contexte }) {
  return (
    <li>
      <button
        type="button"
        className="fv-renvoi"
        // Nom explicite : un texte masqué (`.sr`, hors flux) ajoute une espace avant la virgule (« … , déjà »).
        aria-label={`${surUneLigne(texteQuestion(c.etat, n.questionId))}, déjà développée sous ${lieuDeveloppement(c.etat, n)}`}
        onClick={() => c.aller(cheminBrancheFilVert(n.questionId))}
      >
        <span className="fv-renvoi-q texte-libre">{typo(texteQuestion(c.etat, n.questionId))}</span>
        <span className="fv-vu">
          <Icone nom="partage" petite />
          <span className="texte-libre">déjà développée sous {typo(lieuDeveloppement(c.etat, n))}</span>
        </span>
      </button>
    </li>
  )
}

function Developpee({ n, niveau, c }: { n: NoeudDeveloppe; niveau: number; c: Contexte }) {
  const idEnfants = useId()
  const q = n.questionId
  const brut = texteQuestion(c.etat, q)
  const texte = typo(brut)
  // Les questions encore ouvertes (et les renvois vers elles) sont dans « Encore ouvertes », pas au fil de l'arbre.
  const affiches = enfantsAffiches(c.etat, n)
  const aDesEnfants = affiches.length > 0
  const replie = aDesEnfants && estReplie(c.replis, q)
  const ouvrirQuestion = () => c.aller(cheminQuestion(q, n.parent))

  let enfants = null
  if (aDesEnfants && !replie) {
    if (niveau >= NIVEAU_MAX) {
      const nb = questionsPlusLoin(n, c.etat)
      enfants = (
        <button type="button" className="fv-loin" id={idEnfants} onClick={() => c.aller(cheminBrancheFilVert(q))}>
          <Icone nom="droite" petite />
          <span>
            {nb} question{nb > 1 ? 's' : ''} plus loin<span className="sr"> sous {guillemets(couper(surUneLigne(brut), 60))}</span>
          </span>
        </button>
      )
    } else {
      enfants = (
        <ul className="fv-enfants" id={idEnfants}>
          <Noeuds noeuds={affiches} niveau={niveau + 1} c={c} />
        </ul>
      )
    }
  }

  return (
    <li>
      {/* Décision de B (2026-12-21) : le titre ouvre toujours la question ; un chevron séparé plie et déplie. */}
      <div className="fv-ligne">
        {aDesEnfants ? (
          <button
            type="button"
            className="fv-chevron"
            aria-expanded={!replie}
            aria-controls={replie ? undefined : idEnfants}
            aria-label={`${replie ? 'Déplier' : 'Replier'} ${guillemets(couper(surUneLigne(brut), 60))}`}
            onClick={() => c.basculer(q)}
          >
            <Icone nom={replie ? 'droite' : 'bas'} />
          </button>
        ) : (
          <span className="fv-espace" aria-hidden="true" />
        )}
        <button type="button" className="fv-q" onClick={ouvrirQuestion}>
          <span className="texte-libre">
            {texte}
            <MarquePartagee etat={c.etat} questionId={q} />
          </span>
        </button>
      </div>
      {n.reponseId ? (
        <button type="button" className="fv-r" onClick={() => c.aller(cheminReponse(n.reponseId!))}>
          <span className="texte-libre">
            <Pastille />
            {typo(texteReponse(c.etat, n.reponseId))}
            {enContradiction(c.etat, n.reponseId) && <span className="sr"> (en contradiction)</span>}
            {/* Science (CA-S7, D9.2) : 2e ligne, rien si non évaluée ; « Contredit par les preuves » en long (CA-S9). */}
            {' '}
            <IndicateurScience niveau={niveauCourant(c.etat, n.reponseId)} long={niveauCourant(c.etat, n.reponseId) === 'contraire'} />
          </span>
          {/* Réponse dans une contradiction active (CA-38) : triangle d'alerte en bout de ligne. */}
          {enContradiction(c.etat, n.reponseId) && <MarqueAlerte />}
        </button>
      ) : (
        // Pas de n°1 : « ? Je ne sais pas encore » ou « Pas encore répondue » (CA-55/56) ; visible seulement en tête
        // d'une branche (ailleurs, la question est dans « Encore ouvertes »).
        <button type="button" className={sansReponse(c.etat, q) ? 'fv-r fv-vide' : 'fv-r jsnp'} onClick={ouvrirQuestion}>
          <span>{sansReponse(c.etat, q) ? <PasRepondue /> : <Jsnp />}</span>
        </button>
      )}
      {enfants}
    </li>
  )
}

function Noeuds({ noeuds, niveau, c }: { noeuds: readonly NoeudFilVert[]; niveau: number; c: Contexte }) {
  return (
    <>
      {/* Niveau 0 = question d'entrée d'une branche : toujours affichée. */}
      {noeuds.filter((n) => niveau === 0 || !estMasqueDansLArbre(c.etat, n)).map((n) =>
        n.type === 'renvoi' ? (
          <Renvoi key={`r:${n.questionId}`} n={n} c={c} />
        ) : (
          <Developpee key={`d:${n.questionId}`} n={n} niveau={niveau} c={c} />
        ),
      )}
    </>
  )
}

/**
 * Plan indenté du fil vert (CA-31) en listes imbriquées (`ul` > `li` > `ul`) de boutons natifs :
 * VoiceOver annonce les listes et leur imbrication, chaque ligne se lit d'un balayage, et les questions qui
 * se déplient portent `aria-expanded`. (Un `role="tree"` demanderait une navigation aux flèches à la main et
 * est mal restitué par VoiceOver sur iOS, où l'on navigue par balayage.)
 */
export function ArbreFilVert({ noeuds, niveau, libelle }: { noeuds: readonly NoeudFilVert[]; niveau: number; libelle: string }) {
  const etat = useDonnees()
  const { aller } = useNavigation()
  const { replis, basculer } = useReplis()
  const c: Contexte = { etat, replis, basculer, aller }
  return (
    <ul className="fv-arbre" aria-label={libelle}>
      <Noeuds noeuds={noeuds} niveau={niveau} c={c} />
    </ul>
  )
}
