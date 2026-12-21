import { describe, expect, it } from 'vitest'
import type { QuestionTag, Tag } from '../../db/types'
import { J, graphe } from '../../test/graphe'
import { construireEtat } from '../../domain/etat'
import { donneesDepuisEtat } from '../../domain/sauvegarde'
import { normaliserTag } from '../../domain/tags'
import { annonceSuggestions, decisionEntree, lireSaisie, nbQuestions, partieTrouvee } from './saisie'

const tag = (id: string, nom: string): Tag => ({ id, nom, cle: normaliserTag(nom), creeLe: J(1), modifieLe: J(1) })
const lien = (tagId: string, questionId: string): QuestionTag => ({ id: `${tagId}>${questionId}`, tagId, questionId, creeLe: J(2), modifieLe: J(2) })
const etatAvec = (tags: Tag[], liens: QuestionTag[] = []) =>
  construireEtat({ ...donneesDepuisEtat(graphe({ racines: ['Q1', 'Q2'], reponses: {}, sous: {} })), tags, questionTags: liens })

const resume = (texte: string, e: ReturnType<typeof etatAvec>, q = 'Q1') =>
  lireSaisie(texte, q, e).options.map((o) => (o.type === 'tag' ? `${o.tag.nom} (${o.nb})` : `+${o.nom}${o.longueur ? ` [${o.longueur}]` : ''}`))

describe('lireSaisie : options (CA-62, DT6)', () => {
  const e = etatAvec(
    [tag('s', 'Santé'), tag('sm', 'Santé mentale'), tag('em', 'émotions'), tag('a', 'a1'), tag('b', 'a2'), tag('c', 'a3'), tag('d', 'a4'), tag('f', 'a5'), tag('g', 'a6')],
    [lien('s', 'Q2'), lien('sm', 'Q1')],
  )

  it('vide : rien', () => {
    expect(lireSaisie('  ', 'Q1', e)).toMatchObject({ options: [], deja: null, cle: '' })
  })

  it('équivalent exact en premier, pas de « Créer » ; compteurs ; tags de la question exclus', () => {
    expect(resume('SANTÉ', e, 'Q2')).toEqual(['Santé mentale (1)'])
    expect(resume('sante', e)).toEqual(['Santé (1)'])
    expect(lireSaisie('sante', 'Q2', e).deja?.id).toBe('s')
  })

  it('au plus 5 tags puis « Créer » en dernier, nom nettoyé', () => {
    expect(resume('#a,', e)).toEqual(['a1 (0)', 'a2 (0)', 'a3 (0)', 'a4 (0)', 'a5 (0)', '+a'])
  })

  it('trop long : « Créer » désactivé avec la longueur ; pas d’option si un tag de même clé existe', () => {
    expect(resume('x'.repeat(41), e)).toEqual([`+${'x'.repeat(41)} [41]`])
    expect(resume('x'.repeat(40), e)).toEqual([`+${'x'.repeat(40)}`])
  })
})

describe('decisionEntree (CA-63 révisé, I2)', () => {
  const e = etatAvec([tag('s', 'Santé'), tag('em', 'émotions')], [lien('s', 'Q2')])
  const d = (texte: string, q = 'Q1') => decisionEntree(lireSaisie(texte, q, e))

  it('équivalent exact parmi les suggestions → ajouté', () => {
    expect(d(' SANTE ')).toMatchObject({ type: 'ajouter', tag: { id: 's' } })
  })
  it('suggestions sans équivalent exact → ne crée rien, le dit', () => {
    expect(d('emotion')).toEqual({ type: 'message', texte: 'Choisis un tag proposé ou « Créer « emotion » ».' })
  })
  it('aucune suggestion → crée le texte nettoyé', () => {
    expect(d('#Travail ')).toEqual({ type: 'creer', nom: 'Travail' })
  })
  it('déjà sur la question, trop long, vide', () => {
    expect(d('santé', 'Q2')).toEqual({ type: 'message', texte: '« Santé » est déjà sur cette question.' })
    expect(d('y'.repeat(41))).toEqual({ type: 'message', texte: '40 caractères maximum.' })
    expect(d('  ')).toEqual({ type: 'rien' })
  })
  it('déjà sur la question avec d’autres suggestions : le dit', () => {
    const e2 = etatAvec([tag('s', 'Santé'), tag('sm', 'Santé mentale')], [lien('s', 'Q1')])
    expect(decisionEntree(lireSaisie('sante', 'Q1', e2))).toEqual({ type: 'message', texte: '« Santé » est déjà sur cette question.' })
  })
})

describe('partieTrouvee', () => {
  it('sans casse ni accents, positions du texte d’origine', () => {
    expect(partieTrouvee('Santé mentale', 'sante')).toEqual(['', 'Santé', ' mentale'])
    expect(partieTrouvee('Psy santé', 'sant')).toEqual(['Psy ', 'sant', 'é'])
    expect(partieTrouvee('Cœur', 'coe')).toEqual(['', 'Cœ', 'ur'])
    expect(partieTrouvee('Émotions', 'emotion')).toEqual(['', 'Émotion', 's'])
    expect(partieTrouvee('Santé', 'zen')).toBeNull()
    expect(partieTrouvee('Santé', '')).toBeNull()
  })
})

describe('textes', () => {
  it('nbQuestions', () => {
    expect([0, 1, 12].map(nbQuestions)).toEqual(['aucune question', '1 question', '12 questions'])
  })
  it('annonceSuggestions', () => {
    const e = etatAvec([tag('s', 'Santé'), tag('sm', 'Santé mentale')])
    expect(annonceSuggestions(lireSaisie('sant', 'Q1', e))).toBe('2 tags proposés')
    expect(annonceSuggestions(lireSaisie('mentale', 'Q1', e))).toBe('1 tag proposé')
    expect(annonceSuggestions(lireSaisie('zen', 'Q1', e))).toBe('Aucun tag proche, tu peux créer « zen »')
    expect(annonceSuggestions(lireSaisie('', 'Q1', e))).toBe('')
    expect(annonceSuggestions(lireSaisie('z'.repeat(41), 'Q1', e))).toBe('')
  })
})
