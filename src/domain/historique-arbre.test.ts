import { describe, expect, it } from 'vitest'
import { graphe, J } from '../test/graphe'
import { ajouterSousQuestion, rangerAussiSous, retraitRangement, type Contexte } from './actions'
import { appliquer } from './etat'
import { historiqueQuestion, historiqueReponse } from './historique'

const ctx = (maintenant: string, id = 'n'): Contexte => ({ maintenant: () => maintenant, nouvelId: () => id })

describe('historique : sous-questions ajoutées et retirées (CA-30)', () => {
  it('question et réponse : ajout (création ou « ranger aussi sous »), retrait, du plus récent au plus ancien', () => {
    let etat = graphe({ racines: ['A', 'B'], reponses: { A: ['a1'], B: [] }, sous: {} })
    etat = appliquer(ajouterSousQuestion(etat, 'a1', 'Nouvelle ?', ctx(J(10), 'N')), etat)
    etat = appliquer(rangerAussiSous(etat, 'B', 'a1', ctx(J(11))), etat)
    etat = appliquer(retraitRangement(etat, 'N', 'a1', 'grandesQuestions', ctx(J(12))).ecritures, etat)
    const hq = historiqueQuestion(etat, 'A').filter((e) => e.type.startsWith('sous'))
    expect(hq).toEqual([
      { type: 'sousQuestionRetiree', date: J(12), questionId: 'N', texte: 'Nouvelle ?', reponseId: 'a1' },
      { type: 'sousQuestion', date: J(11), questionId: 'B', texte: 'Question B ?', reponseId: 'a1' },
      { type: 'sousQuestion', date: J(10), questionId: 'N', texte: 'Nouvelle ?', reponseId: 'a1' },
    ])
    expect(historiqueReponse(etat, 'a1').filter((e) => e.type.startsWith('sous')).map((e) => [e.type, e.date])).toEqual([
      ['sousQuestionRetiree', J(12)],
      ['sousQuestion', J(11)],
      ['sousQuestion', J(10)],
    ])
    // Rien dans l'historique de la question rangée elle-même ni des grandes questions (la racine n'a pas d'historique).
    expect(historiqueQuestion(etat, 'B')).toEqual([])
  })
})
