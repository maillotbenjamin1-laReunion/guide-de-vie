import { etatReponse, n1 } from '../domain/classement'
import type { Etat } from '../domain/etat'
import { questionDansFilVert } from '../domain/filVert'
import { texteReponse } from '../domain/reponses'
import { Jsnp, Pastille } from './LigneN1'
import { typo } from './texte'

/**
 * « Pas encore répondue » (Fonctionnalité 3, DT1) : cercle vide à trait plein (`.pt-vide`), texte `--doux` droit.
 * Distinct de « ? Je ne sais pas encore » (cercle pointillé avec « ? », italique) sans compter sur la couleur.
 */
export function PasRepondue() {
  return (
    <span className="pas-rep">
      <span className="pt-vide" aria-hidden="true" />
      Pas encore répondue
    </span>
  )
}

/**
 * Résumé de l'état d'une question (CA-15, CA-55, CA-56) : sa réponse n°1 (pastille et texte verts seulement si elle
 * est dans le fil vert, D6), « ? Je ne sais pas encore » (`jsnp`) ou « Pas encore répondue » (aucune réponse).
 */
export function EtatQuestion({ etat, questionId }: { etat: Etat; questionId: string }) {
  const e = etatReponse(etat, questionId)
  if (e === 'pas_repondue') return <PasRepondue />
  const r = n1(etat, questionId)
  if (e === 'jsnp' || !r) return <Jsnp />
  const texte = typo(texteReponse(etat, r))
  if (!questionDansFilVert(etat, questionId)) return <span className="texte-libre">{texte}</span>
  return (
    <span className="n1 texte-libre">
      <Pastille />
      {texte}
    </span>
  )
}
