/**
 * Test de performance de la lecture du texte collé (relecture finale) : `sansMarkdown` est quadratique sur une
 * ligne pleine de `**` jamais refermés (~3 s pour 130 000 caractères avant `LIGNE_MAX`). L'ordinateur de test est
 * plus rapide qu'un iPhone : on exige une marge (≤ 400 ms par collage hostile de `COLLE_MAX` caractères).
 */
import { describe, expect, it } from 'vitest'
import { COLLE_MAX, LIGNE_MAX, lire } from './analyse'

const remplir = (motif: string, taille = COLLE_MAX) => motif.repeat(Math.ceil(taille / motif.length)).slice(0, taille)

const CAS: Record<string, string> = {
  'une ligne géante de « **a » ouverts': '### QUESTIONS\n- ' + remplir(' **a'),
  'une ligne géante de « **a | » (champs)': '### QUESTIONS\n- ' + remplir('**a |'),
  'lignes de LIGNE_MAX caractères pleines de « ** »': '### QUESTIONS\n' + remplir('- ' + remplir(' **a', LIGNE_MAX) + '\n'),
  'sans section (tout ignoré)': remplir(' **a'),
}

describe('lire : collage hostile de COLLE_MAX caractères', () => {
  for (const [nom, texte] of Object.entries(CAS))
    it(nom, () => {
      lire(texte) // échauffement (compilation des expressions)
      const t = performance.now()
      const l = lire(texte)
      const ms = performance.now() - t
      expect(ms).toBeLessThan(400)
      for (const e of l.elements) for (const c of e.champs) expect(c.length).toBeLessThanOrEqual(1_000)
    })
})
