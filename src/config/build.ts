/**
 * Réglages de build partagés par `vite.config.ts` (et testés unitairement).
 * Aucune dépendance : ce fichier est compilé à la fois pour Node (config) et pour l'appli.
 */

/**
 * `BASE_PATH` → `base` de Vite. Vide ou absent : `/` (dev, preview locale).
 * Toujours un chemin absolu terminé par `/` (`guide-de-vie` → `/guide-de-vie/`),
 * sinon le manifeste, le service worker et les fichiers seraient cherchés au mauvais endroit.
 */
export function normaliserBase(brut: string | undefined): string {
  const morceaux = (brut ?? '')
    .trim()
    .split('/')
    .filter((m) => m !== '' && m !== '.')
  if (morceaux.some((m) => m === '..' || !/^[A-Za-z0-9._~-]+$/.test(m)))
    throw new Error(`BASE_PATH invalide : « ${brut} » (attendu : /guide-de-vie/)`)
  return morceaux.length === 0 ? '/' : `/${morceaux.join('/')}/`
}

/**
 * CSP de l'appli publiée (balise `<meta>` : GitHub Pages ne permet pas d'en-têtes).
 * Tout vient de la même origine ; aucune requête réseau sortante (`connect-src 'self'`).
 * `img-src data: blob:` : petites images intégrées par Vite. `form-action 'none'` : aucun envoi de formulaire.
 * Non injectée en dev : le serveur de Vite a besoin de scripts en ligne (rechargement à chaud).
 * À élargir seulement pour l'option API (étape 16) : `connect-src 'self' https://api.anthropic.com`.
 */
export const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self'",
  "manifest-src 'self'",
  "worker-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
].join('; ')

/**
 * Version affichée dans « Envoyer un retour » (CA-80) : 7 premiers caractères du commit déployé
 * (`GITHUB_SHA`, fourni d'office par GitHub Actions), `dev` hors CI.
 */
export function versionDepuis(sha: string | undefined): string {
  const s = (sha ?? '').trim().toLowerCase()
  return /^[0-9a-f]{7,40}$/.test(s) ? s.slice(0, 7) : 'dev'
}
