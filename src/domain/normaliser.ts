/**
 * Normalisation de texte partagée (recherche, tags, déclencheurs…). Module sans dépendance : `tags.ts` l'utilise sans
 * importer `recherche.ts`, qui importe lui-même `tags.ts` (extracteur des tags, T6).
 */

/** Minuscules, sans accents ni ligatures. Ne découpe pas : voir `jetons` (`recherche.ts`). */
export function normaliser(s: string): string {
  return s
    .toLowerCase()
    .replace(/œ/g, 'oe')
    .replace(/æ/g, 'ae')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
}
