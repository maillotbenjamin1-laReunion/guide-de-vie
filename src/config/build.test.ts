import { describe, expect, it } from 'vitest'
import { CSP, normaliserBase, versionDepuis } from './build'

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

describe('versionDepuis (CA-80)', () => {
  it('7 premiers caractères du commit en CI, `dev` sinon', () => {
    expect(versionDepuis('A1B2C3D4E5F60718293a4b5c6d7e8f9012345678')).toBe('a1b2c3d')
    expect(versionDepuis(undefined)).toBe('dev')
    expect(versionDepuis('')).toBe('dev')
    expect(versionDepuis('pas-un-sha')).toBe('dev')
  })

  it('`__VERSION__` est injectée par `define` (`dev` hors CI)', () => {
    // Types Node absents de l'appli (code navigateur) : `process` lu sans eux.
    const sha = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.GITHUB_SHA
    expect(__VERSION__).toBe(versionDepuis(sha))
    if (!sha) expect(__VERSION__).toBe('dev')
  })
})
