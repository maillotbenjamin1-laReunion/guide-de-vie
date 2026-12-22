import { useId, useMemo, useState } from 'react'
import type { Tag } from '../../db/types'
import { compteurs, tagsActifs } from '../../domain/tags'
import { ChampRecherche } from '../../ui/ChampRecherche'
import { useDonnees } from '../../ui/Donnees'
import { Feuille } from '../../ui/Feuille'
import { guillemets, typo } from '../../ui/texte'
import { nbQuestions } from './saisie'
import { filtrerTags } from './vue'

/**
 * « Fusionner avec… » (CA-70, Design DT8) : grande feuille, champ « Chercher un tag » (filtre en mémoire, casse et
 * accents ignorés, comme « Filtrer les tags »), les autres tags actifs par ordre alphabétique avec leur compteur.
 * Pas de MiniSearch ici : 300 tags, une boucle suffit (spec 3).
 */
export function SelecteurTag({ source, onChoisir, onFermer }: { source: Tag; onChoisir: (t: Tag) => void; onFermer: () => void }) {
  const etat = useDonnees()
  const id = useId()
  const [requete, setRequete] = useState('')
  const nb = useMemo(() => compteurs(etat), [etat])
  const autres = useMemo(() => tagsActifs(etat).filter((t) => t.id !== source.id), [etat, source.id])
  const visibles = filtrerTags(autres, requete)

  return (
    <Feuille
      titre={`Fusionner ${guillemets(source.nom)} dans…`}
      onFermer={onFermer}
      grande
      decritPar={`${id}-aide`}
      droite={
        <button type="button" className="btn" onClick={onFermer}>
          Annuler
        </button>
      }
    >
      <p className="petit doux texte-libre" id={`${id}-aide`}>
        {guillemets(source.nom)} disparaîtra ; ses questions passeront dans le tag choisi.
      </p>
      <ChampRecherche
        id={`${id}-champ`}
        label="Chercher un tag"
        exemple="Chercher un tag…"
        valeur={requete}
        onChange={setRequete}
        focus
      />
      {visibles.length > 0 ? (
        <ul className="liste liste-tags" aria-label="Tags">
          {visibles.map((t) => (
            <li key={t.id}>
              <button type="button" className="ligne-lien ligne-tag" onClick={() => onChoisir(t)}>
                <span className="lt-nom">{typo(t.nom)}</span>
                <span className="petit doux lt-nb">{nbQuestions(nb.get(t.id) ?? 0)}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="petit doux selecteur-vide">Aucun tag trouvé.</p>
      )}
    </Feuille>
  )
}
