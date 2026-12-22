import { useEffect, useRef, useState } from 'react'
import { tagsDeLaQuestion } from '../../domain/tags'
import { creerChargeur, usePrechargement } from '../../ui/chargeur'
import { Chargement } from '../../ui/Chargement'
import { useDonnees } from '../../ui/Donnees'
import { Feuille } from '../../ui/Feuille'
import { cheminTag } from '../../ui/libelleEcran'
import { useNavigation } from '../../ui/Navigation'
import { typo } from '../../ui/texte'
import { chargeurEcransTags } from '../tags/acces'

/**
 * Contenu de la feuille des tags : chunk paresseux (`features/tags/`), comme Approfondir, pour garder le bundle
 * d'entrée stable. Préchargé dès l'ouverture d'une question : au toucher de « + Tag », il est en général déjà là et
 * s'affiche dans le même rendu (focus du champ dans le geste → clavier iOS).
 */
const chargeur = creerChargeur(() => import('../tags/FeuilleTagsQuestion'))

type Module = Awaited<ReturnType<typeof chargeur.charger>>

/**
 * Tags d'une question sous son titre (CA-61, DT5) : puces + « + Tag », qui ouvre la feuille « Tags de la question »
 * (CA-62 à 65, DT6). Chaque puce ouvre la vue du tag (T5) ; les écrans des tags sont préchargés s'il y a des puces.
 */
export function TagsQuestion({ questionId }: { questionId: string }) {
  const etat = useDonnees()
  const tags = tagsDeLaQuestion(etat, questionId)
  const { aller } = useNavigation()
  usePrechargement(chargeurEcransTags, tags.length > 0)
  const [ouverte, setOuverte] = useState(false)
  const [module, setModule] = useState<Module | null>(chargeur.module)
  const [echec, setEchec] = useState(false)
  const bouton = useRef<HTMLButtonElement>(null)
  const aRendreLeFocus = useRef(false)

  // Préchargement discret (le chunk est petit et précaché par le service worker).
  useEffect(() => {
    if (chargeur.module()) return
    let actif = true
    const t = setTimeout(() => {
      chargeur.charger().then(
        (m) => actif && setModule(() => m),
        () => {}, // réessayé à l'ouverture
      )
    }, 300)
    return () => {
      actif = false
      clearTimeout(t)
    }
  }, [])

  // Au retour de la feuille, focus sur « + Tag » (DT5), après le retour de focus de la feuille elle-même.
  useEffect(() => {
    if (ouverte || !aRendreLeFocus.current) return
    aRendreLeFocus.current = false
    bouton.current?.focus({ preventScroll: true })
  })

  function charger() {
    setEchec(false)
    chargeur.charger().then(
      (m) => setModule(() => m),
      () => setEchec(true),
    )
  }

  function ouvrir() {
    const m = chargeur.module()
    if (m) setModule(() => m)
    else charger()
    setOuverte(true)
  }

  function fermer() {
    aRendreLeFocus.current = true
    setOuverte(false)
  }

  const Contenu = module?.ContenuTagsQuestion
  return (
    <>
      <ul className="puces-tags puces-question" aria-label="Tags de cette question">
        {tags.map((t) => (
          <li key={t.id}>
            <button type="button" className="btn-puce" aria-label={`Tag : ${t.nom}`} onClick={() => aller(cheminTag(t.id))}>
              <span className="puce-tag">
                <span className="sr">Tag :</span> {typo(t.nom)}
              </span>
            </button>
          </li>
        ))}
        <li>
          <button
            ref={bouton}
            type="button"
            className="btn-puce"
            aria-label="Ajouter ou retirer un tag"
            aria-haspopup="dialog"
            onClick={ouvrir}
          >
            <span className="puce-tag puce-ajout" aria-hidden="true">
              + Tag
            </span>
          </button>
        </li>
      </ul>
      {ouverte && (
        <Feuille
          titre="Tags"
          onFermer={fermer}
          grande
          classe="feuille-tags"
          droite={
            <button type="button" className="btn btn-principal" onClick={fermer}>
              Terminé
            </button>
          }
        >
          {Contenu ? (
            <Contenu questionId={questionId} />
          ) : echec ? (
            <div className="erreur-chargement" role="alert">
              <p>Impossible d'afficher cet écran.</p>
              <button type="button" className="btn" onClick={charger}>
                Réessayer
              </button>
            </div>
          ) : (
            <Chargement />
          )}
        </Feuille>
      )}
    </>
  )
}
