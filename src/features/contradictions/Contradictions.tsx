import { useState } from 'react'
import { ecrire } from '../../db/ecrire'
import { ErreurAction, retirerContradiction } from '../../domain/actions'
import { contradictionsActives } from '../../domain/contradictions'
import { texteReponse } from '../../domain/reponses'
import { useAttendreEtat, useDonnees } from '../../ui/Donnees'
import { Ecran } from '../../ui/Ecran'
import { Icone } from '../../ui/Icone'
import { cheminReponse } from '../../ui/libelleEcran'
import { useNavigation } from '../../ui/Navigation'
import { couper, surUneLigne } from '../../ui/texte'
import { useToast } from '../../ui/Toast'
import { CorpsLien } from './Marques'
import { useVerrou } from '../../ui/verrou'

/**
 * Écran Contradictions (CA-38, `#/contradictions`) : les paires de réponses du fil vert marquées « contredit »,
 * chaque réponse cliquable, et « Ce n'est plus une contradiction » (retrait logique, daté).
 */
export function Contradictions() {
  const etat = useDonnees()
  const { aller } = useNavigation()
  const toast = useToast()
  const attendre = useAttendreEtat()
  const [echec, setEchec] = useState<string | undefined>()
  const verrou = useVerrou() // l'écran reste : relâché après l'affichage qui suit le succès (double tap)
  const paires = contradictionsActives(etat)
  const court = (id: string) => couper(surUneLigne(texteReponse(etat, id)), 40)

  async function retirer(id: string) {
    if (!verrou.prendre()) return
    try {
      const e = retirerContradiction(etat, id)
      await ecrire(e)
      await attendre(e)
      verrou.relacherApresAffichage()
      setEchec(undefined)
      // La carte disparaît : le focus revient sur le titre de l'écran.
      document.getElementById('titre-ecran')?.focus()
      toast('Lien « contredit » retiré')
    } catch (e) {
      verrou.relacher()
      setEchec(e instanceof ErreurAction ? e.message : 'Pas enregistré. Réessaie.')
    }
  }

  return (
    <Ecran titre={`Contradictions (${paires.length})`}>
      {paires.length === 0 ? (
        <div className="note">Aucune contradiction dans ton fil vert.</div>
      ) : (
        <>
          <p className="doux">
            Deux réponses de ton fil vert ne peuvent pas être vraies en même temps. Pour trancher : change le classement
            d'une des deux questions, ou retire le lien.
          </p>
          {echec && (
            <p className="erreur-champ" role="alert">
              {echec}
            </p>
          )}
          <ul className="liste-contra">
            {paires.map((c) => (
              <li key={c.id} className="carte">
                <button type="button" className="ligne-lien" onClick={() => aller(cheminReponse(c.a))}>
                  <CorpsLien etat={etat} reponseId={c.a} />
                  <Icone nom="droite" />
                </button>
                <p className="attention contra-entre">
                  <Icone nom="alerte" petite /> contredit
                </p>
                <button type="button" className="ligne-lien" onClick={() => aller(cheminReponse(c.b))}>
                  <CorpsLien etat={etat} reponseId={c.b} />
                  <Icone nom="droite" />
                </button>
                <div className="carte-pad contra-actions">
                  <button
                    type="button"
                    className="btn btn-plein"
                    aria-label={`Ce n'est plus une contradiction : « ${court(c.a)} » et « ${court(c.b)} »`}
                    onClick={() => void retirer(c.id)}
                  >
                    Ce n'est plus une contradiction
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </Ecran>
  )
}
