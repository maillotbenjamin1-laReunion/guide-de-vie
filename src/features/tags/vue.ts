/**
 * Logique pure des écrans des tags (F3, T5 ; CA-67, CA-68, Design DT7, DT8) : filtres de la vue Tag, filtre de
 * l'écran Tags, textes gardés en `sessionStorage`.
 */
import type { Question, Tag } from '../../db/types'
import { etatReponse } from '../../domain/classement'
import type { Etat } from '../../domain/etat'
import { normaliserTag } from '../../domain/tags'
import { texteDeSession } from '../../ui/session'

/** Lignes affichées d'un coup dans la vue Tag (CA-67) ; « Afficher plus » pour la suite. */
export const PAR_PAGE = 100

/** Au-delà de ce nombre de tags, l'écran Tags affiche « Filtrer les tags » (I4, DT8). */
export const SEUIL_FILTRE_TAGS = 20

export type FiltreTag = 'toutes' | 'pas_repondues' | 'jsnp'

/** Filtres de la vue Tag, dans l'ordre d'affichage (DT7). */
export const FILTRES: readonly { id: FiltreTag; libelle: string }[] = [
  { id: 'toutes', libelle: 'Toutes' },
  { id: 'pas_repondues', libelle: 'Pas répondues' },
  { id: 'jsnp', libelle: 'Je ne sais pas' },
]

/** Filtre lu dans le stockage de session (valeur inconnue ou absente → « Toutes »). */
export function lireFiltre(texte: string): FiltreTag {
  return FILTRES.some((f) => f.id === texte) ? (texte as FiltreTag) : 'toutes'
}

/** Questions du tag réparties par filtre (ordre conservé) : un seul passage, `etatReponse` par question. */
export function repartition(etat: Etat, questions: readonly Question[]): Record<FiltreTag, readonly Question[]> {
  const pasRepondues: Question[] = []
  const jsnp: Question[] = []
  for (const q of questions) {
    const e = etatReponse(etat, q.id)
    if (e === 'pas_repondue') pasRepondues.push(q)
    else if (e === 'jsnp') jsnp.push(q)
  }
  return { toutes: questions, pas_repondues: pasRepondues, jsnp }
}

/** Tags dont le nom contient le texte (casse, accents et espaces ignorés, comme les suggestions) ; vide → tous. */
export function filtrerTags(tags: readonly Tag[], texte: string): readonly Tag[] {
  const cle = normaliserTag(texte)
  return cle ? tags.filter((t) => t.cle.includes(cle)) : tags
}

/** « 5 tags » / « 1 tag ». */
export const nbTags = (n: number): string => (n > 1 ? `${n} tags` : `${n} tag`)

/** Filtre de la vue d'un tag, gardé au retour d'une question et au rechargement (DT7). */
export const filtreDuTag = (tagId: string) => texteDeSession(`guide-de-vie:filtre-tag:${tagId}`)

/** Texte de « Filtrer les tags » (écran Tags), gardé au retour d'une vue Tag, comme le filtre des Astuces. */
export const filtreTagsGarde = texteDeSession('guide-de-vie:filtre-tags')
