/**
 * Approfondir (SPEC §4 « Approfondir ») : contexte d'une cible et texte copié (prompt). Pur : ni React ni Dexie.
 *
 * Le prompt demande une réponse au FORMAT FIXE, dans un seul bloc de code (claude.ai et ChatGPT ont un bouton
 * « Copier » sur les blocs de code). Les réponses de la question sont référencées par leur numéro (1, 2…) et celles
 * du fil vert par un code court (F1, F2…) : bien plus fiable que de demander à l'IA de recopier un texte exact.
 * Les numéros et les codes du moment de la copie sont gardés dans la session (`References`) : l'analyse relit la
 * réponse avec les mêmes, même si l'arbre a changé entre-temps.
 */
import { JSNP, type SessionApprofondir } from '../../db/types'
import { classementEffectif } from '../classement'
import type { Etat } from '../etat'
import { arbreFilVert, type NoeudFilVert } from '../filVert'
import { questionActive } from '../questions'
import { texteReponse } from '../reponses'
import { idContradiction } from '../ids'
import { PREMIERE_LIGNE_APPROFONDIR } from './analyse'

/** Cible d'un approfondissement : une question ou une réponse (F6 : la recherche sur le fil vert n'en a pas). */
export type Cible = Extract<SessionApprofondir['cible'], { id: string }>
/** Cible d'une session : une question, une réponse, ou tout le fil vert (F6, « Chercher avec l'IA »). */
export type CibleSession = SessionApprofondir['cible']
export type Options = SessionApprofondir['options']

/**
 * Tout coché par défaut (CA-40) : défini dans `session.ts` (bundle d'entrée, utilisé par le bouton « Approfondir »), pour
 * que ce module-ci (texte copié) reste dans le chunk d'Approfondir. Réexporté ici pour les tests.
 */
export { OPTIONS_PAR_DEFAUT } from './session'

/** Au-delà, le fil vert est coupé dans le texte copié (les IA gratuites limitent la longueur des messages). */
export const FIL_VERT_MAX = 150

/** Numéros et codes utilisés dans le texte copié, gardés dans la session. */
export interface References {
  /** `numeros[k - 1]` = id de la réponse n°k de la question. */
  numeros: string[]
  /** `filVert[k - 1]` = id de la réponse du fil vert de code `Fk`. */
  filVert: string[]
}

export interface LigneFilVert {
  code: string
  reponseId: string
  question: string
  reponse: string
}

/** Ce qu'il faut savoir de la cible pour écrire le prompt et relire la réponse. */
export interface ContexteApprofondir {
  cible: Cible
  questionId: string
  question: string
  /** F5 « Ma situation » de la question (absente ou vide : pas de champ). */
  contexte?: string
  /** Texte de la réponse à approfondir (cible réponse). */
  reponse?: string
  /** La réponse à approfondir est écartée : elle n'a pas de numéro. */
  cibleEcartee: boolean
  /** Classement : réponses numérotées et « Je ne sais pas encore » à sa place. */
  lignes: ({ type: 'reponse'; numero: number; id: string; texte: string } | { type: 'jsnp' })[]
  references: References
  /**
   * Réponse visée par les questions, objections et contradictions : la réponse à approfondir, sinon la n°1 de la
   * question (la première classée, même si « Je ne sais pas encore » est devant). `null` si la question n'a aucune
   * réponse classée.
   */
  visee: string | null
  /** Fil vert (codes F1, F2…), sans les réponses de la question elle-même. */
  filVert: LigneFilVert[]
  /** Nombre de réponses du fil vert coupées (au-delà de `FIL_VERT_MAX`). */
  filVertCoupe: number
}

/** Texte sur une ligne (un élément = une ligne dans le prompt). */
const ligne = (t: string): string => t.replace(/\s+/g, ' ').trim()

/** Réponses du fil vert dans l'ordre de l'arbre (grandes questions dans l'ordre de l'Accueil, puis en largeur). */
export function ordreFilVert(etat: Etat): { reponseId: string; questionId: string }[] {
  const sortie: { reponseId: string; questionId: string }[] = []
  const file: NoeudFilVert[] = [...arbreFilVert(etat).racines]
  for (let i = 0; i < file.length; i++) {
    const n = file[i]
    if (n.type !== 'developpee') continue
    if (n.reponseId) sortie.push({ reponseId: n.reponseId, questionId: n.questionId })
    file.push(...n.enfants)
  }
  return sortie
}

const reponseActive = (etat: Etat, id: string): boolean => {
  const r = etat.reponses.get(id)
  return !!r && !r.supprimeLe && !!questionActive(etat, r.questionId)
}

/**
 * Lignes du fil vert à partir des références (`ids[k - 1]` = réponse de code `Fk`) : une réponse qui n'existe plus est
 * sautée, les autres gardent leur code (l'analyse relit la réponse de l'IA avec les codes de la copie).
 */
export function lignesFilVert(etat: Etat, ids: readonly string[]): LigneFilVert[] {
  const filVert: LigneFilVert[] = []
  ids.forEach((id, i) => {
    if (!reponseActive(etat, id)) return
    const q = etat.reponses.get(id)!.questionId
    filVert.push({ code: `F${i + 1}`, reponseId: id, question: questionActive(etat, q)!.texte, reponse: texteReponse(etat, id) })
  })
  return filVert
}

/**
 * Contexte d'une cible, ou `null` si elle n'existe plus (supprimée, ou remplacée par « Tout remplacer »).
 * `references` : celles de la copie (session) ; sans elles, celles de l'état actuel. Une référence vers une réponse
 * qui n'existe plus est ignorée à l'analyse.
 */
export function contexteApprofondir(etat: Etat, cible: Cible, references?: References): ContexteApprofondir | null {
  let questionId: string
  let reponse: string | undefined
  if (cible.type === 'question') {
    if (!questionActive(etat, cible.id)) return null
    questionId = cible.id
  } else {
    if (!reponseActive(etat, cible.id)) return null
    questionId = etat.reponses.get(cible.id)!.questionId
    reponse = texteReponse(etat, cible.id)
  }
  const { texte: question, contexte } = questionActive(etat, questionId)!
  const { ordre, ecartees } = classementEffectif(etat, questionId)
  const lignes: ContexteApprofondir['lignes'] = []
  const numeros: string[] = []
  for (const x of ordre) {
    if (x === JSNP) lignes.push({ type: 'jsnp' })
    else {
      numeros.push(x)
      lignes.push({ type: 'reponse', numero: numeros.length, id: x, texte: texteReponse(etat, x) })
    }
  }
  const tous = ordreFilVert(etat).filter((l) => l.questionId !== questionId)
  const ref: References = references ?? { numeros, filVert: tous.slice(0, FIL_VERT_MAX).map((l) => l.reponseId) }
  const filVert = lignesFilVert(etat, ref.filVert)
  // Sur une question, la visée est la n°1 du MOMENT DE LA COPIE (`ref.numeros`, gardé dans la session) : le texte
  // collé parle de celle-là, même si le classement a changé depuis. Si elle a disparu entre-temps : aucune visée
  // (les cartes qui en dépendent demandent de choisir ou sont bloquées), jamais une autre réponse en silence.
  const n1 = ref.numeros[0]
  const visee = cible.type === 'reponse' ? cible.id : n1 && reponseActive(etat, n1) && etat.reponses.get(n1)!.questionId === questionId ? n1 : null
  return {
    cible,
    questionId,
    question,
    ...(contexte ? { contexte } : {}),
    ...(reponse !== undefined ? { reponse } : {}),
    cibleEcartee: cible.type === 'reponse' && ecartees.includes(cible.id),
    lignes,
    references: ref,
    visee,
    filVert,
    filVertCoupe: references ? 0 : Math.max(0, tous.length - FIL_VERT_MAX),
  }
}

/* ---------- Options possibles ---------- */

export type CleOption = keyof Options

/** Pourquoi une option ne peut pas être cochée (`undefined` = possible). */
export function raisonIndisponible(ctx: ContexteApprofondir, cle: CleOption, inclureFilVert: boolean): string | undefined {
  if (cle === 'objections' && !ctx.visee) return 'Écris d’abord une réponse : les objections portent sur elle.'
  if (cle === 'science' && !ctx.visee) return 'Écris d’abord une réponse : la science s’évalue sur tes réponses.'
  if (cle === 'contradictions') {
    if (!inclureFilVert) return 'Inclus ton fil vert pour y chercher des contradictions.'
    if (!ctx.visee) return 'Écris d’abord une réponse : les contradictions portent sur elle.'
    if (!ctx.filVert.length) return 'Ton fil vert n’a pas encore d’autre réponse.'
  }
  return undefined
}

/**
 * Options réellement demandées (cochées et possibles). « Versions plus précises » (F5) : jamais sur une réponse
 * (l'option n'y est pas proposée, I7 ; garde-fou silencieux, sans message d'indisponibilité).
 */
export function optionsEffectives(ctx: ContexteApprofondir, options: Options, inclureFilVert: boolean): Options {
  const o = { ...options, precisions: !!options.precisions && ctx.cible.type === 'question' }
  for (const cle of Object.keys(o) as CleOption[]) if (o[cle] && raisonIndisponible(ctx, cle, inclureFilVert)) o[cle] = false
  return o
}

export const aucuneOption = (o: Options): boolean => !Object.values(o).some(Boolean)

/* ---------- Texte copié ---------- */

/** Première ligne du texte copié : sert aussi à reconnaître un texte recollé par erreur à la place de la réponse. */
export const PREMIERE_LIGNE = PREMIERE_LIGNE_APPROFONDIR

export const NIVEAUX_PROMPT = 'Établi, Bien soutenu, Débattu, Hypothèse, Contredit par les preuves, Hors du champ de la science'

/**
 * F6 : consigne stricte des contradictions, la même pour Approfondir et « Chercher avec l'IA » (un seul endroit à
 * régler quand on aura de vraies réponses) : vraies contradictions seulement, au plus 10, une phrase d'explication.
 */
export const CONSIGNE_CONTRADICTIONS =
  'Ne retiens que de vraies contradictions : deux réponses qui ne peuvent pas être vraies en même temps. Pas de simples tensions, nuances ou différences d’accent. Au plus 10, les plus fortes d’abord. Explique chacune en une seule phrase. S’il n’y en a aucune, écris « - aucune ».'

/** Lignes d'exemple du format (une par section) : l'analyse les ignore si l'IA les recopie. */
export const EXEMPLES = {
  precision: 'une version plus précise de ma question',
  question: 'une question que je ne me suis pas posée',
  reponse: 'une autre réponse possible | Source : auteur, titre, année (ou « aucune »)',
  objection: 'une objection à',
  contradiction: 'F3 | pourquoi cette réponse de mon fil vert contredit',
  /** F6 : ligne d'exemple de « Chercher avec l'IA ». */
  paire: 'F3 | F7 | pourquoi ces deux réponses ne peuvent pas être vraies en même temps',
  science: `<un niveau parmi : ${NIVEAUX_PROMPT}>`,
} as const

/**
 * Le texte à copier (SPEC §4, Fonctionnalité 2 §4). Seules les sections demandées figurent dans le format.
 * Les textes de B sont mis sur une ligne chacun (le format est « une ligne par élément »).
 * `inclureContexte` (F5, CA-88, activé par défaut) : ligne `Ma situation : « … »` juste sous la question.
 * `examinees` (F6, CA-113) : paires déjà examinées (ids `a~b`) ; avec les contradictions, ligne « Déjà examinées, ne
 * les repropose pas : F2, F7 » (codes dont la paire avec la réponse visée est examinée).
 */
export function construirePrompt(
  ctx: ContexteApprofondir,
  options: Options,
  inclureFilVert: boolean,
  inclureContexte = true,
  examinees?: ReadonlySet<string>,
): string {
  const o = optionsEffectives(ctx, options, inclureFilVert)
  const surReponse = ctx.cible.type === 'reponse'
  const cibleVisee = surReponse ? 'la réponse à approfondir' : 'ma réponse n°1'
  const L: string[] = [PREMIERE_LIGNE, '']
  L.push(`Question : « ${ligne(ctx.question)} »`)
  if (inclureContexte && ctx.contexte) L.push(`Ma situation : « ${ligne(ctx.contexte)} »`)
  if (surReponse) L.push(`Réponse à approfondir : « ${ligne(ctx.reponse ?? '')} »${ctx.cibleEcartee ? ' (je l’ai écartée)' : ''}`)
  L.push('', 'Mes réponses, de la plus à la moins convaincante :')
  if (!ctx.lignes.some((l) => l.type === 'reponse')) L.push('(aucune réponse pour l’instant)')
  for (const l of ctx.lignes) L.push(l.type === 'jsnp' ? '- (je ne sais pas encore)' : `${l.numero}. ${ligne(l.texte)}`)
  if (inclureFilVert && ctx.filVert.length) {
    L.push('', 'Mon fil vert (ce que je pense aujourd’hui) :')
    for (const f of ctx.filVert) L.push(`${f.code}. ${ligne(f.question)} → ${ligne(f.reponse)}`)
    if (ctx.filVertCoupe) L.push(`(et ${ctx.filVertCoupe} autres, non recopiées)`)
  }
  L.push('', 'Propose-moi :')
  if (o.precisions) L.push('- 3 à 5 versions plus précises de ma question')
  if (o.questions) L.push('- des questions que je ne me suis pas posées')
  if (o.reponses) L.push('- d’autres réponses possibles, avec une source si tu en as une')
  if (o.objections) L.push(`- des objections à ${cibleVisee}`)
  if (o.contradictions) L.push(`- les réponses de mon fil vert qui contredisent ${cibleVisee}`)
  if (o.science) L.push(surReponse ? '- ce qu’en dit la science sur la réponse à approfondir' : '- ce qu’en dit la science sur chacune de mes réponses numérotées')
  if (o.contradictions) {
    L.push('', CONSIGNE_CONTRADICTIONS)
    const deja = ctx.filVert.filter((f) => examinees?.has(idContradiction(ctx.visee!, f.reponseId))).map((f) => f.code)
    if (deja.length) L.push(`Déjà examinées, ne les repropose pas : ${deja.join(', ')}`)
  }
  if (o.science)
    L.push(
      '',
      'Évalue l’état des connaissances scientifiques sur chaque réponse, pas mon opinion. Si une réponse mêle un fait et un choix de valeurs, évalue la part factuelle et dis-le. Si la question relève des valeurs ou du sens, réponds Hors du champ de la science.',
    )
  if (o.precisions)
    L.push(
      '',
      `Pour les versions plus précises : garde le sujet de ma question, avec des mots concrets (qui, quoi, dans quelle situation), une seule idée par question, et que chacune puisse recevoir une réponse claire.${inclureContexte && ctx.contexte ? ' Appuie-toi sur ma situation.' : ''} Chaque version est une question qui finit par « ? ».`,
    )
  L.push('', 'Réponds UNIQUEMENT avec le texte ci-dessous, dans un seul bloc de code, sans rien ajouter.')
  L.push('Garde les titres ### tels quels, une ligne par élément commençant par « - ».')
  // Titre « PRÉCISIONS » et jamais « QUESTIONS PRÉCISES » : un titre qui commence par « question » est lu comme QUESTIONS.
  if (o.precisions) L.push('### PRÉCISIONS', `- ${EXEMPLES.precision}`)
  if (o.questions) L.push('### QUESTIONS', `- ${EXEMPLES.question}`)
  if (o.reponses) L.push('### RÉPONSES', `- ${EXEMPLES.reponse}`)
  if (o.objections) L.push('### OBJECTIONS', `- ${EXEMPLES.objection} ${cibleVisee}`)
  if (o.contradictions) L.push('### CONTRADICTIONS', `- ${EXEMPLES.contradiction} ${cibleVisee}`)
  if (o.science) {
    const numero = surReponse ? numeroCible(ctx) : '1'
    L.push(
      '### SCIENCE',
      `- ${numero} | ${EXEMPLES.science} | justification en une ou deux phrases | Sources : … ; … (ou « aucune »)`,
    )
    L.push(surReponse ? '(une seule ligne, pour la réponse à approfondir)' : '(une ligne par réponse numérotée : 1, 2…)')
  }
  if (o.reponses || o.science) L.push('N’invente jamais de source : si tu n’es pas certain qu’elle existe, écris « Sources : aucune ».')
  return L.join('\n')
}

/** Numéro de la réponse à approfondir dans le classement, ou « R » si elle est écartée. */
function numeroCible(ctx: ContexteApprofondir): string {
  const i = ctx.references.numeros.indexOf(ctx.cible.id)
  return i >= 0 ? String(i + 1) : 'R'
}

/* ---------- Ouvrir un service d'IA ---------- */

/**
 * « Ouvrir claude.ai » : une conversation vide, SANS pré-remplissage `?q=` (décision de B, 2026-12-21) : le texte
 * resterait dans l'URL (historique de Safari) ; la copie est la seule méthode.
 */
export const URL_CLAUDE = 'https://claude.ai/new'

/** « Ouvrir ChatGPT » : sans pré-remplissage (non documenté). */
export const URL_CHATGPT = 'https://chatgpt.com/'
