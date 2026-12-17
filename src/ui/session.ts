/**
 * Petits textes gardés dans `sessionStorage` (propres à l'onglet / à l'appli installée, conservés au rechargement,
 * effacés à la fermeture) : brouillon de la saisie express, dernière recherche.
 * Stockage indisponible ou plein : on continue sans, sans erreur.
 */
function stockage(): Storage | null {
  try {
    return window.sessionStorage
  } catch {
    return null
  }
}

/** Un texte gardé sous `cle` (vide → retiré). */
export function texteDeSession(cle: string): { lire(): string; ecrire(texte: string): void } {
  return {
    lire(): string {
      try {
        return stockage()?.getItem(cle) ?? ''
      } catch {
        return ''
      }
    },
    ecrire(texte: string): void {
      try {
        const s = stockage()
        if (!s) return
        if (texte) s.setItem(cle, texte)
        else s.removeItem(cle)
      } catch {
        // Quota dépassé ou stockage refusé : le texte reste dans le champ.
      }
    },
  }
}

