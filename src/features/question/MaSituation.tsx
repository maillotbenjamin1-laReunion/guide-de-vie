import { useEffect, useId, useRef, useState } from 'react'
import { useDonnees } from '../../ui/Donnees'
import { Icone } from '../../ui/Icone'
import { typo } from '../../ui/texte'
import { FeuilleSituation } from './FeuilleSituation'
import { situationLongue } from './situation'

/**
 * Bloc « Ma situation » de l'écran Question (F5, CA-86, DP2) : juste sous le `h1`, avant les tags. Sans texte :
 * « + Ajouter ma situation ». Avec : étiquette, texte (retours à la ligne gardés), « Modifier » ; texte long replié sur
 * 3 lignes avec « Tout lire » / « Réduire », replié à chaque ouverture de l'écran. Au retour de la feuille, focus sur
 * « Modifier » (ou « + Ajouter ma situation » si elle a été retirée).
 */
export function MaSituation({ questionId }: { questionId: string }) {
  const etat = useDonnees()
  const texte = etat.questions.get(questionId)?.contexte ?? ''
  const [ouverte, setOuverte] = useState(false)
  const [deplie, setDeplie] = useState(false)
  const bouton = useRef<HTMLButtonElement>(null)
  const aRendreLeFocus = useRef(false)
  const id = useId()

  // Après la fermeture de la feuille : passe après son propre retour de focus (le bouton d'origine a pu changer).
  useEffect(() => {
    if (!aRendreLeFocus.current || ouverte) return
    aRendreLeFocus.current = false
    bouton.current?.focus({ preventScroll: true })
  })

  const feuille = ouverte && (
    <FeuilleSituation
      questionId={questionId}
      onFermer={() => {
        aRendreLeFocus.current = true
        setOuverte(false)
      }}
    />
  )

  const longue = situationLongue(texte)
  // La feuille garde sa place dans l'arbre quand le bloc passe de « + Ajouter » au texte (sinon elle serait remontée).
  return (
    <>
      {texte ? (
        // DOM : étiquette, texte, « Tout lire », « Modifier » (lu « Ma situation, <texte>, Modifier ma situation »,
        // DP11) ; la grille place « Modifier » en haut à droite (DP2).
        <div className="ma-situation">
          <span className="etiquette">Ma situation</span>
          <p id={`${id}-t`} className={longue && !deplie ? 'petit doux ms-texte ms-replie' : 'petit doux ms-texte'}>
            {typo(texte)}
          </p>
          {longue && (
            <button
              type="button"
              className="btn-texte petit ms-lire"
              aria-expanded={deplie}
              aria-controls={`${id}-t`}
              onClick={() => setDeplie((d) => !d)}
            >
              {deplie ? 'Réduire' : 'Tout lire'}
            </button>
          )}
          <button
            ref={bouton}
            type="button"
            className="btn-texte petit ms-modifier"
            aria-label="Modifier ma situation"
            aria-haspopup="dialog"
            onClick={() => setOuverte(true)}
          >
            Modifier
          </button>
        </div>
      ) : (
        <button
          ref={bouton}
          type="button"
          className="btn-texte petit btn-situation"
          aria-haspopup="dialog"
          onClick={() => setOuverte(true)}
        >
          <Icone nom="plus" petite /> Ajouter ma situation
        </button>
      )}
      {feuille}
    </>
  )
}
