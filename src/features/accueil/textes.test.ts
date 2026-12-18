import { describe, expect, it } from 'vitest'
import { avecPlacees, listeCitee, messagePlacees, phraseOrphelins, phraseSuppression } from './textes'

describe('textes des suppressions et des placements (CA-29)', () => {
  it('liste citée', () => {
    expect(listeCitee(['A'])).toBe('« A »')
    expect(listeCitee(['A', 'B'])).toBe('« A » et « B »')
    expect(listeCitee(['A', 'B', 'C'])).toBe('« A », « B » et « C »')
    expect(listeCitee(['A', 'B', 'C', 'D', 'E'])).toBe('« A », « B », « C » et 2 autres')
  })

  it('confirmation : ce qui sera masqué et où iront les sous-questions', () => {
    expect(phraseOrphelins([])).toBe('')
    expect(phraseSuppression('Q ?', 1, ['S ?'])).toBe(
      "« Q ? » sera masquée, avec sa réponse. Rien n'est effacé : elle reste dans tes sauvegardes. Sa sous-question « S ? » n'est rangée nulle part ailleurs : elle ira dans tes grandes questions.",
    )
    expect(phraseOrphelins(['S', 'T'])).toMatch(/Ses sous-questions « S » et « T » ne sont rangées nulle part ailleurs : elles iront/)
  })

  it('après coup : les questions placées sont nommées', () => {
    expect(messagePlacees(['S'])).toBe("« S » n'avait plus de place : elle est dans tes grandes questions.")
    expect(avecPlacees('Question supprimée', [])).toBe('Question supprimée')
    expect(avecPlacees('Question supprimée', ['S', 'T'])).toBe(
      "Question supprimée. « S » et « T » n'avaient plus de place : elles sont dans tes grandes questions.",
    )
  })
})
