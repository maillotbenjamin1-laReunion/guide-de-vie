/**
 * Brouillon de la saisie express dans `sessionStorage` (propre à l'onglet / à l'appli installée,
 * conservé au rechargement, effacé à la fermeture). Écrit à chaque frappe : aucun besoin
 * d'intercepter le rechargement (`beforeunload`/`pagehide` ne sont pas fiables sur iOS).
 * Stockage indisponible ou plein : on continue sans brouillon, sans erreur.
 */
export const CLE_BROUILLON = 'guide-de-vie:brouillon-saisie'

function stockage(): Storage | null {
  try {
    return window.sessionStorage
  } catch {
    return null
  }
}

export const brouillon = {
  lire(): string {
    try {
      return stockage()?.getItem(CLE_BROUILLON) ?? ''
    } catch {
      return ''
    }
  },
  ecrire(texte: string): void {
    try {
      const s = stockage()
      if (!s) return
      if (texte) s.setItem(CLE_BROUILLON, texte)
      else s.removeItem(CLE_BROUILLON)
    } catch {
      // Quota dépassé ou stockage refusé : le texte reste dans le champ.
    }
  },
}
