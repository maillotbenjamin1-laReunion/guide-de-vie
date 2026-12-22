/** Domaine des tags (fonctionnalité 3) : normalisation, résolution des fusions, index, suggestions. */
import { describe, expect, it } from 'vitest'
import type { QuestionTag, Tag } from '../db/types'
import { J, graphe } from '../test/graphe'
import { appliquer, construireEtat, type Etat } from './etat'
import { donneesDepuisEtat } from './sauvegarde'
import {
  aUneLettrePres,
  compteurs,
  doublonsDeNom,
  idPourNouveauTag,
  liensDuTagSurLaQuestion,
  nettoyerNomTag,
  normaliserTag,
  questionsDuTag,
  resoudre,
  souventUtilises,
  suggestions,
  tagActif,
  tagsActifs,
  tagsDeLaQuestion,
  verifierNomTag,
} from './tags'

const tag = (id: string, nom: string, extra: Partial<Tag> = {}): Tag => ({
  id,
  nom,
  cle: normaliserTag(nom),
  creeLe: J(1),
  modifieLe: J(1),
  ...extra,
})
const lien = (tagId: string, questionId: string, extra: Partial<QuestionTag> = {}): QuestionTag => ({
  id: `${tagId}>${questionId}`,
  tagId,
  questionId,
  creeLe: J(2),
  modifieLe: J(2),
  ...extra,
})

/** Questions Q1…Q4 (Q4 supprimée) + les tags et liens donnés. */
function etatAvec(tags: Tag[], liens: QuestionTag[] = []): Etat {
  const base = graphe({ racines: ['Q1', 'Q2', 'Q3', 'Q4'], reponses: {}, sous: {} })
  const q4 = base.questions.get('Q4')!
  const d = donneesDepuisEtat(appliquer([{ table: 'questions', fiche: { ...q4, supprimeLe: J(3), modifieLe: J(3) } }], base))
  return construireEtat({ ...d, tags, questionTags: liens })
}

const ids = (tags: readonly { id: string }[]) => tags.map((t) => t.id)

describe('normaliserTag / nettoyerNomTag / verifierNomTag', () => {
  it('casse, accents, ligatures et espaces sont ignorés (CA-62)', () => {
    for (const s of ['sante', 'Santé', 'SANTÉ', '  santé  ', 'sańte']) expect(normaliserTag(s)).toBe('sante')
    expect(normaliserTag('Santé   mentale')).toBe('sante mentale')
    expect(normaliserTag('Cœur')).toBe('coeur')
  })

  it('nettoyage : # de tête, virgules, ; et retours à la ligne retirés, espaces réduits, texte gardé tel que saisi', () => {
    expect(nettoyerNomTag('  #Santé  ')).toBe('Santé')
    expect(nettoyerNomTag('## santé mentale')).toBe('santé mentale')
    expect(nettoyerNomTag('santé,\ncorps;  esprit\r\n')).toBe('santé corps esprit')
    expect(nettoyerNomTag('C#')).toBe('C#')
    expect(nettoyerNomTag(' , ; # ')).toBe('')
  })

  it('1 à 40 caractères, un emoji compte pour un', () => {
    expect(verifierNomTag('')).toBe('vide')
    expect(verifierNomTag('   ')).toBe('vide')
    expect(verifierNomTag('a')).toBeNull()
    expect(verifierNomTag('x'.repeat(40))).toBeNull()
    expect(verifierNomTag('x'.repeat(41))).toBe('trop-long')
    expect(verifierNomTag('🌱'.repeat(40))).toBeNull()
  })
})

describe('resoudre (fusions de tags)', () => {
  it('tag non fusionné, ou inconnu : lui-même', () => {
    const e = etatAvec([tag('A', 'a')])
    expect(resoudre(e, 'A')).toBe('A')
    expect(resoudre(e, 'inconnu')).toBe('inconnu')
  })

  it('suit une chaîne A → B → C jusqu’au bout', () => {
    const e = etatAvec([tag('A', 'a', { fusionneDans: 'B' }), tag('B', 'b', { fusionneDans: 'C' }), tag('C', 'c')])
    expect(resoudre(e, 'A')).toBe('C')
    expect(resoudre(e, 'B')).toBe('C')
    expect(tagActif(e, 'A')?.id).toBe('C')
  })

  it('cycle (A → B sur un appareil, B → A sur l’autre) : le plus petit id est le représentant, partout', () => {
    const e = etatAvec([tag('B', 'b', { fusionneDans: 'A' }), tag('A', 'a', { fusionneDans: 'B' }), tag('X', 'x', { fusionneDans: 'B' })])
    expect(resoudre(e, 'A')).toBe('A')
    expect(resoudre(e, 'B')).toBe('A')
    expect(resoudre(e, 'X')).toBe('A')
    expect(ids(tagsActifs(e))).toEqual(['A'])
    // Cycle de 3 et boucle sur soi-même.
    const e3 = etatAvec([tag('m', 'm', { fusionneDans: 'k' }), tag('k', 'k', { fusionneDans: 'z' }), tag('z', 'z', { fusionneDans: 'm' }), tag('s', 's', { fusionneDans: 's' })])
    expect(['m', 'k', 'z'].map((t) => resoudre(e3, t))).toEqual(['k', 'k', 'k'])
    expect(resoudre(e3, 's')).toBe('s')
  })

  it('fusionneDans vers un tag pas encore reçu : la remontée s’arrête, le tag reste visible', () => {
    const e = etatAvec([tag('A', 'a', { fusionneDans: 'absent' })], [lien('A', 'Q1')])
    expect(resoudre(e, 'A')).toBe('A')
    expect(ids(tagsDeLaQuestion(e, 'Q1'))).toEqual(['A'])
  })

  it('tag effectif supprimé : tag invisible, les tags fusionnés dans lui aussi', () => {
    const e = etatAvec([tag('A', 'a', { fusionneDans: 'B' }), tag('B', 'b', { supprimeLe: J(3) })], [lien('A', 'Q1'), lien('B', 'Q2')])
    expect(tagActif(e, 'A')).toBeUndefined()
    expect(tagActif(e, 'B')).toBeUndefined()
    expect(tagsActifs(e)).toEqual([])
    expect(tagsDeLaQuestion(e, 'Q1')).toEqual([])
    expect(tagsDeLaQuestion(e, 'Q2')).toEqual([])
  })
})

describe('index : tags d’une question, questions d’un tag, compteurs', () => {
  const e = etatAvec(
    [tag('A', 'émotion', { fusionneDans: 'B' }), tag('B', 'Émotions'), tag('C', 'corps'), tag('D', 'zen'), tag('S', 'supprimé', { supprimeLe: J(3) })],
    [
      lien('A', 'Q1'),
      lien('B', 'Q1'), // même tag effectif que A>Q1 : compté une fois
      lien('C', 'Q1'),
      lien('A', 'Q2'),
      lien('C', 'Q3', { supprimeLe: J(3) }), // retiré
      lien('B', 'Q4'), // question supprimée
      lien('S', 'Q3'), // tag supprimé
      lien('inconnu', 'Q3'), // tag pas encore reçu
      lien('B', 'Qabsente'), // question pas encore reçue
    ],
  )

  it('tags d’une question : distincts, effectifs, actifs, triés par nom (fr)', () => {
    expect(tagsDeLaQuestion(e, 'Q1').map((t) => t.nom)).toEqual(['corps', 'Émotions'])
    expect(ids(tagsDeLaQuestion(e, 'Q2'))).toEqual(['B'])
    expect(tagsDeLaQuestion(e, 'Q3')).toEqual([])
    expect(tagsDeLaQuestion(e, 'Q4')).toEqual([])
  })

  it('questions d’un tag (actives seulement), aussi par l’id d’un tag fusionné', () => {
    expect(questionsDuTag(e, 'B').map((q) => q.id)).toEqual(['Q1', 'Q2'])
    expect(questionsDuTag(e, 'A').map((q) => q.id)).toEqual(['Q1', 'Q2'])
    expect(questionsDuTag(e, 'D')).toEqual([])
    expect(questionsDuTag(e, 'S')).toEqual([])
  })

  it('compteurs : tous les tags actifs, y compris à 0 ; tags actifs triés', () => {
    expect(Object.fromEntries(compteurs(e))).toEqual({ B: 2, C: 1, D: 0 })
    expect(tagsActifs(e).map((t) => t.nom)).toEqual(['corps', 'Émotions', 'zen'])
  })

  it('liens d’un tag sur une question : tous ceux dont le tag effectif est le même', () => {
    expect(liensDuTagSurLaQuestion(e, 'Q1', 'B').map((l) => l.id).sort()).toEqual(['A>Q1', 'B>Q1'])
    expect(liensDuTagSurLaQuestion(e, 'Q1', 'A').map((l) => l.id).sort()).toEqual(['A>Q1', 'B>Q1'])
    expect(liensDuTagSurLaQuestion(e, 'Q3', 'C')).toEqual([])
  })

  it('l’index est mis en cache par état', () => {
    expect(tagsDeLaQuestion(e, 'Q1')).toBe(tagsDeLaQuestion(e, 'Q1'))
  })

  it('doublons de nom (après fusion d’appareils) signalés par groupe', () => {
    const d = etatAvec([tag('tag:sante', 'Santé'), tag('u1', 'santé'), tag('C', 'corps'), tag('u2', 'SANTE', { supprimeLe: J(3) })])
    expect(doublonsDeNom(d).map(ids)).toEqual([['tag:sante', 'u1']])
    expect(doublonsDeNom(e)).toEqual([])
  })
})

describe('souventUtilises (DT6, champ vide)', () => {
  it('du plus porté au moins porté puis par nom, hors tags de la question, au plus `max`, zéros compris', () => {
    const e = etatAvec(
      [tag('A', 'Amour'), tag('B', 'Bien-être'), tag('C', 'Corps'), tag('D', 'Dieu'), tag('S', 'Sommeil', { supprimeLe: J(3) })],
      [lien('C', 'Q1'), lien('C', 'Q2'), lien('B', 'Q2'), lien('D', 'Q3'), lien('S', 'Q1')],
    )
    expect(ids(souventUtilises(e, 'Q4'))).toEqual(['C', 'B', 'D', 'A'])
    expect(ids(souventUtilises(e, 'Q2'))).toEqual(['D', 'A'])
    expect(ids(souventUtilises(e, 'Q4', 2))).toEqual(['C', 'B'])
  })

  it('liens vers des questions supprimées ou absentes (ex. après « Tout remplacer » format 1) : ne comptent pas', () => {
    const e = etatAvec(
      [tag('A', 'Amour'), tag('B', 'Bien-être')],
      [lien('B', 'Q1'), lien('A', 'Qabsente1'), lien('A', 'Qabsente2'), lien('A', 'Q4')],
    )
    expect(Object.fromEntries(compteurs(e))).toEqual({ A: 0, B: 1 })
    expect(ids(souventUtilises(e, 'Q2'))).toEqual(['B', 'A'])
    expect(tagsDeLaQuestion(e, 'Qabsente1')).toEqual([])
  })
})

describe('doublons de nom déjà sur la question (après fusion d’appareils)', () => {
  // « Santé » (tag:sante) est sur Q1 ; « santé » (u1) en est un doublon de même clé.
  const e = etatAvec([tag('tag:sante', 'Santé'), tag('u1', 'santé'), tag('sm', 'Santé mentale')], [lien('tag:sante', 'Q1'), lien('u1', 'Q2')])

  it('ni dans « Souvent utilisés », ni dans les suggestions', () => {
    expect(ids(souventUtilises(e, 'Q1'))).toEqual(['sm'])
    expect(ids(suggestions('sant', 'Q1', e).tags)).toEqual(['sm'])
    expect(ids(suggestions('santé', 'Q1', e).tags)).toEqual(['sm'])
  })

  it('une autre question sans ce nom les voit toujours tous les deux', () => {
    expect(ids(suggestions('santé', 'Q3', e).tags)).toEqual(['tag:sante', 'u1', 'sm'])
  })
})

describe('idPourNouveauTag', () => {
  it('tag:<cle> s’il est libre, sinon un id neuf (jamais de résurrection d’un tag supprimé)', () => {
    const e = etatAvec([tag('tag:sante', 'Santé', { supprimeLe: J(3) })])
    expect(idPourNouveauTag('corps', e, () => 'neuf')).toBe('tag:corps')
    expect(idPourNouveauTag('sante', e, () => 'neuf')).toBe('neuf')
  })
})

describe('suggestions (CA-62, CA-63)', () => {
  const e = etatAvec(
    [
      tag('s', 'Santé'),
      tag('sm', 'Santé mentale'),
      tag('ps', 'Psy et santé'),
      tag('em', 'émotions'),
      tag('ch', 'chats'),
      tag('tr', 'travail'),
      tag('vx', 'vieux', { fusionneDans: 'tr' }),
      tag('del', 'santé du corps', { supprimeLe: J(3) }),
    ],
    [lien('tr', 'Q2')],
  )

  it('« sante », « Santé », « SANTÉ », «  santé  » : l’existant en premier, pas de « Créer »', () => {
    for (const t of ['sante', 'Santé', 'SANTÉ', '  santé  ']) {
      const s = suggestions(t, 'Q1', e)
      expect(ids(s.tags)).toEqual(['s', 'sm', 'ps'])
      expect(s.creer).toBeNull()
    }
  })

  it('ordre : exact, commence par, contient, approchants ; tags supprimés et fusionnés jamais proposés', () => {
    expect(ids(suggestions('san', 'Q1', e).tags)).toEqual(['s', 'sm', 'ps'])
    expect(ids(suggestions('vieux', 'Q1', e).tags)).toEqual([])
  })

  it('approchants : pluriel en s/x, une faute au-delà de 4 lettres', () => {
    expect(ids(suggestions('chat', 'Q1', e).tags)).toEqual(['ch']) // commence par
    expect(ids(suggestions('emotion', 'Q1', e).tags)).toEqual(['em'])
    expect(ids(suggestions('emotoins', 'Q1', e).tags)).toEqual([]) // deux fautes
    expect(ids(suggestions('emotiins', 'Q1', e).tags)).toEqual(['em']) // une faute
    expect(ids(suggestions('travial', 'Q1', e).tags)).toEqual([])
    expect(ids(suggestions('travil', 'Q1', e).tags)).toEqual(['tr']) // une lettre manquante
    expect(ids(suggestions('sanze', 'Q1', e).tags)).toEqual(['s']) // 5 lettres, une faute
    expect(ids(suggestions('chut', 'Q1', e).tags)).toEqual([]) // 4 lettres : pas de faute tolérée
  })

  it('les tags déjà sur la question ne sont pas proposés, mais empêchent quand même « Créer » du même nom', () => {
    const s = suggestions('Travail', 'Q2', e)
    expect(s.tags).toEqual([])
    expect(s.creer).toBeNull()
  })

  it('« Créer » : nom nettoyé, seulement sans équivalent ; rien pour un texte vide ou trop long', () => {
    expect(suggestions('  #Sommeil ', 'Q1', e)).toEqual({ tags: [], creer: 'Sommeil' })
    expect(suggestions('Santé du corps', 'Q1', e).creer).toBe('Santé du corps') // l'équivalent est supprimé
    expect(suggestions('', 'Q1', e)).toEqual({ tags: [], creer: null })
    expect(suggestions(' # , ', 'Q1', e)).toEqual({ tags: [], creer: null })
    expect(suggestions('x'.repeat(41), 'Q1', e).creer).toBeNull()
  })

  it('aUneLettrePres', () => {
    expect(aUneLettrePres('abc', 'abc')).toBe(true)
    expect(aUneLettrePres('abc', 'abd')).toBe(true)
    expect(aUneLettrePres('abc', 'ab')).toBe(true)
    expect(aUneLettrePres('ab', 'xab')).toBe(true)
    expect(aUneLettrePres('abc', 'acb')).toBe(false)
    expect(aUneLettrePres('abc', 'a')).toBe(false)
  })

  it('300 tags : une suggestion se calcule vite (< 100 ms)', () => {
    const beaucoup = etatAvec(Array.from({ length: 300 }, (_, i) => tag(`t${i}`, `thème numéro ${i} ${'é'.repeat(i % 7)}`)))
    tagsActifs(beaucoup)
    const t0 = performance.now()
    for (const t of ['t', 'th', 'the', 'them', 'theme', 'theme n', 'theme numero 12']) suggestions(t, 'Q1', beaucoup)
    expect((performance.now() - t0) / 7).toBeLessThan(100)
  })
})
