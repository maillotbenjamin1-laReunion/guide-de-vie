/**
 * Vérifie régulièrement s'il existe une nouvelle version.
 * Sur iPhone, l'appli installée reste souvent en mémoire des jours sans être rechargée :
 * le navigateur ne vérifierait alors le service worker qu'au prochain lancement à froid.
 * On vérifie donc au retour au premier plan et toutes les heures, sans jamais gêner
 * (hors connexion : on ne tente rien ; une erreur réseau est ignorée).
 */

interface Enregistrement {
  update(): Promise<unknown>
}

interface Environnement {
  document: Pick<Document, 'addEventListener' | 'visibilityState'>
  enLigne: () => boolean
  maintenant: () => number
  toutesLes: (f: () => void, ms: number) => unknown
}

export const INTERVALLE_VERIFICATION = 60 * 60 * 1000
/** Pas plus d'une vérification par minute (retours rapides au premier plan). */
export const ECART_MINIMUM = 60 * 1000

const environnementReel = (): Environnement => ({
  document,
  enLigne: () => navigator.onLine !== false,
  maintenant: () => Date.now(),
  toutesLes: (f, ms) => setInterval(f, ms),
})

export function surveillerMisesAJour(r: Enregistrement, env: Environnement = environnementReel()): () => void {
  // Le navigateur vient de vérifier en enregistrant le service worker.
  let derniere = env.maintenant()
  const verifier = () => {
    if (!env.enLigne()) return
    const t = env.maintenant()
    if (t - derniere < ECART_MINIMUM) return
    derniere = t
    r.update().catch(() => {
      // Réseau coupé, serveur indisponible : on réessaiera plus tard.
    })
  }
  env.toutesLes(verifier, INTERVALLE_VERIFICATION)
  env.document.addEventListener('visibilitychange', () => {
    if (env.document.visibilityState === 'visible') verifier()
  })
  return verifier
}
