import { describe, expect, it } from 'vitest'
import { situationLongue } from './situation'

describe('situationLongue (F5, DP2, I8)', () => {
  it('jusqu’à 160 caractères et 2 retours à la ligne : jamais de repli', () => {
    expect(situationLongue('')).toBe(false)
    expect(situationLongue('a'.repeat(160))).toBe(false)
    expect(situationLongue('un\ndeux\ntrois')).toBe(false)
  })

  it('plus de 160 caractères ou plus de 2 retours à la ligne : texte long', () => {
    expect(situationLongue('a'.repeat(161))).toBe(true)
    expect(situationLongue('un\ndeux\ntrois\nquatre')).toBe(true)
    expect(situationLongue('\n\n\n')).toBe(true)
  })
})
