/** Rang affiché en haut de la fiche (CA-23). */
export function etiquetteRang(rang: number | null, ecartee: boolean, filVert: boolean): string {
  if (ecartee || rang === null) return 'Écartée'
  if (rang !== 1) return `Réponse n°${rang}`
  return filVert ? 'Réponse n°1 · dans ton fil vert' : 'Réponse n°1 · hors fil vert (branche non retenue)'
}
