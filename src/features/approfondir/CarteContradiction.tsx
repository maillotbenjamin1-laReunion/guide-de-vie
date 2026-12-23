import type { Proposition } from '../../db/types'
import { reponseVivante } from '../../domain/arbre'
import type { Etat } from '../../domain/etat'
import { reponsesFilVert } from '../../domain/filVert'
import { texteReponse } from '../../domain/reponses'
import { useDonnees } from '../../ui/Donnees'
import { Icone } from '../../ui/Icone'
import { Pastille } from '../../ui/LigneN1'
import { PourquoiIA } from '../../ui/PourquoiIA'
import { guillemets, typo } from '../../ui/texte'
import { Gabarit } from './Gabarit'

/**
 * Un côté de la paire : bloc `.citation-rep` NON cliquable (pas de sortie au milieu du tri), réponse puis question,
 * textes complets. Vert + pastille si la réponse est dans le fil vert, sinon « (hors fil vert) » ; « Réponse
 * supprimée » si elle (ou sa question) n'existe plus.
 */
function Cote({ etat, reponseId, vert }: { etat: Etat; reponseId: string; vert: boolean }) {
  if (!reponseVivante(etat, reponseId))
    return (
      <div className="citation-rep">
        <p className="rep-supprimee">Réponse supprimée</p>
      </div>
    )
  const q = etat.reponses.get(reponseId)?.questionId
  return (
    <div className="citation-rep">
      <strong className={vert ? 'n1 texte-libre' : 'texte-libre'}>
        {vert && <Pastille />}
        {guillemets(texteReponse(etat, reponseId))}
      </strong>
      <p className="petit doux texte-libre">
        <span className="sr">Question : </span>
        {typo((q && etat.questions.get(q)?.texte) || '')}
      </p>
      {!vert && <p className="petit doux">(hors fil vert)</p>}
    </div>
  )
}

/**
 * Carte d'une proposition de contradiction (F6, CA-110 / CA-113, Design DF6), la même pour Approfondir (en-tête
 * « Contradiction avec ton fil vert ») et « Chercher avec l'IA » (« Contradiction possible ») : les deux côtés,
 * « contredit », « Pourquoi, selon l'IA : … », puis Rejeter / Marquer contredit (gabarit commun, « existe déjà » →
 * Rejeter seul ; une réponse supprimée → Marquer désactivé, décrit par « Une des deux réponses n'existe plus. »).
 */
export function CarteContradiction({
  p,
  k,
  n,
  focus,
  entete,
  onDecider,
}: {
  p: Proposition
  k: number
  n: number
  focus: boolean
  entete: string
  onDecider: (d: Proposition['decision']) => void
}) {
  const etat = useDonnees()
  const fv = reponsesFilVert(etat)
  const a = p.reponseVisee ?? ''
  const b = p.autreReponse ?? ''
  return (
    <Gabarit p={p} k={k} n={n} titre={entete} focus={focus} libelleAccepter="Marquer contredit" onDecider={onDecider}>
      <Cote etat={etat} reponseId={a} vert={fv.has(a)} />
      <p className="attention">
        <Icone nom="alerte" petite /> contredit
      </p>
      <Cote etat={etat} reponseId={b} vert={fv.has(b)} />
      <PourquoiIA texte={p.explication} />
    </Gabarit>
  )
}
