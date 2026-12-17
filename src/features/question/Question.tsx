import { useEffect, useRef, useState } from 'react'
import { ecrire } from '../../db/ecrire'
import { JSNP } from '../../db/types'
import { ErreurAction, retablirReponse } from '../../domain/actions'
import { classementEffectif, reponsesActives } from '../../domain/classement'
import { historiqueQuestion } from '../../domain/historique'
import { questionActive, questionDansFilVert } from '../../domain/questions'
import { texteReponse } from '../../domain/reponses'
import { useDonnees } from '../../ui/Donnees'
import { Ecran } from '../../ui/Ecran'
import { Icone } from '../../ui/Icone'
import { cheminHistorique, cheminReponse } from '../../ui/libelleEcran'
import { useNavigation } from '../../ui/Navigation'
import { couper, surUneLigne } from '../../ui/texte'
import { useToast } from '../../ui/Toast'
import { Introuvable } from '../bientot/Bientot'
import { Reordonner } from '../classement/Reordonner'
import { FormulaireReponse } from './FormulaireReponse'

/**
 * Vue d'une question (CA-17, parties étapes 4 et 5) : fil d'Ariane, texte, « Mes réponses » dans l'ordre effectif,
 * numérotées, « Je ne sais pas encore » à sa place, « Réordonner », « + Ajouter une réponse », « Écartées (N) »
 * repliée avec « Rétablir », « Historique ». Sous-questions et « Aussi sous » : étape 7.
 */
export function Question({ id }: { id: string }) {
  const etat = useDonnees()
  const { aller } = useNavigation()
  const toast = useToast()
  const [ajout, setAjout] = useState(false)
  const [reordonner, setReordonner] = useState(false)
  const [ecartOuvert, setEcartOuvert] = useState(false)
  const [erreurRetablir, setErreurRetablir] = useState<string | undefined>()
  /** Réponse qui vient d'être rétablie : quand elle a quitté les écartées, le focus est replacé. */
  const retablie = useRef<string | null>(null)
  const deplierEcartees = useRef<HTMLButtonElement>(null)
  const q = questionActive(etat, id)
  const { ordre, ecartees } = classementEffectif(etat, id)

  // La ligne rétablie disparaît : le focus revient sur « Écartées (N) », ou sur le titre s'il n'y en a plus.
  useEffect(() => {
    if (!retablie.current || ecartees.includes(retablie.current)) return
    retablie.current = null
    ;(deplierEcartees.current ?? document.getElementById('titre-ecran'))?.focus()
  })

  if (!q) return <Introuvable />

  const filVert = questionDansFilVert(etat, id)
  const aucune = reponsesActives(etat, id).length === 0
  const classees = ordre.filter((x) => x !== JSNP)
  const changements = historiqueQuestion(etat, id).length

  async function retablir(rid: string) {
    try {
      const ecritures = retablirReponse(etat, rid)
      retablie.current = rid
      await ecrire(ecritures)
      setErreurRetablir(undefined)
      toast('Rétablie en dernier du classement')
    } catch (e) {
      retablie.current = null
      setErreurRetablir(e instanceof ErreurAction ? e.message : 'Pas enregistré. Réessaie.')
    }
  }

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
          {classees.length > 0 && (
            <button type="button" className="btn" onClick={() => setReordonner(true)}>
              Réordonner
            </button>
          )}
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
      {ecartees.length > 0 && (
        <section aria-label="Réponses écartées">
          <button
            ref={deplierEcartees}
            type="button"
            className="btn-deplier"
            aria-expanded={ecartOuvert}
            aria-controls="liste-ecartees"
            onClick={() => setEcartOuvert((o) => !o)}
          >
            <Icone nom={ecartOuvert ? 'bas' : 'droite'} petite /> Écartées ({ecartees.length})
          </button>
          {ecartOuvert && (
            <div id="liste-ecartees">
              <p className="petit doux">Gardées pour l'historique, hors du classement.</p>
              <ul>
                {ecartees.map((x) => (
                  <li key={x} className="ecart-li">
                    <button type="button" className="rep-texte-btn" onClick={() => aller(cheminReponse(x))}>
                      <span className="sr">Réponse écartée :</span>{' '}
                      <span className="texte-libre">{texteReponse(etat, x)}</span>
                    </button>
                    <button
                      type="button"
                      className="btn"
                      aria-label={`Rétablir « ${couper(surUneLigne(texteReponse(etat, x)), 40)} »`}
                      onClick={() => void retablir(x)}
                    >
                      Rétablir
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {erreurRetablir && (
            <p className="erreur-champ" role="alert">
              {erreurRetablir}
            </p>
          )}
        </section>
      )}
      <div className="carte">
        <button type="button" className="ligne-lien" onClick={() => aller(cheminHistorique(id))}>
          <span className="corps">
            <span className="lq">Historique</span>
            <span className="petit doux">
              {changements === 0
                ? "Rien n'a encore changé"
                : `${changements} changement${changements > 1 ? 's' : ''} · ce que je pensais avant`}
            </span>
          </span>
          <Icone nom="droite" />
        </button>
      </div>
      {ajout && <FormulaireReponse questionId={id} onFermer={() => setAjout(false)} />}
      {reordonner && <Reordonner questionId={id} onFermer={() => setReordonner(false)} />}
    </Ecran>
  )
}
