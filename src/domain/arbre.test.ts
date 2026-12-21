import { describe, expect, it } from 'vitest'
import { JSNP, RACINE } from '../db/types'
import { graphe, J } from '../test/graphe'
import {
  cheminLePlusCourt,
  creeraitUneBoucle,
  descendants,
  orphelinsAPlacer,
  ordreSuivant,
  parents,
  pasReponduesParEndroit,
  questionsEnfants,
  sansPlace,
  sousQuestions,
} from './arbre'
import { appliquer } from './etat'

/** A (grande) → a1 → B → b1 → C ; A → a2 → D ; E (grande) → e1 → C (pont). */
const base = () =>
  graphe({
    racines: ['A', 'E'],
    reponses: { A: ['a1', 'a2'], B: ['b1'], C: ['c1'], D: [], E: ['e1'] },
    sous: { a1: ['B'], b1: ['C'], a2: ['D'], e1: ['C'] },
  })

describe('sousQuestions et parents', () => {
  it('ordre, rattachements et questions supprimés exclus', () => {
    let etat = graphe({ racines: ['A'], reponses: { A: ['a1'] }, sous: { a1: ['X', 'Y', 'Z'] } })
    const y = etat.rattachements.get('a1>Y')!
    const z = etat.questions.get('Z')!
    etat = appliquer(
      [
        { table: 'rattachements', fiche: { ...y, supprimeLe: J(3), modifieLe: J(3) } },
        { table: 'questions', fiche: { ...z, supprimeLe: J(3), modifieLe: J(3) } },
        { table: 'rattachements', fiche: { ...etat.rattachements.get('a1>X')!, ordre: 9 } },
      ],
      etat,
    )
    expect(sousQuestions(etat, 'a1').map((s) => s.question.id)).toEqual(['X'])
    expect(ordreSuivant(etat, 'a1')).toBe(10)
    expect(ordreSuivant(etat, 'inconnue')).toBe(0)
  })

  it('parents : la racine d’abord ; un parent supprimé (réponse ou sa question) ne compte plus', () => {
    let etat = base()
    expect(parents(etat, 'C').map((r) => r.parentId)).toEqual(['b1', 'e1'])
    expect(parents(etat, 'A').map((r) => r.parentId)).toEqual([RACINE])
    etat = appliquer([{ table: 'reponses', fiche: { ...etat.reponses.get('e1')!, supprimeLe: J(3), modifieLe: J(3) } }], etat)
    expect(parents(etat, 'C').map((r) => r.parentId)).toEqual(['b1'])
    etat = appliquer([{ table: 'questions', fiche: { ...etat.questions.get('B')!, supprimeLe: J(3), modifieLe: J(3) } }], etat)
    expect(parents(etat, 'C')).toEqual([])
    expect(sousQuestions(etat, 'b1')).toEqual([])
  })

  it('les réponses écartées gardent leurs sous-questions (parcours : classées puis écartées)', () => {
    const etat = graphe({
      racines: ['A'],
      reponses: { A: ['a1', 'a2'] },
      sous: { a1: ['X'], a2: ['Y'] },
      classements: { A: { ordre: ['a1', JSNP], ecartees: ['a2'] } },
    })
    expect(questionsEnfants(etat, 'A')).toEqual(['X', 'Y'])
    expect(cheminLePlusCourt(etat, 'Y').questions).toEqual(['A', 'Y'])
  })
})

describe('creeraitUneBoucle (CA-27)', () => {
  it('refuse sous une réponse de la question elle-même ou de ses descendants, par n’importe quelle réponse', () => {
    const etat = base()
    expect(creeraitUneBoucle(etat, 'A', 'a1')).toBe(true) // sa propre réponse
    expect(creeraitUneBoucle(etat, 'A', 'b1')).toBe(true) // B est sous A
    expect(creeraitUneBoucle(etat, 'A', 'c1')).toBe(true) // C est sous A (deux niveaux)
    expect(creeraitUneBoucle(etat, 'B', 'c1')).toBe(true)
    expect(creeraitUneBoucle(etat, 'D', 'c1')).toBe(false)
    expect(creeraitUneBoucle(etat, 'C', 'a2')).toBe(false) // pont, pas une boucle
    expect(creeraitUneBoucle(etat, 'E', 'c1')).toBe(true) // E → e1 → C
  })

  it('passe aussi par les réponses écartées et non classées', () => {
    const etat = graphe({
      racines: ['A'],
      reponses: { A: ['a1', 'a2'], X: ['x1'] },
      sous: { a2: ['X'] },
      classements: { A: { ordre: [JSNP, 'a1'], ecartees: ['a2'] } },
    })
    expect(creeraitUneBoucle(etat, 'A', 'x1')).toBe(true)
  })

  it('termine sur des données qui contiennent déjà une boucle (fusion)', () => {
    const etat = graphe({ racines: ['A'], reponses: { A: ['a1'], B: ['b1'], C: ['c1'] }, sous: { a1: ['B'], b1: ['A'] } })
    expect(creeraitUneBoucle(etat, 'A', 'c1')).toBe(false)
    expect(creeraitUneBoucle(etat, 'B', 'a1')).toBe(true)
    expect([...descendants(etat, 'A')].sort()).toEqual(['A', 'B'])
  })
})

describe('cheminLePlusCourt (fil d’Ariane depuis la recherche)', () => {
  it('le plus court depuis les grandes questions, avec le parent d’arrivée', () => {
    const etat = base()
    expect(cheminLePlusCourt(etat, 'A')).toEqual({ questions: ['A'], parent: RACINE })
    expect(cheminLePlusCourt(etat, 'B')).toEqual({ questions: ['A', 'B'], parent: 'a1' })
    // C : A › B › C (3) ou E › C (2) → E › C
    expect(cheminLePlusCourt(etat, 'C')).toEqual({ questions: ['E', 'C'], parent: 'e1' })
  })

  it('à longueur égale : ordre de l’Accueil, puis ordre du classement', () => {
    const etat = graphe({
      racines: ['A', 'E'],
      reponses: { A: ['a1', 'a2'], E: ['e1'] },
      sous: { a2: ['X'], a1: ['X'], e1: ['X'] },
    })
    expect(cheminLePlusCourt(etat, 'X')).toEqual({ questions: ['A', 'X'], parent: 'a1' })
  })

  it('question sans place : chemin vide ; boucle : se termine', () => {
    const etat = graphe({
      racines: ['A'],
      reponses: { A: ['a1'], B: ['b1'], P: ['p1'], Q: ['q1'] },
      sous: { a1: ['B'], b1: ['A'], p1: ['Q'], q1: ['P'] },
    })
    expect(cheminLePlusCourt(etat, 'B')).toEqual({ questions: ['A', 'B'], parent: 'a1' })
    expect(cheminLePlusCourt(etat, 'P')).toEqual({ questions: [], parent: null })
    expect(cheminLePlusCourt(etat, 'inconnue')).toEqual({ questions: [], parent: null })
  })
})

describe('sansPlace et orphelinsAPlacer (CA-29)', () => {
  it('sansPlace : questions non supprimées qu’aucun chemin ne relie aux grandes questions, y compris en boucle', () => {
    const etat = graphe({
      racines: ['A'],
      reponses: { A: ['a1'], P: ['p1'], Q: ['q1'] },
      sous: { a1: ['B'], p1: ['Q'], q1: ['P'] },
    })
    expect(sansPlace(etat).map((q) => q.id)).toEqual(['P', 'Q'])
    expect(sansPlace(base())).toEqual([])
  })

  it('supprimer une réponse : seul le haut de la branche orpheline est à placer ; un pont garde sa place', () => {
    const avant = base()
    const apres = appliquer([{ table: 'reponses', fiche: { ...avant.reponses.get('a1')!, supprimeLe: J(3), modifieLe: J(3) } }], avant)
    // B perd sa place ; C reste atteignable par E → e1.
    expect(orphelinsAPlacer(avant, apres)).toEqual(['B'])
    expect(cheminLePlusCourt(apres, 'C').questions).not.toEqual([])
  })

  it('supprimer une grande question : ses branches orphelines, dans l’ordre (parents d’abord), sans les questions supprimées', () => {
    const avant = base()
    const apres = appliquer([{ table: 'questions', fiche: { ...avant.questions.get('A')!, supprimeLe: J(3), modifieLe: J(3) } }], avant)
    expect(orphelinsAPlacer(avant, apres)).toEqual(['B', 'D'])
  })

  it('branche orpheline qui contient une boucle (fusion) : une seule question placée, et ça se termine', () => {
    const avant = graphe({
      racines: ['A'],
      reponses: { A: ['a1'], B: ['b1'], C: ['c1'] },
      sous: { a1: ['B'], b1: ['C'], c1: ['B'] },
    })
    const apres = appliquer([{ table: 'reponses', fiche: { ...avant.reponses.get('a1')!, supprimeLe: J(3), modifieLe: J(3) } }], avant)
    expect(orphelinsAPlacer(avant, apres)).toEqual(['B'])
  })

  it('les questions déjà sans place avant ne sont pas concernées', () => {
    const avant = graphe({ racines: ['A'], reponses: { A: ['a1'], P: [] }, sous: { a1: ['B'] } })
    expect(orphelinsAPlacer(avant, avant)).toEqual([])
  })
})

describe('performance', () => {
  it('2 000 questions en chaîne et en éventail : parcours linéaires', () => {
    const reponses: Record<string, string[]> = {}
    const sous: Record<string, string[]> = {}
    for (let i = 0; i < 2000; i++) {
      reponses[`Q${i}`] = [`r${i}`]
      sous[`r${i}`] = [`Q${i + 1}`, ...(i > 10 ? [`Q${i - 10}`] : [])].filter((x) => x !== 'Q2000')
    }
    const etat = graphe({ racines: ['Q0'], reponses, sous })
    const t = performance.now()
    expect(cheminLePlusCourt(etat, 'Q1999').questions).toHaveLength(2000)
    expect(sansPlace(etat)).toEqual([])
    expect(creeraitUneBoucle(etat, 'Q0', 'r1999')).toBe(true)
    expect(performance.now() - t).toBeLessThan(1000)
  })
})

describe('pasReponduesParEndroit (CA-59, DT4)', () => {
  const ids = (l: { id: string }[]) => l.map((x) => x.id)

  it('grandes (ordre de l’Accueil), sous-questions (ordre du plus court chemin, avec son parent), sans place', () => {
    // A (grande, répondue) → a1 → B (vierge), C (vierge) ; a2 → D (répondue) → d1 → F (vierge) ; G (grande vierge) ;
    // E (grande vierge) aussi rangée sous a1 : comptée une fois, en grande question.
    let etat = graphe({
      racines: ['A', 'G', 'E'],
      reponses: { A: ['a1', 'a2'], D: ['d1'] },
      sous: { a1: ['B', 'C', 'E'], a2: ['D'], d1: ['F'] },
    })
    // H : sans place (rangement retiré, comme après une fusion), vierge.
    etat = appliquer(
      [
        { table: 'questions', fiche: { id: 'H', texte: 'Question H ?', creeLe: J(1), modifieLe: J(1) } },
        { table: 'questions', fiche: { id: 'X', texte: 'X ?', creeLe: J(1), modifieLe: J(1), supprimeLe: J(2) } },
      ],
      etat,
    )
    const p = pasReponduesParEndroit(etat)
    expect(ids(p.grandes)).toEqual(['G', 'E'])
    expect(p.sous.map((s) => [s.question.id, s.parent])).toEqual([
      ['B', 'a1'],
      ['C', 'a1'],
      ['F', 'd1'],
    ])
    expect(ids(p.sansPlace)).toEqual(['H'])
    expect(pasReponduesParEndroit(etat)).toBe(p) // en cache
  })

  it('aucune question vierge : tout est vide', () => {
    const p = pasReponduesParEndroit(graphe({ racines: ['A'], reponses: { A: ['a1'] }, sous: {} }))
    expect(p).toEqual({ grandes: [], sous: [], sansPlace: [] })
  })

  it('une réponse ajoutée (même écartée) fait sortir la question', () => {
    let etat = graphe({ racines: ['A'], reponses: { A: ['a1'] }, sous: { a1: ['B'] } })
    expect(pasReponduesParEndroit(etat).sous).toHaveLength(1)
    etat = appliquer(
      [
        { table: 'reponses', fiche: { id: 'b1', questionId: 'B', creeLe: J(3), modifieLe: J(3) } },
        { table: 'classementVersions', fiche: { id: 'cB', questionId: 'B', ordre: [JSNP], ecartees: ['b1'], creeLe: J(3) } },
      ],
      etat,
    )
    expect(pasReponduesParEndroit(etat).sous).toEqual([])
  })

  it('2 000 questions dont 495 vierges : rapide', () => {
    // 20 grandes questions, chacune avec 1 réponse et 99 sous-questions ; vierges sous les 5 premières seulement.
    const racines = Array.from({ length: 20 }, (_, g) => `G${g}`)
    const reponses: Record<string, string[]> = {}
    const sous: Record<string, string[]> = {}
    for (const g of racines.slice(0, 5)) {
      reponses[g] = [`${g}r`]
      sous[`${g}r`] = Array.from({ length: 99 }, (_, i) => `${g}-${i}`)
    }
    for (const g of racines.slice(5)) {
      reponses[g] = [`${g}r`]
      sous[`${g}r`] = Array.from({ length: 99 }, (_, i) => `${g}-${i}`)
      for (const s of sous[`${g}r`]) reponses[s] = [`${s}r`]
    }
    const etat = graphe({ racines, reponses, sous })
    const t = performance.now()
    const p = pasReponduesParEndroit(etat)
    expect(p.grandes.length + p.sous.length + p.sansPlace.length).toBe(495)
    expect(performance.now() - t).toBeLessThan(500)
  })
})
