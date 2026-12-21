import { describe, expect, it } from 'vitest'
import { JSNP, RACINE, type ClassementVersion, type Idee, type ReponseVersion } from '../db/types'
import {
  ajouterReponse,
  creerGrandeQuestion,
  deplacerGrandeQuestion,
  ErreurAction,
  modifierReponse,
  rangerIdeeEnQuestion,
  rangerIdeeEnReponse,
  renommerQuestion,
  suppressionQuestion,
  type Contexte,
} from './actions'
import { classementEffectif, n1, rang } from './classement'
import { appliquer, construireEtat, type Ecritures, type Etat } from './etat'
import { ideesATrier } from './idees'
import { grandesQuestions, questionActive } from './questions'
import { ajouteeEnN1, historiqueVersions, texteReponse, versionsDe } from './reponses'
import { fichesSeed } from './seed'

const J = (jour: number, heure = 10) => `2026-12-${String(jour).padStart(2, '0')}T${String(heure).padStart(2, '0')}:00:00.000Z`

/** Horloge fixe, ids `id-1`, `id-2`… */
function ctx(maintenant = J(17), prefixe = 'id'): Contexte {
  let n = 0
  return { maintenant: () => maintenant, nouvelId: () => `${prefixe}-${++n}` }
}
const seed = (): Etat => construireEtat(fichesSeed())
const faire = (etat: Etat, e: Ecritures): Etat => appliquer(e, etat)
const idee = (id: string, texte = 'Une idée'): Idee => ({ id, texte, creeLe: J(16), modifieLe: J(16) })

describe('grandes questions (CA-16)', () => {
  it('nouvelle grande question : en bas de la liste, sans limite', () => {
    let etat = seed()
    for (let i = 0; i < 30; i++) etat = faire(etat, creerGrandeQuestion(etat, `  Q${i} ?  `, { ...ctx(), nouvelId: () => `n${i}` }))
    const liste = grandesQuestions(etat)
    expect(liste).toHaveLength(44)
    expect(liste[14].question).toMatchObject({ id: 'n0', texte: 'Q0 ?' })
    expect(liste[43].question.id).toBe('n29')
    expect(liste[43].rattachement).toMatchObject({ id: `${RACINE}>n29`, parentId: RACINE, ordre: 43 })
  })

  it('texte vide refusé', () => {
    expect(() => creerGrandeQuestion(seed(), '   ', ctx())).toThrow(new ErreurAction('À remplir.'))
  })

  it('renommer : nouveau texte, modifieLe plus récent ; rien si identique ; question supprimée refusée', () => {
    const etat = seed()
    const e = renommerQuestion(etat, 'seed-vie', ' La vie ? ', ctx())
    expect(e).toEqual([{ table: 'questions', fiche: expect.objectContaining({ id: 'seed-vie', texte: 'La vie ?', modifieLe: J(17) }) }])
    expect(renommerQuestion(etat, 'seed-vie', "Qu'est-ce que la vie ?", ctx())).toEqual([])
    const sup = faire(etat, suppressionQuestion(etat, 'seed-vie', ctx()).ecritures)
    expect(() => renommerQuestion(sup, 'seed-vie', 'x', ctx())).toThrow("Cette question n'existe plus.")
  })

  it('renommer quand l’horloge a reculé : modifieLe reste après l’ancien', () => {
    const e = renommerQuestion(seed(), 'seed-vie', 'x', ctx('2026-01-01T00:00:00.000Z'))
    expect(e[0].fiche).toMatchObject({ modifieLe: '2026-12-01T00:00:00.001Z' })
  })

  it('monter / descendre ; sans effet aux bords', () => {
    const etat = seed()
    const apres = faire(etat, deplacerGrandeQuestion(etat, 'seed-machine', -1, ctx()))
    expect(grandesQuestions(apres).slice(0, 3).map((g) => g.question.id)).toEqual(['seed-machine', 'seed-vie', 'seed-conscience'])
    expect(deplacerGrandeQuestion(etat, 'seed-vie', -1, ctx())).toEqual([])
    expect(deplacerGrandeQuestion(etat, 'seed-mort', 1, ctx())).toEqual([])
    const bas = faire(etat, deplacerGrandeQuestion(etat, 'seed-vie', 1, ctx()))
    expect(grandesQuestions(bas)[1].question.id).toBe('seed-vie')
  })

  it('ordres égaux après une fusion : le déplacement renumérote et a bien un effet', () => {
    const etat = construireEtat({
      questions: [
        { id: 'a', texte: 'A', creeLe: J(1), modifieLe: J(1) },
        { id: 'b', texte: 'B', creeLe: J(2), modifieLe: J(2) },
      ],
      rattachements: [
        { id: 'racine>a', questionId: 'a', parentId: RACINE, ordre: 5, creeLe: J(1), modifieLe: J(1) },
        { id: 'racine>b', questionId: 'b', parentId: RACINE, ordre: 5, creeLe: J(2), modifieLe: J(2) },
      ],
    })
    const e = deplacerGrandeQuestion(etat, 'b', -1, ctx())
    expect(grandesQuestions(faire(etat, e)).map((g) => g.question.id)).toEqual(['b', 'a'])
  })

  it('supprimer : suppression logique (la fiche reste), disparaît des grandes questions', () => {
    const etat = seed()
    const e = suppressionQuestion(etat, 'seed-mort', ctx()).ecritures
    expect(e[0].fiche).toMatchObject({ id: 'seed-mort', texte: 'Que penser de la mort ?', supprimeLe: J(17) })
    const apres = faire(etat, e)
    expect(apres.questions.has('seed-mort')).toBe(true)
    expect(questionActive(apres, 'seed-mort')).toBeUndefined()
    expect(grandesQuestions(apres)).toHaveLength(13)
  })
})

describe('ajouterReponse (CA-19)', () => {
  it('sans la case : en dernier du classement, aucun classement écrit', () => {
    let etat = seed()
    etat = faire(etat, ajouterReponse(etat, 'seed-vie', { texte: 'Une', enN1: true }, ctx(J(10))))
    const e = ajouterReponse(etat, 'seed-vie', { texte: ' Deux ', pourquoi: ' parce que ', enN1: false }, ctx(J(11), 'deux'))
    expect(e.map((x) => x.table)).toEqual(['reponses', 'reponseVersions'])
    expect(e[1].fiche).toMatchObject({ texte: 'Deux', pourquoi: 'parce que', via: 'saisie', creeLe: J(11) })
    const apres = faire(etat, e)
    expect(rang(apres, e[0].fiche.id)).toBe(2)
  })

  it('première réponse sans la case : derrière « Je ne sais pas encore »', () => {
    const etat = seed()
    const e = ajouterReponse(etat, 'seed-vie', { texte: 'Peut-être', enN1: false }, ctx())
    const apres = faire(etat, e)
    expect(classementEffectif(apres, 'seed-vie').ordre).toEqual([JSNP, 'id-1'])
    expect(n1(apres, 'seed-vie')).toBeNull()
  })

  it('avec la case : en n°1 devant les autres et « ? », écartées conservées, même date que la réponse', () => {
    const base = construireEtat({
      ...fichesSeed(),
      reponses: [
        { id: 'a', questionId: 'seed-vie', creeLe: J(1), modifieLe: J(1) },
        { id: 'b', questionId: 'seed-vie', creeLe: J(1), modifieLe: J(1) },
      ],
      classementVersions: [{ id: 'c0', questionId: 'seed-vie', ordre: ['a', JSNP], ecartees: ['b'], creeLe: J(2) }],
    })
    const e = ajouterReponse(base, 'seed-vie', { texte: 'Nouvelle', enN1: true }, ctx(J(17)))
    expect(e.map((x) => x.table)).toEqual(['reponses', 'reponseVersions', 'classementVersions'])
    const cl = e[2].fiche as ClassementVersion
    expect(cl).toMatchObject({ questionId: 'seed-vie', ordre: ['id-1', 'a', JSNP], ecartees: ['b'], creeLe: J(17) })
    expect(cl.raison).toBeUndefined()
    const apres = faire(base, e)
    expect(n1(apres, 'seed-vie')).toBe('id-1')
    expect(rang(apres, 'a')).toBe(2)
    expect(ajouteeEnN1(apres, 'id-1')).toBe(true)
    expect(historiqueVersions(apres, 'id-1')).toEqual([expect.objectContaining({ type: 'ajoutee', enN1: true })])
  })

  it('avec la case quand l’horloge a reculé : le nouveau classement reste le plus récent', () => {
    const base = construireEtat({
      ...fichesSeed(),
      reponses: [{ id: 'a', questionId: 'seed-vie', creeLe: J(1), modifieLe: J(1) }],
      classementVersions: [{ id: 'c0', questionId: 'seed-vie', ordre: ['a', JSNP], ecartees: [], creeLe: J(20) }],
    })
    const e = ajouterReponse(base, 'seed-vie', { texte: 'N', enN1: true }, ctx(J(17)))
    const apres = faire(base, e)
    expect(n1(apres, 'seed-vie')).toBe('id-1')
    expect(e[0].fiche.creeLe).toBe(e[2].fiche.creeLe)
    expect(ajouteeEnN1(apres, 'id-1')).toBe(true)
  })

  it('refus : texte vide, question supprimée ou inconnue', () => {
    const etat = seed()
    expect(() => ajouterReponse(etat, 'seed-vie', { texte: ' ', enN1: false }, ctx())).toThrow('À remplir.')
    expect(() => ajouterReponse(etat, 'inconnue', { texte: 'x', enN1: false }, ctx())).toThrow("Cette question n'existe plus.")
  })
})

describe('modifierReponse (CA-24)', () => {
  const avecReponse = () => {
    const etat = seed()
    return faire(etat, ajouterReponse(etat, 'seed-vie', { texte: 'Avant', pourquoi: 'p', enN1: true }, ctx(J(10))))
  }

  it('nouvelle version datée avec raison ; l’ancienne reste intacte', () => {
    const etat = avecReponse()
    const e = modifierReponse(etat, 'id-1', { texte: ' Après ', pourquoi: 'p', raison: ' lu un livre ' }, { ...ctx(J(12)), nouvelId: () => 'v2' })
    expect(e).toEqual([
      {
        table: 'reponseVersions',
        fiche: { id: 'v2', reponseId: 'id-1', texte: 'Après', pourquoi: 'p', raison: 'lu un livre', via: 'saisie', creeLe: J(12) },
      },
    ])
    const apres = faire(etat, e)
    expect(texteReponse(apres, 'id-1')).toBe('Après')
    expect(versionsDe(apres, 'id-1').map((v) => v.texte)).toEqual(['Avant', 'Après'])
  })

  it('raison vide non enregistrée ; rien si rien n’a changé ; texte vide refusé', () => {
    const etat = avecReponse()
    const e = modifierReponse(etat, 'id-1', { texte: 'Avant', pourquoi: 'autre', raison: '  ' }, ctx(J(12)))
    expect((e[0].fiche as ReponseVersion).raison).toBeUndefined()
    expect(modifierReponse(etat, 'id-1', { texte: ' Avant ', pourquoi: 'p ' }, ctx())).toEqual([])
    expect(() => modifierReponse(etat, 'id-1', { texte: '', pourquoi: '' }, ctx())).toThrow('À remplir.')
  })

  it('horloge en retard : la nouvelle version passe quand même après l’ancienne', () => {
    const etat = avecReponse()
    const e = modifierReponse(etat, 'id-1', { texte: 'Après', pourquoi: 'p' }, ctx(J(1)))
    expect(e[0].fiche.creeLe).toBe('2026-12-10T10:00:00.001Z')
    expect(texteReponse(faire(etat, e), 'id-1')).toBe('Après')
  })

  it('réponse de question supprimée : refusée', () => {
    const etat = avecReponse()
    const sup = faire(etat, suppressionQuestion(etat, 'seed-vie', ctx()).ecritures)
    expect(() => modifierReponse(sup, 'id-1', { texte: 'x', pourquoi: '' }, ctx())).toThrow()
  })
})

describe('ranger une idée (CA-3)', () => {
  it('en question : grande question en bas, idée marquée rangée avec un lien, quitte la liste', () => {
    const etat = construireEtat({ ...fichesSeed(), idees: [idee('i1', 'Le temps existe-t-il ?')] })
    const e = rangerIdeeEnQuestion(etat, 'i1', 'Le temps existe-t-il ?', ctx())
    const apres = faire(etat, e)
    expect(grandesQuestions(apres)[14].question).toMatchObject({ id: 'id-1', texte: 'Le temps existe-t-il ?' })
    expect(apres.idees.get('i1')).toMatchObject({ rangeeLe: J(17), rangeeEn: { type: 'question', id: 'id-1' }, modifieLe: J(17) })
    expect(ideesATrier(apres)).toEqual([])
  })

  it('en réponse avec la case : n°1, via « idée », une seule écriture d’idée', () => {
    const etat = construireEtat({ ...fichesSeed(), idees: [idee('i1', 'Un processus chimique')] })
    const e = rangerIdeeEnReponse(etat, 'i1', 'seed-vie', { texte: 'Un processus chimique', enN1: true }, ctx())
    const apres = faire(etat, e)
    expect(n1(apres, 'seed-vie')).toBe('id-1')
    expect(versionsDe(apres, 'id-1')[0]).toMatchObject({ via: 'idee', texte: 'Un processus chimique' })
    expect(apres.idees.get('i1')).toMatchObject({ rangeeEn: { type: 'reponse', id: 'id-1' } })
    expect(e.filter((x) => x.table === 'idees')).toHaveLength(1)
  })

  it('en réponse sans la case : en dernier', () => {
    const etat = construireEtat({ ...fichesSeed(), idees: [idee('i1')] })
    const apres = faire(etat, rangerIdeeEnReponse(etat, 'i1', 'seed-vie', { texte: 'x', enN1: false }, ctx()))
    expect(classementEffectif(apres, 'seed-vie').ordre).toEqual([JSNP, 'id-1'])
  })

  it('refus : idée déjà rangée, supprimée ou inconnue ; rien n’est écrit', () => {
    const etat = construireEtat({
      ...fichesSeed(),
      idees: [{ ...idee('r'), rangeeLe: J(16) }, { ...idee('s'), supprimeLe: J(16) }],
    })
    expect(() => rangerIdeeEnQuestion(etat, 'r', 'x', ctx())).toThrow('Cette idée est déjà rangée.')
    expect(() => rangerIdeeEnReponse(etat, 's', 'seed-vie', { texte: 'x', enN1: false }, ctx())).toThrow("Cette idée n'existe plus.")
    expect(() => rangerIdeeEnQuestion(etat, 'inconnue', 'x', ctx())).toThrow("Cette idée n'existe plus.")
  })
})
