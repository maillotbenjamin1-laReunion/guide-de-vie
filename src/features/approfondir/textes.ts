/** Textes de l'écran Approfondir (purs, testés). */
import type { TypeProposition } from '../../db/types'
import type { Application } from '../../domain/approfondir/propositions'
import { couper, surUneLigne } from '../../ui/texte'

/**
 * Texte de la cible : dans `sujet.ts` (bundle d'entrée, utilisé par `ouvrir.tsx`), pour que ce module-ci (textes de
 * l'écran) reste dans le chunk d'Approfondir. Réexporté pour l'écran et les tests.
 */
export { sujetDe } from './sujet'

const pluriel = (n: number, mot: string, pl = `${mot}s`): string => `${n} ${n > 1 ? pl : mot}`

/** Étape 2 de « Chercher avec l'IA » (F6, CA-109) : format non reconnu, le message cite le seul titre attendu. */
export const MESSAGE_FORMAT_CONTRADICTIONS =
  'Je n’ai pas reconnu le format. Vérifie que tu as copié toute la réponse, depuis « ### CONTRADICTIONS ».'

/**
 * Étiquette de type des cartes (Design D4 « Cartes Accepter / Rejeter » ; retour #5, CA-115) : ce que la carte
 * deviendra si on l'accepte, lisible sans l'en-tête du groupe. Le texte porte l'information, la couleur (classe
 * `prop-<type>`) ne fait que la doubler.
 */
export const TYPES: Record<TypeProposition, string> = {
  precision: 'Question précisée',
  question: 'Nouvelle sous-question',
  reponse: 'Autre réponse possible',
  objection: 'Objection',
  contradiction: 'Contradiction avec ton fil vert',
  science: 'Ce qu’en dit la science',
}

/** En-tête des cartes de « Chercher avec l'IA » (F6, DF9). */
export const ENTETE_RECHERCHE = 'Contradiction possible'

/**
 * Étiquette d'une carte : `TYPES`, sauf une question rangée dans les grandes questions (« Nouvelle grande question »)
 * et une objection qui vise une réponse classée (« Objection à ta n°2 »).
 */
export function etiquetteCarte(type: TypeProposition, o: { racine?: boolean; rang?: number | null } = {}): string {
  if (type === 'question' && o.racine) return 'Nouvelle grande question'
  if (type === 'objection' && o.rang) return `${TYPES.objection} à ta n°${o.rang}`
  return TYPES[type]
}

/** Noms des types qui ont un « Tout accepter » (retour #4), singulier et pluriel ; tous féminins. */
const NOMS_EN_LOT: Partial<Record<TypeProposition, [string, string]>> = {
  question: ['question', 'questions'],
  reponse: ['autre réponse', 'autres réponses'],
  objection: ['objection', 'objections'],
}

const nomEnLot = (type: TypeProposition, n: number): string => {
  const [un, plusieurs] = NOMS_EN_LOT[type] ?? ['proposition', 'propositions']
  return pluriel(n, un, plusieurs)
}

/** « Tout accepter (4 questions) ». */
export const texteToutAccepter = (type: TypeProposition, n: number): string => `Tout accepter (${nomEnLot(type, n)})`

/** Annonce après « Tout accepter » : « 4 questions acceptées. Annulable carte par carte. » */
export const annonceToutAccepte = (type: TypeProposition, n: number): string =>
  `${nomEnLot(type, n)} ${n > 1 ? 'acceptées' : 'acceptée'}. Annulable carte par carte.`

/** « 7 propositions · 2 acceptées ». */
export const texteCompte = (total: number, acceptees: number): string =>
  `${pluriel(total, 'proposition')} · ${pluriel(acceptees, 'acceptée')}`

/**
 * « 2 lignes non reconnues » (CA-43) ; « 10 propositions de plus ignorées (50 au plus) » ; F6 : « 3 contradictions de
 * plus ignorées (10 au plus) » (plafond des cartes contradiction, compté à part pour que chaque message soit juste).
 */
export function texteIgnorees(ignorees: number, auDela: number, auDelaContradictions = 0): string[] {
  const l: string[] = []
  if (ignorees > 0) l.push(`${pluriel(ignorees, 'ligne non reconnue', 'lignes non reconnues')}.`)
  if (auDela > 0) l.push(`${pluriel(auDela, 'proposition de plus ignorée', 'propositions de plus ignorées')} (50 au plus).`)
  if (auDelaContradictions > 0)
    l.push(`${pluriel(auDelaContradictions, 'contradiction de plus ignorée', 'contradictions de plus ignorées')} (10 au plus).`)
  return l
}

/** F6 (CA-102, CA-107) : fil vert trop court pour y chercher des contradictions. */
export const MOINS_DE_DEUX_REPONSES = 'Il faut au moins 2 réponses dans ton fil vert pour y chercher des contradictions.'

/** F6, 1/3 (CA-107) : « 4 paires déjà examinées ne te seront pas reproposées. » */
export const texteDejaExaminees1 = (n: number): string =>
  n > 1 ? `${n} paires déjà examinées ne te seront pas reproposées.` : '1 paire déjà examinée ne te sera pas reproposée.'

/** F6, 3/3 (CA-109, CA-113) : « 2 paires déjà examinées, non reproposées. » */
export const texteDejaExaminees3 = (n: number): string =>
  n > 1 ? `${n} paires déjà examinées, non reproposées.` : '1 paire déjà examinée, non reproposée.'

/**
 * F6, après « Terminer » de la recherche (CA-111) : « 2 contradictions ajoutées » / « 1 contradiction ajoutée » /
 * « Rien ajouté », puis « N propositions non appliquées : … » s'il y a lieu (règle de `messageFin`).
 */
export function messageFinContradictions(app: Pick<Application, 'appliquees' | 'ignorees'>): string {
  const n = app.appliquees
  const debut = n ? `${pluriel(n, 'contradiction ajoutée', 'contradictions ajoutées')}` : 'Rien ajouté'
  return avecNonAppliquees(debut, app.ignorees)
}

/** « Terminer (2 acceptées) ». */
export const texteTerminer = (acceptees: number): string => `Terminer (${pluriel(acceptees, 'acceptée')})`

/** Confirmation de « Terminer » avec des cartes non traitées (CA-45). */
export const texteNonTraitees = (n: number): string =>
  `${pluriel(n, 'proposition non traitée', 'propositions non traitées')} ${n > 1 ? 'seront abandonnées' : 'sera abandonnée'}.`

/** « « départ » » coupé à 60 caractères, sur une ligne (DP7). */
const depart = (t: string): string => `« ${couper(surUneLigne(t), 60)} »`

/** Confirmation de « Terminer » quand la question de départ va être remplacée (CA-96, I3). */
export const texteRemplacement = (departTexte: string, n: number): string =>
  `${depart(departTexte)} sera remplacée par ${pluriel(n, 'question')}. Tu retrouveras son texte dans leur historique.`

/** Versions plus précises acceptées (CA-96) : le message dit où elles sont (I6 : sans liste, c'est la seule trace). */
function messagePrecisions(app: Pick<Application, 'precisions' | 'departRemplace' | 'departAReponses'>, departTexte: string, enBas: boolean): string {
  const n = app.precisions
  const d = depart(departTexte)
  if (app.departRemplace) return `${pluriel(n, 'question créée', 'questions créées')} à la place de ${d}.`
  if (app.departAReponses) return `${pluriel(n, 'question créée', 'questions créées')}. ${d} a des réponses : elle reste.`
  const ajoutees = `${pluriel(n, 'version plus précise ajoutée', 'versions plus précises ajoutées')}`
  return enBas ? `${ajoutees} en bas de tes grandes questions.` : `${ajoutees} juste après ${d}.`
}

/**
 * Message après « Terminer » : ce qui a été ajouté, et ce qui n'a pas pu l'être. Avec des versions plus précises
 * (F5) : la phrase de CA-96, puis « 1 autre ajout dans ton arbre. » s'il y en a d'autres.
 */
export function messageFin(
  app: Pick<Application, 'appliquees' | 'ignorees'> & Partial<Pick<Application, 'precisions' | 'departRemplace' | 'departAReponses'>>,
  precision?: { departTexte: string; enBas: boolean },
): string {
  let debut = app.appliquees ? `${pluriel(app.appliquees, 'ajout')} dans ton arbre` : 'Rien ajouté'
  if (app.precisions && precision) {
    const autres = app.appliquees - app.precisions
    const p = messagePrecisions({ precisions: app.precisions, departRemplace: !!app.departRemplace, departAReponses: !!app.departAReponses }, precision.departTexte, precision.enBas)
    debut = autres > 0 ? `${p} ${pluriel(autres, 'autre ajout', 'autres ajouts')} dans ton arbre.` : p
  }
  return avecNonAppliquees(debut, app.ignorees)
}

/** « … . N propositions non appliquées : <raison de la première> » s'il y en a. */
function avecNonAppliquees(debut: string, ignorees: Application['ignorees']): string {
  if (!ignorees.length) return debut
  const n = ignorees.length
  return `${debut}${debut.endsWith('.') ? '' : '.'} ${pluriel(n, 'proposition non appliquée', 'propositions non appliquées')} : ${ignorees[0].raison.replace(/\.$/, '')}`
}

/** « Terminer » a écrit, mais la session n'a pas pu être supprimée : rien n'est réécrit (relecture finale). */
export const MESSAGE_NON_CLOSE = 'Enregistré ; la session n’a pas pu être close.'
