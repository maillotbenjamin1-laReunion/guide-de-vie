/** Icônes SVG décoratives, reprises de la maquette (l. 277-292). */
const CHEMINS = {
  retour: <path d="M15 5l-7 7 7 7" />,
  droite: <path d="M9 5l7 7-7 7" />,
  bas: <path d="M5 9l7 7 7-7" />,
  haut: <path d="M12 19V5M5 12l7-7 7 7" />,
  descendre: <path d="M12 5v14M5 12l7 7 7-7" />,
  alerte: (
    <>
      <path d="M12 3L2 21h20L12 3z" />
      <path d="M12 10v5M12 18v.01" />
    </>
  ),
  accueil: (
    <>
      <path d="M3 11l9-7 9 7" />
      <path d="M5 10v10h14V10" />
    </>
  ),
  filvert: (
    <>
      <circle cx="6" cy="5" r="2" />
      <circle cx="18" cy="12" r="2" />
      <circle cx="6" cy="19" r="2" />
      <path d="M6 7v10M6 12h10" />
    </>
  ),
  astuces: (
    <>
      <path d="M9 18h6M10 21h4" />
      <path d="M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z" />
    </>
  ),
  chercher: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="M20 20l-4-4" />
    </>
  ),
  sauvegarde: (
    <>
      <path d="M12 3v12M7 10l5 5 5-5" />
      <path d="M4 17v3h16v-3" />
    </>
  ),
  partage: <path d="M7 8l-4 4 4 4M17 8l4 4-4 4M3 12h18" />,
  actualiser: (
    <>
      <path d="M20 12a8 8 0 1 1-2.3-5.6" />
      <path d="M20 4v5h-5" />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  croix: <path d="M6 6l12 12M18 6L6 18" />,
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5M12 8h.01" />
    </>
  ),
  /** Lien qui s'ouvre ailleurs (« Envoyer un retour ») : flèche qui sort d'un carré. */
  externe: (
    <>
      <path d="M14 4h6v6M20 4l-9 9" />
      <path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
    </>
  ),
} as const

export type NomIcone = keyof typeof CHEMINS

export function Icone({ nom, petite = false }: { nom: NomIcone; petite?: boolean }) {
  return (
    <svg className={petite ? 'ico ico-s' : 'ico'} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      {CHEMINS[nom]}
    </svg>
  )
}
