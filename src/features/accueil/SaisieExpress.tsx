import { useEffect, useId, useRef, useState } from 'react'
import { ecrire } from '../../db/ecrire'
import { ajouterIdee, nettoyerTexte } from '../../domain/actions'
import { useDonnees } from '../../ui/Donnees'
import { useToast } from '../../ui/Toast'
import { brouillon } from './brouillon'

/**
 * Saisie express (CA-1, CA-2, Design D4) : champ natif `lang="fr"` (dictée iOS),
 * Entrée = ajouter, Maj+Entrée = retour à la ligne. Pas d'autofocus.
 * Le texte en cours est gardé dans `sessionStorage` : il survit au rechargement
 * (« Mettre à jour », rechargement de secours, Réessayer).
 */
export function SaisieExpress() {
  const etat = useDonnees()
  const toast = useToast()
  const [texte, setTexte] = useState(brouillon.lire)
  /** Dernière valeur du champ, à jour même pendant un `await` (la dictée iOS peut continuer à écrire). */
  const texteCourant = useRef(texte)
  const [echec, setEchec] = useState(false)
  const champ = useRef<HTMLTextAreaElement>(null)
  const enCours = useRef(false)
  // Verrou relâché seulement après l'affichage qui suit l'envoi (champ vidé) : un 2e tap traité avant ce rendu
  // lirait encore l'ancien texte et ajouterait la même idée deux fois.
  const [envois, setEnvois] = useState(0)
  useEffect(() => {
    enCours.current = false
  }, [envois])
  const id = useId()

  useEffect(() => brouillon.ecrire(texte), [texte])

  async function envoyer() {
    if (enCours.current) return
    if (!nettoyerTexte(texte)) {
      toast("Écris d'abord une idée")
      champ.current?.focus()
      return
    }
    enCours.current = true
    const envoye = texte
    try {
      await ecrire(ajouterIdee(etat, envoye))
      // Vidé seulement si rien n'a été ajouté au champ entre-temps (sinon la suite serait perdue).
      if (texteCourant.current === envoye) {
        texteCourant.current = ''
        // Effacé tout de suite, sans attendre l'effet (exécuté plus tard) : un rechargement juste après
        // l'enregistrement ne doit pas faire revenir l'idée déjà ajoutée.
        brouillon.ecrire('')
        setTexte('')
      }
      setEchec(false)
      setEnvois((n) => n + 1)
      toast('Ajoutée dans « Idées à trier »')
    } catch {
      // Le texte est conservé pour réessayer.
      enCours.current = false
      setEchec(true)
    } finally {
      champ.current?.focus()
    }
  }

  return (
    <form
      className="saisie"
      onSubmit={(e) => {
        e.preventDefault()
        void envoyer()
      }}
    >
      <label htmlFor={`${id}-champ`} className="sr">
        Noter une idée ou une question
      </label>
      <textarea
        id={`${id}-champ`}
        ref={champ}
        rows={2}
        lang="fr"
        enterKeyHint="done"
        placeholder="Une idée, une question…"
        value={texte}
        aria-describedby={echec ? `${id}-aide ${id}-erreur` : `${id}-aide`}
        onChange={(e) => {
          texteCourant.current = e.target.value
          setTexte(e.target.value)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault()
            void envoyer()
          }
        }}
      />
      {echec && (
        <p className="erreur-champ" id={`${id}-erreur`} role="alert">
          Pas enregistré. Réessaie.
        </p>
      )}
      <div className="rangee">
        <span className="petit doux" id={`${id}-aide`}>
          Le micro du clavier marche aussi.
        </span>
        {/* mousedown sans effet : le champ garde le focus (et le clavier reste ouvert) pour enchaîner. */}
        <button type="submit" className="btn btn-principal" onMouseDown={(e) => e.preventDefault()}>
          Ajouter
        </button>
      </div>
    </form>
  )
}
