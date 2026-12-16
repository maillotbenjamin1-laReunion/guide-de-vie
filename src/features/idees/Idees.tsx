import { useState } from 'react'
import { ecrire } from '../../db/ecrire'
import { supprimerIdee } from '../../domain/actions'
import { fmtIdee } from '../../domain/dates'
import { ideesATrier } from '../../domain/idees'
import { useDonnees } from '../../ui/Donnees'
import { Ecran } from '../../ui/Ecran'
import { couper, surUneLigne } from '../../ui/texte'
import { Feuille } from '../../ui/Feuille'
import { useToast } from '../../ui/Toast'
import { FormulaireIdee } from './FormulaireIdee'

/** Écran « Idées à trier » (CA-4) : modifier ou supprimer une idée via « ⋯ ». */
export function Idees() {
  const etat = useDonnees()
  const toast = useToast()
  const idees = ideesATrier(etat)
  const [menu, setMenu] = useState<string | null>(null)
  const [edition, setEdition] = useState<string | null>(null)
  const [echec, setEchec] = useState(false)

  const ideeMenu = menu ? etat.idees.get(menu) : undefined
  const ideeEdition = edition ? etat.idees.get(edition) : undefined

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
            Le rangement en question, réponse ou astuce arrive bientôt. En attendant, tu peux modifier ou supprimer une idée.
          </p>
          <ul className="carte liste">
            {idees.map((i) => (
              <li key={i.id} className="idee">
                <div className="idee-corps">
                  <p className="lq texte-libre">« {i.texte} »</p>
                  <p className="petit doux">
                    <time dateTime={i.creeLe}>{fmtIdee(i.creeLe)}</time>
                  </p>
                </div>
                <button
                  type="button"
                  className="btn"
                  aria-label={`Autres actions pour « ${couper(surUneLigne(i.texte), 40)} »`}
                  onClick={() => setMenu(i.id)}
                >
                  ⋯
                </button>
              </li>
            ))}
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
    </Ecran>
  )
}
