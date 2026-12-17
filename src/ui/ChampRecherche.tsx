import type { Ref } from 'react'
import { Icone } from './Icone'

interface Props {
  id: string
  /** Libellé lu par VoiceOver (masqué à l'écran : l'icône loupe et l'exemple suffisent à l'œil). */
  label: string
  valeur: string
  onChange: (v: string) => void
  exemple?: string
  champRef?: Ref<HTMLInputElement>
  /** Reçoit le focus à l'ouverture d'une feuille (`data-focus`). */
  focus?: boolean
}

/**
 * Champ de recherche (maquette `.champ-recherche`) : loupe, champ ≥ 16 px (pas de zoom iOS),
 * sans correction automatique, bouton « Effacer la recherche » (44 px) quand il y a du texte.
 */
export function ChampRecherche({ id, label, valeur, onChange, exemple, champRef, focus }: Props) {
  return (
    <div className="champ-recherche">
      <Icone nom="chercher" petite />
      <label htmlFor={id} className="sr">
        {label}
      </label>
      <input
        id={id}
        ref={champRef}
        type="search"
        lang="fr"
        value={valeur}
        placeholder={exemple}
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        spellCheck={false}
        enterKeyHint="search"
        data-focus={focus || undefined}
        onChange={(e) => onChange(e.target.value)}
      />
      {valeur && (
        <button
          type="button"
          className="btn-icone"
          aria-label="Effacer la recherche"
          onClick={(e) => {
            onChange('')
            ;(e.currentTarget.previousElementSibling as HTMLInputElement | null)?.focus()
          }}
        >
          <Icone nom="croix" petite />
        </button>
      )}
    </div>
  )
}
