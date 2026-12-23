/**
 * Actions utilisateur : `(Etat, paramètres) → Ecritures`, pures.
 * Les composants appellent ces fonctions puis `ecrire()` (db/ecrire.ts).
 */
import {
  JSNP,
  RACINE,
  type Astuce,
  type ClassementVersion,
  type EvaluationScience,
  type Idee,
  type NiveauScience,
  type Question,
  type Rattachement,
  type Reponse,
  type QuestionTag,
  type Source,
  type Tag,
  type TypeRangement,
  type Via,
} from '../db/types'
import { creeraitUneBoucle, ordreSuivant, orphelinsAPlacer, parents } from './arbre'
import { classementEffectif, dernierClassement, reponsesActives, type Classement } from './classement'
import { astuceActive, lireDeclencheurs } from './astuces'
import { appliquer, type Ecriture, type Ecritures, type Etat } from './etat'
import { idContradiction, idQuestionTag, idRattachement, idSoutien, nouvelId } from './ids'
import { grandesQuestions } from './questions'
import { versionCourante } from './reponses'
import { evaluationCourante, NIVEAUX } from './science'
import { CONTEXTE_MAX, estUrlWeb } from './sauvegarde'
import { evenementsApresReprise } from './liens'
import {
  idPourNouveauTag,
  liensDuTagSurLaQuestion,
  nettoyerNomTag,
  normaliserTag,
  NOM_TAG_MAX,
  tagActif,
  tagsDeCle,
  verifierNomTag,
} from './tags'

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

function astuceOuErreur(etat: Etat, id: string): Astuce {
  const a = astuceActive(etat, id)
  if (!a) throw new ErreurAction("Cette astuce n'existe plus.")
  return a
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
function marquerRangee(i: Idee, type: TypeRangement, id: string, now: string): Ecritures {
  return [{ table: 'idees', fiche: { ...i, rangeeLe: now, rangeeEn: { type, id }, modifieLe: modifieApres(i.modifieLe, now) } }]
}

/* ---------- Grandes questions (CA-16) ---------- */

/**
 * Range `questionId` sous `parentId` (en bas de la liste). L'id est déterministe (`parent>question`) : un ancien
 * rangement retiré est repris (sans `supprimeLe`, daté de maintenant) au lieu d'en créer un second.
 */
export function rattacher(etat: Etat, parentId: string, questionId: string, ordre: number, now: string, via: Via = 'saisie'): Ecriture {
  const id = idRattachement(parentId, questionId)
  const ancien = etat.rattachements.get(id)
  const origine = via !== 'saisie' ? { via } : {}
  if (ancien) {
    const { supprimeLe: _retire, via: _ancienne, ...reste } = ancien
    const fiche = { ...reste, ordre, ...origine, creeLe: now, modifieLe: modifieApres(ancien.modifieLe, now) }
    // Rangement retiré puis refait : son cycle précédent rejoint `evenements` (historique, `domain/liens.ts`).
    return { table: 'rattachements', fiche: ancien.supprimeLe ? { ...fiche, evenements: evenementsApresReprise(ancien) } : fiche }
  }
  return { table: 'rattachements', fiche: { id, questionId, parentId, ordre, ...origine, creeLe: now, modifieLe: now } }
}

/** Nouvelle question rangée sous `parentId` (`'racine'` ou réponse), en bas de la liste. */
function creerQuestionSous(etat: Etat, parentId: string, texte: string, ctx: Contexte, via: Via = 'saisie'): Ecritures {
  const t = nettoyerTexte(texte)
  if (!t) throw new ErreurAction('À remplir.')
  const now = ctx.maintenant()
  const id = ctx.nouvelId()
  return [
    { table: 'questions', fiche: { id, texte: t, creeLe: now, modifieLe: now } },
    rattacher(etat, parentId, id, ordreSuivant(etat, parentId), now, via),
  ]
}

/** Nouvelle grande question, en bas de la liste (pas de limite). `via` : `'approfondir'` pour une proposition acceptée. */
export function creerGrandeQuestion(etat: Etat, texte: string, ctx: Contexte = contexteParDefaut, via: Via = 'saisie'): Ecritures {
  return creerQuestionSous(etat, RACINE, texte, ctx, via)
}

export function renommerQuestion(etat: Etat, id: string, texte: string, ctx: Contexte = contexteParDefaut): Ecritures {
  const q = questionOuErreur(etat, id)
  const t = nettoyerTexte(texte)
  if (!t) throw new ErreurAction('À remplir.')
  if (t === q.texte) return []
  return [{ table: 'questions', fiche: { ...q, texte: t, modifieLe: modifieApres(q.modifieLe, ctx.maintenant()) } }]
}

/** `1042` → « 1 042 » (espace fine insécable : nombre affiché tel quel dans un message). */
export const milliers = (n: number): string => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '\u202f')

/**
 * F5 « Ma situation » (CA-86) : texte nettoyé, `''` = retrait, au-delà de 1 000 caractères refus (rien d'écrit).
 * Texte identique (ou retrait d'une situation absente) : rien. La situation porte sa propre date (`contexteLe`) pour
 * la fusion champ par champ, et **ne touche pas `modifieLe`** : sinon, situation modifiée sur un appareil APRÈS un
 * renommage sur l'autre, la fiche entière (ancien titre) gagnerait la fusion et le renommage serait perdu (CA-89,
 * « ou l'inverse »). Aucune incidence sur le classement ni le fil vert : `ecrire()` direct.
 */
export function modifierContexte(etat: Etat, id: string, texte: string, ctx: Contexte = contexteParDefaut): Ecritures {
  const q = questionOuErreur(etat, id)
  const t = nettoyerTexte(texte)
  if (t.length > CONTEXTE_MAX) throw new ErreurAction(`${milliers(CONTEXTE_MAX)} caractères au plus (${milliers(t.length)}).`)
  if (t === (q.contexte ?? '')) return []
  const now = ctx.maintenant()
  return [
    {
      table: 'questions',
      fiche: {
        ...q,
        contexte: t,
        contexteLe: modifieApres(q.contexteLe ?? q.modifieLe, now),
      },
    },
  ]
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

/* ---------- Sous-questions et ponts (CA-25 à CA-29) ---------- */

/** Écritures d'une action qui peut laisser des questions sans place, et les questions placées d'office. */
export interface AvecPlacement {
  ecritures: Ecritures
  /** Questions qui n'avaient plus aucun endroit, placées dans les grandes questions (CA-29), dans l'ordre. */
  placees: string[]
}

/**
 * Complète `ecritures` : les questions qui perdent leur dernier endroit sont placées en bas des grandes questions
 * (seulement le haut de chaque branche, ses sous-questions la suivent).
 */
function avecPlacement(etat: Etat, ecritures: Ecritures, now: string): AvecPlacement {
  const apres = appliquer(ecritures, etat)
  const placees = orphelinsAPlacer(etat, apres)
  let ordre = ordreSuivant(apres, RACINE)
  return { ecritures: [...ecritures, ...placees.map((q) => rattacher(apres, RACINE, q, ordre++, now))], placees }
}

/** « + Sous-question » sous une réponse (CA-25). `via` : `'approfondir'` pour une proposition acceptée. */
export function ajouterSousQuestion(
  etat: Etat,
  reponseId: string,
  texte: string,
  ctx: Contexte = contexteParDefaut,
  via: Via = 'saisie',
): Ecritures {
  reponseOuErreur(etat, reponseId)
  return creerQuestionSous(etat, reponseId, texte, ctx, via)
}

/** Message de refus d'un rangement qui ferait une boucle (CA-27). */
export const MESSAGE_BOUCLE = 'Cette question contient déjà cette réponse plus bas : la ranger ici ferait une boucle.'

/**
 * « Ranger aussi sous… » une réponse (CA-26) : la MÊME question (mêmes réponses, même classement) apparaît aussi
 * à cet endroit. Refusé si la question est déjà au-dessus de la réponse, par n'importe laquelle de ses réponses
 * (CA-27), ou si elle y est déjà.
 */
export function rangerAussiSous(etat: Etat, questionId: string, reponseId: string, ctx: Contexte = contexteParDefaut): Ecritures {
  questionOuErreur(etat, questionId)
  reponseOuErreur(etat, reponseId)
  if (parents(etat, questionId).some((r) => r.parentId === reponseId)) throw new ErreurAction('Elle est déjà rangée sous cette réponse.')
  if (creeraitUneBoucle(etat, questionId, reponseId)) throw new ErreurAction(MESSAGE_BOUCLE)
  return [rattacher(etat, reponseId, questionId, ordreSuivant(etat, reponseId), ctx.maintenant())]
}

/** Est-ce le dernier endroit de la question (CA-28) ? */
export const estDernierEndroit = (etat: Etat, questionId: string, parentId: string): boolean =>
  parents(etat, questionId).every((r) => r.parentId === parentId)

/** Rangement actif de `questionId` sous `parentId`, sinon erreur. */
function rangementOuErreur(etat: Etat, questionId: string, parentId: string): Rattachement {
  const r = parents(etat, questionId).find((x) => x.parentId === parentId)
  if (!r) throw new ErreurAction("Elle n'est plus rangée ici.")
  return r
}

/**
 * « Retirer d'ici » (CA-28) : seul ce rangement disparaît (suppression logique). Si c'était son dernier endroit,
 * il faut choisir : `'grandesQuestions'` la met dans les grandes questions (sinon refus ; « Supprimer la question »
 * passe par `suppressionQuestion`). Les sous-questions qui perdraient leur place sont placées d'office.
 */
export function retraitRangement(
  etat: Etat,
  questionId: string,
  parentId: string,
  puis: 'rien' | 'grandesQuestions' = 'rien',
  ctx: Contexte = contexteParDefaut,
): AvecPlacement {
  questionOuErreur(etat, questionId)
  const r = rangementOuErreur(etat, questionId, parentId)
  const dernier = estDernierEndroit(etat, questionId, parentId)
  if (dernier && (puis === 'rien' || parentId === RACINE))
    throw new ErreurAction("C'est son dernier endroit : mets-la dans les grandes questions ou supprime-la.")
  const now = ctx.maintenant()
  const ecritures: Ecritures = [{ table: 'rattachements', fiche: { ...r, supprimeLe: now, modifieLe: modifieApres(r.modifieLe, now) } }]
  if (dernier) ecritures.push(rattacher(etat, RACINE, questionId, ordreSuivant(etat, RACINE), now))
  return avecPlacement(etat, ecritures, now)
}

/** Question sans place (après une fusion) : la mettre dans les grandes questions. */
export function mettreDansGrandesQuestions(etat: Etat, questionId: string, ctx: Contexte = contexteParDefaut): Ecritures {
  questionOuErreur(etat, questionId)
  if (parents(etat, questionId).some((r) => r.parentId === RACINE)) throw new ErreurAction('Elle est déjà dans tes grandes questions.')
  return [rattacher(etat, RACINE, questionId, ordreSuivant(etat, RACINE), ctx.maintenant())]
}

/**
 * Suppression logique d'une question (CA-29) : elle disparaît de partout, avec ses réponses, mais rien n'est
 * effacé de la base (elle reste dans les sauvegardes). Ses sous-questions qui n'ont plus aucun endroit sont
 * placées dans les grandes questions.
 */
export function suppressionQuestion(etat: Etat, id: string, ctx: Contexte = contexteParDefaut): AvecPlacement {
  const q = questionOuErreur(etat, id)
  const now = ctx.maintenant()
  return avecPlacement(etat, [{ table: 'questions', fiche: { ...q, supprimeLe: now, modifieLe: modifieApres(q.modifieLe, now) } }], now)
}

/**
 * Suppression logique d'une réponse (CA-29) : elle quitte le classement (le classement effectif l'ignore), ses
 * sous-questions sans autre endroit sont placées dans les grandes questions. Rien n'est effacé de la base.
 */
export function suppressionReponse(etat: Etat, id: string, ctx: Contexte = contexteParDefaut): AvecPlacement {
  const r = reponseOuErreur(etat, id)
  const now = ctx.maintenant()
  return avecPlacement(etat, [{ table: 'reponses', fiche: { ...r, supprimeLe: now, modifieLe: modifieApres(r.modifieLe, now) } }], now)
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

/**
 * « + Ajouter une réponse » : en n°1 si la case est cochée, en dernier du classement sinon (CA-19).
 * `via` : `'approfondir'` pour une proposition acceptée (toujours en dernier : l'IA ne touche pas au classement).
 */
export function ajouterReponse(
  etat: Etat,
  questionId: string,
  p: NouvelleReponse,
  ctx: Contexte = contexteParDefaut,
  via: Via = 'saisie',
): Ecritures {
  return ecrituresNouvelleReponse(etat, questionId, p, via, ctx).ecritures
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

/** « Écarter plutôt » (alternative à la suppression d'une réponse, CA-29) : nouveau classement daté. */
export function ecarterReponse(etat: Etat, reponseId: string, ctx: Contexte = contexteParDefaut): Ecritures {
  const r = reponseOuErreur(etat, reponseId)
  const actuel = classementEffectif(etat, r.questionId)
  if (actuel.ecartees.includes(reponseId)) throw new ErreurAction('Cette réponse est déjà écartée.')
  return versionClassement(
    etat,
    r.questionId,
    { ordre: actuel.ordre.filter((x) => x !== reponseId), ecartees: [...actuel.ecartees, reponseId] },
    '',
    ctx,
  )
}

/* ---------- Contradictions (CA-36, CA-38) ---------- */

/** F6 : longueur maximale du « Pourquoi » écrit sur un lien « contredit » (l'analyse borne déjà l'explication à 500). */
export const NOTE_CONTRADICTION_MAX = 500

/**
 * « Marquer une contradiction » entre deux réponses (CA-36) : un seul lien, sans sens, à id déterministe `a~b`
 * trié (le même sur tous les appareils : pas de doublon à la fusion). Un lien retiré puis remarqué reprend la même
 * fiche (sans `supprimeLe`, daté de maintenant), comme un rangement.
 * À simuler avant d'écrire (`nouvellesApres`) : l'alerte de CA-37 s'affiche si le lien devient actif.
 * `note` (F6, CA-104) : explication de l'IA (« Pourquoi, selon l'IA »), seulement depuis Approfondir.
 */
export function marquerContradiction(
  etat: Etat,
  reponseId: string,
  autreId: string,
  ctx: Contexte = contexteParDefaut,
  via: Via = 'saisie',
  note?: string,
): Ecritures {
  reponseOuErreur(etat, reponseId)
  reponseOuErreur(etat, autreId)
  if (reponseId === autreId) throw new ErreurAction('Une réponse ne peut pas se contredire elle-même.')
  const id = idContradiction(reponseId, autreId)
  const [a, b] = reponseId < autreId ? [reponseId, autreId] : [autreId, reponseId]
  const ancien = etat.contradictions.get(id)
  const now = ctx.maintenant()
  if (ancien && !ancien.supprimeLe) throw new ErreurAction('Elles sont déjà marquées comme contradictoires.')
  // F6 (CA-104) : « Pourquoi » donné par l'IA, sur une ligne et borné ; absent (marqué à la main) = pas de `note`.
  const pourquoi = note?.replace(/\s+/g, ' ').trim().slice(0, NOTE_CONTRADICTION_MAX).trim()
  const avecNote = pourquoi ? { note: pourquoi } : {}
  if (ancien) {
    // Reprise d'un lien retiré : l'ancienne explication est remplacée par la nouvelle, ou retirée (jamais gardée).
    const { supprimeLe: _retire, note: _ancienne, ...reste } = ancien
    const evenements = evenementsApresReprise(ancien)
    return [
      {
        table: 'contradictions',
        fiche: { ...reste, a, b, via, ...avecNote, evenements, creeLe: now, modifieLe: modifieApres(ancien.modifieLe, now) },
      },
    ]
  }
  return [{ table: 'contradictions', fiche: { id, a, b, via, ...avecNote, creeLe: now, modifieLe: now } }]
}

/** « Ce n'est plus une contradiction » (CA-38) : retrait logique, daté (l'historique le garde). */
export function retirerContradiction(etat: Etat, id: string, ctx: Contexte = contexteParDefaut): Ecritures {
  const c = etat.contradictions.get(id)
  if (!c || c.supprimeLe) throw new ErreurAction("Ce lien « contredit » n'existe plus.")
  const now = ctx.maintenant()
  return [{ table: 'contradictions', fiche: { ...c, supprimeLe: now, modifieLe: modifieApres(c.modifieLe, now) } }]
}

/* ---------- Ce qu'en dit la science (CA-S2, CA-S6) ---------- */

/** Une source telle que saisie dans la feuille d'évaluation. */
export interface SourceSaisie {
  texte: string
  url?: string
  /** Source reprise telle quelle d'une évaluation précédente : on garde son état « vérifiée ». */
  verifiee?: boolean
}

export interface SaisieEvaluation {
  niveau: NiveauScience
  justification: string
  sources: readonly SourceSaisie[]
}

/** Message d'erreur d'un lien de source refusé (Design D9.4). */
export const MESSAGE_LIEN = 'Le lien doit commencer par https:// ou http://'

/** Erreur sur une source précise (la feuille met le message sous le bon champ). */
export class ErreurSource extends ErreurAction {
  /** Position de la source fautive dans la liste saisie. */
  readonly index: number
  constructor(index: number) {
    super(MESSAGE_LIEN)
    this.name = 'ErreurSource'
    this.index = index
  }
}

/**
 * Sources nettoyées : lignes vides retirées ; lien seulement `http(s)` (sinon `ErreurSource`) ; sans texte, le lien
 * sert de texte. Une source saisie à la main est « vérifiée » (c'est B qui la cite) ; une source reprise d'une
 * évaluation précédente garde son état (`verifiee` fourni).
 */
export function nettoyerSources(sources: readonly SourceSaisie[]): Source[] {
  const sortie: Source[] = []
  sources.forEach((s, i) => {
    const texte = nettoyerTexte(s.texte)
    const url = (s.url ?? '').trim()
    if (!texte && !url) return
    if (url && !estUrlWeb(url)) throw new ErreurSource(i)
    sortie.push({ texte: texte || url, ...(url ? { url } : {}), verifiee: s.verifiee ?? true })
  })
  return sortie
}

function cibleOuErreur(etat: Etat, cible: EvaluationScience['cible'], cibleId: string): void {
  if (cible === 'reponse') reponseOuErreur(etat, cibleId)
  else astuceOuErreur(etat, cibleId)
}

/** Date d'une nouvelle évaluation : strictement après la courante (elle le devient même si l'horloge a reculé). */
const dateEvaluation = (etat: Etat, cibleId: string, ctx: Contexte): string =>
  modifieApres(evaluationCourante(etat, cibleId)?.creeLe ?? '', ctx.maintenant())

/**
 * « Évaluer » / « Mettre à jour » (CA-S2) : une NOUVELLE évaluation datée (ajout seul ; les précédentes restent
 * dans l'historique). Enregistrer à nouveau le même niveau est permis : cela redate l'évaluation (après une
 * modification du texte, « à revoir », CA-S3). « Non évalué » sans évaluation existante : rien à écrire.
 * N'écrit jamais de classement (CA-S4).
 */
export function evaluerScience(
  etat: Etat,
  cible: EvaluationScience['cible'],
  cibleId: string,
  saisie: SaisieEvaluation,
  ctx: Contexte = contexteParDefaut,
  origine: EvaluationScience['origine'] = 'manuel',
): Ecritures {
  cibleOuErreur(etat, cible, cibleId)
  if (!NIVEAUX.some((n) => n.code === saisie.niveau)) throw new ErreurAction('Choisis un niveau.')
  const sources = nettoyerSources(saisie.sources)
  const justification = nettoyerTexte(saisie.justification)
  if (saisie.niveau === 'non_evalue' && !evaluationCourante(etat, cibleId)) return []
  const fiche: EvaluationScience = {
    id: ctx.nouvelId(),
    cible,
    cibleId,
    niveau: saisie.niveau,
    justification,
    sources,
    origine,
    creeLe: dateEvaluation(etat, cibleId, ctx),
  }
  return [{ table: 'evaluationsScience', fiche }]
}

/**
 * « J'ai vérifié » une source (CA-S6) : nouvelle évaluation datée, copie de la courante où cette source est
 * marquée vérifiée (rien n'est écrasé ; niveau, justification et origine inchangés).
 */
export function marquerSourceVerifiee(etat: Etat, cibleId: string, index: number, ctx: Contexte = contexteParDefaut): Ecritures {
  const e = evaluationCourante(etat, cibleId)
  if (!e) throw new ErreurAction("Cette évaluation n'existe plus.")
  cibleOuErreur(etat, e.cible, cibleId)
  const s = e.sources[index]
  if (!s) throw new ErreurAction("Cette source n'existe plus.")
  if (s.verifiee) return []
  const sources = e.sources.map((x, i) => (i === index ? { ...x, verifiee: true } : x))
  return [{ table: 'evaluationsScience', fiche: { ...e, id: ctx.nouvelId(), sources, creeLe: dateEvaluation(etat, cibleId, ctx) } }]
}

/* ---------- Ranger une idée (CA-3) ---------- */

/** Ranger une idée en question : dans les grandes questions (`'racine'`) ou en sous-question d'une réponse. */
export function rangerIdeeEnQuestion(
  etat: Etat,
  ideeId: string,
  texte: string,
  ctx: Contexte = contexteParDefaut,
  parentId: string = RACINE,
): Ecritures {
  const i = ideeARanger(etat, ideeId)
  if (parentId !== RACINE) reponseOuErreur(etat, parentId)
  const creation = creerQuestionSous(etat, parentId, texte, ctx)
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

/* ---------- Astuces (CA-46, CA-47, CA-3) ---------- */

/** Une astuce telle que saisie dans le formulaire : déclencheurs en texte, « séparés par des virgules ». */
export interface SaisieAstuce {
  situation: string
  astuce: string
  pourquoi?: string
  declencheurs: string
}

/** Erreur sur un champ précis du formulaire d'astuce (le message va sous ce champ). */
export class ErreurChampAstuce extends ErreurAction {
  readonly champ: 'situation' | 'astuce'
  constructor(champ: 'situation' | 'astuce') {
    super('À remplir.')
    this.name = 'ErreurChampAstuce'
    this.champ = champ
  }
}

/** Champs nettoyés ; Situation et Astuce obligatoires, Pourquoi et déclencheurs facultatifs. */
function champsAstuce(s: SaisieAstuce): Pick<Astuce, 'situation' | 'astuce' | 'pourquoi' | 'declencheurs'> {
  const situation = nettoyerTexte(s.situation)
  const astuce = nettoyerTexte(s.astuce)
  if (!situation) throw new ErreurChampAstuce('situation')
  if (!astuce) throw new ErreurChampAstuce('astuce')
  return { situation, astuce, pourquoi: nettoyerTexte(s.pourquoi ?? ''), declencheurs: lireDeclencheurs(s.declencheurs) }
}

function ficheAstuce(s: SaisieAstuce, ctx: Contexte): Astuce {
  const now = ctx.maintenant()
  return { id: ctx.nouvelId(), ...champsAstuce(s), creeLe: now, modifieLe: now }
}

/** « + Astuce » (CA-46) : nouvelle astuce. */
export function creerAstuce(_etat: Etat, s: SaisieAstuce, ctx: Contexte = contexteParDefaut): Ecritures {
  return [{ table: 'astuces', fiche: ficheAstuce(s, ctx) }]
}

/**
 * « Modifier » une astuce : la fiche est remplacée (pas de versions pour les astuces, SPEC §4 ; à la fusion, la plus
 * récente l'emporte, SPEC §6). Rien si rien n'a changé.
 */
export function modifierAstuce(etat: Etat, id: string, s: SaisieAstuce, ctx: Contexte = contexteParDefaut): Ecritures {
  const a = astuceOuErreur(etat, id)
  const c = champsAstuce(s)
  const memes =
    c.situation === a.situation &&
    c.astuce === a.astuce &&
    c.pourquoi === a.pourquoi &&
    c.declencheurs.length === a.declencheurs.length &&
    c.declencheurs.every((d, i) => d === a.declencheurs[i])
  if (memes) return []
  return [{ table: 'astuces', fiche: { ...a, ...c, modifieLe: modifieApres(a.modifieLe, ctx.maintenant()) } }]
}

/**
 * Suppression logique d'une astuce : elle disparaît de la liste, de la recherche et des réponses qu'elle soutenait,
 * mais rien n'est effacé (elle reste dans les sauvegardes). Ses liens « soutient » ne sont pas réécrits : ils sont
 * ignorés à l'affichage (comme une contradiction vers une réponse supprimée).
 */
export function supprimerAstuce(etat: Etat, id: string, ctx: Contexte = contexteParDefaut): Ecritures {
  const a = astuceOuErreur(etat, id)
  const now = ctx.maintenant()
  return [{ table: 'astuces', fiche: { ...a, supprimeLe: now, modifieLe: modifieApres(a.modifieLe, now) } }]
}

/**
 * « Soutenir une réponse » / « Accrocher une astuce » (CA-47) : un lien à id déterministe `astuce>reponse` (le même
 * sur tous les appareils : pas de doublon à la fusion). Un lien retiré puis refait reprend la même fiche (sans
 * `supprimeLe`, daté de maintenant). Ne touche ni au classement ni au fil vert : écriture directe, sans contrôle.
 */
export function soutenirReponse(etat: Etat, astuceId: string, reponseId: string, ctx: Contexte = contexteParDefaut): Ecritures {
  astuceOuErreur(etat, astuceId)
  reponseOuErreur(etat, reponseId)
  const id = idSoutien(astuceId, reponseId)
  const ancien = etat.soutiens.get(id)
  if (ancien && !ancien.supprimeLe) throw new ErreurAction('Cette astuce soutient déjà cette réponse.')
  const now = ctx.maintenant()
  if (ancien) {
    const { supprimeLe: _retire, ...reste } = ancien
    const evenements = evenementsApresReprise(ancien)
    return [{ table: 'soutiens', fiche: { ...reste, evenements, creeLe: now, modifieLe: modifieApres(ancien.modifieLe, now) } }]
  }
  return [{ table: 'soutiens', fiche: { id, astuceId, reponseId, creeLe: now, modifieLe: now } }]
}

/** Retirer un lien « soutient » : retrait logique, daté. */
export function retirerSoutien(etat: Etat, id: string, ctx: Contexte = contexteParDefaut): Ecritures {
  const s = etat.soutiens.get(id)
  if (!s || s.supprimeLe) throw new ErreurAction("Ce lien « soutient » n'existe plus.")
  const now = ctx.maintenant()
  return [{ table: 'soutiens', fiche: { ...s, supprimeLe: now, modifieLe: modifieApres(s.modifieLe, now) } }]
}

/** Ranger une idée en astuce (CA-3) : l'idée quitte « Idées à trier », marquée rangée, avec un lien vers l'astuce. */
export function rangerIdeeEnAstuce(etat: Etat, ideeId: string, s: SaisieAstuce, ctx: Contexte = contexteParDefaut): Ecritures {
  const i = ideeARanger(etat, ideeId)
  const fiche = ficheAstuce(s, ctx)
  return [{ table: 'astuces', fiche }, ...marquerRangee(i, 'astuce', fiche.id, fiche.creeLe)]
}

/* ---------- Tags (fonctionnalité 3) ----------
 * Aucune de ces actions ne touche au classement ni au fil vert : écriture directe par `ecrire()`, sans contrôle des
 * contradictions (comme Soutenir). Règles : SPEC, fonctionnalité 3, « 4.1 Modèle de données ».
 */

/** Nom de tag refusé : `vide`, `trop-long`, ou `pris` par un autre tag (`tagExistant`, pour proposer la fusion). */
export class ErreurNomTag extends ErreurAction {
  readonly motif: 'vide' | 'trop-long' | 'pris'
  readonly tagExistant?: Tag
  constructor(motif: 'vide' | 'trop-long' | 'pris', tagExistant?: Tag) {
    super(
      motif === 'vide'
        ? 'Écris un nom de tag.'
        : motif === 'trop-long'
          ? `Un tag fait au plus ${NOM_TAG_MAX} caractères.`
          : `Un tag « ${tagExistant?.nom ?? ''} » existe déjà.`,
    )
    this.name = 'ErreurNomTag'
    this.motif = motif
    this.tagExistant = tagExistant
  }
}

function nomTagOuErreur(saisie: string): { nom: string; cle: string } {
  const nom = nettoyerNomTag(saisie)
  const probleme = verifierNomTag(nom)
  if (probleme) throw new ErreurNomTag(probleme)
  return { nom, cle: normaliserTag(nom) }
}

/** Tag effectif actif, sinon erreur affichable. */
function tagOuErreur(etat: Etat, tagId: string): Tag {
  const t = tagActif(etat, tagId)
  if (!t) throw new ErreurAction("Ce tag n'existe plus.")
  return t
}

/**
 * Ajouter un tag à une question (CA-62, CA-63) : `{ tagId }` (suggestion touchée) ou `{ nom }` (« Créer « x » »).
 * Un nom dont la clé est celle d'un tag actif réutilise ce tag (jamais de doublon depuis l'interface) ; sinon le tag
 * est créé dans les mêmes écritures (id `tag:<cle>` s'il est libre). Rien n'est écrit si la question porte déjà ce tag
 * (même par un lien vers un tag fusionné dans lui). Un lien retiré puis refait reprend la même fiche (« Liens refaits »).
 */
export function ajouterTag(
  etat: Etat,
  questionId: string,
  cible: { tagId: string } | { nom: string },
  ctx: Contexte = contexteParDefaut,
): Ecritures {
  questionOuErreur(etat, questionId)
  const now = ctx.maintenant()
  const ecritures: Ecritures = []
  let tag: Tag
  if ('tagId' in cible) tag = tagOuErreur(etat, cible.tagId)
  else {
    const { nom, cle } = nomTagOuErreur(cible.nom)
    const existant = tagsDeCle(etat, cle)
    if (existant.length) tag = [...existant].sort((a, b) => (a.id < b.id ? -1 : 1))[0]
    else {
      tag = { id: idPourNouveauTag(cle, etat, ctx.nouvelId), nom, cle, creeLe: now, modifieLe: now }
      ecritures.push({ table: 'tags', fiche: tag })
    }
  }
  if (liensDuTagSurLaQuestion(etat, questionId, tag.id).length) return ecritures
  const id = idQuestionTag(tag.id, questionId)
  const ancien = etat.questionTags.get(id)
  let lien: QuestionTag
  if (ancien) {
    const { supprimeLe: _retire, ...reste } = ancien
    lien = { ...reste, evenements: evenementsApresReprise(ancien), creeLe: now, modifieLe: modifieApres(ancien.modifieLe, now) }
  } else lien = { id, tagId: tag.id, questionId, creeLe: now, modifieLe: now }
  ecritures.push({ table: 'questionTags', fiche: lien })
  return ecritures
}

/**
 * Retirer un tag d'une question (CA-64) : retrait logique de CHAQUE lien actif de la question dont le tag effectif est
 * celui-là (après une fusion A → B, `A>q` et `B>q` comptent tous deux pour B). Le tag lui-même n'est pas touché.
 */
export function retirerTag(etat: Etat, questionId: string, tagId: string, ctx: Contexte = contexteParDefaut): Ecritures {
  const liens = liensDuTagSurLaQuestion(etat, questionId, tagId)
  if (!liens.length) throw new ErreurAction("Ce tag n'est plus sur cette question.")
  const now = ctx.maintenant()
  return liens.map((l) => ({ table: 'questionTags', fiche: { ...l, supprimeLe: now, modifieLe: modifieApres(l.modifieLe, now) } }))
}

/**
 * Renommer un tag (CA-69) : `nom`, `cle`, `modifieLe` ; l'id ne change pas. Refusé (`ErreurNomTag` `pris`, avec le tag
 * existant) si la clé est celle d'un AUTRE tag actif ; rien d'écrit si le nom est inchangé.
 */
export function renommerTag(etat: Etat, tagId: string, saisie: string, ctx: Contexte = contexteParDefaut): Ecritures {
  const t = tagOuErreur(etat, tagId)
  const { nom, cle } = nomTagOuErreur(saisie)
  const autre = tagsDeCle(etat, cle).find((x) => x.id !== t.id)
  if (autre) throw new ErreurNomTag('pris', autre)
  if (nom === t.nom && cle === t.cle) return []
  return [{ table: 'tags', fiche: { ...t, nom, cle, modifieLe: modifieApres(t.modifieLe, ctx.maintenant()) } }]
}

/**
 * Fusionner le tag `sourceId` dans `cibleId` (CA-70) : n'écrit qu'une fiche, `source.fusionneDans = cible effective`.
 * Les liens de la source comptent désormais pour la cible (`resoudre`), sans doublon sur une question qui avait les deux.
 */
export function fusionnerTags(etat: Etat, sourceId: string, cibleId: string, ctx: Contexte = contexteParDefaut): Ecritures {
  const source = tagOuErreur(etat, sourceId)
  const cible = tagOuErreur(etat, cibleId)
  if (source.id === cible.id) throw new ErreurAction('Choisis un autre tag.')
  return [{ table: 'tags', fiche: { ...source, fusionneDans: cible.id, modifieLe: modifieApres(source.modifieLe, ctx.maintenant()) } }]
}

/**
 * Supprimer un tag (CA-71) : suppression logique du tag seul. Ses liens ne sont pas réécrits (ignorés à l'affichage),
 * les tags fusionnés dans lui disparaissent aussi, et recréer le même nom donne un tag neuf (autre id).
 */
export function supprimerTag(etat: Etat, tagId: string, ctx: Contexte = contexteParDefaut): Ecritures {
  const t = tagOuErreur(etat, tagId)
  const now = ctx.maintenant()
  return [{ table: 'tags', fiche: { ...t, supprimeLe: now, modifieLe: modifieApres(t.modifieLe, now) } }]
}
