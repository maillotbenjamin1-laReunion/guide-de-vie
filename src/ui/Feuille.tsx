import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

/** Zone réellement visible (sans le clavier iOS), d'après `visualViewport`. */
function useZoneVisible(): { top: number; height: number } | null {
  const [zone, setZone] = useState<{ top: number; height: number } | null>(null)
  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    const maj = () => setZone({ top: vv.offsetTop, height: vv.height })
    maj()
    vv.addEventListener('resize', maj)
    vv.addEventListener('scroll', maj)
    return () => {
      vv.removeEventListener('resize', maj)
      vv.removeEventListener('scroll', maj)
    }
  }, [])
  return zone
}

interface Props {
  titre: string
  onFermer: () => void
  children: ReactNode
  /** Ne se ferme ni par le voile ni par Échap. */
  bloquante?: boolean
  /** Fenêtre centrée (`alertdialog`) pour les décisions. */
  centre?: boolean
  grande?: boolean
  /** En-tête avec actions de part et d'autre du titre (Réordonner : « Annuler » · titre · « Terminé »). */
  gauche?: ReactNode
  droite?: ReactNode
}

/**
 * Feuille du bas (Design D4) : `role="dialog"`, arrière-plan `inert`, focus sur
 * `[data-focus]` sinon le titre ; à la fermeture, retour du focus à l'élément d'origine.
 */
export function Feuille({
  titre,
  onFermer,
  children,
  bloquante = false,
  centre = false,
  grande = false,
  gauche,
  droite,
}: Props) {
  const idTitre = useId()
  const ref = useRef<HTMLDivElement>(null)
  const zone = useZoneVisible()
  const fermer = useRef(onFermer)
  useLayoutEffect(() => {
    fermer.current = onFermer
  })

  useEffect(() => {
    const avant = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const vue = document.getElementById('vue')
    vue?.setAttribute('inert', '')
    const cible =
      ref.current?.querySelector<HTMLElement>('[data-focus]') ?? ref.current?.querySelector<HTMLElement>('h2')
    cible?.focus()
    return () => {
      vue?.removeAttribute('inert')
      if (avant && document.contains(avant)) avant.focus({ preventScroll: true })
      else document.getElementById('titre-ecran')?.focus({ preventScroll: true })
    }
  }, [])

  useEffect(() => {
    if (bloquante) return
    const surTouche = (e: KeyboardEvent) => {
      if (e.key === 'Escape') fermer.current()
    }
    document.addEventListener('keydown', surTouche)
    return () => document.removeEventListener('keydown', surTouche)
  }, [bloquante])

  const voile = (
    <div
      className={centre ? 'voile centre' : 'voile'}
      style={zone ? { top: zone.top, height: zone.height, bottom: 'auto' } : undefined}
      onClick={(e) => {
        if (e.target === e.currentTarget && !bloquante) onFermer()
      }}
    >
      <div
        ref={ref}
        className={grande ? 'feuille grande' : 'feuille'}
        role={centre ? 'alertdialog' : 'dialog'}
        aria-modal="true"
        aria-labelledby={idTitre}
      >
        {gauche || droite ? (
          <div className="feuille-entete">
            {gauche}
            <h2 id={idTitre} tabIndex={-1}>
              {titre}
            </h2>
            {droite}
          </div>
        ) : (
          <h2 id={idTitre} tabIndex={-1}>
            {titre}
          </h2>
        )}
        {children}
      </div>
    </div>
  )
  return createPortal(voile, document.getElementById('feuilles') ?? document.body)
}
