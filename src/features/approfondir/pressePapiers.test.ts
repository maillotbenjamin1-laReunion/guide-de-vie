import { afterEach, describe, expect, it, vi } from 'vitest'
import { coller, copier } from './pressePapiers'

const remettre = Object.getOwnPropertyDescriptor(navigator, 'clipboard')
function clipboard(valeur: unknown) {
  Object.defineProperty(navigator, 'clipboard', { value: valeur, configurable: true })
}
afterEach(() => {
  if (remettre) Object.defineProperty(navigator, 'clipboard', remettre)
  else delete (navigator as { clipboard?: unknown }).clipboard
  vi.restoreAllMocks()
})

describe('presse-papiers', () => {
  it('copier : writeText si disponible', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    clipboard({ writeText })
    expect(await copier('abc')).toBe(true)
    expect(writeText).toHaveBeenCalledWith('abc')
  })

  it('copier : refusé → false (copie à la main)', async () => {
    clipboard({ writeText: vi.fn().mockRejectedValue(new Error('NotAllowed')) })
    expect(await copier('abc')).toBe(false)
  })

  it('copier : sans API (HTTP sur l’IP locale) → ancienne copie par sélection', async () => {
    clipboard(undefined)
    const exec = vi.fn().mockReturnValue(true)
    Object.defineProperty(document, 'execCommand', { value: exec, configurable: true })
    expect(await copier('abc')).toBe(true)
    expect(exec).toHaveBeenCalledWith('copy')
    expect(document.querySelector('textarea')).toBeNull()
    exec.mockReturnValue(false)
    expect(await copier('abc')).toBe(false)
  })

  it('coller : texte, ou null si refusé, absent ou vide', async () => {
    clipboard({ readText: vi.fn().mockResolvedValue('### QUESTIONS') })
    expect(await coller()).toBe('### QUESTIONS')
    clipboard({ readText: vi.fn().mockResolvedValue('') })
    expect(await coller()).toBeNull()
    clipboard({ readText: vi.fn().mockRejectedValue(new Error('refusé')) })
    expect(await coller()).toBeNull()
    clipboard(undefined)
    expect(await coller()).toBeNull()
  })
})
