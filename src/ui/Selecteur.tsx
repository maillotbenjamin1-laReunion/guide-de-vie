/**
 * Sélecteurs réutilisables (Design D4 « Sélecteur ») : grande feuille avec un champ de recherche (focus),
 * 25 résultats au plus, même moteur que l'onglet Chercher (CA-51) : « Marquer une contradiction », « Soutenir une
 * réponse », « Ranger aussi sous… » et le rangement d'une idée en sous-question (réponse) ; « Accrocher une astuce »
 * (astuce, les plus récentes d'abord quand le champ est vide).
 */
import { useDeferredValue, useId, useMemo, useState, type ReactNode } from 'react'
import type { Etat } from '../domain/etat'
import { rangsDe, type TypeResultat } from '../domain/recherche'
import { ChampRecherche } from './ChampRecherche'
import { choixPour, type Choix } from './choix'
import { useDonnees } from './Donnees'
import { Feuille } from './Feuille'
import { CorpsAstuce, CorpsQuestion, CorpsReponse } from './Resultats'

export interface PropsSelecteur {
  titre: string
  /** Ids à ne pas proposer (la réponse elle-même, celles déjà liées…). */
  exclure?: readonly string[]
  onChoisir: (id: string) => void
  onFermer: () => void
  /** Choix supplémentaire affiché au-dessus du champ (« Dans mes grandes questions »…). */
  avant?: ReactNode
}

const AUCUN: readonly string[] = []

function Selecteur({
  titre,
  exclure = AUCUN,
  onChoisir,
  onFermer,
  avant,
  type,
  libelleChamp,
  aucun,
  corps,
}: PropsSelecteur & {
  type: TypeResultat
  libelleChamp: string
  aucun: string
  corps: (etat: Etat, c: Choix, rang: ReturnType<typeof rangsDe>) => ReactNode
}) {
  const etat = useDonnees()
  const id = useId()
  const [requete, setRequete] = useState('')
  const differee = useDeferredValue(requete)
  // Clé texte : un tableau `exclure` recréé à chaque rendu du parent ne relance pas la recherche.
  const cleExclure = exclure.join('\u0000')
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const exclus = useMemo(() => new Set(exclure), [cleExclure])
  const choix = useMemo(() => choixPour(etat, type, differee, exclus), [etat, type, differee, exclus])
  const rang = useMemo(() => rangsDe(etat), [etat])

  return (
    <Feuille
      titre={titre}
      onFermer={onFermer}
      grande
      droite={
        <button type="button" className="btn" onClick={onFermer}>
          Annuler
        </button>
      }
    >
      {avant}
      <ChampRecherche
        id={`${id}-champ`}
        label={libelleChamp}
        exemple={`${libelleChamp}…`}
        valeur={requete}
        onChange={setRequete}
        focus
      />
      {choix.length > 0 ? (
        <ul className="liste">
          {choix.map((c) => (
            <li key={c.id}>
              <button type="button" className="ligne-lien" onClick={() => onChoisir(c.id)}>
                {corps(etat, c, rang)}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="petit doux selecteur-vide">{aucun}</p>
      )}
    </Feuille>
  )
}

/** Choisir une réponse n'importe où (contradiction, soutien). */
export function SelecteurReponse(props: PropsSelecteur) {
  return (
    <Selecteur
      {...props}
      type="reponse"
      libelleChamp="Chercher une réponse"
      aucun="Aucune réponse trouvée."
      corps={(etat, c, rang) => <CorpsReponse etat={etat} id={c.id} termes={c.termes} rang={rang} />}
    />
  )
}

/** Choisir une question (grandes questions d'abord quand le champ est vide). */
export function SelecteurQuestion(props: PropsSelecteur) {
  return (
    <Selecteur
      {...props}
      type="question"
      libelleChamp="Chercher une question"
      aucun="Aucune question trouvée."
      corps={(etat, c) => <CorpsQuestion etat={etat} id={c.id} termes={c.termes} selecteur />}
    />
  )
}

/** Choisir une astuce (« Accrocher une astuce » depuis une réponse). */
export function SelecteurAstuce(props: PropsSelecteur) {
  return (
    <Selecteur
      {...props}
      type="astuce"
      libelleChamp="Chercher une astuce"
      aucun="Aucune astuce trouvée."
      corps={(etat, c) => <CorpsAstuce etat={etat} id={c.id} termes={c.termes} />}
    />
  )
}
