import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { dureeToast } from './toast'
import { typo } from './texte'

/** `duree` (ms) : impose une durée (avertissement doux de la science, 8 s, Design D9.7). */
type Afficher = (message: string, options?: { duree?: number }) => void

const Contexte = createContext<Afficher>(() => {})

/** Toast en haut de l'écran, `role="status"`, non interactif (Design D4). */
export function FournisseurToast({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState('')
  const [visible, setVisible] = useState(false)
  const minuterie = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  const afficher = useCallback<Afficher>((m, options) => {
    clearTimeout(minuterie.current)
    setMessage(m)
    setVisible(true)
    minuterie.current = setTimeout(() => setVisible(false), options?.duree ?? dureeToast(m))
  }, [])

  useEffect(() => () => clearTimeout(minuterie.current), [])

  return (
    <Contexte.Provider value={afficher}>
      {children}
      <div className={visible ? 'toast visible' : 'toast'} role="status" aria-live="polite">
        {visible ? typo(message) : ''}
      </div>
    </Contexte.Provider>
  )
}

export const useToast = (): Afficher => useContext(Contexte)
