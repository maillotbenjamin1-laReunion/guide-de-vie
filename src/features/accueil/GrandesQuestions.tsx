import { useEffect, useRef, useState } from 'react'
import { ecrire } from '../../db/ecrire'
import { RACINE } from '../../db/types'
import { creerGrandeQuestion, deplacerGrandeQuestion, ErreurAction, estDernierEndroit, renommerQuestion } from '../../domain/actions'
import { grandesQuestions } from '../../domain/questions'
import { useAttendreEtat, useDonnees } from '../../ui/Donnees'
import { Feuille } from '../../ui/Feuille'
import { Icone } from '../../ui/Icone'
import { cheminQuestion } from '../../ui/libelleEcran'
import { EtatQuestion } from '../../ui/EtatQuestion'
import { useNavigation } from '../../ui/Navigation'
import { couper, surUneLigne, typo } from '../../ui/texte'
import { useToast } from '../../ui/Toast'
import { FormulaireQuestion } from '../question/FormulaireQuestion'
import { useOuvrirApprofondir } from '../approfondir/ouvrir'
import { RangerAussiSous, SupprimerQuestion } from '../question/Rangements'
import { useRetirerAilleurs } from '../question/useRangements'
import { useVerrou } from '../../ui/verrou'

type Feuilles =
  | { type: 'menu'; id: string }
  | { type: 'renommer'; id: string }
  | { type: 'supprimer'; id: string }
  | { type: 'rangerAussi'; id: string }
  | null

/**
 * « Mes grandes questions » sur l'Accueil (CA-14 à CA-16) : chacune avec sa n°1 ou « ? » ;
 * « ⋯ » → renommer, monter / descendre, ranger aussi sous une réponse, retirer des grandes questions (si elle est
 * rangée ailleurs), supprimer. « + Nouvelle grande question » est dans le pied fixe de l'Accueil
 * (`NouvelleGrandeQuestion`, retour #2).
 */
export function GrandesQuestions() {
  const etat = useDonnees()
  const { aller } = useNavigation()
  const toast = useToast()
  const liste = grandesQuestions(etat)
  const [feuille, setFeuille] = useState<Feuilles>(null)
  const [echec, setEchec] = useState<string | false>(false)
  const retirerAilleurs = useRetirerAilleurs()
  const attendre = useAttendreEtat()
  const verrou = useVerrou() // l'Accueil reste : relâché après l'affichage qui suit le succès (double tap)
  const [annonce, setAnnonce] = useState('')
  const monter = useRef<HTMLButtonElement>(null)
  const descendre = useRef<HTMLButtonElement>(null)

  /**
   * « ⋯ » à focaliser après la fermeture d'une feuille ouverte depuis le menu (Renommer, Ranger aussi sous…,
   * Supprimer…). Focalisé ici et non par la `Feuille` : d'une feuille à la suivante (menu → Renommer), la suivante est
   * déjà dans le DOM quand la précédente se ferme, l'écran est encore `inert` et le focus rendu par la feuille se perd
   * (même correction que dans l'écran Tags).
   */
  const focusApres = useRef<string | null>(null)

  // Après l'effet de fermeture de la `Feuille`. « ⋯ » disparu (question supprimée) : le titre de l'écran.
  useEffect(() => {
    const id = focusApres.current
    if (id === null || feuille) return
    focusApres.current = null
    const menu = document.querySelector<HTMLElement>(`[data-menu-gq="${CSS.escape(id)}"]`)
    ;(menu ?? document.getElementById('titre-ecran'))?.focus({ preventScroll: false })
  })

  const fermer = () => {
    if (feuille && feuille.type !== 'menu') focusApres.current = feuille.id
    setFeuille(null)
    setEchec(false)
    setAnnonce('')
  }
  const cible = feuille ? etat.questions.get(feuille.id) : undefined
  const position = cible ? liste.findIndex((g) => g.question.id === cible.id) : -1

  async function deplacer(id: string, sens: -1 | 1) {
    if (!verrou.prendre()) return
    try {
      const e = deplacerGrandeQuestion(etat, id, sens)
      await ecrire(e)
      // Chaque tap déplace d'une place depuis l'ordre AFFICHÉ : on attend le nouvel ordre avant le tap suivant.
      await attendre(e)
      verrou.relacherApresAffichage()
      setEchec(false)
      const nouvelle = position + sens
      setAnnonce(`Maintenant en position ${nouvelle + 1} sur ${liste.length}.`)
      // Arrivé à un bord, le bouton se désactive : le focus passe sur l'autre (Design D4, Réordonner).
      if (nouvelle === 0) descendre.current?.focus()
      if (nouvelle === liste.length - 1) monter.current?.focus()
    } catch {
      verrou.relacher()
      setEchec('Pas enregistré. Réessaie.')
    }
  }

  async function retirer(id: string) {
    if (!verrou.prendre()) return
    try {
      const { issue, message } = await retirerAilleurs(id, RACINE)
      fermer()
      verrou.relacherApresAffichage()
      if (issue === 'ecrit') toast(message)
    } catch (e) {
      verrou.relacher()
      setEchec(e instanceof ErreurAction ? e.message : 'Pas enregistré. Réessaie.')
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
            <li key={q.id} className="ligne-gq" data-question={q.id}>
              <button type="button" className="carte-q" onClick={() => aller(cheminQuestion(q.id))}>
                <span className="corps">
                  <span className="lq texte-libre">{typo(q.texte)}</span>
                  <span>
                    <EtatQuestion etat={etat} questionId={q.id} />
                  </span>
                </span>
                <Icone nom="droite" />
              </button>
              <button
                type="button"
                className="btn-icone btn-menu-gq"
                data-menu-gq={q.id}
                aria-label={`Actions pour « ${couper(surUneLigne(q.texte), 40)} »`}
                onClick={() => setFeuille({ type: 'menu', id: q.id })}
              >
                ⋯
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <div className="note">Aucune grande question. Ajoutes-en une avec « Nouvelle grande question », en bas de l'écran.</div>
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
          <p className="apercu-idee texte-libre">{typo(cible.texte)}</p>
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
          <button type="button" className="btn btn-plein" onClick={() => setFeuille({ type: 'rangerAussi', id: cible.id })}>
            Ranger aussi sous…
          </button>
          {!estDernierEndroit(etat, cible.id, RACINE) && (
            <button type="button" className="btn btn-plein" onClick={() => void retirer(cible.id)}>
              Retirer des grandes questions
            </button>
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
              {echec}
            </p>
          )}
          <button type="button" className="btn-texte" onClick={fermer}>
            Fermer
          </button>
        </Feuille>
      )}

      {feuille?.type === 'supprimer' && cible && <SupprimerQuestion questionId={cible.id} onFermer={fermer} />}
      {feuille?.type === 'rangerAussi' && cible && <RangerAussiSous questionId={cible.id} onFermer={fermer} />}
    </section>
  )
}

/**
 * « + Nouvelle grande question » (CA-16), dans le pied fixe de l'Accueil : toujours visible sans défiler, au pouce
 * (retour #2, CA-84). À la fermeture de la feuille, `Feuille` rend le focus à ce bouton (il reste monté).
 */
export function NouvelleGrandeQuestion() {
  const [ouverte, setOuverte] = useState(false)
  const preciser = useOuvrirApprofondir()
  return (
    <div className="pied pied-accueil">
      <button type="button" className="btn btn-plein" onClick={() => setOuverte(true)}>
        <Icone nom="plus" petite /> Nouvelle grande question
      </button>
      {ouverte && (
        <FormulaireQuestion
          titre="Nouvelle grande question"
          bouton="Créer"
          note="Elle s'ajoute en bas de tes grandes questions."
          action={(e, t) => creerGrandeQuestion(e, t)}
          messageOk="Grande question ajoutée"
          onFermer={() => setOuverte(false)}
          onPreciser={(q) => preciser.ouvrir({ type: 'question', id: q }, 'preciser', { apresCreation: true })}
        />
      )}
      {preciser.feuille}
    </div>
  )
}
