/**
 * Grandes questions de départ (SPEC §4). Pur.
 *
 * Fusion sans doublon entre appareils (CA-8) : chaque appareil crée EXACTEMENT les mêmes fiches
 * (ids, textes, ordre ET dates fixes). Ainsi :
 * - deux appareils neufs ont des fiches identiques → la fusion n'écrit rien ;
 * - une question renommée, déplacée ou supprimée sur un appareil a un `modifieLe` plus récent que la date
 *   fixe → elle l'emporte toujours sur la version de départ d'un autre appareil (même seedé plus tard).
 *   Avec la date du jour du seed, un appareil seedé après une modification l'aurait écrasée.
 *
 * Ne JAMAIS changer ces ids, textes ou dates après la mise en ligne : un appareil déjà seedé et un appareil
 * neuf produiraient des fiches différentes.
 */
import { RACINE, type Question, type Rattachement } from '../db/types'
import { idRattachement } from './ids'

/** Date fixe des fiches de départ (identique sur tous les appareils). */
export const DATE_SEED = '2026-12-01T00:00:00.000Z'

/** Clé `meta` posée une fois le seed fait : il n'est jamais refait (même si B supprime les questions). */
export const CLE_SEED_FAIT = 'seedFait'

export const GRANDES_QUESTIONS_DEPART: readonly { id: string; texte: string }[] = [
  { id: 'seed-vie', texte: "Qu'est-ce que la vie ?" },
  { id: 'seed-machine', texte: "L'être humain n'est-il qu'une machine biologique ?" },
  { id: 'seed-conscience', texte: "Qu'est-ce que la conscience ?" },
  { id: 'seed-libre-arbitre', texte: 'Avons-nous un libre arbitre ?' },
  { id: 'seed-univers', texte: "D'où vient l'univers ?" },
  { id: 'seed-hasard', texte: 'Le hasard existe-t-il ?' },
  { id: 'seed-vrai', texte: "Comment sait-on qu'une chose est vraie ?" },
  { id: 'seed-bien-vivre', texte: 'Comment bien vivre ?' },
  { id: 'seed-bonheur', texte: "Qu'est-ce que le bonheur ?" },
  { id: 'seed-autres', texte: 'Comment bien vivre avec les autres ?' },
  { id: 'seed-corps', texte: 'Comment prendre soin de son corps et de sa santé ?' },
  { id: 'seed-societe', texte: 'Comment fonctionne la société ?' },
  { id: 'seed-sens', texte: 'La vie a-t-elle un sens ?' },
  { id: 'seed-mort', texte: 'Que penser de la mort ?' },
]

/** Fiches du seed : 14 questions et leurs rattachements à la racine. Aucune réponse (CA-14). */
export function fichesSeed(): { questions: Question[]; rattachements: Rattachement[] } {
  const dates = { creeLe: DATE_SEED, modifieLe: DATE_SEED }
  return {
    questions: GRANDES_QUESTIONS_DEPART.map((q) => ({ id: q.id, texte: q.texte, ...dates })),
    rattachements: GRANDES_QUESTIONS_DEPART.map((q, i) => ({
      id: idRattachement(RACINE, q.id),
      questionId: q.id,
      parentId: RACINE,
      ordre: i,
      ...dates,
    })),
  }
}
