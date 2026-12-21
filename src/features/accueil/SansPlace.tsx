import { sansPlace } from '../../domain/arbre'
import { useDonnees } from '../../ui/Donnees'
import { Icone } from '../../ui/Icone'
import { cheminQuestion } from '../../ui/libelleEcran'
import { EtatQuestion } from '../../ui/EtatQuestion'
import { useNavigation } from '../../ui/Navigation'
import { typo } from '../../ui/texte'

/**
 * Questions qu'aucun rangement ne relie aux grandes questions (SPEC §4 `sansPlace`) : n'arrive qu'après une fusion
 * de deux appareils (une suppression les range d'office). Affichées en bas de l'Accueil pour qu'elles ne soient
 * jamais perdues de vue ; chacune s'ouvre et peut être mise dans les grandes questions.
 */
export function SansPlace() {
  const etat = useDonnees()
  const { aller } = useNavigation()
  const liste = sansPlace(etat)
  if (!liste.length) return null
  return (
    <section aria-labelledby="t-sans-place">
      <h2 id="t-sans-place" className="section-titre">
        {liste.length} question{liste.length > 1 ? 's' : ''} sans place
      </h2>
      <p className="petit doux">Rangées nulle part après une fusion de deux appareils. Ouvre-les pour les ranger.</p>
      <ul className="carte liste">
        {liste.map((q) => (
          <li key={q.id}>
            <button type="button" className="ligne-lien" onClick={() => aller(cheminQuestion(q.id))}>
              <span className="corps">
                <span className="lq texte-libre">{typo(q.texte)}</span>
                <span className="petit">
                  <EtatQuestion etat={etat} questionId={q.id} />
                </span>
              </span>
              <Icone nom="droite" />
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
