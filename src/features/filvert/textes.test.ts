import { describe, expect, it } from 'vitest'
import { texteBilan } from './textes'

describe('texteBilan', () => {
  it('accords', () => {
    expect(texteBilan(0, 0)).toBe('0 réponse · 0 « je ne sais pas »')
    expect(texteBilan(1, 1)).toBe('1 réponse · 1 « je ne sais pas »')
    expect(texteBilan(9, 3)).toBe('9 réponses · 3 « je ne sais pas »')
  })
})
