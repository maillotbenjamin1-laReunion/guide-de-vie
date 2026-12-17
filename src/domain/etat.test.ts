import { describe, expect, it } from 'vitest'
import type { Idee, ReponseVersion } from '../db/types'
import { appliquer, construireEtat, ecrituresVisibles, ErreurAjoutSeul, etatVide, TABLES } from './etat'

const idee = (id: string, texte = 'x'): Idee => ({ id, texte, creeLe: '2026-01-01T00:00:00Z', modifieLe: '2026-01-01T00:00:00Z' })
const version = (id: string): ReponseVersion => ({ id, reponseId: 'r1', texte: 't', pourquoi: '', creeLe: '2026-01-01T00:00:00Z' })

describe('construireEtat', () => {
  it('crée une table indexée par id pour chacune des 10 tables de données', () => {
    const e = etatVide()
    expect(Object.keys(e).sort()).toEqual([...TABLES].sort())
    for (const t of TABLES) expect(e[t].size).toBe(0)
  })

  it('indexe les fiches par id', () => {
    const e = construireEtat({ idees: [idee('a'), idee('b')] })
    expect(e.idees.get('b')?.id).toBe('b')
    expect(e.idees.size).toBe(2)
  })
})

describe('appliquer', () => {
  it("ajoute et remplace sans modifier l'état d'origine", () => {
    const avant = construireEtat({ idees: [idee('a', 'ancien')] })
    const apres = appliquer(
      [
        { table: 'idees', fiche: idee('a', 'nouveau') },
        { table: 'idees', fiche: idee('b') },
      ],
      avant,
    )
    expect(avant.idees.get('a')?.texte).toBe('ancien')
    expect(avant.idees.size).toBe(1)
    expect(apres.idees.get('a')?.texte).toBe('nouveau')
    expect(apres.idees.size).toBe(2)
  })

  it('ne copie pas les tables non touchées', () => {
    const avant = etatVide()
    const apres = appliquer([{ table: 'idees', fiche: idee('a') }], avant)
    expect(apres.questions).toBe(avant.questions)
    expect(apres.idees).not.toBe(avant.idees)
  })

  it("accepte un ajout dans une table en ajout seul", () => {
    const apres = appliquer([{ table: 'reponseVersions', fiche: version('v1') }], etatVide())
    expect(apres.reponseVersions.has('v1')).toBe(true)
  })

  it("refuse d'écraser une fiche d'une table en ajout seul", () => {
    const e = construireEtat({ reponseVersions: [version('v1')] })
    expect(() => appliquer([{ table: 'reponseVersions', fiche: version('v1') }], e)).toThrow(ErreurAjoutSeul)
  })

  it('ne fait rien sans écriture', () => {
    const e = etatVide()
    expect(appliquer([], e)).toEqual(e)
  })
})

describe('ecrituresVisibles', () => {
  it('vrai quand chaque fiche écrite est dans l’état (ajout seul : présente ; ailleurs : même modifieLe)', () => {
    const modifiee = { ...idee('a', 'neuf'), modifieLe: '2026-01-02T00:00:00Z' }
    const ecritures = [
      { table: 'idees' as const, fiche: modifiee },
      { table: 'reponseVersions' as const, fiche: version('v1') },
    ]
    const avant = construireEtat({ idees: [idee('a')] })
    expect(ecrituresVisibles(avant, ecritures)).toBe(false) // ancienne version de l'idée, version absente
    expect(ecrituresVisibles(construireEtat({ idees: [modifiee] }), ecritures)).toBe(false) // version absente
    expect(ecrituresVisibles(appliquer(ecritures, avant), ecritures)).toBe(true)
    expect(ecrituresVisibles(avant, [])).toBe(true)
  })
})
