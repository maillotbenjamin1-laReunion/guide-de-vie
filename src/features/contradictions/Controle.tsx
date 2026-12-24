/**
 * Simulation avant écriture et alerte de contradiction (CA-37, SPEC §4 « Contradictions »).
 *
 * `useEcritureControlee()` remplace `ecrire()` pour les actions qui peuvent rendre active une contradiction
 * (classement, rétablir, écarter, supprimer une réponse, rangements, lien « contredit ») : les écritures sont
 * d'abord appliquées à une copie de l'état ; si une contradiction devient active, RIEN n'est écrit avant la
 * décision : « Garder les deux » (écrit), « Revoir « … » » (écrit puis ouvre l'autre question), « Annuler mon
 * changement » (n'écrit rien). Sinon, écriture directe.
 * Si l'action fait entrer dans le fil vert une réponse « Contredit par les preuves » (nouvelle n°1, rangement…),
 * l'avertissement doux suit le message de l'action (CA-S9, jamais bloquant).
 */
import { useCallback, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { ecrire } from '../../db/ecrire'
import type { Contradiction } from '../../db/types'
import { nouvelles, presenter, type Origine } from '../../domain/contradictions'
import { appliquer, type Ecritures, type Etat } from '../../domain/etat'
import { texteReponse } from '../../domain/reponses'
import { useAttendreEtat, useDonnees } from '../../ui/Donnees'
import { Feuille } from '../../ui/Feuille'
import { cheminQuestion } from '../../ui/libelleEcran'
import { Pastille } from '../../ui/LigneN1'
import { useNavigation } from '../../ui/Navigation'
import { PourquoiIA } from '../../ui/PourquoiIA'
import { couper, surUneLigne, guillemets } from '../../ui/texte'
import { useToast } from '../../ui/Toast'
import { avecAvertissement } from '../science/messages'
import { ContexteControle, MESSAGE_ANNULE, MESSAGE_GARDEE, type Controler, type Issue } from './ecritureControlee'

interface AlerteEnCours {
  ecritures: Ecritures
  avant: Etat
  apres: Etat
  nouvelles: Contradiction[]
  origine: Origine
  message?: string
  sansRevoir?: boolean
  resoudre: (i: Issue) => void
}

const ECHEC = 'Pas enregistré. Réessaie.'

export function FournisseurControle({ children }: { children: ReactNode }) {
  const etat = useDonnees()
  const etatCourant = useRef(etat)
  useLayoutEffect(() => {
    etatCourant.current = etat
  })
  const attendre = useAttendreEtat()
  const toast = useToast()
  const { aller } = useNavigation()
  const [alerte, setAlerte] = useState<AlerteEnCours | null>(null)
  const [echec, setEchec] = useState<string | undefined>()
  const enCours = useRef(false)

  const controler = useCallback<Controler>(
    async (ecritures, options = {}) => {
      if (!ecritures.length) return 'ecrit'
      const avant = etatCourant.current
      const apres = appliquer(ecritures, avant)
      const n = nouvelles(avant, apres)
      // Lien marqué (Approfondir, recherche F6) : la paire présentée est une de celles de la réponse marquée.
      const o = options.origine
      const i = o?.type === 'lien' ? n.findIndex((c) => c.a === o.reponseId || c.b === o.reponseId) : -1
      if (i > 0) n.unshift(...n.splice(i, 1))
      if (!n.length) {
        await ecrire(ecritures)
        await attendre(ecritures)
        const averti = avecAvertissement(avant, apres, options.message)
        if (!averti) return 'ecrit'
        toast(averti.texte, { duree: averti.duree })
        return 'averti'
      }
      return new Promise<Issue>((resoudre) => {
        // Le fournisseur reste monté : le verrou gardé après la décision précédente est relâché pour cette alerte.
        enCours.current = false
        setEchec(undefined)
        setAlerte({ ecritures, avant, apres, nouvelles: n, origine: o ?? { type: 'changement' }, message: options.message, sansRevoir: options.sansRevoir, resoudre })
      })
    },
    [attendre, toast],
  )

  async function decider(issue: Issue, a: AlerteEnCours, revoir?: string) {
    if (enCours.current) return
    enCours.current = true
    try {
      if (issue !== 'annule') {
        await ecrire(a.ecritures)
        await attendre(a.ecritures)
      }
      setAlerte(null)
      a.resoudre(issue)
      if (issue === 'annule') toast(MESSAGE_ANNULE)
      else {
        const message = a.message ? (a.sansRevoir ? a.message : `${a.message}. ${MESSAGE_GARDEE}`) : MESSAGE_GARDEE
        const averti = avecAvertissement(a.avant, a.apres, message)
        if (averti) toast(averti.texte, { duree: averti.duree })
        else toast(message)
      }
      if (revoir) aller(cheminQuestion(revoir))
    } catch {
      // Verrou gardé après une décision (l'alerte se ferme ; il est relâché à la prochaine alerte) : un 2e tap
      // avant le nouvel affichage ne doit ni réécrire ni résoudre deux fois.
      enCours.current = false
      // La fenêtre reste ouverte : on peut réessayer ou annuler.
      setEchec(ECHEC)
    }
  }

  return (
    <ContexteControle.Provider value={controler}>
      {children}
      {alerte && (
        <AlerteContradiction
          alerte={alerte}
          echec={echec}
          onGarder={() => void decider('garde', alerte)}
          onRevoir={(q) => void decider('revoir', alerte, q)}
          onAnnuler={() => void decider('annule', alerte)}
        />
      )}
    </ContexteControle.Provider>
  )
}


const texteQuestion = (etat: Etat, reponseId: string): string => {
  const q = etat.reponses.get(reponseId)?.questionId
  return (q && etat.questions.get(q)?.texte) || ''
}

/** Bloc « citation » d'une réponse : intro, texte vert (fil vert), question en `--doux`. */
function Citation({ etat, intro, reponseId }: { etat: Etat; intro: string; reponseId: string }) {
  return (
    <div className="citation-rep">
      <p className="petit doux">{intro}</p>
      <strong className="n1 texte-libre">
        <Pastille />{guillemets(texteReponse(etat, reponseId))}
      </strong>
      <span className="petit doux texte-libre">{texteQuestion(etat, reponseId)}</span>
    </div>
  )
}

/**
 * Fenêtre centrée `alertdialog`, bloquante (Design D4) : titre avec triangle, les deux réponses, trois boutons
 * pleine largeur (44 px) ; focus initial sur « Garder les deux, je tranche plus tard ».
 * F6 (`sansRevoir`, « Chercher avec l'IA », DF7) : titre « N contradictions dans ton fil vert » (N ≥ 2), « Les garder,
 * je tranche plus tard » / « Garder les deux… », « Revenir aux paires » (neutre), pas de « Revoir ».
 */
function AlerteContradiction({
  alerte,
  echec,
  onGarder,
  onRevoir,
  onAnnuler,
}: {
  alerte: AlerteEnCours
  echec?: string
  onGarder: () => void
  onRevoir: (questionId: string) => void
  onAnnuler: () => void
}) {
  const id = useId()
  const { apres } = alerte
  const p = presenter(alerte.avant, apres, alerte.nouvelles[0], alerte.origine)
  const questionB = apres.reponses.get(p.b)?.questionId ?? ''
  const n = alerte.nouvelles.length
  const autres = n - 1
  const sans = alerte.sansRevoir
  return (
    <Feuille titre={sans && n > 1 ? `${n} contradictions dans ton fil vert` : 'Contradiction dans ton fil vert'} alerte centre bloquante onFermer={onAnnuler} decritPar={`${id}-corps`}>
      <div id={`${id}-corps`} className="alerte-corps">
        <Citation etat={apres} intro={p.intro} reponseId={p.a} />
        <Citation etat={apres} intro="Elle contredit ta n°1 :" reponseId={p.b} />
        {/* F6 (CA-104) : explication de l'IA du lien présenté, sous la seconde citation. */}
        <PourquoiIA texte={apres.contradictions.get(alerte.nouvelles[0].id)?.note} />
        {autres > 0 && (
          <p className="petit">
            Et {autres} autre{autres > 1 ? 's contradictions' : ' contradiction'} : tu {autres > 1 ? 'les' : 'la'} retrouveras dans
            « Contradictions ».
          </p>
        )}
      </div>
      {echec && (
        <p className="erreur-champ" role="alert">
          {echec}
        </p>
      )}
      <button type="button" className="btn btn-principal btn-plein" data-focus onClick={onGarder}>
        {sans && n > 1 ? 'Les garder' : 'Garder les deux'}, je tranche plus tard
      </button>
      {!sans && (
        <button type="button" className="btn btn-plein texte-libre" onClick={() => onRevoir(questionB)}>
          Revoir {guillemets(couper(surUneLigne(texteQuestion(apres, p.b)), 40))}
        </button>
      )}
      <button type="button" className={sans ? 'btn btn-plein' : 'btn btn-plein btn-danger'} onClick={onAnnuler}>
        {sans ? 'Revenir aux paires' : 'Annuler mon changement'}
      </button>
    </Feuille>
  )
}
