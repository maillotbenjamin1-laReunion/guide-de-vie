import { describe, expect, it } from 'vitest'
import { texteBilan } from './textes'

describe('texteBilan (CA-35, CA-60)', () => {
  it('accorde « réponse(s) », toujours affiché, même à 0', () => {
    expect(texteBilan(0, 0, 0)).toBe('0 réponse')
    expect(texteBilan(1, 0, 0)).toBe('1 réponse')
    expect(texteBilan(9, 0, 0)).toBe('9 réponses')
  })

  it('« je ne sais pas » et « pas encore répondue(s) » omis à 0', () => {
    expect(texteBilan(9, 3, 0)).toBe('9 réponses · 3 « je ne sais pas »')
    expect(texteBilan(0, 0, 14)).toBe('0 réponse · 14 pas encore répondues')
    expect(texteBilan(12, 3, 9)).toBe('12 réponses · 3 « je ne sais pas » · 9 pas encore répondues')
    expect(texteBilan(2, 1, 1)).toBe('2 réponses · 1 « je ne sais pas » · 1 pas encore répondue')
  })
})
