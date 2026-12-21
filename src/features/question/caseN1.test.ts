import { describe, expect, it } from 'vitest'
import { JSNP } from '../../db/types'
import { construireEtat } from '../../domain/etat'
import { fichesSeed } from '../../domain/seed'
import { aideCaseN1, caseN1ParDefaut, messageAjout } from './caseN1'

const J = (j: number) => `2026-12-${String(j).padStart(2, '0')}T10:00:00.000Z`
const avec = (classement?: string[]) =>
  construireEtat({
    ...fichesSeed(),
    reponses: [
      { id: 'a', questionId: 'seed-vie', creeLe: J(1), modifieLe: J(1) },
      { id: 'b', questionId: 'seed-vie', creeLe: J(2), modifieLe: J(2) },
    ],
    reponseVersions: [{ id: 'va', reponseId: 'a', texte: 'Un processus chimique', pourquoi: '', creeLe: J(1) }],
    classementVersions: classement ? [{ id: 'c', questionId: 'seed-vie', ordre: classement, ecartees: [], creeLe: J(3) }] : [],
  })

describe('case « C’est ma réponse n°1 » (CA-19, D7)', () => {
  it('cochée d’office seulement sans aucune réponse', () => {
    expect(caseN1ParDefaut(construireEtat(fichesSeed()), 'seed-vie')).toBe(true)
    expect(caseN1ParDefaut(avec(), 'seed-vie')).toBe(false)
  })

  it('aides selon l’état', () => {
    const vide = construireEtat(fichesSeed())
    // Question « Pas encore répondue » : pas de mention de « Je ne sais pas encore » quand la case est cochée.
    expect(aideCaseN1(vide, 'seed-vie', true)).toBe('Ce sera ta réponse n°1. Décoche si elle ne te convainc pas encore.')
    expect(aideCaseN1(vide, 'seed-vie', false)).toMatch(/après « Je ne sais pas encore »/)
    expect(aideCaseN1(avec(), 'seed-vie', false)).toBe('Elle arrivera en dernier (n°3). Tu pourras la classer avec Réordonner.')
    expect(aideCaseN1(avec(['a', 'b', JSNP]), 'seed-vie', true)).toBe('Elle passera devant « Un processus chimique » (ta n°1 actuelle).')
    expect(aideCaseN1(avec(), 'seed-vie', true)).toBe('Elle passera devant « Je ne sais pas encore ».')
  })

  it('seulement des réponses écartées : case décochée, l’aide dit qu’elle arrive après « Je ne sais pas encore »', () => {
    const e = construireEtat({
      ...fichesSeed(),
      reponses: [{ id: 'a', questionId: 'seed-vie', creeLe: J(1), modifieLe: J(1) }],
      classementVersions: [{ id: 'c', questionId: 'seed-vie', ordre: [JSNP], ecartees: ['a'], creeLe: J(3) }],
    })
    expect(caseN1ParDefaut(e, 'seed-vie')).toBe(false)
    expect(aideCaseN1(e, 'seed-vie', false)).toBe('Elle arrivera après « Je ne sais pas encore ». Tu pourras la classer avec Réordonner.')
    expect(aideCaseN1(e, 'seed-vie', true)).toBe('Elle passera devant « Je ne sais pas encore ».')
  })

  it('messages de confirmation', () => {
    const e = construireEtat(fichesSeed())
    expect(messageAjout(e, 'seed-vie', true)).toBe('Ajoutée en n°1 : elle entre dans ton fil vert')
    expect(messageAjout(e, 'seed-vie', false)).toBe('Ajoutée en dernier du classement')
    expect(messageAjout(e, 'hors-fil', true)).toBe('Ajoutée en n°1')
    expect(messageAjout(e, 'seed-vie', true, 'Rangée')).toBe('Rangée en n°1 : elle entre dans ton fil vert')
  })
})
