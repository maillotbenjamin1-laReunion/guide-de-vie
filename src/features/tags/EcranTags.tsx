import { useEffect, useMemo, useRef, useState } from 'react'
import type { Tag } from '../../db/types'
import { compteurs, doublonsDeNom, tagsActifs } from '../../domain/tags'
import { ChampRecherche } from '../../ui/ChampRecherche'
import { useDonnees } from '../../ui/Donnees'
import { Ecran } from '../../ui/Ecran'
import { cheminTag } from '../../ui/libelleEcran'
import { useNavigation } from '../../ui/Navigation'
import { guillemets, surUneLigne, typo } from '../../ui/texte'
import { paireDoublon, voisin } from './gestion'
import { GestionTag, type EtapeGestion, type FaitGestion } from './MenuTag'
import { nbQuestions } from './saisie'
import { filtreTagsGarde } from './acces'
import { filtrerTags, nbTags, SEUIL_FILTRE_TAGS } from './vue'

/**
 * Écran Tags (`#/tags`, CA-68 à CA-71, Design DT8) : tous les tags actifs par ordre alphabétique avec leur nombre de
 * questions (0 compris) ; toucher un tag ouvre sa vue, son « ⋯ » ouvre le menu Renommer · Fusionner avec… ·
 * Supprimer… (T7). Au-delà de 20 tags, « Filtrer les tags » (I4). Les doublons de nom (après une fusion de deux
 * appareils) sont signalés en tête avec « Les fusionner » et marqués « (en double) ». Après la disparition d'une
 * ligne (fusion, suppression), le focus va sur la ligne suivante, sinon la précédente, sinon le titre.
 */
export function EcranTags() {
  const etat = useDonnees()
  const { aller } = useNavigation()
  const tags = tagsActifs(etat)
  const nb = useMemo(() => compteurs(etat), [etat])
  const doublons = useMemo(() => doublonsDeNom(etat), [etat])
  const enDouble = useMemo(() => new Set(doublons.flat().map((t) => t.id)), [doublons])
  const [filtre, setFiltre] = useState(filtreTagsGarde.lire)
  const avecFiltre = tags.length > SEUIL_FILTRE_TAGS
  const visibles = avecFiltre ? filtrerTags(tags, filtre) : tags

  const [gestion, setGestion] = useState<{ tag: Tag; initiale: EtapeGestion } | null>(null)
  /**
   * À focaliser après la fermeture de la feuille : ligne d'un tag (son id), son « ⋯ » (`menu:<id>`), `titre`, ou rien
   * (la feuille rend le focus). Le « ⋯ » est focalisé ici et non par la `Feuille` : d'une étape à l'autre (menu →
   * Renommer…), la feuille suivante est déjà dans le DOM quand la précédente se ferme, l'écran est encore `inert` et
   * le focus rendu par la feuille se perd.
   */
  const focusApres = useRef<string | null>(null)

  useEffect(() => filtreTagsGarde.ecrire(filtre), [filtre])

  // Après l'effet de fermeture de la `Feuille` (qui rend le focus au « ⋯ », ou au titre s'il a disparu).
  useEffect(() => {
    const cible = focusApres.current
    if (cible === null || gestion) return
    focusApres.current = null
    const ligne =
      cible === 'titre'
        ? null
        : cible.startsWith('menu:')
          ? document.querySelector<HTMLElement>(`[data-menu-tag="${CSS.escape(cible.slice(5))}"]`)
          : document.querySelector<HTMLElement>(`[data-tag="${CSS.escape(cible)}"]`)
    ;(ligne ?? document.getElementById('titre-ecran'))?.focus({ preventScroll: false })
  })

  function fermer() {
    if (gestion?.initiale.type === 'menu') focusApres.current = `menu:${gestion.tag.id}`
    setGestion(null)
  }

  function fait(f: FaitGestion) {
    const t = gestion?.tag
    if (f.type === 'renomme') return fermer()
    if (t && f.type === 'supprime') focusApres.current = voisin(visibles.map((x) => x.id), t.id) ?? 'titre'
    else if (t && f.type === 'fusionne')
      focusApres.current = gestion.initiale.type === 'fusion' ? f.cible.id : (voisin(visibles.map((x) => x.id), t.id) ?? 'titre')
    setGestion(null)
  }

  if (tags.length === 0)
    return (
      <Ecran titre="Tags">
        <p className="note">Pas encore de tag. Ajoutes-en depuis une question avec {guillemets('+ Tag')}.</p>
      </Ecran>
    )

  return (
    <Ecran titre="Tags">
      <p className="petit doux">{nbTags(tags.length)}</p>
      {doublons.map((g) => (
        <div key={g[0].cle} className="note note-doublon">
          <p className="texte-libre">
            {g.length === 2 ? 'Deux tags' : `${g.length} tags`} s'appellent {guillemets(g[0].nom)}.
          </p>
          <button
            type="button"
            className="btn"
            onClick={() => {
              const { source, cible } = paireDoublon(etat, g)
              setGestion({ tag: source, initiale: { type: 'fusion', cible, doublon: true } })
            }}
          >
            Les fusionner
          </button>
        </div>
      ))}
      {avecFiltre && (
        <ChampRecherche id="filtre-tags" label="Filtrer les tags" exemple="Filtrer les tags…" valeur={filtre} onChange={setFiltre} />
      )}
      {avecFiltre && (
        <p className="sr" aria-live="polite">
          {filtre.trim() ? (visibles.length ? nbTags(visibles.length) : 'Aucun tag.') : ''}
        </p>
      )}
      {visibles.length === 0 ? (
        <p className="note texte-libre">Aucun tag pour {guillemets(surUneLigne(filtre.trim()))}.</p>
      ) : (
        <ul className="carte liste liste-tags" aria-label="Tes tags">
          {visibles.map((t) => (
            <li key={t.id} className="ligne-avec-menu">
              <button type="button" className="ligne-lien ligne-tag" data-tag={t.id} onClick={() => aller(cheminTag(t.id))}>
                <span className="lt-nom">
                  {typo(t.nom)}
                  {enDouble.has(t.id) && <span className="doux lt-double"> (en double)</span>}
                </span>
                <span className="petit doux lt-nb">{nbQuestions(nb.get(t.id) ?? 0)}</span>
              </button>
              <button
                type="button"
                className="btn-icone btn-menu-tag"
                aria-label={`Actions pour le tag « ${t.nom} »`}
                aria-haspopup="dialog"
                data-menu-tag={t.id}
                onClick={() => setGestion({ tag: t, initiale: { type: 'menu' } })}
              >
                ⋯
              </button>
            </li>
          ))}
        </ul>
      )}
      {gestion && (
        <GestionTag key={gestion.tag.id} tag={gestion.tag} initiale={gestion.initiale} onFait={fait} onFermer={fermer} />
      )}
    </Ecran>
  )
}
