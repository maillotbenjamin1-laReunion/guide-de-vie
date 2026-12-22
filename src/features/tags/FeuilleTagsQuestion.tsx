/**
 * Contenu de la feuille « Tags de la question » (F3, T4 ; CA-62 à CA-65, Design DT6, DT10). Chunk paresseux : la
 * feuille elle-même (titre, « Terminé », chargement, erreur de chargement) est dans `features/question/TagsQuestion`.
 * Feuille non bloquante : chaque action écrit tout de suite (`ecrire()` direct, aucune action de tag ne touche au
 * classement). Ordre vertical fixe : champ → ligne d'état → suggestions → « Sur cette question (N) ».
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { ecrire } from '../../db/ecrire'
import type { Tag } from '../../db/types'
import { ajouterTag, ErreurAction, retirerTag } from '../../domain/actions'
import type { Ecritures } from '../../domain/etat'
import { questionActive } from '../../domain/questions'
import { souventUtilises, tagsActifs, tagsDeLaQuestion } from '../../domain/tags'
import { useAttendreEtat, useDonnees } from '../../ui/Donnees'
import { surUneLigne, typo } from '../../ui/texte'
import { useVerrou } from '../../ui/verrou'
import {
  annonceSuggestions,
  decisionEntree,
  messageDeja,
  nbQuestions,
  optionActivable,
  partieTrouvee,
  lireSaisie,
  type Option,
} from './saisie'

const ID_LISTE = 'suggestions-tags'
const idOption = (i: number) => `${ID_LISTE}-${i}`
const ECHEC = 'Pas enregistré. Réessaie.'

function NomTrouve({ nom, cle }: { nom: string; cle: string }) {
  const p = partieTrouvee(nom, cle)
  if (!p) return <>{typo(nom)}</>
  return (
    <>
      {p[0]}
      <mark>{p[1]}</mark>
      {typo(p[2])}
    </>
  )
}

export function ContenuTagsQuestion({ questionId }: { questionId: string }) {
  const etat = useDonnees()
  const attendre = useAttendreEtat()
  // La feuille reste ouverte après chaque écriture : verrou relâché après l'affichage suivant (CA-65).
  const verrou = useVerrou()
  const champ = useRef<HTMLInputElement>(null)
  const [texte, setTexte] = useState('')
  const [actif, setActif] = useState(-1)
  const [message, setMessage] = useState('')
  const [erreur, setErreur] = useState('')
  const [annonce, setAnnonce] = useState('')
  /** Après un retrait : id du tag à focaliser (« Retirer » suivant / précédent), ou 'champ'. */
  const focusApres = useRef<string | null>(null)

  const q = questionActive(etat, questionId)
  const surLaQuestion = tagsDeLaQuestion(etat, questionId)
  const saisie = useMemo(() => lireSaisie(texte, questionId, etat), [texte, questionId, etat])
  const { options } = saisie
  const ouverte = options.length > 0
  const souvent = useMemo(() => (saisie.cle ? [] : souventUtilises(etat, questionId)), [saisie.cle, etat, questionId])
  const aucunTag = tagsActifs(etat).length === 0
  // Ligne d'état : un équivalent déjà sur la question se dit tout de suite (pas d'option pour lui).
  const ligneEtat = saisie.deja ? messageDeja(saisie.deja) : message

  // Contenu affiché après le chargement du chunk : la feuille a déjà placé le focus, on le met dans le champ.
  useEffect(() => {
    champ.current?.focus({ preventScroll: true })
  }, [])

  // Nombre de suggestions annoncé 500 ms après la dernière frappe (DT10).
  useEffect(() => {
    const t = setTimeout(() => setAnnonce(annonceSuggestions(saisie)), 500)
    return () => clearTimeout(t)
  }, [saisie])

  // Focus après un retrait, une fois la ligne disparue.
  useLayoutEffect(() => {
    const cible = focusApres.current
    if (cible === null) return
    if (cible !== 'champ' && surLaQuestion.some((t) => t.id === cible)) {
      focusApres.current = null
      document.querySelector<HTMLElement>(`[data-retirer="${CSS.escape(cible)}"]`)?.focus()
    } else if (cible === 'champ' || !surLaQuestion.length) {
      focusApres.current = null
      champ.current?.focus()
    }
  })

  if (!q) return <p className="note">Cette question n'existe plus.</p>

  async function ecrireEtAttendre(e: Ecritures) {
    if (e.length) {
      await ecrire(e)
      await attendre(e)
    }
  }

  async function ajouter(cible: { tag: Tag } | { nom: string }) {
    if (!verrou.prendre()) return
    try {
      const e = ajouterTag(etat, questionId, 'tag' in cible ? { tagId: cible.tag.id } : { nom: cible.nom })
      await ecrireEtAttendre(e)
      const cree = e.find((x) => x.table === 'tags')?.fiche as Tag | undefined
      const nom = 'tag' in cible ? cible.tag.nom : (cree?.nom ?? cible.nom)
      setTexte('')
      setActif(-1)
      setErreur('')
      setMessage(`« ${nom} » ajouté.`)
      champ.current?.focus({ preventScroll: true })
      verrou.relacherApresAffichage()
    } catch (err) {
      verrou.relacher()
      setMessage('')
      setErreur(err instanceof ErreurAction ? err.message : ECHEC)
    }
  }

  async function retirer(t: Tag) {
    if (!verrou.prendre()) return
    try {
      const i = surLaQuestion.findIndex((x) => x.id === t.id)
      const voisin = surLaQuestion[i + 1] ?? surLaQuestion[i - 1]
      await ecrireEtAttendre(retirerTag(etat, questionId, t.id))
      focusApres.current = voisin ? voisin.id : 'champ'
      setErreur('')
      setMessage(`« ${t.nom} » retiré.`)
      verrou.relacherApresAffichage()
    } catch (err) {
      verrou.relacher()
      setMessage('')
      setErreur(err instanceof ErreurAction ? err.message : ECHEC)
    }
  }

  function activer(o: Option) {
    if (!optionActivable(o)) return
    void ajouter(o.type === 'tag' ? { tag: o.tag } : { nom: o.nom })
  }

  function surTouche(ev: KeyboardEvent<HTMLInputElement>) {
    if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
      if (!ouverte) return
      ev.preventDefault()
      const pas = ev.key === 'ArrowDown' ? 1 : -1
      const n = options.length
      let i = actif
      for (let k = 0; k < n; k++) {
        i = i < 0 ? (pas > 0 ? 0 : n - 1) : (i + pas + n) % n
        if (optionActivable(options[i])) break
      }
      setActif(i >= 0 && optionActivable(options[i]) ? i : -1)
    } else if (ev.key === 'Enter') {
      ev.preventDefault()
      if (ev.nativeEvent.isComposing) return
      if (actif >= 0 && options[actif]) return activer(options[actif])
      const d = decisionEntree(saisie)
      if (d.type === 'ajouter') void ajouter({ tag: d.tag })
      else if (d.type === 'creer') void ajouter({ nom: d.nom })
      else if (d.type === 'message') {
        setErreur('')
        setMessage(d.texte)
      }
    } else if (ev.key === 'Escape' && texte) {
      // Échap vide d'abord le champ ; le suivant ferme la feuille (écouteur de `Feuille`).
      ev.preventDefault()
      ev.stopPropagation()
      ev.nativeEvent.stopImmediatePropagation()
      setTexte('')
      setActif(-1)
    }
  }

  const garderLeFocus = (e: { preventDefault(): void }) => e.preventDefault()

  return (
    <>
      {/* Rappel de la question masqué dès qu'on tape : à 320 px clavier ouvert, la ligne gagnée montre une suggestion
          de plus (Design, phase 2 F3). */}
      {!texte && (
        <p className="petit doux ft-question" title={q.texte}>
          <span aria-hidden="true">{typo(`« ${surUneLigne(q.texte)} »`)}</span>
          <span className="sr">{`Question : ${q.texte}`}</span>
        </p>
      )}
      <div className="ft-saisie">
        <label htmlFor="champ-tag" className="ft-label">
          Ajouter un tag
        </label>
        <input
          id="champ-tag"
          ref={champ}
          className="champ"
          type="text"
          lang="fr"
          value={texte}
          placeholder="Ex. : santé, travail"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="none"
          spellCheck={false}
          enterKeyHint="done"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={ouverte}
          aria-controls={ID_LISTE}
          aria-activedescendant={actif >= 0 && ouverte ? idOption(actif) : undefined}
          aria-invalid={erreur ? true : undefined}
          data-focus
          onChange={(e) => {
            setTexte(e.target.value)
            setActif(-1)
            setMessage('')
            setErreur('')
          }}
          onKeyDown={surTouche}
        />
        <p className="ft-etat" role="status">
          {ligneEtat && typo(ligneEtat)}
        </p>
        {erreur && (
          <p className="ft-etat erreur-champ" role="alert">
            {typo(erreur)}
          </p>
        )}
        <p className="sr" role="status">
          {annonce}
        </p>
      </div>
      {ouverte && (
        <ul id={ID_LISTE} role="listbox" aria-label="Suggestions" className="carte ft-options">
          {options.map((o, i) =>
            o.type === 'tag' ? (
              <li
                key={o.tag.id}
                id={idOption(i)}
                role="option"
                aria-selected={i === actif}
                className="ft-option"
                onMouseDown={garderLeFocus}
                onClick={() => activer(o)}
              >
                <span className="ft-nom">
                  <NomTrouve nom={o.tag.nom} cle={saisie.cle} />
                </span>
                <span className="petit doux ft-nb">{nbQuestions(o.nb)}</span>
              </li>
            ) : (
              <li
                key="creer"
                id={idOption(i)}
                role="option"
                aria-selected={i === actif}
                aria-disabled={o.longueur !== undefined || undefined}
                aria-label={`Créer le tag « ${o.nom} »`}
                aria-describedby={o.longueur !== undefined ? 'tag-trop-long' : undefined}
                className="ft-option ft-creer"
                onMouseDown={garderLeFocus}
                onClick={() => activer(o)}
              >
                <span className="ft-nom">
                  <span aria-hidden="true">+ </span>Créer {typo(`« ${o.nom} »`)}
                  {o.longueur !== undefined && (
                    <span id="tag-trop-long" className="ft-trop-long">
                      40 caractères maximum ({o.longueur})
                    </span>
                  )}
                </span>
              </li>
            ),
          )}
        </ul>
      )}
      {!saisie.cle &&
        (aucunTag ? (
          <p className="note">Un tag regroupe des questions de toutes les branches (ex. : santé, couple, travail).</p>
        ) : (
          souvent.length > 0 && (
            <section aria-labelledby="t-souvent">
              <h3 id="t-souvent" className="section-titre">
                Souvent utilisés
              </h3>
              <ul className="puces-tags">
                {souvent.map((t) => (
                  <li key={t.id}>
                    <button
                      type="button"
                      className="btn-puce"
                      aria-label={`Ajouter « ${t.nom} »`}
                      onMouseDown={garderLeFocus}
                      onClick={() => void ajouter({ tag: t })}
                    >
                      <span className="puce-tag">{typo(t.nom)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )
        ))}
      <section aria-labelledby="t-sur">
        <h3 id="t-sur" className="section-titre">
          Sur cette question ({surLaQuestion.length})
        </h3>
        {surLaQuestion.length ? (
          <ul className="ft-sur">
            {surLaQuestion.map((t) => (
              <li key={t.id}>
                <span className="ft-nom texte-libre">{typo(t.nom)}</span>
                <button
                  type="button"
                  className="btn"
                  data-retirer={t.id}
                  aria-label={`Retirer « ${t.nom} »`}
                  onClick={() => void retirer(t)}
                >
                  Retirer
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="petit doux">Aucun tag pour l'instant.</p>
        )}
      </section>
    </>
  )
}
