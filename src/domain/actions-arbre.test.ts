import { describe, expect, it } from 'vitest'
import { JSNP, RACINE, type Idee } from '../db/types'
import { graphe, J } from '../test/graphe'
import {
  ajouterSousQuestion,
  ecarterReponse,
  ErreurAction,
  estDernierEndroit,
  MESSAGE_BOUCLE,
  mettreDansGrandesQuestions,
  rangerAussiSous,
  rangerIdeeEnQuestion,
  retraitRangement,
  suppressionQuestion,
  suppressionReponse,
  type Contexte,
} from './actions'
import { cheminLePlusCourt, parents, sansPlace, sousQuestions } from './arbre'
import { classementEffectif, n1 } from './classement'
import { appliquer, type Ecritures, type Etat } from './etat'
import { grandesQuestions } from './questions'

function ctx(maintenant = J(17), prefixe = 'id'): Contexte {
  let n = 0
  return { maintenant: () => maintenant, nouvelId: () => `${prefixe}-${++n}` }
}
const faire = (etat: Etat, e: Ecritures): Etat => appliquer(e, etat)

/** A (grande) → a1 → B → b1 → C ; A → a2 → D ; E (grande) → e1. */
const base = () =>
  graphe({
    racines: ['A', 'E'],
    reponses: { A: ['a1', 'a2'], B: ['b1'], C: ['c1'], D: [], E: ['e1'] },
    sous: { a1: ['B'], b1: ['C'], a2: ['D'] },
  })

describe('ajouterSousQuestion (CA-25)', () => {
  it('nouvelle question rangée en bas, sous la réponse', () => {
    const etat = base()
    const e = ajouterSousQuestion(etat, 'a1', '  Et alors ?  ', ctx())
    expect(e).toEqual([
      { table: 'questions', fiche: { id: 'id-1', texte: 'Et alors ?', creeLe: J(17), modifieLe: J(17) } },
      {
        table: 'rattachements',
        fiche: { id: 'a1>id-1', questionId: 'id-1', parentId: 'a1', ordre: 1, creeLe: J(17), modifieLe: J(17) },
      },
    ])
    expect(sousQuestions(faire(etat, e), 'a1').map((s) => s.question.texte)).toEqual(['Question B ?', 'Et alors ?'])
  })

  it('texte vide ou réponse supprimée : refus', () => {
    const etat = base()
    expect(() => ajouterSousQuestion(etat, 'a1', '  ', ctx())).toThrow('À remplir.')
    const sup = faire(etat, suppressionReponse(etat, 'a1', ctx()).ecritures)
    expect(() => ajouterSousQuestion(sup, 'a1', 'x', ctx())).toThrow("Cette réponse n'existe plus.")
  })
})

describe('rangerAussiSous (CA-26, CA-27)', () => {
  it('la même question à deux endroits ; ses réponses et son classement sont partagés', () => {
    const etat = base()
    const apres = faire(etat, rangerAussiSous(etat, 'D', 'e1', ctx()))
    expect(parents(apres, 'D').map((r) => r.parentId)).toEqual(['a2', 'e1'])
    expect(sousQuestions(apres, 'e1').map((s) => s.question.id)).toEqual(['D'])
    expect(apres.rattachements.get('e1>D')).toMatchObject({ ordre: 0, creeLe: J(17) })
  })

  it('boucle refusée avec le message clair, sur toute la descendance', () => {
    const etat = base()
    expect(() => rangerAussiSous(etat, 'A', 'c1', ctx())).toThrow(new ErreurAction(MESSAGE_BOUCLE))
    expect(() => rangerAussiSous(etat, 'A', 'a1', ctx())).toThrow(MESSAGE_BOUCLE)
    expect(MESSAGE_BOUCLE).toBe('Cette question contient déjà cette réponse plus bas : la ranger ici ferait une boucle.')
  })

  it('déjà rangée là : refus ; un rangement retiré est repris (même id, sans supprimeLe)', () => {
    const etat = base()
    expect(() => rangerAussiSous(etat, 'B', 'a1', ctx())).toThrow('Elle est déjà rangée sous cette réponse.')
    let e2 = faire(etat, rangerAussiSous(etat, 'D', 'e1', ctx(J(17))))
    e2 = faire(e2, retraitRangement(e2, 'D', 'e1', 'rien', ctx(J(18))).ecritures)
    expect(e2.rattachements.get('e1>D')?.supprimeLe).toBe(J(18))
    const repris = rangerAussiSous(e2, 'D', 'e1', ctx(J(19)))
    expect(repris).toHaveLength(1)
    expect(repris[0].fiche).toEqual({
      id: 'e1>D',
      questionId: 'D',
      parentId: 'e1',
      ordre: 0,
      creeLe: J(19),
      modifieLe: J(19),
      // Le cycle précédent est gardé pour l'historique (relecture finale, point 2).
      evenements: [
        { type: 'fait', le: J(17) },
        { type: 'retire', le: J(18) },
      ],
    })
  })
})

describe('retraitRangement (CA-28)', () => {
  it('rangée ailleurs : seul ce rangement disparaît (suppression logique)', () => {
    let etat = base()
    etat = faire(etat, rangerAussiSous(etat, 'D', 'e1', ctx()))
    expect(estDernierEndroit(etat, 'D', 'a2')).toBe(false)
    const r = retraitRangement(etat, 'D', 'a2', 'rien', ctx(J(18)))
    expect(r.placees).toEqual([])
    expect(r.ecritures).toEqual([
      { table: 'rattachements', fiche: expect.objectContaining({ id: 'a2>D', supprimeLe: J(18), modifieLe: J(18) }) },
    ])
    const apres = faire(etat, r.ecritures)
    expect(parents(apres, 'D').map((x) => x.parentId)).toEqual(['e1'])
    expect(apres.questions.get('D')?.supprimeLe).toBeUndefined()
  })

  it('dernier endroit : refus sans choix ; « La mettre dans les grandes questions »', () => {
    const etat = base()
    expect(estDernierEndroit(etat, 'D', 'a2')).toBe(true)
    expect(() => retraitRangement(etat, 'D', 'a2', 'rien', ctx())).toThrow(/dernier endroit/)
    const apres = faire(etat, retraitRangement(etat, 'D', 'a2', 'grandesQuestions', ctx()).ecritures)
    expect(parents(apres, 'D').map((x) => x.parentId)).toEqual([RACINE])
    expect(grandesQuestions(apres).map((g) => g.question.id)).toEqual(['A', 'E', 'D'])
  })

  it('retirer des grandes questions : seulement si elle est rangée ailleurs (CA-16)', () => {
    let etat = base()
    expect(() => retraitRangement(etat, 'E', RACINE, 'grandesQuestions', ctx())).toThrow(/dernier endroit/)
    etat = faire(etat, rangerAussiSous(etat, 'E', 'b1', ctx()))
    const apres = faire(etat, retraitRangement(etat, 'E', RACINE, 'rien', ctx()).ecritures)
    expect(grandesQuestions(apres).map((g) => g.question.id)).toEqual(['A'])
    expect(cheminLePlusCourt(apres, 'E').questions).toEqual(['A', 'B', 'E'])
  })

  it('l’autre endroit n’est relié à rien (boucle venue d’une fusion) : placée d’office dans les grandes questions', () => {
    // A → a1 → B ; B est aussi sous c1, réponse de C, elle-même sous b1 (boucle B → C → B).
    const etat = graphe({
      racines: ['A'],
      reponses: { A: ['a1'], B: ['b1'], C: ['c1'] },
      sous: { a1: ['B'], b1: ['C'], c1: ['B'] },
    })
    const r = retraitRangement(etat, 'B', 'a1', 'rien', ctx())
    expect(r.placees).toEqual(['B'])
    expect(sansPlace(faire(etat, r.ecritures))).toEqual([])
  })

  it('n’est plus rangée ici : refus', () => {
    expect(() => retraitRangement(base(), 'D', 'e1', 'rien', ctx())).toThrow("Elle n'est plus rangée ici.")
  })
})

describe('suppressions (CA-29)', () => {
  it('question : logique ; ses sous-questions sans autre endroit vont dans les grandes questions, nommées', () => {
    let etat = base()
    etat = faire(etat, rangerAussiSous(etat, 'C', 'e1', ctx())) // C a un autre endroit
    const r = suppressionQuestion(etat, 'A', ctx(J(18)))
    expect(r.placees).toEqual(['B', 'D'])
    const apres = faire(etat, r.ecritures)
    expect(apres.questions.get('A')).toMatchObject({ supprimeLe: J(18) })
    expect(apres.reponses.get('a1')?.supprimeLe).toBeUndefined() // rien d'autre n'est touché
    expect(grandesQuestions(apres).map((g) => g.question.id)).toEqual(['E', 'B', 'D'])
    expect(parents(apres, 'C').map((x) => x.parentId)).toEqual(['b1', 'e1'])
    expect(sansPlace(apres)).toEqual([])
  })

  it('réponse : logique, quitte le classement, ses sous-questions orphelines sont placées', () => {
    const etat = base()
    const r = suppressionReponse(etat, 'a1', ctx(J(18)))
    expect(r.placees).toEqual(['B'])
    const apres = faire(etat, r.ecritures)
    expect(apres.reponses.get('a1')).toMatchObject({ supprimeLe: J(18) })
    expect(n1(apres, 'A')).toBe('a2')
    expect(cheminLePlusCourt(apres, 'C').questions).toEqual(['B', 'C'])
    expect(apres.rattachements.get('racine>B')).toMatchObject({ ordre: 2, parentId: RACINE })
  })

  it('une question qui était grande question avant (rangement retiré) reprend son rangement d’origine', () => {
    let etat = base()
    etat = faire(etat, rangerAussiSous(etat, 'E', 'a1', ctx(J(17))))
    etat = faire(etat, retraitRangement(etat, 'E', RACINE, 'rien', ctx(J(18))).ecritures)
    const r = suppressionReponse(etat, 'a1', ctx(J(19)))
    expect(r.placees).toEqual(['B', 'E'])
    const repris = r.ecritures.find((e) => e.fiche.id === 'racine>E')!.fiche
    expect(repris).not.toHaveProperty('supprimeLe')
    expect(repris).toMatchObject({ modifieLe: J(19) })
  })

  it('« Écarter plutôt » : nouveau classement, la réponse passe dans les écartées', () => {
    const etat = base()
    const apres = faire(etat, ecarterReponse(etat, 'a1', ctx(J(18))))
    expect(classementEffectif(apres, 'A')).toEqual({ ordre: ['a2', JSNP], ecartees: ['a1'] })
    expect(() => ecarterReponse(apres, 'a1', ctx())).toThrow('Cette réponse est déjà écartée.')
    // Les sous-questions d'une réponse écartée gardent leur place.
    expect(sansPlace(apres)).toEqual([])
  })
})

describe('mettreDansGrandesQuestions (question sans place)', () => {
  it('ajoute en bas ; refus si elle y est déjà', () => {
    const etat = graphe({ racines: ['A'], reponses: { A: [], P: [] }, sous: {} })
    const apres = faire(etat, mettreDansGrandesQuestions(etat, 'P', ctx()))
    expect(grandesQuestions(apres).map((g) => g.question.id)).toEqual(['A', 'P'])
    expect(() => mettreDansGrandesQuestions(apres, 'P', ctx())).toThrow('Elle est déjà dans tes grandes questions.')
  })
})

describe('rangerIdeeEnQuestion en sous-question (CA-3)', () => {
  const idee: Idee = { id: 'i', texte: 'Pourquoi ?', creeLe: J(16), modifieLe: J(16) }
  it('rangée sous une réponse, l’idée marquée rangée', () => {
    const etat = appliquer([{ table: 'idees', fiche: idee }], base())
    const apres = faire(etat, rangerIdeeEnQuestion(etat, 'i', 'Pourquoi ?', ctx(), 'b1'))
    expect(sousQuestions(apres, 'b1').map((s) => s.question.texte)).toEqual(['Question C ?', 'Pourquoi ?'])
    expect(apres.idees.get('i')).toMatchObject({ rangeeEn: { type: 'question', id: 'id-1' }, rangeeLe: J(17) })
    expect(grandesQuestions(apres)).toHaveLength(2)
  })

  it('réponse disparue : refus', () => {
    const etat = appliquer([{ table: 'idees', fiche: idee }], base())
    expect(() => rangerIdeeEnQuestion(etat, 'i', 'x', ctx(), 'inconnue')).toThrow("Cette réponse n'existe plus.")
  })
})
