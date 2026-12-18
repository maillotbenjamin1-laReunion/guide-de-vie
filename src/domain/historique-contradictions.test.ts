import { describe, expect, it } from 'vitest'
import { J, graphe } from '../test/graphe'
import { marquerContradiction, modifierReponse, retirerContradiction, type Contexte } from './actions'
import { appliquer, type Etat } from './etat'
import { historiqueQuestion, historiqueReponse } from './historique'

const ctx = (jour: number): Contexte => ({ maintenant: () => J(jour), nouvelId: () => `id-${jour}` })

/** Q1 (a1, a2), Q2 (b1) ; J5 a1~b1 marquée, J6 a1~a2 marquée, J7 a1~b1 retirée, J8 b1 modifiée. */
function scenario(): Etat {
  let e = graphe({ racines: ['Q1', 'Q2'], reponses: { Q1: ['a1', 'a2'], Q2: ['b1'] }, sous: {} })
  e = appliquer(marquerContradiction(e, 'a1', 'b1', ctx(5)), e)
  e = appliquer(marquerContradiction(e, 'a2', 'a1', ctx(6)), e)
  e = appliquer(retirerContradiction(e, 'a1~b1', ctx(7)), e)
  e = appliquer(modifierReponse(e, 'b1', { texte: 'B1 modifiée', pourquoi: '' }, ctx(8)), e)
  return e
}

describe('historique : contradictions marquées / retirées (CA-30)', () => {
  it('question : une entrée par lien (même entre deux de ses réponses), textes actuels', () => {
    const h = historiqueQuestion(scenario(), 'Q1').filter((x) => x.type.startsWith('contradiction'))
    expect(h).toEqual([
      expect.objectContaining({ type: 'contradictionRetiree', date: J(7), reponseId: 'a1', autreId: 'b1', autreTexte: 'B1 modifiée' }),
      expect.objectContaining({ type: 'contradiction', date: J(6), texte: 'Réponse a1', autreTexte: 'Réponse a2' }),
      expect.objectContaining({ type: 'contradiction', date: J(5), reponseId: 'a1', autreId: 'b1' }),
    ])
  })

  it('réponse : chaque côté voit le lien ; l’autre question aussi', () => {
    const e = scenario()
    const types = (r: string) => historiqueReponse(e, r).filter((x) => x.type.startsWith('contradiction'))
    expect(types('b1').map((x) => [x.type, x.date])).toEqual([
      ['contradictionRetiree', J(7)],
      ['contradiction', J(5)],
    ])
    expect(types('a2')).toEqual([expect.objectContaining({ type: 'contradiction', autreId: 'a1', date: J(6) })])
    expect(historiqueQuestion(e, 'Q2').filter((x) => x.type.startsWith('contradiction'))).toHaveLength(2)
  })

  it('« via Approfondir » est gardé (étape 11), « saisie » ne s’affiche pas', () => {
    let e = graphe({ racines: ['Q1', 'Q2'], reponses: { Q1: ['a1'], Q2: ['b1'] }, sous: {} })
    e = appliquer(marquerContradiction(e, 'a1', 'b1', ctx(5), 'approfondir'), e)
    expect(historiqueReponse(e, 'a1')[0]).toMatchObject({ type: 'contradiction', via: 'approfondir' })
    let f = graphe({ racines: ['Q1', 'Q2'], reponses: { Q1: ['a1'], Q2: ['b1'] }, sous: {} })
    f = appliquer(marquerContradiction(f, 'a1', 'b1', ctx(5)), f)
    expect(historiqueReponse(f, 'a1')[0]).not.toHaveProperty('via')
  })
})
