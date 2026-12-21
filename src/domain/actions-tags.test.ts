/** Actions sur les tags (fonctionnalité 3) : ajouter, retirer, renommer, fusionner, supprimer. */
import { describe, expect, it } from 'vitest'
import type { QuestionTag, Tag } from '../db/types'
import { J, graphe } from '../test/graphe'
import {
  ajouterTag,
  ErreurAction,
  ErreurNomTag,
  fusionnerTags,
  renommerTag,
  retirerTag,
  supprimerTag,
  type Contexte,
} from './actions'
import { classementEffectif } from './classement'
import { appliquer, type Ecritures, type Etat } from './etat'
import { arbreFilVert } from './filVert'
import { evenementsDuLien } from './liens'
import { questionsDuTag, tagsActifs, tagsDeLaQuestion } from './tags'

let compteurIds = 0
const horloge = (jour: number, heure = 10): Contexte => ({ maintenant: () => J(jour, heure), nouvelId: () => `id-${++compteurIds}` })

const neuf = () => graphe({ racines: ['Q1', 'Q2', 'Q3'], reponses: { Q1: ['r1', 'r2'] }, sous: {} })
const faire = (e: Etat, ecritures: Ecritures) => appliquer(ecritures, e)
const noms = (e: Etat, q: string) => tagsDeLaQuestion(e, q).map((t) => t.nom)
const tagDe = (e: Etat, id: string) => e.tags.get(id) as Tag
const lienDe = (e: Etat, id: string) => e.questionTags.get(id) as QuestionTag

describe('ajouterTag', () => {
  it('crée le tag (id tag:<cle>, nom tel que saisi, nettoyé) et le lien dans les mêmes écritures', () => {
    const w = ajouterTag(neuf(), 'Q1', { nom: '  #Santé ' }, horloge(5))
    expect(w).toEqual([
      { table: 'tags', fiche: { id: 'tag:sante', nom: 'Santé', cle: 'sante', creeLe: J(5), modifieLe: J(5) } },
      { table: 'questionTags', fiche: { id: 'tag:sante>Q1', tagId: 'tag:sante', questionId: 'Q1', creeLe: J(5), modifieLe: J(5) } },
    ])
  })

  it('un nom équivalent réutilise le tag existant : jamais de doublon (CA-62)', () => {
    let e = faire(neuf(), ajouterTag(neuf(), 'Q1', { nom: 'Santé' }, horloge(5)))
    const w = ajouterTag(e, 'Q2', { nom: '  SANTE ' }, horloge(6))
    expect(w).toEqual([{ table: 'questionTags', fiche: expect.objectContaining({ id: 'tag:sante>Q2', tagId: 'tag:sante' }) }])
    e = faire(e, w)
    expect(e.tags.size).toBe(1)
    expect(questionsDuTag(e, 'tag:sante').map((q) => q.id)).toEqual(['Q1', 'Q2'])
  })

  it('par id (suggestion touchée) ; un tag fusionné est remplacé par son tag effectif', () => {
    let e = faire(neuf(), ajouterTag(neuf(), 'Q1', { nom: 'émotion' }, horloge(5)))
    e = faire(e, ajouterTag(e, 'Q1', { nom: 'émotions' }, horloge(5, 11)))
    e = faire(e, fusionnerTags(e, 'tag:emotion', 'tag:emotions', horloge(6)))
    const w = ajouterTag(e, 'Q2', { tagId: 'tag:emotion' }, horloge(7))
    expect(w).toEqual([{ table: 'questionTags', fiche: expect.objectContaining({ id: 'tag:emotions>Q2' }) }])
  })

  it('déjà sur la question (même via un tag fusionné dans lui) : rien n’est écrit — double tap (CA-65)', () => {
    let e = faire(neuf(), ajouterTag(neuf(), 'Q1', { nom: 'Santé' }, horloge(5)))
    expect(ajouterTag(e, 'Q1', { nom: 'santé' }, horloge(6))).toEqual([])
    expect(ajouterTag(e, 'Q1', { tagId: 'tag:sante' }, horloge(6))).toEqual([])
    e = faire(e, ajouterTag(e, 'Q2', { nom: 'Corps' }, horloge(6)))
    e = faire(e, ajouterTag(e, 'Q1', { tagId: 'tag:corps' }, horloge(6, 11)))
    e = faire(e, fusionnerTags(e, 'tag:sante', 'tag:corps', horloge(7)))
    expect(ajouterTag(e, 'Q1', { tagId: 'tag:corps' }, horloge(8))).toEqual([])
    expect(noms(e, 'Q1')).toEqual(['Corps'])
  })

  it('un lien retiré puis refait reprend la même fiche, avec le cycle précédent dans evenements', () => {
    let e = faire(neuf(), ajouterTag(neuf(), 'Q1', { nom: 'Santé' }, horloge(5)))
    e = faire(e, retirerTag(e, 'Q1', 'tag:sante', horloge(6)))
    expect(noms(e, 'Q1')).toEqual([])
    const w = ajouterTag(e, 'Q1', { nom: 'Santé' }, horloge(7))
    expect(w).toHaveLength(1)
    e = faire(e, w)
    const l = lienDe(e, 'tag:sante>Q1')
    expect(l.supprimeLe).toBeUndefined()
    expect(l.creeLe).toBe(J(7))
    expect(l.modifieLe).toBe(J(7))
    expect(evenementsDuLien(l)).toEqual([
      { type: 'fait', le: J(5) },
      { type: 'retire', le: J(6) },
      { type: 'fait', le: J(7) },
    ])
    expect(noms(e, 'Q1')).toEqual(['Santé'])
  })

  it('recréer un nom dont le tag a été supprimé : tag NEUF (autre id), vide (CA-71)', () => {
    let e = faire(neuf(), ajouterTag(neuf(), 'Q1', { nom: 'Santé' }, horloge(5)))
    e = faire(e, supprimerTag(e, 'tag:sante', horloge(6)))
    const w = ajouterTag(e, 'Q2', { nom: 'Santé' }, { maintenant: () => J(7), nouvelId: () => 'neuf' })
    expect(w[0]).toEqual({ table: 'tags', fiche: expect.objectContaining({ id: 'neuf', cle: 'sante' }) })
    e = faire(e, w)
    expect(questionsDuTag(e, 'neuf').map((q) => q.id)).toEqual(['Q2'])
    expect(noms(e, 'Q1')).toEqual([])
  })

  it('refus : question supprimée ou absente, tag supprimé, nom vide ou trop long', () => {
    const e = faire(neuf(), ajouterTag(neuf(), 'Q1', { nom: 'Santé' }, horloge(5)))
    expect(() => ajouterTag(e, 'absente', { nom: 'x' }, horloge(6))).toThrow(ErreurAction)
    const sup = faire(e, supprimerTag(e, 'tag:sante', horloge(6)))
    expect(() => ajouterTag(sup, 'Q2', { tagId: 'tag:sante' }, horloge(7))).toThrow("Ce tag n'existe plus.")
    expect(() => ajouterTag(e, 'Q2', { nom: ' # ' }, horloge(7))).toThrow(ErreurNomTag)
    try {
      ajouterTag(e, 'Q2', { nom: 'x'.repeat(41) }, horloge(7))
      expect.unreachable()
    } catch (err) {
      expect((err as ErreurNomTag).motif).toBe('trop-long')
    }
  })

  it('ne touche ni au classement ni au fil vert (écriture directe, sans contrôle)', () => {
    const e = neuf()
    const w = ajouterTag(e, 'Q1', { nom: 'Santé' }, horloge(5))
    expect(new Set(w.map((x) => x.table))).toEqual(new Set(['tags', 'questionTags']))
    const apres = faire(e, w)
    expect(classementEffectif(apres, 'Q1')).toEqual(classementEffectif(e, 'Q1'))
    expect(JSON.stringify(arbreFilVert(apres))).toBe(JSON.stringify(arbreFilVert(e)))
  })
})

describe('retirerTag (CA-64)', () => {
  it('suppression logique du seul lien : le tag reste disponible, même inutilisé', () => {
    let e = faire(neuf(), ajouterTag(neuf(), 'Q1', { nom: 'Santé' }, horloge(5)))
    const w = retirerTag(e, 'Q1', 'tag:sante', horloge(6))
    expect(w).toEqual([{ table: 'questionTags', fiche: expect.objectContaining({ id: 'tag:sante>Q1', supprimeLe: J(6), modifieLe: J(6) }) }])
    e = faire(e, w)
    expect(tagsActifs(e).map((t) => t.id)).toEqual(['tag:sante'])
    expect(e.questionTags.size).toBe(1) // rien d'effacé
  })

  it('après une fusion A → B, retirer B retire aussi le lien A>q', () => {
    let e = faire(neuf(), ajouterTag(neuf(), 'Q1', { nom: 'A' }, horloge(5)))
    e = faire(e, ajouterTag(e, 'Q1', { nom: 'B' }, horloge(5, 11)))
    e = faire(e, fusionnerTags(e, 'tag:a', 'tag:b', horloge(6)))
    const w = retirerTag(e, 'Q1', 'tag:b', horloge(7))
    expect(w.map((x) => x.fiche.id).sort()).toEqual(['tag:a>Q1', 'tag:b>Q1'])
    expect(noms(faire(e, w), 'Q1')).toEqual([])
  })

  it('modifieLe reste strictement croissant si l’horloge a reculé', () => {
    const e = faire(neuf(), ajouterTag(neuf(), 'Q1', { nom: 'Santé' }, horloge(5)))
    const [w] = retirerTag(e, 'Q1', 'tag:sante', horloge(4))
    expect((w.fiche as QuestionTag).modifieLe).toBe('2026-12-05T10:00:00.001Z')
  })

  it('refus si le tag n’est plus sur la question', () => {
    expect(() => retirerTag(neuf(), 'Q1', 'tag:x', horloge(6))).toThrow(ErreurAction)
  })
})

describe('renommerTag (CA-69)', () => {
  const deux = () => {
    let e = faire(neuf(), ajouterTag(neuf(), 'Q1', { nom: 'Santé' }, horloge(5)))
    return faire(e, ajouterTag(e, 'Q2', { nom: 'Corps' }, horloge(5, 11)))
  }

  it('change nom, clé et modifieLe ; l’id ne change pas', () => {
    const e = faire(deux(), renommerTag(deux(), 'tag:sante', ' Santé mentale ', horloge(6)))
    expect(tagDe(e, 'tag:sante')).toMatchObject({ nom: 'Santé mentale', cle: 'sante mentale', modifieLe: J(6) })
    expect(noms(e, 'Q1')).toEqual(['Santé mentale'])
  })

  it('changer seulement la casse est permis ; nom identique : rien n’est écrit', () => {
    expect(renommerTag(deux(), 'tag:sante', 'SANTÉ', horloge(6))).toHaveLength(1)
    expect(renommerTag(deux(), 'tag:sante', ' Santé ', horloge(6))).toEqual([])
  })

  it('nom déjà pris par un autre tag : refus avec ce tag (pour proposer la fusion)', () => {
    try {
      renommerTag(deux(), 'tag:sante', 'corps', horloge(6))
      expect.unreachable()
    } catch (err) {
      expect(err).toBeInstanceOf(ErreurNomTag)
      expect((err as ErreurNomTag).motif).toBe('pris')
      expect((err as ErreurNomTag).tagExistant?.id).toBe('tag:corps')
      expect((err as Error).message).toBe('Un tag « Corps » existe déjà.')
    }
  })

  it('refus : tag supprimé, nom vide', () => {
    const e = faire(deux(), supprimerTag(deux(), 'tag:corps', horloge(6)))
    expect(() => renommerTag(e, 'tag:corps', 'x', horloge(7))).toThrow("Ce tag n'existe plus.")
    expect(() => renommerTag(e, 'tag:sante', '', horloge(7))).toThrow(ErreurNomTag)
    // Le nom d'un tag supprimé est libre.
    expect(renommerTag(e, 'tag:sante', 'Corps', horloge(7))).toHaveLength(1)
  })
})

describe('fusionnerTags (CA-70)', () => {
  it('n’écrit qu’une fiche ; toutes les questions de A portent B, sans doublon', () => {
    let e = faire(neuf(), ajouterTag(neuf(), 'Q1', { nom: 'A' }, horloge(5)))
    e = faire(e, ajouterTag(e, 'Q2', { tagId: 'tag:a' }, horloge(5)))
    e = faire(e, ajouterTag(e, 'Q1', { nom: 'B' }, horloge(5, 11)))
    const w = fusionnerTags(e, 'tag:a', 'tag:b', horloge(6))
    expect(w).toEqual([{ table: 'tags', fiche: expect.objectContaining({ id: 'tag:a', fusionneDans: 'tag:b', modifieLe: J(6) }) }])
    e = faire(e, w)
    expect(questionsDuTag(e, 'tag:b').map((q) => q.id)).toEqual(['Q1', 'Q2'])
    expect(noms(e, 'Q1')).toEqual(['B'])
    expect(tagsActifs(e).map((t) => t.id)).toEqual(['tag:b'])
  })

  it('vers un tag lui-même fusionné : on écrit vers son tag effectif', () => {
    let e = faire(neuf(), ajouterTag(neuf(), 'Q1', { nom: 'A' }, horloge(5)))
    e = faire(e, ajouterTag(e, 'Q1', { nom: 'B' }, horloge(5)))
    e = faire(e, ajouterTag(e, 'Q1', { nom: 'C' }, horloge(5)))
    e = faire(e, fusionnerTags(e, 'tag:b', 'tag:c', horloge(6)))
    expect(fusionnerTags(e, 'tag:a', 'tag:b', horloge(7))[0].fiche).toMatchObject({ fusionneDans: 'tag:c' })
  })

  it('refus : dans lui-même (aussi via une fusion), source ou cible supprimée', () => {
    let e = faire(neuf(), ajouterTag(neuf(), 'Q1', { nom: 'A' }, horloge(5)))
    e = faire(e, ajouterTag(e, 'Q1', { nom: 'B' }, horloge(5)))
    expect(() => fusionnerTags(e, 'tag:a', 'tag:a', horloge(6))).toThrow(ErreurAction)
    const f = faire(e, fusionnerTags(e, 'tag:a', 'tag:b', horloge(6)))
    expect(() => fusionnerTags(f, 'tag:b', 'tag:a', horloge(7))).toThrow(ErreurAction)
    const s = faire(e, supprimerTag(e, 'tag:b', horloge(6)))
    expect(() => fusionnerTags(s, 'tag:a', 'tag:b', horloge(7))).toThrow("Ce tag n'existe plus.")
  })
})

describe('supprimerTag (CA-71)', () => {
  it('suppression logique du tag seul : liens non réécrits mais ignorés, tags fusionnés dans lui invisibles', () => {
    let e = faire(neuf(), ajouterTag(neuf(), 'Q1', { nom: 'A' }, horloge(5)))
    e = faire(e, ajouterTag(e, 'Q2', { nom: 'B' }, horloge(5)))
    e = faire(e, fusionnerTags(e, 'tag:a', 'tag:b', horloge(6)))
    const w = supprimerTag(e, 'tag:b', horloge(7))
    expect(w).toEqual([{ table: 'tags', fiche: expect.objectContaining({ id: 'tag:b', supprimeLe: J(7), modifieLe: J(7) }) }])
    e = faire(e, w)
    expect(tagsActifs(e)).toEqual([])
    expect(noms(e, 'Q1')).toEqual([])
    expect(noms(e, 'Q2')).toEqual([])
    expect([...e.questionTags.values()].every((l) => !l.supprimeLe)).toBe(true)
  })
})
