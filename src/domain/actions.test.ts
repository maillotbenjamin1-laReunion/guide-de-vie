import { describe, expect, it } from 'vitest'
import type { Idee } from '../db/types'
import { ajouterIdee, ErreurAction, modifieApres, modifierIdee, nettoyerTexte, supprimerIdee, type Contexte } from './actions'
import { appliquer, construireEtat, etatVide } from './etat'
import { ideesATrier } from './idees'

const ctx = (maintenant = '2026-12-16T10:00:00.000Z', id = 'id-1'): Contexte => ({
  maintenant: () => maintenant,
  nouvelId: () => id,
})

const idee = (p: Partial<Idee> & { id: string }): Idee => ({
  texte: 'une idée',
  creeLe: '2026-12-01T08:00:00.000Z',
  modifieLe: '2026-12-01T08:00:00.000Z',
  ...p,
})

describe('nettoyerTexte', () => {
  it('retire les espaces autour et unifie les fins de ligne', () => {
    expect(nettoyerTexte('  a\r\nb\rc  \n')).toBe('a\nb\nc')
  })
})

describe('ajouterIdee', () => {
  it('crée une idée datée, texte nettoyé', () => {
    const ecr = ajouterIdee(etatVide(), '  Le hasard existe-t-il ?  ', ctx())
    expect(ecr).toEqual([
      {
        table: 'idees',
        fiche: {
          id: 'id-1',
          texte: 'Le hasard existe-t-il ?',
          creeLe: '2026-12-16T10:00:00.000Z',
          modifieLe: '2026-12-16T10:00:00.000Z',
        },
      },
    ])
  })

  it('garde les retours à la ligne internes', () => {
    const [e] = ajouterIdee(etatVide(), 'ligne 1\nligne 2', ctx())
    expect(e.fiche).toMatchObject({ texte: 'ligne 1\nligne 2' })
  })

  it('refuse un texte vide ou blanc', () => {
    expect(() => ajouterIdee(etatVide(), '', ctx())).toThrow(ErreurAction)
    expect(() => ajouterIdee(etatVide(), ' \n\t ', ctx())).toThrow("Écris d'abord une idée")
  })

  it("l'idée ajoutée apparaît en tête des idées à trier", () => {
    const e0 = construireEtat({ idees: [idee({ id: 'ancienne' })] })
    const e1 = appliquer(ajouterIdee(e0, 'nouvelle', ctx()), e0)
    expect(ideesATrier(e1).map((i) => i.texte)).toEqual(['nouvelle', 'une idée'])
  })
})

describe('modifierIdee', () => {
  const e = construireEtat({ idees: [idee({ id: 'i1', texte: 'avant' })] })

  it('change le texte et la date de modification, garde la date de création', () => {
    const [ecr] = modifierIdee(e, 'i1', ' après ', ctx('2026-12-16T12:00:00.000Z'))
    expect(ecr.fiche).toEqual({
      id: 'i1',
      texte: 'après',
      creeLe: '2026-12-01T08:00:00.000Z',
      modifieLe: '2026-12-16T12:00:00.000Z',
    })
  })

  it("n'écrit rien si le texte n'a pas changé", () => {
    expect(modifierIdee(e, 'i1', 'avant  ', ctx())).toEqual([])
  })

  it('refuse un texte vide', () => {
    expect(() => modifierIdee(e, 'i1', '   ', ctx())).toThrow('À remplir.')
  })

  it('refuse une idée inconnue ou supprimée', () => {
    expect(() => modifierIdee(e, 'inconnue', 'x', ctx())).toThrow(ErreurAction)
    const e2 = construireEtat({ idees: [idee({ id: 'i2', supprimeLe: '2026-12-02T00:00:00.000Z' })] })
    expect(() => modifierIdee(e2, 'i2', 'x', ctx())).toThrow("Cette idée n'existe plus.")
  })
})

describe('supprimerIdee', () => {
  it("suppression logique : l'idée reste en base avec supprimeLe", () => {
    const e = construireEtat({ idees: [idee({ id: 'i1' })] })
    const ecr = supprimerIdee(e, 'i1', ctx('2026-12-16T13:00:00.000Z'))
    expect(ecr[0].fiche).toMatchObject({
      id: 'i1',
      texte: 'une idée',
      supprimeLe: '2026-12-16T13:00:00.000Z',
      modifieLe: '2026-12-16T13:00:00.000Z',
    })
    const apres = appliquer(ecr, e)
    expect(apres.idees.has('i1')).toBe(true)
    expect(ideesATrier(apres)).toEqual([])
  })

  it('refuse une idée déjà supprimée', () => {
    const e = construireEtat({ idees: [idee({ id: 'i1', supprimeLe: '2026-12-02T00:00:00.000Z' })] })
    expect(() => supprimerIdee(e, 'i1', ctx())).toThrow(ErreurAction)
  })
})

describe('horloge qui recule : modifieLe = max(maintenant, ancien + 1 ms)', () => {
  // Idée modifiée par un appareil en avance (ou avant un recul de l'horloge).
  const e = construireEtat({ idees: [idee({ id: 'i1', texte: 'avant', modifieLe: '2026-12-20T08:00:00.000Z' })] })
  const enRetard = ctx('2026-12-16T10:00:00.000Z')

  it('modifieApres', () => {
    expect(modifieApres('2026-12-01T00:00:00.000Z', '2026-12-16T10:00:00.000Z')).toBe('2026-12-16T10:00:00.000Z')
    expect(modifieApres('2026-12-20T08:00:00.000Z', '2026-12-16T10:00:00.000Z')).toBe('2026-12-20T08:00:00.001Z')
    expect(modifieApres('2026-12-16T10:00:00.000Z', '2026-12-16T10:00:00.000Z')).toBe('2026-12-16T10:00:00.001Z')
    // Comparaison en instants, pas en texte.
    expect(modifieApres('2026-12-16T12:00:00+02:00', '2026-12-16T10:30:00.000Z')).toBe('2026-12-16T10:30:00.000Z')
  })

  it('modifierIdee : la modification reste plus récente que la version précédente', () => {
    const [ecr] = modifierIdee(e, 'i1', 'après', enRetard)
    expect(ecr.fiche).toMatchObject({ texte: 'après', modifieLe: '2026-12-20T08:00:00.001Z' })
  })

  it('supprimerIdee : supprimeLe = maintenant, modifieLe plus récent que la version précédente', () => {
    const [ecr] = supprimerIdee(e, 'i1', enRetard)
    expect(ecr.fiche).toMatchObject({ supprimeLe: '2026-12-16T10:00:00.000Z', modifieLe: '2026-12-20T08:00:00.001Z' })
  })
})
