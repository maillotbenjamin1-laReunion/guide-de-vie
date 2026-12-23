/**
 * Historique d'une question et d'une réponse, reconstruit à partir des tables en ajout seul
 * (`ClassementVersion`, `ReponseVersion`) et des dates des réponses (SPEC §4, CA-30). Pur.
 * Aucune table « journal » : rien à tenir en double, rien ne peut diverger.
 *
 * Étape 5 : classements (avant → après, raison), réponses ajoutées / modifiées / écartées / rétablies.
 * Étape 7 : sous-questions ajoutées (ou rangées aussi ici) et retirées, d'après les `Rattachement`.
 * Étape 9 : contradictions marquées et retirées, d'après les `Contradiction` (création, `supprimeLe`).
 * Étape 10 : évaluations « Ce qu'en dit la science », d'après les `EvaluationScience` (CA-S2).
 */
import { JSNP, type ClassementVersion, type EvaluationScience, type NiveauScience, type Reponse, type Via } from '../db/types'
import { classementsDe, normaliser, type Classement } from './classement'
import type { Etat } from './etat'
import { indexDe } from './index'
import { evenementsDuLien } from './liens'
import { ajouteeEnN1, historiqueVersions, texteReponse, versionsDe, type EntreeVersion } from './reponses'
import { evaluationsDe } from './science'

/** Une ligne d'un classement passé : id de réponse (ou `'?'`) et son texte à cette date. */
export interface LigneHisto {
  id: string
  /** Texte de la réponse à la date du classement (`''` pour « Je ne sais pas encore »). */
  texte: string
}

/** Un classement enregistré, avec le classement effectif juste avant et juste après. */
export interface EtapeClassement {
  version: ClassementVersion
  avant: Classement
  apres: Classement
  /** Ce classement n'a fait que placer une nouvelle réponse en n°1 (case « C'est ma réponse n°1 »). */
  ajoutEnN1?: string
}

const instant = (iso: string): number => Date.parse(iso)

/** Réponses de la question qui existaient à l'instant `t` (créées avant, pas encore supprimées). */
function reponsesA(toutes: readonly Reponse[], t: number, inclus: boolean): Reponse[] {
  return toutes.filter((r) => {
    const c = instant(r.creeLe)
    if (inclus ? c > t : c >= t) return false
    return !r.supprimeLe || instant(r.supprimeLe) > t
  })
}

/** Texte d'une réponse à l'instant `t` (sa version la plus récente à cette date, sinon la première). */
export function texteA(etat: Etat, reponseId: string, t: number): string {
  const vs = versionsDe(etat, reponseId)
  let texte = vs[0]?.texte ?? ''
  for (const v of vs) if (instant(v.creeLe) <= t) texte = v.texte
  return texte
}

/**
 * Chaque classement enregistré d'une question, du plus ancien au plus récent, avec le classement effectif
 * juste avant (classement précédent + réponses existant à cette date) et juste après.
 * Après une fusion, deux classements concurrents se suivent dans l'ordre chronologique : le second
 * s'affiche « avant → après » par rapport au premier, comme ce qu'a vu le classement effectif.
 */
export function etapesClassement(etat: Etat, questionId: string): EtapeClassement[] {
  const versions = classementsDe(etat, questionId)
  const toutes = [...(indexDe(etat).reponsesParQuestion.get(questionId) ?? [])].sort(
    (a, b) => instant(a.creeLe) - instant(b.creeLe) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  )
  return versions.map((v, i) => {
    const t = instant(v.creeLe)
    const avant = normaliser(versions[i - 1], reponsesA(toutes, t, false))
    const apres = normaliser(v, reponsesA(toutes, t, true))
    const tete = v.ordre[0]
    const nouvelle = toutes.find((r) => r.id === tete && instant(r.creeLe) === t)
    return nouvelle ? { version: v, avant, apres, ajoutEnN1: nouvelle.id } : { version: v, avant, apres }
  })
}

const sauf = (l: readonly string[], retirer: readonly string[]): string[] => l.filter((x) => !retirer.includes(x))
const memes = (a: readonly string[], b: readonly string[]): boolean => a.length === b.length && a.every((x, i) => x === b[i])

/* ---------- Historique d'une question (CA-30, partie étape 5) ---------- */

/** Une sous-question rangée sous une réponse (ou retirée de là), d'après son `Rattachement`. */
interface ChampsSousQuestion {
  date: string
  questionId: string
  /** Texte actuel de la sous-question. */
  texte: string
  reponseId: string
  /** Sous-question créée par Approfondir (CA-45). */
  via?: Via
}
export type EntreeSousQuestion =
  | ({ type: 'sousQuestion' } & ChampsSousQuestion)
  | ({ type: 'sousQuestionRetiree' } & ChampsSousQuestion)

/** Sous-questions rangées sous une réponse, puis retirées, d'après les rattachements (y compris supprimés). */
function entreesSousQuestions(etat: Etat, reponseId: string): EntreeSousQuestion[] {
  const sortie: EntreeSousQuestion[] = []
  for (const r of indexDe(etat).rattachementsParParent.get(reponseId) ?? []) {
    const q = etat.questions.get(r.questionId)
    if (!q) continue
    const base = { questionId: q.id, texte: q.texte, reponseId }
    for (const e of evenementsDuLien(r))
      sortie.push(
        e.type === 'fait'
          ? { type: 'sousQuestion', date: e.le, ...base, ...(e.via ? { via: e.via } : {}) }
          : { type: 'sousQuestionRetiree', date: e.le, ...base },
      )
  }
  return sortie
}

/** Un lien « contredit » marqué (ou retiré) sur une réponse, d'après sa fiche `Contradiction` (CA-30). */
interface ChampsContradiction {
  date: string
  /** Réponse concernée (de la question, ou la réponse dont on lit l'historique). */
  reponseId: string
  /** Texte actuel de cette réponse. */
  texte: string
  /** L'autre réponse du lien et son texte actuel. */
  autreId: string
  autreTexte: string
  via?: Via
}
export type EntreeContradiction =
  | ({ type: 'contradiction' } & ChampsContradiction)
  | ({ type: 'contradictionRetiree' } & ChampsContradiction)

/**
 * Liens « contredit » d'une réponse, y compris retirés. Un lien retiré puis remarqué reprend la même fiche ; tous ses
 * cycles apparaissent (cycles passés dans `evenements`, `domain/liens.ts`), comme pour un rangement.
 */
function entreesContradictions(etat: Etat, reponseId: string): (EntreeContradiction & { cle: string })[] {
  const sortie: (EntreeContradiction & { cle: string })[] = []
  for (const c of etat.contradictions.values()) {
    if (c.a === c.b || (c.a !== reponseId && c.b !== reponseId)) continue
    const autreId = c.a === reponseId ? c.b : c.a
    const base = {
      reponseId,
      texte: texteReponse(etat, reponseId),
      autreId,
      autreTexte: texteReponse(etat, autreId),
    }
    for (const e of evenementsDuLien(c))
      sortie.push(
        e.type === 'fait'
          ? { type: 'contradiction', date: e.le, ...base, ...(e.via ? { via: e.via } : {}), cle: `${c.id}@${e.le}` }
          : { type: 'contradictionRetiree', date: e.le, ...base, cle: `${c.id}@${e.le}` },
      )
  }
  return sortie
}

/** Une évaluation « Ce qu'en dit la science » d'une réponse (CA-S2 : les précédentes restent dans l'historique). */
export interface EntreeScience {
  type: 'science'
  date: string
  reponseId: string
  /** Texte actuel de la réponse. */
  texte: string
  niveau: NiveauScience
  /** Niveau de l'évaluation précédente (absent pour la première). */
  precedent?: NiveauScience
  origine: EvaluationScience['origine']
  /** Sources passées de « non vérifiée » à « vérifiée » par rapport à l'évaluation précédente (« J'ai vérifié »). */
  sourcesVerifiees: number
}

/** Évaluations d'une réponse, de la plus ancienne à la plus récente, comparées chacune à la précédente. */
function entreesScience(etat: Etat, reponseId: string): (EntreeScience & { cle: string })[] {
  const texte = texteReponse(etat, reponseId)
  const evals = evaluationsDe(etat, reponseId)
  return evals.map((e, i) => {
    const p = evals[i - 1]
    const sourcesVerifiees = p
      ? e.sources.filter((s) => s.verifiee && p.sources.some((x) => !x.verifiee && x.texte === s.texte)).length
      : 0
    return {
      type: 'science',
      date: e.creeLe,
      reponseId,
      texte,
      niveau: e.niveau,
      ...(p ? { precedent: p.niveau } : {}),
      origine: e.origine,
      sourcesVerifiees,
      cle: e.id,
    }
  })
}

/** F5 : une question liée par `preciseDe` (texte lisible même supprimée, CA-97). */
export interface QuestionLiee {
  id: string
  texte: string
  supprimee: boolean
}

export type EntreeQuestion =
  | EntreeSousQuestion
  /** F5 : la question est une version plus précise de `depart` (sa création). */
  | { type: 'creeeEnPrecisant'; date: string; depart: QuestionLiee }
  /** F5 : une version plus précise de cette question a été créée. */
  | { type: 'precisee'; date: string; question: QuestionLiee }
  | EntreeContradiction
  | EntreeScience
  | { type: 'ajoutee'; date: string; reponseId: string; texte: string; enN1: boolean; via?: Via }
  | (Extract<EntreeVersion, { type: 'modifiee' }> & { reponseId: string })
  | {
      type: 'classement'
      date: string
      avant: LigneHisto[]
      apres: LigneHisto[]
      /** L'ordre relatif des réponses a changé (hors réponses écartées ou rétablies par ce classement). */
      ordreChange: boolean
      /** Réponses écartées par ce classement (texte à cette date). */
      ecartees: LigneHisto[]
      /** Réponses rétablies par ce classement. */
      retablies: LigneHisto[]
      raison?: string
    }

const lignes = (etat: Etat, ids: readonly string[], t: number): LigneHisto[] =>
  ids.map((id) => ({ id, texte: id === JSNP ? '' : texteA(etat, id, t) }))

/** Ce qu'un classement a changé : écartées, rétablies, ordre relatif. */
function differences(e: EtapeClassement) {
  const ecartees = e.apres.ecartees.filter((x) => !e.avant.ecartees.includes(x) && e.avant.ordre.includes(x))
  const retablies = e.apres.ordre.filter((x) => e.avant.ecartees.includes(x))
  // On compare les réponses présentes des deux côtés (une réponse créée au même instant n'est que dans « après »).
  const avant = sauf(e.avant.ordre, ecartees).filter((x) => e.apres.ordre.includes(x))
  const apres = sauf(e.apres.ordre, retablies).filter((x) => e.avant.ordre.includes(x))
  return { ecartees, retablies, ordreChange: !memes(avant, apres) }
}

/** Ordre stable à date égale : classement, puis modifications, puis ajouts (le plus récent en premier). */
const POIDS: Record<EntreeQuestion['type'], number> = {
  classement: 0,
  science: 1,
  modifiee: 2,
  contradictionRetiree: 3,
  contradiction: 4,
  sousQuestionRetiree: 5,
  sousQuestion: 6,
  ajoutee: 7,
  precisee: 8,
  creeeEnPrecisant: 9,
}

const liee = (q: { id: string; texte: string; supprimeLe?: string }): QuestionLiee => ({ id: q.id, texte: q.texte, supprimee: !!q.supprimeLe })

/**
 * Historique d'une question, du plus récent au plus ancien. « Réponse ajoutée en n°1 » ne fait qu'une entrée
 * (le classement de même date qui l'a placée en tête n'est pas répété, Design D7). Un classement qui ne change
 * rien (fusion de deux appareils) n'apparaît que s'il porte une raison.
 */
export function historiqueQuestion(etat: Etat, questionId: string): EntreeQuestion[] {
  const sortie: (EntreeQuestion & { cle: string })[] = []
  for (const r of indexDe(etat).reponsesParQuestion.get(questionId) ?? []) {
    const vs = versionsDe(etat, r.id)
    if (!vs.length) continue
    for (const e of historiqueVersions(etat, r.id)) {
      if (e.type === 'ajoutee')
        sortie.push({
          type: 'ajoutee',
          date: r.creeLe,
          reponseId: r.id,
          texte: e.texte,
          enN1: ajouteeEnN1(etat, r.id),
          ...(e.via ? { via: e.via } : {}),
          cle: r.id,
        })
      else sortie.push({ ...e, reponseId: r.id, cle: `${r.id}:${e.date}` })
    }
    for (const e of entreesSousQuestions(etat, r.id)) sortie.push({ ...e, cle: `${r.id}>${e.questionId}@${e.date}` })
    sortie.push(...entreesScience(etat, r.id))
  }
  // Un lien entre deux réponses de la même question n'apparaît qu'une fois.
  const liens = new Set<string>()
  for (const r of indexDe(etat).reponsesParQuestion.get(questionId) ?? [])
    for (const e of entreesContradictions(etat, r.id)) {
      const cle = `${e.type}:${e.cle}`
      if (liens.has(cle)) continue
      liens.add(cle)
      sortie.push(e)
    }
  // F5 (CA-97) : créée en précisant une autre question ; versions plus précises créées depuis celle-ci.
  const q = etat.questions.get(questionId)
  const depart = q?.preciseDe ? etat.questions.get(q.preciseDe) : undefined
  if (q && depart) sortie.push({ type: 'creeeEnPrecisant', date: q.creeLe, depart: liee(depart), cle: depart.id })
  for (const v of indexDe(etat).precisionsDe.get(questionId) ?? []) sortie.push({ type: 'precisee', date: v.creeLe, question: liee(v), cle: v.id })
  for (const e of etapesClassement(etat, questionId)) {
    if (e.ajoutEnN1) continue
    const d = differences(e)
    const raison = e.version.raison
    if (!d.ordreChange && !d.ecartees.length && !d.retablies.length && !raison) continue
    const t = instant(e.version.creeLe)
    sortie.push({
      type: 'classement',
      date: e.version.creeLe,
      avant: lignes(etat, e.avant.ordre, t),
      apres: lignes(etat, e.apres.ordre, t),
      ordreChange: d.ordreChange,
      ecartees: lignes(etat, d.ecartees, t),
      retablies: lignes(etat, d.retablies, t),
      ...(raison ? { raison } : {}),
      cle: e.version.id,
    })
  }
  sortie.sort(
    (a, b) =>
      instant(b.date) - instant(a.date) || POIDS[a.type] - POIDS[b.type] || (a.cle < b.cle ? 1 : a.cle > b.cle ? -1 : 0),
  )
  return sortie.map(({ cle: _cle, ...e }) => e as EntreeQuestion)
}

/* ---------- Historique d'une réponse (CA-23, CA-24) ---------- */

/** Place d'une réponse dans un classement. */
export interface Place {
  /** Rang (1 = la plus convaincante, « Je ne sais pas encore » ignoré). */
  rang: number
  /** En tête du classement (devant « Je ne sais pas encore ») : c'est la réponse n°1 de la question. */
  enTete: boolean
}

export type EntreeReponse =
  | EntreeVersion
  | EntreeSousQuestion
  | EntreeContradiction
  | EntreeScience
  | { type: 'rang'; date: string; avant: Place; apres: Place; raison?: string }
  | { type: 'ecartee'; date: string; raison?: string }
  | { type: 'retablie'; date: string; raison?: string }

function placeDans(ordre: readonly string[], id: string): Place | null {
  const i = ordre.indexOf(id)
  if (i < 0) return null
  return { rang: ordre.slice(0, i + 1).filter((x) => x !== JSNP).length, enTete: i === 0 }
}

/**
 * Historique d'une réponse, du plus récent au plus ancien : ajout (en n°1 le cas échéant), versions du texte
 * (anciens textes intacts), changements de rang (y compris quand une autre réponse passe devant), écartée,
 * rétablie, avec la raison donnée au classement ; sous-questions et contradictions marquées / retirées.
 */
export function historiqueReponse(etat: Etat, reponseId: string): EntreeReponse[] {
  const r = etat.reponses.get(reponseId)
  if (!r) return []
  const sortie: EntreeReponse[] = [...historiqueVersions(etat, reponseId)]
  // Plus anciennes d'abord : le tri final inverse l'ordre d'insertion à date égale.
  sortie.push(...entreesSousQuestions(etat, reponseId).sort((a, b) => instant(a.date) - instant(b.date)))
  sortie.push(
    ...entreesContradictions(etat, reponseId)
      .sort((a, b) => instant(a.date) - instant(b.date))
      .map(({ cle: _cle, ...e }) => e as EntreeContradiction),
  )
  sortie.push(...entreesScience(etat, reponseId).map(({ cle: _cle, ...e }) => e as EntreeScience))
  for (const e of etapesClassement(etat, r.questionId)) {
    if (e.ajoutEnN1 === reponseId) continue
    const raison = e.version.raison ? { raison: e.version.raison } : {}
    const date = e.version.creeLe
    const etaitEcartee = e.avant.ecartees.includes(reponseId)
    const estEcartee = e.apres.ecartees.includes(reponseId)
    const avant = placeDans(e.avant.ordre, reponseId)
    const apres = placeDans(e.apres.ordre, reponseId)
    if (avant && estEcartee) sortie.push({ type: 'ecartee', date, ...raison })
    else if (etaitEcartee && apres) sortie.push({ type: 'retablie', date, ...raison })
    else if (avant && apres && (avant.rang !== apres.rang || avant.enTete !== apres.enTete))
      sortie.push({ type: 'rang', date, avant, apres, ...raison })
  }
  // Tri stable : à date égale, l'ordre d'insertion (versions puis classements) est inversé avec le reste.
  return sortie
    .map((e, i) => ({ e, i }))
    .sort((a, b) => instant(b.e.date) - instant(a.e.date) || b.i - a.i)
    .map(({ e }) => e)
}

/** Libellé d'un changement de rang : « passée de n°3 à n°1 », « « Je ne sais pas encore » passe devant »… */
export function libelleRang(avant: Place, apres: Place): string {
  if (apres.enTete && !avant.enTete)
    return avant.rang === apres.rang ? 'passée devant « Je ne sais pas encore » : ta n°1' : `passée de n°${avant.rang} à n°1`
  if (avant.enTete && !apres.enTete && apres.rang === avant.rang) return '« Je ne sais pas encore » passe devant'
  return `passée de n°${avant.rang} à n°${apres.rang}`
}
