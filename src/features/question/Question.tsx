import { useEffect, useRef, useState } from 'react'
import { JSNP, RACINE } from '../../db/types'
import { parents, sousQuestions } from '../../domain/arbre'
import {
  ajouterSousQuestion,
  ErreurAction,
  estDernierEndroit,
  mettreDansGrandesQuestions,
  renommerQuestion,
  retablirReponse,
} from '../../domain/actions'
import { classementEffectif, reponsesActives } from '../../domain/classement'
import { soutiensDeLaReponse } from '../../domain/astuces'
import { liensDe } from '../../domain/contradictions'
import { questionDansFilVert } from '../../domain/filVert'
import { historiqueQuestion } from '../../domain/historique'
import { questionActive } from '../../domain/questions'
import { texteReponse } from '../../domain/reponses'
import { niveauCourant } from '../../domain/science'
import { contexteQuestion, libellesAriane } from '../../ui/ariane'
import { useDonnees } from '../../ui/Donnees'
import { Ecran } from '../../ui/Ecran'
import { Feuille } from '../../ui/Feuille'
import { Icone } from '../../ui/Icone'
import { IndicateurScience } from '../../ui/IndicateurScience'
import { cheminHistorique, cheminQuestion, cheminReponse } from '../../ui/libelleEcran'
import { useNavigation } from '../../ui/Navigation'
import { couper, surUneLigne, guillemets, typo } from '../../ui/texte'
import { useToast } from '../../ui/Toast'
import { Introuvable } from '../bientot/Bientot'
import { BoutonApprofondir } from '../approfondir/BoutonApprofondir'
import { Reordonner } from '../classement/Reordonner'
import { useEcritureControlee } from '../contradictions/ecritureControlee'
import { Attention } from '../contradictions/Marques'
import { FormulaireQuestion } from './FormulaireQuestion'
import { AIDE_PRECISER } from './preciser'
import { useOuvrirApprofondir } from '../approfondir/ouvrir'
import { FormulaireReponse } from './FormulaireReponse'
import { RangerAussiSous, RetirerDIci, SupprimerQuestion } from './Rangements'
import { useRetirerAilleurs } from './useRangements'
import { LignesSousQuestions } from './SousQuestions'
import { useVerrou } from '../../ui/verrou'
import { PasRepondue } from '../../ui/EtatQuestion'
import { TagsQuestion } from './TagsQuestion'
import { MaSituation } from './MaSituation'
import { VersionsPrecises } from './VersionsPrecises'
import { chargeurHistorique } from './accesHistorique'
import { usePrechargement } from '../../ui/chargeur'

type Feuilles =
  | { type: 'menu' }
  | { type: 'renommer' }
  | { type: 'rangerAussi' }
  | { type: 'dernier'; parentId: string }
  | { type: 'supprimer' }
  | { type: 'sousQuestion'; reponseId: string }
  | null

/** « ↔ Aussi sous » : les autres endroits où la question est rangée (CA-17, CA-26), chacun cliquable. */
function AussiSous({ id, ici }: { id: string; ici: string | null }) {
  const etat = useDonnees()
  const { aller } = useNavigation()
  const autres = parents(etat, id).filter((r) => r.parentId !== ici)
  if (!autres.length) return null
  return (
    <ul className="liste-aussi">
      {autres.map((r) => {
        const rep = etat.reponses.get(r.parentId)
        const q = rep && etat.questions.get(rep.questionId)
        return (
          <li key={r.id}>
            {r.parentId === RACINE ? (
              <button type="button" className="aussi" onClick={() => aller(cheminQuestion(id, RACINE))}>
                <Icone nom="partage" />
                <span className="corps">
                  Aussi dans <strong>tes grandes questions</strong>
                </span>
                <Icone nom="droite" petite />
              </button>
            ) : (
              <button type="button" className="aussi" onClick={() => aller(cheminReponse(r.parentId))}>
                <Icone nom="partage" />
                <span className="corps texte-libre">
                  Aussi sous : « {couper(surUneLigne(q?.texte ?? ''), 60)} › <strong>{couper(surUneLigne(texteReponse(etat, r.parentId)), 60)}</strong> »
                </span>
                <Icone nom="droite" petite />
              </button>
            )}
          </li>
        )
      })}
    </ul>
  )
}

/**
 * Vue d'une question (CA-17, CA-18) : fil d'Ariane du chemin d'arrivée (ou le plus court chemin), texte,
 * « ↔ Aussi sous », « Mes réponses » dans l'ordre effectif, numérotées, « Je ne sais pas encore » à sa place,
 * sous-questions dépliables (celles de la n°1 dépliées), « Réordonner », « + Ajouter une réponse »,
 * « Écartées (N) » repliée avec « Rétablir », « Historique ». Sans aucune réponse : « Pas encore répondue » (CA-58). Menu « ⋯ » : renommer, ranger aussi sous…,
 * retirer d'ici, supprimer (CA-26 à CA-29).
 * `parent` : l'endroit par lequel on est arrivé (route `/q/:id/sous/:parent`).
 */
export function Question({ id, parent }: { id: string; parent?: string }) {
  const etat = useDonnees()
  const nav = useNavigation()
  const { aller } = nav
  const toast = useToast()
  const ecrireControle = useEcritureControlee()
  const retirerAilleurs = useRetirerAilleurs()
  // L'écran reste monté : verrou relâché après l'affichage qui suit le succès (double tap).
  const verrou = useVerrou()
  const preciser = useOuvrirApprofondir()
  const [feuille, setFeuille] = useState<Feuilles>(null)
  const [echecMenu, setEchecMenu] = useState<string | undefined>()
  const [deplies, setDeplies] = useState<Record<string, boolean>>({})
  const [ajout, setAjout] = useState(false)
  const [reordonner, setReordonner] = useState(false)
  const [ecartOuvert, setEcartOuvert] = useState(false)
  const [erreurRetablir, setErreurRetablir] = useState<string | undefined>()
  /** Réponse qui vient d'être rétablie : quand elle a quitté les écartées, le focus est replacé. */
  const retablie = useRef<string | null>(null)
  const deplierEcartees = useRef<HTMLButtonElement>(null)
  /** Réponse dont on vient de fermer la feuille « Nouvelle sous-question » : la première sous-question remplace
   * le bouton d'origine par celui de la liste dépliée, le focus y est replacé (au lieu du titre). */
  const ajoutSous = useRef<string | null>(null)
  const q = questionActive(etat, id)
  const { ordre, ecartees } = classementEffectif(etat, id)
  // L'écran Historique est un chunk paresseux : préchargé ici pour s'ouvrir sans « Chargement… ».
  usePrechargement(chargeurHistorique)

  // La ligne rétablie disparaît : le focus revient sur « Écartées (N) », ou sur le titre s'il n'y en a plus.
  useEffect(() => {
    if (!retablie.current || ecartees.includes(retablie.current)) return
    retablie.current = null
    ;(deplierEcartees.current ?? document.getElementById('titre-ecran'))?.focus()
  })

  // Après la fermeture de la feuille (rendu suivant) : cet effet passe après le retour de focus de la feuille.
  useEffect(() => {
    const r = ajoutSous.current
    if (r === null || feuille) return
    ajoutSous.current = null
    const b = [...document.querySelectorAll<HTMLElement>('[data-ajout-sous]')].find((el) => el.dataset.ajoutSous === r)
    if (b && document.activeElement !== b) b.focus({ preventScroll: true })
  })

  if (!q) return <Introuvable />

  const filVert = questionDansFilVert(etat, id)
  const aucune = reponsesActives(etat, id).length === 0
  const classees = ordre.filter((x) => x !== JSNP)
  const changements = historiqueQuestion(etat, id).length
  // Le sommet de la pile est cet écran ; `parent` y est déjà (route) : le contexte en tient compte.
  const ctx = contexteQuestion(etat, nav.pile) ?? { chemin: [id], ici: parent ?? null }
  // Fil d'Ariane sans la question courante (déjà en titre), masqué s'il ne reste que « Accueil » (Design, phase 2).
  const ariane = libellesAriane(etat, ctx.chemin.slice(0, -1))
  const ici = ctx.ici
  const retirable = ici !== null && !(ici === RACINE && estDernierEndroit(etat, id, RACINE))
  const fermer = () => {
    setFeuille(null)
    setEchecMenu(undefined)
  }

  async function retirer() {
    if (ici === null) return
    if (estDernierEndroit(etat, id, ici)) return setFeuille({ type: 'dernier', parentId: ici })
    if (!verrou.prendre()) return
    try {
      const { issue, message } = await retirerAilleurs(id, ici)
      fermer()
      verrou.relacherApresAffichage()
      if (issue === 'ecrit' || issue === 'averti' || issue === 'garde') nav.retour()
      if (issue === 'ecrit') toast(message)
    } catch (e) {
      verrou.relacher()
      setEchecMenu(e instanceof ErreurAction ? e.message : 'Pas enregistré. Réessaie.')
    }
  }

  async function mettreEnGrandesQuestions() {
    if (!verrou.prendre()) return
    try {
      const message = 'Elle est dans tes grandes questions'
      // Sa n°1 entre dans le fil vert : simulée d'abord (CA-37).
      const issue = await ecrireControle(mettreDansGrandesQuestions(etat, id), { origine: { type: 'changement' }, message })
      fermer()
      verrou.relacherApresAffichage()
      if (issue === 'ecrit') toast(message)
    } catch (e) {
      verrou.relacher()
      setEchecMenu(e instanceof ErreurAction ? e.message : 'Pas enregistré. Réessaie.')
    }
  }

  async function retablir(rid: string) {
    if (!verrou.prendre()) return
    try {
      const ecritures = retablirReponse(etat, rid)
      retablie.current = rid
      const message = 'Rétablie en dernier du classement'
      const issue = await ecrireControle(ecritures, { origine: { type: 'changement', questionId: id }, message })
      if (issue === 'annule') retablie.current = null
      setErreurRetablir(undefined)
      verrou.relacherApresAffichage()
      if (issue === 'ecrit') toast(message)
    } catch (e) {
      verrou.relacher()
      retablie.current = null
      setErreurRetablir(e instanceof ErreurAction ? e.message : 'Pas enregistré. Réessaie.')
    }
  }

  return (
    <Ecran
      titre={q.texte}
      titreEnPage
      droite={
        <>
          <BoutonApprofondir cible={{ type: 'question', id }} />
          <button
            type="button"
            className="btn-icone btn-menu-q"
            aria-label="Actions pour cette question"
            onClick={() => setFeuille({ type: 'menu' })}
          >
            ⋯
          </button>
        </>
      }
    >
      {ariane.length > 1 && (
        <nav className="ariane" aria-label="Fil d'Ariane">
          <ol>
            {ariane.map((a, i) => (
              <li key={i}>{typo(a)}</li>
            ))}
          </ol>
        </nav>
      )}
      <h1 className="titre-page texte-libre" id="titre-ecran" tabIndex={-1}>
        {typo(q.texte)}
      </h1>
      <MaSituation questionId={id} />
      <TagsQuestion questionId={id} />
      {ici === null && (
        <div className="note">
          <p>Cette question n'est rangée nulle part (cela peut arriver après une fusion de deux appareils).</p>
          <button type="button" className="btn" onClick={() => void mettreEnGrandesQuestions()}>
            La mettre dans les grandes questions
          </button>
        </div>
      )}
      <AussiSous id={id} ici={ici} />
      <VersionsPrecises questionId={id} />
      {ici !== null && !filVert && (
        // Design, phase 2 : dire pourquoi sa n°1 n'est pas verte.
        <p className="note petit note-hors-fil">
          Hors de ton fil vert : elle est rangée sous une réponse qui n'est pas une n°1 (ici ou plus haut).
        </p>
      )}
      <section aria-labelledby="t-rep">
        <div className="titre-section">
          <div>
            <h2 id="t-rep" className="section-titre">
              Mes réponses
            </h2>
            {!aucune && <p className="petit doux">de la plus à la moins convaincante</p>}
          </div>
          {classees.length > 0 && (
            <button type="button" className="btn" onClick={() => setReordonner(true)}>
              Réordonner
            </button>
          )}
        </div>
        {aucune ? (
          // CA-58, DT2 : pas de ligne « ? Je ne sais pas encore » (rien à classer sans réponse), l'état à la place.
          <p className="carte rep-vide">
            <PasRepondue />
            <span className="petit doux">Écris ce que tu en penses, même provisoire.</span>
          </p>
        ) : (
        <ol className="carte liste liste-rep">
          {ordre.map((x, i) => {
            const tete = i === 0
            if (x === JSNP)
              return (
                <li key={JSNP} className="rep">
                  <div className="rep-ligne">
                    <span className="rang rang-jsnp" aria-hidden="true">
                      ?
                    </span>
                    <div className="rep-corps">
                      <p className="rep-texte jsnp">Je ne sais pas encore</p>
                      {tete && filVert && (
                        <p className="petit doux">Aucune réponse ne te convainc encore : ton fil vert affiche « ? » ici.</p>
                      )}
                    </div>
                  </div>
                </li>
              )
            const rang = classees.indexOf(x) + 1
            const vert = tete && filVert
            const ouvert = deplies[x] ?? tete
            const nbSous = sousQuestions(etat, x).length
            const liens = liensDe(etat, x)
            const actives = liens.filter((l) => l.active).length
            const niveau = niveauCourant(etat, x)
            const nbAstuces = soutiensDeLaReponse(etat, x).length
            const metas = [nbAstuces > 0, liens.length > 0, niveau !== 'non_evalue']
            const point = (k: number) => metas[k] && metas.slice(0, k).some(Boolean) && <span aria-hidden="true"> · </span>
            return (
              <li key={x} className={vert ? 'rep est-n1' : 'rep'}>
                <div className="rep-ligne">
                  <span className={tete ? (vert ? 'rang rang-n1' : 'rang rang-n1 hors-fil') : 'rang'} aria-hidden="true">
                    {rang}
                  </span>
                  <div className="rep-corps">
                    <button type="button" className="rep-texte-btn" onClick={() => aller(cheminReponse(x))}>
                      <span className="sr">{`Réponse n°${rang}${vert ? ', dans ton fil vert' : ''} :`}</span>{' '}
                      <span className="texte-libre">{texteReponse(etat, x)}</span>
                    </button>
                    {metas.some(Boolean) && (
                      // Astuces qui la soutiennent (CA-47), puis contradictions (CA-38, CA-39) : triangle orange si au
                      // moins une est active, sinon « (hors fil vert) ». Puis l'indicateur science compact (CA-S7, D9.2),
                      // séparés par « · » ; rien de ce qui est à zéro ou non évalué.
                      <p className="rep-meta">
                        {nbAstuces > 0 && `${nbAstuces} astuce${nbAstuces > 1 ? 's' : ''}`}
                        {point(1)}
                        {liens.length > 0 &&
                          (actives > 0 ? (
                            <Attention texte={`${liens.length} contradiction${liens.length > 1 ? 's' : ''}`} />
                          ) : (
                            `${liens.length} contradiction${liens.length > 1 ? 's' : ''} (hors fil vert)`
                          ))}
                        {point(2)}
                        <IndicateurScience niveau={niveau} />
                      </p>
                    )}
                    {nbSous === 0 ? (
                      // Pas de « Sous-questions (0) » (Design, phase 2) : seulement « + Sous-question » sur la n°1 ;
                      // pour les autres, depuis l'écran de la réponse.
                      tete && (
                        <button
                          type="button"
                          className="btn-texte btn-sous-q"
                          aria-label={`Sous-question sous la réponse n°${rang}`}
                          data-ajout-sous={x}
                          onClick={() => setFeuille({ type: 'sousQuestion', reponseId: x })}
                        >
                          <Icone nom="plus" petite /> Sous-question
                        </button>
                      )
                    ) : (
                      <>
                        <button
                          type="button"
                          className="btn-deplier"
                          aria-expanded={ouvert}
                          aria-controls={`sous-${i}`}
                          aria-label={`Sous-questions (${nbSous}) de la réponse n°${rang}`}
                          onClick={() => setDeplies((d) => ({ ...d, [x]: !ouvert }))}
                        >
                          <Icone nom={ouvert ? 'bas' : 'droite'} petite /> Sous-questions ({nbSous})
                        </button>
                        {ouvert && (
                          <ul className="sousq" id={`sous-${i}`}>
                            <LignesSousQuestions reponseId={x} />
                            <li>
                              <button
                                type="button"
                                className="btn-texte btn-sous-q"
                                aria-label={`Sous-question sous la réponse n°${rang}`}
                                data-ajout-sous={x}
                                onClick={() => setFeuille({ type: 'sousQuestion', reponseId: x })}
                              >
                                <Icone nom="plus" petite /> Sous-question
                              </button>
                            </li>
                          </ul>
                        )}
                      </>
                    )}
                  </div>
                </div>
              </li>
            )
          })}
        </ol>
        )}
        {aucune ? (
          <>
            <button type="button" className="btn btn-principal btn-plein btn-premiere" onClick={() => setAjout(true)}>
              <Icone nom="plus" petite /> Écrire ta première réponse
            </button>
            {/* F5 (CA-98 b, DP3) : alternative bordée, sous l'action principale ; absente dès qu'il y a une réponse. */}
            <button
              type="button"
              className="btn btn-plein btn-preciser"
              aria-describedby="aide-preciser"
              onClick={() => preciser.ouvrir({ type: 'question', id }, 'preciser')}
            >
              Préciser la question avec l’IA
            </button>
            <p className="petit doux" id="aide-preciser">
              Question trop vague ? {AIDE_PRECISER}
            </p>
          </>
        ) : (
          <button type="button" className="btn-texte" onClick={() => setAjout(true)}>
            <Icone nom="plus" petite /> Ajouter une réponse
          </button>
        )}
      </section>
      {ecartees.length > 0 && (
        <section aria-label="Réponses écartées">
          <button
            ref={deplierEcartees}
            type="button"
            className="btn-deplier"
            aria-expanded={ecartOuvert}
            aria-controls="liste-ecartees"
            onClick={() => setEcartOuvert((o) => !o)}
          >
            <Icone nom={ecartOuvert ? 'bas' : 'droite'} petite /> Écartées ({ecartees.length})
          </button>
          {ecartOuvert && (
            <div id="liste-ecartees">
              <p className="petit doux">Gardées pour l'historique, hors du classement.</p>
              <ul>
                {ecartees.map((x) => (
                  <li key={x} className="ecart-li">
                    <button type="button" className="rep-texte-btn" onClick={() => aller(cheminReponse(x))}>
                      <span className="sr">Réponse écartée :</span>{' '}
                      <span className="texte-libre">{texteReponse(etat, x)}</span>
                    </button>
                    <button
                      type="button"
                      className="btn"
                      aria-label={`Rétablir « ${couper(surUneLigne(texteReponse(etat, x)), 40)} »`}
                      onClick={() => void retablir(x)}
                    >
                      Rétablir
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {erreurRetablir && (
            <p className="erreur-champ" role="alert">
              {erreurRetablir}
            </p>
          )}
        </section>
      )}
      <div className="carte">
        <button type="button" className="ligne-lien" onClick={() => aller(cheminHistorique(id))}>
          <span className="corps">
            <span className="lq">Historique</span>
            <span className="petit doux">
              {changements === 0
                ? "Rien n'a encore changé"
                : `${changements} changement${changements > 1 ? 's' : ''} · ce que je pensais avant`}
            </span>
          </span>
          <Icone nom="droite" />
        </button>
      </div>
      {ajout && <FormulaireReponse questionId={id} onFermer={() => setAjout(false)} />}
      {feuille?.type === 'menu' && (
        <Feuille titre="Cette question" onFermer={fermer}>
          <p className="apercu-idee texte-libre">{typo(q.texte)}</p>
          <button type="button" className="btn btn-plein" data-focus onClick={() => setFeuille({ type: 'renommer' })}>
            Renommer
          </button>
          <button type="button" className="btn btn-plein" onClick={() => setFeuille({ type: 'rangerAussi' })}>
            Ranger aussi sous…
          </button>
          <button
            type="button"
            className="btn btn-plein"
            onClick={() => {
              fermer()
              preciser.ouvrir({ type: 'question', id }, 'preciser')
            }}
          >
            Préciser avec l’IA…
          </button>
          {retirable && (
            <>
              <button type="button" className="btn btn-plein" onClick={() => void retirer()}>
                {ici === RACINE ? 'Retirer des grandes questions' : "Retirer d'ici"}
              </button>
              {ici !== RACINE && (
                <p className="petit doux texte-libre">Ici : sous {guillemets(couper(surUneLigne(texteReponse(etat, ici)), 60))}</p>
              )}
            </>
          )}
          <button type="button" className="btn btn-plein btn-danger" onClick={() => setFeuille({ type: 'supprimer' })}>
            Supprimer la question…
          </button>
          {echecMenu && (
            <p className="erreur-champ" role="alert">
              {echecMenu}
            </p>
          )}
          <button type="button" className="btn-texte" onClick={fermer}>
            Fermer
          </button>
        </Feuille>
      )}
      {feuille?.type === 'renommer' && (
        <FormulaireQuestion
          titre="Renommer la question"
          bouton="Enregistrer"
          initial={q.texte}
          note={parents(etat, id).length > 1 ? 'Elle change à tous ses endroits.' : undefined}
          action={(e, t) => renommerQuestion(e, id, t)}
          messageOk="Question renommée"
          onFermer={fermer}
        />
      )}
      {feuille?.type === 'rangerAussi' && <RangerAussiSous questionId={id} onFermer={fermer} />}
      {feuille?.type === 'dernier' && (
        <RetirerDIci questionId={id} parentId={feuille.parentId} onFermer={fermer} onRetiree={nav.retour} />
      )}
      {feuille?.type === 'supprimer' && <SupprimerQuestion questionId={id} onFermer={fermer} onSupprimee={nav.retour} />}
      {feuille?.type === 'sousQuestion' && (
        <FormulaireQuestion
          titre="Nouvelle sous-question"
          bouton="Ajouter"
          note={`Sous ${guillemets(couper(surUneLigne(texteReponse(etat, feuille.reponseId)), 60))}`}
          action={(e, t) => ajouterSousQuestion(e, feuille.reponseId, t)}
          messageOk="Sous-question ajoutée"
          onFermer={() => {
            ajoutSous.current = feuille.reponseId
            fermer()
          }}
          onPreciser={(q) => preciser.ouvrir({ type: 'question', id: q }, 'preciser', { apresCreation: true })}
        />
      )}
      {preciser.feuille}
      {reordonner && <Reordonner questionId={id} onFermer={() => setReordonner(false)} />}
    </Ecran>
  )
}
