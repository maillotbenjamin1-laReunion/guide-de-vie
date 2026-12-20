import { useEffect, useId, useRef, useState } from 'react'
import type { SessionApprofondir } from '../../db/types'
import {
  aucuneOption,
  construirePrompt,
  optionsEffectives,
  PRE_REMPLISSAGE_MAX,
  raisonIndisponible,
  URL_CHATGPT,
  urlClaude,
  type CleOption,
  type ContexteApprofondir,
} from '../../domain/approfondir/prompt'
import { Icone } from '../../ui/Icone'
import { useToast } from '../../ui/Toast'
import { copier } from './pressePapiers'

interface Props {
  session: SessionApprofondir
  ctx: ContexteApprofondir
  sujet: string
  maj: (f: (s: SessionApprofondir) => SessionApprofondir) => void
}

/**
 * Étape 1/3 « Copier » (CA-40, CA-41 ; maquette l. 909-925, schéma 5a) : ce que je veux (tout coché), « Inclure mon
 * fil vert » (désactivé par défaut), le texte exact qui sera copié, « Copier le texte », « Ouvrir claude.ai / ChatGPT »
 * et la note sur la vie privée. Ouvrir un service (ou « J'ai la réponse ») passe la session à l'étape 2 : en revenant
 * de Safari, même si iOS a fermé l'appli, on retombe à l'étape 2.
 */
export function Etape1({ session, ctx, sujet, maj }: Props) {
  const id = useId()
  const toast = useToast()
  const [voir, setVoir] = useState(false)
  const [copie, setCopie] = useState<'non' | 'ok' | 'manuel'>('non')
  const manuel = useRef<HTMLTextAreaElement>(null)
  const { options, inclureFilVert } = session
  const effectives = optionsEffectives(ctx, options, inclureFilVert)
  const rien = aucuneOption(effectives)
  const prompt = construirePrompt(ctx, options, inclureFilVert)
  const preRempli = prompt.length <= PRE_REMPLISSAGE_MAX

  // Copie refusée : le texte est affiché et sélectionné pour une copie à la main.
  useEffect(() => {
    if (copie !== 'manuel' || !manuel.current) return
    manuel.current.focus()
    manuel.current.select()
  }, [copie])

  /** Le texte copié et ses références (numéros, codes F1…) sont gardés : l'analyse s'en servira. */
  const garderCopie = (s: SessionApprofondir): SessionApprofondir => ({ ...s, texteCopie: prompt, references: ctx.references })

  function copierTexte() {
    // Appelé directement dans le geste (exigé par iOS) ; la session est mise à jour ensuite.
    const fait = copier(prompt)
    maj(garderCopie)
    void fait.then((ok) => {
      setCopie(ok ? 'ok' : 'manuel')
      if (ok) toast('Copié ✓')
    })
  }

  const allerEtape2 = () => maj((s) => ({ ...garderCopie(s), etape: 2 }))

  const option = (cle: CleOption, libelle: string) => {
    const raison = raisonIndisponible(ctx, cle, inclureFilVert)
    return (
      <div key={cle}>
        <label className="case">
          <input
            type="checkbox"
            checked={effectives[cle]}
            disabled={!!raison}
            aria-describedby={raison ? `${id}-${cle}` : undefined}
            onChange={(e) => {
              const v = e.target.checked
              maj((s) => ({ ...s, options: { ...s.options, [cle]: v } }))
            }}
          />
          <span>{libelle}</span>
        </label>
        {raison && (
          <p className="petit doux aide-case" id={`${id}-${cle}`}>
            {raison}
          </p>
        )}
      </div>
    )
  }

  const surReponse = ctx.cible.type === 'reponse'
  return (
    <>
      <div>
        <p className="doux">Sur :</p>
        <h1 className="titre-page texte-libre" id="titre-ecran" tabIndex={-1}>
          « {sujet} »
        </h1>
        {surReponse && <p className="petit doux texte-libre">Réponse à : {ctx.question}</p>}
      </div>
      <fieldset>
        <legend>Je veux :</legend>
        {option('questions', 'des questions que je ne me suis pas posées')}
        {option('reponses', 'd’autres réponses possibles')}
        {option('objections', surReponse ? 'des objections à cette réponse' : 'des objections à ma réponse n°1')}
        {option('contradictions', 'les contradictions avec mon fil vert')}
        {option('science', surReponse ? 'ce qu’en dit la science sur cette réponse' : 'ce qu’en dit la science sur mes réponses')}
      </fieldset>
      <label className="case interrupteur carte carte-pad">
        <span>
          <strong>Inclure mon fil vert</strong> (titres seulement)
          <br />
          <span className="petit doux">
            Utile pour repérer les contradictions. Désactivé par défaut : moins d’informations partent chez le service d’IA.
          </span>
        </span>
        <input
          type="checkbox"
          role="switch"
          checked={inclureFilVert}
          onChange={(e) => {
            const v = e.target.checked
            maj((s) => ({ ...s, inclureFilVert: v }))
          }}
        />
      </label>
      <div>
        <button type="button" className="btn-deplier" aria-expanded={voir} aria-controls={voir ? `${id}-texte` : undefined} onClick={() => setVoir((v) => !v)}>
          <Icone nom={voir ? 'bas' : 'droite'} petite /> Voir le texte qui sera copié
        </button>
        {voir && (
          <pre className="prompt" id={`${id}-texte`}>
            {prompt}
          </pre>
        )}
      </div>
      <div>
        <button
          type="button"
          className="btn btn-principal btn-plein"
          disabled={rien}
          aria-describedby={rien ? `${id}-rien` : undefined}
          onClick={copierTexte}
        >
          {copie === 'ok' ? 'Copié ✓ — copier à nouveau' : 'Copier le texte'}
        </button>
        {rien && (
          <p className="petit doux" id={`${id}-rien`}>
            Coche au moins une chose à demander.
          </p>
        )}
        {copie === 'manuel' && (
          <div className="copie-manuelle">
            <p className="petit" role="alert">
              Copie automatique impossible ici. Le texte est sélectionné ci-dessous : touche « Copier » dans la bulle (ou appui
              long, « Tout sélectionner », puis « Copier »).
            </p>
            <label className="sr" htmlFor={`${id}-manuel`}>
              Texte à copier
            </label>
            <textarea id={`${id}-manuel`} ref={manuel} className="champ" rows={6} readOnly value={prompt} />
          </div>
        )}
      </div>
      <div>
        <p>Puis colle-le dans :</p>
        <div className="rangee-btn rangee-services">
          <a className="btn" href={urlClaude(prompt)} target="_blank" rel="noopener noreferrer" onClick={allerEtape2}>
            Ouvrir claude.ai
          </a>
          <a className="btn" href={URL_CHATGPT} target="_blank" rel="noopener noreferrer" onClick={allerEtape2}>
            Ouvrir ChatGPT
          </a>
        </div>
        {preRempli && <p className="petit doux">claude.ai peut déjà afficher le texte dans son champ ; sinon, colle-le.</p>}
        {typeof navigator !== 'undefined' && navigator.onLine === false && (
          <p className="petit doux">Pas de connexion : tu pourras ouvrir le site plus tard, ton texte reste copié.</p>
        )}
      </div>
      <p className="note">
        Ce texte part chez le service que tu choisis : la question et tes réponses{inclureFilVert ? ', et les titres de ton fil vert' : ''}.
        Les services gratuits peuvent utiliser les conversations pour s’entraîner : vérifie dans leurs réglages.
      </p>
      <div>
        <button type="button" className="btn btn-plein" onClick={allerEtape2}>
          J’ai la réponse de l’IA → étape 2
        </button>
        <p className="petit doux">En revenant de Safari, tu retombes directement à l’étape 2.</p>
      </div>
    </>
  )
}
