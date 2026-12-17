/**
 * Actions utilisateur : `(Etat, paramètres) → Ecritures`, pures.
 * Les composants appellent ces fonctions puis `ecrire()` (db/ecrire.ts).
 */
import { JSNP, RACINE, type ClassementVersion, type Idee, type Question, type Reponse, type Via } from '../db/types'
import { classementEffectif, dernierClassement, reponsesActives, type Classement } from './classement'
import type { Ecritures, Etat } from './etat'
import { idRattachement, nouvelId } from './ids'
import { grandesQuestions, ordreSuivantRacine } from './questions'
import { versionCourante } from './reponses'

/** Horloge et générateur d'ids injectables (tests). */
export interface Contexte {
  maintenant: () => string
  nouvelId: () => string
}

export const contexteParDefaut: Contexte = {
  maintenant: () => new Date().toISOString(),
  nouvelId: () => nouvelId(),
}

/** Erreur d'action avec un message affichable tel quel. */
export class ErreurAction extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ErreurAction'
  }
}

/** Texte saisi nettoyé : espaces de début et de fin retirés, fins de ligne unifiées. */
export const nettoyerTexte = (t: string): string => t.replace(/\r\n?/g, '\n').trim()

/**
 * Nouveau `modifieLe` d'une fiche modifiée : `max(maintenant, ancien + 1 ms)`.
 * Si l'horloge a reculé (réglage manuel, autre appareil en avance), la modification reste
 * strictement plus récente que la version précédente et gagne donc la fusion.
 */
export function modifieApres(ancien: string, maintenant: string): string {
  const avant = Date.parse(ancien)
  if (Number.isNaN(avant) || Date.parse(maintenant) > avant) return maintenant
  return new Date(avant + 1).toISOString()
}

function ideeActive(etat: Etat, id: string): Idee {
  const i = etat.idees.get(id)
  if (!i || i.supprimeLe) throw new ErreurAction("Cette idée n'existe plus.")
  return i
}

function ideeARanger(etat: Etat, id: string): Idee {
  const i = ideeActive(etat, id)
  if (i.rangeeLe) throw new ErreurAction('Cette idée est déjà rangée.')
  return i
}

function questionOuErreur(etat: Etat, id: string): Question {
  const q = etat.questions.get(id)
  if (!q || q.supprimeLe) throw new ErreurAction("Cette question n'existe plus.")
  return q
}

function reponseOuErreur(etat: Etat, id: string): Reponse {
  const r = etat.reponses.get(id)
  if (!r || r.supprimeLe) throw new ErreurAction("Cette réponse n'existe plus.")
  questionOuErreur(etat, r.questionId)
  return r
}

/* ---------- Idées (saisie express) ---------- */

export function ajouterIdee(_etat: Etat, texte: string, ctx: Contexte = contexteParDefaut): Ecritures {
  const t = nettoyerTexte(texte)
  if (!t) throw new ErreurAction("Écris d'abord une idée")
  const now = ctx.maintenant()
  return [{ table: 'idees', fiche: { id: ctx.nouvelId(), texte: t, creeLe: now, modifieLe: now } }]
}

export function modifierIdee(etat: Etat, id: string, texte: string, ctx: Contexte = contexteParDefaut): Ecritures {
  const i = ideeActive(etat, id)
  const t = nettoyerTexte(texte)
  if (!t) throw new ErreurAction('À remplir.')
  if (t === i.texte) return []
  return [{ table: 'idees', fiche: { ...i, texte: t, modifieLe: modifieApres(i.modifieLe, ctx.maintenant()) } }]
}

/** Suppression logique : l'idée reste en base avec `supprimeLe`. */
export function supprimerIdee(etat: Etat, id: string, ctx: Contexte = contexteParDefaut): Ecritures {
  const i = ideeActive(etat, id)
  const now = ctx.maintenant()
  return [{ table: 'idees', fiche: { ...i, supprimeLe: now, modifieLe: modifieApres(i.modifieLe, now) } }]
}

/** L'idée quitte « Idées à trier » : elle reste en base, marquée rangée, avec un lien vers ce qu'elle est devenue (CA-3). */
function marquerRangee(i: Idee, type: 'question' | 'reponse', id: string, now: string): Ecritures {
  return [{ table: 'idees', fiche: { ...i, rangeeLe: now, rangeeEn: { type, id }, modifieLe: modifieApres(i.modifieLe, now) } }]
}

/* ---------- Grandes questions (CA-16) ---------- */

/** Nouvelle grande question, en bas de la liste (pas de limite). */
export function creerGrandeQuestion(etat: Etat, texte: string, ctx: Contexte = contexteParDefaut): Ecritures {
  const t = nettoyerTexte(texte)
  if (!t) throw new ErreurAction('À remplir.')
  const now = ctx.maintenant()
  const id = ctx.nouvelId()
  return [
    { table: 'questions', fiche: { id, texte: t, creeLe: now, modifieLe: now } },
    {
      table: 'rattachements',
      fiche: {
        id: idRattachement(RACINE, id),
        questionId: id,
        parentId: RACINE,
        ordre: ordreSuivantRacine(etat),
        creeLe: now,
        modifieLe: now,
      },
    },
  ]
}

export function renommerQuestion(etat: Etat, id: string, texte: string, ctx: Contexte = contexteParDefaut): Ecritures {
  const q = questionOuErreur(etat, id)
  const t = nettoyerTexte(texte)
  if (!t) throw new ErreurAction('À remplir.')
  if (t === q.texte) return []
  return [{ table: 'questions', fiche: { ...q, texte: t, modifieLe: modifieApres(q.modifieLe, ctx.maintenant()) } }]
}

/**
 * Monter (-1) ou descendre (+1) une grande question. Toute la liste est renumérotée 0, 1, 2…
 * (seuls les rattachements dont l'ordre change sont écrits) : après une fusion, deux questions
 * peuvent avoir le même `ordre`, et un simple échange n'aurait alors aucun effet.
 */
export function deplacerGrandeQuestion(
  etat: Etat,
  id: string,
  sens: -1 | 1,
  ctx: Contexte = contexteParDefaut,
): Ecritures {
  const liste = grandesQuestions(etat).map((g) => g.rattachement)
  const i = liste.findIndex((r) => r.questionId === id)
  if (i < 0) throw new ErreurAction("Cette question n'est plus dans tes grandes questions.")
  const j = i + sens
  if (j < 0 || j >= liste.length) return []
  ;[liste[i], liste[j]] = [liste[j], liste[i]]
  const now = ctx.maintenant()
  const ecritures: Ecritures = []
  liste.forEach((r, k) => {
    if (r.ordre !== k) ecritures.push({ table: 'rattachements', fiche: { ...r, ordre: k, modifieLe: modifieApres(r.modifieLe, now) } })
  })
  return ecritures
}

/**
 * Suppression logique d'une question : elle disparaît de l'affichage, avec ses réponses, mais rien n'est
 * effacé de la base (elle reste dans les sauvegardes). Étape 4 : une grande question n'a pas encore de
 * sous-questions ; le placement des sous-questions orphelines (CA-29) arrive à l'étape 7.
 */
export function supprimerQuestion(etat: Etat, id: string, ctx: Contexte = contexteParDefaut): Ecritures {
  const q = questionOuErreur(etat, id)
  const now = ctx.maintenant()
  return [{ table: 'questions', fiche: { ...q, supprimeLe: now, modifieLe: modifieApres(q.modifieLe, now) } }]
}

/* ---------- Réponses (CA-19, CA-24) ---------- */

export interface NouvelleReponse {
  texte: string
  pourquoi?: string
  /** Case « C'est ma réponse n°1 » : la réponse passe en tête (nouveau classement daté). */
  enN1: boolean
}

function ecrituresNouvelleReponse(
  etat: Etat,
  questionId: string,
  p: NouvelleReponse,
  via: Via,
  ctx: Contexte,
): { ecritures: Ecritures; reponseId: string; date: string } {
  questionOuErreur(etat, questionId)
  const texte = nettoyerTexte(p.texte)
  if (!texte) throw new ErreurAction('À remplir.')
  const pourquoi = nettoyerTexte(p.pourquoi ?? '')
  const now = ctx.maintenant()
  // En n°1 : réponse, version et classement portent la MÊME date (l'historique n'en fait qu'une entrée,
  // `ajouteeEnN1`), strictement après le classement précédent pour devenir le classement courant.
  const date = p.enN1 ? modifieApres(dernierClassement(etat, questionId)?.creeLe ?? '', now) : now
  const reponseId = ctx.nouvelId()
  const ecritures: Ecritures = [
    { table: 'reponses', fiche: { id: reponseId, questionId, creeLe: date, modifieLe: date } },
    { table: 'reponseVersions', fiche: { id: ctx.nouvelId(), reponseId, texte, pourquoi, via, creeLe: date } },
  ]
  if (p.enN1) {
    // Sans la case : aucun classement écrit, la réponse arrive en dernier (« manquante », SPEC §4).
    const actuel = classementEffectif(etat, questionId)
    const classement: ClassementVersion = {
      id: ctx.nouvelId(),
      questionId,
      ordre: [reponseId, ...actuel.ordre],
      ecartees: actuel.ecartees,
      creeLe: date,
    }
    ecritures.push({ table: 'classementVersions', fiche: classement })
  }
  return { ecritures, reponseId, date }
}

/** « + Ajouter une réponse » : en n°1 si la case est cochée, en dernier du classement sinon (CA-19). */
export function ajouterReponse(
  etat: Etat,
  questionId: string,
  p: NouvelleReponse,
  ctx: Contexte = contexteParDefaut,
): Ecritures {
  return ecrituresNouvelleReponse(etat, questionId, p, 'saisie', ctx).ecritures
}

export interface ModificationReponse {
  texte: string
  pourquoi: string
  /** « Pourquoi ce changement ? » (facultatif). */
  raison?: string
}

/** « Modifier » : nouvelle version datée (l'ancienne reste intacte, CA-24). Rien si rien n'a changé. */
export function modifierReponse(
  etat: Etat,
  reponseId: string,
  m: ModificationReponse,
  ctx: Contexte = contexteParDefaut,
): Ecritures {
  reponseOuErreur(etat, reponseId)
  const texte = nettoyerTexte(m.texte)
  if (!texte) throw new ErreurAction('À remplir.')
  const pourquoi = nettoyerTexte(m.pourquoi)
  const avant = versionCourante(etat, reponseId)
  if (avant && avant.texte === texte && avant.pourquoi === pourquoi) return []
  const raison = nettoyerTexte(m.raison ?? '')
  return [
    {
      table: 'reponseVersions',
      fiche: {
        id: ctx.nouvelId(),
        reponseId,
        texte,
        pourquoi,
        ...(raison ? { raison } : {}),
        via: 'saisie',
        // Strictement après la version précédente, même si l'horloge a reculé : elle devient la courante.
        creeLe: modifieApres(avant?.creeLe ?? '', ctx.maintenant()),
      },
    },
  ]
}

/* ---------- Classement (CA-20 à CA-22) ---------- */

const memesListes = (a: readonly string[], b: readonly string[]): boolean => a.length === b.length && a.every((x, i) => x === b[i])

/** Nouveau classement daté, strictement après le précédent (il devient le courant même si l'horloge a reculé). */
function versionClassement(etat: Etat, questionId: string, c: Classement, raison: string, ctx: Contexte): Ecritures {
  const fiche: ClassementVersion = {
    id: ctx.nouvelId(),
    questionId,
    ordre: c.ordre,
    ecartees: c.ecartees,
    ...(raison ? { raison } : {}),
    creeLe: modifieApres(dernierClassement(etat, questionId)?.creeLe ?? '', ctx.maintenant()),
  }
  return [{ table: 'classementVersions', fiche }]
}

/**
 * « Réordonner » → « Terminé » → « Pourquoi ? » (CA-20 à CA-22) : un nouveau `ClassementVersion` (ajout seul ;
 * l'ancien reste dans l'historique avec sa date). `brouillon` = l'ordre voulu (« ? » compris) et les écartées
 * (anciennes et nouvelles). Il est normalisé : ids inconnus ou en double ignorés, « ? » ajouté s'il manque ;
 * une réponse arrivée pendant que la feuille était ouverte (autre onglet, import) garde sa place actuelle.
 * Rien n'est écrit si le classement ne change pas.
 */
export function enregistrerClassement(
  etat: Etat,
  questionId: string,
  brouillon: Classement,
  raison = '',
  ctx: Contexte = contexteParDefaut,
): Ecritures {
  questionOuErreur(etat, questionId)
  const actuel = classementEffectif(etat, questionId)
  const ids = new Set(reponsesActives(etat, questionId).map((r) => r.id))
  const vus = new Set<string>()
  const ordre: string[] = []
  for (const x of brouillon.ordre) {
    if (vus.has(x) || (x !== JSNP && !ids.has(x))) continue
    vus.add(x)
    ordre.push(x)
  }
  const ecartees: string[] = []
  for (const x of brouillon.ecartees) {
    if (vus.has(x) || !ids.has(x)) continue
    vus.add(x)
    ecartees.push(x)
  }
  if (!vus.has(JSNP)) {
    vus.add(JSNP)
    ordre.push(JSNP)
  }
  for (const x of actuel.ordre) if (!vus.has(x)) ordre.push(x)
  for (const x of actuel.ecartees) if (!vus.has(x)) ecartees.push(x)
  if (memesListes(ordre, actuel.ordre) && memesListes(ecartees, actuel.ecartees)) return []
  return versionClassement(etat, questionId, { ordre, ecartees }, nettoyerTexte(raison), ctx)
}

/** « Rétablir » une réponse écartée : elle revient en dernier du classement (CA-22), par un nouveau classement daté. */
export function retablirReponse(etat: Etat, reponseId: string, ctx: Contexte = contexteParDefaut): Ecritures {
  const r = reponseOuErreur(etat, reponseId)
  const actuel = classementEffectif(etat, r.questionId)
  if (!actuel.ecartees.includes(reponseId)) throw new ErreurAction("Cette réponse n'est plus écartée.")
  return versionClassement(
    etat,
    r.questionId,
    { ordre: [...actuel.ordre, reponseId], ecartees: actuel.ecartees.filter((x) => x !== reponseId) },
    '',
    ctx,
  )
}

/* ---------- Ranger une idée (CA-3) ---------- */

/** Ranger une idée en grande question (étape 4 ; « sous une réponse » arrive à l'étape 7). */
export function rangerIdeeEnQuestion(etat: Etat, ideeId: string, texte: string, ctx: Contexte = contexteParDefaut): Ecritures {
  const i = ideeARanger(etat, ideeId)
  const creation = creerGrandeQuestion(etat, texte, ctx)
  const questionId = creation[0].fiche.id
  return [...creation, ...marquerRangee(i, 'question', questionId, creation[0].fiche.creeLe)]
}

/** Ranger une idée en réponse d'une question, avec la case « C'est ma réponse n°1 » (Journal du 16/12, D7). */
export function rangerIdeeEnReponse(
  etat: Etat,
  ideeId: string,
  questionId: string,
  p: NouvelleReponse,
  ctx: Contexte = contexteParDefaut,
): Ecritures {
  const i = ideeARanger(etat, ideeId)
  const { ecritures, reponseId, date } = ecrituresNouvelleReponse(etat, questionId, p, 'idee', ctx)
  return [...ecritures, ...marquerRangee(i, 'reponse', reponseId, date)]
}
