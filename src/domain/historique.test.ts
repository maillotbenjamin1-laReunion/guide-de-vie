import { describe, expect, it } from 'vitest'
import { JSNP } from '../db/types'
import { ajouterReponse, enregistrerClassement, modifierReponse, retablirReponse, type Contexte } from './actions'
import { appliquer, construireEtat, type Ecritures, type Etat } from './etat'
import { etapesClassement, historiqueQuestion, historiqueReponse, libelleRang, texteA } from './historique'
import { fichesSeed } from './seed'

const J = (jour: number, heure = 10) => `2026-12-${String(jour).padStart(2, '0')}T${String(heure).padStart(2, '0')}:00:00.000Z`
const Q = 'seed-vie'

/** Horloge fixe ; ids préfixés (le premier id peut être imposé : id de la réponse créée). */
function ctx(maintenant: string, prefixe: string, premier?: string): Contexte {
  let n = 0
  return { maintenant: () => maintenant, nouvelId: () => (n++ === 0 && premier ? premier : `${prefixe}-${n}`) }
}
const faire = (etat: Etat, e: Ecritures): Etat => appliquer(e, etat)

/**
 * Scénario complet :
 * J2 « A » ajoutée en n°1 · J3 « B » ajoutée en dernier · J4 réordonné B, A, ? (« Lu un article »)
 * J5 B modifiée · J6 A écartée · J7 A rétablie · J8 « Je ne sais pas encore » en tête.
 */
function scenario(): Etat {
  let e = construireEtat(fichesSeed())
  e = faire(e, ajouterReponse(e, Q, { texte: 'A', enN1: true }, ctx(J(2), 'a', 'a')))
  e = faire(e, ajouterReponse(e, Q, { texte: 'B', enN1: false }, ctx(J(3), 'b', 'b')))
  e = faire(e, enregistrerClassement(e, Q, { ordre: ['b', 'a', JSNP], ecartees: [] }, 'Lu un article', ctx(J(4), 'c4')))
  e = faire(e, modifierReponse(e, 'b', { texte: 'B2', pourquoi: '' }, ctx(J(5), 'm5')))
  e = faire(e, enregistrerClassement(e, Q, { ordre: ['b', JSNP], ecartees: ['a'] }, '', ctx(J(6), 'c6')))
  e = faire(e, retablirReponse(e, 'a', ctx(J(7), 'c7')))
  e = faire(e, enregistrerClassement(e, Q, { ordre: [JSNP, 'b', 'a'], ecartees: [] }, '', ctx(J(8), 'c8')))
  return e
}

describe('historiqueQuestion (CA-30, partie étape 5)', () => {
  it('question sans changement : historique vide', () => {
    expect(historiqueQuestion(construireEtat(fichesSeed()), Q)).toEqual([])
  })

  it('du plus récent au plus ancien ; « ajoutée en n°1 » ne fait qu’une entrée', () => {
    const h = historiqueQuestion(scenario(), Q)
    expect(h.map((x) => [x.type, x.date])).toEqual([
      ['classement', J(8)],
      ['classement', J(7)],
      ['classement', J(6)],
      ['modifiee', J(5)],
      ['classement', J(4)],
      ['ajoutee', J(3)],
      ['ajoutee', J(2)],
    ])
    expect(h[6]).toMatchObject({ type: 'ajoutee', reponseId: 'a', texte: 'A', enN1: true, via: 'saisie' })
    expect(h[5]).toMatchObject({ type: 'ajoutee', reponseId: 'b', texte: 'B', enN1: false })
  })

  it('classement : avant → après avec les textes de l’époque, et la raison', () => {
    const h = historiqueQuestion(scenario(), Q)
    expect(h[4]).toEqual({
      type: 'classement',
      date: J(4),
      avant: [
        { id: 'a', texte: 'A' },
        { id: JSNP, texte: '' },
        { id: 'b', texte: 'B' },
      ],
      apres: [
        { id: 'b', texte: 'B' }, // texte d'avant la modification du J5
        { id: 'a', texte: 'A' },
        { id: JSNP, texte: '' },
      ],
      ordreChange: true,
      ecartees: [],
      retablies: [],
      raison: 'Lu un article',
    })
  })

  it('écartée puis rétablie : entrées distinctes, sans faux « classement changé »', () => {
    const h = historiqueQuestion(scenario(), Q)
    expect(h[2]).toMatchObject({ type: 'classement', ordreChange: false, ecartees: [{ id: 'a', texte: 'A' }], retablies: [] })
    expect(h[1]).toMatchObject({ type: 'classement', ordreChange: false, ecartees: [], retablies: [{ id: 'a', texte: 'A' }] })
    expect(h[0]).toMatchObject({ type: 'classement', ordreChange: true })
    expect(h[0]).toMatchObject({ apres: [{ id: JSNP }, { id: 'b', texte: 'B2' }, { id: 'a' }] })
  })

  it('modification : ancien texte intact', () => {
    expect(historiqueQuestion(scenario(), Q)[3]).toMatchObject({ type: 'modifiee', reponseId: 'b', texte: 'B2', ancienTexte: 'B', texteChange: true })
  })

  it('un classement identique au précédent (fusion) n’apparaît pas, sauf s’il porte une raison', () => {
    let e = scenario()
    const v = { questionId: Q, ordre: [JSNP, 'b', 'a'], ecartees: [] }
    e = faire(e, [{ table: 'classementVersions', fiche: { id: 'doublon', ...v, creeLe: J(9) } }])
    expect(historiqueQuestion(e, Q)).toHaveLength(7)
    e = faire(e, [{ table: 'classementVersions', fiche: { id: 'avec-raison', ...v, raison: 'Confirmé', creeLe: J(10) } }])
    expect(historiqueQuestion(e, Q)[0]).toMatchObject({ type: 'classement', ordreChange: false, raison: 'Confirmé' })
  })

  it('n’affiche que les réponses de la question', () => {
    let e = scenario()
    e = faire(e, ajouterReponse(e, 'seed-mort', { texte: 'Ailleurs', enN1: true }, ctx(J(9), 'x', 'x')))
    expect(historiqueQuestion(e, Q)).toHaveLength(7)
    expect(historiqueQuestion(e, 'seed-mort')).toHaveLength(1)
  })

  it('après fusion de deux classements concurrents : les deux apparaissent, dans l’ordre chronologique', () => {
    let e = scenario()
    e = faire(e, [
      { table: 'classementVersions', fiche: { id: 'pc', questionId: Q, ordre: ['a', 'b', JSNP], ecartees: [], creeLe: J(9) } },
      { table: 'classementVersions', fiche: { id: 'tel', questionId: Q, ordre: ['b', JSNP], ecartees: ['a'], raison: 'Tel', creeLe: J(9, 11) } },
    ])
    const h = historiqueQuestion(e, Q)
    expect(h[0]).toMatchObject({ date: J(9, 11), raison: 'Tel', ecartees: [{ id: 'a' }] })
    expect(h[1]).toMatchObject({ date: J(9), ordreChange: true, apres: [{ id: 'a' }, { id: 'b' }, { id: JSNP }] })
  })
})

describe('etapesClassement', () => {
  it('une réponse ajoutée sans classement apparaît dans « avant » du classement suivant (en dernier)', () => {
    const etapes = etapesClassement(scenario(), Q)
    expect(etapes[0]).toMatchObject({ ajoutEnN1: 'a', avant: { ordre: [JSNP] }, apres: { ordre: ['a', JSNP] } })
    expect(etapes[1].avant.ordre).toEqual(['a', JSNP, 'b'])
  })
})

describe('texteA', () => {
  it('texte de la version en vigueur à cette date', () => {
    const e = scenario()
    expect(texteA(e, 'b', Date.parse(J(4)))).toBe('B')
    expect(texteA(e, 'b', Date.parse(J(5)))).toBe('B2')
    expect(texteA(e, 'inconnue', Date.parse(J(5)))).toBe('')
  })
})

describe('historiqueReponse (CA-23, CA-24)', () => {
  it('réponse A : ajoutée en n°1, passée n°2, écartée, rétablie', () => {
    const h = historiqueReponse(scenario(), 'a')
    expect(h).toEqual([
      { type: 'retablie', date: J(7) },
      { type: 'ecartee', date: J(6) },
      { type: 'rang', date: J(4), avant: { rang: 1, enTete: true }, apres: { rang: 2, enTete: false }, raison: 'Lu un article' },
      expect.objectContaining({ type: 'ajoutee', date: J(2), enN1: true }),
    ])
  })

  it('réponse B : passée de n°2 à n°1, modifiée, puis « Je ne sais pas encore » passe devant', () => {
    const h = historiqueReponse(scenario(), 'b')
    expect(h.map((x) => x.type)).toEqual(['rang', 'modifiee', 'rang', 'ajoutee'])
    expect(h[0]).toMatchObject({ avant: { rang: 1, enTete: true }, apres: { rang: 1, enTete: false } })
    expect(h[2]).toMatchObject({ avant: { rang: 2, enTete: false }, apres: { rang: 1, enTete: true } })
  })

  it('une autre réponse ajoutée en n°1 fait passer l’ancienne n°1 en n°2', () => {
    let e = construireEtat(fichesSeed())
    e = faire(e, ajouterReponse(e, Q, { texte: 'A', enN1: true }, ctx(J(2), 'a', 'a')))
    e = faire(e, ajouterReponse(e, Q, { texte: 'N', enN1: true }, ctx(J(3), 'n', 'n')))
    expect(historiqueReponse(e, 'a')[0]).toMatchObject({ type: 'rang', date: J(3), avant: { rang: 1 }, apres: { rang: 2 } })
    expect(historiqueReponse(e, 'n')).toEqual([expect.objectContaining({ type: 'ajoutee', enN1: true })])
    expect(historiqueQuestion(e, Q).map((x) => x.type)).toEqual(['ajoutee', 'ajoutee'])
  })

  it('réponse inconnue : vide', () => {
    expect(historiqueReponse(scenario(), 'nope')).toEqual([])
  })
})

describe('libelleRang', () => {
  it('libellés', () => {
    expect(libelleRang({ rang: 3, enTete: false }, { rang: 1, enTete: true })).toBe('passée de n°3 à n°1')
    expect(libelleRang({ rang: 1, enTete: false }, { rang: 1, enTete: true })).toBe('passée devant « Je ne sais pas encore » : ta n°1')
    expect(libelleRang({ rang: 1, enTete: true }, { rang: 1, enTete: false })).toBe('« Je ne sais pas encore » passe devant')
    expect(libelleRang({ rang: 1, enTete: true }, { rang: 2, enTete: false })).toBe('passée de n°1 à n°2')
    expect(libelleRang({ rang: 2, enTete: false }, { rang: 3, enTete: false })).toBe('passée de n°2 à n°3')
  })
})
