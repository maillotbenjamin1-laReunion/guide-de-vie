import { useDeferredValue, useEffect, useMemo, useState } from 'react'
import type { Etat } from '../../domain/etat'
import { astucesTriees, soutiensDeLAstuce } from '../../domain/astuces'
import { indexRecherche, jetons } from '../../domain/recherche'
import { niveauCourant } from '../../domain/science'
import { ChampRecherche } from '../../ui/ChampRecherche'
import { useDonnees } from '../../ui/Donnees'
import { Ecran } from '../../ui/Ecran'
import { Icone } from '../../ui/Icone'
import { IndicateurScience } from '../../ui/IndicateurScience'
import { cheminAstuce } from '../../ui/libelleEcran'
import { useNavigation } from '../../ui/Navigation'
import { Surligne } from '../../ui/Surligne'
import { couper, surUneLigne, guillemets } from '../../ui/texte'
import { FormulaireAstuce } from './FormulaireAstuce'
import { filtreGarde, PAR_PAGE } from './textes'

/**
 * Ligne de la liste (schémas §8a) : situation, « → astuce », puis les déclencheurs en étiquettes, « soutient N » et
 * l'indicateur science compact du « pourquoi » (CA-S10, D9.2 ; rien si non évalué). Mots du filtre surlignés.
 */
function CorpsLigne({ etat, id, termes }: { etat: Etat; id: string; termes: readonly string[] }) {
  const a = etat.astuces.get(id)
  if (!a) return null
  const nb = soutiensDeLAstuce(etat, id).length
  const niveau = niveauCourant(etat, id)
  const meta = a.declencheurs.length > 0 || nb > 0 || niveau !== 'non_evalue'
  return (
    <span className="corps">
      <span className="lq texte-libre">
        <Surligne texte={surUneLigne(a.situation)} termes={termes} />
      </span>
      <span className="ast-fleche texte-libre">
        → <Surligne texte={couper(surUneLigne(a.astuce), 160)} termes={termes} />
      </span>
      {meta && (
        <span className="petit doux tags-ligne">
          {a.declencheurs.length > 0 && <span className="sr">Déclencheurs :</span>}
          {a.declencheurs.map((d) => (
            <span key={d} className="tag texte-libre">
              <Surligne texte={d} termes={termes} />
            </span>
          ))}
          {nb > 0 && <span>{`soutient ${nb} réponse${nb > 1 ? 's' : ''}`}</span>}
          {/* « · » avant l'indicateur s'il suit « soutient N » (Design, phase 2), comme dans la vue question. */}
          {nb > 0 && niveau !== 'non_evalue' && <span aria-hidden="true">·</span>}
          <IndicateurScience niveau={niveau} />
        </span>
      )}
    </span>
  )
}

/**
 * Onglet Astuces (CA-46, schémas §8a, maquette `ECRANS.astuces`) : « Astuces (N) » et « + Astuce » dans l'en-tête,
 * filtre (même moteur que Chercher : fautes, accents, préfixe, déclencheurs), liste des plus récentes aux plus
 * anciennes (par pertinence quand on filtre), chaque ligne ouvre la fiche.
 */
export function Astuces() {
  const etat = useDonnees()
  const { aller } = useNavigation()
  const [filtre, setFiltre] = useState(filtreGarde.lire)
  const differe = useDeferredValue(filtre)
  const [creation, setCreation] = useState(false)
  const [limite, setLimite] = useState(PAR_PAGE)
  const toutes = useMemo(() => astucesTriees(etat), [etat])
  const actif = jetons(differe).length > 0

  useEffect(() => filtreGarde.ecrire(filtre), [filtre])

  const lignes = useMemo(
    () =>
      actif
        ? indexRecherche(etat)
            .chercher(differe, { types: ['astuce'] })
            .map((t) => ({ id: t.id, termes: t.termes }))
        : toutes.map((a) => ({ id: a.id, termes: [] as readonly string[] })),
    [actif, differe, etat, toutes],
  )
  const visibles = lignes.slice(0, limite)

  const boutonNouvelle = (
    <button type="button" className="btn" aria-label="Nouvelle astuce" onClick={() => setCreation(true)}>
      <Icone nom="plus" petite /> Astuce
    </button>
  )

  return (
    <Ecran titre={`Astuces (${toutes.length})`} droite={boutonNouvelle}>
      {toutes.length === 0 ? (
        <div className="note">
          <p>Pas encore d'astuce. Une astuce, c'est : dans telle situation, faire ceci, parce que ça marche.</p>
          <button type="button" className="btn" onClick={() => setCreation(true)}>
            <Icone nom="plus" petite /> Astuce
          </button>
        </div>
      ) : (
        <>
          <ChampRecherche
            id="filtre-astuces"
            label="Filtrer les astuces"
            exemple="Filtrer les astuces…"
            valeur={filtre}
            onChange={(v) => {
              setFiltre(v)
              setLimite(PAR_PAGE)
            }}
          />
          <p className="sr" aria-live="polite">
            {actif ? (lignes.length === 0 ? 'Aucune astuce.' : `${lignes.length} astuce${lignes.length > 1 ? 's' : ''}.`) : ''}
          </p>
          {lignes.length === 0 ? (
            <p className="note texte-libre">Aucune astuce pour {guillemets(surUneLigne(differe))}.</p>
          ) : (
            <ul className="carte liste liste-astuces" aria-label="Tes astuces">
              {visibles.map((l) => (
                <li key={l.id}>
                  <button type="button" className="ligne-lien" onClick={() => aller(cheminAstuce(l.id))}>
                    <CorpsLigne etat={etat} id={l.id} termes={l.termes} />
                    <Icone nom="droite" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {lignes.length > visibles.length && (
            <button type="button" className="btn btn-plein" onClick={() => setLimite((n) => n + PAR_PAGE)}>
              Afficher plus ({lignes.length - visibles.length} autres)
            </button>
          )}
        </>
      )}
      {creation && <FormulaireAstuce onFermer={() => setCreation(false)} />}
    </Ecran>
  )
}
