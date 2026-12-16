import { describe, expect, it } from 'vitest'
import { dureeToast } from './toast'
import { couper, surUneLigne } from './texte'

describe('dureeToast', () => {
  it('4 s pour un message court', () => {
    expect(dureeToast('Idée supprimée')).toBe(4000)
    expect(dureeToast('x'.repeat(40))).toBe(4000)
  })
  it('+ 60 ms par caractère au-delà de 40', () => {
    expect(dureeToast('x'.repeat(50))).toBe(4600)
  })
  it('plafond 8 s', () => {
    expect(dureeToast('x'.repeat(500))).toBe(8000)
  })
})

describe('texte', () => {
  it('couper', () => {
    expect(couper('Idées à trier', 20)).toBe('Idées à trier')
    expect(couper('abcdefghij', 5)).toBe('abcd…')
  })
  it('surUneLigne', () => {
    expect(surUneLigne(' a\n\n b\tc ')).toBe('a b c')
  })
})
