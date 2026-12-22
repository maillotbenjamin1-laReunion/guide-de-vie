/**
 * Tags libres sur les questions (fonctionnalité 3, SPEC « 4.1 Modèle de données » et « 4.2 Domaine »). Pur : ni React
 * ni Dexie. Les écritures sont dans `actions.ts` (`ajouterTag`, `retirerTag`, `renommerTag`, `fusionnerTags`,
 * `supprimerTag`).
 *
 * - Un lien `QuestionTag` pointe vers un tag qui a pu être fusionné dans un autre (`fusionneDans`) : son **tag
 *   effectif** est obtenu par `resoudre` (on suit `fusionneDans` jusqu'au bout ; un cycle, possible après une fusion
 *   d'appareils, a pour représentant le tag du cycle au plus petit id, considéré non fusionné). Ainsi un lien ajouté
 *   vers A sur un appareil qui ignore encore « A → B » compte pour B après synchro, sans rien réécrire.
 * - Seul le tag effectif compte pour l'affichage : s'il est supprimé (ou inconnu : fiche pas encore reçue), ou si la
 *   question est supprimée, le lien est ignoré (références orphelines tolérées, comme les soutiens).
 * - Tout est mis en cache par `Etat` (`WeakMap`), comme `astuces.ts`.
 */
import type { Question, QuestionTag, Tag } from '../db/types'
import type { Etat } from './etat'
import { questionActive } from './questions'
import { normaliser } from './normaliser'

/** Longueur maximale d'un nom de tag (CA-63), en caractères (un emoji compte pour un). */
export const NOM_TAG_MAX = 40

/** Clé de comparaison d'un nom de tag : minuscules, sans accents, espaces réduits (« SANTÉ » = «  santé  »). */
export function normaliserTag(nom: string): string {
  return normaliser(nom).replace(/\s+/g, ' ').trim()
}

/**
 * Nom saisi nettoyé (CA-63) : « # » de tête retirés, virgules, points-virgules et retours à la ligne remplacés par une
 * espace, espaces superflus retirés. Ne tronque pas : la longueur est vérifiée par `verifierNomTag`.
 */
export function nettoyerNomTag(texte: string): string {
  return texte
    .replace(/[,;\n\r]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^#+\s*/, '')
    .trim()
}

/** Nombre de caractères tel que l'utilisateur les compte (points de code). */
export const longueurNom = (nom: string): number => [...nom].length

/** Problème d'un nom déjà nettoyé, ou `null` s'il est acceptable (1 à 40 caractères, clé non vide). */
export function verifierNomTag(nom: string): null | 'vide' | 'trop-long' {
  if (!normaliserTag(nom)) return 'vide'
  if (longueurNom(nom) > NOM_TAG_MAX) return 'trop-long'
  return null
}

const COLLATOR = new Intl.Collator('fr', { sensitivity: 'base', numeric: true })
const parNom = (a: Tag, b: Tag): number => COLLATOR.compare(a.nom, b.nom) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
const parTexte = (a: Question, b: Question): number =>
  COLLATOR.compare(a.texte, b.texte) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)

/**
 * Tag effectif de `id` dans `tags` : on suit `fusionneDans` (ensemble « déjà vu »). Un `fusionneDans` vers un tag
 * inconnu (pas encore reçu) arrête la remontée. Dans un cycle, le plus petit id du cycle est le représentant.
 */
function resoudreDans(tags: ReadonlyMap<string, Tag>, id: string): string {
  const chemin: string[] = []
  const position = new Map<string, number>()
  let courant = id
  for (;;) {
    position.set(courant, chemin.length)
    chemin.push(courant)
    const suivant = tags.get(courant)?.fusionneDans
    if (!suivant || !tags.has(suivant)) return courant
    const debutCycle = position.get(suivant)
    if (debutCycle !== undefined) return chemin.slice(debutCycle).reduce((min, x) => (x < min ? x : min))
    courant = suivant
  }
}

interface IndexTags {
  /** Tag effectif de chaque tag connu. */
  effectif: ReadonlyMap<string, string>
  /** Tags effectifs non supprimés, triés par nom. */
  actifs: readonly Tag[]
  /** Tags actifs par clé (plusieurs seulement après une fusion d'appareils). */
  parCle: ReadonlyMap<string, readonly Tag[]>
  /** Liens non retirés par question (quel que soit l'état du tag ou de la question). */
  liensParQuestion: ReadonlyMap<string, readonly QuestionTag[]>
  /** Tags affichables de chaque question active : distincts, triés par nom. */
  tagsParQuestion: ReadonlyMap<string, readonly Tag[]>
  /** Questions actives de chaque tag actif, triées par texte. */
  questionsParTag: ReadonlyMap<string, readonly Question[]>
}

const cache = new WeakMap<Etat, IndexTags>()

function indexTags(etat: Etat): IndexTags {
  let i = cache.get(etat)
  if (i) return i
  const effectif = new Map<string, string>()
  for (const id of etat.tags.keys()) effectif.set(id, resoudreDans(etat.tags, id))

  const actifs = [...etat.tags.values()].filter((t) => !t.supprimeLe && effectif.get(t.id) === t.id).sort(parNom)
  const actifsParId = new Map(actifs.map((t) => [t.id, t]))
  const parCle = new Map<string, Tag[]>()
  for (const t of actifs) parCle.set(t.cle, [...(parCle.get(t.cle) ?? []), t])

  const liensParQuestion = new Map<string, QuestionTag[]>()
  const tagsParQuestion = new Map<string, Map<string, Tag>>()
  const questionsParTag = new Map<string, Map<string, Question>>()
  for (const l of etat.questionTags.values()) {
    if (l.supprimeLe) continue
    const liste = liensParQuestion.get(l.questionId)
    if (liste) liste.push(l)
    else liensParQuestion.set(l.questionId, [l])
    const tag = actifsParId.get(effectif.get(l.tagId) ?? l.tagId)
    const question = questionActive(etat, l.questionId)
    if (!tag || !question) continue
    let tq = tagsParQuestion.get(question.id)
    if (!tq) tagsParQuestion.set(question.id, (tq = new Map()))
    tq.set(tag.id, tag)
    let qt = questionsParTag.get(tag.id)
    if (!qt) questionsParTag.set(tag.id, (qt = new Map()))
    qt.set(question.id, question)
  }
  i = {
    effectif,
    actifs,
    parCle,
    liensParQuestion,
    tagsParQuestion: new Map([...tagsParQuestion].map(([q, m]) => [q, [...m.values()].sort(parNom)])),
    questionsParTag: new Map([...questionsParTag].map(([t, m]) => [t, [...m.values()].sort(parTexte)])),
  }
  cache.set(etat, i)
  return i
}

/** Id du tag effectif de `tagId` (lui-même s'il n'a pas été fusionné, ou s'il est inconnu). */
export function resoudre(etat: Etat, tagId: string): string {
  return indexTags(etat).effectif.get(tagId) ?? tagId
}

/** Tag effectif de `tagId` s'il existe et n'est pas supprimé, sinon `undefined`. */
export function tagActif(etat: Etat, tagId: string): Tag | undefined {
  const t = etat.tags.get(resoudre(etat, tagId))
  return t && !t.supprimeLe ? t : undefined
}

/** Tous les tags actifs (effectifs, non supprimés), par ordre alphabétique (CA-68). */
export const tagsActifs = (etat: Etat): readonly Tag[] => indexTags(etat).actifs

/** Tags actifs de clé `cle` (triés par nom ; plusieurs seulement après une fusion d'appareils). */
export const tagsDeCle = (etat: Etat, cle: string): readonly Tag[] => indexTags(etat).parCle.get(cle) ?? []

/** Tags de la question (tags effectifs distincts de ses liens actifs), par ordre alphabétique (CA-61). */
export const tagsDeLaQuestion = (etat: Etat, questionId: string): readonly Tag[] =>
  indexTags(etat).tagsParQuestion.get(questionId) ?? []

/** Questions actives portant le tag (effectif) `tagId`, par ordre alphabétique (CA-67). */
export function questionsDuTag(etat: Etat, tagId: string): readonly Question[] {
  return indexTags(etat).questionsParTag.get(resoudre(etat, tagId)) ?? []
}

/** Nombre de questions actives de chaque tag actif (0 pour un tag inutilisé, CA-68). */
export function compteurs(etat: Etat): ReadonlyMap<string, number> {
  const i = indexTags(etat)
  return new Map(i.actifs.map((t) => [t.id, i.questionsParTag.get(t.id)?.length ?? 0]))
}

/** Liens actifs de la question dont le tag effectif est `tagId` (plusieurs possibles après une fusion de tags). */
export function liensDuTagSurLaQuestion(etat: Etat, questionId: string, tagId: string): QuestionTag[] {
  const cible = resoudre(etat, tagId)
  return (indexTags(etat).liensParQuestion.get(questionId) ?? []).filter((l) => resoudre(etat, l.tagId) === cible)
}

/** Groupes de tags actifs de même nom normalisé (possibles après une fusion d'appareils), à signaler (CA-69). */
export function doublonsDeNom(etat: Etat): Tag[][] {
  return [...indexTags(etat).parCle.values()].filter((g) => g.length > 1).map((g) => [...g])
}

/**
 * Id d'un tag neuf de clé `cle` : `tag:<cle>` s'il n'existe dans aucune fiche (même supprimée), sinon `autreId()`.
 * Sur un même appareil, recréer un nom supprimé donne donc un autre id. Deux appareils qui créent le même nom sans
 * s'être synchronisés obtiennent le même id avec des `creeLe` différents : la fusion des fichiers les reconnaît comme
 * deux créations indépendantes (`fusionnerTag`, `sauvegarde.ts`) et ne recopie pas la suppression ou la fusion de
 * l'une sur l'autre.
 */
export function idPourNouveauTag(cle: string, etat: Etat, autreId: () => string): string {
  const id = `tag:${cle}`
  return etat.tags.has(id) ? autreId() : id
}

/* ---------- Suggestions (CA-62, CA-63) ---------- */

/** Vrai si `a` et `b` diffèrent d'au plus une lettre (ajout, retrait ou remplacement). */
export function aUneLettrePres(a: string, b: string): boolean {
  if (a === b) return true
  if (Math.abs(a.length - b.length) > 1) return false
  const [court, long] = a.length <= b.length ? [a, b] : [b, a]
  let i = 0
  while (i < court.length && court[i] === long[i]) i++
  if (court.length === long.length) return court.slice(i + 1) === long.slice(i + 1)
  return court.slice(i) === long.slice(i + 1)
}

/** Clé sans pluriel en « s » ou « x » final. */
const singulier = (cle: string): string => (cle.length > 1 ? cle.replace(/[sx]$/, '') : cle)

/** Clés des tags de la question : un tag de même clé (doublon de nom) n'est pas proposé à nouveau. */
const clesDeLaQuestion = (etat: Etat, questionId: string): Set<string> =>
  new Set(tagsDeLaQuestion(etat, questionId).map((t) => t.cle))

export interface Suggestions {
  /** Tags existants proposés, dans l'ordre : équivalent exact, commence par, contient, approchants. */
  tags: Tag[]
  /** Nom à proposer en « Créer « x » » (toujours en dernier), `null` si un tag de même clé existe ou si le nom est vide/trop long. */
  creer: string | null
}

/**
 * Suggestions pour le champ « + Tag » de la question `questionId` (CA-62) : tags actifs, sauf ceux déjà sur la
 * question et leurs doublons de nom (même clé, possibles après une fusion d'appareils), rangés par degré de ressemblance puis par nom. Approchants : même mot au pluriel près, ou une lettre de
 * différence quand le texte a plus de 4 lettres. O(nombre de tags).
 */
export function suggestions(texte: string, questionId: string, etat: Etat): Suggestions {
  const nom = nettoyerNomTag(texte)
  const cle = normaliserTag(nom)
  if (!cle) return { tags: [], creer: null }
  const deja = clesDeLaQuestion(etat, questionId)
  const groupes: Tag[][] = [[], [], [], []]
  const sing = singulier(cle)
  for (const t of tagsActifs(etat)) {
    if (deja.has(t.cle)) continue
    if (t.cle === cle) groupes[0].push(t)
    else if (t.cle.startsWith(cle)) groupes[1].push(t)
    else if (t.cle.includes(cle)) groupes[2].push(t)
    else {
      const s = singulier(t.cle)
      if (s === sing || (cle.length > 4 && (aUneLettrePres(s, sing) || aUneLettrePres(t.cle, cle)))) groupes[3].push(t)
    }
  }
  const creer = verifierNomTag(nom) === null && tagsDeCle(etat, cle).length === 0 ? nom : null
  return { tags: groupes.flat(), creer }
}

/**
 * « Souvent utilisés » (DT6, champ vide) : jusqu'à `max` tags actifs, hors ceux de la question et leurs doublons de
 * nom, du plus porté au
 * moins porté (questions actives seulement : un lien vers une question supprimée ou disparue ne compte pas), puis
 * par nom.
 */
export function souventUtilises(etat: Etat, questionId: string, max = 6): Tag[] {
  const n = compteurs(etat)
  const deja = clesDeLaQuestion(etat, questionId)
  return tagsActifs(etat)
    .filter((t) => !deja.has(t.cle))
    .map((t, rang) => ({ t, rang, n: n.get(t.id) ?? 0 }))
    .sort((a, b) => b.n - a.n || a.rang - b.rang)
    .slice(0, max)
    .map((x) => x.t)
}
