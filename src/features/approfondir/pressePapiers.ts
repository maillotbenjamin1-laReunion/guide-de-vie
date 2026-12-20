/**
 * Presse-papiers (SPEC §6 « Presse-papiers iOS ») :
 * - `copier` doit être appelé DIRECTEMENT dans le geste de l'utilisateur (sinon iOS refuse) ; sans API (HTTP sur
 *   l'IP locale) on essaie l'ancienne copie par sélection, et si tout échoue l'écran affiche le texte sélectionné
 *   pour une copie à la main ;
 * - `coller` : `readText()` fait apparaître la bulle « Coller » d'iOS ; refusé ou absent → `null` (l'écran dit
 *   « Appui long dans le champ → Coller »).
 */

/** Ancienne méthode : texte dans un champ caché, sélectionné, puis `execCommand('copy')`. */
function copieParSelection(texte: string): boolean {
  if (typeof document === 'undefined' || typeof document.execCommand !== 'function') return false
  const champ = document.createElement('textarea')
  champ.value = texte
  champ.setAttribute('readonly', '')
  champ.style.position = 'fixed'
  champ.style.top = '0'
  champ.style.opacity = '0'
  document.body.appendChild(champ)
  try {
    champ.select()
    champ.setSelectionRange(0, texte.length)
    return document.execCommand('copy')
  } catch {
    return false
  } finally {
    champ.remove()
  }
}

/** Copie `texte` ; `true` si c'est fait, `false` s'il faut le copier à la main. */
export function copier(texte: string): Promise<boolean> {
  const api = typeof navigator !== 'undefined' ? navigator.clipboard : undefined
  if (api && typeof api.writeText === 'function') {
    try {
      return api.writeText(texte).then(
        () => true,
        () => false,
      )
    } catch {
      return Promise.resolve(false)
    }
  }
  return Promise.resolve(copieParSelection(texte))
}

/** Texte du presse-papiers, ou `null` si la lecture est refusée, impossible ou vide. */
export async function coller(): Promise<string | null> {
  const api = typeof navigator !== 'undefined' ? navigator.clipboard : undefined
  if (!api || typeof api.readText !== 'function') return null
  try {
    const t = await api.readText()
    return t ? t : null
  } catch {
    return null
  }
}
