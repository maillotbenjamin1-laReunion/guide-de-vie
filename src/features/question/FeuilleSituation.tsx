import { useEffect, useId, useRef, useState } from 'react'
import { ecrire } from '../../db/ecrire'
import { ErreurAction, milliers, modifierContexte, nettoyerTexte } from '../../domain/actions'
import { CONTEXTE_MAX } from '../../domain/sauvegarde'
import { ChampTexte } from '../../ui/ChampTexte'
import { useAttendreEtat, useDonnees } from '../../ui/Donnees'
import { Feuille } from '../../ui/Feuille'
import { guillemets } from '../../ui/texte'
import { useToast } from '../../ui/Toast'
import { COMPTEUR_DES } from './situation'

/**
 * Feuille « Ma situation » (F5, CA-86, DP5) : un champ facultatif, compteur à partir de 900 caractères, refus au-delà
 * de 1 000, « Retirer ma situation » (vide le champ ; « Enregistrer » retire). Rien d'écrit si le texte ne change pas.
 * Le texte n'apparaît jamais dans le titre de la feuille ni dans les toasts (CA-87). Le focus au retour est l'affaire
 * de l'appelant (écran Question : « Modifier » ; Approfondir 1/3 : l'interrupteur).
 */
export function FeuilleSituation({ questionId, onFermer }: { questionId: string; onFermer: () => void }) {
  const etat = useDonnees()
  const toast = useToast()
  const attendre = useAttendreEtat()
  const q = etat.questions.get(questionId)
  const initial = q?.contexte ?? ''
  const [texte, setTexte] = useState(initial)
  const [erreur, setErreur] = useState<string | undefined>()
  const [echec, setEchec] = useState(false)
  const [annonce, setAnnonce] = useState('')
  const champ = useRef<HTMLTextAreaElement>(null)
  const enCours = useRef(false)
  const minuterie = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const derniere = useRef(0)
  const id = useId()
  useEffect(() => () => clearTimeout(minuterie.current), [])

  const n = nettoyerTexte(texte).length
  const vide = initial !== '' && n === 0

  function changer(v: string) {
    setTexte(v)
    setErreur(undefined)
    // Compteur annoncé au plus toutes les 2 s (DP5) ; la dernière valeur est toujours annoncée.
    clearTimeout(minuterie.current)
    const l = nettoyerTexte(v).length
    minuterie.current = setTimeout(
      () => {
        derniere.current = Date.now()
        setAnnonce(l < COMPTEUR_DES ? '' : `${milliers(l)} caractères sur ${milliers(CONTEXTE_MAX)}`)
      },
      Math.max(0, derniere.current + 2000 - Date.now()),
    )
  }

  async function enregistrer() {
    if (enCours.current) return
    enCours.current = true
    try {
      const e = modifierContexte(etat, questionId, texte)
      if (e.length) {
        await ecrire(e)
        await attendre(e)
      }
      onFermer()
      if (e.length) toast(nettoyerTexte(texte) ? 'Situation enregistrée' : 'Situation retirée')
    } catch (e) {
      // Verrou gardé après un succès (la feuille se ferme) ; relâché après une erreur.
      enCours.current = false
      if (e instanceof ErreurAction) {
        setErreur(e.message)
        champ.current?.focus()
      } else setEchec(true)
    }
  }

  return (
    <Feuille titre="Ma situation" onFermer={onFermer} bloquante={texte !== initial} decritPar={`${id}-q`}>
      <p className="petit doux ft-question texte-libre" id={`${id}-q`}>
        {guillemets(q?.texte ?? '')}
      </p>
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          void enregistrer()
        }}
      >
        <div>
          <ChampTexte
            id={`${id}-texte`}
            label="Ma situation"
            lignes={4}
            focus
            champRef={champ}
            valeur={texte}
            erreur={erreur}
            aide="Qui, quoi, depuis quand… Ex. : un ami proche, une trahison il y a 5 ans."
            onChange={changer}
          />
          {n >= COMPTEUR_DES && (
            <p className={n > CONTEXTE_MAX ? 'petit erreur-champ' : 'petit doux'} aria-hidden="true">
              {milliers(n)} / {milliers(CONTEXTE_MAX)}
            </p>
          )}
          <p className="sr" aria-live="polite">
            {annonce}
          </p>
        </div>
        <p className="petit doux">
          Reste sur cet appareil et dans tes sauvegardes. Ne part chez une IA que si tu l'inclus dans Approfondir.
        </p>
        {initial !== '' && (
          <div>
            <button
              type="button"
              className="btn-texte btn-danger"
              onClick={() => {
                changer('')
                champ.current?.focus()
              }}
            >
              Retirer ma situation
            </button>
            <p className="petit doux" role="status">
              {vide ? 'Champ vide : « Enregistrer » retirera ta situation.' : ''}
            </p>
          </div>
        )}
        {echec && (
          <p className="erreur-champ" role="alert">
            Pas enregistré. Réessaie.
          </p>
        )}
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
