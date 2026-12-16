import Dexie, { type EntityTable } from 'dexie'
import type {
  Astuce,
  ClassementVersion,
  Contradiction,
  EvaluationScience,
  Idee,
  Meta,
  Question,
  Rattachement,
  Reponse,
  ReponseVersion,
  SessionApprofondir,
  Soutien,
} from './types'

/** Nom de la base : unique sur l'origine `https://<compte>.github.io` (SPEC §6). */
export const NOM_BASE = 'guide-de-vie'

/**
 * Schéma COMPLET v1 (SPEC §4), posé dès l'étape 1 pour éviter toute migration
 * pendant le MVP. Toute modification après la mise en ligne = nouvelle
 * `version(n)` + migration + `schemaVersion` d'export + test de fusion.
 */
export const SCHEMA_V1 = {
  questions: 'id',
  rattachements: 'id, questionId, parentId',
  reponses: 'id, questionId',
  reponseVersions: 'id, reponseId',
  classementVersions: 'id, questionId',
  contradictions: 'id, a, b',
  astuces: 'id',
  soutiens: 'id, astuceId, reponseId',
  evaluationsScience: 'id, cibleId',
  idees: 'id, creeLe',
  sessions: 'id',
  meta: 'cle',
} as const

export class BaseGuide extends Dexie {
  declare questions: EntityTable<Question, 'id'>
  declare rattachements: EntityTable<Rattachement, 'id'>
  declare reponses: EntityTable<Reponse, 'id'>
  declare reponseVersions: EntityTable<ReponseVersion, 'id'>
  declare classementVersions: EntityTable<ClassementVersion, 'id'>
  declare contradictions: EntityTable<Contradiction, 'id'>
  declare astuces: EntityTable<Astuce, 'id'>
  declare soutiens: EntityTable<Soutien, 'id'>
  declare evaluationsScience: EntityTable<EvaluationScience, 'id'>
  declare idees: EntityTable<Idee, 'id'>
  declare sessions: EntityTable<SessionApprofondir, 'id'>
  declare meta: EntityTable<Meta, 'cle'>

  constructor(nom: string = NOM_BASE) {
    super(nom)
    this.version(1).stores(SCHEMA_V1)
  }
}

/** Instance unique de l'appli. Seuls `db/ecrire.ts` (écritures) et `db/etat.ts` (lecture) s'en servent. */
export const db = new BaseGuide()
