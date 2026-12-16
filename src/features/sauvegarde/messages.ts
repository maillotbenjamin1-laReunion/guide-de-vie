/** Textes de l'écran Sauvegarde. */

export const pluriel = (n: number, mot: string): string => `${n} ${mot}${n > 1 ? 's' : ''}`

/** Message de fin de fusion, affiché sur l'écran (et en toast). */
export function messageFusion(ajouts: number, misesAJour: number): string {
  if (ajouts + misesAJour === 0) return 'Rien de nouveau : tes données contenaient déjà tout ce fichier.'
  const morceaux: string[] = []
  if (ajouts) morceaux.push(`${pluriel(ajouts, 'élément')} ${ajouts > 1 ? 'ajoutés' : 'ajouté'}`)
  if (misesAJour) morceaux.push(`${misesAJour} mis à jour`)
  return `Fusion faite : ${morceaux.join(', ')}.`
}
