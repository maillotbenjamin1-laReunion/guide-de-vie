import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { enregistrerSession, supprimerSession } from '../../db/ecrire'
import { lireSession } from '../../db/etat'
import { ajouterRefus, lireRefus } from '../../db/refus'
import type { Proposition, SessionApprofondir, TypeProposition } from '../../db/types'
import { contexteApprofondir } from '../../domain/approfondir/prompt'
import {
  analyserContradictions,
  contexteContradictions,
  ecrituresContradictions,
  pairesExaminees,
  refusDeLaSession,
} from '../../domain/approfondir/contradictions'
import { contradictionsActives } from '../../domain/contradictions'
import { appliquer } from '../../domain/etat'
import { idContradiction } from '../../domain/ids'
import { analyser, ecrituresPropositions, marquerDoublons, ORDRE_TYPES, remplacementPrevu } from '../../domain/approfondir/propositions'
import { endroitsDe } from '../../domain/approfondir/precisions'
import { acceptablesEnLot, accepterEnLot, MIN_EN_LOT } from '../../domain/approfondir/lot'
import { aDuContenu, acceptees, decider, modeDe, nonTraitees, remplacer } from '../../domain/approfondir/session'
import { questionActive } from '../../domain/questions'
import { nombreClassees } from '../../domain/classement'
import { defilerALArrivee } from '../../ui/defilement'
import { useDonnees } from '../../ui/Donnees'
import { Feuille } from '../../ui/Feuille'
import { Icone } from '../../ui/Icone'
import { libelleEcran, lireChemin } from '../../ui/libelleEcran'
import { useNavigation } from '../../ui/Navigation'
import { couper, surUneLigne, guillemets, typo } from '../../ui/texte'
import { useToast } from '../../ui/Toast'
import { useEcritureControlee } from '../contradictions/ecritureControlee'
import { CHEMIN_CONTRADICTIONS } from '../contradictions/Marques'
import { LienRetour } from '../retour/LienRetour'
import { CarteContradiction } from './CarteContradiction'
import { CarteDecidee, CarteProposition, EnTetePrecisions } from './Cartes'
import { Etape1 } from './Etape1'
import { Etape1Contradictions } from './Etape1Contradictions'
import { Etape2, type ErreurAnalyse } from './Etape2'
import { lireReprise, oublierReprise } from './reprise'
import {
  annonceToutAccepte,
  ENTETE_RECHERCHE,
  MESSAGE_NON_CLOSE,
  messageFin,
  messageFinContradictions,
  sujetDe,
  texteCompte,
  texteDejaExaminees3,
  texteIgnorees,
  texteNonTraitees,
  texteRemplacement,
  texteTerminer,
  texteToutAccepter,
} from './textes'

/**
 * Écritures de la session en file : une seule à la fois, la plus récente l'emporte (une frappe = une demande).
 * `fermer` arrête la file et attend la fin de l'écriture en cours (avant de supprimer la session).
 */
function usePersistance(onEchec: () => void) {
  const file = useRef<{ suivante: SessionApprofondir | null; enCours: Promise<void> | null; fermee: boolean }>({
    suivante: null,
    enCours: null,
    fermee: false,
  })
  const echec = useRef(onEchec)
  useLayoutEffect(() => {
    echec.current = onEchec
  })
  const vider = useCallback(async () => {
    const f = file.current
    while (f.suivante && !f.fermee) {
      const s = f.suivante
      f.suivante = null
      try {
        await enregistrerSession(s)
      } catch {
        echec.current()
      }
    }
    f.enCours = null
  }, [])
  const enregistrer = useCallback(
    (s: SessionApprofondir) => {
      const f = file.current
      if (f.fermee) return
      f.suivante = s
      if (!f.enCours) f.enCours = vider()
    },
    [vider],
  )
  const fermer = useCallback(async () => {
    const f = file.current
    f.fermee = true
    f.suivante = null
    await f.enCours
    await supprimerSession()
  }, [])
  return { enregistrer, fermer }
}

type Confirmation = 'abandonner' | 'terminer' | 'reanalyser' | null

/** Refus mémorisés (CA-112) : un échec d'écriture est silencieux (au pire, une paire sera reproposée). */
async function memoriserRefus(ids: string[]): Promise<void> {
  try {
    await ajouterRefus(ids)
  } catch {
    // rien : la paire pourra revenir à une prochaine recherche
  }
}

/**
 * Écran Approfondir (CA-40 à CA-45, CA-S5 ; Design D1-4, D2 : plein écran, sans onglets) : copier (1/3) → coller
 * (2/3) → trier (3/3). La session est relue au démarrage (« Reprendre / Abandonner », CA-42) et écrite à chaque
 * changement. « Terminer » transforme les propositions acceptées en écritures, simulées d'abord (CA-37) : l'IA ne
 * change jamais le fil vert d'elle-même.
 * F6 : « Chercher avec l'IA » (cible `filvert`, mode `contradictions`, CA-106 à CA-112) passe par le même écran : 1/3
 * propre, 2/3 commune, 3/3 « Trier les paires » ; jamais « n'a plus d'objet ». Les refus de paires (les deux modes)
 * sont lus avec la session et mémorisés à « Terminer » (`db/refus.ts`).
 */
export function Approfondir() {
  const etat = useDonnees()
  const nav = useNavigation()
  const toast = useToast()
  const ecrireControle = useEcritureControlee()
  const [s, setS] = useState<SessionApprofondir | null>(null)
  const [refus, setRefus] = useState<ReadonlySet<string>>(() => new Set())
  const [statut, setStatut] = useState<'chargement' | 'aucune' | 'ok'>('chargement')
  const [reprise, setReprise] = useState(() => lireReprise() || nav.mouvement === 'initial')
  const [confirmation, setConfirmation] = useState<Confirmation>(null)
  const [erreur, setErreur] = useState<ErreurAnalyse | null>(null)
  const [echec, setEchec] = useState<string | undefined>()
  const [nonGardee, setNonGardee] = useState(false)
  const [focusCarte, setFocusCarte] = useState<string | null>(null)
  const courant = useRef<SessionApprofondir | null>(null)
  const enCours = useRef(false)
  const defile = useRef<HTMLElement>(null)
  const boutonTerminer = useRef<HTMLButtonElement>(null)
  const persistance = usePersistance(() => setNonGardee(true))

  useEffect(() => {
    oublierReprise()
    let vivant = true
    void Promise.all([lireSession(), lireRefus()]).then(([x, r]) => {
      if (!vivant) return
      courant.current = x
      setRefus(r)
      setS(x)
      setStatut(x ? 'ok' : 'aucune')
    })
    return () => {
      vivant = false
    }
  }, [])

  // Plus de session (terminée, abandonnée, ou retour ici après « Revoir ») : l'écran n'a plus d'objet.
  useEffect(() => {
    if (statut === 'aucune') nav.retour()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statut])

  const etape = s?.etape ?? 1
  // À chaque étape : en haut, focus sur le titre (Design D5 « Focus »).
  useLayoutEffect(() => {
    if (statut !== 'ok') return
    if (defile.current) defile.current.scrollTop = 0
    document.getElementById('titre-ecran')?.focus({ preventScroll: true })
  }, [etape, statut])

  const maj = useCallback(
    (f: (x: SessionApprofondir) => SessionApprofondir) => {
      const avant = courant.current
      if (!avant) return
      const apres = { ...f(avant), modifieLe: new Date().toISOString() }
      courant.current = apres
      setS(apres)
      persistance.enregistrer(apres)
    },
    [persistance],
  )

  const cibleSession = s?.cible
  // F6 : la recherche n'a ni question ni réponse cible (union de types : le compilateur garde les deux chemins à part).
  const recherche = cibleSession?.type === 'filvert'
  const cible = cibleSession && cibleSession.type !== 'filvert' ? cibleSession : null
  // Étape 1 : l'état actuel ; étapes 2 et 3 : les numéros et codes du texte copié.
  const ctxCopie = useMemo(() => (cible ? contexteApprofondir(etat, cible) : null), [etat, cible])
  const references = s?.references
  const ctx = useMemo(() => (cible ? contexteApprofondir(etat, cible, references) : null), [etat, cible, references])
  const ctxRechercheCopie = useMemo(() => (recherche ? contexteContradictions(etat) : null), [etat, recherche])
  const ctxRecherche = useMemo(() => (recherche ? contexteContradictions(etat, references) : null), [etat, recherche, references])
  // F6 (CA-112) : paires déjà examinées = refus de cet appareil + tous les liens « contredit » (même retirés).
  const examinees = useMemo(() => pairesExaminees(etat, refus), [etat, refus])

  async function quitter(message?: string) {
    await persistance.fermer()
    nav.retour()
    if (message) toast(message)
  }

  if (statut !== 'ok' || !s) return null

  const sujet = sujetDe(etat, s.cible)
  // F5 (CA-91, I5) : session ouverte par « … préciser avec l'IA » → « Préciser » sur les 3 étapes.
  const preciser = modeDe(s) === 'preciser'
  const garderDepart = s.garderDepart !== false
  const entete = (
    <header className="entete">
      <button
        type="button"
        className="btn-retour"
        aria-label={etape > 1 ? `Retour à l’étape ${etape - 1}` : `Retour : ${nav.precedent ? libelleEcran(nav.precedent, etat) : 'Accueil'}`}
        onClick={() => {
          setErreur(null)
          if (etape > 1) return maj((x) => ({ ...x, etape: (etape - 1) as 1 | 2 }))
          if (aDuContenu(s)) return setConfirmation('abandonner')
          void quitter()
        }}
      >
        <Icone nom="retour" />
        <span>Retour</span>
      </button>
      <div className="entete-titre">
        <span className="entete-label">{preciser ? 'Préciser' : recherche ? 'Contradictions' : 'Approfondir'}</span>
      </div>
      <span className="etape" aria-label={`Étape ${etape} sur 3`}>
        {etape}/3
      </span>
    </header>
  )

  // La cible n'existe plus (supprimée, « Tout remplacer », fusion) : rien à approfondir. Jamais pour la recherche F6.
  if (!sujet || (!recherche && (!ctxCopie || !ctx)))
    return (
      <>
        {entete}
        <main className="defile" ref={defile}>
          <h1 className="titre-page" id="titre-ecran" tabIndex={-1}>
            Cet approfondissement n’a plus d’objet
          </h1>
          <p>
            {s.cible.type === 'question' ? 'La question' : 'La réponse'} que tu approfondissais n’existe plus (supprimée, ou remplacée par
            une sauvegarde).
          </p>
          <button type="button" className="btn btn-principal btn-plein" onClick={() => void quitter('Approfondissement abandonné')}>
            Abandonner
          </button>
          <LienRetour />
        </main>
      </>
    )

  function analyserTexte(force = false) {
    const x = courant.current!
    if (!x.texteColle.trim()) return setErreur('vide')
    if (!force && x.propositions.some((p) => p.decision)) return setConfirmation('reanalyser')
    const a = recherche ? analyserContradictions(x.texteColle, ctxRecherche!, etat, examinees) : analyser(x.texteColle, ctx!, etat, examinees)
    if (!a.propositions.length) {
      if (a.promptRecolle) return setErreur('prompt')
      // « Rien de nouveau » (section CONTRADICTIONS en recherche, « - aucune » sinon), ou paires toutes déjà examinées
      // → 3/3 sans carte.
      if (!a.dejaExaminees && !a.sectionTrouvee) return setErreur('format')
    }
    setErreur(null)
    const { ignorees, auDela, auDelaContradictions, dejaExaminees } = a
    maj((y) => ({ ...y, etape: 3, propositions: a.propositions, analyse: { ignorees, auDela, auDelaContradictions, dejaExaminees } }))
  }

  function deciderCarte(id: string, d: Proposition['decision']) {
    maj((x) => decider(x, id, d))
    setFocusCarte(id)
  }

  /**
   * « Tout accepter » d'un type (retour #4) : même chemin que les décisions une par une (session persistée, CA-42 ;
   * rien n'est écrit avant « Terminer », CA-37). Focus sur « Annuler » de la première carte acceptée, annonce par le
   * toast (`role="status"`).
   */
  function toutAccepter(type: TypeProposition) {
    const lot = acceptablesEnLot(courant.current!, type, etat)
    if (!lot.length) return
    maj((x) => accepterEnLot(x, type, etat))
    setFocusCarte(lot[0].id)
    toast(annonceToutAccepte(type, lot.length))
  }

  function modifierCarte(p: Proposition) {
    maj((x) => {
      const y = remplacer(x, p)
      return { ...y, propositions: marquerDoublons(y.propositions, etat, ctx!) }
    })
  }

  /** F5 (CA-96, I3) : la question de départ sera-t-elle remplacée (sur l'état simulé de toutes les cartes) ? */
  const remplacera = (x: SessionApprofondir): boolean => remplacementPrevu(etat, ctx!.questionId, x.propositions, x.garderDepart !== false)

  /**
   * F6 (CA-111) : « Terminer » de la recherche. Liens simulés puis écrits en une fois par l'alerte sans « Revoir » ;
   * « Revenir aux paires » : rien d'écrit, aucun refus, on reste ici (focus sur « Terminer »). Après l'écriture : refus
   * mémorisés, session close, retour à l'écran d'où la recherche a été ouverte, défilé jusqu'à la première paire
   * ajoutée qui est active.
   */
  async function terminerRecherche(x: SessionApprofondir, refusSession: string[]) {
    const app = ecrituresContradictions(etat, x.propositions)
    const message = messageFinContradictions(app)
    if (!app.ecritures.length) {
      await memoriserRefus(refusSession)
      await persistance.fermer()
      retourRecherche()
      toast(message)
      return
    }
    const actives = new Set(contradictionsActives(appliquer(app.ecritures, etat)).map((c) => c.id))
    const premiere = app.ajoutees.find((id) => actives.has(id))
    const coteA = x.propositions.find(
      (p) => p.decision === 'acceptee' && p.reponseVisee && p.autreReponse && idContradiction(p.reponseVisee, p.autreReponse) === premiere,
    )?.reponseVisee
    const issue = await ecrireControle(app.ecritures, {
      origine: coteA && premiere ? { type: 'lien', reponseId: coteA, contradictionId: premiere } : { type: 'changement' },
      message,
      sansRevoir: true,
    })
    if (issue === 'annule') {
      enCours.current = false
      setTimeout(() => boutonTerminer.current?.focus(), 0)
      return
    }
    await memoriserRefus(refusSession)
    let close = true
    try {
      await persistance.fermer()
    } catch {
      close = false
    }
    if (premiere) defilerALArrivee(premiere, 'contra')
    retourRecherche()
    if (!close) toast(MESSAGE_NON_CLOSE, { duree: 8000 })
    else if (issue === 'ecrit') toast(message)
  }

  /**
   * Retour de la recherche F6 : à l'écran Contradictions d'où elle a été ouverte ; pile perdue (reprise après
   * rechargement : l'écran d'avant n'est pas Contradictions) → on le met à la place d'Approfondir (la cible est le fil vert).
   */
  function retourRecherche() {
    if (nav.precedent === CHEMIN_CONTRADICTIONS) nav.retour()
    else nav.remplacer(CHEMIN_CONTRADICTIONS)
  }

  async function terminer(force = false) {
    if (enCours.current) return
    const x = courant.current!
    if (!force && (nonTraitees(x) > 0 || (!recherche && remplacera(x)))) return setConfirmation('terminer')
    setConfirmation(null)
    enCours.current = true
    // CA-112 : rejets mémorisés après l'écriture réussie (ou s'il n'y a rien à écrire), jamais après « Annuler ».
    const refusSession = refusDeLaSession(x.propositions)
    try {
      if (recherche) return void (await terminerRecherche(x, refusSession))
      const departId = ctx!.questionId
      const departTexte = questionActive(etat, departId)?.texte ?? ''
      const enBas = !endroitsDe(etat, departId).length
      const app = ecrituresPropositions(etat, departId, x.propositions, undefined, { garderDepart: x.garderDepart !== false })
      const message = messageFin(app, { departTexte, enBas })
      if (!app.ecritures.length) {
        await memoriserRefus(refusSession)
        return void (await quitter(message))
      }
      const lien = x.propositions.some((p) => p.decision === 'acceptee' && p.type === 'contradiction')
      const issue = await ecrireControle(app.ecritures, {
        origine: lien && ctx!.visee ? { type: 'lien', reponseId: ctx!.visee } : { type: 'changement' },
        message,
      })
      if (issue === 'annule') {
        enCours.current = false // rien n'est écrit, on reste sur les cartes
        return
      }
      // L'écriture est faite : à partir d'ici, plus jamais de réécriture (le verrou reste pris), même si la
      // clôture de la session échoue (relecture finale, point 3).
      await memoriserRefus(refusSession)
      let close = true
      try {
        await persistance.fermer()
      } catch {
        close = false
      }
      // « Revoir » a déjà ouvert l'autre question ; revenir ici plus tard ramène à l'écran précédent.
      // Question de départ remplacée (CA-96) : si Approfondir a été ouvert depuis son écran, on revient à celui d'avant
      // (jamais « Cet élément n'existe plus ») ; après « Revoir », son écran est retiré de la pile.
      const avant = nav.precedent && lireChemin(nav.precedent)
      const sauterAvant = app.departRemplace && !!avant && avant.type === 'question' && avant.id === departId
      if (issue === 'revoir') {
        if (sauterAvant) nav.retirer(nav.precedent!)
      } else {
        // DP7 : à l'arrivée, défiler jusqu'à la première question créée à la place de la question de départ.
        const premiere = app.departRemplace && app.ecritures.find((e) => e.table === 'questions' && e.fiche.preciseDe === departId)
        if (premiere) defilerALArrivee(premiere.fiche.id)
        if (sauterAvant) nav.retourDe(2)
        else nav.retour()
      }
      if (!close) toast(MESSAGE_NON_CLOSE, { duree: 8000 })
      else if (issue === 'ecrit') toast(message)
      return
    } catch {
      // Verrou gardé après un succès : l'écran se ferme, un 2e tap sur « Terminer » ne doit rien réécrire.
      enCours.current = false
      setEchec('Pas enregistré. Réessaie.')
    }
  }

  const nAcc = acceptees(s)
  const nCartes = s.propositions.length
  // 3/3 : paires écartées (F6), lignes non reconnues, au-delà des plafonds (50 propositions, 10 contradictions).
  const lignesAnalyse = [
    ...(s.analyse?.dejaExaminees ? [texteDejaExaminees3(s.analyse.dejaExaminees)] : []),
    ...texteIgnorees(s.analyse?.ignorees ?? 0, s.analyse?.auDela ?? 0, s.analyse?.auDelaContradictions ?? 0),
  ].map((t) => (
    <p key={t} className="petit doux">
      {t}
    </p>
  ))
  let corps
  if (etape === 1)
    corps = recherche ? (
      <Etape1Contradictions ctx={ctxRechercheCopie!} examinees={examinees} maj={maj} />
    ) : (
      <Etape1 session={s} ctx={ctxCopie!} sujet={sujet} examinees={examinees} maj={maj} />
    )
  else if (etape === 2)
    corps = (
      <Etape2
        session={s}
        maj={maj}
        erreur={erreur}
        effacerErreur={() => setErreur(null)}
        onAnalyser={() => analyserTexte()}
        onEtape={(e) => {
          setErreur(null)
          maj((x) => ({ ...x, etape: e }))
        }}
        recherche={recherche}
      />
    )
  else if (recherche)
    // F6 (CA-109, CA-110, DF6) : une carte à deux côtés par paire, triée seule ; aucune paire nouvelle → note.
    corps = (
      <>
        <div>
          <h1 className="titre-page" id="titre-ecran" tabIndex={-1}>
            Trier les paires
          </h1>
          {nCartes > 0 && <p className="doux">{texteCompte(nCartes, nAcc)}</p>}
          {lignesAnalyse}
        </div>
        {nCartes > 0 ? (
          <>
            <p className="petit doux">{typo('Marquer une paire ne change pas ton fil vert : tu trancheras ensuite.')}</p>
            <ul className="liste-props">
              {s.propositions.map((p, i) =>
                p.decision ? (
                  <CarteDecidee key={p.id} p={p} focus={focusCarte === p.id} onAnnuler={() => deciderCarte(p.id, null)} />
                ) : (
                  <CarteContradiction
                    key={p.id}
                    p={p}
                    k={i + 1}
                    n={nCartes}
                    focus={focusCarte === p.id}
                    entete={ENTETE_RECHERCHE}
                    onDecider={(d) => deciderCarte(p.id, d)}
                  />
                ),
              )}
            </ul>
          </>
        ) : (
          <p className="note">L’IA n’a trouvé aucune nouvelle contradiction.</p>
        )}
      </>
    )
  else {
    // Approfondir sur une question ou une réponse : contexte présent (sinon « n'a plus d'objet » plus haut).
    const c = ctx!
    // « Se rangera en dernier (n°X) » : après les réponses classées et les autres réponses déjà acceptées avant elle.
    const classees = nombreClassees(etat, c.questionId)
    const rangs = new Map<string, number>()
    let suivant = classees + 1
    for (const p of s.propositions)
      if (p.type === 'reponse') {
        rangs.set(p.id, suivant)
        if (p.decision === 'acceptee') suivant++
      }
    corps = (
      <>
        <div>
          <h1 className="titre-page" id="titre-ecran" tabIndex={-1}>
            Trier les propositions
          </h1>
          {nCartes > 0 && <p className="doux">{texteCompte(nCartes, nAcc)}</p>}
          {lignesAnalyse}
        </div>
        {nCartes > 0 && <p className="petit doux">L’IA ne change jamais ton fil vert : c’est toi qui réordonnes.</p>}
        {preciser && !s.propositions.some((p) => p.type === 'precision') ? (
          <p className="note">L’IA n’a proposé aucune version plus précise. Tu peux recopier le texte (1/3) et réessayer.</p>
        ) : (
          !nCartes && <p className="note">L’IA n’a rien trouvé de nouveau.</p>
        )}
        <ul className="liste-props">
          {/* Compteur global « k sur N » (Design, phase 2), dans l'ordre d'affichage (par type). En tête d'un groupe
              question / réponse / objection, « Tout accepter (N …) » s'il reste au moins MIN_EN_LOT cartes à accepter. */}
          {ORDRE_TYPES.flatMap((t) => {
            const groupe = s.propositions.filter((p) => p.type === t)
            const debut = s.propositions.filter((p) => ORDRE_TYPES.indexOf(p.type) < ORDRE_TYPES.indexOf(t)).length
            const lot = acceptablesEnLot(s, t, etat).length
            return [
              t === 'precision' && groupe.length > 0 && (
                <EnTetePrecisions
                  key="groupe-precision"
                  departId={c.questionId}
                  n={groupe.length}
                  propositions={s.propositions}
                  garder={garderDepart}
                  onGarder={(v) => maj((x) => ({ ...x, garderDepart: v }))}
                />
              ),
              lot >= MIN_EN_LOT && (
                <li key={`lot-${t}`} className="prop-lot">
                  <button type="button" className="btn btn-plein" onClick={() => toutAccepter(t)}>
                    {texteToutAccepter(t, lot)}
                  </button>
                </li>
              ),
              ...groupe.map((p, i) => (
                <CarteProposition
                  key={p.id}
                  p={p}
                  k={debut + i + 1}
                  n={s.propositions.length}
                  ctx={c}
                  rangSiAcceptee={rangs.get(p.id)}
                  focus={focusCarte === p.id}
                  onDecider={(d) => deciderCarte(p.id, d)}
                  onModifier={modifierCarte}
                />
              )),
            ]
          })}
        </ul>
      </>
    )
  }

  return (
    <>
      {entete}
      <main className="defile" ref={defile}>
        {nonGardee && (
          <p className="petit doux" role="status">
            Ta progression n’a pas pu être gardée sur l’appareil : termine sans quitter l’appli.
          </p>
        )}
        {corps}
        <LienRetour />
      </main>
      {etape === 3 && (
        <div className="pied">
          {echec && (
            <p className="erreur-champ" role="alert">
              {echec}
            </p>
          )}
          <button ref={boutonTerminer} type="button" className="btn btn-principal btn-plein" onClick={() => void terminer()}>
            {!nCartes ? 'Terminer' : texteTerminer(nAcc)}
          </button>
        </div>
      )}
      {reprise && (
        <Feuille titre="Reprendre ton approfondissement ?" centre bloquante onFermer={() => setReprise(false)}>
          <p className="texte-libre">
            Sur {guillemets(couper(surUneLigne(sujet), 80))}, étape {etape} sur 3.
          </p>
          <button type="button" className="btn btn-principal btn-plein" data-focus onClick={() => setReprise(false)}>
            Reprendre
          </button>
          <button
            type="button"
            className="btn btn-plein btn-danger"
            onClick={() => {
              setReprise(false)
              void quitter('Approfondissement abandonné')
            }}
          >
            Abandonner
          </button>
        </Feuille>
      )}
      {confirmation === 'abandonner' && (
        <Feuille titre="Abandonner cet approfondissement ?" centre onFermer={() => setConfirmation(null)}>
          <p>Le texte collé et tes décisions seront perdus. Rien n’a été ajouté à ton arbre.</p>
          <div className="rangee-btn">
            <button type="button" className="btn" data-focus onClick={() => setConfirmation(null)}>
              Continuer
            </button>
            <button
              type="button"
              className="btn btn-principal btn-danger"
              onClick={() => {
                setConfirmation(null)
                void quitter('Approfondissement abandonné')
              }}
            >
              Abandonner
            </button>
          </div>
        </Feuille>
      )}
      {confirmation === 'terminer' && (
        <Feuille titre="Terminer ?" centre onFermer={() => setConfirmation(null)}>
          {!recherche && remplacera(s) && (
            <p className="texte-libre">
              {typo(
                texteRemplacement(
                  questionActive(etat, ctx!.questionId)?.texte ?? '',
                  s.propositions.filter((p) => p.type === 'precision' && p.decision === 'acceptee').length,
                ),
              )}
            </p>
          )}
          {nonTraitees(s) > 0 && <p>{texteNonTraitees(nonTraitees(s))}</p>}
          <div className="rangee-btn">
            <button type="button" className="btn" data-focus onClick={() => setConfirmation(null)}>
              Revenir
            </button>
            <button type="button" className="btn btn-principal" onClick={() => void terminer(true)}>
              {nonTraitees(s) > 0 ? 'Terminer quand même' : 'Terminer'}
            </button>
          </div>
        </Feuille>
      )}
      {confirmation === 'reanalyser' && (
        <Feuille titre="Analyser à nouveau ?" centre onFermer={() => setConfirmation(null)}>
          <p>Les propositions seront remplacées : tes décisions sur les cartes seront perdues.</p>
          <div className="rangee-btn">
            <button type="button" className="btn" data-focus onClick={() => setConfirmation(null)}>
              Annuler
            </button>
            <button
              type="button"
              className="btn btn-principal btn-danger"
              onClick={() => {
                setConfirmation(null)
                analyserTexte(true)
              }}
            >
              Analyser
            </button>
          </div>
        </Feuille>
      )}
    </>
  )
}
