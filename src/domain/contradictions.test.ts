import { describe, expect, it } from 'vitest'
import { JSNP, type Contradiction } from '../db/types'
import { J, graphe } from '../test/graphe'
import {
  ecarterReponse,
  enregistrerClassement,
  marquerContradiction,
  modifierReponse,
  rangerAussiSous,
  retablirReponse,
  retirerContradiction,
  suppressionQuestion,
  suppressionReponse,
  type Contexte,
} from './actions'
import {
  contradictionsActives,
  enContradiction,
  INTRO_ENTREE,
  INTRO_LIEN,
  INTRO_N1,
  liensDe,
  mettreEnTete,
  nouvelles,
  nouvellesApres,
  presenter,
  texteBandeau,
} from './contradictions'
import { appliquer, construireEtat, type Etat } from './etat'
import { idContradiction } from './ids'
import { texteReponse } from './reponses'

let n = 0
const ctx: Contexte = { maintenant: () => J(10), nouvelId: () => `id-${++n}` }

const lien = (a: string, b: string, extra: Partial<Contradiction> = {}): Contradiction => ({
  id: idContradiction(a, b),
  a: a < b ? a : b,
  b: a < b ? b : a,
  creeLe: J(3),
  modifieLe: J(3),
  ...extra,
})

/** Ajoute des liens « contredit » à un état. */
const avecLiens = (etat: Etat, ...liens: Contradiction[]): Etat =>
  appliquer(
    liens.map((fiche) => ({ table: 'contradictions' as const, fiche })),
    etat,
  )

/**
 * Q1 (a1 n°1, a2) et Q2 (b1 n°1, b2) en grandes questions ; a2 a une sous-question S (s1 n°1) ;
 * Q3 (c1 n°1) n'est rangée que sous b2 (branche non retenue). Fil vert : a1, b1.
 */
const base = () =>
  graphe({
    racines: ['Q1', 'Q2'],
    reponses: { Q1: ['a1', 'a2'], Q2: ['b1', 'b2'], S: ['s1'], Q3: ['c1'] },
    sous: { a2: ['S'], b2: ['Q3'] },
  })

describe('contradictions actives (SPEC §4)', () => {
  it('active seulement si les deux réponses sont dans le fil vert ; symétrique', () => {
    const e = avecLiens(base(), lien('a1', 'b1'), lien('a2', 'b1'))
    expect(contradictionsActives(e).map((c) => c.id)).toEqual([idContradiction('a1', 'b1')])
    expect(enContradiction(e, 'a1')).toBe(true)
    expect(enContradiction(e, 'b1')).toBe(true)
    expect(enContradiction(e, 'a2')).toBe(false)
    // Le lien se voit des deux côtés (CA-36), actif ou « hors fil vert » (CA-39).
    expect(liensDe(e, 'b1')).toEqual([
      expect.objectContaining({ autre: 'a1', active: true }),
      expect.objectContaining({ autre: 'a2', active: false }),
    ])
    expect(liensDe(e, 'a2')).toEqual([expect.objectContaining({ autre: 'b1', active: false })])
    expect(liensDe(e, 'a1')).toEqual([expect.objectContaining({ autre: 'b1', active: true })])
  })

  it('réponse modifiée : le lien reste, avec le texte courant', () => {
    const e0 = avecLiens(base(), lien('a1', 'b1'))
    const e = appliquer(modifierReponse(e0, 'a1', { texte: 'Nouveau texte', pourquoi: '' }, ctx), e0)
    expect(contradictionsActives(e)).toHaveLength(1)
    expect(texteReponse(e, liensDe(e, 'b1')[0].autre)).toBe('Nouveau texte')
  })

  it('réponse écartée : le lien reste, inactif (« hors fil vert »), et redevient actif si elle revient en n°1', () => {
    const e0 = avecLiens(base(), lien('a1', 'b1'))
    const ecartee = appliquer(ecarterReponse(e0, 'a1', ctx), e0)
    expect(contradictionsActives(ecartee)).toEqual([])
    expect(liensDe(ecartee, 'b1')).toEqual([expect.objectContaining({ autre: 'a1', active: false })])
    expect(liensDe(ecartee, 'a1')).toEqual([expect.objectContaining({ autre: 'b1', active: false })])
    const retablie = appliquer(retablirReponse(ecartee, 'a1', ctx), ecartee)
    const enTete = appliquer(enregistrerClassement(retablie, 'Q1', { ordre: ['a1', 'a2', JSNP], ecartees: [] }, '', ctx), retablie)
    expect(contradictionsActives(enTete)).toHaveLength(1)
  })

  it('réponse ou question supprimée : rien n’est écrit sur le lien, mais il n’est plus affiché ni compté', () => {
    const e0 = avecLiens(base(), lien('a1', 'b1'), lien('a2', 'b1'))
    const sansA1 = suppressionReponse(e0, 'a1', ctx).ecritures
    expect(sansA1.some((w) => w.table === 'contradictions')).toBe(false)
    const e = appliquer(sansA1, e0)
    // a1 supprimée : a2 devient n°1, son lien avec b1 devient actif.
    expect(liensDe(e, 'b1').map((l) => l.autre)).toEqual(['a2'])
    expect(contradictionsActives(e).map((c) => c.id)).toEqual([idContradiction('a2', 'b1')])
    expect(e.contradictions.get(idContradiction('a1', 'b1'))?.supprimeLe).toBeUndefined()
    const sansQ2 = appliquer(suppressionQuestion(e, 'Q2', ctx).ecritures, e)
    expect(liensDe(sansQ2, 'a2')).toEqual([])
    expect(contradictionsActives(sansQ2)).toEqual([])
  })

  it('liens retirés, orphelins (réponse inconnue) ou d’une réponse avec elle-même : ignorés', () => {
    const e = avecLiens(base(), lien('a1', 'b1', { supprimeLe: J(4), modifieLe: J(4) }), lien('a1', 'inconnue'), { ...lien('a1', 'a1') })
    expect(contradictionsActives(e)).toEqual([])
    expect(liensDe(e, 'a1')).toEqual([])
  })
})

describe('nouvelles(avant, après) : simulation avant écriture (CA-37)', () => {
  it('classement : la réponse mise en n°1 contredit une n°1 du fil vert', () => {
    const e = avecLiens(base(), lien('a2', 'b1'))
    const ecritures = enregistrerClassement(e, 'Q1', { ordre: ['a2', 'a1', JSNP], ecartees: [] }, '', ctx)
    const apres = appliquer(ecritures, e)
    expect(nouvellesApres(e, ecritures).map((c) => c.id)).toEqual([idContradiction('a2', 'b1')])
    expect(presenter(e, apres, nouvelles(e, apres)[0], { type: 'changement', questionId: 'Q1' })).toEqual({
      a: 'a2',
      b: 'b1',
      intro: INTRO_N1,
    })
  })

  it('classement : une sous-question entre dans le fil vert avec sa n°1 (pas « mise en n°1 » par moi)', () => {
    const e = avecLiens(base(), lien('s1', 'b1'))
    const ecritures = enregistrerClassement(e, 'Q1', { ordre: ['a2', 'a1', JSNP], ecartees: [] }, '', ctx)
    const apres = appliquer(ecritures, e)
    const [c] = nouvelles(e, apres)
    expect(c.id).toBe(idContradiction('b1', 's1'))
    expect(presenter(e, apres, c, { type: 'changement', questionId: 'Q1' })).toEqual({ a: 's1', b: 'b1', intro: INTRO_ENTREE })
  })

  it('écarter (ou supprimer) la n°1 fait monter la suivante : nouvelle contradiction détectée', () => {
    const e = avecLiens(base(), lien('a2', 'b1'))
    expect(nouvellesApres(e, ecarterReponse(e, 'a1', ctx))).toHaveLength(1)
    expect(nouvellesApres(e, suppressionReponse(e, 'a1', ctx).ecritures)).toHaveLength(1)
  })

  it('rattachement : une question rangée sous une n°1 du fil vert y fait entrer sa n°1', () => {
    const e = avecLiens(base(), lien('c1', 'a1'))
    expect(contradictionsActives(e)).toEqual([])
    const ecritures = rangerAussiSous(e, 'Q3', 'a1', ctx)
    const apres = appliquer(ecritures, e)
    const [c] = nouvelles(e, apres)
    expect(c.id).toBe(idContradiction('a1', 'c1'))
    expect(presenter(e, apres, c, { type: 'changement' })).toEqual({ a: 'c1', b: 'a1', intro: INTRO_ENTREE })
  })

  it('lien « contredit » entre deux n°1 du fil vert : la réponse sur laquelle on l’a marqué vient en premier', () => {
    const e = base()
    const ecritures = marquerContradiction(e, 'b1', 'a1', ctx)
    const apres = appliquer(ecritures, e)
    const [c] = nouvelles(e, apres)
    expect(presenter(e, apres, c, { type: 'lien', reponseId: 'b1' })).toEqual({ a: 'b1', b: 'a1', intro: INTRO_LIEN })
  })

  it('rien de nouveau : contradiction déjà active, lien hors fil vert, ou changement sans effet', () => {
    const e = avecLiens(base(), lien('a1', 'b1'))
    expect(nouvellesApres(e, marquerContradiction(e, 'a2', 'b2', ctx))).toEqual([])
    expect(nouvellesApres(e, enregistrerClassement(e, 'Q2', { ordre: ['b1', JSNP, 'b2'], ecartees: [] }, '', ctx))).toEqual([])
    expect(nouvellesApres(e, [])).toEqual([])
  })

  it('un lien retiré puis remarqué entre deux n°1 compte comme nouveau', () => {
    const e = avecLiens(base(), lien('a1', 'b1', { supprimeLe: J(4), modifieLe: J(4) }))
    expect(nouvellesApres(e, marquerContradiction(e, 'a1', 'b1', ctx))).toHaveLength(1)
  })
})

describe('marquer / retirer (CA-36, CA-38)', () => {
  it('un seul lien, id déterministe trié, a < b, quel que soit le côté', () => {
    const e = base()
    const [w] = marquerContradiction(e, 'b1', 'a1', ctx)
    expect(w).toEqual({
      table: 'contradictions',
      fiche: { id: 'a1~b1', a: 'a1', b: 'b1', via: 'saisie', creeLe: J(10), modifieLe: J(10) },
    })
    expect(marquerContradiction(e, 'a1', 'b1', ctx)[0].fiche.id).toBe('a1~b1')
  })

  it('refus : avec elle-même, déjà marquées, réponse supprimée', () => {
    const e = avecLiens(base(), lien('a1', 'b1'))
    expect(() => marquerContradiction(e, 'a1', 'a1', ctx)).toThrow('elle-même')
    expect(() => marquerContradiction(e, 'b1', 'a1', ctx)).toThrow('déjà marquées')
    const sansB2 = appliquer(suppressionReponse(e, 'b2', ctx).ecritures, e)
    expect(() => marquerContradiction(sansB2, 'a1', 'b2', ctx)).toThrow("n'existe plus")
  })

  it('retirer : suppression logique datée ; remarquer reprend la même fiche, sans `supprimeLe`', () => {
    const e = avecLiens(base(), lien('a1', 'b1'))
    const retrait = retirerContradiction(e, 'a1~b1', ctx)
    expect(retrait[0].fiche).toMatchObject({ id: 'a1~b1', supprimeLe: J(10), modifieLe: J(10) })
    const retire = appliquer(retrait, e)
    expect(contradictionsActives(retire)).toEqual([])
    expect(() => retirerContradiction(retire, 'a1~b1', ctx)).toThrow("n'existe plus")
    // Horloge qui recule : la nouvelle version reste plus récente (gagne la fusion).
    const avant: Contexte = { maintenant: () => J(5), nouvelId: ctx.nouvelId }
    const [re] = marquerContradiction(retire, 'b1', 'a1', avant)
    expect(re.fiche).not.toHaveProperty('supprimeLe')
    expect(Date.parse((re.fiche as Contradiction).modifieLe)).toBeGreaterThan(Date.parse(J(10)))
    expect(contradictionsActives(appliquer([re], retire))).toHaveLength(1)
  })
})

describe('affichage', () => {
  it('texte du bandeau', () => {
    expect(texteBandeau(1)).toBe('1 contradiction à trancher')
    expect(texteBandeau(3)).toBe('3 contradictions à trancher')
  })

  it('ordre stable des contradictions actives : date du lien, puis id', () => {
    const e = construireEtat()
    expect(contradictionsActives(e)).toEqual([])
    const g = avecLiens(
      graphe({ racines: ['Q1', 'Q2', 'Q3'], reponses: { Q1: ['x'], Q2: ['y'], Q3: ['z'] }, sous: {} }),
      lien('y', 'z', { creeLe: J(2) }),
      lien('x', 'z', { creeLe: J(5) }),
      lien('x', 'y', { creeLe: J(2) }),
    )
    expect(contradictionsActives(g).map((c) => c.id)).toEqual(['x~y', 'y~z', 'x~z'])
  })
})

describe('mettreEnTete : paire présentée en premier par l’alerte', () => {
  const c = (a: string, b: string): Contradiction => ({ id: idContradiction(a, b), a, b, creeLe: J(1), modifieLe: J(1) })
  const n = [c('a', 'c'), c('a', 'd'), c('b', 'd')]
  const ids = (l: Contradiction[]) => l.map((x) => x.id)

  it('lien désigné par son id : en tête, même si une autre paire partage la même réponse', () => {
    expect(ids(mettreEnTete(n, { type: 'lien', reponseId: 'a', contradictionId: 'a~d' }))).toEqual(['a~d', 'a~c', 'b~d'])
  })
  it('sans id : la première paire de la réponse marquée ; changement : ordre reçu', () => {
    expect(ids(mettreEnTete(n, { type: 'lien', reponseId: 'd' }))).toEqual(['a~d', 'a~c', 'b~d'])
    expect(ids(mettreEnTete(n, { type: 'changement' }))).toEqual(['a~c', 'a~d', 'b~d'])
    expect(ids(mettreEnTete(n, undefined))).toEqual(['a~c', 'a~d', 'b~d'])
  })
  it('ne modifie pas la liste reçue', () => {
    mettreEnTete(n, { type: 'lien', reponseId: 'b' })
    expect(ids(n)).toEqual(['a~c', 'a~d', 'b~d'])
  })
})
