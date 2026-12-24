import { useEffect, useId, useRef, useState } from 'react'
import { URL_CHATGPT, URL_CLAUDE } from '../../domain/approfondir/prompt'
import { useToast } from '../../ui/Toast'
import { copier } from './pressePapiers'

/**
 * « Copier le texte » (CA-41) : copie dans le geste (exigé par iOS), « Copié ✓ — copier à nouveau » ensuite, copie
 * manuelle (texte sélectionné) si le presse-papiers est refusé. Partagé par l'étape 1 d'Approfondir et celle de
 * « Chercher avec l'IA » (F6). `cle` : si elle change après une copie, le bouton repasse à « Copier le texte » (F5,
 * DP4 : situation modifiée). `desactive` : id du texte qui explique pourquoi (règle D5), bouton désactivé.
 */
export function BoutonCopier({
  texte,
  cle = '',
  desactive,
  onCopie,
}: {
  texte: string
  cle?: string
  desactive?: string
  onCopie: () => void
}) {
  const id = useId()
  const toast = useToast()
  const [copie, setCopie] = useState<'non' | 'ok' | 'manuel'>('non')
  const [copiee, setCopiee] = useState('')
  const manuel = useRef<HTMLTextAreaElement>(null)

  // Copie refusée : le texte est affiché et sélectionné pour une copie à la main.
  useEffect(() => {
    if (copie !== 'manuel' || !manuel.current) return
    manuel.current.focus()
    manuel.current.select()
  }, [copie])

  function copierTexte() {
    // Appelé directement dans le geste (exigé par iOS) ; la session est mise à jour ensuite.
    const fait = copier(texte)
    onCopie()
    void fait.then((ok) => {
      setCopie(ok ? 'ok' : 'manuel')
      setCopiee(cle)
      if (ok) toast('Copié ✓')
    })
  }

  return (
    <>
      <button type="button" className="btn btn-principal btn-plein" disabled={!!desactive} aria-describedby={desactive} onClick={copierTexte}>
        {copie === 'ok' && copiee === cle ? 'Copié ✓ — copier à nouveau' : 'Copier le texte'}
      </button>
      {copie === 'manuel' && (
        <div className="copie-manuelle">
          <p className="petit" role="alert">
            Copie automatique impossible ici. Le texte est sélectionné ci-dessous : touche « Copier » dans la bulle (ou appui
            long, « Tout sélectionner », puis « Copier »).
          </p>
          <label className="sr" htmlFor={`${id}-manuel`}>
            Texte à copier
          </label>
          <textarea id={`${id}-manuel`} ref={manuel} className="champ" rows={6} readOnly value={texte} />
        </div>
      )}
    </>
  )
}

/** « Puis colle-le dans : » + « Ouvrir claude.ai » / « Ouvrir ChatGPT » (passent à l'étape 2) + ligne hors ligne. */
export function Services({ onOuvrir }: { onOuvrir: () => void }) {
  return (
    <div>
      <p>Puis colle-le dans :</p>
      <div className="rangee-btn rangee-services">
        <a className="btn" href={URL_CLAUDE} target="_blank" rel="noopener noreferrer" onClick={onOuvrir}>
          Ouvrir claude.ai
        </a>
        <a className="btn" href={URL_CHATGPT} target="_blank" rel="noopener noreferrer" onClick={onOuvrir}>
          Ouvrir ChatGPT
        </a>
      </div>
      {typeof navigator !== 'undefined' && navigator.onLine === false && (
        <p className="petit doux">Pas de connexion : tu pourras ouvrir le site plus tard, ton texte reste copié.</p>
      )}
    </div>
  )
}

/** « J'ai la réponse de l'IA → étape 2 ». */
export function JaiLaReponse({ onClick }: { onClick: () => void }) {
  return (
    <div>
      <button type="button" className="btn btn-plein" onClick={onClick}>
        J’ai la réponse de l’IA → étape 2
      </button>
      <p className="petit doux">En revenant de Safari, tu retombes directement à l’étape 2.</p>
    </div>
  )
}
