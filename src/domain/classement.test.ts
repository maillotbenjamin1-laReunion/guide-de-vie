import { describe, expect, it } from 'vitest'
import { JSNP, type ClassementVersion, type Reponse } from '../db/types'
import {
  classementEffectif,
  dernierClassement,
  estEcartee,
  etatReponse,
  n1,
  nombreClassees,
  questionsPasRepondues,
  rang,
  reponsesActives,
  sansReponse,
} from './classement'
import { construireEtat } from './etat'

const J = (jour: number, heure = 10) => `2026-12-${String(jour).padStart(2, '0')}T${String(heure).padStart(2, '0')}:00:00.000Z`
const rep = (id: string, jour: number, extra: Partial<Reponse> = {}): Reponse => ({
  id,
  questionId: 'q',
  creeLe: J(jour),
  modifieLe: J(jour),
  ...extra,
})
const cl = (id: string, jour: number, ordre: string[], ecartees: string[] = []): ClassementVersion => ({
  id,
  questionId: 'q',
  ordre,
  ecartees,
  creeLe: J(jour),
})

describe('classementEffectif', () => {
  it('sans réponse ni classement : seulement « Je ne sais pas encore »', () => {
    expect(classementEffectif(construireEtat(), 'q')).toEqual({ ordre: [JSNP], ecartees: [] })
    expect(n1(construireEtat(), 'q')).toBeNull()
    expect(sansReponse(construireEtat(), 'q')).toBe(true)
  })

  it('sans classement : « ? » en tête, puis les réponses par date de création (ajout en dernier)', () => {
    const etat = construireEtat({ reponses: [rep('b', 3), rep('a', 2)] })
    expect(classementEffectif(etat, 'q').ordre).toEqual([JSNP, 'a', 'b'])
    expect(n1(etat, 'q')).toBeNull()
    expect(rang(etat, 'a')).toBe(1)
    expect(rang(etat, 'b')).toBe(2)
  })

  it('suit le classement le plus récent, ajoute les réponses manquantes à la fin', () => {
    const etat = construireEtat({
      reponses: [rep('a', 1), rep('b', 2), rep('c', 5)],
      classementVersions: [cl('c1', 3, ['a', JSNP, 'b']), cl('c2', 4, ['b', 'a', JSNP])],
    })
    expect(dernierClassement(etat, 'q')?.id).toBe('c2')
    expect(classementEffectif(etat, 'q').ordre).toEqual(['b', 'a', JSNP, 'c'])
    expect(n1(etat, 'q')).toBe('b')
    expect(rang(etat, 'c')).toBe(3)
    expect(nombreClassees(etat, 'q')).toBe(3)
  })

  it('à date égale (fusion), le classement d’id le plus grand est le courant (déterministe)', () => {
    const etat = construireEtat({
      reponses: [rep('a', 1), rep('b', 1)],
      classementVersions: [cl('zz', 3, ['b', 'a', JSNP]), cl('aa', 3, ['a', 'b', JSNP])],
    })
    expect(n1(etat, 'q')).toBe('b')
  })

  it('retire les réponses supprimées, les ids inconnus et les doublons ; ajoute « ? » s’il manque', () => {
    const etat = construireEtat({
      reponses: [rep('a', 1), rep('b', 1, { supprimeLe: J(2) })],
      classementVersions: [cl('c1', 3, ['b', 'inconnu', 'a', 'a'])],
    })
    expect(classementEffectif(etat, 'q')).toEqual({ ordre: ['a', JSNP], ecartees: [] })
    expect(rang(etat, 'b')).toBeNull()
    expect(reponsesActives(etat, 'q').map((r) => r.id)).toEqual(['a'])
  })

  it('écartées : hors classement, sans rang ; une réponse à la fois classée et écartée reste classée', () => {
    const etat = construireEtat({
      reponses: [rep('a', 1), rep('b', 1), rep('c', 1)],
      classementVersions: [cl('c1', 3, ['a', JSNP, 'c'], ['b', 'c', 'inconnu'])],
    })
    expect(classementEffectif(etat, 'q')).toEqual({ ordre: ['a', JSNP, 'c'], ecartees: ['b'] })
    expect(estEcartee(etat, 'b')).toBe(true)
    expect(estEcartee(etat, 'a')).toBe(false)
    expect(rang(etat, 'b')).toBeNull()
    expect(sansReponse(etat, 'q')).toBe(false)
  })

  it('n’emprunte pas les réponses d’une autre question', () => {
    const etat = construireEtat({ reponses: [rep('a', 1), rep('x', 1, { questionId: 'autre' })] })
    expect(classementEffectif(etat, 'q').ordre).toEqual([JSNP, 'a'])
  })
})

describe('etatReponse (Fonctionnalité 3, CA-55/56)', () => {
  it('0 réponse, sans classement : pas encore répondue', () => {
    expect(etatReponse(construireEtat(), 'q')).toBe('pas_repondue')
  })

  it('0 réponse avec un classement « ? » seul enregistré : pas encore répondue', () => {
    expect(etatReponse(construireEtat({ classementVersions: [cl('c1', 2, [JSNP])] }), 'q')).toBe('pas_repondue')
  })

  it('réponses toutes supprimées : pas encore répondue (même si l’une était n°1)', () => {
    const etat = construireEtat({
      reponses: [rep('a', 1, { supprimeLe: J(3) }), rep('b', 2, { supprimeLe: J(3) })],
      classementVersions: [cl('c1', 2, ['a', JSNP, 'b'])],
    })
    expect(etatReponse(etat, 'q')).toBe('pas_repondue')
  })

  it('réponses toutes écartées : « Je ne sais pas encore » (pas « Pas encore répondue »)', () => {
    const etat = construireEtat({ reponses: [rep('a', 1), rep('b', 2)], classementVersions: [cl('c1', 3, [JSNP], ['a', 'b'])] })
    expect(etatReponse(etat, 'q')).toBe('jsnp')
  })

  it('« ? » classé devant des réponses : « Je ne sais pas encore »', () => {
    expect(etatReponse(construireEtat({ reponses: [rep('a', 1)] }), 'q')).toBe('jsnp') // sans classement : « ? » en tête
    const etat = construireEtat({ reponses: [rep('a', 1), rep('b', 2)], classementVersions: [cl('c1', 3, [JSNP, 'b', 'a'])] })
    expect(etatReponse(etat, 'q')).toBe('jsnp')
  })

  it('une réponse en n°1 : répondue', () => {
    const etat = construireEtat({ reponses: [rep('a', 1), rep('b', 2)], classementVersions: [cl('c1', 3, ['b', JSNP, 'a'])] })
    expect(etatReponse(etat, 'q')).toBe('repondue')
  })

  it('n°1 supprimée, une autre réponse reste derrière « ? » : « Je ne sais pas encore »', () => {
    const etat = construireEtat({
      reponses: [rep('a', 1, { supprimeLe: J(4) }), rep('b', 2)],
      classementVersions: [cl('c1', 3, ['a', JSNP, 'b'])],
    })
    expect(etatReponse(etat, 'q')).toBe('jsnp')
  })
})

describe('questionsPasRepondues (CA-59)', () => {
  const q = (id: string, jour: number, extra = {}) => ({ id, texte: `Question ${id} ?`, creeLe: J(jour), modifieLe: J(jour), ...extra })
  const r = (id: string, questionId: string, extra: Partial<Reponse> = {}): Reponse => ({ ...rep(id, 1, extra), questionId })

  it('seulement les questions sans réponse active, non supprimées, par date de création puis id', () => {
    const etat = construireEtat({
      questions: [q('d', 3), q('b', 1), q('a', 1), q('repondue', 1), q('ecartee', 1), q('supprimee', 1, { supprimeLe: J(4) }), q('videe', 2)],
      reponses: [r('r1', 'repondue'), r('r2', 'ecartee'), r('r3', 'videe', { supprimeLe: J(3) })],
      classementVersions: [{ ...cl('c2', 2, [JSNP], ['r2']), questionId: 'ecartee' }],
    })
    expect(questionsPasRepondues(etat).map((x) => x.id)).toEqual(['a', 'b', 'videe', 'd'])
  })

  it('mise en cache par état ; un nouvel état est recalculé (première réponse → la question sort)', () => {
    const etat = construireEtat({ questions: [q('a', 1), q('b', 1)] })
    const l = questionsPasRepondues(etat)
    expect(questionsPasRepondues(etat)).toBe(l)
    const apres = construireEtat({ questions: [q('a', 1), q('b', 1)], reponses: [r('r1', 'a')] })
    expect(questionsPasRepondues(apres).map((x) => x.id)).toEqual(['b'])
  })

  it('2 000 questions : rapide', () => {
    const questions = Array.from({ length: 2000 }, (_, i) => q(`q${i}`, 1 + (i % 20)))
    const reponses = Array.from({ length: 3000 }, (_, i) => r(`r${i}`, `q${i % 1000}`))
    const t = performance.now()
    expect(questionsPasRepondues(construireEtat({ questions, reponses }))).toHaveLength(1000)
    expect(performance.now() - t).toBeLessThan(200)
  })
})
