import { useId, useRef, useState } from 'react'
import { ecrire } from '../../db/ecrire'
import type { Astuce, Idee } from '../../db/types'
import { texteDeclencheurs } from '../../domain/astuces'
import {
  creerAstuce,
  ErreurAction,
  ErreurChampAstuce,
  modifierAstuce,
  nettoyerTexte,
  rangerIdeeEnAstuce,
  type SaisieAstuce,
} from '../../domain/actions'
import { ChampTexte } from '../../ui/ChampTexte'
import { useAttendreEtat, useDonnees } from '../../ui/Donnees'
import { Feuille } from '../../ui/Feuille'
import { useToast } from '../../ui/Toast'
import { useVerrou } from '../../ui/verrou'

interface Props {
  /** Astuce à modifier. */
  astuce?: Astuce
  /** Idée à ranger en astuce (CA-3) : son texte pré-remplit « Astuce ». */
  idee?: Idee
  onFermer: () => void
}

type Champ = 'situation' | 'astuce'

/**
 * Feuille « Nouvelle astuce » / « Modifier l'astuce » / « Ranger en astuce » (CA-46, CA-3 ; maquette `nouvelleA`,
 * `modifierA`, `rangerA`) : Situation, Astuce (obligatoires), Pourquoi ça marche, mots-déclencheurs séparés par des
 * virgules. Bloquante dès qu'un champ a changé.
 */
export function FormulaireAstuce({ astuce, idee, onFermer }: Props) {
  const etat = useDonnees()
  const toast = useToast()
  const attendre = useAttendreEtat()
  const id = useId()
  const [initial] = useState<SaisieAstuce>(() => ({
    situation: astuce?.situation ?? '',
    astuce: astuce?.astuce ?? idee?.texte ?? '',
    pourquoi: astuce?.pourquoi ?? '',
    declencheurs: astuce ? texteDeclencheurs(astuce.declencheurs) : '',
  }))
  const [s, setS] = useState<SaisieAstuce>(initial)
  const [erreurs, setErreurs] = useState<Partial<Record<Champ, string>>>({})
  const [echec, setEchec] = useState<string | undefined>()
  const refSituation = useRef<HTMLTextAreaElement>(null)
  const refAstuce = useRef<HTMLTextAreaElement>(null)
  const focusSur = (k: Champ) => (k === 'situation' ? refSituation : refAstuce).current?.focus()
  // La feuille se ferme après le succès : verrou relâché seulement après une erreur (double tap).
  const verrou = useVerrou()
  const modifie = (Object.keys(initial) as (keyof SaisieAstuce)[]).some((k) => s[k] !== initial[k])
  const titre = idee ? 'Ranger en astuce' : astuce ? "Modifier l'astuce" : 'Nouvelle astuce'

  const maj = (k: keyof SaisieAstuce) => (v: string) => {
    setS((x) => ({ ...x, [k]: v }))
    if (k === 'situation' || k === 'astuce') setErreurs(({ [k]: _retire, ...reste }) => reste)
  }

  async function valider() {
    const vides = (['situation', 'astuce'] as const).filter((k) => !nettoyerTexte(s[k]))
    if (vides.length) {
      setErreurs(Object.fromEntries(vides.map((k) => [k, 'À remplir.'])))
      focusSur(vides[0])
      return
    }
    if (!verrou.prendre()) return
    try {
      const e = idee ? rangerIdeeEnAstuce(etat, idee.id, s) : astuce ? modifierAstuce(etat, astuce.id, s) : creerAstuce(etat, s)
      if (e.length) {
        await ecrire(e)
        await attendre(e)
      }
      onFermer()
      if (e.length) toast(idee ? 'Idée rangée en astuce' : astuce ? 'Astuce modifiée' : 'Astuce créée')
    } catch (e) {
      verrou.relacher()
      if (e instanceof ErreurChampAstuce) {
        setErreurs({ [e.champ]: e.message })
        focusSur(e.champ)
      } else setEchec(e instanceof ErreurAction ? e.message : 'Pas enregistré. Réessaie.')
    }
  }

  return (
    <Feuille titre={titre} onFermer={onFermer} bloquante={modifie}>
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          void valider()
        }}
      >
        <ChampTexte
          id={`${id}-situation`}
          label="Situation"
          requis
          lignes={2}
          focus
          exemple="Quand…"
          aide="Le moment où l'astuce sert, par exemple : « Quand je dois décider vite »."
          champRef={refSituation}
          valeur={s.situation}
          erreur={erreurs.situation}
          onChange={maj('situation')}
        />
        <ChampTexte
          id={`${id}-astuce`}
          label="Astuce"
          requis
          champRef={refAstuce}
          valeur={s.astuce}
          erreur={erreurs.astuce}
          onChange={maj('astuce')}
        />
        <ChampTexte id={`${id}-pourquoi`} label="Pourquoi ça marche" lignes={2} valeur={s.pourquoi ?? ''} onChange={maj('pourquoi')} />
        <ChampTexte
          id={`${id}-declencheurs`}
          label="Mots-déclencheurs"
          lignes={1}
          valeur={s.declencheurs}
          onChange={maj('declencheurs')}
          aide="Séparés par des virgules. Ils servent à retrouver l'astuce dans Chercher."
        />
        {echec && (
          <p className="erreur-champ" role="alert">
            {echec}
          </p>
        )}
        <div className="rangee-btn">
          <button type="button" className="btn" onClick={onFermer}>
            Annuler
          </button>
          <button type="submit" className="btn btn-principal">
            {idee ? 'Ranger' : astuce ? 'Enregistrer' : 'Créer'}
          </button>
        </div>
      </form>
    </Feuille>
  )
}
