import { useState } from 'react'
import { ecrire } from '../../db/ecrire'
import { rangerIdeeEnQuestion, supprimerIdee } from '../../domain/actions'
import { fmtIdee } from '../../domain/dates'
import { ideesATrier } from '../../domain/idees'
import { useDonnees } from '../../ui/Donnees'
import { Ecran } from '../../ui/Ecran'
import { couper, surUneLigne } from '../../ui/texte'
import { Feuille } from '../../ui/Feuille'
import { useToast } from '../../ui/Toast'
import { FormulaireQuestion } from '../question/FormulaireQuestion'
import { FormulaireReponse } from '../question/FormulaireReponse'
import { FormulaireIdee } from './FormulaireIdee'

/** Écran « Idées à trier » : ranger une idée en question ou en réponse (CA-3) ; « ⋯ » → modifier, supprimer (CA-4). */
export function Idees() {
  const etat = useDonnees()
  const toast = useToast()
  const idees = ideesATrier(etat)
  const [menu, setMenu] = useState<string | null>(null)
  const [edition, setEdition] = useState<string | null>(null)
  const [rangement, setRangement] = useState<{ id: string; type: 'question' | 'reponse' } | null>(null)
  const [echec, setEchec] = useState(false)

  const ideeMenu = menu ? etat.idees.get(menu) : undefined
  const ideeEdition = edition ? etat.idees.get(edition) : undefined
  const ideeRangee = rangement ? etat.idees.get(rangement.id) : undefined

  function fermerMenu() {
    setMenu(null)
    setEchec(false)
  }

  async function supprimer(id: string) {
    try {
      await ecrire(supprimerIdee(etat, id))
      fermerMenu()
      toast('Idée supprimée')
    } catch {
      setEchec(true)
    }
  }

  return (
    <Ecran titre={`Idées à trier (${idees.length})`}>
      {idees.length ? (
        <>
          <p className="petit doux">
            Range chaque idée là où elle va. Rien ne presse. Le rangement en astuce arrivera avec les astuces.
          </p>
          <ul className="carte liste">
            {idees.map((i) => {
              const apercu = couper(surUneLigne(i.texte), 40)
              return (
                <li key={i.id} className="idee">
                  <div className="idee-corps">
                    <p className="lq texte-libre">« {i.texte} »</p>
                    <p className="petit doux">
                      <time dateTime={i.creeLe}>{fmtIdee(i.creeLe)}</time>
                    </p>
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
                    <button
                      type="button"
                      className="btn btn-autres"
                      aria-label={`Autres actions pour « ${apercu} »`}
                      onClick={() => setMenu(i.id)}
                    >
                      ⋯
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
          <p className="apercu-idee texte-libre">« {ideeMenu.texte} »</p>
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
        <FormulaireQuestion
          titre="Ranger en question"
          bouton="Ranger"
          initial={ideeRangee.texte}
          note="Elle s'ajoute en bas de tes grandes questions."
          action={(e, t) => rangerIdeeEnQuestion(e, ideeRangee.id, t)}
          messageOk="Idée rangée en question"
          onFermer={() => setRangement(null)}
        />
      )}
      {ideeRangee && rangement?.type === 'reponse' && (
        <FormulaireReponse idee={ideeRangee} onFermer={() => setRangement(null)} />
      )}
    </Ecran>
  )
}
