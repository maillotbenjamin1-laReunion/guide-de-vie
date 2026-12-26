import { useEffect, useId, useRef, type ReactNode } from 'react'
import type { Proposition } from '../../db/types'
import { empechement } from '../../domain/approfondir/propositions'
import { useDonnees } from '../../ui/Donnees'

/**
 * Gabarit commun : entête (étiquette de type colorée `prop-<type>` + « k sur n »), « existe déjà », corps, empêchement,
 * Rejeter / Accepter. L'étiquette est le premier texte de la carte : VoiceOver la lit avant le contenu (CA-115).
 */
export function Gabarit({
  p,
  k,
  n,
  titre,
  focus,
  libelleAccepter = 'Accepter',
  existe = 'existe déjà',
  departId,
  onDecider,
  children,
}: {
  p: Proposition
  k: number
  n: number
  titre: string
  focus: boolean
  libelleAccepter?: string
  /** Libellé de « existe déjà » (F5 : « existe déjà : c'est la question de départ »). */
  existe?: string
  /** F5 : question de départ des versions plus précises (empêchement si elle a disparu). */
  departId?: string
  onDecider: (d: Proposition['decision']) => void
  children: ReactNode
}) {
  const etat = useDonnees()
  const id = useId()
  const accepter = useRef<HTMLButtonElement>(null)
  const rejeter = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (focus) accepter.current?.focus()
  }, [focus])
  const empeche = empechement(p, etat, departId)
  // Contradiction déjà marquée : l'accepter ne ferait rien, un seul bouton « Rejeter » (Design, phase 2).
  const seulRejeter = p.existeDeja && p.type === 'contradiction'
  useEffect(() => {
    if (focus && seulRejeter) rejeter.current?.focus()
  }, [focus, seulRejeter])
  return (
    <li className={`carte prop prop-${p.type}`}>
      <p className="prop-entete">
        <span className="prop-type">{titre}</span>
        <span>
          {k} sur {n}
        </span>
      </p>
      {p.existeDeja && (
        <p>
          <span className="tag petit doux">{existe}</span>
        </p>
      )}
      {children}
      {empeche && !seulRejeter && (
        <p className="petit prop-empeche" id={`${id}-e`}>
          {empeche}
        </p>
      )}
      <div className="rangee-btn prop-actions">
        <button
          ref={rejeter}
          type="button"
          className={p.existeDeja ? 'btn btn-principal' : 'btn'}
          onClick={() => onDecider('rejetee')}
        >
          Rejeter
        </button>
        {!seulRejeter && (
        <button
          ref={accepter}
          type="button"
          className={p.existeDeja ? 'btn' : 'btn btn-principal'}
          disabled={!!empeche}
          aria-describedby={empeche ? `${id}-e` : undefined}
          onClick={() => onDecider('acceptee')}
        >
          {libelleAccepter}
        </button>
        )}
      </div>
    </li>
  )
}
