/**
 * État en mémoire (SPEC §4 « Principe : état en mémoire + actions pures »).
 * Pur : ni React ni Dexie. Les actions produisent des `Ecritures` que l'on peut
 * simuler avec `appliquer` avant de les écrire réellement (`db/ecrire.ts`).
 */
import type {
  Astuce,
  ClassementVersion,
  Contradiction,
  EvaluationScience,
  Idee,
  Question,
  QuestionTag,
  Rattachement,
  Reponse,
  ReponseVersion,
  Soutien,
  Tag,
} from '../db/types'

/** Les tables de données (exportées et fusionnées). `sessions` et `meta` restent à part. */
export interface Donnees {
  questions: Question[]
  rattachements: Rattachement[]
  reponses: Reponse[]
  reponseVersions: ReponseVersion[]
  classementVersions: ClassementVersion[]
  contradictions: Contradiction[]
  astuces: Astuce[]
  soutiens: Soutien[]
  evaluationsScience: EvaluationScience[]
  idees: Idee[]
  /** Fonctionnalité 3 (schéma v2, export format 2). */
  tags: Tag[]
  questionTags: QuestionTag[]
}

export type NomTable = keyof Donnees
export type Fiche<T extends NomTable> = Donnees[T][number]

export const TABLES: readonly NomTable[] = [
  'questions',
  'rattachements',
  'reponses',
  'reponseVersions',
  'classementVersions',
  'contradictions',
  'astuces',
  'soutiens',
  'evaluationsScience',
  'idees',
  'tags',
  'questionTags',
]

/** Tables où l'on n'écrase ni ne supprime jamais rien. */
export const TABLES_AJOUT_SEUL: ReadonlySet<NomTable> = new Set<NomTable>([
  'reponseVersions',
  'classementVersions',
  'evaluationsScience',
])

/** Une écriture = ajouter ou remplacer une fiche complète dans une table. */
export type Ecriture = { [T in NomTable]: { table: T; fiche: Fiche<T> } }[NomTable]
export type Ecritures = Ecriture[]

export type Etat = { readonly [T in NomTable]: ReadonlyMap<string, Fiche<T>> }

export class ErreurAjoutSeul extends Error {
  constructor(table: NomTable, id: string) {
    super(`La table ${table} est en ajout seul : la fiche ${id} existe déjà.`)
    this.name = 'ErreurAjoutSeul'
  }
}

function indexer<T extends { id: string }>(fiches: readonly T[] = []): Map<string, T> {
  return new Map(fiches.map((f) => [f.id, f]))
}

export function construireEtat(d: Partial<Donnees> = {}): Etat {
  return {
    questions: indexer(d.questions),
    rattachements: indexer(d.rattachements),
    reponses: indexer(d.reponses),
    reponseVersions: indexer(d.reponseVersions),
    classementVersions: indexer(d.classementVersions),
    contradictions: indexer(d.contradictions),
    astuces: indexer(d.astuces),
    soutiens: indexer(d.soutiens),
    evaluationsScience: indexer(d.evaluationsScience),
    idees: indexer(d.idees),
    tags: indexer(d.tags),
    questionTags: indexer(d.questionTags),
  }
}

export const etatVide = (): Etat => construireEtat()

/**
 * Applique des écritures sur une copie de l'état (l'état d'origine n'est pas modifié ;
 * seules les tables touchées sont copiées). Refuse d'écraser une fiche d'une table en ajout seul.
 */
export function appliquer(ecritures: Ecritures, etat: Etat): Etat {
  const copies = new Map<NomTable, Map<string, unknown>>()
  for (const { table, fiche } of ecritures) {
    let m = copies.get(table)
    if (!m) {
      m = new Map(etat[table] as ReadonlyMap<string, unknown>)
      copies.set(table, m)
    }
    if (TABLES_AJOUT_SEUL.has(table) && m.has(fiche.id)) throw new ErreurAjoutSeul(table, fiche.id)
    m.set(fiche.id, fiche)
  }
  return { ...etat, ...Object.fromEntries(copies) } as Etat
}

/**
 * Vrai si l'état contient déjà ces écritures (même fiche : présente en table d'ajout seul, même `modifieLe`
 * ailleurs, et même `contexteLe` pour une question : « Ma situation » a sa propre date, F5). Sert à attendre que
 * l'affichage ait rattrapé une écriture avant de fermer une feuille.
 */
export function ecrituresVisibles(etat: Etat, ecritures: Ecritures): boolean {
  return ecritures.every(({ table, fiche }) => {
    const f = (etat[table] as ReadonlyMap<string, Fiche<NomTable>>).get(fiche.id)
    if (!f) return false
    if (TABLES_AJOUT_SEUL.has(table)) return true
    const a = f as { modifieLe?: string; contexteLe?: string }
    const b = fiche as { modifieLe?: string; contexteLe?: string }
    return a.modifieLe === b.modifieLe && a.contexteLe === b.contexteLe
  })
}
