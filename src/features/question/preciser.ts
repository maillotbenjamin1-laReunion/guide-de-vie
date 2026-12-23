/** F5 (CA-98) : petites briques des entrées « … préciser avec l'IA » (bundle d'entrée). */
import type { Ecritures } from '../../domain/etat'

/** Aide des actions « … et préciser avec l'IA » (DP6, DP3). */
export const AIDE_PRECISER = 'Une IA te propose des versions plus précises ; tu gardes celles que tu veux.'

/** Id de la question créée par des écritures (la première fiche `questions`). */
export const questionCreee = (e: Ecritures): string | undefined => e.find((x) => x.table === 'questions')?.fiche.id
