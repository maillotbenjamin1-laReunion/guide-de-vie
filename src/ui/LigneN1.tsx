import { n1 } from '../domain/classement'
import type { Etat } from '../domain/etat'
import { questionDansFilVert } from '../domain/filVert'
import { texteReponse } from '../domain/reponses'
import { typo } from './texte'

/** Pastille du fil vert (Design D4) : disque vert + « Fil vert : » pour VoiceOver. */
export function Pastille() {
  return (
    <>
      <span className="point" aria-hidden="true" />
      <span className="sr">Fil vert : </span>
    </>
  )
}

/** « ? Je ne sais pas encore » (cercle pointillé). */
export function Jsnp() {
  return (
    <span className="jsnp">
      <span className="pt-jsnp" aria-hidden="true">
        ?
      </span>
      Je ne sais pas encore
    </span>
  )
}

/**
 * Réponse n°1 d'une question (CA-15) : pastille et texte verts si la question est dans le fil vert,
 * « ? Je ne sais pas encore » si aucune réponse n'est en tête.
 */
export function LigneN1({ etat, questionId }: { etat: Etat; questionId: string }) {
  const r = n1(etat, questionId)
  if (!r) return <Jsnp />
  const texte = typo(texteReponse(etat, r))
  if (!questionDansFilVert(etat, questionId)) return <span className="texte-libre">{texte}</span>
  return (
    <span className="n1 texte-libre">
      <Pastille />
      {texte}
    </span>
  )
}
