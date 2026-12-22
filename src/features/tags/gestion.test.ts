import { describe, expect, it } from 'vitest'
import type { QuestionTag, Tag } from '../../db/types'
import { construireEtat, type Etat } from '../../domain/etat'
import { normaliserTag } from '../../domain/tags'
import { paireDoublon, questionsCommunes, texteDoublon, texteFusion, texteSuppression, voisin } from './gestion'

const J = '2026-12-01T10:00:00.000Z'
const tag = (id: string, nom: string): Tag => ({ id, nom, cle: normaliserTag(nom), creeLe: J, modifieLe: J })
const lien = (tagId: string, questionId: string): QuestionTag => ({ id: `${tagId}>${questionId}`, tagId, questionId, creeLe: J, modifieLe: J })
const sp = (t: string) => t.replace(/[\u00a0\u202f]/g, ' ')

function etatAvec(tags: Tag[], liens: QuestionTag[], questions: string[]): Etat {
  return construireEtat({ tags, questionTags: liens, questions: questions.map((id) => ({ id, texte: id, creeLe: J, modifieLe: J })) })
}

describe('textes des confirmations (CA-70, CA-71, DT8)', () => {
  const a = tag('a', 'Émotion')
  const b = tag('b', 'Émotions')
  it('fusion : pluriel, singulier, aucune question, questions communes', () => {
    expect(sp(texteFusion(a, b, 3, 0))).toBe('Les 3 questions de « Émotion » passeront dans « Émotions ». « Émotion » disparaîtra.')
    expect(sp(texteFusion(a, b, 1, 1))).toBe(
      'La question de « Émotion » passera dans « Émotions ». « Émotion » disparaîtra. 1 question avait déjà les deux.',
    )
    expect(sp(texteFusion(a, b, 5, 2))).toMatch(/ 2 questions avaient déjà les deux\.$/)
    expect(sp(texteFusion(a, b, 0, 0))).toBe("« Émotion » n'est sur aucune question. « Émotion » disparaîtra.")
  })
  it('suppression : N questions, 1 question, aucune', () => {
    expect(sp(texteSuppression(a, 3))).toBe('« Émotion » sera retiré de 3 questions. Les questions ne sont pas supprimées.')
    expect(sp(texteSuppression(a, 1))).toBe('« Émotion » sera retiré de 1 question. Les questions ne sont pas supprimées.')
    expect(sp(texteSuppression(a, 0))).toBe("« Émotion » n'est sur aucune question.")
  })
  it('doublon', () => {
    expect(sp(texteDoublon(tag('x', 'Santé'), 3, 12))).toBe("Le tag « Santé » à 3 questions passera dans celui à 12 questions. Il n'en restera qu'un.")
    expect(sp(texteDoublon(tag('x', 'Santé'), 0, 1))).toBe("Le tag « Santé » sans question passera dans celui à 1 question. Il n'en restera qu'un.")
  })
})

describe('paireDoublon, questionsCommunes', () => {
  it('le moins porté passe dans le plus porté ; à égalité, le plus grand id dans le plus petit', () => {
    const t1 = tag('tag:sante', 'Santé')
    const t2 = tag('zz', 'santé')
    const e = etatAvec([t1, t2], [lien('zz', 'q1'), lien('zz', 'q2'), lien('tag:sante', 'q2')], ['q1', 'q2'])
    expect(paireDoublon(e, [t1, t2])).toEqual({ source: t1, cible: t2 })
    expect(questionsCommunes(e, 'tag:sante', 'zz')).toBe(1)
    const egal = etatAvec([t1, t2], [], [])
    expect(paireDoublon(egal, [t2, t1])).toEqual({ source: t2, cible: t1 })
  })
})

describe('voisin', () => {
  it('suivante, sinon précédente, sinon null', () => {
    expect(voisin(['a', 'b', 'c'], 'b')).toBe('c')
    expect(voisin(['a', 'b', 'c'], 'c')).toBe('b')
    expect(voisin(['a'], 'a')).toBeNull()
    expect(voisin(['a'], 'x')).toBeNull()
  })
})
