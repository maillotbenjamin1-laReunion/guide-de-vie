import { describe, expect, it } from 'vitest'
import { construireExport, donneesDepuisEtat, lireFichier, serialiser } from '../sauvegarde'
import { appliquer } from '../etat'
import { creerGrandeQuestion } from '../actions'
import { etatApprofondir } from '../../test/approfondir'
import { acceptees, aDuContenu, CIBLE_FIL_VERT, decider, memeCible, modeDe, nonTraitees, nouvelleSession, remplacer } from './session'

describe('session Approfondir', () => {
  it('nouvelle : étape 1, tout coché, fil vert NON inclus (CA-40)', () => {
    const s = nouvelleSession({ type: 'question', id: 'q' }, '2026-12-18T10:00:00.000Z')
    expect(s).toMatchObject({ id: 'courante', etape: 1, inclureFilVert: false, texteColle: '', propositions: [] })
    // CA-40 modifié par F5 : les 5 options d'origine cochées, « versions plus précises » non (CA-91).
    const { precisions, ...cinq } = s.options
    expect(Object.values(cinq).every(Boolean)).toBe(true)
    expect(precisions).toBe(false)
    expect(s).not.toHaveProperty('mode')
    expect(aDuContenu(s)).toBe(false)
    expect(aDuContenu({ ...s, texteColle: '  ' })).toBe(false)
    expect(aDuContenu({ ...s, texteColle: 'x' })).toBe(true)
    // F5 (CA-88) : « Inclure ma situation » absent = activé (pas de migration des sessions existantes).
    expect(s).not.toHaveProperty('inclureContexte')
  })

  it('décider, remplacer, compter', () => {
    const base = nouvelleSession({ type: 'question', id: 'q' }, '2026-12-18T10:00:00.000Z')
    const p = { id: 'p1', type: 'question' as const, texte: 'A ?', decision: null, modifiee: false }
    const s = { ...base, propositions: [p, { ...p, id: 'p2' }] }
    expect(nonTraitees(s)).toBe(2)
    const d = decider(s, 'p1', 'acceptee')
    expect(acceptees(d)).toBe(1)
    expect(nonTraitees(d)).toBe(1)
    expect(decider(d, 'p1', null).propositions[0].decision).toBeNull()
    expect(remplacer(d, { ...p, id: 'p2', texte: 'B ?' }).propositions[1].texte).toBe('B ?')
    expect(memeCible({ type: 'question', id: 'q' }, { type: 'reponse', id: 'q' })).toBe(false)
  })

  it('« via Approfondir » d’un rangement survit à l’export et à l’import (zod)', () => {
    let n = 0
    const e = etatApprofondir()
    const apres = appliquer(creerGrandeQuestion(e, 'Nouvelle ?', { maintenant: () => '2026-12-18T10:00:00.000Z', nouvelId: () => `x${++n}` }, 'approfondir'), e)
    const l = lireFichier(serialiser(construireExport(donneesDepuisEtat(apres), '2026-12-18T10:00:00.000Z')), new Date('2026-12-18T11:00:00.000Z'))
    expect(l.ok).toBe(true)
    if (l.ok) expect(l.fichier.donnees.rattachements.find((r) => r.questionId === 'x1')?.via).toBe('approfondir')
  })
})

describe('session de « Chercher avec l’IA » (F6, CA-106)', () => {
  it('cible « fil vert » sans id, mode contradictions, aucune option', () => {
    const s = nouvelleSession(CIBLE_FIL_VERT, '2026-12-18T10:00:00.000Z', 'contradictions')
    expect(s.cible).toEqual({ type: 'filvert' })
    expect(s.mode).toBe('contradictions')
    expect(modeDe(s)).toBe('contradictions')
    expect(Object.values(s.options).some(Boolean)).toBe(false)
    expect(s).toMatchObject({ etape: 1, inclureFilVert: false, texteColle: '', propositions: [] })
  })

  it('l’un sans l’autre est refusé', () => {
    expect(() => nouvelleSession(CIBLE_FIL_VERT, '2026-12-18T10:00:00.000Z')).toThrow()
    expect(() => nouvelleSession(CIBLE_FIL_VERT, '2026-12-18T10:00:00.000Z', 'preciser')).toThrow()
    expect(() => nouvelleSession({ type: 'question', id: 'q' }, '2026-12-18T10:00:00.000Z', 'contradictions')).toThrow()
  })

  it('memeCible : deux cibles « fil vert » sont la même ; jamais la même qu’une question', () => {
    expect(memeCible({ type: 'filvert' }, CIBLE_FIL_VERT)).toBe(true)
    expect(memeCible(CIBLE_FIL_VERT, { type: 'question', id: 'q' })).toBe(false)
    expect(memeCible({ type: 'reponse', id: 'q' }, CIBLE_FIL_VERT)).toBe(false)
    expect(memeCible({ type: 'question', id: 'q' }, { type: 'question', id: 'q' })).toBe(true)
  })
})
