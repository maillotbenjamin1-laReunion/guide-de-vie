import { describe, expect, it } from 'vitest'
import { etatApprofondir } from '../../test/approfondir'
import { annonceToutAccepte, messageFin, sujetDe, texteCompte, texteIgnorees, texteNonTraitees, texteTerminer, texteToutAccepter } from './textes'

describe('textes d’Approfondir', () => {
  it('sujetDe : question, réponse, ou null si elle n’existe plus', () => {
    const e = etatApprofondir()
    expect(sujetDe(e, { type: 'question', id: 'libre' })).toBe('Avons-nous un libre arbitre ?')
    expect(sujetDe(e, { type: 'reponse', id: 'l1' })).toBe('Non, tout est déterminé')
    expect(sujetDe(e, { type: 'reponse', id: 'x' })).toBeNull()
    expect(sujetDe(e, { type: 'question', id: 'x' })).toBeNull()
  })

  it('« Tout accepter » : libellé et annonce, accordés (retour #4)', () => {
    expect(texteToutAccepter('question', 4)).toBe('Tout accepter (4 questions)')
    expect(texteToutAccepter('reponse', 2)).toBe('Tout accepter (2 autres réponses)')
    expect(texteToutAccepter('objection', 3)).toBe('Tout accepter (3 objections)')
    expect(annonceToutAccepte('question', 4)).toBe('4 questions acceptées. Annulable carte par carte.')
    expect(annonceToutAccepte('objection', 1)).toBe('1 objection acceptée. Annulable carte par carte.')
  })

  it('accords', () => {
    expect(texteCompte(1, 0)).toBe('1 proposition · 0 acceptée')
    expect(texteCompte(7, 2)).toBe('7 propositions · 2 acceptées')
    expect(texteIgnorees(0, 0)).toEqual([])
    expect(texteIgnorees(1, 0)).toEqual(['1 ligne non reconnue.'])
    expect(texteIgnorees(2, 10)).toEqual(['2 lignes non reconnues.', '10 propositions de plus ignorées (50 au plus).'])
    expect(texteTerminer(0)).toBe('Terminer (0 acceptée)')
    expect(texteTerminer(3)).toBe('Terminer (3 acceptées)')
    expect(texteNonTraitees(1)).toBe('1 proposition non traitée sera abandonnée.')
    expect(texteNonTraitees(2)).toBe('2 propositions non traitées seront abandonnées.')
  })

  it('messageFin', () => {
    expect(messageFin({ appliquees: 0, ignorees: [] })).toBe('Rien ajouté')
    expect(messageFin({ appliquees: 1, ignorees: [] })).toBe('1 ajout dans ton arbre')
    expect(messageFin({ appliquees: 3, ignorees: [{ id: 'p1', raison: 'La réponse visée n’existe plus.' }] })).toBe(
      '3 ajouts dans ton arbre. 1 proposition non appliquée : La réponse visée n’existe plus',
    )
  })
})
