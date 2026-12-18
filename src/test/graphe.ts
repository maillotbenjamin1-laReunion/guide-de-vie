/** Construction compacte d'un graphe de questions pour les tests (domain/arbre, filVert, actions). */
import { JSNP, RACINE, type ClassementVersion, type Question, type Rattachement, type Reponse } from '../db/types'
import { construireEtat, type Etat } from '../domain/etat'
import { idRattachement } from '../domain/ids'

export const J = (jour: number, heure = 10) => `2026-12-${String(jour).padStart(2, '0')}T${String(heure).padStart(2, '0')}:00:00.000Z`

export interface Graphe {
  /** Grandes questions, dans l'ordre. */
  racines: string[]
  /** question → ses réponses (classées dans cet ordre, « ? » à la fin). */
  reponses: Record<string, string[]>
  /** réponse → ses sous-questions, dans l'ordre. */
  sous: Record<string, string[]>
  /** Classements explicites (sinon les réponses dans l'ordre, puis « ? »). */
  classements?: Record<string, { ordre: string[]; ecartees?: string[] }>
}

/** Construit un état à partir d'une description compacte. */
export function graphe(g: Graphe): Etat {
  const qs = new Set<string>([...g.racines, ...Object.keys(g.reponses), ...Object.values(g.sous).flat()])
  const questions: Question[] = [...qs].map((id) => ({ id, texte: `Question ${id} ?`, creeLe: J(1), modifieLe: J(1) }))
  const reponses: Reponse[] = Object.entries(g.reponses).flatMap(([q, rs]) =>
    rs.map((id) => ({ id, questionId: q, creeLe: J(1), modifieLe: J(1) })),
  )
  const ra = (parentId: string, questionId: string, ordre: number): Rattachement => ({
    id: idRattachement(parentId, questionId),
    questionId,
    parentId,
    ordre,
    creeLe: J(1),
    modifieLe: J(1),
  })
  const rattachements = [
    ...g.racines.map((q, i) => ra(RACINE, q, i)),
    ...Object.entries(g.sous).flatMap(([r, ss]) => ss.map((s, i) => ra(r, s, i))),
  ]
  const classementVersions: ClassementVersion[] = Object.entries(g.reponses).map(([q, rs]) => ({
    id: `c-${q}`,
    questionId: q,
    ordre: g.classements?.[q]?.ordre ?? [...rs, JSNP],
    ecartees: g.classements?.[q]?.ecartees ?? [],
    creeLe: J(2),
  }))
  return construireEtat({
    questions,
    reponses,
    rattachements,
    classementVersions,
    reponseVersions: reponses.map((r) => ({ id: `v-${r.id}`, reponseId: r.id, texte: `Réponse ${r.id}`, pourquoi: '', creeLe: J(1) })),
  })
}

