import { describe, expect, it } from 'vitest'
import { CSP, normaliserBase } from './build'

describe('normaliserBase', () => {
  it('vide ou absent → /', () => {
    expect(normaliserBase(undefined)).toBe('/')
    expect(normaliserBase('')).toBe('/')
    expect(normaliserBase('  ')).toBe('/')
    expect(normaliserBase('/')).toBe('/')
    expect(normaliserBase('./')).toBe('/')
  })

  it('ajoute les barres obliques manquantes', () => {
    expect(normaliserBase('/guide-de-vie/')).toBe('/guide-de-vie/')
    expect(normaliserBase('guide-de-vie')).toBe('/guide-de-vie/')
    expect(normaliserBase('/guide-de-vie')).toBe('/guide-de-vie/')
    expect(normaliserBase('//guide-de-vie//')).toBe('/guide-de-vie/')
    expect(normaliserBase('a/b')).toBe('/a/b/')
  })

  it('refuse un chemin dangereux ou une URL', () => {
    expect(() => normaliserBase('../x')).toThrow(/BASE_PATH invalide/)
    expect(() => normaliserBase('https://exemple.org/')).toThrow(/BASE_PATH invalide/)
    expect(() => normaliserBase('/a b/')).toThrow(/BASE_PATH invalide/)
  })
})

describe('CSP', () => {
  it('interdit tout script ou connexion tiers et le code en ligne', () => {
    expect(CSP).toContain("default-src 'self'")
    expect(CSP).toContain("script-src 'self'")
    expect(CSP).toContain("connect-src 'self'")
    expect(CSP).toContain("object-src 'none'")
    expect(CSP).not.toMatch(/unsafe-inline|unsafe-eval|https?:/)
  })
})
