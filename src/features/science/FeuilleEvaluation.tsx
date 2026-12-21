import { useId, useRef, useState } from 'react'
import { ecrire } from '../../db/ecrire'
import type { EvaluationScience, NiveauScience, Source } from '../../db/types'
import { ErreurAction, ErreurSource, evaluerScience, nettoyerSources, nettoyerTexte } from '../../domain/actions'
import { appliquer } from '../../domain/etat'
import { evaluationCourante, NIVEAUX, urlVerification } from '../../domain/science'
import { ChampTexte } from '../../ui/ChampTexte'
import { useAttendreEtat, useDonnees } from '../../ui/Donnees'
import { Feuille } from '../../ui/Feuille'
import { Icone } from '../../ui/Icone'
import { GlypheScience } from '../../ui/IndicateurScience'
import { couper, surUneLigne, guillemets } from '../../ui/texte'
import { useToast } from '../../ui/Toast'
import { brouillonInitial, memeBrouillon, sourcesSaisies, type Brouillon, type Depart } from './brouillon'
import { messageApresEvaluation } from './messages'

interface Props {
  cible: EvaluationScience['cible']
  cibleId: string
  /** Texte évalué, rappelé en haut (2 lignes max). */
  texte: string
  onFermer: () => void
  /**
   * Mode « proposition » (Approfondir, carte SCIENCE, D9.5) : la feuille part de cet avis et RIEN n'est écrit ;
   * la saisie validée est rendue à `onValider` (l'écriture se fera à « Terminer », origine `ia_modifiee`).
   */
  proposition?: { depart: Depart; onValider: (saisie: { niveau: NiveauScience; justification: string; sources: Source[] }) => void }
}

/**
 * Feuille d'évaluation (CA-S2, Design D9.4) : grande feuille, bloquante dès que quelque chose a été saisi ;
 * en-tête « Annuler » · titre · « Enregistrer » (toujours visible au-dessus du clavier). 7 niveaux en boutons
 * radio natifs, justification, sources (lien http(s) seulement, « Vérifier » sur Google Scholar).
 * Enregistrer = une nouvelle évaluation datée (ajout seul).
 */
export function FeuilleEvaluation({ cible, cibleId, texte, onFermer, proposition }: Props) {
  const etat = useDonnees()
  const toast = useToast()
  const attendre = useAttendreEtat()
  const id = useId()
  const [initial] = useState(() => brouillonInitial(proposition ? proposition.depart : evaluationCourante(etat, cibleId)))
  const [b, setB] = useState<Brouillon>(initial)
  const [erreurs, setErreurs] = useState<Record<number, string>>({})
  const [echec, setEchec] = useState<string | undefined>()
  const prochaineCle = useRef(initial.sources.length)
  const champsUrl = useRef(new Map<number, HTMLInputElement>())
  const champsTexte = useRef(new Map<number, HTMLInputElement>())
  const ajouter = useRef<HTMLButtonElement>(null)
  const enCours = useRef(false)
  const modifie = !memeBrouillon(b, initial)

  const majSource = (cle: number, champ: 'texte' | 'url', v: string) => {
    setB((x) => ({ ...x, sources: x.sources.map((s) => (s.cle === cle ? { ...s, [champ]: v } : s)) }))
    if (champ === 'url') setErreurs(({ [cle]: _retire, ...reste }) => reste)
  }

  function ajouterSource() {
    const cle = prochaineCle.current++
    setB((x) => ({ ...x, sources: [...x.sources, { cle, texte: '', url: '' }] }))
    // Focus sur le nouveau champ une fois affiché.
    setTimeout(() => champsTexte.current.get(cle)?.focus(), 0)
  }

  function retirerSource(cle: number) {
    setB((x) => ({ ...x, sources: x.sources.filter((s) => s.cle !== cle) }))
    setErreurs(({ [cle]: _retire, ...reste }) => reste)
    ajouter.current?.focus()
  }

  async function enregistrer() {
    if (enCours.current || !b.niveau) return
    enCours.current = true
    try {
      if (proposition) {
        const sources = nettoyerSources(sourcesSaisies(b.sources))
        proposition.onValider({ niveau: b.niveau, justification: nettoyerTexte(b.justification), sources })
        onFermer()
        return
      }
      const ecritures = evaluerScience(etat, cible, cibleId, { niveau: b.niveau, justification: b.justification, sources: sourcesSaisies(b.sources) })
      const message = messageApresEvaluation(etat, ecritures.length ? appliquer(ecritures, etat) : etat)
      if (ecritures.length) {
        await ecrire(ecritures)
        await attendre(ecritures)
      }
      onFermer()
      if (ecritures.length) toast(message.texte, message.duree ? { duree: message.duree } : undefined)
    } catch (e) {
      // Verrou gardé après un succès : la feuille se ferme, un 2e tap avant le nouvel affichage ne doit rien refaire.
      enCours.current = false
      if (e instanceof ErreurSource) {
        const ligne = b.sources[e.index]
        if (ligne) {
          setErreurs({ [ligne.cle]: e.message })
          champsUrl.current.get(ligne.cle)?.focus()
        }
      } else setEchec(e instanceof ErreurAction ? e.message : 'Pas enregistré. Réessaie.')
    }
  }

  return (
    <Feuille
      titre="Ce qu'en dit la science"
      onFermer={onFermer}
      bloquante={modifie}
      grande
      gauche={
        <button type="button" className="btn-texte" onClick={onFermer}>
          Annuler
        </button>
      }
      droite={
        <button
          type="button"
          className="btn btn-principal"
          disabled={!b.niveau}
          aria-describedby={b.niveau ? undefined : `${id}-choisir`}
          onClick={() => void enregistrer()}
        >
          {proposition ? 'Valider' : 'Enregistrer'}
        </button>
      }
    >
      {!b.niveau && (
        <p className="petit doux sc-choisir" id={`${id}-choisir`}>
          {proposition ? 'Choisis un niveau pour valider.' : 'Choisis un niveau pour enregistrer.'}
        </p>
      )}
      <p className="citation texte-libre sc-rappel">{guillemets(couper(surUneLigne(texte), 140))}</p>
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          void enregistrer()
        }}
      >
        <fieldset className="sc-niveaux">
          <legend className="section-titre">Niveau</legend>
          {NIVEAUX.map((n) => (
            <label key={n.code} className={n.code === 'hors_science' ? 'sc-choix sc-choix-separe' : 'sc-choix'}>
              <input
                type="radio"
                name={`${id}-niveau`}
                value={n.code}
                checked={b.niveau === n.code}
                onChange={() => setB((x) => ({ ...x, niveau: n.code }))}
              />
              <span className="sc-choix-corps">
                <span className="sc-choix-titre">
                  <GlypheScience niveau={n.code} />
                  <span className={n.code === 'contraire' ? 'sc-lib-contraire' : undefined}>
                    {n.libelle}
                    {n.code === 'non_evalue' && ' (remettre à zéro)'}
                  </span>
                </span>
                <span className="petit doux">{n.explication}</span>
                {n.exemple && <span className="petit doux">{n.exemple}</span>}
              </span>
            </label>
          ))}
        </fieldset>
        <ChampTexte
          id={`${id}-justif`}
          label="Justification"
          valeur={b.justification}
          onChange={(v) => setB((x) => ({ ...x, justification: v }))}
          aide="Une ou deux phrases : sur quoi tu t'appuies. Si la réponse mêle un fait et un choix de valeurs, évalue le fait."
        />
        <fieldset className="sc-sources-saisie">
          <legend className="lab">
            Sources<span className="doux"> (facultatif)</span>
          </legend>
          {b.sources.map((s, i) => {
            const n = i + 1
            const err = erreurs[s.cle]
            return (
              <div key={s.cle} className="sc-source-saisie">
                <label className="lab" htmlFor={`${id}-s${s.cle}`}>
                  Source {n} : auteur, titre, année
                </label>
                <input
                  id={`${id}-s${s.cle}`}
                  ref={(el) => {
                    if (el) champsTexte.current.set(s.cle, el)
                    else champsTexte.current.delete(s.cle)
                  }}
                  className="champ"
                  type="text"
                  lang="fr"
                  value={s.texte}
                  onChange={(e) => majSource(s.cle, 'texte', e.target.value)}
                />
                <label className="lab" htmlFor={`${id}-u${s.cle}`}>
                  Lien<span className="doux"> (facultatif)</span>
                </label>
                <input
                  id={`${id}-u${s.cle}`}
                  ref={(el) => {
                    if (el) champsUrl.current.set(s.cle, el)
                    else champsUrl.current.delete(s.cle)
                  }}
                  className="champ"
                  type="url"
                  inputMode="url"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  placeholder="https://…"
                  value={s.url}
                  aria-invalid={!!err}
                  aria-describedby={err ? `${id}-e${s.cle}` : undefined}
                  onChange={(e) => majSource(s.cle, 'url', e.target.value)}
                />
                {err && (
                  <p className="erreur-champ" id={`${id}-e${s.cle}`}>
                    {err}
                  </p>
                )}
                <div className="rangee-btn sc-source-actions">
                  {s.texte.trim() && (
                    <a
                      className="btn"
                      href={urlVerification(s.texte)}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Vérifier la source ${n} sur Google Scholar`}
                    >
                      Vérifier
                    </a>
                  )}
                  <button type="button" className="btn btn-danger" aria-label={`Retirer la source ${n}`} onClick={() => retirerSource(s.cle)}>
                    Retirer
                  </button>
                </div>
              </div>
            )
          })}
          <button ref={ajouter} type="button" className="btn-texte" onClick={ajouterSource}>
            <Icone nom="plus" petite /> Ajouter une source
          </button>
        </fieldset>
        <p className="petit doux">
          {proposition
            ? 'Rien n’est enregistré ici : ton avis modifié le sera si tu acceptes la carte puis touches « Terminer ».'
            : "Ton évaluation est datée. L'ancienne reste dans l'historique."}
        </p>
        {echec && (
          <p className="erreur-champ" role="alert">
            {echec}
          </p>
        )}
      </form>
    </Feuille>
  )
}
