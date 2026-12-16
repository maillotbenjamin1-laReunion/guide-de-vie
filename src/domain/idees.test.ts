import { describe, expect, it } from 'vitest'
import type { Idee } from '../db/types'
import { construireEtat } from './etat'
import { estATrier, ideesATrier } from './idees'

const idee = (id: string, creeLe: string, p: Partial<Idee> = {}): Idee => ({ id, texte: id, creeLe, modifieLe: creeLe, ...p })

describe('ideesATrier', () => {
  it('exclut les idées supprimées et rangées, trie de la plus récente à la plus ancienne', () => {
    const e = construireEtat({
      idees: [
        idee('vieille', '2026-12-01T00:00:00Z'),
        idee('recente', '2026-12-10T00:00:00Z'),
        idee('supprimee', '2026-12-11T00:00:00Z', { supprimeLe: '2026-12-12T00:00:00Z' }),
        idee('rangee', '2026-12-12T00:00:00Z', { rangeeLe: '2026-12-13T00:00:00Z', rangeeEn: { type: 'question', id: 'q1' } }),
        idee('milieu', '2026-12-05T00:00:00Z'),
      ],
    })
    expect(ideesATrier(e).map((i) => i.id)).toEqual(['recente', 'milieu', 'vieille'])
  })

  it('ordre stable à date égale', () => {
    const e = construireEtat({ idees: [idee('a', '2026-12-01T00:00:00Z'), idee('b', '2026-12-01T00:00:00Z')] })
    expect(ideesATrier(e).map((i) => i.id)).toEqual(['b', 'a'])
  })

  it('estATrier', () => {
    expect(estATrier(idee('a', '2026-12-01T00:00:00Z'))).toBe(true)
    expect(estATrier(idee('a', '2026-12-01T00:00:00Z', { rangeeLe: 'x' }))).toBe(false)
  })
})
