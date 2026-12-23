import { describe, expect, it } from 'vitest'
import type { Proposition } from '../../db/types'
import { etatApprofondir } from '../../test/approfondir'
import { acceptablesEnLot, accepterEnLot } from './lot'
import { decider, nouvelleSession } from './session'

describe('« Tout accepter » par type (retour #4, CA-85)', () => {
  const e = etatApprofondir()
  const prop = (id: string, type: Proposition['type'], plus: Partial<Proposition> = {}): Proposition => ({
    id,
    type,
    texte: `Texte ${id}`,
    reponseVisee: 'm1',
    decision: null,
    modifiee: false,
    ...plus,
  })
  const avec = (propositions: Proposition[]) => ({ ...nouvelleSession({ type: 'question', id: 'machine' }, '2026-12-18T10:00:00.000Z'), propositions })
  const decisions = (s: { propositions: Proposition[] }) => Object.fromEntries(s.propositions.map((p) => [p.id, p.decision]))

  it('accepte les cartes non traitées du type, sans toucher aux décisions déjà prises ni aux autres types', () => {
    const s = avec([
      prop('q1', 'question'),
      prop('q2', 'question', { decision: 'rejetee' }),
      prop('q3', 'question', { texte: 'Modifiée ?', modifiee: true }),
      prop('q4', 'question', { decision: 'acceptee' }),
      prop('o1', 'objection'),
    ])
    expect(acceptablesEnLot(s, 'question', e).map((p) => p.id)).toEqual(['q1', 'q3'])
    const apres = accepterEnLot(s, 'question', e)
    expect(decisions(apres)).toEqual({ q1: 'acceptee', q2: 'rejetee', q3: 'acceptee', q4: 'acceptee', o1: null })
    // Le texte modifié est gardé ; une carte acceptée en lot s'annule seule.
    expect(apres.propositions[2]).toMatchObject({ texte: 'Modifiée ?', modifiee: true })
    expect(decisions(decider(apres, 'q1', null))).toMatchObject({ q1: null, q3: 'acceptee' })
  })

  it('laisse de côté les doublons « existe déjà » et les cartes empêchées (réponse visée disparue)', () => {
    const s = avec([
      prop('r1', 'reponse', { reponseVisee: undefined }),
      prop('r2', 'reponse', { reponseVisee: undefined, existeDeja: true }),
      prop('o1', 'objection'),
      prop('o2', 'objection', { reponseVisee: 'disparue' }),
    ])
    expect(acceptablesEnLot(s, 'reponse', e).map((p) => p.id)).toEqual(['r1'])
    expect(acceptablesEnLot(s, 'objection', e).map((p) => p.id)).toEqual(['o1'])
    expect(decisions(accepterEnLot(s, 'objection', e))).toEqual({ r1: null, r2: null, o1: 'acceptee', o2: null })
  })

  it('jamais pour la science ni les contradictions', () => {
    const s = avec([
      prop('s1', 'science', { niveau: 'debattu' }),
      prop('s2', 'science', { niveau: 'etabli', reponseVisee: 'm2' }),
      prop('c1', 'contradiction', { autreReponse: 'l1' }),
      prop('c2', 'contradiction', { autreReponse: 'v1' }),
    ])
    expect(acceptablesEnLot(s, 'science', e)).toEqual([])
    expect(acceptablesEnLot(s, 'contradiction', e)).toEqual([])
    expect(accepterEnLot(s, 'science', e)).toBe(s)
    expect(accepterEnLot(s, 'contradiction', e)).toBe(s)
  })
})
