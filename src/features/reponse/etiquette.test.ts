import { describe, expect, it } from 'vitest'
import { phraseSuppression } from '../accueil/textes'
import { etiquetteRang } from './etiquette'

describe('etiquetteRang (CA-23)', () => {
  it('libellés', () => {
    expect(etiquetteRang(2, false, false)).toBe('Réponse n°2')
    expect(etiquetteRang(1, false, true)).toBe('Réponse n°1 · dans ton fil vert')
    expect(etiquetteRang(1, false, false)).toBe('Réponse n°1 · hors fil vert (branche non retenue)')
    expect(etiquetteRang(null, true, false)).toBe('Écartée')
  })
})

describe('phraseSuppression (ce qui sera masqué)', () => {
  it('avec 0, 1 ou plusieurs réponses', () => {
    expect(phraseSuppression('Q ?', 0)).toBe("« Q ? » sera masquée. Rien n'est effacé : elle reste dans tes sauvegardes.")
    expect(phraseSuppression('Q ?', 1)).toMatch(/, avec sa réponse\./)
    expect(phraseSuppression('Q ?', 3)).toMatch(/, avec ses 3 réponses\./)
  })
})
