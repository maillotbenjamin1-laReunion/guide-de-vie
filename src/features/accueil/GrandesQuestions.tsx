import { useRef, useState } from 'react'
import { ecrire } from '../../db/ecrire'
import { creerGrandeQuestion, deplacerGrandeQuestion, renommerQuestion, supprimerQuestion } from '../../domain/actions'
import { reponsesActives } from '../../domain/classement'
import { grandesQuestions } from '../../domain/questions'
import { useDonnees } from '../../ui/Donnees'
import { Feuille } from '../../ui/Feuille'
import { Icone } from '../../ui/Icone'
import { cheminQuestion } from '../../ui/libelleEcran'
import { LigneN1 } from '../../ui/LigneN1'
import { useNavigation } from '../../ui/Navigation'
import { couper, surUneLigne } from '../../ui/texte'
import { useToast } from '../../ui/Toast'
import { FormulaireQuestion } from '../question/FormulaireQuestion'
import { phraseSuppression } from './textes'

type Feuilles =
  | { type: 'nouvelle' }
  | { type: 'menu'; id: string }
  | { type: 'renommer'; id: string }
  | { type: 'supprimer'; id: string }
  | null

/**
 * « Mes grandes questions » sur l'Accueil (CA-14 à CA-16) : chacune avec sa n°1 ou « ? » ;
 * « ⋯ » → renommer, monter / descendre, supprimer ; « + Nouvelle grande question » (sans limite).
 */
export function GrandesQuestions() {
  const etat = useDonnees()
  const { aller } = useNavigation()
  const toast = useToast()
  const liste = grandesQuestions(etat)
  const [feuille, setFeuille] = useState<Feuilles>(null)
  const [echec, setEchec] = useState(false)
  const [annonce, setAnnonce] = useState('')
  const monter = useRef<HTMLButtonElement>(null)
  const descendre = useRef<HTMLButtonElement>(null)

  const fermer = () => {
    setFeuille(null)
    setEchec(false)
    setAnnonce('')
  }
  const cible = feuille && feuille.type !== 'nouvelle' ? etat.questions.get(feuille.id) : undefined
  const position = cible ? liste.findIndex((g) => g.question.id === cible.id) : -1

  async function deplacer(id: string, sens: -1 | 1) {
    try {
      await ecrire(deplacerGrandeQuestion(etat, id, sens))
      setEchec(false)
      const nouvelle = position + sens
      setAnnonce(`Maintenant en position ${nouvelle + 1} sur ${liste.length}.`)
      // Arrivé à un bord, le bouton se désactive : le focus passe sur l'autre (Design D4, Réordonner).
      if (nouvelle === 0) descendre.current?.focus()
      if (nouvelle === liste.length - 1) monter.current?.focus()
    } catch {
      setEchec(true)
    }
  }

  async function supprimer(id: string) {
    try {
      await ecrire(supprimerQuestion(etat, id))
      fermer()
      toast('Question supprimée')
    } catch {
      setEchec(true)
    }
  }

  return (
    <section aria-labelledby="t-gq">
      <h2 id="t-gq" className="section-titre">
        Mes grandes questions
      </h2>
      {liste.length > 0 ? (
        <ul className="carte liste liste-gq">
          {liste.map(({ question: q }) => (
            <li key={q.id} className="ligne-gq">
              <button type="button" className="carte-q" onClick={() => aller(cheminQuestion(q.id))}>
                <span className="corps">
                  <span className="lq texte-libre">{q.texte}</span>
                  <span>
                    <LigneN1 etat={etat} questionId={q.id} />
                  </span>
                </span>
                <Icone nom="droite" />
              </button>
              <button
                type="button"
                className="btn-icone btn-menu-gq"
                aria-label={`Actions pour « ${couper(surUneLigne(q.texte), 40)} »`}
                onClick={() => setFeuille({ type: 'menu', id: q.id })}
              >
                ⋯
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <div className="note">Aucune grande question. Ajoutes-en une ci-dessous.</div>
      )}
      <button type="button" className="btn-texte" onClick={() => setFeuille({ type: 'nouvelle' })}>
        <Icone nom="plus" petite /> Nouvelle grande question
      </button>

      {feuille?.type === 'nouvelle' && (
        <FormulaireQuestion
          titre="Nouvelle grande question"
          bouton="Créer"
          note="Elle s'ajoute en bas de tes grandes questions."
          action={(e, t) => creerGrandeQuestion(e, t)}
          messageOk="Grande question ajoutée"
          onFermer={fermer}
        />
      )}

      {feuille?.type === 'renommer' && cible && (
        <FormulaireQuestion
          titre="Renommer la question"
          bouton="Enregistrer"
          initial={cible.texte}
          action={(e, t) => renommerQuestion(e, cible.id, t)}
          messageOk="Question renommée"
          onFermer={fermer}
        />
      )}

      {feuille?.type === 'menu' && cible && (
        <Feuille titre="Cette grande question" onFermer={fermer}>
          <p className="apercu-idee texte-libre">{cible.texte}</p>
          {position >= 0 && (
            <p className="petit doux" aria-live="polite">
              {annonce || `Position ${position + 1} sur ${liste.length} sur l'Accueil.`}
            </p>
          )}
          <button
            type="button"
            className="btn btn-plein"
            data-focus
            onClick={() => setFeuille({ type: 'renommer', id: cible.id })}
          >
            Renommer
          </button>
          {position >= 0 && liste.length > 1 && (
            <div className="rangee-btn">
              <button
                ref={monter}
                type="button"
                className="btn"
                disabled={position === 0}
                onClick={() => void deplacer(cible.id, -1)}
              >
                <Icone nom="haut" petite /> Monter
              </button>
              <button
                ref={descendre}
                type="button"
                className="btn"
                disabled={position === liste.length - 1}
                onClick={() => void deplacer(cible.id, 1)}
              >
                <Icone nom="descendre" petite /> Descendre
              </button>
            </div>
          )}
          <button
            type="button"
            className="btn btn-plein btn-danger"
            onClick={() => setFeuille({ type: 'supprimer', id: cible.id })}
          >
            Supprimer…
          </button>
          {echec && (
            <p className="erreur-champ" role="alert">
              Pas enregistré. Réessaie.
            </p>
          )}
          <button type="button" className="btn-texte" onClick={fermer}>
            Fermer
          </button>
        </Feuille>
      )}

      {feuille?.type === 'supprimer' && cible && (
        <Feuille titre="Supprimer cette question ?" onFermer={fermer} centre>
          <p>{phraseSuppression(cible.texte, reponsesActives(etat, cible.id).length)}</p>
          {echec && (
            <p className="erreur-champ" role="alert">
              Pas enregistré. Réessaie.
            </p>
          )}
          <div className="rangee-btn">
            <button type="button" className="btn" data-focus onClick={fermer}>
              Annuler
            </button>
            <button type="button" className="btn btn-principal btn-danger" onClick={() => void supprimer(cible.id)}>
              Supprimer
            </button>
          </div>
        </Feuille>
      )}
    </section>
  )
}
