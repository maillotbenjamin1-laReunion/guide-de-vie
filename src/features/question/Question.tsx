import { useState } from 'react'
import { JSNP } from '../../db/types'
import { classementEffectif, reponsesActives } from '../../domain/classement'
import { questionActive, questionDansFilVert } from '../../domain/questions'
import { texteReponse } from '../../domain/reponses'
import { useDonnees } from '../../ui/Donnees'
import { Ecran } from '../../ui/Ecran'
import { Icone } from '../../ui/Icone'
import { cheminReponse } from '../../ui/libelleEcran'
import { useNavigation } from '../../ui/Navigation'
import { couper, surUneLigne } from '../../ui/texte'
import { Introuvable } from '../bientot/Bientot'
import { FormulaireReponse } from './FormulaireReponse'

/**
 * Vue d'une question (CA-17, partie étape 4) : fil d'Ariane, texte, « Mes réponses » dans l'ordre effectif,
 * numérotées, « Je ne sais pas encore » à sa place, « + Ajouter une réponse ».
 * Réordonner, Écartées et Historique : étape 5 ; sous-questions et « Aussi sous » : étape 7.
 */
export function Question({ id }: { id: string }) {
  const etat = useDonnees()
  const { aller } = useNavigation()
  const [ajout, setAjout] = useState(false)
  const q = questionActive(etat, id)
  if (!q) return <Introuvable />

  const { ordre } = classementEffectif(etat, id)
  const filVert = questionDansFilVert(etat, id)
  const aucune = reponsesActives(etat, id).length === 0
  const classees = ordre.filter((x) => x !== JSNP)

  return (
    <Ecran titre={q.texte} titreEnPage>
      <nav className="ariane" aria-label="Fil d'Ariane">
        <ol>
          <li>Accueil</li>
          <li aria-current="page">{couper(surUneLigne(q.texte), 30)}</li>
        </ol>
      </nav>
      <h1 className="titre-page texte-libre" id="titre-ecran" tabIndex={-1}>
        {q.texte}
      </h1>
      <section aria-labelledby="t-rep">
        <div className="titre-section">
          <div>
            <h2 id="t-rep" className="section-titre">
              Mes réponses
            </h2>
            <p className="petit doux">de la plus à la moins convaincante</p>
          </div>
        </div>
        <ol className="carte liste liste-rep">
          {ordre.map((x, i) => {
            const tete = i === 0
            if (x === JSNP)
              return (
                <li key={JSNP} className="rep">
                  <div className="rep-ligne">
                    <span className="rang rang-jsnp" aria-hidden="true">
                      ?
                    </span>
                    <div className="rep-corps">
                      <p className="rep-texte jsnp">Je ne sais pas encore</p>
                      {tete && !aucune && filVert && (
                        <p className="petit doux">Aucune réponse ne te convainc encore : ton fil vert affiche « ? » ici.</p>
                      )}
                    </div>
                  </div>
                </li>
              )
            const rang = classees.indexOf(x) + 1
            const vert = tete && filVert
            return (
              <li key={x} className={vert ? 'rep est-n1' : 'rep'}>
                <div className="rep-ligne">
                  <span className={tete ? (vert ? 'rang rang-n1' : 'rang rang-n1 hors-fil') : 'rang'} aria-hidden="true">
                    {rang}
                  </span>
                  <div className="rep-corps">
                    <button type="button" className="rep-texte-btn" onClick={() => aller(cheminReponse(x))}>
                      <span className="sr">{`Réponse n°${rang}${vert ? ', dans ton fil vert' : ''} :`}</span>{' '}
                      <span className="texte-libre">{texteReponse(etat, x)}</span>
                    </button>
                  </div>
                </div>
              </li>
            )
          })}
        </ol>
        {aucune ? (
          <button type="button" className="btn btn-principal btn-plein btn-premiere" onClick={() => setAjout(true)}>
            <Icone nom="plus" petite /> Écrire ta première réponse
          </button>
        ) : (
          <button type="button" className="btn-texte" onClick={() => setAjout(true)}>
            <Icone nom="plus" petite /> Ajouter une réponse
          </button>
        )}
      </section>
      {ajout && <FormulaireReponse questionId={id} onFermer={() => setAjout(false)} />}
    </Ecran>
  )
}
