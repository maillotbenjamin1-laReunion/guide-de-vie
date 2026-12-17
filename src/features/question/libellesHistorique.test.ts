import { describe, expect, it } from 'vitest'
import { JSNP } from '../../db/types'
import { rangsDe, titreClassement } from './libellesHistorique'

const base = { type: 'classement' as const, date: '2026-12-17T10:00:00.000Z', avant: [], apres: [], ordreChange: false, ecartees: [], retablies: [] }
const l = (id: string) => ({ id, texte: id })

describe('libellés de l’historique', () => {
  it('titre d’un classement', () => {
    expect(titreClassement({ ...base, ordreChange: true })).toBe('classement changé')
    expect(titreClassement({ ...base, ecartees: [l('a')] })).toBe('réponse écartée')
    expect(titreClassement({ ...base, ordreChange: true, ecartees: [l('a'), l('b')] })).toBe('classement changé · réponses écartées')
    expect(titreClassement({ ...base, retablies: [l('a')] })).toBe('réponse rétablie')
    expect(titreClassement({ ...base, raison: 'x' })).toBe('classement enregistré')
  })

  it('rangs : « Je ne sais pas encore » ne compte pas', () => {
    expect(rangsDe([l('a'), l(JSNP), l('b')])).toEqual([1, null, 2])
  })
})
