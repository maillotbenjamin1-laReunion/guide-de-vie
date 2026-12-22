/**
 * Test de performance de la lecture du texte collé (relecture finale) : `sansMarkdown` est quadratique sur une
 * ligne pleine de `**` jamais refermés (~3 s pour 130 000 caractères avant `LIGNE_MAX`). L'ordinateur de test est
 * plus rapide qu'un iPhone : on exige une marge (≤ 400 ms par collage hostile de `COLLE_MAX` caractères).
 *
 * Robuste à la charge (suite lancée en parallèle, CI) : on garde le **meilleur de 5 mesures** (la charge ne fait
 * qu'ajouter du temps). Si la machine est ralentie au point de dépasser malgré tout le seuil absolu, on juge la
 * **croissance**, mesurée dans les mêmes conditions : passer d'un collage 4 fois plus court au collage complet ne doit
 * pas multiplier le temps par plus de 8 (linéaire ou borné : ≤ 4 ; quadratique : ≈ 16).
 */
import { describe, expect, it } from 'vitest'
import { COLLE_MAX, LIGNE_MAX, lire } from './analyse'

const remplir = (motif: string, taille: number) => motif.repeat(Math.ceil(taille / motif.length)).slice(0, taille)

/** Collages hostiles de `taille` caractères. */
const CAS: Record<string, (taille: number) => string> = {
  'une ligne géante de « **a » ouverts': (n) => '### QUESTIONS\n- ' + remplir(' **a', n),
  'une ligne géante de « **a | » (champs)': (n) => '### QUESTIONS\n- ' + remplir('**a |', n),
  'lignes de LIGNE_MAX caractères pleines de « ** »': (n) => '### QUESTIONS\n' + remplir('- ' + remplir(' **a', LIGNE_MAX) + '\n', n),
  'sans section (tout ignoré)': (n) => remplir(' **a', n),
}

const SEUIL_MS = 400
const CROISSANCE_MAX = 8

/** Meilleur temps sur `n` exécutions, après une exécution d'échauffement (compilation des expressions). */
function meilleurTemps(f: () => void, n = 5): number {
  f()
  let min = Infinity
  for (let i = 0; i < n; i++) {
    const t = performance.now()
    f()
    min = Math.min(min, performance.now() - t)
  }
  return min
}

describe('lire : collage hostile de COLLE_MAX caractères', () => {
  for (const [nom, texte] of Object.entries(CAS))
    it(nom, () => {
      const complet = texte(COLLE_MAX)
      const ms = meilleurTemps(() => lire(complet))
      if (ms >= SEUIL_MS) {
        // Machine chargée : le seuil absolu ne veut plus rien dire, on juge la croissance (mêmes conditions).
        const quart = texte(COLLE_MAX / 4)
        const msQuart = Math.max(meilleurTemps(() => lire(quart)), 0.1)
        expect(ms / msQuart, `${ms.toFixed(0)} ms, contre ${msQuart.toFixed(0)} ms pour 4 fois moins de texte`).toBeLessThan(
          CROISSANCE_MAX,
        )
      }
      for (const e of lire(complet).elements) for (const c of e.champs) expect(c.length).toBeLessThanOrEqual(1_000)
    })
})
