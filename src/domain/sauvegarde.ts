/**
 * Sauvegarde (SPEC §4 « Format d'export » et « Fusion », CA-6 à CA-11). Pur : ni React ni Dexie.
 *
 * - Format 3 : `{ app, schemaVersion, exporteLe, donnees: { <12 tables> } }` (`sessions` et `meta` ne sont pas exportées).
 *   Le format 3 (F5) ajoute à `Question` les champs facultatifs `contexte`, `contexteLe` (« Ma situation ») et
 *   `preciseDe` : un fichier format 2 se lit tel quel (`MIGRATIONS[2]`), une appli format 2 refuse un fichier format 3
 *   (sinon zod retirerait ces champs sans rien dire).
 *   Le format 1 (10 tables, sans `tags` ni `questionTags`) est encore lu : `MIGRATIONS[1]` ajoute deux tableaux vides.
 * - Lecture d'un fichier : JSON → en-tête (app, version) → validation zod complète → dédoublonnage.
 *   Aucune écriture n'a lieu tant que tout n'est pas valide (CA-9).
 * - Fusion : tables AJOUT SEUL → union par id (une fiche existante n'est jamais touchée) ;
 *   tables modifiables → union par id, le plus grand `modifieLe` l'emporte, à égalité le local reste
 *   (les suppressions logiques se propagent puisqu'elles mettent `modifieLe` à jour) ; pour les liens à id
 *   déterministe (rangements, contradictions, soutiens, tags de questions), les cycles passés (`evenements`) des deux
 *   côtés sont unis ; pour un tag, `supprimeLe` et `fusionneDans` sont collants entre versions du même tag (`fusionnerTag`) ;
 *   pour une question, « Ma situation » (`contexte`, `contexteLe`) se fusionne à part, par sa propre date (`fusionnerQuestion`).
 *   La fusion ne renvoie que les écritures nécessaires : réimporter le même fichier ne produit rien (idempotent).
 */
import { z } from './zod'
import type {
  Astuce,
  ClassementVersion,
  Contradiction,
  EvaluationScience,
  Idee,
  Meta,
  Question,
  QuestionTag,
  Rattachement,
  Reponse,
  ReponseVersion,
  Soutien,
  Tag,
} from '../db/types'
import { fmtJourAnnee, joursCalendaires } from './dates'
import { TABLES, TABLES_AJOUT_SEUL, type Donnees, type Ecritures, type Etat, type NomTable } from './etat'
import { idContradiction, idQuestionTag, idRattachement, idSoutien } from './ids'
import { fusionnerLiens, memesEvenements, type Lien } from './liens'
import { longueurNom, NOM_TAG_MAX, normaliserTag } from './tags'

export const APP = 'guide-de-vie'
/** Version du format d'export. À augmenter (avec une migration) à chaque changement de schéma. */
export const SCHEMA_VERSION = 3
/** Au-delà, on refuse de lire le fichier (protège la mémoire du téléphone). */
export const TAILLE_MAX_OCTETS = 50 * 1024 * 1024

export interface FichierExport {
  app: typeof APP
  schemaVersion: number
  exporteLe: string
  donnees: Donnees
  /**
   * Format du fichier lu, avant migration (absent d'un export produit ici). Sert à « Tout remplacer » : les tables
   * qu'un ancien format ne connaissait pas (tags avec un fichier format 1) restent intactes (CA-74).
   */
  formatOrigine?: number
}

/* ---------- Export ---------- */

/** Données de l'état en mémoire, table par table (pour l'export, sans passer par la base). */
export function donneesDepuisEtat(etat: Etat): Donnees {
  return Object.fromEntries(TABLES.map((t) => [t, [...etat[t].values()]])) as unknown as Donnees
}

/** Format à partir duquel chaque table existe dans les fichiers d'export. */
const FORMAT_DE_TABLE: Readonly<Record<NomTable, number>> = {
  questions: 1,
  rattachements: 1,
  reponses: 1,
  reponseVersions: 1,
  classementVersions: 1,
  contradictions: 1,
  astuces: 1,
  soutiens: 1,
  evaluationsScience: 1,
  idees: 1,
  tags: 2,
  questionTags: 2,
}

/** Tables que contient réellement un fichier de ce format (les autres ne doivent pas être vidées par « Tout remplacer »). */
export const tablesDuFormat = (format: number = SCHEMA_VERSION): NomTable[] => TABLES.filter((t) => FORMAT_DE_TABLE[t] <= format)

export function construireExport(donnees: Donnees, exporteLe: string): FichierExport {
  return { app: APP, schemaVersion: SCHEMA_VERSION, exporteLe, donnees }
}

/** JSON compact (le fichier est fait pour être relu par l'appli, pas à la main). */
export const serialiser = (f: FichierExport): string => JSON.stringify(f)

/** `guide-de-vie-AAAA-MM-JJ.json`, date locale de l'appareil. */
export function nomFichierExport(d: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `guide-de-vie-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}.json`
}

/* ---------- Validation (zod) ---------- */

const id = z.string().min(1).max(500)
const date = z.iso.datetime({ offset: true })
const via = z.enum(['saisie', 'idee', 'approfondir'])
const modifiable = { creeLe: date, modifieLe: date, supprimeLe: date.optional() }
/** Nombre maximal d'événements passés gardés par lien (un fichier abîmé ne doit pas faire exploser la mémoire). */
export const EVENEMENTS_MAX = 10_000
/** Cycles passés d'un lien refait (`domain/liens.ts`) : champ facultatif (déjà accepté par le format 1). */
const evenements = z
  .array(z.object({ type: z.enum(['fait', 'retire']), le: date, via: via.optional() }))
  .max(EVENEMENTS_MAX)
  .optional()

/** Longueur maximale d'une URL de source (SPEC §6). */
export const URL_MAX = 2000

/** Vrai pour une URL `http:` ou `https:` lisible d'au plus 2 000 caractères (SPEC §6 : aucun autre schéma). */
export function estUrlWeb(u: string): boolean {
  if (u.length > URL_MAX) return false
  try {
    const { protocol } = new URL(u)
    return protocol === 'http:' || protocol === 'https:'
  } catch {
    return false
  }
}
const urlWeb = z.string().refine(estUrlWeb, 'Lien non accepté (seulement http ou https).')

/** Id déterministe attendu (SPEC §4) : sinon la fusion créerait des doublons. */
const idAttendu = <T extends { id: string }>(calcul: (f: T) => string) =>
  [(f: T) => f.id === calcul(f), { message: 'Identifiant incohérent.', path: ['id'] }] as [
    (f: T) => boolean,
    { message: string; path: string[] },
  ]

/** F5 : longueur maximale de « Ma situation » (CA-86 ; aussi la borne de `modifierContexte`). */
export const CONTEXTE_MAX = 1000
const schemaQuestion: z.ZodType<Question> = z.object({
  id,
  texte: z.string(),
  contexte: z.string().max(CONTEXTE_MAX).optional(),
  contexteLe: date.optional(),
  preciseDe: id.optional(),
  ...modifiable,
})
  // F5 : une situation est toujours datée (fusion par `contexteLe`) ; une question n'est jamais la version précise d'elle-même.
  .refine((q) => q.contexte === undefined || q.contexteLe !== undefined, { message: 'Situation sans date.', path: ['contexteLe'] })
  .refine((q) => q.preciseDe !== q.id, { message: 'Question version précise d’elle-même.', path: ['preciseDe'] })
const schemaRattachement: z.ZodType<Rattachement> = z
  .object({
    id,
    questionId: id,
    parentId: id,
    ordre: z.number().finite(),
    via: via.optional(),
    evenements,
    ...modifiable,
  })
  .refine(...idAttendu<Rattachement>((f) => idRattachement(f.parentId, f.questionId)))
const schemaReponse: z.ZodType<Reponse> = z.object({ id, questionId: id, ...modifiable })
const schemaReponseVersion: z.ZodType<ReponseVersion> = z.object({
  id,
  reponseId: id,
  texte: z.string(),
  pourquoi: z.string(),
  raison: z.string().optional(),
  via: via.optional(),
  creeLe: date,
})
const schemaClassementVersion: z.ZodType<ClassementVersion> = z.object({
  id,
  questionId: id,
  ordre: z.array(id),
  ecartees: z.array(id),
  raison: z.string().optional(),
  creeLe: date,
})
/**
 * F6 : longueur maximale du « Pourquoi » d'un lien « contredit » à l'import (`note`, champ du format 1 ; l'appli
 * n'écrit jamais plus de `NOTE_CONTRADICTION_MAX` = 500 caractères). Borne sans changement de format.
 */
export const NOTE_IMPORT_MAX = 1000
const schemaContradiction: z.ZodType<Contradiction> = z
  .object({
    id,
    a: id,
    b: id,
    note: z.string().max(NOTE_IMPORT_MAX).optional(),
    via: via.optional(),
    evenements,
    ...modifiable,
  })
  .refine(...idAttendu<Contradiction>((f) => idContradiction(f.a, f.b)))
const schemaAstuce: z.ZodType<Astuce> = z.object({
  id,
  situation: z.string(),
  astuce: z.string(),
  pourquoi: z.string(),
  declencheurs: z.array(z.string()),
  ...modifiable,
})
const schemaSoutien: z.ZodType<Soutien> = z
  .object({ id, astuceId: id, reponseId: id, evenements, ...modifiable })
  .refine(...idAttendu<Soutien>((f) => idSoutien(f.astuceId, f.reponseId)))
const schemaEvaluationScience: z.ZodType<EvaluationScience> = z.object({
  id,
  cible: z.enum(['reponse', 'astuce']),
  cibleId: id,
  niveau: z.enum(['etabli', 'soutenu', 'debattu', 'hypothese', 'contraire', 'hors_science', 'non_evalue']),
  justification: z.string(),
  sources: z.array(z.object({ texte: z.string(), url: urlWeb.optional(), verifiee: z.boolean() })),
  origine: z.enum(['manuel', 'ia', 'ia_modifiee']),
  creeLe: date,
})
const schemaIdee: z.ZodType<Idee> = z.object({
  id,
  texte: z.string(),
  rangeeLe: date.optional(),
  rangeeEn: z.object({ type: z.enum(['question', 'reponse', 'astuce']), id }).optional(),
  ...modifiable,
})

const schemaTag: z.ZodType<Tag> = z
  .object({
    id,
    nom: z.string().refine((n) => longueurNom(n) <= NOM_TAG_MAX, `Au plus ${NOM_TAG_MAX} caractères.`),
    cle: z.string().min(1),
    fusionneDans: id.optional(),
    ...modifiable,
  })
  // La clé est recalculée : une clé fausse fausserait la réutilisation des tags et les doublons (fichier abîmé).
  .refine((t) => t.cle === normaliserTag(t.nom), { message: 'Clé de tag incohérente.', path: ['cle'] })
const schemaQuestionTag: z.ZodType<QuestionTag> = z
  .object({ id, tagId: id, questionId: id, evenements, ...modifiable })
  .refine(...idAttendu<QuestionTag>((f) => idQuestionTag(f.tagId, f.questionId)))

const schemaDonnees = z.object({
  questions: z.array(schemaQuestion),
  rattachements: z.array(schemaRattachement),
  reponses: z.array(schemaReponse),
  reponseVersions: z.array(schemaReponseVersion),
  classementVersions: z.array(schemaClassementVersion),
  contradictions: z.array(schemaContradiction),
  astuces: z.array(schemaAstuce),
  soutiens: z.array(schemaSoutien),
  evaluationsScience: z.array(schemaEvaluationScience),
  idees: z.array(schemaIdee),
  tags: z.array(schemaTag),
  questionTags: z.array(schemaQuestionTag),
}) satisfies z.ZodType<Donnees>

const schemaEntete = z.object({
  app: z.literal(APP),
  schemaVersion: z.number().int().min(1),
  exporteLe: date,
})

/**
 * Migrations des anciens formats : `MIGRATIONS[n]` transforme les `donnees` du format n en format n + 1.
 * Elles ne valident rien (la validation zod complète vient après) : une forme inattendue passe telle quelle.
 */
const MIGRATIONS: Record<number, (donnees: unknown) => unknown> = {
  // 1 → 2 (fonctionnalité 3) : pas de tags dans un fichier format 1. Ce qui s'y trouverait sous ces noms est ignoré.
  1: (d) => (d && typeof d === 'object' && !Array.isArray(d) ? { ...d, tags: [], questionTags: [] } : d),
  // 2 → 3 (F5) : les champs ajoutés à `Question` sont facultatifs, rien à transformer.
  2: (d) => d,
}

/* ---------- Lecture d'un fichier ---------- */

export type MotifRefus =
  | 'vide'
  | 'trop-gros'
  | 'illisible'
  | 'pas-une-sauvegarde'
  | 'version-recente'
  | 'invalide'
  | 'date-future'

export type Lecture =
  | { ok: true; fichier: FichierExport }
  | { ok: false; motif: MotifRefus; message: string }

const refus = (motif: MotifRefus, message: string): Lecture => ({ ok: false, motif, message })

const NOMS_TABLES: Record<NomTable, string> = {
  questions: 'questions',
  rattachements: 'rangements de questions',
  reponses: 'réponses',
  reponseVersions: 'versions de réponses',
  classementVersions: 'classements',
  contradictions: 'contradictions',
  astuces: 'astuces',
  soutiens: 'soutiens',
  evaluationsScience: 'évaluations science',
  idees: 'idées',
  tags: 'tags',
  questionTags: 'tags de questions',
}

/** Où se trouve la première erreur, en français (« idées n°3, champ « texte » »). */
function lieuErreur(erreur: z.ZodError): string {
  const chemin = erreur.issues[0]?.path ?? []
  const [table, index, champ] = chemin
  if (typeof table !== 'string' || !(table in NOMS_TABLES)) return ''
  let lieu = NOMS_TABLES[table as NomTable]
  if (typeof index === 'number') lieu += ` n°${index + 1}`
  if (typeof champ === 'string') lieu += `, champ « ${champ} »`
  return ` (${lieu})`
}

const instant = (iso: string): number => Date.parse(iso)

/** Tolérance d'horloge : au-delà, une date du fichier est jugée impossible (horloge déréglée). */
export const AVANCE_MAX_MS = 24 * 60 * 60 * 1000

const CHAMPS_DATE = ['creeLe', 'modifieLe', 'supprimeLe', 'rangeeLe', 'contexteLe'] as const

/**
 * Première date située plus de 24 h après `maintenant`. Une telle fiche gagnerait toutes
 * les fusions futures (le plus grand `modifieLe` l'emporte) : on la refuse à l'import.
 */
function premiereDateFuture(
  exporteLe: string,
  donnees: Donnees,
  maintenant: Date,
): null | { lieu: string; date: string } {
  const limite = maintenant.getTime() + AVANCE_MAX_MS
  if (instant(exporteLe) > limite) return { lieu: 'date de l’export', date: exporteLe }
  for (const t of TABLES) {
    const fiches = donnees[t] as Partial<Record<(typeof CHAMPS_DATE)[number], string>>[]
    for (let i = 0; i < fiches.length; i++) {
      for (const champ of CHAMPS_DATE) {
        const v = fiches[i][champ]
        if (v !== undefined && instant(v) > limite)
          return { lieu: `${NOMS_TABLES[t]} n°${i + 1}, champ « ${champ} »`, date: v }
      }
      for (const e of (fiches[i] as { evenements?: { le: string }[] }).evenements ?? [])
        if (instant(e.le) > limite) return { lieu: `${NOMS_TABLES[t]} n°${i + 1}, champ « evenements »`, date: e.le }
    }
  }
  return null
}

/**
 * Lit et valide le texte d'un fichier d'export. Ne modifie rien : en cas de refus,
 * le message est affichable tel quel (CA-9).
 */
export function lireFichier(texte: string, maintenant: Date = new Date()): Lecture {
  if (texte.length > TAILLE_MAX_OCTETS) return refus('trop-gros', 'Ce fichier est trop gros pour être une sauvegarde du Guide de vie.')
  if (!texte.replace(/^﻿/, '').trim()) return refus('vide', 'Ce fichier est vide.')

  let brut: unknown
  try {
    brut = JSON.parse(texte.replace(/^﻿/, ''))
  } catch {
    return refus('illisible', "Ce fichier n'est pas une sauvegarde du Guide de vie : son contenu est illisible (abîmé ou d'un autre format).")
  }
  if (!brut || typeof brut !== 'object' || Array.isArray(brut) || (brut as { app?: unknown }).app !== APP)
    return refus('pas-une-sauvegarde', "Ce fichier n'est pas une sauvegarde du Guide de vie.")

  // La version est vérifiée avant le reste : un format plus récent peut avoir une autre forme.
  const version = (brut as { schemaVersion?: unknown }).schemaVersion
  if (typeof version === 'number' && Number.isInteger(version) && version > SCHEMA_VERSION)
    return refus(
      'version-recente',
      `Ce fichier vient d'une version plus récente de l'appli (format ${version}, cette appli lit jusqu'au format ${SCHEMA_VERSION}). Mets l'appli à jour, puis réessaie.`,
    )

  const entete = schemaEntete.safeParse(brut)
  if (!entete.success) return refus('invalide', 'Ce fichier de sauvegarde est abîmé ou incomplet (en-tête).')

  let donneesBrutes: unknown = (brut as { donnees?: unknown }).donnees
  for (let v = entete.data.schemaVersion; v < SCHEMA_VERSION; v++) {
    const migrer = MIGRATIONS[v]
    if (!migrer) return refus('invalide', `Ce fichier utilise un ancien format (${v}) que cette appli ne sait plus lire.`)
    donneesBrutes = migrer(donneesBrutes)
  }

  const donnees = schemaDonnees.safeParse(donneesBrutes)
  if (!donnees.success)
    return refus('invalide', `Ce fichier de sauvegarde est abîmé ou incomplet${lieuErreur(donnees.error)}.`)

  const future = premiereDateFuture(entete.data.exporteLe, donnees.data, maintenant)
  if (future)
    return refus(
      'date-future',
      `Ce fichier contient une date dans le futur (${fmtJourAnnee(future.date)}, ${future.lieu}). L'horloge de l'appareil qui l'a créé était sans doute déréglée : corrige sa date et son heure, exporte à nouveau, puis réessaie.`,
    )

  return {
    ok: true,
    fichier: {
      app: APP,
      schemaVersion: SCHEMA_VERSION,
      exporteLe: entete.data.exporteLe,
      donnees: dedoublonner(donnees.data),
      formatOrigine: entete.data.schemaVersion,
    },
  }
}

/* ---------- Fusion ---------- */

/** Vrai si `distant` doit remplacer `local` (fiche modifiable) : strictement plus récente. */
const plusRecente = (distant: { modifieLe: string }, local: { modifieLe: string }): boolean =>
  instant(distant.modifieLe) > instant(local.modifieLe)

/** Liens à id déterministe : leurs cycles passés (`evenements`) sont unis à la fusion (`domain/liens.ts`). */
const TABLES_LIENS: ReadonlySet<NomTable> = new Set<NomTable>(['rattachements', 'contradictions', 'soutiens', 'questionTags'])

/**
 * Fusion de deux versions d'un même tag : la plus récente (`gagnant`) donne le nom, mais `supprimeLe` et
 * `fusionneDans` sont COLLANTS : s'ils manquent au gagnant, ils sont repris du perdant (CA-73 : une suppression ou une
 * fusion de tags l'emporte toujours sur un renommage concurrent). S'ils existent des deux côtés, la valeur du gagnant
 * reste ; à `modifieLe` égal, `fusionneDans` prend la plus petite des deux valeurs (même résultat dans les deux sens).
 * Les champs collants ne passent que d'une version à l'autre du MÊME tag (`creeLe` identique) : deux créations
 * indépendantes du même nom sur deux appareils (id `tag:<cle>`, `creeLe` différents) ne sont pas le même tag, la plus
 * récente reste telle quelle (supprimé sur l'iPhone, recréé ensuite sur le PC avec 15 questions → reste actif).
 * Aucune action ne retire jamais ces deux champs ni ne change `creeLe` : le résultat est le même dans les deux sens et
 * un réimport ne change plus rien.
 */
export function fusionnerTag(gagnant: Tag, perdant: Tag): Tag {
  if (perdant.creeLe !== gagnant.creeLe) return gagnant
  const fiche = { ...gagnant }
  if (!fiche.supprimeLe && perdant.supprimeLe) fiche.supprimeLe = perdant.supprimeLe
  if (!fiche.fusionneDans && perdant.fusionneDans) fiche.fusionneDans = perdant.fusionneDans
  else if (
    fiche.fusionneDans &&
    perdant.fusionneDans &&
    perdant.fusionneDans < fiche.fusionneDans &&
    instant(perdant.modifieLe) === instant(gagnant.modifieLe)
  )
    fiche.fusionneDans = perdant.fusionneDans
  return fiche
}

/** Vrai si la situation `a` (`contexte`, `contexteLe`) l'emporte sur `b` : date plus récente (absente = plus ancienne que
 * tout) ; à date égale, le plus petit texte (même résultat dans les deux sens). */
function situationGagne(a: Question, b: Question): boolean {
  if (a.contexteLe === undefined) return false
  if (b.contexteLe === undefined) return true
  const da = instant(a.contexteLe)
  const db = instant(b.contexteLe)
  if (da !== db) return da > db
  return (a.contexte ?? '') < (b.contexte ?? '')
}

/**
 * Fusion de deux versions d'une question (F5, CA-89) : la plus récente (`gagnant`) donne la fiche, puis le couple
 * (`contexte`, `contexteLe`) le plus récent par `contexteLe` y est recopié : une situation écrite sur un appareil
 * n'est pas perdue quand l'autre renomme la question, un retrait (`''`) se propage s'il est le plus récent.
 * Commutatif et idempotent.
 */
export function fusionnerQuestion(gagnant: Question, perdant: Question): Question {
  if (!situationGagne(perdant, gagnant)) return gagnant
  const fiche: Question = { ...gagnant, contexteLe: perdant.contexteLe }
  if (perdant.contexte === undefined) delete fiche.contexte
  else fiche.contexte = perdant.contexte
  return fiche
}

/**
 * Fiche à garder quand le même id existe des deux côtés (`null` : rien à écrire, `local` reste tel quel).
 * Tables modifiables : la plus récente l'emporte (à égalité, le local) ; pour un lien, la gagnante reçoit en plus
 * les cycles passés de l'autre (`fusionnerLiens`), même quand c'est la locale : alors seul `evenements` change ; pour
 * un tag, elle reçoit les champs collants de l'autre (`fusionnerTag`).
 */
type FicheBrute = { id: string; modifieLe?: string }

function ficheGagnante(t: NomTable, local: FicheBrute, distant: FicheBrute): FicheBrute | null {
  if (TABLES_AJOUT_SEUL.has(t)) return null
  const distantGagne = plusRecente(distant as { modifieLe: string }, local as { modifieLe: string })
  if (t === 'tags') {
    const [gagnant, perdant] = (distantGagne ? [distant, local] : [local, distant]) as unknown as [Tag, Tag]
    const fusion = fusionnerTag(gagnant, perdant)
    if (distantGagne) return fusion as unknown as FicheBrute
    return fusion.supprimeLe === gagnant.supprimeLe && fusion.fusionneDans === gagnant.fusionneDans
      ? null
      : (fusion as unknown as FicheBrute)
  }
  if (t === 'questions') {
    const [gagnant, perdant] = (distantGagne ? [distant, local] : [local, distant]) as unknown as [Question, Question]
    const fusion = fusionnerQuestion(gagnant, perdant)
    // Locale gagnante : rien à écrire, sauf si la situation du fichier est plus récente (seule elle change).
    return distantGagne || fusion !== gagnant ? (fusion as unknown as FicheBrute) : null
  }
  if (!TABLES_LIENS.has(t)) return distantGagne ? distant : null
  const [gagnant, perdant] = (distantGagne ? [distant, local] : [local, distant]) as unknown as [Lien, Lien]
  const fusion = fusionnerLiens(gagnant, perdant) as unknown as FicheBrute
  if (distantGagne) return fusion
  return memesEvenements(fusion as unknown as Lien, local as unknown as Lien) ? null : fusion
}

/**
 * Un même id présent deux fois dans un fichier (fichier assemblé à la main…) :
 * on garde la plus récente (modifiable) ou la première (ajout seul).
 */
export function dedoublonner(d: Donnees): Donnees {
  const sortie = {} as Record<NomTable, unknown[]>
  for (const t of TABLES) {
    const vus = new Map<string, { id: string; modifieLe?: string }>()
    for (const f of d[t] as { id: string; modifieLe?: string }[]) {
      const deja = vus.get(f.id)
      if (!deja) vus.set(f.id, f)
      else {
        const garde = ficheGagnante(t, deja, f)
        if (garde) vus.set(f.id, garde)
      }
    }
    sortie[t] = [...vus.values()]
  }
  return sortie as unknown as Donnees
}

export interface BilanFusion {
  /** Fiches absentes en local, ajoutées. */
  ajouts: number
  /** Fiches modifiables plus récentes dans le fichier, qui remplacent la version locale. */
  misesAJour: number
}

/**
 * Fusionne `distant` (fichier importé) dans `local` (cet appareil).
 * Renvoie uniquement les écritures nécessaires ; aucune fiche locale n'est perdue.
 */
export function fusionner(local: Donnees, distant: Donnees): { ecritures: Ecritures; bilan: BilanFusion } {
  const ecritures: Ecritures = []
  const bilan: BilanFusion = { ajouts: 0, misesAJour: 0 }
  for (const t of TABLES) {
    const locales = new Map((local[t] as { id: string; modifieLe?: string }[]).map((f) => [f.id, f]))
    for (const f of distant[t] as { id: string; modifieLe?: string }[]) {
      const l = locales.get(f.id)
      let fiche: FicheBrute | null = f
      if (!l) {
        bilan.ajouts++
      } else {
        fiche = ficheGagnante(t, l, f)
        if (!fiche) continue
        bilan.misesAJour++
      }
      locales.set(f.id, fiche)
      ecritures.push({ table: t, fiche } as Ecritures[number])
    }
  }
  return { ecritures, bilan }
}

/** Nombre total de fiches (toutes tables). */
export const nombreFiches = (d: Donnees): number => TABLES.reduce((n, t) => n + d[t].length, 0)

/* ---------- Suivi des sauvegardes (table `meta`) ---------- */

export const CLES_META = {
  derniereSauvegardeLe: 'derniereSauvegardeLe',
  modifsDepuisSauvegarde: 'modifsDepuisSauvegarde',
  /** Date de la première modification non sauvegardée (sert quand on n'a jamais exporté). */
  modifsDepuisLe: 'modifsDepuisLe',
  persistanceDemandee: 'persistanceDemandee',
} as const

export interface SuiviSauvegarde {
  derniereSauvegardeLe?: string
  modifsDepuisSauvegarde: number
  modifsDepuisLe?: string
}

export function lireSuivi(metas: readonly Meta[]): SuiviSauvegarde {
  const m = new Map(metas.map((x) => [x.cle, x.valeur]))
  const chaine = (v: unknown) => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? v : undefined)
  const n = m.get(CLES_META.modifsDepuisSauvegarde)
  return {
    derniereSauvegardeLe: chaine(m.get(CLES_META.derniereSauvegardeLe)),
    modifsDepuisSauvegarde: typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : 0,
    modifsDepuisLe: chaine(m.get(CLES_META.modifsDepuisLe)),
  }
}

/** Délai (en jours calendaires) au-delà duquel le bandeau de l'Accueil apparaît (CA-11). */
export const DELAI_RAPPEL_JOURS = 7

/**
 * Bandeau « Dernière sauvegarde : il y a N jours » (CA-11) : seulement s'il y a eu des
 * modifications depuis le dernier export ET que celui-ci date de plus de 7 jours.
 * Jamais exporté : on compte depuis la première modification non sauvegardée.
 */
export function bandeauSauvegarde(
  suivi: SuiviSauvegarde,
  maintenant: Date = new Date(),
): null | { jamais: boolean; jours: number } {
  if (suivi.modifsDepuisSauvegarde <= 0) return null
  const reference = suivi.derniereSauvegardeLe ?? suivi.modifsDepuisLe
  if (!reference) return null
  const jours = joursCalendaires(reference, maintenant)
  if (jours <= DELAI_RAPPEL_JOURS) return null
  return { jamais: !suivi.derniereSauvegardeLe, jours }
}
