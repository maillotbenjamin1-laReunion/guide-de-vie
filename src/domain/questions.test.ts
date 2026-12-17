import { describe, expect, it } from 'vitest'
import { RACINE, type Question, type Rattachement } from '../db/types'
import { construireEtat } from './etat'
import { idRattachement } from './ids'
import {
  estGrandeQuestion,
  grandesQuestions,
  ordreSuivantRacine,
  questionActive,
  questionDansFilVert,
  questionsPourRanger,
} from './questions'

const J = (jour: number) => `2026-12-${String(jour).padStart(2, '0')}T10:00:00.000Z`
const q = (id: string, texte = id, extra: Partial<Question> = {}): Question => ({ id, texte, creeLe: J(1), modifieLe: J(1), ...extra })
const ra = (questionId: string, ordre: number, extra: Partial<Rattachement> = {}): Rattachement => ({
  id: idRattachement(extra.parentId ?? RACINE, questionId),
  questionId,
  parentId: RACINE,
  ordre,
  creeLe: J(1),
  modifieLe: J(1),
  ...extra,
})

describe('grandesQuestions', () => {
  it('ordre de l’Accueil ; questions et rattachements supprimés exclus ; autres parents exclus', () => {
    const etat = construireEtat({
      questions: [q('a'), q('b'), q('c'), q('d', 'd', { supprimeLe: J(2) }), q('e')],
      rattachements: [
        ra('c', 0),
        ra('a', 2),
        ra('b', 1),
        ra('d', 3),
        ra('e', 4, { supprimeLe: J(2) }),
        ra('a', 0, { parentId: 'reponse-1' }),
      ],
    })
    expect(grandesQuestions(etat).map((g) => g.question.id)).toEqual(['c', 'b', 'a'])
    expect(estGrandeQuestion(etat, 'a')).toBe(true)
    expect(estGrandeQuestion(etat, 'e')).toBe(false)
    expect(questionDansFilVert(etat, 'c')).toBe(true)
    expect(questionActive(etat, 'd')).toBeUndefined()
  })

  it('ordres égaux (fusion de deux appareils) : départage par date de création puis par id', () => {
    const etat = construireEtat({
      questions: [q('x'), q('y'), q('z')],
      rattachements: [ra('z', 14), ra('y', 14, { creeLe: J(3) }), ra('x', 14)],
    })
    expect(grandesQuestions(etat).map((g) => g.question.id)).toEqual(['x', 'z', 'y'])
  })

  it('ordreSuivantRacine : après le plus grand ordre actif (0 si aucune)', () => {
    expect(ordreSuivantRacine(construireEtat())).toBe(0)
    const etat = construireEtat({
      questions: [q('a'), q('b')],
      rattachements: [ra('a', 3), ra('b', 9, { supprimeLe: J(2) })],
    })
    expect(ordreSuivantRacine(etat)).toBe(4)
  })

  it('questionsPourRanger : grandes questions dans l’ordre, puis les autres par ordre alphabétique', () => {
    const etat = construireEtat({
      questions: [q('a', 'Zèbre ?'), q('b', 'Arbre ?'), q('c', 'Mer ?'), q('d', 'Supprimée', { supprimeLe: J(2) })],
      rattachements: [ra('a', 0)],
    })
    expect(questionsPourRanger(etat).map((x) => x.id)).toEqual(['a', 'b', 'c'])
  })
})
