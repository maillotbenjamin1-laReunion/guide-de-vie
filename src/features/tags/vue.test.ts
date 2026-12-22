import { afterEach, describe, expect, it } from 'vitest'
import type { Tag } from '../../db/types'
import { normaliserTag } from '../../domain/tags'
import { graphe, J } from '../../test/graphe'
import { filtrerTags, filtreDuTag, lireFiltre, nbTags, repartition } from './vue'

const tag = (id: string, nom: string): Tag => ({ id, nom, cle: normaliserTag(nom), creeLe: J(1), modifieLe: J(1) })

afterEach(() => sessionStorage.clear())

describe('repartition (filtres de la vue Tag, CA-67)', () => {
  it('répondue / « je ne sais pas » (« ? » en tête ou tout écarté) / pas répondue, ordre conservé', () => {
    const etat = graphe({
      racines: ['a', 'b', 'c', 'd', 'e'],
      reponses: { a: ['ra'], b: ['rb'], c: ['rc'] },
      sous: {},
      classements: { b: { ordre: ['?', 'rb'] }, c: { ordre: ['?'], ecartees: ['rc'] } },
    })
    const qs = ['e', 'd', 'c', 'b', 'a'].map((id) => etat.questions.get(id)!)
    const r = repartition(etat, qs)
    expect(r.toutes.map((q) => q.id)).toEqual(['e', 'd', 'c', 'b', 'a'])
    expect(r.pas_repondues.map((q) => q.id)).toEqual(['e', 'd'])
    expect(r.jsnp.map((q) => q.id)).toEqual(['c', 'b'])
  })

  it('liste vide : trois groupes vides', () => {
    const etat = graphe({ racines: [], reponses: {}, sous: {} })
    expect(repartition(etat, [])).toEqual({ toutes: [], pas_repondues: [], jsnp: [] })
  })
})

describe('lireFiltre et filtre gardé par tag', () => {
  it('valeur inconnue ou vide → « toutes »', () => {
    expect(lireFiltre('')).toBe('toutes')
    expect(lireFiltre('n_importe_quoi')).toBe('toutes')
    expect(lireFiltre('jsnp')).toBe('jsnp')
    expect(lireFiltre('pas_repondues')).toBe('pas_repondues')
  })

  it('un filtre par tag, en sessionStorage', () => {
    filtreDuTag('tag:sante').ecrire('jsnp')
    expect(filtreDuTag('tag:sante').lire()).toBe('jsnp')
    expect(filtreDuTag('tag:couple').lire()).toBe('')
  })
})

describe('filtrerTags (écran Tags, DT8)', () => {
  const tags = [tag('t1', 'Santé'), tag('t2', 'Santé mentale'), tag('t3', 'Couple'), tag('t4', 'Émotions')]
  it('casse, accents et espaces ignorés ; contient, pas seulement commence par', () => {
    expect(filtrerTags(tags, '  SANTE ').map((t) => t.id)).toEqual(['t1', 't2'])
    expect(filtrerTags(tags, 'mentale').map((t) => t.id)).toEqual(['t2'])
    expect(filtrerTags(tags, 'emo').map((t) => t.id)).toEqual(['t4'])
    expect(filtrerTags(tags, 'xyz')).toEqual([])
  })
  it('texte vide → tous les tags (même tableau)', () => {
    expect(filtrerTags(tags, '   ')).toBe(tags)
  })
  it('nbTags', () => {
    expect(nbTags(1)).toBe('1 tag')
    expect(nbTags(5)).toBe('5 tags')
  })
})
