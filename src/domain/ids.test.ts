import { describe, expect, it } from 'vitest'
import { idContradiction, idRattachement, idSoutien, nouvelId, uuidDepuisOctets } from './ids'

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

describe('nouvelId', () => {
  it('utilise crypto.randomUUID quand il existe', () => {
    expect(nouvelId({ randomUUID: () => 'id-natif' })).toBe('id-natif')
  })

  it('se replie sur getRandomValues hors contexte sécurisé (pas de randomUUID)', () => {
    const c = { getRandomValues: (t: Uint8Array<ArrayBuffer>) => globalThis.crypto.getRandomValues(t) }
    const id = nouvelId(c)
    expect(id).toMatch(UUID_V4)
  })

  it('se replie sur getRandomValues si randomUUID lève une erreur', () => {
    const c = {
      randomUUID: () => {
        throw new Error('refusé')
      },
      getRandomValues: (t: Uint8Array<ArrayBuffer>) => globalThis.crypto.getRandomValues(t),
    }
    expect(nouvelId(c)).toMatch(UUID_V4)
  })

  it('fonctionne même sans aucune API crypto', () => {
    expect(nouvelId({})).toMatch(UUID_V4)
    expect(nouvelId(undefined)).toMatch(UUID_V4)
  })

  it('produit des ids uniques', () => {
    const c = { getRandomValues: (t: Uint8Array<ArrayBuffer>) => globalThis.crypto.getRandomValues(t) }
    const ids = new Set(Array.from({ length: 2000 }, () => nouvelId(c)))
    expect(ids.size).toBe(2000)
  })

  it('formate 16 octets en UUID v4 (bits de version et de variante)', () => {
    expect(uuidDepuisOctets(new Uint8Array(16))).toBe('00000000-0000-4000-8000-000000000000')
    expect(uuidDepuisOctets(new Uint8Array(16).fill(255))).toBe('ffffffff-ffff-4fff-bfff-ffffffffffff')
  })
})

describe('ids déterministes', () => {
  it('rattachement : parent>question', () => {
    expect(idRattachement('racine', 'q1')).toBe('racine>q1')
    expect(idRattachement('r9', 'q1')).toBe('r9>q1')
  })

  it("contradiction : indépendante de l'ordre", () => {
    expect(idContradiction('b', 'a')).toBe('a~b')
    expect(idContradiction('a', 'b')).toBe('a~b')
  })

  it('soutien : astuce>réponse', () => {
    expect(idSoutien('a1', 'r1')).toBe('a1>r1')
  })
})
