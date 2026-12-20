import { useId, useRef, useState } from 'react'
import { ecrire } from '../../db/ecrire'
import type { Idee } from '../../db/types'
import { modifierIdee, nettoyerTexte } from '../../domain/actions'
import { useDonnees } from '../../ui/Donnees'
import { Feuille } from '../../ui/Feuille'
import { useToast } from '../../ui/Toast'

/** Feuille « Modifier l'idée » (Design D4 « Formulaire »). */
export function FormulaireIdee({ idee, onFermer }: { idee: Idee; onFermer: () => void }) {
  const etat = useDonnees()
  const toast = useToast()
  const [texte, setTexte] = useState(idee.texte)
  const [vide, setVide] = useState(false)
  const [echec, setEchec] = useState(false)
  const champ = useRef<HTMLTextAreaElement>(null)
  const enCours = useRef(false)
  const id = useId()

  async function enregistrer() {
    if (enCours.current) return
    if (!nettoyerTexte(texte)) {
      setVide(true)
      champ.current?.focus()
      return
    }
    enCours.current = true
    try {
      await ecrire(modifierIdee(etat, idee.id, texte))
      onFermer()
      toast('Idée modifiée')
    } catch {
      // Verrou gardé après un succès : la feuille se ferme, un 2e tap avant le nouvel affichage ne doit rien refaire.
      enCours.current = false
      setEchec(true)
    }
  }

  const decrit = [vide && `${id}-vide`, echec && `${id}-echec`].filter(Boolean).join(' ') || undefined

  return (
    <Feuille titre="Modifier l'idée" onFermer={onFermer} bloquante={texte !== idee.texte}>
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          void enregistrer()
        }}
      >
        <div>
          <label className="lab" htmlFor={`${id}-champ`}>
            Idée
          </label>
          <textarea
            id={`${id}-champ`}
            ref={champ}
            className="champ"
            rows={3}
            lang="fr"
            data-focus
            value={texte}
            aria-invalid={vide}
            aria-describedby={decrit}
            onChange={(e) => {
              setTexte(e.target.value)
              if (vide) setVide(false)
            }}
          />
          {vide && (
            <p className="erreur-champ" id={`${id}-vide`}>
              À remplir.
            </p>
          )}
          {echec && (
            <p className="erreur-champ" id={`${id}-echec`} role="alert">
              Pas enregistré. Réessaie.
            </p>
          )}
        </div>
        <div className="rangee-btn">
          <button type="button" className="btn" onClick={onFermer}>
            Annuler
          </button>
          <button type="submit" className="btn btn-principal">
            Enregistrer
          </button>
        </div>
      </form>
    </Feuille>
  )
}
