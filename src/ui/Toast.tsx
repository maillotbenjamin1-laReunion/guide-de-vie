import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { dureeToast } from './toast'

type Afficher = (message: string) => void

const Contexte = createContext<Afficher>(() => {})

/** Toast en haut de l'écran, `role="status"`, non interactif (Design D4). */
export function FournisseurToast({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState('')
  const [visible, setVisible] = useState(false)
  const minuterie = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  const afficher = useCallback<Afficher>((m) => {
    clearTimeout(minuterie.current)
    setMessage(m)
    setVisible(true)
    minuterie.current = setTimeout(() => setVisible(false), dureeToast(m))
  }, [])

  useEffect(() => () => clearTimeout(minuterie.current), [])

  return (
    <Contexte.Provider value={afficher}>
      {children}
      <div className={visible ? 'toast visible' : 'toast'} role="status" aria-live="polite">
        {visible ? message : ''}
      </div>
    </Contexte.Provider>
  )
}

export const useToast = (): Afficher => useContext(Contexte)
