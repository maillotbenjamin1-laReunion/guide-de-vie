/**
 * Types des entités (SPEC.md §4 « Modèle de données », schéma v1 ; `Tag` et `QuestionTag` : schéma v2, fonctionnalité 3).
 * Tous les ids sont des chaînes ; dates en ISO 8601.
 * Entités modifiables : `modifieLe` + `supprimeLe?` (suppression logique, jamais physique).
 * Tables AJOUT SEUL : ReponseVersion, ClassementVersion, EvaluationScience.
 */

export type Via = 'saisie' | 'idee' | 'approfondir'

/**
 * Un marquage (`fait`) ou un retrait (`retire`) PASSÉ d'un lien à id déterministe (rangement, contradiction,
 * soutien). Le cycle en cours reste dans `creeLe` / `supprimeLe` de la fiche ; quand un lien retiré est refait, son
 * cycle précédent est recopié ici (`domain/liens.ts`). À la fusion, les événements des deux appareils sont unis.
 */
export interface EvenementLien {
  type: 'fait' | 'retire'
  le: string
  /** Origine d'un marquage (`fait`), si ce n'est pas une saisie. */
  via?: Via
}

/** Champs communs aux entités modifiables. */
export interface Modifiable {
  creeLe: string
  modifieLe: string
  supprimeLe?: string
}

export interface Question extends Modifiable {
  id: string
  texte: string
  /**
   * F5 « Ma situation » : texte personnel facultatif (1 000 caractères au plus) ; `''` = retirée (le retrait se
   * propage à la fusion). Champ non indexé : aucun changement de schéma IndexedDB, export format 3.
   */
  contexte?: string
  /** F5 : date du dernier changement de `contexte` (fusion champ par champ, `domain/sauvegarde.ts`). */
  contexteLe?: string
  /** F5 : id de la question de départ d'une version plus précise (écrit à la création, jamais modifié). */
  preciseDe?: string
}

/** Parent d'une question rangée dans les grandes questions. */
export const RACINE = 'racine'

/** Où une question est rangée. Plusieurs lignes = plusieurs parents (pont). */
export interface Rattachement extends Modifiable {
  /** `${parentId}>${questionId}` (déterministe) */
  id: string
  questionId: string
  /** `'racine'` ou id d'une Reponse (jamais `null` : IndexedDB n'indexe pas `null`). */
  parentId: string
  ordre: number
  /** Question créée là par Approfondir (« via Approfondir » dans l'historique, CA-45). Absent : saisie. */
  via?: Via
  /** Cycles passés (lien retiré puis refait). Facultatif : absent tant que le lien n'a jamais été refait. */
  evenements?: EvenementLien[]
}

/** Une réponse appartient à UNE question ; son texte est dans ReponseVersion. */
export interface Reponse extends Modifiable {
  id: string
  questionId: string
}

/** AJOUT SEUL ; la version courante est la plus récente. */
export interface ReponseVersion {
  id: string
  reponseId: string
  texte: string
  pourquoi: string
  raison?: string
  via?: Via
  creeLe: string
}

/** Jeton « Je ne sais pas encore » dans un classement. */
export const JSNP = '?'

/** AJOUT SEUL ; le classement courant est le plus récent. */
export interface ClassementVersion {
  id: string
  questionId: string
  /** ids de Reponse + `'?'` */
  ordre: string[]
  ecartees: string[]
  raison?: string
  creeLe: string
}

export interface Contradiction extends Modifiable {
  /** `${min(a,b)}~${max(a,b)}` (déterministe) */
  id: string
  a: string
  b: string
  note?: string
  via?: Via
  /** Cycles passés (lien retiré puis remarqué), voir `EvenementLien`. */
  evenements?: EvenementLien[]
}

export interface Astuce extends Modifiable {
  id: string
  situation: string
  astuce: string
  pourquoi: string
  declencheurs: string[]
}

export interface Soutien extends Modifiable {
  /** `${astuceId}>${reponseId}` (déterministe) */
  id: string
  astuceId: string
  reponseId: string
  /** Cycles passés (lien retiré puis refait), voir `EvenementLien`. */
  evenements?: EvenementLien[]
}

/**
 * Tag libre posé sur des questions (fonctionnalité 3, schéma v2). Id `tag:<cle>` si libre à la création, sinon
 * `nouvelId()` : deux appareils qui créent le même nom obtiennent la même fiche, et un tag supprimé n'est jamais
 * ressuscité. `supprimeLe` et `fusionneDans` sont « collants » à la fusion de deux appareils (`domain/sauvegarde.ts`).
 */
export interface Tag extends Modifiable {
  id: string
  /** Tel qu'affiché, 1 à 40 caractères (`domain/tags.ts`, `nettoyerNomTag`). */
  nom: string
  /** `normaliserTag(nom)` : minuscules, sans accents, espaces réduits. */
  cle: string
  /** Id du tag qui le remplace (« Fusionner avec… ») : ses liens comptent pour ce tag-là (`resoudre`). */
  fusionneDans?: string
}

/** Lien question → tag, à id déterministe (`${tagId}>${questionId}`), retiré logiquement, repris s'il est refait. */
export interface QuestionTag extends Modifiable {
  id: string
  tagId: string
  questionId: string
  /** Cycles passés (lien retiré puis refait), voir `EvenementLien`. */
  evenements?: EvenementLien[]
}

export type NiveauScience =
  | 'etabli'
  | 'soutenu'
  | 'debattu'
  | 'hypothese'
  | 'contraire'
  | 'hors_science'
  | 'non_evalue'

export interface Source {
  texte: string
  url?: string
  verifiee: boolean
}

/** AJOUT SEUL (fonctionnalité 2). */
export interface EvaluationScience {
  id: string
  cible: 'reponse' | 'astuce'
  cibleId: string
  niveau: NiveauScience
  justification: string
  sources: Source[]
  origine: 'manuel' | 'ia' | 'ia_modifiee'
  creeLe: string
}

export type TypeRangement = 'question' | 'reponse' | 'astuce'

export interface Idee extends Modifiable {
  id: string
  texte: string
  rangeeLe?: string
  rangeeEn?: { type: TypeRangement; id: string }
}

/** `precision` (F5) : une version plus précise de la question approfondie (champs utilisés : `texte`, `existeDeja`, `decision`, `modifiee`). */
export type TypeProposition = 'precision' | 'question' | 'reponse' | 'objection' | 'contradiction' | 'science'

export interface Proposition {
  id: string
  type: TypeProposition
  texte: string
  source?: string
  reponseVisee?: string
  autreReponse?: string
  explication?: string
  niveau?: NiveauScience
  justification?: string
  sources?: Source[]
  /** Science : niveau écrit par l'IA quand il n'a pas été reconnu (la carte demande de choisir). */
  niveauTexte?: string
  existeDeja?: boolean
  decision: null | 'acceptee' | 'rejetee'
  modifiee: boolean
}

/** Session Approfondir en cours : LOCALE, non exportée, id toujours `'courante'`. */
export interface SessionApprofondir {
  id: 'courante'
  /** F6 : `{ type: 'filvert' }` (sans id) ⇔ `mode: 'contradictions'` (« Chercher avec l'IA » sur tout le fil vert). */
  cible: { type: 'question' | 'reponse'; id: string } | { type: 'filvert' }
  etape: 1 | 2 | 3
  options: {
    questions: boolean
    reponses: boolean
    objections: boolean
    contradictions: boolean
    science: boolean
    /** F5 : des versions plus précises de la question (absent = non demandé ; jamais sur une réponse). */
    precisions?: boolean
  }
  /** F5 : session ouverte par une entrée « … préciser avec l'IA » (en-tête « Préciser », note) ; absent = Approfondir. */
  mode?: 'preciser' | 'contradictions'
  /** F5 (CA-94) : case « Garder aussi la question de départ » (absent = cochée). */
  garderDepart?: boolean
  inclureFilVert: boolean
  /** F5 : « Inclure ma situation » dans le texte copié (absent = activé, CA-88 ; local, pas de migration). */
  inclureContexte?: boolean
  texteCopie?: string
  /**
   * Numéros des réponses (`numeros[k - 1]` = réponse n°k) et codes du fil vert (`filVert[k - 1]` = code `Fk`) du
   * texte copié : l'analyse relit la réponse de l'IA avec les mêmes, même si l'arbre a changé entre-temps.
   */
  references?: { numeros: string[]; filVert: string[] }
  /**
   * Résultat de la dernière analyse : lignes non reconnues, propositions au-delà de 50 ; F6 : contradictions au-delà
   * de 10 et paires écartées car déjà examinées (CA-109, CA-113).
   */
  analyse?: { ignorees: number; auDela: number; auDelaContradictions?: number; dejaExaminees?: number }
  texteColle: string
  propositions: Proposition[]
  creeLe: string
  modifieLe: string
}

/** Clés connues : seedFait, derniereSauvegardeLe, modifsDepuisSauvegarde, cleApiIA (post-MVP). */
export interface Meta {
  cle: string
  valeur: unknown
}
