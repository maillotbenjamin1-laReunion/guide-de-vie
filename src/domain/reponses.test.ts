import { describe, expect, it } from 'vitest'
import { JSNP, type ReponseVersion } from '../db/types'
import { construireEtat } from './etat'
import { ajouteeEnN1, historiqueVersions, texteReponse, versionCourante, versionsDe } from './reponses'

const J = (jour: number) => `2026-12-${String(jour).padStart(2, '0')}T10:00:00.000Z`
const v = (id: string, jour: number, texte: string, extra: Partial<ReponseVersion> = {}): ReponseVersion => ({
  id,
  reponseId: 'r',
  texte,
  pourquoi: '',
  creeLe: J(jour),
  ...extra,
})

describe('versions', () => {
  it('la version courante est la plus récente, quel que soit l’ordre de stockage', () => {
    const etat = construireEtat({ reponseVersions: [v('v2', 3, 'deux'), v('v1', 1, 'un'), v('v3', 5, 'trois')] })
    expect(versionsDe(etat, 'r').map((x) => x.id)).toEqual(['v1', 'v2', 'v3'])
    expect(versionCourante(etat, 'r')?.texte).toBe('trois')
    expect(texteReponse(etat, 'r')).toBe('trois')
    expect(texteReponse(etat, 'inconnue')).toBe('')
  })

  it('à date égale, départage par id (deux appareils, même instant)', () => {
    const etat = construireEtat({ reponseVersions: [v('b', 1, 'B'), v('a', 1, 'A')] })
    expect(versionCourante(etat, 'r')?.texte).toBe('B')
  })
})

describe('historiqueVersions (CA-24)', () => {
  it('du plus récent au plus ancien, anciens textes intacts, raison et changement du « pourquoi »', () => {
    const etat = construireEtat({
      reponses: [{ id: 'r', questionId: 'q', creeLe: J(1), modifieLe: J(1) }],
      reponseVersions: [
        v('v1', 1, 'Premier', { pourquoi: 'p1', via: 'idee' }),
        v('v2', 2, 'Second', { pourquoi: 'p1', raison: 'mieux dit' }),
        v('v3', 3, 'Second', { pourquoi: 'p2' }),
      ],
    })
    const h = historiqueVersions(etat, 'r')
    expect(h.map((e) => e.type)).toEqual(['modifiee', 'modifiee', 'ajoutee'])
    expect(h[0]).toMatchObject({ texteChange: false, pourquoiChange: true, ancienPourquoi: 'p1', pourquoi: 'p2' })
    expect(h[1]).toMatchObject({ texteChange: true, pourquoiChange: false, ancienTexte: 'Premier', texte: 'Second', raison: 'mieux dit' })
    expect(h[2]).toMatchObject({ texte: 'Premier', enN1: false, via: 'idee' })
  })

  it('« ajoutée en n°1 » : un classement de même date met la réponse en tête (une seule entrée)', () => {
    const etat = construireEtat({
      reponses: [{ id: 'r', questionId: 'q', creeLe: J(2), modifieLe: J(2) }],
      reponseVersions: [v('v1', 2, 'Texte')],
      classementVersions: [{ id: 'c', questionId: 'q', ordre: ['r', JSNP], ecartees: [], creeLe: J(2) }],
    })
    expect(ajouteeEnN1(etat, 'r')).toBe(true)
    const h = historiqueVersions(etat, 'r')
    expect(h).toHaveLength(1)
    expect(h[0]).toMatchObject({ type: 'ajoutee', enN1: true })
  })

  it('un classement plus tard ne fait pas « ajoutée en n°1 »', () => {
    const etat = construireEtat({
      reponses: [{ id: 'r', questionId: 'q', creeLe: J(2), modifieLe: J(2) }],
      classementVersions: [{ id: 'c', questionId: 'q', ordre: ['r', JSNP], ecartees: [], creeLe: J(3) }],
    })
    expect(ajouteeEnN1(etat, 'r')).toBe(false)
  })
})
