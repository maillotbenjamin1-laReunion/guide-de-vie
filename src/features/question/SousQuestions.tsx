import { sousQuestions } from '../../domain/arbre'
import { useDonnees } from '../../ui/Donnees'
import { Icone } from '../../ui/Icone'
import { cheminQuestion } from '../../ui/libelleEcran'
import { EtatQuestion } from '../../ui/EtatQuestion'
import { useNavigation } from '../../ui/Navigation'
import { typo } from '../../ui/texte'

/**
 * Sous-questions d'une réponse (CA-18, CA-25) : chacune avec sa propre n°1 ; le toucher ouvre la question
 * en retenant la réponse par laquelle on est passé (fil d'Ariane, « Retirer d'ici »).
 */
export function LignesSousQuestions({ reponseId }: { reponseId: string }) {
  const etat = useDonnees()
  const { aller } = useNavigation()
  return (
    <>
      {sousQuestions(etat, reponseId).map(({ question: s }) => (
        <li key={s.id} data-question={s.id}>
          <button type="button" className="ligne-lien" onClick={() => aller(cheminQuestion(s.id, reponseId))}>
            <span className="corps">
              <span className="lq texte-libre">{typo(s.texte)}</span>
              <span className="petit">
                <EtatQuestion etat={etat} questionId={s.id} />
              </span>
            </span>
            <Icone nom="droite" />
          </button>
        </li>
      ))}
    </>
  )
}
