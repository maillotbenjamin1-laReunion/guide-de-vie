import { describe, expect, it } from 'vitest'
import { JSNP, RACINE } from '../db/types'
import { graphe } from '../test/graphe'
import { placeFilVert, questionDansFilVert, reponsesFilVert } from './filVert'

describe('placeFilVert (emplacement canonique, partagé avec l’étape 8)', () => {
  it('descend seulement par les n°1 ; branche non retenue hors fil vert (CA-23)', () => {
    const etat = graphe({
      racines: ['A'],
      reponses: { A: ['a1', 'a2'], B: ['b1'], C: ['c1'] },
      sous: { a1: ['B'], a2: ['C'] },
    })
    expect(questionDansFilVert(etat, 'A')).toBe(true)
    expect(questionDansFilVert(etat, 'B')).toBe(true)
    expect(questionDansFilVert(etat, 'C')).toBe(false) // sous a2, qui n'est pas n°1
    expect([...reponsesFilVert(etat)]).toEqual(['a1', 'b1'])
    expect(reponsesFilVert(etat).has('c1')).toBe(false) // n°1 de C, mais branche non retenue
  })

  it('« Je ne sais pas encore » en tête : la question est dans le fil vert, ses sous-questions non (CA-21)', () => {
    const etat = graphe({
      racines: ['A'],
      reponses: { A: ['a1'], B: ['b1'] },
      sous: { a1: ['B'] },
      classements: { A: { ordre: [JSNP, 'a1'] } },
    })
    expect(questionDansFilVert(etat, 'A')).toBe(true)
    expect(questionDansFilVert(etat, 'B')).toBe(false)
    expect(reponsesFilVert(etat).size).toBe(0)
  })

  it('pont : développée à l’endroit le plus proche des grandes questions', () => {
    const etat = graphe({
      racines: ['A', 'E'],
      reponses: { A: ['a1'], B: ['b1'], C: ['c1'], E: ['e1'] },
      sous: { a1: ['B'], b1: ['C'], e1: ['C'] },
    })
    expect(placeFilVert(etat).place.get('C')).toBe('e1')
    expect(placeFilVert(etat).place.get('A')).toBe(RACINE)
  })

  it('boucle après fusion : se termine, chaque question une seule fois', () => {
    const etat = graphe({
      racines: ['A'],
      reponses: { A: ['a1'], B: ['b1'] },
      sous: { a1: ['B'], b1: ['A'] },
    })
    expect([...placeFilVert(etat).place.keys()]).toEqual(['A', 'B'])
    expect([...reponsesFilVert(etat)]).toEqual(['a1', 'b1'])
  })

  it('calculé une fois par état', () => {
    const etat = graphe({ racines: ['A'], reponses: { A: [] }, sous: {} })
    expect(placeFilVert(etat)).toBe(placeFilVert(etat))
  })
})
