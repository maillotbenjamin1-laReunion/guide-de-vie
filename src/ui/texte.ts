/** Coupe un texte à `n` caractères avec « … » (libellé de retour, aperçus). */
export const couper = (t: string, n: number): string => (t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t)

/**
 * Comme `couper`, mais au dernier espace (jamais au milieu d'un mot), sauf si cet espace est dans la première moitié
 * (mot très long) : alors coupe nette. Résultat de `n` caractères au plus, points de suspension compris.
 */
export function couperAuMot(t: string, n: number): string {
  if (t.length <= n) return t
  const debut = t.slice(0, n - 1)
  const espace = t[n - 1] === ' ' ? n - 1 : debut.lastIndexOf(' ')
  return (espace > n / 2 ? debut.slice(0, espace) : debut).trimEnd() + '…'
}

/** Texte sur une seule ligne (aperçus) : espaces et retours à la ligne réduits à une espace. */
export const surUneLigne = (t: string): string => t.replace(/\s+/g, ' ').trim()

/** Espace fine insécable (avant ? ! ;) et espace insécable (avant : et à l'intérieur des guillemets). */
export const FINE = ' '
export const INSECABLE = ' '

/**
 * Typographie française À L'AFFICHAGE seulement (Design, phase 2) : l'espace déjà tapée avant `? ! ;` devient fine
 * insécable, celle avant `:` et `»` ou après `«` devient insécable ; ainsi un « ? » ou un « » » ne se retrouve
 * jamais seul en début de ligne. Les données stockées ne changent pas ; aucune espace n'est ajoutée (un texte sans
 * espace avant « ? » reste tel quel). Appliquée avant `Surligne` (la recherche découpe sur les lettres, pas sur
 * les espaces).
 */
export const typo = (t: string): string =>
  t
    .replace(/ (?=[?!;])/g, FINE)
    .replace(/ (?=[:»])/g, INSECABLE)
    .replace(/« /g, `«${INSECABLE}`)

/** `« texte »` avec espaces insécables, pour les textes générés (aperçus, historique, messages). */
export const guillemets = (t: string): string => `«${INSECABLE}${typo(t)}${INSECABLE}»`
