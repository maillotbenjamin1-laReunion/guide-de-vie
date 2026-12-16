/** Détection de la plateforme (paramètres injectables pour les tests). */

interface Environnement {
  userAgent: string
  maxTouchPoints: number
  /** `navigator.standalone` (Safari iOS uniquement). */
  standalone?: boolean
  matchMedia?: (requete: string) => { matches: boolean }
}

const environnement = (): Environnement => ({
  userAgent: navigator.userAgent,
  maxTouchPoints: navigator.maxTouchPoints ?? 0,
  standalone: (navigator as Navigator & { standalone?: boolean }).standalone,
  matchMedia: typeof window.matchMedia === 'function' ? (q) => window.matchMedia(q) : undefined,
})

/** iPhone, iPod ou iPad (l'iPad récent se présente comme un Mac, mais tactile). */
export function estIOS(e: Environnement = environnement()): boolean {
  return /iPhone|iPad|iPod/.test(e.userAgent) || (/Macintosh/.test(e.userAgent) && e.maxTouchPoints > 1)
}

/** Appli ouverte depuis l'écran d'accueil (mode « standalone ») plutôt que dans un onglet. */
export function estInstallee(e: Environnement = environnement()): boolean {
  return e.standalone === true || e.matchMedia?.('(display-mode: standalone)').matches === true
}

/** Écran tactile principal (téléphone, tablette) : on y préfère la feuille de partage à un téléchargement. */
export function estTactile(e: Environnement = environnement()): boolean {
  return e.matchMedia?.('(pointer: coarse)').matches === true
}
