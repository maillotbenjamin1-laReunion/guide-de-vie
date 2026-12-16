import { useEffect, useState } from 'react'

/** Rien pendant 300 ms (les données sont locales), puis « Chargement… » (Design D5). */
export function Chargement() {
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    const t = setTimeout(() => setVisible(true), 300)
    return () => clearTimeout(t)
  }, [])
  return (
    <div className="plein-ecran centre" aria-busy="true">
      {visible && <p className="doux" role="status">Chargement…</p>}
    </div>
  )
}
