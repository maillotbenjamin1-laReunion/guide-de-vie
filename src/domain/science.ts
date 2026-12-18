/**
 * « Ce qu'en dit la science » (fonctionnalité 2, SPEC « Fonctionnalité 2 » §4). Pur : ni React ni Dexie.
 *
 * - `NIVEAUX` : l'échelle à 7 niveaux (code, libellés, explication, jauge 0-4 ou `null` pour Hors science).
 * - `evaluationsDe` / `evaluationCourante` / `niveauCourant` : table `EvaluationScience` en AJOUT SEUL ; la courante
 *   est la plus récente par (`creeLe`, puis id), comme les classements : après une fusion, tous les appareils
 *   retiennent la même.
 * - `aRevoir` : évaluée avant la dernière modification du texte de la réponse (CA-S3).
 * - `resumeFilVert` : « Ta vérité » (CA-S8) ; `nouveauxContraires` : avertissement doux (CA-S9).
 * - `niveauDepuisTexte`, `urlVerification` : réutilisés par Approfondir (étape 11) et les astuces (étape 12).
 *
 * Le niveau n'influe JAMAIS sur le classement ni sur le fil vert (CA-S4) : aucun module de classement ou de fil
 * vert n'importe celui-ci.
 */
import type { EvaluationScience, NiveauScience, Source } from '../db/types'
import type { Etat } from './etat'
import { reponsesFilVert } from './filVert'
import { parDate } from './index'
import { normaliser } from './recherche'
import { versionsDe } from './reponses'
import { estUrlWeb } from './sauvegarde'

export interface InfoNiveau {
  code: NiveauScience
  /** Libellé détaillé (fiche, feuille d'évaluation). */
  libelle: string
  /** Libellé court (listes, fil vert). */
  court: string
  /** Une ligne d'explication (fiche, feuille). */
  explication: string
  /** Exemple montré dans la feuille d'évaluation (Établi, Hors science). */
  exemple?: string
  /** Barres pleines sur 4 ; `null` = pas de jauge (Hors science : bulle de pensée ; Non évalué : pointillé). */
  jauge: number | null
}

/** L'échelle, dans l'ordre d'affichage (Design D9.4 et D9.6). */
export const NIVEAUX: readonly InfoNiveau[] = [
  {
    code: 'etabli',
    libelle: 'Établi',
    court: 'Établi',
    explication: 'Consensus scientifique : preuves massives et concordantes.',
    exemple: 'Ex. : le feu brûle la peau.',
    jauge: 4,
  },
  {
    code: 'soutenu',
    libelle: 'Bien soutenu',
    court: 'Soutenu',
    explication: 'Preuves solides et nombreuses, quelques questions ouvertes.',
    jauge: 3,
  },
  {
    code: 'debattu',
    libelle: 'Débattu',
    court: 'Débattu',
    explication: 'Preuves sérieuses dans plusieurs sens ; les spécialistes ne sont pas d’accord.',
    jauge: 2,
  },
  {
    code: 'hypothese',
    libelle: 'Hypothèse',
    court: 'Hypothèse',
    explication: 'Plausible, mais peu ou pas encore de preuves.',
    jauge: 1,
  },
  {
    code: 'contraire',
    libelle: 'Contredit par les preuves',
    court: 'Contredit',
    explication: 'Les preuves disponibles vont contre.',
    jauge: 0,
  },
  {
    code: 'hors_science',
    libelle: 'Hors du champ de la science',
    court: 'Hors science',
    explication: 'La science ne peut pas trancher : c’est une question de valeurs ou de sens. Ce n’est ni faux, ni faible.',
    exemple: 'Ex. : la vie a-t-elle un sens ?',
    jauge: null,
  },
  {
    code: 'non_evalue',
    libelle: 'Non évalué',
    court: 'Non évalué',
    explication: 'Pas encore évalué (ou remis à zéro).',
    jauge: null,
  },
]

const PAR_CODE = new Map(NIVEAUX.map((n) => [n.code, n]))

/** Infos d'un niveau (un code inconnu, impossible après validation, est lu « Non évalué »). */
export const infoNiveau = (code: NiveauScience): InfoNiveau => PAR_CODE.get(code) ?? PAR_CODE.get('non_evalue')!

/* ---------- Évaluations ---------- */

const cache = new WeakMap<Etat, ReadonlyMap<string, readonly EvaluationScience[]>>()

function parCible(etat: Etat): ReadonlyMap<string, readonly EvaluationScience[]> {
  let m = cache.get(etat)
  if (!m) {
    const g = new Map<string, EvaluationScience[]>()
    for (const e of etat.evaluationsScience.values()) {
      const l = g.get(e.cibleId)
      if (l) l.push(e)
      else g.set(e.cibleId, [e])
    }
    for (const l of g.values()) l.sort(parDate)
    m = g
    cache.set(etat, m)
  }
  return m
}

/** Évaluations d'une réponse ou d'une astuce, de la plus ancienne à la plus récente. */
export const evaluationsDe = (etat: Etat, cibleId: string): readonly EvaluationScience[] => parCible(etat).get(cibleId) ?? []

/** Évaluation courante = la plus récente (y compris une remise à zéro « Non évalué »). */
export function evaluationCourante(etat: Etat, cibleId: string): EvaluationScience | undefined {
  const l = evaluationsDe(etat, cibleId)
  return l[l.length - 1]
}

/** Niveau courant (« Non évalué » sans évaluation). */
export const niveauCourant = (etat: Etat, cibleId: string): NiveauScience => evaluationCourante(etat, cibleId)?.niveau ?? 'non_evalue'

/**
 * Date de la dernière modification du TEXTE d'une réponse (une version qui ne change que « Pourquoi j'y crois »
 * ne compte pas : l'affirmation évaluée n'a pas changé). `undefined` si le texte n'a jamais changé.
 */
export function derniereModifTexte(etat: Etat, reponseId: string): string | undefined {
  const vs = versionsDe(etat, reponseId)
  let date: string | undefined
  for (let i = 1; i < vs.length; i++) if (vs[i].texte !== vs[i - 1].texte) date = vs[i].creeLe
  return date
}

/**
 * « Évaluée avant la dernière modification du texte — à revoir ? » (CA-S3) : l'évaluation courante (hors « Non
 * évalué ») est antérieure à la dernière modification du texte de la réponse.
 */
export function aRevoir(etat: Etat, reponseId: string): boolean {
  const e = evaluationCourante(etat, reponseId)
  if (!e || e.niveau === 'non_evalue') return false
  const modif = derniereModifTexte(etat, reponseId)
  return modif !== undefined && Date.parse(e.creeLe) < Date.parse(modif)
}

/** Sources affichables : liens filtrés à nouveau (http(s) seulement), même si la base contenait autre chose. */
export function sourcesAffichables(sources: readonly Source[]): Source[] {
  return sources.map((s) => {
    if (s.url === undefined || estUrlWeb(s.url)) return s
    const { url: _retire, ...reste } = s
    return reste
  })
}

/** Libellé de l'origine (Design D9.3). */
export function libelleOrigine(origine: EvaluationScience['origine']): string {
  if (origine === 'ia') return 'proposé par l’IA'
  if (origine === 'ia_modifiee') return 'proposé par l’IA, modifié par toi'
  return 'par toi'
}

/** Recherche Google Scholar sur le texte d'une source (« Vérifier », CA-S6 ; décision du 16/12). */
export function urlVerification(texte: string): string {
  return `https://scholar.google.com/scholar?q=${encodeURIComponent(texte.trim())}`
}

/* ---------- Fil vert : « Ta vérité » (CA-S8) et avertissement doux (CA-S9) ---------- */

export interface LigneResume {
  niveau: NiveauScience
  nombre: number
}

export interface ResumeScience {
  /** Nombre de réponses du fil vert. */
  total: number
  /** Une ligne par niveau présent, dans l'ordre de l'échelle (« Non évalué » en dernier). */
  lignes: LigneResume[]
}

/** Résumé science des réponses du fil vert (par défaut, celles de `etat`). */
export function resumeFilVert(etat: Etat, reponses: Iterable<string> = reponsesFilVert(etat)): ResumeScience {
  const compte = new Map<NiveauScience, number>()
  let total = 0
  for (const r of reponses) {
    total++
    const n = niveauCourant(etat, r)
    compte.set(n, (compte.get(n) ?? 0) + 1)
  }
  return { total, lignes: NIVEAUX.filter((n) => compte.has(n.code)).map((n) => ({ niveau: n.code, nombre: compte.get(n.code)! })) }
}

const MOTS: Record<NiveauScience, [string, string]> = {
  etabli: ['établie', 'établies'],
  soutenu: ['bien soutenue', 'bien soutenues'],
  debattu: ['débattue', 'débattues'],
  hypothese: ['hypothèse', 'hypothèses'],
  contraire: ['contredite par les preuves', 'contredites par les preuves'],
  hors_science: ['hors science', 'hors science'],
  non_evalue: ['non évaluée', 'non évaluées'],
}

/** Mot d'une ligne de « Ta vérité », accordé (« établies », « 1 hypothèse »…). */
export const motResume = (niveau: NiveauScience, nombre: number): string => MOTS[niveau][nombre > 1 ? 1 : 0]

/** « 3 établies », « 1 hypothèse », « 5 hors science ». */
export const texteLigneResume = (l: LigneResume): string => `${l.nombre} ${motResume(l.niveau, l.nombre)}`

/** Réponses du fil vert évaluées « Contredit par les preuves ». */
export function contrairesFilVert(etat: Etat): Set<string> {
  const s = new Set<string>()
  for (const r of reponsesFilVert(etat)) if (niveauCourant(etat, r) === 'contraire') s.add(r)
  return s
}

/**
 * Réponses du fil vert « Contredit par les preuves » après une action qui ne l'étaient pas avant (nouvelle
 * évaluation, ou réponse qui entre dans le fil vert) : l'avertissement doux s'affiche (CA-S9).
 */
export function nouveauxContraires(avant: Etat, apres: Etat): string[] {
  const deja = contrairesFilVert(avant)
  return [...contrairesFilVert(apres)].filter((r) => !deja.has(r))
}

export const AVERTISSEMENT_CONTRAIRE =
  'Cette réponse de ton fil vert va contre les preuves disponibles. Tu peux la garder : c’est ton choix.'

/* ---------- Reconnaissance d'un niveau écrit par une IA (étape 11) ---------- */

/** Mots-clés (texte normalisé), du plus spécifique au plus général : « bien soutenu » avant « soutenu »… */
const MOTS_CLES: readonly [RegExp, NiveauScience][] = [
  [/\bhors\b|pas scientifique|philosoph|valeur/, 'hors_science'],
  [/contredit|refute|\bfaux\b|contraire/, 'contraire'],
  [/non evalue|pas evalue/, 'non_evalue'],
  [/debat|controvers/, 'debattu'],
  [/hypothese|speculati/, 'hypothese'],
  [/soutenu|solide/, 'soutenu'],
  [/etabli|consensus|\bcertain/, 'etabli'],
]

/**
 * Niveau reconnu dans un texte libre (« Bien soutenu », « DÉBATTU », « contredit par les preuves »…), ou `null`
 * si rien n'est reconnu (la carte d'Approfondir demandera alors de choisir).
 */
export function niveauDepuisTexte(s: string): NiveauScience | null {
  const t = normaliser(s)
  if (!t.trim()) return null
  for (const [motif, niveau] of MOTS_CLES) if (motif.test(t)) return niveau
  return null
}
