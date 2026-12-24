import { useId, useRef } from 'react'
import type { SessionApprofondir } from '../../db/types'
import { COLLE_MAX } from '../../domain/approfondir/analyse'
import { Icone } from '../../ui/Icone'
import { useToast } from '../../ui/Toast'
import { coller } from './pressePapiers'

export type ErreurAnalyse = 'vide' | 'format' | 'prompt'

const MESSAGES: Record<ErreurAnalyse, string> = {
  vide: 'Colle d’abord la réponse de l’IA.',
  format: 'Je n’ai pas reconnu le format. Vérifie que tu as copié toute la réponse, depuis « ### QUESTIONS » (ou le premier titre).',
  prompt: 'C’est le texte de l’appli qui a été collé, pas la réponse de l’IA. Colle ce que l’IA a répondu.',
}

interface Props {
  session: SessionApprofondir
  maj: (f: (s: SessionApprofondir) => SessionApprofondir) => void
  erreur: ErreurAnalyse | null
  onAnalyser: () => void
  onEtape: (e: 1 | 3) => void
  effacerErreur: () => void
  /** F6 (CA-109) : « Chercher avec l'IA » : le message d'échec cite « ### CONTRADICTIONS ». */
  recherche?: boolean
}

/**
 * Étape 2/3 « Coller » (CA-43 ; maquette l. 926-934, schéma 5b) : bouton « Coller » (bulle d'iOS) ou appui long dans
 * le champ, « Analyser » sur l'appareil. Texte non reconnu : message clair, le texte reste, « Recopier le texte (1/3) ».
 * Le texte collé est gardé dans la session à chaque frappe (CA-42).
 */
export function Etape2({ session, maj, erreur, onAnalyser, onEtape, effacerErreur, recherche = false }: Props) {
  const id = useId()
  const toast = useToast()
  const champ = useRef<HTMLTextAreaElement>(null)
  const changer = (texte: string) => {
    effacerErreur()
    maj((s) => ({ ...s, texteColle: texte.slice(0, COLLE_MAX) }))
  }

  async function collerTexte() {
    const t = await coller()
    if (t === null) {
      toast('Appui long dans le champ → Coller')
      champ.current?.focus()
      return
    }
    changer(t)
  }

  const cartes = session.propositions.length
  return (
    <>
      <div>
        <h1 className="titre-page" id="titre-ecran" tabIndex={-1}>
          Colle la réponse de l’IA
        </h1>
        <p className="doux">Dans claude.ai ou ChatGPT, touche « Copier » sous sa réponse, puis reviens ici.</p>
      </div>
      <button type="button" className="btn btn-plein" onClick={() => void collerTexte()}>
        Coller depuis le presse-papiers
      </button>
      <div>
        <label className="lab" htmlFor={`${id}-colle`}>
          Réponse de l’IA
        </label>
        <textarea
          id={`${id}-colle`}
          ref={champ}
          className="champ champ-colle"
          rows={9}
          lang="fr"
          maxLength={COLLE_MAX}
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          placeholder={recherche ? '### CONTRADICTIONS\n- …' : '### QUESTIONS\n- …'}
          value={session.texteColle}
          aria-invalid={!!erreur}
          aria-describedby={erreur ? `${id}-erreur` : `${id}-aide`}
          onChange={(e) => changer(e.target.value)}
        />
        <p className="petit doux aide-champ" id={`${id}-aide`}>
          Ou appui long dans le champ → « Coller ».
        </p>
      </div>
      {erreur && (
        <div className="alerte alerte-colle" role="alert" id={`${id}-erreur`}>
          <Icone nom="alerte" />
          <p>{recherche && erreur === 'format' ? MESSAGES.format.replace('### QUESTIONS » (ou le premier titre)', '### CONTRADICTIONS »') : MESSAGES[erreur]}</p>
          {erreur !== 'vide' && (
            <button type="button" className="btn" onClick={() => onEtape(1)}>
              Recopier le texte (1/3)
            </button>
          )}
        </div>
      )}
      <button type="button" className="btn btn-principal btn-plein" onClick={onAnalyser}>
        Analyser
      </button>
      <p className="petit doux">L’analyse se fait sur le téléphone, rien n’est envoyé.</p>
      {cartes > 0 && (
        <button type="button" className="btn btn-plein" onClick={() => onEtape(3)}>
          Revenir aux propositions ({cartes})
        </button>
      )}
      <button type="button" className="btn-texte" onClick={() => onEtape(1)}>
        Recommencer à l’étape 1
      </button>
    </>
  )
}
