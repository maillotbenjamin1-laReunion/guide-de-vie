import { describe, expect, it } from 'vitest'
import type { EvaluationScience } from '../../db/types'
import { J, graphe } from '../../test/graphe'
import { evaluerScience, enregistrerClassement, type Contexte } from '../../domain/actions'
import { appliquer } from '../../domain/etat'
import { brouillonInitial, memeBrouillon, sourcesSaisies } from './brouillon'
import { avecAvertissement, DUREE_AVERTISSEMENT, messageApresEvaluation } from './messages'

const ctx: Contexte = { maintenant: () => J(10), nouvelId: () => 'ev' }

describe('brouillon de la feuille d’évaluation', () => {
  it('sans évaluation (ou remise à zéro) : aucun niveau présélectionné', () => {
    expect(brouillonInitial(undefined)).toEqual({ niveau: null, justification: '', sources: [] })
    const reset: EvaluationScience = { id: 'x', cible: 'reponse', cibleId: 'a', niveau: 'non_evalue', justification: 'j', sources: [], origine: 'manuel', creeLe: J(1) }
    expect(brouillonInitial(reset).niveau).toBeNull()
  })

  it('reprend le niveau, la justification et les sources de l’évaluation courante', () => {
    const b = brouillonInitial({
      id: 'x',
      cible: 'reponse',
      cibleId: 'a',
      niveau: 'debattu',
      justification: 'J',
      sources: [{ texte: 'S', url: 'https://s.org', verifiee: false }],
      origine: 'ia',
      creeLe: J(1),
    })
    expect(b.niveau).toBe('debattu')
    expect(b.sources).toEqual([{ cle: 0, texte: 'S', url: 'https://s.org', depart: { texte: 'S', url: 'https://s.org', verifiee: false } }])
    expect(memeBrouillon(b, { ...b })).toBe(true)
    expect(memeBrouillon(b, { ...b, justification: 'K' })).toBe(false)
  })

  it('une source reprise sans changement garde « non vérifiée » ; modifiée ou nouvelle, c’est une saisie', () => {
    const depart = { texte: 'S', url: '', verifiee: false }
    expect(
      sourcesSaisies([
        { cle: 0, texte: ' S ', url: '', depart },
        { cle: 1, texte: 'S2', url: '', depart },
        { cle: 2, texte: 'Nouvelle', url: '' },
      ]),
    ).toEqual([
      { texte: ' S ', url: '', verifiee: false },
      { texte: 'S2', url: '' },
      { texte: 'Nouvelle', url: '' },
    ])
  })
})

describe('messages après une action (CA-S9)', () => {
  const base = () => graphe({ racines: ['Q1'], reponses: { Q1: ['a1', 'a2'] }, sous: {} })

  it('évaluation : « Évaluation enregistrée » ou l’avertissement doux (8 s) à la place', () => {
    const avant = base()
    const contraire = appliquer(evaluerScience(avant, 'reponse', 'a1', { niveau: 'contraire', justification: '', sources: [] }, ctx), avant)
    expect(messageApresEvaluation(avant, contraire)).toEqual({
      texte: 'Cette réponse de ton fil vert va contre les preuves disponibles. Tu peux la garder : c’est ton choix.',
      duree: DUREE_AVERTISSEMENT,
    })
    const etabli = appliquer(evaluerScience(avant, 'reponse', 'a1', { niveau: 'etabli', justification: '', sources: [] }, ctx), avant)
    expect(messageApresEvaluation(avant, etabli)).toEqual({ texte: 'Évaluation enregistrée' })
  })

  it('changement de n°1 : le message de l’action suivi de l’avertissement ; sinon rien', () => {
    const e = appliquer(evaluerScience(base(), 'reponse', 'a2', { niveau: 'contraire', justification: '', sources: [] }, ctx), base())
    const apres = appliquer(enregistrerClassement(e, 'Q1', { ordre: ['a2', 'a1', '?'], ecartees: [] }, '', { ...ctx, nouvelId: () => 'c' }), e)
    expect(avecAvertissement(e, apres, 'Classement enregistré')?.texte).toMatch(/^Classement enregistré\. Cette réponse de ton fil vert/)
    expect(avecAvertissement(e, e, 'x')).toBeNull()
  })
})
