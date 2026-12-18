import { describe, expect, it } from 'vitest'
import { basculerRepli, estReplie, lire, serialiser, TOUT_DEPLIE, TOUT_REPLIE } from './replis'

describe('replis du fil vert', () => {
  it('tout déplié par défaut ; basculer replie puis redéplie', () => {
    expect(estReplie(TOUT_DEPLIE, 'A')).toBe(false)
    const r = basculerRepli(TOUT_DEPLIE, 'A')
    expect(estReplie(r, 'A')).toBe(true)
    expect(estReplie(r, 'B')).toBe(false)
    expect(estReplie(basculerRepli(r, 'A'), 'A')).toBe(false)
    expect(TOUT_DEPLIE.exceptions.size).toBe(0) // pas de mutation
  })

  it('après « Tout replier » : tout replié, y compris une question ajoutée plus tard ; exceptions dépliées', () => {
    expect(estReplie(TOUT_REPLIE, 'nouvelle')).toBe(true)
    const r = basculerRepli(TOUT_REPLIE, 'A')
    expect(estReplie(r, 'A')).toBe(false)
    expect(estReplie(r, 'B')).toBe(true)
  })

  it('sérialisation aller-retour ; « tout déplié » = rien à garder', () => {
    expect(serialiser(TOUT_DEPLIE)).toBe('')
    const r = basculerRepli(basculerRepli(TOUT_REPLIE, 'A'), 'x"y')
    const relu = lire(serialiser(r))
    expect(relu.defaut).toBe('replie')
    expect([...relu.exceptions].sort()).toEqual(['A', 'x"y'])
  })

  it('texte illisible ou abîmé : tout déplié, sans erreur', () => {
    for (const t of ['{', 'null', '42', '{"d":"autre","e":[]}', '{"d":"replie"}', '[]']) expect(lire(t)).toEqual(TOUT_DEPLIE)
    expect([...lire('{"d":"deplie","e":["A",3,null]}').exceptions]).toEqual(['A'])
  })
})
