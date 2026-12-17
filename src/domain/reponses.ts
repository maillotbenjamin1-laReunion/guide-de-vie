/**
 * Réponses et leurs versions (ajout seul : la courante est la plus récente). Pur.
 */
import type { ReponseVersion, Via } from '../db/types'
import type { Etat } from './etat'
import { indexDe } from './index'

/** Versions d'une réponse, de la plus ancienne à la plus récente. */
export function versionsDe(etat: Etat, reponseId: string): readonly ReponseVersion[] {
  return indexDe(etat).versionsParReponse.get(reponseId) ?? []
}

export function versionCourante(etat: Etat, reponseId: string): ReponseVersion | undefined {
  const v = versionsDe(etat, reponseId)
  return v[v.length - 1]
}

/** Texte courant d'une réponse (vide si aucune version : référence orpheline après une fusion partielle). */
export const texteReponse = (etat: Etat, reponseId: string): string => versionCourante(etat, reponseId)?.texte ?? ''

/**
 * La réponse a-t-elle été ajoutée directement en n°1 (case « C'est ma réponse n°1 », CA-19) ?
 * L'action écrit la réponse et le classement avec la même date : un classement de même `creeLe`
 * qui la met en tête le prouve. L'historique n'affiche alors qu'une entrée (Design D7).
 */
export function ajouteeEnN1(etat: Etat, reponseId: string): boolean {
  const r = etat.reponses.get(reponseId)
  if (!r) return false
  const t = Date.parse(r.creeLe)
  return (indexDe(etat).classementsParQuestion.get(r.questionId) ?? []).some(
    (c) => Date.parse(c.creeLe) === t && c.ordre[0] === reponseId,
  )
}

export type EntreeVersion =
  | { type: 'ajoutee'; date: string; texte: string; pourquoi: string; enN1: boolean; via?: Via }
  | {
      type: 'modifiee'
      date: string
      texte: string
      pourquoi: string
      /** Texte et « pourquoi » de la version précédente (intacts). */
      ancienTexte: string
      ancienPourquoi: string
      texteChange: boolean
      pourquoiChange: boolean
      raison?: string
      via?: Via
    }

/** Versions d'une réponse lues comme un historique, de la plus récente à la plus ancienne (CA-24). */
export function historiqueVersions(etat: Etat, reponseId: string): EntreeVersion[] {
  const vs = versionsDe(etat, reponseId)
  const sortie: EntreeVersion[] = vs.map((v, i) => {
    if (i === 0)
      return { type: 'ajoutee', date: v.creeLe, texte: v.texte, pourquoi: v.pourquoi, enN1: ajouteeEnN1(etat, reponseId), via: v.via }
    const p = vs[i - 1]
    return {
      type: 'modifiee',
      date: v.creeLe,
      texte: v.texte,
      pourquoi: v.pourquoi,
      ancienTexte: p.texte,
      ancienPourquoi: p.pourquoi,
      texteChange: v.texte !== p.texte,
      pourquoiChange: v.pourquoi !== p.pourquoi,
      raison: v.raison,
      via: v.via,
    }
  })
  return sortie.reverse()
}
