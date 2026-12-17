import { describe, expect, it } from 'vitest'
import { JSNP, type ClassementVersion, type Reponse } from '../db/types'
import {
  classementEffectif,
  dernierClassement,
  estEcartee,
  n1,
  nombreClassees,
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
