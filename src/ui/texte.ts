/** Coupe un texte à `n` caractères avec « … » (libellé de retour, aperçus). */
export const couper = (t: string, n: number): string => (t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t)

/** Texte sur une seule ligne (aperçus) : espaces et retours à la ligne réduits à une espace. */
export const surUneLigne = (t: string): string => t.replace(/\s+/g, ' ').trim()
