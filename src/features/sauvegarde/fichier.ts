/**
 * Sortie et entrée de fichiers (CA-6) : feuille de partage iOS (`navigator.share` avec un fichier)
 * quand elle est disponible sur un appareil tactile, sinon téléchargement.
 * `navigator.share` n'existe qu'en HTTPS : en HTTP sur l'IP locale, c'est le téléchargement.
 */

export type ResultatExport = 'partage' | 'telecharge' | 'annule'

export interface OutilsExport {
  share?: (donnees: ShareData) => Promise<void>
  canShare?: (donnees: ShareData) => boolean
  /** Préférer le partage (appareil tactile). Sur ordinateur, on télécharge directement. */
  preferePartage: boolean
  telecharger: (fichier: File) => void
}

/** Téléchargement classique par un lien `download` (ordinateur, ou repli). */
export function telechargerParLien(fichier: File): void {
  const url = URL.createObjectURL(fichier)
  const a = document.createElement('a')
  a.href = url
  a.download = fichier.name
  a.rel = 'noopener'
  a.style.display = 'none'
  document.body.appendChild(a)
  a.click()
  a.remove()
  // Laisser au navigateur le temps de lire le fichier avant de libérer l'URL.
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

/**
 * À appeler DIRECTEMENT dans le geste de l'utilisateur (sans `await` avant) :
 * Safari refuse `navigator.share` si le geste a « expiré ».
 * Annulation de la feuille de partage → `'annule'` (pas une erreur).
 * Autre refus du partage → repli sur le téléchargement.
 */
export async function exporterFichier(nom: string, contenu: string, outils: OutilsExport): Promise<ResultatExport> {
  const fichier = new File([contenu], nom, { type: 'application/json' })
  const donnees: ShareData = { files: [fichier], title: nom }
  if (outils.preferePartage && outils.share && outils.canShare?.(donnees)) {
    try {
      await outils.share(donnees)
      return 'partage'
    } catch (e) {
      if (e instanceof Error && e.name === 'AbortError') return 'annule'
      // NotAllowedError (geste expiré), type refusé… : on télécharge plutôt.
    }
  }
  outils.telecharger(fichier)
  return 'telecharge'
}

/** Lecture d'un fichier choisi par l'utilisateur (texte UTF-8). */
export async function lireTexte(fichier: Blob): Promise<string> {
  if (typeof fichier.text === 'function') return fichier.text()
  return new Promise((resoudre, rejeter) => {
    const lecteur = new FileReader()
    lecteur.onload = () => resoudre(String(lecteur.result ?? ''))
    lecteur.onerror = () => rejeter(lecteur.error)
    lecteur.readAsText(fichier)
  })
}
