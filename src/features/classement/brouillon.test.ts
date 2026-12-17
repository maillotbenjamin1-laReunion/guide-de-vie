import { describe, expect, it } from 'vitest'
import { JSNP } from '../../db/types'
import {
  aChange,
  annonceDeplacement,
  brouillonDepuis,
  classementFinal,
  deplacer,
  ecarter,
  flecheApres,
  garder,
  rangDans,
} from './brouillon'

const initial = { ordre: ['a', 'b', JSNP, 'c'], ecartees: ['x'] }

describe('brouillon de « Réordonner »', () => {
  it('monter / descendre, inchangé aux extrémités', () => {
    const b = brouillonDepuis(initial)
    expect(deplacer(b, 'b', -1).ordre).toEqual(['b', 'a', JSNP, 'c'])
    expect(deplacer(b, JSNP, -1).ordre).toEqual(['a', JSNP, 'b', 'c'])
    expect(deplacer(b, 'a', -1)).toBe(b)
    expect(deplacer(b, 'c', 1)).toBe(b)
    expect(deplacer(b, 'inconnu', 1)).toBe(b)
    expect(b.ordre).toEqual(initial.ordre) // pas de mutation
  })

  it('écarter puis garder : la réponse revient en dernier ; « ? » ne s’écarte pas', () => {
    const b = ecarter(brouillonDepuis(initial), 'a')
    expect(b).toEqual({ ordre: ['b', JSNP, 'c'], aEcarter: ['a'] })
    expect(ecarter(b, JSNP)).toBe(b)
    expect(garder(b, 'a')).toEqual({ ordre: ['b', JSNP, 'c', 'a'], aEcarter: [] })
    expect(garder(b, 'zz')).toBe(b)
  })

  it('aChange et classement final (les écartées d’avant restent)', () => {
    const b = brouillonDepuis(initial)
    expect(aChange(b, initial)).toBe(false)
    expect(aChange(deplacer(deplacer(b, 'b', -1), 'b', 1), initial)).toBe(false)
    expect(aChange(deplacer(b, 'b', -1), initial)).toBe(true)
    expect(aChange(ecarter(b, 'c'), initial)).toBe(true)
    expect(classementFinal(ecarter(b, 'c'), initial)).toEqual({ ordre: ['a', 'b', JSNP], ecartees: ['x', 'c'] })
  })

  it('rang et annonce VoiceOver (« ? » ne compte pas dans le n°)', () => {
    const o = [JSNP, 'a', 'b']
    expect(rangDans(o, 'b')).toBe(2)
    expect(rangDans(o, JSNP)).toBeNull()
    expect(annonceDeplacement(o, 'b', 'Bé')).toBe('« Bé » est maintenant en position 3, n°2.')
    expect(annonceDeplacement(o, JSNP, 'Je ne sais pas encore')).toBe('« Je ne sais pas encore » est maintenant en position 1.')
  })

  it('le focus passe sur l’autre flèche quand la ligne atteint un bord', () => {
    expect(flecheApres(['b', 'a', 'c'], 'b', -1)).toBe(1)
    expect(flecheApres(['a', 'c', 'b'], 'b', 1)).toBe(-1)
    expect(flecheApres(['a', 'b', 'c'], 'b', 1)).toBe(1)
    expect(flecheApres(['a', 'b', 'c'], 'b', -1)).toBe(-1)
  })
})
