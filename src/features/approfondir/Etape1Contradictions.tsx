import { useId, useState } from 'react'
import type { SessionApprofondir } from '../../db/types'
import { construirePromptContradictions, examineesCodees, type ContexteContradictions } from '../../domain/approfondir/contradictions'
import { FIL_VERT_MAX } from '../../domain/approfondir/prompt'
import { Icone } from '../../ui/Icone'
import { typo } from '../../ui/texte'
import { BoutonCopier, JaiLaReponse, Services } from './Copier'
import { MOINS_DE_DEUX_REPONSES, texteDejaExaminees1 } from './textes'

interface Props {
  ctx: ContexteContradictions
  examinees: ReadonlySet<string>
  maj: (f: (s: SessionApprofondir) => SessionApprofondir) => void
}

/**
 * Étape 1/3 de « Chercher avec l'IA » (F6, CA-107, CA-108 ; Design DF5) : mode d'emploi, « Ce qui part » (tout le fil
 * vert, jamais « Ma situation »), paires déjà examinées, texte exact, puis Copier / Ouvrir / J'ai la réponse. Ni options
 * ni interrupteur. Fil vert de moins de 2 réponses : la note à la place du contenu de la carte, « Copier » désactivé,
 * services et « J'ai la réponse » masqués.
 */
export function Etape1Contradictions({ ctx, examinees, maj }: Props) {
  const id = useId()
  const [voir, setVoir] = useState(false)
  const assez = ctx.filVert.length >= 2
  const prompt = construirePromptContradictions(ctx, examinees)
  const deja = examineesCodees(ctx, examinees).length
  const garderCopie = (s: SessionApprofondir): SessionApprofondir => ({ ...s, texteCopie: prompt, references: ctx.references })
  const allerEtape2 = () => maj((s) => ({ ...garderCopie(s), etape: 2 }))
  return (
    <>
      <div className="note">
        <p>Une IA va relire tout ton fil vert et te proposer des paires de réponses qui ne peuvent pas être vraies en même temps.</p>
        <ol className="liste-etapes">
          <li>Copie le texte.</li>
          <li>Colle-le dans claude.ai ou ChatGPT.</li>
          <li>Rapporte sa réponse ici et trie les paires une par une.</li>
        </ol>
      </div>
      <h1 className="titre-page" id="titre-ecran" tabIndex={-1}>
        Chercher des contradictions
      </h1>
      <div className="carte carte-pad carte-part">
        <p className="etiquette">Ce qui part</p>
        {assez ? (
          <>
            <p>
              {typo(
                `Tout ton fil vert (${ctx.total} réponses) part chez le service d'IA choisi : chaque question et sa réponse n°1. « Ma situation » n'est jamais envoyée.`,
              )}
            </p>
            {ctx.filVertCoupe > 0 && (
              <p>
                <strong>{typo(`Ton fil vert a ${ctx.total} réponses : seules les ${FIL_VERT_MAX} premières sont envoyées.`)}</strong>
              </p>
            )}
            {deja > 0 && <p className="petit doux">{texteDejaExaminees1(deja)}</p>}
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
          </>
        ) : (
          <p className="note" id={`${id}-moins`}>
            {MOINS_DE_DEUX_REPONSES}
          </p>
        )}
      </div>
      <div>
        <BoutonCopier texte={prompt} desactive={assez ? undefined : `${id}-moins`} onCopie={() => maj(garderCopie)} />
      </div>
      {assez && (
        <>
          <Services onOuvrir={allerEtape2} />
          <p className="petit doux">
            {typo('Les services gratuits peuvent utiliser les conversations pour s’entraîner : vérifie dans leurs réglages.')}
          </p>
          <JaiLaReponse onClick={allerEtape2} />
        </>
      )}
    </>
  )
}
