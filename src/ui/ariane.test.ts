import { describe, expect, it } from 'vitest'
import { RACINE } from '../db/types'
import { graphe } from '../test/graphe'
import { contexteQuestion, libellesAriane } from './ariane'
import { cheminHistorique, cheminQuestion, cheminReponse, lireChemin } from './libelleEcran'

/** A → a1 → B → b1 → C ; E → e1 → C (pont) ; C → c1 → D. */
const etat = graphe({
  racines: ['A', 'E'],
  reponses: { A: ['a1'], B: ['b1'], C: ['c1'], E: ['e1'] },
  sous: { a1: ['B'], b1: ['C'], e1: ['C'], c1: ['D'] },
})

describe('lireChemin / cheminQuestion', () => {
  it('question avec ou sans endroit d’arrivée, historique, réponse ; ids encodés', () => {
    expect(cheminQuestion('a/b', 'r 1')).toBe('/q/a%2Fb/sous/r%201')
    expect(lireChemin(cheminQuestion('a/b', 'r 1'))).toEqual({ type: 'question', id: 'a/b', parent: 'r 1' })
    expect(lireChemin(cheminQuestion('x'))).toEqual({ type: 'question', id: 'x' })
    expect(lireChemin(cheminHistorique('x'))).toEqual({ type: 'historique', id: 'x' })
    expect(lireChemin(cheminReponse('r'))).toEqual({ type: 'reponse', id: 'r' })
    expect(lireChemin('/chercher')).toBeNull()
  })
})

describe('contexteQuestion : fil d’Ariane du chemin d’arrivée (CA-17)', () => {
  it('suit le chemin parcouru, même quand ce n’est pas le plus court', () => {
    const pile = ['/', cheminQuestion('A'), cheminQuestion('B', 'a1'), cheminQuestion('C', 'b1')]
    expect(contexteQuestion(etat, pile)).toEqual({ chemin: ['A', 'B', 'C'], ici: 'b1' })
    const plusLoin = [...pile, cheminQuestion('D', 'c1')]
    expect(contexteQuestion(etat, plusLoin)).toEqual({ chemin: ['A', 'B', 'C', 'D'], ici: 'c1' })
  })

  it('en passant par la vue réponse', () => {
    const pile = ['/', cheminQuestion('E'), cheminReponse('e1'), cheminQuestion('C', 'e1')]
    expect(contexteQuestion(etat, pile)).toEqual({ chemin: ['E', 'C'], ici: 'e1' })
  })

  it('depuis la recherche (sans endroit) : le plus court chemin', () => {
    expect(contexteQuestion(etat, ['/chercher', cheminQuestion('C')])).toEqual({ chemin: ['E', 'C'], ici: 'e1' })
    expect(contexteQuestion(etat, ['/chercher', cheminQuestion('A')])).toEqual({ chemin: ['A'], ici: RACINE })
  })

  it('ouverte directement sous un endroit (rechargement) : plus court chemin jusqu’au parent', () => {
    expect(contexteQuestion(etat, ['/', cheminQuestion('C', 'b1')])).toEqual({ chemin: ['A', 'B', 'C'], ici: 'b1' })
  })

  it('endroit qui n’existe plus (retiré, inconnu) : plus court chemin', () => {
    expect(contexteQuestion(etat, ['/', cheminQuestion('C', 'a1')])).toEqual({ chemin: ['E', 'C'], ici: 'e1' })
  })

  it('« Aussi dans tes grandes questions » : endroit racine', () => {
    const pont = graphe({ racines: ['A', 'B'], reponses: { A: ['a1'] }, sous: { a1: ['B'] } })
    expect(contexteQuestion(pont, ['/', cheminQuestion('B', 'a1')])).toEqual({ chemin: ['A', 'B'], ici: 'a1' })
    expect(contexteQuestion(pont, ['/', cheminQuestion('B', 'a1'), cheminQuestion('B', RACINE)])).toEqual({
      chemin: ['B'],
      ici: RACINE,
    })
  })

  it('boucle (fusion) : la question n’est jamais répétée dans son propre chemin', () => {
    const boucle = graphe({ racines: ['A'], reponses: { A: ['a1'], B: ['b1'] }, sous: { a1: ['B'], b1: ['A'] } })
    const pile = ['/', cheminQuestion('A'), cheminQuestion('B', 'a1'), cheminQuestion('A', 'b1')]
    expect(contexteQuestion(boucle, pile)).toEqual({ chemin: ['A'], ici: 'b1' })
  })

  it('question sans place : elle seule, endroit inconnu', () => {
    const seule = graphe({ racines: [], reponses: { P: [] }, sous: {} })
    expect(contexteQuestion(seule, ['/', cheminQuestion('P')])).toEqual({ chemin: ['P'], ici: null })
  })

  it('libellés : « Accueil », puis « … » et les 2 dernières au-delà de 3', () => {
    expect(libellesAriane(etat, ['A', 'B'])).toEqual(['Accueil', 'Question A ?', 'Question B ?'])
    expect(libellesAriane(etat, ['A', 'B', 'C', 'D'])).toEqual(['Accueil', '…', 'Question C ?', 'Question D ?'])
  })
})
