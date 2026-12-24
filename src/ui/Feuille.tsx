import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Icone } from './Icone'
import { typo } from './texte'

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
  /** Titre d'alerte (triangle `--alerte`) : fenêtre de contradiction (Design D4). */
  alerte?: boolean
  /** Id de l'élément qui décrit la fenêtre (`aria-describedby`). */
  decritPar?: string
  /** Classe CSS en plus sur la feuille (réglages propres à une feuille). */
  classe?: string
}

/**
 * Feuille du bas (Design D4) : `role="dialog"`, arrière-plan `inert`, focus sur
 * `[data-focus]` sinon le titre ; à la fermeture, retour du focus à l'élément d'origine.
 * Une feuille peut s'ouvrir par-dessus une autre (alerte de contradiction pendant « Réordonner ») : celles du
 * dessous deviennent inertes tant qu'elle est ouverte.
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
  alerte = false,
  decritPar,
  classe,
}: Props) {
  const idTitre = useId()
  const ref = useRef<HTMLDivElement>(null)
  const refVoile = useRef<HTMLDivElement>(null)
  const zone = useZoneVisible()
  const fermer = useRef(onFermer)
  useLayoutEffect(() => {
    fermer.current = onFermer
  })

  useEffect(() => {
    const avant = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const vue = document.getElementById('vue')
    vue?.setAttribute('inert', '')
    const moi = refVoile.current
    const conteneur = moi?.parentElement ?? null
    const dessous = conteneur ? [...conteneur.children].filter((el) => el !== moi && !el.hasAttribute('inert')) : []
    for (const el of dessous) el.setAttribute('inert', '')
    const cible =
      ref.current?.querySelector<HTMLElement>('[data-focus]') ?? ref.current?.querySelector<HTMLElement>('h2')
    // Alerte (F6, DF7) : focus sans défilement, la fenêtre reste en haut (à 320 px, la paire reste visible).
    cible?.focus(alerte ? { preventScroll: true } : undefined)
    return () => {
      for (const el of dessous) el.removeAttribute('inert')
      // L'écran ne redevient actif que si aucune autre feuille n'est encore ouverte.
      const autres = conteneur ? [...conteneur.children].some((el) => el !== moi) : false
      if (!autres) vue?.removeAttribute('inert')
      if (avant && document.contains(avant)) avant.focus({ preventScroll: true })
      else if (!autres && (!document.activeElement || document.activeElement === document.body))
        document.getElementById('titre-ecran')?.focus({ preventScroll: true })
    }
    // Une seule fois, à l'ouverture (`alerte` ne change pas pendant la vie d'une feuille).
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
      ref={refVoile}
      className={centre ? 'voile centre' : 'voile'}
      style={zone ? { top: zone.top, height: zone.height, bottom: 'auto' } : undefined}
      onClick={(e) => {
        if (e.target === e.currentTarget && !bloquante) onFermer()
      }}
    >
      <div
        ref={ref}
        className={['feuille', grande && 'grande', classe].filter(Boolean).join(' ')}
        role={centre ? 'alertdialog' : 'dialog'}
        aria-modal="true"
        aria-labelledby={idTitre}
        aria-describedby={decritPar}
      >
        {gauche || droite ? (
          <div className="feuille-entete">
            {gauche}
            <h2 id={idTitre} tabIndex={-1}>
              {typo(titre)}
            </h2>
            {droite}
          </div>
        ) : (
          <h2 id={idTitre} tabIndex={-1} className={alerte ? 'alerte-titre' : undefined}>
            {alerte && <Icone nom="alerte" />}
            {typo(titre)}
          </h2>
        )}
        {children}
      </div>
    </div>
  )
  return createPortal(voile, document.getElementById('feuilles') ?? document.body)
}
