import { useEffect, useId, useRef, useState } from 'react'
import type { SessionApprofondir } from '../../db/types'
import {
  aucuneOption,
  construirePrompt,
  optionsEffectives,
  raisonIndisponible,
  URL_CHATGPT,
  URL_CLAUDE,
  type CleOption,
  type ContexteApprofondir,
} from '../../domain/approfondir/prompt'
import { Icone } from '../../ui/Icone'
import { useToast } from '../../ui/Toast'
import { copier } from './pressePapiers'
import { guillemets, surUneLigne } from '../../ui/texte'
import { FeuilleSituation } from '../question/FeuilleSituation'
import { modeDe } from '../../domain/approfondir/session'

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
  /**
   * Situation incluse dans le dernier texte copié : si elle change ensuite (modifiée, retirée, interrupteur), « Copié ✓ »
   * repasse à « Copier le texte » (DP4). Les options cochées après la copie gardent « Copié ✓ — copier à nouveau » (CA-41).
   */
  const [copiee, setCopiee] = useState('')
  const [feuilleSituation, setFeuilleSituation] = useState(false)
  const manuel = useRef<HTMLTextAreaElement>(null)
  const interrupteur = useRef<HTMLInputElement>(null)
  const aRendreLeFocus = useRef(false)
  const { options, inclureFilVert } = session
  // F5 (CA-88) : « Inclure ma situation » activé par défaut (absent de la session = activé).
  const inclureContexte = session.inclureContexte !== false
  const situation = inclureContexte && !!ctx.contexte
  const situationIncluse = situation ? ctx.contexte! : ''
  const effectives = optionsEffectives(ctx, options, inclureFilVert)
  const rien = aucuneOption(effectives)
  const prompt = construirePrompt(ctx, options, inclureFilVert, inclureContexte)

  // Retour de la feuille « Ma situation » : focus sur l'interrupteur (DP11), après le retour de focus de la feuille.
  useEffect(() => {
    if (!aRendreLeFocus.current || feuilleSituation) return
    aRendreLeFocus.current = false
    interrupteur.current?.focus({ preventScroll: true })
  })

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
      setCopiee(situationIncluse)
      if (ok) toast('Copié ✓')
    })
  }

  const allerEtape2 = () => maj((s) => ({ ...garderCopie(s), etape: 2 }))

  const option = (cle: CleOption, libelle: string, aide?: string) => {
    const raison = raisonIndisponible(ctx, cle, inclureFilVert)
    const decrit = raison ?? aide
    return (
      <div key={cle}>
        <label className="case">
          <input
            type="checkbox"
            checked={!!effectives[cle]}
            disabled={!!raison}
            aria-describedby={decrit ? `${id}-${cle}` : undefined}
            onChange={(e) => {
              const v = e.target.checked
              maj((s) => ({ ...s, options: { ...s.options, [cle]: v } }))
            }}
          />
          <span>{libelle}</span>
        </label>
        {decrit && (
          <p className="petit doux aide-case" id={`${id}-${cle}`}>
            {decrit}
          </p>
        )}
      </div>
    )
  }

  const surReponse = ctx.cible.type === 'reponse'
  return (
    <>
      {modeDe(session) === 'preciser' && (
        // F5 (DP4, I5) : mode d'emploi, pour qui arrive d'une feuille de création à un champ.
        <div className="note">
          <p>Une IA va te proposer des versions plus précises de ta question.</p>
          <ol className="liste-etapes">
            <li>Copie le texte.</li>
            <li>Colle-le dans claude.ai ou ChatGPT.</li>
            <li>Rapporte sa réponse ici et garde ce qui te parle.</li>
          </ol>
        </div>
      )}
      <div>
        <p className="doux">Sur :</p>
        <h1 className="titre-page texte-libre" id="titre-ecran" tabIndex={-1}>
          {guillemets(sujet)}
        </h1>
        {surReponse && <p className="petit doux texte-libre">Réponse à : {ctx.question}</p>}
      </div>
      {ctx.contexte && (
        // F5 (CA-88, DP4) : sous le sujet, car il dit ce qui part. Aperçu, note et « Modifier » hors du `<label>`.
        <div className="carte carte-situation">
          <label className="case interrupteur">
            <strong>Inclure ma situation</strong>
            <input
              ref={interrupteur}
              type="checkbox"
              role="switch"
              checked={inclureContexte}
              aria-describedby={`${id}-sit ${id}-sit-note`}
              onChange={(e) => {
                const v = e.target.checked
                maj((x) => ({ ...x, inclureContexte: v }))
              }}
            />
          </label>
          <div className="situation-corps">
            <p className="petit doux texte-libre apercu-2" id={`${id}-sit`}>
              {guillemets(surUneLigne(ctx.contexte))}
            </p>
            <p className="petit" id={`${id}-sit-note`}>
              {inclureContexte ? "Elle partira chez le service d'IA choisi, comme le reste du texte." : 'Elle reste sur ton appareil.'}
            </p>
            <button type="button" className="btn-texte petit" aria-haspopup="dialog" onClick={() => setFeuilleSituation(true)}>
              Modifier ma situation
            </button>
          </div>
        </div>
      )}
      {!ctx.contexte && effectives.precisions && (
        // F5 (CA-88) : sans situation, proposée seulement quand on demande des versions plus précises.
        <div>
          <button
            type="button"
            className="btn-texte petit"
            aria-haspopup="dialog"
            aria-describedby={`${id}-sit-aide`}
            onClick={() => {
              // Après l'enregistrement, la carte apparaît activée (DP4).
              if (!inclureContexte) maj((x) => ({ ...x, inclureContexte: true }))
              setFeuilleSituation(true)
            }}
          >
            <Icone nom="plus" petite /> Ajouter ma situation
          </button>
          <p className="petit doux" id={`${id}-sit-aide`}>
            Ta situation aide l’IA à proposer des versions qui te ressemblent.
          </p>
        </div>
      )}
      {feuilleSituation && (
        <FeuilleSituation
          questionId={ctx.questionId}
          onFermer={() => {
            aRendreLeFocus.current = true
            setFeuilleSituation(false)
          }}
        />
      )}
      <fieldset>
        <legend>Je veux :</legend>
        {!surReponse &&
          option(
            'precisions',
            'des versions plus précises de ma question',
            'Pour une question vague : 3 à 5 reformulations concrètes, tu gardes celles que tu veux.',
          )}
        {option('questions', 'des questions que je ne me suis pas posées')}
        {option('reponses', 'd’autres réponses possibles')}
        {option('objections', surReponse ? 'des objections à cette réponse' : 'des objections à ma réponse n°1')}
        {option('contradictions', 'les contradictions avec mon fil vert')}
        {/* Juste sous l'option contradictions, qu'il rend possible (Design, phase 2). */}
        <label className="case interrupteur carte carte-pad interrupteur-fil">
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
        {option('science', surReponse ? 'ce qu’en dit la science sur cette réponse' : 'ce qu’en dit la science sur mes réponses')}
      </fieldset>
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
          {copie === 'ok' && copiee === situationIncluse ? 'Copié ✓ — copier à nouveau' : 'Copier le texte'}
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
          <a className="btn" href={URL_CLAUDE} target="_blank" rel="noopener noreferrer" onClick={allerEtape2}>
            Ouvrir claude.ai
          </a>
          <a className="btn" href={URL_CHATGPT} target="_blank" rel="noopener noreferrer" onClick={allerEtape2}>
            Ouvrir ChatGPT
          </a>
        </div>
        {typeof navigator !== 'undefined' && navigator.onLine === false && (
          <p className="petit doux">Pas de connexion : tu pourras ouvrir le site plus tard, ton texte reste copié.</p>
        )}
      </div>
      <p className="note">
        Ce texte part chez le service que tu choisis : la question et tes réponses{situation ? ', ta situation' : ''}
        {inclureFilVert ? ', et les titres de ton fil vert' : ''}.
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
