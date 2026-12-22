import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { Tag } from '../../db/types'
import { questionsDuTag, tagActif } from '../../domain/tags'
import { useDonnees } from '../../ui/Donnees'
import { Ecran } from '../../ui/Ecran'
import { EtatQuestion } from '../../ui/EtatQuestion'
import { Icone } from '../../ui/Icone'
import { cheminQuestion, cheminTag } from '../../ui/libelleEcran'
import { useNavigation } from '../../ui/Navigation'
import { guillemets, typo } from '../../ui/texte'
import { GestionTag, type FaitGestion } from './MenuTag'
import { nbQuestions } from './saisie'
import { FILTRES, filtreDuTag, lireFiltre, PAR_PAGE, repartition, type FiltreTag } from './vue'

/** Tag supprimé (ou inconnu) : chemin de sortie évident, comme `Introuvable` (Design D5, DT7). */
function TagIntrouvable() {
  const { aller } = useNavigation()
  return (
    <Ecran titre="Tag">
      <p>Ce tag n'existe plus.</p>
      <button type="button" className="btn btn-principal btn-plein" onClick={() => aller('/')}>
        Revenir à l'Accueil
      </button>
    </Ecran>
  )
}

/**
 * Vue d'un tag (`#/tags/:id`, CA-67, Design DT7) : « TAG », son nom, « N questions », filtres « Toutes · Pas
 * répondues · Je ne sais pas » (`aria-pressed`, désactivés à 0, gardés par tag en `sessionStorage`), puis ses
 * questions par ordre alphabétique avec leur n°1 ou leur état ; « Afficher plus » au-delà de 100. Un tag fusionné
 * entre-temps affiche la vue du tag qui le remplace, avec une note. « ⋯ » dans l'en-tête : Renommer · Fusionner
 * avec… · Supprimer… (T7, I4) ; après une fusion on arrive sur la vue du tag cible (à la place de celle-ci dans la
 * pile), après une suppression on revient à l'écran précédent.
 */
export function VueTag({ id }: { id: string }) {
  const etat = useDonnees()
  const tag = tagActif(etat, id)
  if (!tag) return <TagIntrouvable />
  const demande = etat.tags.get(id)
  return <Vue key={tag.id} tag={tag} fusionne={demande && demande.id !== tag.id ? demande : undefined} />
}

function Vue({ tag, fusionne }: { tag: Tag; fusionne?: Tag }) {
  const etat = useDonnees()
  const { aller, remplacer, retour } = useNavigation()
  const [menu, setMenu] = useState(false)
  const boutonMenu = useRef<HTMLButtonElement>(null)
  /** Focus à rendre au « ⋯ » après la fermeture (voir `EcranTags` : la `Feuille` le perd d'une étape à l'autre). */
  const rendreFocus = useRef(false)
  const garde = useMemo(() => filtreDuTag(tag.id), [tag.id])
  const questions = questionsDuTag(etat, tag.id)
  const groupes = useMemo(() => repartition(etat, questions), [etat, questions])
  const [filtre, setFiltre] = useState<FiltreTag>(() => {
    const f = lireFiltre(garde.lire())
    return groupes[f].length ? f : 'toutes'
  })
  const [limite, setLimite] = useState(PAR_PAGE)
  const [annonce, setAnnonce] = useState('')
  const liste = useRef<HTMLUListElement>(null)
  const aFocaliser = useRef<number | null>(null)

  // Filtre qui tombe à 0 sous les yeux de l'utilisateur (la dernière question a reçu une réponse) : retour à
  // « Toutes », annoncé (DT7). Ajusté pendant le rendu (pas d'effet : pas d'affichage intermédiaire vide).
  if (filtre !== 'toutes' && groupes[filtre].length === 0) {
    setFiltre('toutes')
    setAnnonce('Plus aucune question dans ce filtre.')
  }

  useEffect(() => garde.ecrire(filtre === 'toutes' ? '' : filtre), [filtre, garde])

  // « Afficher plus » : focus sur la première nouvelle ligne.
  useLayoutEffect(() => {
    if (aFocaliser.current === null) return
    liste.current?.children[aFocaliser.current]?.querySelector('button')?.focus()
    aFocaliser.current = null
  }, [limite])

  function choisir(f: FiltreTag) {
    setFiltre(f)
    setLimite(PAR_PAGE)
    setAnnonce(nbQuestions(groupes[f].length).replace(/^aucune/, 'Aucune'))
  }

  function afficherPlus() {
    aFocaliser.current = limite
    setLimite((n) => n + PAR_PAGE)
  }

  // Après l'effet de fermeture de la `Feuille`.
  useEffect(() => {
    if (menu || !rendreFocus.current) return
    rendreFocus.current = false
    boutonMenu.current?.focus()
  })

  function fermerMenu() {
    rendreFocus.current = true
    setMenu(false)
  }

  function fait(f: FaitGestion) {
    if (f.type === 'renomme') return fermerMenu()
    setMenu(false)
    if (f.type === 'fusionne') remplacer(cheminTag(f.cible.id))
    else if (f.type === 'supprime') retour()
  }

  const menuEntete = (
    <button
      ref={boutonMenu}
      type="button"
      className="btn-icone btn-menu-tag"
      aria-label={`Actions pour le tag « ${tag.nom} »`}
      aria-haspopup="dialog"
      onClick={() => setMenu(true)}
    >
      ⋯
    </button>
  )

  const lignes = groupes[filtre]
  const visibles = lignes.slice(0, limite)

  return (
    <Ecran titre={tag.nom} titreEnPage droite={menuEntete}>
      <div className="tete-tag">
        <p className="etiquette">Tag</p>
        <h1 className="titre-page texte-libre" id="titre-ecran" tabIndex={-1}>
          {typo(tag.nom)}
        </h1>
        <p className="petit doux">{nbQuestions(questions.length)}</p>
      </div>
      {fusionne && (
        <p className="note texte-libre">
          {guillemets(fusionne.nom)} a été fusionné dans {guillemets(tag.nom)}.
        </p>
      )}
      {questions.length === 0 ? (
        <p className="note">Aucune question n'a ce tag. Ajoute-le depuis une question avec {guillemets('+ Tag')}.</p>
      ) : (
        <>
          <div role="group" aria-label="Filtrer" className="filtres-tag">
            {FILTRES.map((f) => {
              const n = groupes[f.id].length
              return (
                <button
                  key={f.id}
                  type="button"
                  className="btn btn-filtre"
                  aria-pressed={filtre === f.id}
                  disabled={n === 0}
                  onClick={() => choisir(f.id)}
                >
                  {f.libelle} ({n})
                </button>
              )
            })}
          </div>
          <p className="sr" role="status">
            {annonce}
          </p>
          <ul ref={liste} className="carte liste liste-vue-tag" aria-label={`Questions du tag ${tag.nom}`}>
            {visibles.map((q) => (
              <li key={q.id}>
                <button type="button" className="carte-q" onClick={() => aller(cheminQuestion(q.id))}>
                  <span className="corps">
                    <span className="lq texte-libre">{typo(q.texte)}</span>
                    <span>
                      <EtatQuestion etat={etat} questionId={q.id} />
                    </span>
                  </span>
                  <Icone nom="droite" />
                </button>
              </li>
            ))}
          </ul>
          {lignes.length > visibles.length && (
            <button type="button" className="btn btn-plein" onClick={afficherPlus}>
              Afficher plus ({lignes.length - visibles.length} restantes)
            </button>
          )}
        </>
      )}
      {menu && <GestionTag tag={tag} quitteApres onFait={fait} onFermer={fermerMenu} />}
    </Ecran>
  )
}
