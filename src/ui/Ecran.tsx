import { useLayoutEffect, useRef, type ReactNode, type RefObject } from 'react'
import { LienRetour } from '../features/retour/LienRetour'
import { useDonnees } from './Donnees'
import { defilerVersQuestion, prendreDefilement } from './defilement'
import { Entete } from './Entete'
import { libelleEcran } from './libelleEcran'
import { useNavigation } from './Navigation'

interface Props {
  titre: string
  droite?: ReactNode
  children: ReactNode
  /**
   * Le `h1#titre-ecran` est dans la page (vue question, vue réponse : titre long, comme la maquette) ;
   * l'en-tête n'affiche alors que le retour et l'action.
   */
  titreEnPage?: boolean
  /** En-tête sur mesure à la place de l'en-tête standard (Chercher : le champ de recherche ; il contient le `h1`). */
  entete?: ReactNode
  /**
   * Élément qui reçoit le focus à l'ouverture de l'écran (onglet touché, ouverture directe), à la place du titre.
   * Au retour d'un écran de la pile, le focus va sur le titre comme ailleurs.
   */
  focusOuverture?: RefObject<HTMLElement | null>
  /**
   * Barre fixe sous la zone qui défile, au-dessus des onglets (Accueil : « + Nouvelle grande question », retour #2).
   * Hors de `main` : elle ne recouvre jamais le contenu (la zone défilante est raccourcie d'autant) et « Envoyer un
   * retour » reste le dernier élément focusable de `main` (CA-76).
   */
  pied?: ReactNode
}

/**
 * Écran d'une pile : en-tête + zone défilante.
 * Au changement d'écran, le focus va sur le titre ; au retour (ou en revenant sur un onglet),
 * la position de défilement est restaurée (Design D5 « Focus »).
 */
export function Ecran({ titre, droite, children, titreEnPage = false, entete, focusOuverture, pied }: Props) {
  const nav = useNavigation()
  const etat = useDonnees()
  const defile = useRef<HTMLElement>(null)
  const cle = `${nav.onglet}:${nav.chemin}`

  useLayoutEffect(() => {
    const el = defile.current
    if (el) {
      const pos = nav.positions.get(cle)
      el.scrollTop = (nav.mouvement === 'retour' || nav.mouvement === 'onglet') && pos ? pos : 0
    }
    // F5 (DP7) : question de départ remplacée → jusqu'à la première question créée ; le focus reste sur le titre.
    const aDefiler = prendreDefilement()
    if (el && aDefiler) defilerVersQuestion(el, aDefiler)
    if (focusOuverture?.current && nav.mouvement !== 'retour') focusOuverture.current.focus({ preventScroll: true })
    else if (nav.mouvement !== 'initial') document.getElementById('titre-ecran')?.focus({ preventScroll: true })
    // Uniquement quand l'écran change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cle])

  return (
    <>
      {entete ?? (
        <Entete
          titre={titreEnPage ? undefined : titre}
          droite={droite}
          retour={nav.precedent !== undefined ? { libelle: libelleEcran(nav.precedent, etat), onRetour: nav.retour } : undefined}
        />
      )}
      <main className="defile" ref={defile} onScroll={(e) => nav.positions.set(cle, e.currentTarget.scrollTop)}>
        {children}
        <LienRetour />
      </main>
      {pied}
    </>
  )
}
