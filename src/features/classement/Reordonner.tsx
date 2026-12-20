import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { JSNP } from '../../db/types'
import { enregistrerClassement, ErreurAction } from '../../domain/actions'
import { classementEffectif } from '../../domain/classement'
import { questionDansFilVert } from '../../domain/filVert'
import { texteReponse } from '../../domain/reponses'
import { ChampTexte } from '../../ui/ChampTexte'
import { useDonnees } from '../../ui/Donnees'
import { Feuille } from '../../ui/Feuille'
import { Icone } from '../../ui/Icone'
import { couper, surUneLigne } from '../../ui/texte'
import { useToast } from '../../ui/Toast'
import { useEcritureControlee } from '../contradictions/ecritureControlee'
import {
  aChange,
  annonceDeplacement,
  brouillonDepuis,
  classementFinal,
  deplacer,
  ecarter,
  flecheApres,
  garder,
  rangDans,
  type Brouillon,
} from './brouillon'

const JSNP_TEXTE = 'Je ne sais pas encore'

/**
 * Feuille « Réordonner » (CA-20 à CA-22, Design D4) : ↑/↓ sur chaque ligne (« Je ne sais pas encore » compris),
 * « Écarter » / « Garder », puis « Terminé » → « Pourquoi ? » (facultatif) → un nouveau classement daté.
 * Bloquante : seul « Annuler » ferme sans rien enregistrer. Si le nouveau classement rend active une contradiction,
 * l'alerte de CA-37 s'affiche par-dessus avant toute écriture.
 */
export function Reordonner({ questionId, onFermer }: { questionId: string; onFermer: () => void }) {
  const etat = useDonnees()
  const toast = useToast()
  const ecrireControle = useEcritureControlee()
  const id = useId()
  const [initial] = useState(() => classementEffectif(etat, questionId))
  const [b, setB] = useState<Brouillon>(() => brouillonDepuis(initial))
  const [etape, setEtape] = useState<'ordre' | 'pourquoi'>('ordre')
  const [raison, setRaison] = useState('')
  const [erreur, setErreur] = useState<string | undefined>()
  const [annonce, setAnnonce] = useState('')
  const minuterie = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const boutons = useRef(new Map<string, HTMLButtonElement>())
  const terminer = useRef<HTMLButtonElement>(null)
  const focusApres = useRef<string | null>(null)
  const enCours = useRef(false)
  const filVert = questionDansFilVert(etat, questionId)

  useEffect(() => () => clearTimeout(minuterie.current), [])
  // Après un déplacement, le focus suit la ligne (Design D4).
  useLayoutEffect(() => {
    const cle = focusApres.current
    if (!cle) return
    focusApres.current = null
    ;(cle === 'terminer' ? terminer.current : boutons.current.get(cle))?.focus()
  })

  const libelle = (x: string) => (x === JSNP ? JSNP_TEXTE : surUneLigne(texteReponse(etat, x)))
  /** Zone `aria-live` vidée puis remplie : la même phrase est relue si elle se répète. */
  function annoncer(m: string) {
    setAnnonce('')
    clearTimeout(minuterie.current)
    minuterie.current = setTimeout(() => setAnnonce(m), 30)
  }

  function bouger(x: string, sens: -1 | 1) {
    const n = deplacer(b, x, sens)
    if (n === b) return
    setB(n)
    focusApres.current = `${x}:${flecheApres(n.ordre, x, sens)}`
    annoncer(annonceDeplacement(n.ordre, x, couper(libelle(x), 40)))
  }

  function surEcarter(x: string) {
    setB(ecarter(b, x))
    focusApres.current = 'terminer'
    annoncer(`« ${couper(libelle(x), 40)} » sera écartée.`)
  }

  function surGarder(x: string) {
    const n = garder(b, x)
    setB(n)
    focusApres.current = 'terminer'
    annoncer(`« ${couper(libelle(x), 40)} » est gardée, en position ${n.ordre.length}.`)
  }

  async function enregistrer(r: string) {
    if (enCours.current) return
    enCours.current = true
    try {
      const ecritures = enregistrerClassement(etat, questionId, classementFinal(b, initial), r)
      // Simulé d'abord : si une contradiction devient active, l'alerte décide (CA-37) ; « Annuler mon changement »
      // n'écrit rien et ferme la feuille. La feuille ne se ferme qu'une fois le nouvel ordre affiché.
      const issue = await ecrireControle(ecritures, {
        origine: { type: 'changement', questionId },
        message: 'Classement enregistré',
      })
      onFermer()
      if (issue === 'ecrit') toast('Classement enregistré')
    } catch (e) {
      // Verrou gardé après un succès : la feuille se ferme, un 2e tap avant le nouvel affichage ne doit rien refaire.
      enCours.current = false
      setErreur(e instanceof ErreurAction ? e.message : 'Pas enregistré. Réessaie.')
    }
  }

  if (etape === 'pourquoi')
    return (
      <Feuille key="pourquoi" titre="Tu as changé ton classement" onFermer={onFermer} bloquante>
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault()
            void enregistrer(raison)
          }}
        >
          <ChampTexte
            id={`${id}-raison`}
            label="Pourquoi ?"
            valeur={raison}
            onChange={setRaison}
            exemple="Ex. : lu un article sur…"
          />
          <p className="petit doux">L'ancien classement est gardé, daté, dans l'historique.</p>
          {erreur && (
            <p className="erreur-champ" role="alert">
              {erreur}
            </p>
          )}
          <div className="rangee-btn">
            <button type="button" className="btn" onClick={() => void enregistrer('')}>
              Passer
            </button>
            <button type="submit" className="btn btn-principal">
              Enregistrer
            </button>
          </div>
        </form>
      </Feuille>
    )

  return (
    <Feuille
      key="ordre"
      titre="Réordonner"
      onFermer={onFermer}
      bloquante
      grande
      gauche={
        <button type="button" className="btn-texte" onClick={onFermer}>
          Annuler
        </button>
      }
      droite={
        <button
          ref={terminer}
          type="button"
          className="btn btn-principal"
          onClick={() => (aChange(b, initial) ? setEtape('pourquoi') : onFermer())}
        >
          Terminé
        </button>
      }
    >
      <p className="petit doux">
        De la plus à la moins convaincante. La n°1 entre dans ton fil vert. Monte « Je ne sais pas encore » en haut si
        aucune ne te convainc.
      </p>
      <ol className="ro-liste">
        {b.ordre.map((x, i) => {
          const jsnp = x === JSNP
          const rang = rangDans(b.ordre, x)
          const tete = i === 0 && !jsnp
          const vert = tete && filVert
          const court = couper(libelle(x), 40)
          return (
            <li key={x} className={vert ? 'est-n1' : undefined}>
              <span
                className={jsnp ? 'rang rang-jsnp' : tete ? (vert ? 'rang rang-n1' : 'rang rang-n1 hors-fil') : 'rang'}
                aria-hidden="true"
              >
                {jsnp ? '?' : rang}
              </span>
              <div className="ro-texte">
                <span className={jsnp ? 'jsnp' : vert ? 'n1 texte-libre' : 'texte-libre'}>
                  {!jsnp && <span className="sr">{`n°${rang} : `}</span>}
                  {jsnp ? JSNP_TEXTE : texteReponse(etat, x)}
                </span>
                {!jsnp && (
                  <button type="button" className="btn-texte" aria-label={`Écarter « ${court} »`} onClick={() => surEcarter(x)}>
                    Écarter
                  </button>
                )}
              </div>
              <button
                ref={(el) => {
                  if (el) boutons.current.set(`${x}:-1`, el)
                  else boutons.current.delete(`${x}:-1`)
                }}
                type="button"
                className="btn-fleche"
                disabled={i === 0}
                aria-label={`Monter « ${court} »`}
                onClick={() => bouger(x, -1)}
              >
                <Icone nom="haut" />
              </button>
              <button
                ref={(el) => {
                  if (el) boutons.current.set(`${x}:1`, el)
                  else boutons.current.delete(`${x}:1`)
                }}
                type="button"
                className="btn-fleche"
                disabled={i === b.ordre.length - 1}
                aria-label={`Descendre « ${court} »`}
                onClick={() => bouger(x, 1)}
              >
                <Icone nom="descendre" />
              </button>
            </li>
          )
        })}
      </ol>
      {b.aEcarter.length > 0 && (
        <div>
          <h3 className="section-titre">Seront écartées</h3>
          <ul>
            {b.aEcarter.map((x) => (
              <li key={x} className="ro-ecart">
                <span className="texte-libre">{texteReponse(etat, x)}</span>
                <button
                  type="button"
                  className="btn"
                  aria-label={`Garder « ${couper(libelle(x), 40)} »`}
                  onClick={() => surGarder(x)}
                >
                  Garder
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className="sr" aria-live="assertive">
        {annonce}
      </p>
    </Feuille>
  )
}
