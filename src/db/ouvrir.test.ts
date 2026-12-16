import { describe, expect, it, vi } from 'vitest'
import { causeProbable, ouvrirBase } from './ouvrir'
import { BaseGuide } from './schema'

const erreur = (name: string, inner?: unknown) => Object.assign(new Error(name), { name, inner })

describe('causeProbable', () => {
  it('espace plein', () => {
    expect(causeProbable(erreur('QuotaExceededError'))).toMatch(/espace de stockage/)
  })

  it('remonte les erreurs internes enveloppées par Dexie', () => {
    expect(causeProbable(erreur('OpenFailedError', erreur('QuotaExceededError')))).toMatch(/espace de stockage/)
  })

  it('version plus récente', () => {
    expect(causeProbable(erreur('VersionError'))).toMatch(/version plus récente/)
  })

  it('IndexedDB absent ou refusé → navigation privée', () => {
    expect(causeProbable(erreur('MissingAPIError'))).toMatch(/navigation privée/)
    expect(causeProbable(erreur('OpenFailedError', erreur('SecurityError')))).toMatch(/navigation privée/)
    expect(causeProbable(erreur('InvalidStateError'))).toMatch(/navigation privée/)
  })

  it('cause inconnue : message générique, même pour une valeur non-erreur', () => {
    expect(causeProbable(erreur('UnknownError'))).toMatch(/n'a pas pu ouvrir/)
    expect(causeProbable('bizarre')).toMatch(/n'a pas pu ouvrir/)
    expect(causeProbable(null)).toMatch(/n'a pas pu ouvrir/)
  })
})

describe('ouvrirBase', () => {
  it('ouvre la base', async () => {
    const base = new BaseGuide('test-ouvrir')
    await ouvrirBase(base)
    expect(base.isOpen()).toBe(true)
    await base.delete()
  })

  it('échoue avec MissingAPIError si IndexedDB est absent', async () => {
    vi.stubGlobal('indexedDB', undefined)
    try {
      await expect(ouvrirBase(new BaseGuide('test-absent'))).rejects.toMatchObject({ name: 'MissingAPIError' })
    } finally {
      vi.unstubAllGlobals()
    }
  })
})
