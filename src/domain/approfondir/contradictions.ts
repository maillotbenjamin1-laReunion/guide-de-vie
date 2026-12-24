/**
 * « Chercher avec l'IA » (F6, CA-106 à CA-112 ; SPEC F6 §4.2) : tout le fil vert est copié (codes F1, F2…) avec la
 * consigne stricte ; l'IA répond par des paires `F3 | F7 | pourquoi` ; B les trie une par une. Les paires déjà
 * examinées (refusées sur cet appareil, liens existants ou retirés) sont listées dans le texte copié et écartées à
 * l'analyse. Pur : ni React ni Dexie. Chunk d'Approfondir seulement.
 */
import type { Proposition } from '../../db/types'
import { contexteParDefaut, ErreurAction, type Contexte } from '../actions'
import { appliquer, type Ecritures, type Etat } from '../etat'
import { idContradiction } from '../ids'
import { borner, estAucunePaire, lire, PREMIERE_LIGNE_CONTRADICTIONS } from './analyse'
import { CONSIGNE_CONTRADICTIONS, EXEMPLES, FIL_VERT_MAX, lignesFilVert, ordreFilVert, type LigneFilVert, type References } from './prompt'
import { CONTRADICTIONS_MAX, ecrituresContradiction, empechement, estExemple, TEXTE_MAX, type Analyse, type Application } from './propositions'

export { PREMIERE_LIGNE_CONTRADICTIONS }

/** Paires « déjà examinées » écrites au plus dans le texte copié (toutes sont écartées à l'analyse). */
export const EXAMINEES_MAX_TEXTE = 100

/** Ce qu'il faut savoir pour écrire le texte copié de la recherche et relire la réponse. */
export interface ContexteContradictions {
  /** Tout le fil vert (au plus `FIL_VERT_MAX`), codes F1, F2… dans l'ordre de l'arbre. */
  filVert: LigneFilVert[]
  /** `numeros` vide ; `filVert` = codes de la copie (gardés dans la session). */
  references: References
  /** Réponses du fil vert non recopiées (au-delà de `FIL_VERT_MAX`), à l'étape 1 seulement. */
  filVertCoupe: number
  /** Nombre de réponses du fil vert aujourd'hui (« Tout ton fil vert (N réponses) »). */
  total: number
}

/**
 * Contexte de la recherche : tout le fil vert. `references` : celles de la copie (session) ; sans elles, l'état actuel.
 * Une réponse qui n'existe plus est sautée (son code n'est plus reconnu à l'analyse).
 */
export function contexteContradictions(etat: Etat, references?: References): ContexteContradictions {
  const tous = ordreFilVert(etat)
  const ref = references ?? { numeros: [], filVert: tous.slice(0, FIL_VERT_MAX).map((l) => l.reponseId) }
  return {
    filVert: lignesFilVert(etat, ref.filVert),
    references: ref,
    filVertCoupe: references ? 0 : Math.max(0, tous.length - FIL_VERT_MAX),
    total: tous.length,
  }
}

/**
 * Paires déjà examinées (CA-112) : tous les liens « contredit » (actifs, hors fil vert, retirés — « Ce n'est plus une
 * contradiction » se déduit du lien retiré), du plus ancien au plus récent, puis les refus mémorisés sur cet appareil.
 * « Plus récentes » est approximatif, et assumé : les refus ne sont pas datés (`meta.contradictionsRefusees` ne garde que
 * les ids, dans l'ordre d'ajout), ils passent donc tous après les liens, même un refus ancien après un lien récent. Le
 * texte copié n'en liste que les 100 derniers (`EXAMINEES_MAX_TEXTE`) : au-delà, une paire ancienne peut être
 * reproposée par l’IA, mais elle reste écartée à l’analyse (le filtre prend l’ensemble : tous les liens et les refus gardés, ≤ 1 000).
 */
export function pairesExaminees(etat: Etat, refus: Iterable<string>): Set<string> {
  const liens = [...etat.contradictions.values()].sort((x, y) => x.modifieLe.localeCompare(y.modifieLe))
  const sortie = new Set(liens.map((c) => c.id))
  for (const id of refus) {
    sortie.delete(id)
    sortie.add(id)
  }
  return sortie
}

/**
 * Paires examinées dont les deux réponses ont un code dans le texte copié, écrites « F2-F5 » (petit code d'abord),
 * dans l'ordre de `examinees` (les plus récentes à la fin).
 */
export function examineesCodees(ctx: Pick<ContexteContradictions, 'filVert'>, examinees: Iterable<string>): string[] {
  const codes = new Map(ctx.filVert.map((f) => [f.reponseId, Number(f.code.slice(1))]))
  const sortie: string[] = []
  for (const id of examinees) {
    const [a, b] = id.split('~')
    const ca = codes.get(a)
    const cb = codes.get(b)
    if (ca === undefined || cb === undefined || idContradiction(a, b) !== id) continue
    sortie.push(`F${Math.min(ca, cb)}-F${Math.max(ca, cb)}`)
  }
  return sortie
}

/**
 * Texte copié de la recherche (CA-108) : première ligne propre, tout le fil vert (`F1. question → réponse n°1`), la
 * consigne stricte, les paires déjà examinées (au plus 100, les plus récentes) et le format `### CONTRADICTIONS`.
 * Jamais « Ma situation », ni « pourquoi j'y crois », ni les réponses non n°1, ni les tags, ni d'identifiant interne.
 */
export function construirePromptContradictions(ctx: ContexteContradictions, examinees: Iterable<string>): string {
  const ligne = (t: string): string => t.replace(/\s+/g, ' ').trim()
  const L: string[] = [PREMIERE_LIGNE_CONTRADICTIONS, '', 'Mon fil vert (ce que je pense aujourd’hui : chaque question et ma réponse n°1) :']
  for (const f of ctx.filVert) L.push(`${f.code}. ${ligne(f.question)} → ${ligne(f.reponse)}`)
  if (ctx.filVertCoupe) L.push(`(et ${ctx.filVertCoupe} autres, non recopiées)`)
  L.push('', 'Trouve les paires de réponses de mon fil vert qui se contredisent.', CONSIGNE_CONTRADICTIONS)
  const deja = examineesCodees(ctx, examinees).slice(-EXAMINEES_MAX_TEXTE)
  if (deja.length) L.push(`Paires déjà examinées, ne les repropose pas : ${deja.join(', ')}`)
  L.push(
    '',
    'Réponds UNIQUEMENT avec le texte ci-dessous, dans un seul bloc de code, sans rien ajouter.',
    'Garde le titre ### tel quel, une ligne par paire commençant par « - ».',
    '### CONTRADICTIONS',
    `- ${EXEMPLES.paire}`,
  )
  return L.join('\n')
}

/* ---------- Lecture des paires ---------- */

const CODE = String.raw`[[(«"“]?\s*F\s?(\d{1,4})\s*[\])»"”]?`
/**
 * Paire en tête d'élément (CA-109) : `F3 | F7 | pourquoi`, `F3 et F7 | pourquoi`, `F3 ↔ F7 : pourquoi`,
 * `F3/F7 - pourquoi`, `F3 - F7`, `[F3] | [F7]`, `F3 <-> F7`… Ancrée au début, codes entiers (`F12` n'est pas `F1`) :
 * un code cité dans l'explication n'est jamais lu comme une paire.
 */
const RE_PAIRE = new RegExp(
  String.raw`^${CODE}\s*(?:[|｜↔⟷⇔→,&/]|<->|<=>|<>|->|=>|[-–—]|\bet\b|\bvs\b\.?|\bversus\b|\bcontre\b|\bcontredit\b)\s*${CODE}(?![\p{L}\p{N}])\s*(?:[|｜:;,.\-–—]\s*)?([\s\S]*)$`,
  'iu',
)

/** Paire lue en tête de texte : numéros des deux codes et explication (sans les « | » restants), sinon `null`. */
export function lirePaire(texte: string): { a: number; b: number; explication: string } | null {
  const m = RE_PAIRE.exec(texte.trim())
  if (!m) return null
  return { a: Number(m[1]), b: Number(m[2]), explication: m[3].replace(/\s*[|｜]\s*/g, ' — ').trim() }
}

/**
 * Analyse de la réponse collée (CA-109) : une carte par paire nouvelle, dans l'ordre de l'IA, au plus 10 (les
 * suivantes comptées « au-delà ») ; même paire dans les deux ordres ou en double → une carte ; code inconnu, même code
 * des deux côtés, ligne d'exemple, ligne hors de la section : ligne non reconnue ; « - aucune » : ni carte ni ligne ;
 * paire déjà examinée (refus, lien existant ou retiré) : écartée et comptée à part.
 */
export function analyserContradictions(
  texte: string,
  ctx: Pick<ContexteContradictions, 'filVert'>,
  etat: Etat,
  examinees: ReadonlySet<string>,
): Analyse {
  const lecture = lire(texte)
  const codes = new Map(ctx.filVert.map((f) => [f.code.toUpperCase(), f.reponseId]))
  const vues = new Set<string>()
  const propositions: Proposition[] = []
  let ignorees = lecture.ignorees
  let dejaExaminees = 0
  let auDelaContradictions = 0
  for (const el of lecture.elements) {
    const t = el.champs.join(' | ')
    if (el.section !== 'contradiction' || estExemple(t)) {
      ignorees++
      continue
    }
    if (estAucunePaire(t)) continue
    const p = lirePaire(t)
    const a = p ? codes.get(`F${p.a}`) : undefined
    const b = p ? codes.get(`F${p.b}`) : undefined
    if (!p || !a || !b || a === b) {
      ignorees++
      continue
    }
    const id = idContradiction(a, b)
    if (vues.has(id)) continue
    vues.add(id)
    if (examinees.has(id) || etat.contradictions.has(id)) {
      dejaExaminees++
      continue
    }
    if (propositions.length >= CONTRADICTIONS_MAX) {
      auDelaContradictions++
      continue
    }
    propositions.push({
      id: `p${propositions.length + 1}`,
      type: 'contradiction',
      texte: '',
      reponseVisee: a,
      autreReponse: b,
      decision: null,
      modifiee: false,
      ...(p.explication ? { explication: borner(p.explication, TEXTE_MAX) } : {}),
    })
  }
  return {
    propositions,
    ignorees,
    auDela: 0,
    auDelaContradictions,
    dejaExaminees,
    promptRecolle: !propositions.length && lecture.ressembleAuPrompt,
    sectionTrouvee: lecture.sections.includes('contradiction'),
  }
}

/* ---------- Terminer ---------- */

export interface ApplicationContradictions extends Application {
  /** Ids (`a~b`) des liens écrits, dans l'ordre des cartes. */
  ajoutees: string[]
}

/**
 * Écritures des paires acceptées (CA-111) : chacune devient un lien « contredit » (`via: 'approfondir'`, « Pourquoi »
 * de l'IA), calculée sur l'état déjà simulé des précédentes, dates +1 ms. Une paire empêchée (réponse supprimée, lien
 * marqué entre-temps) n'est pas appliquée, avec sa raison. Rien n'est écrit ici (l'appelant simule et écrit, CA-37).
 */
export function ecrituresContradictions(
  etat: Etat,
  propositions: readonly Proposition[],
  horloge: Contexte = contexteParDefaut,
): ApplicationContradictions {
  let t = Date.parse(horloge.maintenant())
  const ctx: Contexte = { maintenant: () => new Date(t++).toISOString(), nouvelId: horloge.nouvelId }
  let courant = etat
  const ecritures: Ecritures = []
  const ignorees: Application['ignorees'] = []
  const ajoutees: string[] = []
  for (const p of propositions) {
    if (p.decision !== 'acceptee' || p.type !== 'contradiction') continue
    try {
      const raison = empechement(p, courant)
      if (raison) throw new ErreurAction(raison)
      const e = ecrituresContradiction(courant, p, ctx)
      courant = appliquer(e, courant)
      ecritures.push(...e)
      ajoutees.push(idContradiction(p.reponseVisee!, p.autreReponse!))
    } catch (err) {
      if (!(err instanceof ErreurAction)) throw err
      ignorees.push({ id: p.id, raison: err.message })
    }
  }
  return { ecritures, appliquees: ajoutees.length, ignorees, precisions: 0, departRemplace: false, departAReponses: false, ajoutees }
}

/**
 * Refus à mémoriser à « Terminer » (CA-112) : cartes de contradiction rejetées. Une carte « existe déjà » rejetée n'est
 * pas un refus ; une carte non traitée non plus.
 */
export function refusDeLaSession(propositions: readonly Proposition[]): string[] {
  return propositions
    .filter((p) => p.type === 'contradiction' && p.decision === 'rejetee' && !p.existeDeja && p.reponseVisee && p.autreReponse)
    .map((p) => idContradiction(p.reponseVisee!, p.autreReponse!))
}
