/**
 * Propositions d'Approfondir (SPEC §4 « Proposition », CA-43 à CA-45, CA-S5). Pur : ni React ni Dexie.
 *
 * - `analyser` : texte collé → propositions (au plus 50), doublons marqués « existe déjà », lignes ignorées comptées.
 * - `ecrituresPropositions` : à « Terminer », les propositions acceptées → `Ecritures` (`via: 'approfondir'`,
 *   origine `ia` / `ia_modifiee`), à SIMULER avant d'écrire (CA-37, `useEcritureControlee`).
 *   L'IA ne change jamais le classement : une autre réponse arrive en dernier, une question ou une objection devient
 *   une sous-question, une contradiction un lien « contredit », un avis de la science une évaluation.
 */
import { RACINE, type NiveauScience, type Proposition, type Source, type TypeProposition } from '../../db/types'
import {
  ajouterReponse,
  ajouterSousQuestion,
  contexteParDefaut,
  creerGrandeQuestion,
  ErreurAction,
  evaluerScience,
  marquerContradiction,
  suppressionQuestion,
  type Contexte,
} from '../actions'
import { reponsesActives } from '../classement'
import { appliquer, type Ecritures, type Etat } from '../etat'
import { idContradiction } from '../ids'
import { texteReponse } from '../reponses'
import { niveauDepuisTexte } from '../science'
import {
  borner,
  cle,
  codeDansTexte,
  estAucune,
  estAucunePaire,
  estChampSource,
  lire,
  lireCode,
  estMarqueCible,
  lireNumero,
  ressemblance,
  sansGuillemets,
  sansPrefixe,
  sansPrefixeSource,
  texteCite,
  urlDans,
  type Element,
} from './analyse'
import { ecrituresPrecisions, MESSAGE_DEPART_DISPARU, peutRemplacer } from './precisions'
import { EXEMPLES, type ContexteApprofondir } from './prompt'
import { questionActive } from '../questions'

/** Au plus 50 propositions (SPEC §4). */
export const PROPOSITIONS_MAX = 50
/** F6 (CA-113) : au plus 10 propositions de contradiction (la consigne le demande ; l'IA ne le respecte pas toujours). */
export const CONTRADICTIONS_MAX = 10
/** Longueur maximale du texte d'une proposition (question, réponse, objection). */
export const TEXTE_MAX = 500
/** Longueur maximale d'une source citée. */
export const SOURCE_MAX = 300
/** Sources gardées au plus par avis de la science. */
export const SOURCES_MAX = 10

/** Ordre d'affichage des cartes (comme la maquette). */
export const ORDRE_TYPES: readonly TypeProposition[] = ['precision', 'question', 'reponse', 'objection', 'contradiction', 'science']

export interface Analyse {
  propositions: Proposition[]
  /** Lignes non reconnues (dans une section, mais sans proposition possible). */
  ignorees: number
  /** Propositions au-delà de 50, non gardées. */
  auDela: number
  /** F6 : contradictions au-delà de 10, non gardées (comptées à part : le message dit « 10 au plus »). */
  auDelaContradictions: number
  /** F6 (CA-109, CA-113) : paires écartées parce que déjà examinées (refusées ou lien retiré). */
  dejaExaminees: number
  /** Rien de reconnu et le texte ressemble au texte copié : il a sans doute été recollé à la place de la réponse. */
  promptRecolle: boolean
  /**
   * L'IA a bien répondu au format, mais sans rien de nouveau : sans carte, on passe à 3/3 (« rien de nouveau ») plutôt
   * que l'erreur « format ». Recherche F6 (CA-109) : la section `### CONTRADICTIONS` reconnue, même vide. Approfondir
   * (question, réponse) : un « - aucune » dans `### CONTRADICTIONS` (la consigne stricte le demande) ; des titres seuls
   * ou des lignes d'exemple restent « rien reconnu » (CA-43 : réponse sans doute tronquée ou mal copiée).
   */
  sectionTrouvee: boolean
}

/** Sous-question d'une objection acceptée (CA-44) : « Que répondre à : « … » ? ». */
export function questionObjection(texte: string): string {
  const t = sansGuillemets(texte.trim()).replace(/[\s.!?…]+$/u, '')
  return `Que répondre à : « ${t} » ?`
}

/** Morceaux des lignes d'exemple du format (assez longs pour ne jamais apparaître dans une vraie proposition). */
const FRAGMENTS_EXEMPLES = [
  EXEMPLES.precision,
  EXEMPLES.question,
  'une autre réponse possible | Source : auteur',
  `${EXEMPLES.objection} ma réponse n°1`,
  `${EXEMPLES.objection} la réponse à approfondir`,
  EXEMPLES.contradiction.split('|')[1],
  EXEMPLES.paire.split('|')[2],
  'un niveau parmi',
  'justification en une ou deux phrases',
].map(cle)

/** L'élément recopie une ligne d'exemple du format (« - une question que je ne me suis pas posée ») ? */
export const estExemple = (texte: string): boolean => {
  const c = cle(texte)
  return FRAGMENTS_EXEMPLES.some((f) => c.includes(f))
}

const texteDe = (champs: readonly string[]): string => borner(sansGuillemets(champs.join(' | ').trim()), TEXTE_MAX)

/** Sources d'un champ « Sources : a ; b » : texte + lien http(s) éventuel, toutes « non vérifiées ». */
export function lireSources(champ: string): Source[] {
  const sortie: Source[] = []
  for (const brut of sansPrefixeSource(champ).split(/\s*[;；]\s*/)) {
    const s = brut.trim()
    if (!s || estAucune(s)) continue
    const url = urlDans(s)
    const texte = (url ? s.replace(url, '').replace(/\(\s*\)|\[\s*\]/g, '') : s).replace(/^[\s:\-–—,]+|[\s:\-–—,]+$/g, '').trim()
    sortie.push({ texte: borner(texte || url || s, SOURCE_MAX), ...(url ? { url } : {}), verifiee: false })
    if (sortie.length >= SOURCES_MAX) break
  }
  return sortie
}

/** Réponse : `texte | Source : …` (source facultative, aussi « texte (Source : …) » sans barre). */
function lireReponse(champs: string[]): { texte: string; source?: string } {
  let [premier, ...reste] = champs
  if (estChampSource(premier)) return { texte: '' }
  let source: string | undefined
  const iSource = reste.findIndex(estChampSource)
  if (iSource >= 0) source = reste.splice(iSource).map(sansPrefixeSource).join(' ; ')
  else if (reste.length) source = reste.splice(0).join(' ; ')
  else {
    const m = /^(.*?)\s*[([—–-]?\s*\bsources?\s*(?:cit[ée]es?)?\s*:\s*(.+?)\s*[)\]]?\s*$/i.exec(premier)
    if (m && m[1].trim()) {
      premier = m[1].trim()
      source = m[2]
    }
  }
  const s = source?.trim()
  return { texte: texteDe([premier, ...reste]), ...(s && !estAucune(s) ? { source: borner(s, SOURCE_MAX) } : {}) }
}

/** Science : `numéro | niveau | justification | Sources : a ; b`. */
function lireScience(
  el: Element,
  ctx: ContexteApprofondir,
): { reponseVisee?: string; niveau?: NiveauScience; niveauTexte?: string; justification: string; sources: Source[] } {
  const champs = [...el.champs]
  let numero = lireNumero(champs[0] ?? '')
  // « R | niveau | … » (réponse écartée) : la ligne vise la réponse à approfondir, comme une ligne sans numéro.
  const marqueCible = numero === null && estMarqueCible(champs[0] ?? '')
  if (numero !== null || marqueCible) champs.shift()
  else if (ctx.cible.type === 'question' && el.numeroPuce !== undefined) numero = el.numeroPuce
  const iSources = champs.findIndex(estChampSource)
  const sources = iSources >= 0 ? lireSources(champs.splice(iSources).join(' ; ')) : []
  // « Débattu : certains travaux… » : seul le début est le niveau (sinon un mot de la justification le fausserait).
  const brut = sansPrefixe(champs.shift() ?? '', 'niveau')
  const [, tete = brut, queue = ''] = /^(.*?)(?:\s*[:–—]\s+|\s+-\s+|\.\s+)(.*)$/s.exec(brut) ?? []
  const niveau = niveauDepuisTexte(tete)
  const justification = [queue, ...champs.map((c) => sansPrefixe(c, 'justification'))].filter(Boolean).join(' — ')
  const parNumero = numero !== null ? ctx.references.numeros[numero - 1] : undefined
  const reponseVisee = parNumero ?? (ctx.cible.type === 'reponse' && numero === null ? ctx.cible.id : undefined)
  return {
    ...(reponseVisee ? { reponseVisee } : {}),
    // « Non évalué » proposé par une IA n'a pas de sens : la carte demande de choisir.
    ...(niveau && niveau !== 'non_evalue' ? { niveau } : tete ? { niveauTexte: borner(tete, 80) } : {}),
    justification: borner(justification),
    sources,
  }
}

/** Contradiction : `F3 | explication` ; repli : texte cité comparé (exact, puis approché) aux réponses du fil vert. */
function lireContradiction(el: Element, ctx: ContexteApprofondir): { autre: string; explication: string } | null {
  const codes = new Map(ctx.filVert.map((f) => [f.code.toUpperCase(), f.reponseId]))
  const tout = el.champs.join(' | ')
  const tete = lireCode(el.champs[0])
  if (tete) {
    const autre = codes.get(`F${tete.numero}`)
    if (!autre) return null
    return { autre, explication: [tete.reste, ...el.champs.slice(1)].filter(Boolean).join(' — ') }
  }
  const ailleurs = codeDansTexte(tout)
  if (ailleurs !== null && codes.has(`F${ailleurs}`)) return { autre: codes.get(`F${ailleurs}`)!, explication: tout }
  const cite = texteCite(tout) ?? el.champs[0]
  const c = cle(cite)
  const exact = ctx.filVert.find((f) => cle(f.reponse) === c)
  if (exact) return { autre: exact.reponseId, explication: (el.champs.length > 1 ? el.champs.slice(1).join(' — ') : tout.replace(cite, '')).replace(/^[\s«»"“”:\-–—]+/, '').trim() }
  let meilleure: { id: string; score: number } | null = null
  for (const f of ctx.filVert) {
    const score = ressemblance(cite, f.reponse)
    if (score >= 0.6 && (!meilleure || score > meilleure.score)) meilleure = { id: f.reponseId, score }
  }
  return meilleure ? { autre: meilleure.id, explication: el.champs.length > 1 ? el.champs.slice(1).join(' — ') : tout } : null
}

/** Clé de doublon d'une proposition (même type + même contenu). */
function cleDoublon(p: Proposition): string {
  if (p.type === 'contradiction') return `contradiction:${p.reponseVisee}~${p.autreReponse}`
  if (p.type === 'science') return `science:${p.reponseVisee ?? '?'}`
  // Une version plus précise et une question ouverte au même texte deviendraient deux questions identiques.
  return `${p.type === 'precision' ? 'question' : p.type}:${cle(p.texte)}`
}

/**
 * « existe déjà » (CA-44) : identique (texte normalisé) à un élément existant, ou à une proposition précédente de
 * la liste. Question → une question existante ; objection → sa sous-question existe ; autre réponse → une réponse
 * de la question ; contradiction → le lien existe ; science → un avis précédent pour la même réponse.
 */
export function marquerDoublons(propositions: readonly Proposition[], etat: Etat, ctx: ContexteApprofondir): Proposition[] {
  const questions = new Set<string>()
  for (const q of etat.questions.values()) if (!q.supprimeLe) questions.add(cle(q.texte))
  const reponses = new Set(reponsesActives(etat, ctx.questionId).map((r) => cle(texteReponse(etat, r.id))))
  const vues = new Set<string>()
  return propositions.map((p) => {
    const k = cleDoublon(p)
    let existe = vues.has(k)
    vues.add(k)
    // Version plus précise : comme une question ; la question de départ est une question active (« existe déjà :
    // c'est la question de départ », affiché par la carte).
    if (p.type === 'question' || p.type === 'precision') existe ||= questions.has(cle(p.texte))
    if (p.type === 'objection') existe ||= questions.has(cle(questionObjection(p.texte))) || questions.has(cle(p.texte))
    if (p.type === 'reponse') existe ||= reponses.has(cle(p.texte))
    if (p.type === 'contradiction' && p.reponseVisee && p.autreReponse) {
      const c = etat.contradictions.get(idContradiction(p.reponseVisee, p.autreReponse))
      existe ||= !!c && !c.supprimeLe
    }
    const { existeDeja: _avant, ...reste } = p
    return existe ? { ...reste, existeDeja: true } : reste
  })
}

/**
 * Analyse la réponse collée (CA-43) : propositions dans l'ordre des types (questions, autres réponses, objections,
 * contradictions, science), au plus 50, doublons marqués. Les sections non demandées sont acceptées aussi (B trie).
 * Une objection ou une contradiction sans réponse visée, un code de fil vert inconnu : ligne ignorée (comptée).
 * F6 (CA-113) : une paire de `examinees` (refusée, lien retiré) est écartée et comptée à part ; un lien vivant reste
 * une carte « existe déjà » (Rejeter seul, inchangé).
 */
export function analyser(texte: string, ctx: ContexteApprofondir, etat: Etat, examinees?: ReadonlySet<string>): Analyse {
  const lecture = lire(texte)
  let ignorees = lecture.ignorees
  const brutes: Omit<Proposition, 'id'>[] = []
  let contradictions = 0
  let auDelaContradictions = 0
  let dejaExaminees = 0
  let aucune = false
  const base = { decision: null, modifiee: false } as const
  for (const el of lecture.elements) {
    const s = el.section
    if (estExemple(el.champs.join(' | '))) {
      ignorees++
      continue
    }
    if (s === 'precision') {
      // Préciser depuis une réponse n'existe pas (hors périmètre F5) : lignes ignorées, comptées.
      if (ctx.cible.type !== 'question') {
        ignorees++
        continue
      }
      brutes.push({ ...base, type: 'precision', texte: texteDe(el.champs) })
    } else if (s === 'question') {
      const t = texteDe(el.champs)
      brutes.push({ ...base, type: 'question', texte: t, reponseVisee: ctx.visee ?? RACINE })
    } else if (s === 'reponse') {
      brutes.push({ ...base, type: 'reponse', ...lireReponse(el.champs) })
    } else if (s === 'objection') {
      if (!ctx.visee) {
        ignorees++
        continue
      }
      brutes.push({ ...base, type: 'objection', texte: texteDe(el.champs), reponseVisee: ctx.visee })
    } else if (s === 'contradiction') {
      // F6 : la consigne stricte demande « - aucune » s'il n'y en a pas : ni carte, ni ligne ignorée.
      if (estAucunePaire(el.champs.join(' '))) {
        aucune = true
        continue
      }
      const c = ctx.visee ? lireContradiction(el, ctx) : null
      if (!c || c.autre === ctx.visee) {
        ignorees++
        continue
      }
      const id = idContradiction(ctx.visee!, c.autre)
      const lien = etat.contradictions.get(id)
      if (examinees?.has(id) && !(lien && !lien.supprimeLe)) {
        dejaExaminees++
        continue
      }
      // F6 (CA-113) : au plus 10 cartes contradiction, dans l'ordre de l'IA ; les suivantes comptées « au-delà ».
      if (contradictions >= CONTRADICTIONS_MAX) {
        auDelaContradictions++
        continue
      }
      contradictions++
      brutes.push({
        ...base,
        type: 'contradiction',
        texte: '',
        reponseVisee: ctx.visee!,
        autreReponse: c.autre,
        ...(c.explication ? { explication: borner(c.explication, TEXTE_MAX) } : {}),
      })
    } else {
      brutes.push({ ...base, type: 'science', texte: '', ...lireScience(el, ctx) })
    }
  }
  const valides = brutes.filter((p) => p.type === 'contradiction' || p.type === 'science' || p.texte)
  ignorees += brutes.length - valides.length
  valides.sort((a, b) => ORDRE_TYPES.indexOf(a.type) - ORDRE_TYPES.indexOf(b.type))
  const gardees = valides.slice(0, PROPOSITIONS_MAX).map((p, i) => ({ ...p, id: `p${i + 1}` }) as Proposition)
  return {
    propositions: marquerDoublons(gardees, etat, ctx),
    ignorees,
    auDela: Math.max(0, valides.length - PROPOSITIONS_MAX),
    auDelaContradictions,
    dejaExaminees,
    promptRecolle: valides.length === 0 && lecture.ressembleAuPrompt,
    sectionTrouvee: aucune,
  }
}

/* ---------- Validité au moment de trier ou de terminer ---------- */

const reponseVivante = (etat: Etat, id: string | undefined): boolean => {
  if (!id) return false
  const r = etat.reponses.get(id)
  if (!r || r.supprimeLe) return false
  const q = etat.questions.get(r.questionId)
  return !!q && !q.supprimeLe
}

/**
 * Pourquoi une proposition ne peut pas (ou plus) être acceptée (`undefined` = elle le peut) : réponse visée
 * supprimée entre-temps, niveau ou réponse de la science non choisis…
 */
export function empechement(p: Proposition, etat: Etat, departId?: string): string | undefined {
  if (p.type === 'precision') return departId !== undefined && !questionActive(etat, departId) ? MESSAGE_DEPART_DISPARU : undefined
  if (p.type === 'question') return !p.reponseVisee || p.reponseVisee === RACINE || reponseVivante(etat, p.reponseVisee) ? undefined : 'La réponse où la ranger n’existe plus : choisis un autre endroit.'
  if (p.type === 'objection') return reponseVivante(etat, p.reponseVisee) ? undefined : 'La réponse visée n’existe plus.'
  if (p.type === 'contradiction')
    return reponseVivante(etat, p.reponseVisee) && reponseVivante(etat, p.autreReponse) ? undefined : 'Une des deux réponses n’existe plus.'
  if (p.type === 'science') {
    if (!reponseVivante(etat, p.reponseVisee)) return 'Choisis d’abord la réponse.'
    if (!p.niveau) return 'Choisis d’abord un niveau.'
  }
  return undefined
}

/* ---------- Terminer : les propositions acceptées deviennent des écritures ---------- */

export interface Application {
  ecritures: Ecritures
  /** Propositions acceptées réellement transformées en écritures. */
  appliquees: number
  /** Propositions acceptées qui n'ont pas pu l'être (cible disparue, lien déjà marqué…), avec la raison. */
  ignorees: { id: string; raison: string }[]
  /** F5 : versions plus précises devenues des questions (comptées aussi dans `appliquees`). */
  precisions: number
  /** F5 : la question de départ est supprimée (logiquement), remplacée par les versions (CA-96). */
  departRemplace: boolean
  /** F5 : remplacement demandé (case décochée, au moins une version) mais la question de départ a des réponses. */
  departAReponses: boolean
}

export interface OptionsTerminer {
  /** F5 (CA-94) : case « Garder aussi la question de départ » ; absent = cochée. */
  garderDepart?: boolean
}

/** Pourquoi proposé par l'IA, pour une autre réponse acceptée avec une source (elle n'est pas vérifiée). */
export const pourquoiSource = (source: string): string => `Source proposée par l’IA (non vérifiée) : ${source}`

/**
 * Écritures des propositions acceptées, dans l'ordre, chacune calculée sur l'état déjà simulé des précédentes
 * (ordres de rangement, réponses en dernier dans l'ordre des cartes). Les dates se suivent à la milliseconde.
 * Rien n'est écrit ici : l'appelant simule et écrit en une fois (CA-37).
 */
export function ecrituresPropositions(
  etat: Etat,
  questionId: string,
  propositions: readonly Proposition[],
  horloge: Contexte = contexteParDefaut,
  { garderDepart = true }: OptionsTerminer = {},
): Application {
  let t = Date.parse(horloge.maintenant())
  const ctx: Contexte = { maintenant: () => new Date(t++).toISOString(), nouvelId: horloge.nouvelId }
  let courant = etat
  const ecritures: Ecritures = []
  const ignorees: Application['ignorees'] = []
  let appliquees = 0
  // (1) F5 : toutes les versions plus précises acceptées d'un coup, dans l'ordre des cartes (placement juste après).
  const versions = propositions.filter((p) => p.type === 'precision' && p.decision === 'acceptee')
  let precisions = 0
  if (versions.length) {
    try {
      const e = ecrituresPrecisions(courant, questionId, versions.map((p) => p.texte), ctx)
      courant = appliquer(e, courant)
      ecritures.push(...e)
      precisions = e.filter((x) => x.table === 'questions').length
      appliquees += precisions
    } catch (err) {
      if (!(err instanceof ErreurAction)) throw err
      for (const p of versions) ignorees.push({ id: p.id, raison: err.message })
    }
  }
  // (2) Les autres cartes, comme avant.
  for (const p of propositions) {
    if (p.decision !== 'acceptee' || p.type === 'precision') continue
    try {
      const raison = empechement(p, courant)
      if (raison) throw new ErreurAction(raison)
      const e = ecrituresDe(courant, questionId, p, ctx)
      courant = appliquer(e, courant)
      ecritures.push(...e)
      appliquees++
    } catch (err) {
      if (!(err instanceof ErreurAction)) throw err
      ignorees.push({ id: p.id, raison: err.message })
    }
  }
  // (3) En dernier, sur l'état simulé : remplacer la question de départ seulement si elle n'a toujours aucune réponse
  // (une carte « autre réponse » acceptée plus haut la garde). Sans réponse, rien n'est rangé sous elle : pas d'orphelin.
  let departRemplace = false
  let departAReponses = false
  if (!garderDepart && precisions > 0) {
    if (peutRemplacer(courant, questionId)) {
      ecritures.push(...suppressionQuestion(courant, questionId, ctx).ecritures)
      departRemplace = true
    } else departAReponses = true
  }
  return { ecritures, appliquees, ignorees, precisions, departRemplace, departAReponses }
}

/**
 * Faut-il confirmer « Terminer » parce que la question de départ va être remplacée (CA-96, I3) ? Décidé sur l'état
 * simulé de toutes les cartes acceptées, pas sur la seule case : une réponse acceptée dans la session la garde.
 */
export function remplacementPrevu(etat: Etat, questionId: string, propositions: readonly Proposition[], garderDepart: boolean): boolean {
  if (garderDepart || !propositions.some((p) => p.type === 'precision' && p.decision === 'acceptee')) return false
  return ecrituresPropositions(etat, questionId, propositions, contexteParDefaut, { garderDepart }).departRemplace
}

/** Lien « contredit » d'une proposition acceptée, avec l'explication de l'IA comme « Pourquoi » (F6, CA-104). */
export const ecrituresContradiction = (etat: Etat, p: Proposition, ctx: Contexte): Ecritures =>
  marquerContradiction(etat, p.reponseVisee!, p.autreReponse!, ctx, 'approfondir', p.explication)

function ecrituresDe(etat: Etat, questionId: string, p: Proposition, ctx: Contexte): Ecritures {
  switch (p.type) {
    case 'precision':
      // Les versions précises s'écrivent toutes ensemble, avant les autres cartes (`ecrituresPropositions`, étape 1).
      throw new Error('Version précise : à écrire par ecrituresPrecisions, pas carte par carte.')
    case 'question':
      return !p.reponseVisee || p.reponseVisee === RACINE
        ? creerGrandeQuestion(etat, p.texte, ctx, 'approfondir')
        : ajouterSousQuestion(etat, p.reponseVisee, p.texte, ctx, 'approfondir')
    case 'reponse':
      return ajouterReponse(etat, questionId, { texte: p.texte, pourquoi: p.source ? pourquoiSource(p.source) : '', enN1: false }, ctx, 'approfondir')
    case 'objection':
      return ajouterSousQuestion(etat, p.reponseVisee!, questionObjection(p.texte), ctx, 'approfondir')
    case 'contradiction':
      return ecrituresContradiction(etat, p, ctx)
    case 'science':
      return evaluerScience(
        etat,
        'reponse',
        p.reponseVisee!,
        { niveau: p.niveau!, justification: p.justification ?? '', sources: (p.sources ?? []).map((s) => ({ ...s })) },
        ctx,
        p.modifiee ? 'ia_modifiee' : 'ia',
      )
  }
}
