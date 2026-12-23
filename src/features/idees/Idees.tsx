import { useState } from 'react'
import { ecrire } from '../../db/ecrire'
import { supprimerIdee } from '../../domain/actions'
import { fmtIdee } from '../../domain/dates'
import { ideesATrier } from '../../domain/idees'
import { useDonnees } from '../../ui/Donnees'
import { Ecran } from '../../ui/Ecran'
import { couper, surUneLigne, guillemets } from '../../ui/texte'
import { Feuille } from '../../ui/Feuille'
import { useToast } from '../../ui/Toast'
import { FormulaireAstuce } from '../astuces/FormulaireAstuce'
import { FormulaireReponse } from '../question/FormulaireReponse'
import { FormulaireIdee } from './FormulaireIdee'
import { RangerEnQuestion } from './RangerEnQuestion'
import { useVerrou } from '../../ui/verrou'
import { useOuvrirApprofondir } from '../approfondir/ouvrir'

/** Écran « Idées à trier » : ranger une idée en question, en réponse ou en astuce (CA-3) ; « ⋯ » → modifier, supprimer (CA-4). */
export function Idees() {
  const etat = useDonnees()
  const toast = useToast()
  const idees = ideesATrier(etat)
  const [menu, setMenu] = useState<string | null>(null)
  const [edition, setEdition] = useState<string | null>(null)
  const [rangement, setRangement] = useState<{ id: string; type: 'question' | 'reponse' | 'astuce' } | null>(null)
  const [echec, setEchec] = useState(false)
  const preciser = useOuvrirApprofondir()
  const verrou = useVerrou() // l'écran reste : relâché après l'affichage qui suit le succès (double tap)

  const ideeMenu = menu ? etat.idees.get(menu) : undefined
  const ideeEdition = edition ? etat.idees.get(edition) : undefined
  const ideeRangee = rangement ? etat.idees.get(rangement.id) : undefined

  function fermerMenu() {
    setMenu(null)
    setEchec(false)
  }

  async function supprimer(id: string) {
    if (!verrou.prendre()) return
    try {
      await ecrire(supprimerIdee(etat, id))
      fermerMenu()
      verrou.relacherApresAffichage()
      toast('Idée supprimée')
    } catch {
      verrou.relacher()
      setEchec(true)
    }
  }

  return (
    <Ecran titre={`Idées à trier (${idees.length})`}>
      {idees.length ? (
        <>
          <p className="petit doux">
            Range chaque idée là où elle va. Rien ne presse.
          </p>
          <ul className="carte liste">
            {idees.map((i) => {
              const apercu = couper(surUneLigne(i.texte), 40)
              return (
                <li key={i.id} className="idee">
                  <div className="idee-haut">
                    <div className="idee-corps">
                      <p className="lq texte-libre">{guillemets(i.texte)}</p>
                      <p className="petit doux">
                        <time dateTime={i.creeLe}>{fmtIdee(i.creeLe)}</time>
                      </p>
                    </div>
                    <button
                      type="button"
                      className="btn-icone btn-autres"
                      aria-label={`Autres actions pour « ${apercu} »`}
                      onClick={() => setMenu(i.id)}
                    >
                      ⋯
                    </button>
                  </div>
                  <p className="petit" aria-hidden="true">
                    Ranger en :
                  </p>
                  <div className="rangee-btn" role="group" aria-label={`Ranger « ${apercu} » en :`}>
                    <button type="button" className="btn" onClick={() => setRangement({ id: i.id, type: 'question' })}>
                      Question
                    </button>
                    <button type="button" className="btn" onClick={() => setRangement({ id: i.id, type: 'reponse' })}>
                      Réponse
                    </button>
                    <button type="button" className="btn" onClick={() => setRangement({ id: i.id, type: 'astuce' })}>
                      Astuce
                    </button>
                  </div>
                </li>
              )
            })}
          </ul>
        </>
      ) : (
        <div className="note">Rien à trier. Les idées notées sur l'Accueil arrivent ici.</div>
      )}

      {ideeMenu && (
        <Feuille titre="Cette idée" onFermer={fermerMenu}>
          <p className="apercu-idee texte-libre">{guillemets(ideeMenu.texte)}</p>
          <button
            type="button"
            className="btn btn-plein"
            data-focus
            onClick={() => {
              fermerMenu()
              setEdition(ideeMenu.id)
            }}
          >
            Modifier
          </button>
          <button type="button" className="btn btn-plein btn-danger" onClick={() => void supprimer(ideeMenu.id)}>
            Supprimer
          </button>
          {echec && (
            <p className="erreur-champ" role="alert">
              Pas enregistré. Réessaie.
            </p>
          )}
          <button type="button" className="btn-texte" onClick={fermerMenu}>
            Annuler
          </button>
        </Feuille>
      )}

      {ideeEdition && <FormulaireIdee idee={ideeEdition} onFermer={() => setEdition(null)} />}

      {ideeRangee && rangement?.type === 'question' && (
        <RangerEnQuestion
          idee={ideeRangee}
          onFermer={() => setRangement(null)}
          onPreciser={(q) => preciser.ouvrir({ type: 'question', id: q }, 'preciser', { apresCreation: true })}
        />
      )}
      {preciser.feuille}
      {ideeRangee && rangement?.type === 'reponse' && (
        <FormulaireReponse idee={ideeRangee} onFermer={() => setRangement(null)} />
      )}
      {ideeRangee && rangement?.type === 'astuce' && <FormulaireAstuce idee={ideeRangee} onFermer={() => setRangement(null)} />}
    </Ecran>
  )
}
