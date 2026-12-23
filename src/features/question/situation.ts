/**
 * F5 « Ma situation » : règles pures d'affichage (testées dans `situation.test.ts`).
 * La borne (`CONTEXTE_MAX`) et l'action (`modifierContexte`) sont dans `domain/`.
 */

/** Compteur de la feuille affiché à partir de ce nombre de caractères (DP5). */
export const COMPTEUR_DES = 900

/**
 * Texte long (DP2, I8) : plus de 160 caractères ou plus de 2 retours à la ligne. Règle textuelle, sans mesure :
 * en dessous, jamais de repli (pas de texte coupé sans bouton, même à 200 %).
 */
export const situationLongue = (t: string): boolean => t.length > 160 || t.split('\n').length > 3
