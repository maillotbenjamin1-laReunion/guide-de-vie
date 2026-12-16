import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { nomEcran } from '../navigation'
import { Entete } from './Entete'
import { useNavigation } from './Navigation'

interface Props {
  titre: string
  droite?: ReactNode
  children: ReactNode
}

/**
 * Écran d'une pile : en-tête + zone défilante.
 * Au changement d'écran, le focus va sur le titre ; au retour (ou en revenant sur un onglet),
 * la position de défilement est restaurée (Design D5 « Focus »).
 */
export function Ecran({ titre, droite, children }: Props) {
  const nav = useNavigation()
  const defile = useRef<HTMLElement>(null)
  const cle = `${nav.onglet}:${nav.chemin}`

  useLayoutEffect(() => {
    const el = defile.current
    if (el) {
      const pos = nav.positions.get(cle)
      el.scrollTop = (nav.mouvement === 'retour' || nav.mouvement === 'onglet') && pos ? pos : 0
    }
    if (nav.mouvement !== 'initial') document.getElementById('titre-ecran')?.focus({ preventScroll: true })
    // Uniquement quand l'écran change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cle])

  return (
    <>
      <Entete
        titre={titre}
        droite={droite}
        retour={nav.precedent !== undefined ? { libelle: nomEcran(nav.precedent), onRetour: nav.retour } : undefined}
      />
      <main className="defile" ref={defile} onScroll={(e) => nav.positions.set(cle, e.currentTarget.scrollTop)}>
        {children}
      </main>
    </>
  )
}
