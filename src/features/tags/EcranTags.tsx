import { useEffect, useMemo, useState } from 'react'
import { compteurs, doublonsDeNom, tagsActifs } from '../../domain/tags'
import { ChampRecherche } from '../../ui/ChampRecherche'
import { useDonnees } from '../../ui/Donnees'
import { Ecran } from '../../ui/Ecran'
import { cheminTag } from '../../ui/libelleEcran'
import { useNavigation } from '../../ui/Navigation'
import { guillemets, surUneLigne, typo } from '../../ui/texte'
import { nbQuestions } from './saisie'
import { filtrerTags, filtreTagsGarde, nbTags, SEUIL_FILTRE_TAGS } from './vue'

/**
 * Écran Tags (`#/tags`, CA-68, Design DT8), en lecture (T5) : tous les tags actifs par ordre alphabétique avec leur
 * nombre de questions (0 compris) ; toucher un tag ouvre sa vue. Au-delà de 20 tags, « Filtrer les tags » (I4). Les
 * doublons de nom (après une fusion de deux appareils) sont signalés en tête et marqués « (en double) ». Le menu
 * « ⋯ » (Renommer, Fusionner, Supprimer) et « Les fusionner » arrivent à l'étape T7.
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

  useEffect(() => filtreTagsGarde.ecrire(filtre), [filtre])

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
        <p key={g[0].cle} className="note note-doublon texte-libre">
          {g.length === 2 ? 'Deux tags' : `${g.length} tags`} s'appellent {guillemets(g[0].nom)}.
        </p>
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
            <li key={t.id}>
              <button type="button" className="ligne-lien ligne-tag" onClick={() => aller(cheminTag(t.id))}>
                <span className="lt-nom">
                  {typo(t.nom)}
                  {enDouble.has(t.id) && <span className="doux lt-double"> (en double)</span>}
                </span>
                <span className="petit doux lt-nb">{nbQuestions(nb.get(t.id) ?? 0)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Ecran>
  )
}
