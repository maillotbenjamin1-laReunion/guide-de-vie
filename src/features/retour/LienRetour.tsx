import { useEffect, useMemo, useState, type MouseEvent } from 'react'
import { Icone } from '../../ui/Icone'
import { useNavigation } from '../../ui/Navigation'
import { estInstallee } from '../../ui/plateforme'
import { useToast } from '../../ui/Toast'
import { lienRetour } from './contexteRetour'

export const MESSAGE_HORS_LIGNE = 'Pas de connexion : les retours partent sur GitHub. Réessaie une fois connecté.'

const enLigne = (): boolean => typeof navigator === 'undefined' || navigator.onLine !== false

/** Lien du moment : route courante, largeur, thème et mode lus maintenant (rien de personnel, voir `contexteRetour.ts`). */
function lienMaintenant(chemin: string): string {
  const sombre = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-color-scheme: dark)').matches
  return lienRetour({ chemin, largeur: window.innerWidth, sombre, installee: estInstallee(), version: __VERSION__ })
}

/**
 * « Envoyer un retour » (fonctionnalité 4, Design DR1-DR4) : dernier élément de `main.defile`.
 * Le `href` est toujours valide (appui long, clic molette) et recalculé au toucher (largeur après rotation).
 * Hors ligne : 2e ligne « Pas de connexion pour l'instant », le toucher n'ouvre rien et affiche un toast.
 */
export function LienRetour() {
  const { chemin } = useNavigation()
  const toast = useToast()
  const [connecte, setConnecte] = useState(enLigne)
  // Recalculé au toucher de toute façon (largeur après rotation) : inutile de le refaire à chaque rendu.
  const href = useMemo(() => lienMaintenant(chemin), [chemin])

  useEffect(() => {
    const maj = () => setConnecte(enLigne())
    window.addEventListener('online', maj)
    window.addEventListener('offline', maj)
    maj()
    return () => {
      window.removeEventListener('online', maj)
      window.removeEventListener('offline', maj)
    }
  }, [])

  function toucher(e: MouseEvent<HTMLAnchorElement>) {
    if (!enLigne()) {
      e.preventDefault()
      setConnecte(false)
      toast(MESSAGE_HORS_LIGNE)
      return
    }
    // Avant l'action par défaut : le navigateur ouvre ce `href`-là.
    e.currentTarget.href = lienMaintenant(chemin)
  }

  return (
    <div className="pied-retour">
      <a className="lien-retour" href={href} target="_blank" rel="noopener noreferrer" onClick={toucher}>
        <span className="lien-retour-titre">
          Envoyer un{' '}
          <span className="lien-retour-fin">
            retour
            <Icone nom="externe" petite />
          </span>
        </span>{' '}
        {connecte ? (
          <span className="petit">
            S'ouvre sur GitHub<span className="sr"> dans une autre fenêtre</span>
          </span>
        ) : (
          <span className="petit">Pas de connexion pour l'instant</span>
        )}
      </a>
    </div>
  )
}
