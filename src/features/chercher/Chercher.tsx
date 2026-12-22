import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { ecrire } from '../../db/ecrire'
import { ajouterIdee, ErreurAction } from '../../domain/actions'
import type { Etat } from '../../domain/etat'
import { grouper, indexRecherche, jetons, rangsDe, type Trouve, type TypeResultat } from '../../domain/recherche'
import { ChampRecherche } from '../../ui/ChampRecherche'
import { useDonnees } from '../../ui/Donnees'
import { Ecran } from '../../ui/Ecran'
import { Icone } from '../../ui/Icone'
import { usePrechargement } from '../../ui/chargeur'
import { cheminAstuce, cheminQuestion, cheminReponse, cheminTag } from '../../ui/libelleEcran'
import { useNavigation } from '../../ui/Navigation'
import { CorpsAstuce, CorpsQuestion, CorpsReponse, CorpsTag } from '../../ui/Resultats'
import { Surligne } from '../../ui/Surligne'
import { guillemets, INSECABLE, surUneLigne } from '../../ui/texte'
import { useToast } from '../../ui/Toast'
import { chargeurEcransTags } from '../tags/acces'
import { requeteGardee } from './requete'

/** Au-delà, un groupe est coupé (« … et N autres ») : la liste reste légère sur iPhone. */
export const MAX_PAR_GROUPE = 50

/** Écran ouvert par un résultat. */
const CHEMINS: Record<TypeResultat, (id: string) => string> = {
  astuce: cheminAstuce,
  tag: cheminTag,
  question: cheminQuestion,
  reponse: cheminReponse,
  idee: () => '/idees',
}

const TITRES: Record<TypeResultat, string> = {
  astuce: 'Astuces',
  tag: 'Tags',
  question: 'Questions',
  reponse: 'Réponses',
  idee: 'Idées à trier',
}

/**
 * Onglet Chercher (CA-48 à CA-51, schémas §8c) : le champ a le focus à l'ouverture, résultats à chaque frappe
 * (rendu différé : la frappe n'attend jamais l'affichage des résultats), groupés par type, mots trouvés surlignés.
 * Rien trouvé → « L'ajouter en idée ».
 */
export function Chercher() {
  const etat = useDonnees()
  const toast = useToast()
  const { aller } = useNavigation()
  const [requete, setRequete] = useState(requeteGardee.lire)
  const differee = useDeferredValue(requete)
  const [erreur, setErreur] = useState<string | undefined>()
  const champ = useRef<HTMLInputElement>(null)
  const enCours = useRef(false)
  // Le verrou n'est relâché qu'après l'affichage qui suit l'ajout (champ vidé) : un 2e tap traité avant ce rendu
  // lirait encore l'ancienne requête et ajouterait la même idée une deuxième fois.
  const [ajouts, setAjouts] = useState(0)
  useEffect(() => {
    enCours.current = false
  }, [ajouts])

  useEffect(() => requeteGardee.ecrire(requete), [requete])

  // Index préparé peu après l'ouverture (pas pendant l'animation du clavier) : la première lettre est immédiate.
  // Ensuite, seul ce qui change à chaque écriture est réindexé.
  useEffect(() => {
    const t = setTimeout(() => indexRecherche(etat), 300)
    return () => clearTimeout(t)
  }, [etat])

  const actif = jetons(differee).length > 0
  const groupes = useMemo(() => (actif ? grouper(indexRecherche(etat).chercher(differee), etat) : null), [actif, etat, differee])
  const total = groupes ? [...groupes.values()].reduce((n, g) => n + g.length, 0) : 0
  // Un tag trouvé ouvre sa vue (chunk paresseux) : préchargée pour qu'elle s'affiche sans attente.
  usePrechargement(chargeurEcransTags, (groupes?.get('tag')?.length ?? 0) > 0)

  async function ajouterEnIdee() {
    if (enCours.current) return
    enCours.current = true
    try {
      await ecrire(ajouterIdee(etat, requete))
      setErreur(undefined)
      setRequete('')
      setAjouts((n) => n + 1)
      toast('Ajoutée dans « Idées à trier »')
      champ.current?.focus()
    } catch (e) {
      enCours.current = false
      setErreur(e instanceof ErreurAction ? e.message : 'Pas enregistré. Réessaie.')
    }
  }

  const entete = (
    <header className="entete entete-recherche">
      <h1 className="sr" id="titre-ecran" tabIndex={-1}>
        Chercher
      </h1>
      <ChampRecherche
        id="recherche"
        label="Chercher"
        exemple="Chercher…"
        valeur={requete}
        onChange={(v) => {
          setRequete(v)
          setErreur(undefined)
        }}
        champRef={champ}
      />
    </header>
  )

  return (
    <Ecran titre="Chercher" entete={entete} focusOuverture={champ}>
      <p className="sr" aria-live="polite">
        {!actif ? '' : total === 0 ? 'Rien trouvé.' : `${total} résultat${total > 1 ? 's' : ''}.`}
      </p>
      {!groupes ? (
        <p className="note">
          Cherche dans tes questions, tags, réponses, astuces et idées. Les fautes de frappe et les accents sont tolérés : essaie
          « tranhcer ».
        </p>
      ) : total === 0 ? (
        <div className="note">
          <p className="texte-libre">Rien trouvé pour {guillemets(surUneLigne(differee))}.</p>
          <button type="button" className="btn rien-trouve-btn" onClick={() => void ajouterEnIdee()}>
            L'ajouter en idée
          </button>
          {erreur && (
            <p className="erreur-champ" role="alert">
              {erreur}
            </p>
          )}
        </div>
      ) : (
        // Au moins un résultat : les groupes vides sont masqués (Design, phase 2).
        [...groupes]
          .filter(([, trouves]) => trouves.length > 0)
          .map(([type, trouves]) => <Groupe key={type} type={type} trouves={trouves} etat={etat} ouvrir={aller} />)
      )}
    </Ecran>
  )
}

function Groupe({
  type,
  trouves,
  etat,
  ouvrir,
}: {
  type: TypeResultat
  trouves: readonly Trouve[]
  etat: Etat
  ouvrir: (chemin: string) => void
}) {
  const visibles = trouves.slice(0, MAX_PAR_GROUPE)
  const rang = useMemo(() => rangsDe(etat), [etat])
  const idTitre = `groupe-${type}`
  return (
    <section aria-labelledby={idTitre}>
      <h2 id={idTitre} className="section-titre">
        {TITRES[type]} ({trouves.length})
      </h2>
      {visibles.length > 0 && (
        <ul className="carte liste groupe-resultats">
          {visibles.map((t) => (
            <li key={t.id}>
              <button type="button" className="ligne-lien" onClick={() => ouvrir(CHEMINS[type](t.id))}>
                <Corps type={type} t={t} etat={etat} rang={rang} />
                <Icone nom="droite" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {trouves.length > visibles.length && (
        <p className="petit doux">
          … et {trouves.length - visibles.length} autres. Précise ta recherche pour les voir.
        </p>
      )}
    </section>
  )
}

function Corps({ type, t, etat, rang }: { type: TypeResultat; t: Trouve; etat: Etat; rang: ReturnType<typeof rangsDe> }) {
  switch (type) {
    case 'question':
      return <CorpsQuestion etat={etat} id={t.id} termes={t.termes} />
    case 'reponse':
      return <CorpsReponse etat={etat} id={t.id} termes={t.termes} rang={rang} />
    case 'idee':
      return (
        <span className="corps">
          <span className="texte-libre">
            «{INSECABLE}
            <Surligne texte={surUneLigne(etat.idees.get(t.id)?.texte ?? '')} termes={t.termes} />
            {INSECABLE}»
          </span>
        </span>
      )
    case 'astuce':
      return <CorpsAstuce etat={etat} id={t.id} termes={t.termes} />
    case 'tag':
      return <CorpsTag etat={etat} id={t.id} termes={t.termes} />
  }
}
