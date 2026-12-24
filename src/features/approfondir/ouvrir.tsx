import { useState, type ReactNode } from 'react'
import { enregistrerSession } from '../../db/ecrire'
import { lireSession } from '../../db/etat'
import type { SessionApprofondir } from '../../db/types'
import type { CibleSession } from '../../domain/approfondir/prompt'
import { aDuContenu, memeCible, modeDe, nouvelleSession, type ModeApprofondir } from '../../domain/approfondir/session'
import { useDonnees } from '../../ui/Donnees'
import { Feuille } from '../../ui/Feuille'
import { useNavigation } from '../../ui/Navigation'
import { couper, surUneLigne, guillemets } from '../../ui/texte'
import { useToast } from '../../ui/Toast'
import { CHEMIN_APPROFONDIR } from './reprise'
import { sujetDe } from './sujet'

interface Demande {
  cible: CibleSession
  mode: ModeApprofondir
  apresCreation: boolean
  autre: SessionApprofondir
}

/**
 * Ouvrir Approfondir (CA-40), le mode Préciser (F5, CA-98) ou « Chercher avec l'IA » (F6, CA-106 : cible
 * `CIBLE_FIL_VERT`, mode `'contradictions'`) : prépare la session puis ouvre l'écran. Dans le bundle
 * d'entrée ; n'importe rien du chunk d'Approfondir. Une session sur la même cible et dans le même mode est reprise telle
 * quelle ; sans contenu, toute autre session est remplacée (mode Préciser : option des versions précises cochée) ; avec
 * du contenu, une session sur une autre cible OU sur la même cible dans l'autre mode n'est jamais remplacée sans le
 * demander (« Reprendre celui-là » / « Le remplacer »). `apresCreation` : on vient
 * de créer la question (« … et préciser avec l'IA ») → « Ta question est bien ajoutée. » en tête de cette demande.
 * Rendre `feuille` dans le composant qui utilise le hook.
 */
export function useOuvrirApprofondir(): {
  ouvrir: (cible: CibleSession, mode?: ModeApprofondir, options?: { apresCreation?: boolean }) => void
  feuille: ReactNode
} {
  const etat = useDonnees()
  const { aller } = useNavigation()
  const toast = useToast()
  const [demande, setDemande] = useState<Demande | null>(null)

  async function commencer(cible: CibleSession, mode: ModeApprofondir, apresCreation: boolean, remplacer: boolean) {
    try {
      const s = await lireSession()
      const reprise = !!s && memeCible(s.cible, cible) && modeDe(s) === mode
      if (s && !reprise && aDuContenu(s) && !remplacer) return setDemande({ cible, mode, apresCreation, autre: s })
      if (!reprise) await enregistrerSession(nouvelleSession(cible, new Date().toISOString(), mode))
      setDemande(null)
      aller(CHEMIN_APPROFONDIR)
    } catch {
      toast('Impossible de préparer l’approfondissement. Réessaie.')
    }
  }

  const ouvrir = (cible: CibleSession, mode: ModeApprofondir = 'approfondir', options: { apresCreation?: boolean } = {}) =>
    void commencer(cible, mode, !!options.apresCreation, false)

  const feuille = demande && (
    <Feuille titre="Un approfondissement est en cours" centre onFermer={() => setDemande(null)}>
      <p className="texte-libre">
        {demande.apresCreation && 'Ta question est bien ajoutée. '}
        Sur {guillemets(couper(surUneLigne(sujetDe(etat, demande.autre.cible) ?? 'un élément qui n’existe plus'), 80))}, étape{' '}
        {demande.autre.etape} sur 3. Le remplacer perd le texte collé et les décisions.
      </p>
      <button type="button" className="btn btn-principal btn-plein" data-focus onClick={() => aller(CHEMIN_APPROFONDIR)}>
        Reprendre celui-là
      </button>
      <button type="button" className="btn btn-plein btn-danger" onClick={() => void commencer(demande.cible, demande.mode, demande.apresCreation, true)}>
        Le remplacer
      </button>
      <button type="button" className="btn-texte" onClick={() => setDemande(null)}>
        Annuler
      </button>
    </Feuille>
  )
  return { ouvrir, feuille }
}
