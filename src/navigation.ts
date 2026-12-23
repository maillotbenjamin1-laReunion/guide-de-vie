/**
 * Navigation : chaque onglet garde sa propre pile d'écrans (Design D2).
 * Logique pure ; le composant `ui/Navigation.tsx` la relie au hash de l'URL.
 */

export type Onglet = 'accueil' | 'filvert' | 'astuces' | 'chercher'

export const ONGLETS: readonly { id: Onglet; libelle: string; racine: string }[] = [
  { id: 'accueil', libelle: 'Accueil', racine: '/' },
  { id: 'filvert', libelle: 'Fil vert', racine: '/filvert' },
  { id: 'astuces', libelle: 'Astuces', racine: '/astuces' },
  { id: 'chercher', libelle: 'Chercher', racine: '/chercher' },
]

export const racineDe = (o: Onglet): string => ONGLETS.find((x) => x.id === o)!.racine

/** Comment on est arrivé sur l'écran courant (focus et défilement en dépendent). */
export type Mouvement = 'initial' | 'avant' | 'retour' | 'onglet'

export interface Nav {
  onglet: Onglet
  piles: Readonly<Record<Onglet, readonly string[]>>
  mouvement: Mouvement
}

/** Onglet dont `chemin` est exactement la racine. */
export function ongletDeRacine(chemin: string): Onglet | undefined {
  return ONGLETS.find((o) => o.racine === chemin)?.id
}

/** Onglet à utiliser quand on ouvre l'appli directement sur `chemin` (rechargement, lien). */
export function ongletParDefaut(chemin: string): Onglet {
  if (chemin === '/filvert' || chemin.startsWith('/filvert/')) return 'filvert'
  if (chemin === '/astuces' || chemin.startsWith('/a/')) return 'astuces'
  if (chemin === '/chercher') return 'chercher'
  return 'accueil'
}

const pilesRacines = (): Record<Onglet, string[]> => ({
  accueil: ['/'],
  filvert: ['/filvert'],
  astuces: ['/astuces'],
  chercher: ['/chercher'],
})

export function navInitiale(chemin: string): Nav {
  const onglet = ongletParDefaut(chemin)
  const piles = pilesRacines()
  if (chemin !== racineDe(onglet)) piles[onglet] = [racineDe(onglet), chemin]
  return { onglet, piles, mouvement: 'initial' }
}

export const pileCourante = (nav: Nav): readonly string[] => nav.piles[nav.onglet]
export const sommet = (nav: Nav): string => pileCourante(nav)[pileCourante(nav).length - 1]
export const precedent = (nav: Nav): string | undefined => {
  const p = pileCourante(nav)
  return p.length > 1 ? p[p.length - 2] : undefined
}

/** Met à jour la navigation quand l'URL devient `chemin`. */
export function suivre(nav: Nav, chemin: string): Nav {
  if (chemin === sommet(nav)) return nav
  const o = ongletDeRacine(chemin)
  if (o) {
    return {
      onglet: o,
      piles: { ...nav.piles, [o]: [chemin] },
      mouvement: o === nav.onglet ? 'retour' : 'onglet',
    }
  }
  const pile = pileCourante(nav)
  const i = pile.lastIndexOf(chemin)
  if (i >= 0) {
    return { ...nav, piles: { ...nav.piles, [nav.onglet]: pile.slice(0, i + 1) }, mouvement: 'retour' }
  }
  return { ...nav, piles: { ...nav.piles, [nav.onglet]: [...pile, chemin] }, mouvement: 'avant' }
}

/** Remplace l'écran affiché par `chemin` dans la pile (tag fusionné depuis sa vue : on arrive sur la vue du tag cible). */
export function remplacerSommet(nav: Nav, chemin: string): Nav {
  const pile = pileCourante(nav)
  if (pile.length < 2) return suivre(nav, chemin)
  return { ...nav, piles: { ...nav.piles, [nav.onglet]: [...pile.slice(0, -1), chemin] }, mouvement: 'avant' }
}

/**
 * Retire de la pile de l'onglet courant le dernier écran `chemin` situé SOUS l'écran affiché (jamais le sommet ni la
 * racine) ; l'URL ne change pas. F5 (CA-96) : la question de départ remplacée quand l'alerte de contradiction a ouvert
 * une autre question (« Revoir ») — un retour ne doit jamais afficher « Cet élément n'existe plus ».
 */
export function retirerDessous(nav: Nav, chemin: string): Nav {
  const pile = pileCourante(nav)
  const i = pile.lastIndexOf(chemin, pile.length - 2)
  if (i < 1) return nav
  return { ...nav, piles: { ...nav.piles, [nav.onglet]: [...pile.slice(0, i), ...pile.slice(i + 1)] } }
}

/** Toucher un onglet : l'onglet actif revient à sa racine ; un autre onglet reprend sa pile. */
export function basculer(nav: Nav, o: Onglet): Nav {
  if (o === nav.onglet) return { ...nav, piles: { ...nav.piles, [o]: [racineDe(o)] }, mouvement: 'onglet' }
  return { ...nav, onglet: o, mouvement: 'onglet' }
}

/** Nom d'un écran, pour le libellé du bouton retour. */
export function nomEcran(chemin: string): string {
  const noms: Record<string, string> = {
    '/': 'Accueil',
    '/idees': 'Idées à trier',
    '/pas-repondues': 'Pas encore répondues',
    '/tags': 'Tags',
    '/filvert': 'Fil vert',
    '/astuces': 'Astuces',
    '/chercher': 'Chercher',
    '/sauvegarde': 'Sauvegarde',
    '/contradictions': 'Contradictions',
    '/approfondir': 'Approfondir',
  }
  return noms[chemin] ?? 'Retour'
}
