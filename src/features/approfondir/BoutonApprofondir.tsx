import { useState } from 'react'
import { enregistrerSession } from '../../db/ecrire'
import { lireSession } from '../../db/etat'
import type { SessionApprofondir } from '../../db/types'
import type { Cible } from '../../domain/approfondir/prompt'
import { aDuContenu, memeCible, nouvelleSession } from '../../domain/approfondir/session'
import { useDonnees } from '../../ui/Donnees'
import { Feuille } from '../../ui/Feuille'
import { useNavigation } from '../../ui/Navigation'
import { couper, surUneLigne, guillemets } from '../../ui/texte'
import { useToast } from '../../ui/Toast'
import { CHEMIN_APPROFONDIR } from './reprise'
import { sujetDe } from './textes'

/**
 * « Approfondir » (en-tête de la vue question et de la vue réponse, CA-40) : prépare la session (étape 1, tout coché,
 * fil vert non inclus) et ouvre l'écran. Une session sur la même cible est reprise telle quelle ; une session en cours
 * sur une autre cible n'est jamais remplacée sans le demander.
 */
export function BoutonApprofondir({ cible }: { cible: Cible }) {
  const etat = useDonnees()
  const { aller } = useNavigation()
  const toast = useToast()
  const [autre, setAutre] = useState<SessionApprofondir | null>(null)

  async function commencer(remplacer: boolean) {
    try {
      const s = await lireSession()
      if (s && !memeCible(s.cible, cible) && aDuContenu(s) && !remplacer) return setAutre(s)
      if (!s || !memeCible(s.cible, cible)) await enregistrerSession(nouvelleSession(cible, new Date().toISOString()))
      setAutre(null)
      aller(CHEMIN_APPROFONDIR)
    } catch {
      toast('Impossible de préparer l’approfondissement. Réessaie.')
    }
  }

  return (
    <>
      <button type="button" className="btn btn-approfondir" onClick={() => void commencer(false)}>
        Approfondir
      </button>
      {autre && (
        <Feuille titre="Un approfondissement est en cours" centre onFermer={() => setAutre(null)}>
          <p className="texte-libre">
            Sur {guillemets(couper(surUneLigne(sujetDe(etat, autre.cible) ?? 'un élément qui n’existe plus'), 80))}, étape {autre.etape} sur 3.
            Le remplacer perd le texte collé et les décisions.
          </p>
          <button type="button" className="btn btn-principal btn-plein" data-focus onClick={() => aller(CHEMIN_APPROFONDIR)}>
            Reprendre celui-là
          </button>
          <button type="button" className="btn btn-plein btn-danger" onClick={() => void commencer(true)}>
            Le remplacer
          </button>
          <button type="button" className="btn-texte" onClick={() => setAutre(null)}>
            Annuler
          </button>
        </Feuille>
      )}
    </>
  )
}
