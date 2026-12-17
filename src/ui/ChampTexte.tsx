import type { Ref } from 'react'

interface Props {
  id: string
  label: string
  valeur: string
  onChange: (v: string) => void
  /** Sinon « (facultatif) » après le libellé. */
  requis?: boolean
  lignes?: number
  /** Message d'erreur sous le champ (« À remplir. »), relié par `aria-describedby`. */
  erreur?: string
  aide?: string
  /** Reçoit le focus à l'ouverture de la feuille. */
  focus?: boolean
  champRef?: Ref<HTMLTextAreaElement>
  /** Exemple affiché dans le champ vide (jamais à la place du libellé). */
  exemple?: string
}

/** Champ de formulaire (Design D4 « Formulaire ») : libellé visible, aide, erreur à l'envoi. */
export function ChampTexte({
  id,
  label,
  valeur,
  onChange,
  requis = false,
  lignes = 3,
  erreur,
  aide,
  focus,
  champRef,
  exemple,
}: Props) {
  const decrit = [aide && `${id}-aide`, erreur && `${id}-erreur`].filter(Boolean).join(' ') || undefined
  return (
    <div>
      <label className="lab" htmlFor={id}>
        {label}
        {!requis && <span className="doux"> (facultatif)</span>}
      </label>
      <textarea
        id={id}
        ref={champRef}
        className="champ"
        rows={lignes}
        lang="fr"
        placeholder={exemple}
        data-focus={focus || undefined}
        value={valeur}
        aria-invalid={!!erreur}
        aria-describedby={decrit}
        onChange={(e) => onChange(e.target.value)}
      />
      {aide && (
        <p className="petit doux aide-champ" id={`${id}-aide`}>
          {aide}
        </p>
      )}
      {erreur && (
        <p className="erreur-champ" id={`${id}-erreur`}>
          {erreur}
        </p>
      )}
    </div>
  )
}
