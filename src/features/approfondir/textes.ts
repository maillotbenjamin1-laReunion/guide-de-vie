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

/** Entête des cartes (Design D4 « Cartes Accepter / Rejeter »). */
export const TYPES: Record<TypeProposition, string> = {
  precision: 'Version plus précise',
  question: 'Question ouverte',
  reponse: 'Autre réponse',
  objection: 'Objection',
  contradiction: 'Contradiction avec ton fil vert',
  science: 'Ce qu’en dit la science',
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

/** « 2 lignes non reconnues » (CA-43) ; « 10 propositions de plus ignorées (50 au plus) ». */
export function texteIgnorees(ignorees: number, auDela: number): string[] {
  const l: string[] = []
  if (ignorees > 0) l.push(`${pluriel(ignorees, 'ligne non reconnue', 'lignes non reconnues')}.`)
  if (auDela > 0) l.push(`${pluriel(auDela, 'proposition de plus ignorée', 'propositions de plus ignorées')} (50 au plus).`)
  return l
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
  if (!app.ignorees.length) return debut
  const n = app.ignorees.length
  return `${debut}${debut.endsWith('.') ? '' : '.'} ${pluriel(n, 'proposition non appliquée', 'propositions non appliquées')} : ${app.ignorees[0].raison.replace(/\.$/, '')}`
}

/** « Terminer » a écrit, mais la session n'a pas pu être supprimée : rien n'est réécrit (relecture finale). */
export const MESSAGE_NON_CLOSE = 'Enregistré ; la session n’a pas pu être close.'
