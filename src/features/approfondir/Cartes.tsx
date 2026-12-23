import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { RACINE, type Proposition } from '../../db/types'
import type { ContexteApprofondir } from '../../domain/approfondir/prompt'
import { cle } from '../../domain/approfondir/analyse'
import { destination, etatCaseDepart, texteCaseDepart } from '../../domain/approfondir/precisions'
import { empechement, questionObjection } from '../../domain/approfondir/propositions'
import { questionActive } from '../../domain/questions'
import { classementEffectif, rang as rangDe } from '../../domain/classement'
import { fmtJourAnnee } from '../../domain/dates'
import type { Etat } from '../../domain/etat'
import { texteReponse } from '../../domain/reponses'
import { evaluationCourante, infoNiveau, sourcesAffichables, urlVerification } from '../../domain/science'
import { ChampTexte } from '../../ui/ChampTexte'
import { useDonnees } from '../../ui/Donnees'
import { Feuille } from '../../ui/Feuille'
import { Icone } from '../../ui/Icone'
import { IndicateurScience } from '../../ui/IndicateurScience'
import { SelecteurReponse } from '../../ui/Selecteur'
import { couper, surUneLigne, guillemets, typo } from '../../ui/texte'
import { FeuilleEvaluation } from '../science/FeuilleEvaluation'
import { TYPES } from './textes'

const court = (t: string, n = 48) => couper(surUneLigne(t), n)

export interface PropsCarte {
  p: Proposition
  k: number
  n: number
  ctx: ContexteApprofondir
  /** Rang qu'aurait une autre réponse acceptée (« Se rangera en dernier (n°X) »). */
  rangSiAcceptee?: number
  /** Après une décision (ou son annulation), le focus va sur cette carte. */
  focus: boolean
  onDecider: (decision: Proposition['decision']) => void
  onModifier: (p: Proposition) => void
}

/** « ta réponse n°1 « … » », « « … » », « tes grandes questions » (maquette l. 893-895). */
function libelleVisee(etat: Etat, reponseId: string | undefined): string {
  if (!reponseId || reponseId === RACINE) return 'tes grandes questions'
  const r = rangDe(etat, reponseId)
  const t = `« ${court(texteReponse(etat, reponseId), 40)} »`
  return r === 1 ? `ta réponse n°1 ${t}` : r ? `ta réponse n°${r} ${t}` : t
}

/** Résumé d'une carte décidée (« Acceptée ✓ — … »). */
function resumeDecide(etat: Etat, p: Proposition): string {
  if (p.type === 'contradiction') return `« ${court(texteReponse(etat, p.reponseVisee ?? ''), 24)} » ⟷ « ${court(texteReponse(etat, p.autreReponse ?? ''), 24)} »`
  if (p.type === 'science') {
    const r = p.reponseVisee ? rangDe(etat, p.reponseVisee) : null
    return `${r ? `Réponse n°${r}` : 'Réponse'} : ${p.niveau ? infoNiveau(p.niveau).libelle : '?'}`
  }
  return court(p.texte)
}

/** Feuille « Modifier le texte » d'une proposition (avant d'accepter). */
function FeuilleTexte({ p, onValider, onFermer }: { p: Proposition; onValider: (texte: string) => void; onFermer: () => void }) {
  const id = useId()
  const [texte, setTexte] = useState(p.texte)
  const [erreur, setErreur] = useState<string | undefined>()
  return (
    <Feuille titre="Modifier la proposition" onFermer={onFermer} bloquante={texte !== p.texte}>
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          if (!texte.trim()) return setErreur('À remplir.')
          onValider(texte.trim())
          onFermer()
        }}
      >
        <ChampTexte
          id={`${id}-t`}
          label="Texte"
          requis
          focus
          valeur={texte}
          erreur={erreur}
          onChange={(v) => {
            setTexte(v)
            setErreur(undefined)
          }}
        />
        <div className="rangee-btn">
          <button type="button" className="btn" onClick={onFermer}>
            Annuler
          </button>
          <button type="submit" className="btn btn-principal">
            Enregistrer
          </button>
        </div>
      </form>
    </Feuille>
  )
}

/** Carte repliée après décision : « Acceptée ✓ / Rejetée — … » + « Annuler » (le focus y va). */
function CarteDecidee({ p, focus, onAnnuler }: { p: Proposition; focus: boolean; onAnnuler: () => void }) {
  const etat = useDonnees()
  const bouton = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (focus) bouton.current?.focus()
  }, [focus])
  const resume = resumeDecide(etat, p)
  return (
    <li className="carte prop-faite">
      <p className="texte-libre">
        {p.decision === 'acceptee' ? <span className="ok">Acceptée ✓</span> : <span className="doux">Rejetée</span>} — {resume}
      </p>
      <button
        ref={bouton}
        type="button"
        className="btn-texte"
        aria-label={`Annuler la décision : ${p.decision === 'acceptee' ? 'acceptée' : 'rejetée'}, ${resume}`}
        onClick={onAnnuler}
      >
        Annuler
      </button>
    </li>
  )
}

/** Gabarit commun : entête, « existe déjà », corps, empêchement, Rejeter / Accepter. */
function Gabarit({
  p,
  k,
  n,
  titre,
  focus,
  libelleAccepter = 'Accepter',
  existe = 'existe déjà',
  departId,
  onDecider,
  children,
}: {
  p: Proposition
  k: number
  n: number
  titre: string
  focus: boolean
  libelleAccepter?: string
  /** Libellé de « existe déjà » (F5 : « existe déjà : c'est la question de départ »). */
  existe?: string
  /** F5 : question de départ des versions plus précises (empêchement si elle a disparu). */
  departId?: string
  onDecider: (d: Proposition['decision']) => void
  children: ReactNode
}) {
  const etat = useDonnees()
  const id = useId()
  const accepter = useRef<HTMLButtonElement>(null)
  const rejeter = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (focus) accepter.current?.focus()
  }, [focus])
  const empeche = empechement(p, etat, departId)
  // Contradiction déjà marquée : l'accepter ne ferait rien, un seul bouton « Rejeter » (Design, phase 2).
  const seulRejeter = p.existeDeja && p.type === 'contradiction'
  useEffect(() => {
    if (focus && seulRejeter) rejeter.current?.focus()
  }, [focus, seulRejeter])
  return (
    <li className="carte prop">
      <p className="prop-entete">
        <span>{titre}</span>
        <span>
          {k} sur {n}
        </span>
      </p>
      {p.existeDeja && (
        <p>
          <span className="tag petit doux">{existe}</span>
        </p>
      )}
      {children}
      {empeche && !seulRejeter && (
        <p className="petit prop-empeche" id={`${id}-e`}>
          {empeche}
        </p>
      )}
      <div className="rangee-btn prop-actions">
        <button
          ref={rejeter}
          type="button"
          className={p.existeDeja ? 'btn btn-principal' : 'btn'}
          onClick={() => onDecider('rejetee')}
        >
          Rejeter
        </button>
        {!seulRejeter && (
        <button
          ref={accepter}
          type="button"
          className={p.existeDeja ? 'btn' : 'btn btn-principal'}
          disabled={!!empeche}
          aria-describedby={empeche ? `${id}-e` : undefined}
          onClick={() => onDecider('acceptee')}
        >
          {libelleAccepter}
        </button>
        )}
      </div>
    </li>
  )
}

/**
 * Carte d'une proposition (CA-44 ; Design D4 « Cartes Accepter / Rejeter », maquette l. 891-903, schéma 5c).
 * Tout texte vient de l'IA : rendu comme texte brut, jamais interprété.
 */
export function CarteProposition(props: PropsCarte) {
  const { p, k, n, ctx, focus, onDecider, onModifier, rangSiAcceptee } = props
  const etat = useDonnees()
  const [feuille, setFeuille] = useState<'texte' | 'changer' | null>(null)
  if (p.decision) return <CarteDecidee p={p} focus={focus} onAnnuler={() => onDecider(null)} />
  if (p.type === 'science') return <CarteScienceProposition {...props} />

  const modifierTexte = (
    <button type="button" className="btn-texte petit" onClick={() => setFeuille('texte')}>
      Modifier le texte
    </button>
  )
  let titre = TYPES[p.type]
  let corps: ReactNode
  let existe: string | undefined
  if (p.type === 'precision') {
    // Carte allégée (CA-93, I2) : destination et tags sont dits une fois dans l'en-tête du groupe.
    const depart = questionActive(etat, ctx.questionId)
    if (p.existeDeja && depart && cle(depart.texte) === cle(p.texte)) existe = 'existe déjà : c’est la question de départ'
    corps = (
      <>
        <p className="prop-texte texte-libre">{guillemets(p.texte)}</p>
        {modifierTexte}
      </>
    )
  } else if (p.type === 'contradiction') {
    const qAutre = etat.reponses.get(p.autreReponse ?? '')?.questionId
    corps = (
      <>
        <p className="prop-texte texte-libre">
          Ta réponse {guillemets(court(texteReponse(etat, p.reponseVisee ?? ''), 60))} ⟷ {guillemets(texteReponse(etat, p.autreReponse ?? ''))}
        </p>
        <p className="petit doux texte-libre">
          {(qAutre && etat.questions.get(qAutre)?.texte) || ''}
          {p.explication ? ` — ${p.explication}` : ''}
        </p>
      </>
    )
  } else {
    if (p.type === 'objection') {
      const r = p.reponseVisee ? rangDe(etat, p.reponseVisee) : null
      if (r) titre = `${titre} à ta n°${r}`
    }
    corps = (
      <>
        <p className="prop-texte texte-libre">{guillemets(p.texte)}</p>
        {p.type === 'reponse' && p.source && (
          <p className="petit doux texte-libre">
            Source citée : {p.source}{' '}
            <span className="tag petit doux">
              <span aria-hidden="true">? </span>non vérifiée
            </span>
          </p>
        )}
        {p.type === 'question' && (
          <p className="petit doux texte-libre">
            Se rangera sous : {libelleVisee(etat, p.reponseVisee)}{' '}
            <button type="button" className="btn-texte petit" aria-label="Changer l’endroit où la ranger" onClick={() => setFeuille('changer')}>
              Changer
            </button>
          </p>
        )}
        {p.type === 'reponse' && (
          <p className="petit doux">
            Se rangera en dernier{rangSiAcceptee ? ` (n°${rangSiAcceptee})` : ''}. Tu réordonneras toi-même.
          </p>
        )}
        {p.type === 'objection' && (
          <p className="petit doux texte-libre">
            Deviendra la sous-question {guillemets(court(questionObjection(p.texte), 80))} sous {libelleVisee(etat, p.reponseVisee)}.
          </p>
        )}
        {modifierTexte}
      </>
    )
  }

  return (
    <>
      <Gabarit
        p={p}
        k={k}
        n={n}
        titre={titre}
        focus={focus}
        libelleAccepter={p.type === 'contradiction' ? 'Marquer contredit' : 'Accepter'}
        existe={existe}
        departId={p.type === 'precision' ? ctx.questionId : undefined}
        onDecider={onDecider}
      >
        {corps}
      </Gabarit>
      {feuille === 'texte' && (
        <FeuilleTexte p={p} onValider={(texte) => onModifier({ ...p, texte, modifiee: true })} onFermer={() => setFeuille(null)} />
      )}
      {feuille === 'changer' && (
        <SelecteurReponse
          titre="Ranger sous quelle réponse ?"
          exclure={p.reponseVisee ? [p.reponseVisee] : []}
          onChoisir={(r) => {
            onModifier({ ...p, reponseVisee: r })
            setFeuille(null)
          }}
          onFermer={() => setFeuille(null)}
          avant={
            ctx.visee !== null || p.reponseVisee !== RACINE ? (
              <button
                type="button"
                className="btn btn-plein"
                onClick={() => {
                  onModifier({ ...p, reponseVisee: RACINE })
                  setFeuille(null)
                }}
              >
                Dans mes grandes questions
              </button>
            ) : undefined
          }
        />
      )}
    </>
  )
}

/**
 * Carte « Ce qu'en dit la science » (CA-S5, Design D9.5, schéma 10e) : réponse visée (ou « À quelle réponse ? »),
 * niveau proposé et actuel, justification, sources « non vérifiées » + « Vérifier », avertissement, Modifier,
 * Rejeter / Accepter. Accepter crée une évaluation `ia` (`ia_modifiee` si modifiée) à « Terminer ».
 */
function CarteScienceProposition({ p, k, n, ctx, focus, onDecider, onModifier }: PropsCarte) {
  const etat = useDonnees()
  const id = useId()
  const [feuille, setFeuille] = useState(false)
  const visee = p.reponseVisee && etat.reponses.get(p.reponseVisee) && !etat.reponses.get(p.reponseVisee)!.supprimeLe ? p.reponseVisee : undefined
  const r = visee ? rangDe(etat, visee) : null
  const actuelle = visee ? evaluationCourante(etat, visee) : undefined
  const niveauActuel = actuelle?.niveau ?? 'non_evalue'
  const sources = sourcesAffichables(p.sources ?? [])
  const choix = classementEffectif(etat, ctx.questionId).ordre.filter((x) => x !== '?')

  return (
    <>
      <Gabarit p={p} k={k} n={n} titre={TYPES.science} focus={focus} onDecider={onDecider}>
        {visee ? (
          <p className="prop-texte texte-libre">
            {r ? `Réponse n°${r}` : 'Réponse'} : {guillemets(texteReponse(etat, visee))}
          </p>
        ) : (
          <div>
            <label className="lab" htmlFor={`${id}-rep`}>
              À quelle réponse ?
            </label>
            <select
              id={`${id}-rep`}
              className="champ"
              value=""
              onChange={(e) => e.target.value && onModifier({ ...p, reponseVisee: e.target.value })}
            >
              <option value="">Choisir…</option>
              {choix.map((x, i) => (
                <option key={x} value={x}>
                  n°{i + 1} : {court(texteReponse(etat, x), 60)}
                </option>
              ))}
            </select>
          </div>
        )}
        <dl className="sc-compare">
          <div>
            <dt>Proposé :</dt>
            <dd>
              {p.niveau ? (
                <IndicateurScience niveau={p.niveau} long sansPrefixe />
              ) : (
                <>
                  <span className="texte-libre">Niveau non reconnu{p.niveauTexte ? ` : « ${p.niveauTexte} »` : ''}</span>{' '}
                  <button type="button" className="btn-texte petit" disabled={!visee} onClick={() => setFeuille(true)}>
                    Choisir le niveau
                  </button>
                </>
              )}
            </dd>
          </div>
          {visee && (
            <div>
              <dt>Actuel :</dt>
              <dd>
                <IndicateurScience niveau={niveauActuel} long afficherNonEvalue sansPrefixe />
                {actuelle && niveauActuel !== 'non_evalue' && <span className="doux"> · {fmtJourAnnee(actuelle.creeLe)}</span>}
              </dd>
            </div>
          )}
        </dl>
        {visee && p.niveau && p.niveau === niveauActuel && (
          <p className="petit doux">Même niveau que maintenant : accepter met à jour la justification, les sources et la date.</p>
        )}
        {p.justification && <p className="citation texte-libre">{guillemets(p.justification)}</p>}
        {sources.length ? (
          <div>
            <p className="sc-sous-titre">Sources</p>
            <ul className="sc-sources">
              {sources.map((s, i) => (
                <li key={i} className="sc-source">
                  {s.url ? (
                    <a className="sc-lien texte-libre" href={s.url} target="_blank" rel="noopener noreferrer">
                      {s.texte}
                      <span className="sr"> (lien externe)</span>
                    </a>
                  ) : (
                    <span className="texte-libre">{s.texte}</span>
                  )}
                  <span className="sc-a-verifier">
                    {!s.verifiee && (
                      <span className="tag petit doux">
                        <span aria-hidden="true">? </span>non vérifiée
                      </span>
                    )}
                    <a
                      className="btn"
                      href={urlVerification(s.texte)}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Vérifier « ${court(s.texte, 40)} » sur Google Scholar`}
                    >
                      Vérifier
                    </a>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <p className="petit doux">Sources : aucune</p>
        )}
        <p className="note note-ia">
          <Icone nom="info" petite /> L’IA peut se tromper et <strong>inventer des sources</strong> : vérifie avant d’accepter.
        </p>
        <button type="button" className="btn" disabled={!visee} onClick={() => setFeuille(true)}>
          Modifier
        </button>
      </Gabarit>
      {feuille && visee && (
        <FeuilleEvaluation
          cible="reponse"
          cibleId={visee}
          texte={texteReponse(etat, visee)}
          onFermer={() => setFeuille(false)}
          proposition={{
            depart: { niveau: p.niveau ?? 'non_evalue', justification: p.justification ?? '', sources: p.sources ?? [] },
            onValider: (s) => onModifier({ ...p, niveau: s.niveau, justification: s.justification, sources: s.sources, modifiee: true }),
          }}
        />
      )}
    </>
  )
}

/**
 * En-tête du groupe « Versions plus précises » (CA-93, CA-94 ; DP7) : où iront les versions acceptées et ce qui est
 * repris, dit UNE fois ; case « Garder aussi la question de départ » (aide qui suit son état), ou la phrase « elle
 * reste » qui la remplace. Le passage de la case à « recevra la réponse acceptée » (décision sur une carte) est annoncé
 * (`role="status"`). Pas de « Tout accepter » (B choisit carte par carte).
 */
export function EnTetePrecisions({
  departId,
  n,
  propositions,
  garder,
  onGarder,
}: {
  departId: string
  n: number
  propositions: readonly Proposition[]
  garder: boolean
  onGarder: (v: boolean) => void
}) {
  const etat = useDonnees()
  const id = useId()
  const depart = questionActive(etat, departId)
  const dest = destination(etat, departId)
  const cas = depart ? etatCaseDepart(etat, departId, propositions) : null
  return (
    <li className="carte prop-groupe">
      <h2 className="section-titre">Versions plus précises ({n})</h2>
      {!depart || !dest ? (
        <p className="petit prop-empeche">La question de départ n’existe plus.</p>
      ) : (
        <>
          <p className="petit texte-libre">{typo(dest.phrase)}</p>
          {dest.endroits && (
            <ul className="petit texte-libre liste-endroits">
              {dest.endroits.map((e, i) => (
                <li key={i}>{typo(e)}</li>
              ))}
            </ul>
          )}
          {dest.suite && <p className="petit texte-libre">{typo(dest.suite)}</p>}
          {cas === 'case' && (
            <div>
              <label className="case">
                <input type="checkbox" checked={garder} aria-describedby={`${id}-aide`} onChange={(e) => onGarder(e.target.checked)} />
                <span>Garder aussi la question de départ</span>
              </label>
              <p className="petit doux aide-case texte-libre" id={`${id}-aide`}>
                {typo(texteCaseDepart('case', garder, depart.texte))}
              </p>
            </div>
          )}
          {cas === 'aReponses' && <p className="petit texte-libre">{typo(texteCaseDepart('aReponses', garder, depart.texte))}</p>}
          <div role="status">{cas === 'recevra' && <p className="petit texte-libre">{typo(texteCaseDepart('recevra', garder, depart.texte))}</p>}</div>
        </>
      )}
    </li>
  )
}
