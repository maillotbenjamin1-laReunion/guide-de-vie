import { describe, expect, it } from 'vitest'
import { JSNP, type ClassementVersion } from '../db/types'
import { ajouterReponse, enregistrerClassement, ErreurAction, retablirReponse, type Contexte } from './actions'
import { classementEffectif, classementsDe, estEcartee, n1, rang } from './classement'
import { appliquer, construireEtat, type Ecritures, type Etat } from './etat'
import { fusionner, donneesDepuisEtat } from './sauvegarde'
import { fichesSeed } from './seed'

const J = (jour: number, heure = 10) => `2026-12-${String(jour).padStart(2, '0')}T${String(heure).padStart(2, '0')}:00:00.000Z`

function ctx(maintenant = J(17), prefixe = 'id'): Contexte {
  let n = 0
  return { maintenant: () => maintenant, nouvelId: () => `${prefixe}-${++n}` }
}
const faire = (etat: Etat, e: Ecritures): Etat => appliquer(e, etat)
const Q = 'seed-vie'

/** Question avec trois réponses a, b, c (dans cet ordre, ajoutées sans classement : « ? » en tête). */
function troisReponses(): Etat {
  let etat = construireEtat(fichesSeed())
  for (const [i, t] of ['a', 'b', 'c'].entries())
    etat = faire(etat, ajouterReponse(etat, Q, { texte: t.toUpperCase(), enN1: false }, { maintenant: () => J(2 + i), nouvelId: (() => { let n = 0; return () => (n++ === 0 ? t : `v${t}`) })() }))
  return etat
}

describe('enregistrerClassement (CA-20, CA-21, CA-22)', () => {
  it('écrit un nouveau classement daté avec la raison ; l’ancien reste (ajout seul)', () => {
    let etat = troisReponses()
    expect(classementEffectif(etat, Q).ordre).toEqual([JSNP, 'a', 'b', 'c'])
    const e = enregistrerClassement(etat, Q, { ordre: ['b', 'a', JSNP, 'c'], ecartees: [] }, '  Lu un article  ', ctx(J(10)))
    expect(e).toEqual([
      {
        table: 'classementVersions',
        fiche: { id: 'id-1', questionId: Q, ordre: ['b', 'a', JSNP, 'c'], ecartees: [], raison: 'Lu un article', creeLe: J(10) },
      },
    ])
    etat = faire(etat, e)
    expect(n1(etat, Q)).toBe('b')
    etat = faire(etat, enregistrerClassement(etat, Q, { ordre: ['c', 'b', 'a', JSNP], ecartees: [] }, '', ctx(J(11), 'x')))
    expect(classementsDe(etat, Q).map((c) => c.id)).toEqual(['id-1', 'x-1'])
    expect(classementsDe(etat, Q)[1]).not.toHaveProperty('raison')
    expect(n1(etat, Q)).toBe('c')
  })

  it('rien n’est écrit si le classement ne change pas', () => {
    const etat = troisReponses()
    expect(enregistrerClassement(etat, Q, classementEffectif(etat, Q), 'raison', ctx())).toEqual([])
  })

  it('« Je ne sais pas encore » en tête : aucune n°1, aucune réponse supprimée (CA-21)', () => {
    let etat = troisReponses()
    etat = faire(etat, enregistrerClassement(etat, Q, { ordre: ['a', 'b', 'c', JSNP], ecartees: [] }, '', ctx(J(10))))
    expect(n1(etat, Q)).toBe('a')
    etat = faire(etat, enregistrerClassement(etat, Q, { ordre: [JSNP, 'a', 'b', 'c'], ecartees: [] }, '', ctx(J(11), 'y')))
    expect(n1(etat, Q)).toBeNull()
    expect([rang(etat, 'a'), rang(etat, 'b'), rang(etat, 'c')]).toEqual([1, 2, 3])
  })

  it('écarter : hors classement, gardée ; les anciennes écartées restent écartées (CA-22)', () => {
    let etat = troisReponses()
    etat = faire(etat, enregistrerClassement(etat, Q, { ordre: ['a', JSNP, 'c'], ecartees: ['b'] }, '', ctx(J(10))))
    expect(classementEffectif(etat, Q)).toEqual({ ordre: ['a', JSNP, 'c'], ecartees: ['b'] })
    expect(estEcartee(etat, 'b')).toBe(true)
    expect(rang(etat, 'b')).toBeNull()
    etat = faire(etat, enregistrerClassement(etat, Q, { ordre: ['c', JSNP], ecartees: ['b', 'a'] }, '', ctx(J(11), 'y')))
    expect(classementEffectif(etat, Q)).toEqual({ ordre: ['c', JSNP], ecartees: ['b', 'a'] })
    expect(etat.reponses.size).toBe(3)
  })

  it('normalise le brouillon : ids inconnus et doublons ignorés, « ? » ajouté, réponse arrivée entre-temps gardée', () => {
    let etat = troisReponses()
    const brouillon = { ordre: ['c', 'inconnu', 'c', 'a'], ecartees: ['zz', 'a'] }
    // Une réponse ajoutée (autre onglet) pendant que la feuille était ouverte.
    etat = faire(etat, ajouterReponse(etat, Q, { texte: 'D', enN1: false }, { maintenant: () => J(9), nouvelId: (() => { let n = 0; return () => (n++ ? 'vd' : 'd') })() }))
    const e = enregistrerClassement(etat, Q, brouillon, '', ctx(J(10)))
    expect(e[0].fiche).toMatchObject({ ordre: ['c', 'a', JSNP, 'b', 'd'], ecartees: [] })
  })

  it('date strictement après le classement précédent, même si l’horloge a reculé', () => {
    let etat = troisReponses()
    etat = faire(etat, enregistrerClassement(etat, Q, { ordre: ['a', JSNP, 'b', 'c'], ecartees: [] }, '', ctx(J(10))))
    const e = enregistrerClassement(etat, Q, { ordre: ['b', 'a', JSNP, 'c'], ecartees: [] }, '', ctx(J(1), 'recul'))
    expect((e[0].fiche as ClassementVersion).creeLe).toBe('2026-12-10T10:00:00.001Z')
    expect(n1(faire(etat, e), Q)).toBe('b')
  })

  it('question supprimée ou inconnue refusée', () => {
    expect(() => enregistrerClassement(troisReponses(), 'nope', { ordre: [JSNP], ecartees: [] }, '', ctx())).toThrow(ErreurAction)
  })
})

describe('retablirReponse (CA-22)', () => {
  it('remet la réponse en dernier du classement, par un nouveau classement daté', () => {
    let etat = troisReponses()
    etat = faire(etat, enregistrerClassement(etat, Q, { ordre: ['c', 'a', JSNP], ecartees: ['b'] }, '', ctx(J(10))))
    const e = retablirReponse(etat, 'b', ctx(J(11), 'r'))
    expect(e).toEqual([
      { table: 'classementVersions', fiche: { id: 'r-1', questionId: Q, ordre: ['c', 'a', JSNP, 'b'], ecartees: [], creeLe: J(11) } },
    ])
    etat = faire(etat, e)
    expect(rang(etat, 'b')).toBe(3)
    expect(estEcartee(etat, 'b')).toBe(false)
  })

  it('refuse une réponse qui n’est pas écartée ou qui n’existe plus', () => {
    const etat = troisReponses()
    expect(() => retablirReponse(etat, 'a', ctx())).toThrow("Cette réponse n'est plus écartée.")
    expect(() => retablirReponse(etat, 'nope', ctx())).toThrow("Cette réponse n'existe plus.")
  })
})

describe('fusion de deux classements concurrents : classement effectif déterministe', () => {
  /**
   * Base commune (exportée sur les deux appareils), puis :
   * - téléphone : écarte « b » ;
   * - ordinateur : réordonne, « b » en tête.
   * On fusionne dans les deux sens : les deux appareils doivent afficher le même classement.
   */
  function scenario(datePhone: string, dateOrdi: string, idPhone = 'tel', idOrdi = 'pc') {
    let base = troisReponses()
    base = faire(base, enregistrerClassement(base, Q, { ordre: ['a', 'b', 'c', JSNP], ecartees: [] }, '', ctx(J(5), 'base')))
    const tel = faire(base, enregistrerClassement(base, Q, { ordre: ['a', 'c', JSNP], ecartees: ['b'] }, 'Plus convaincu', { maintenant: () => datePhone, nouvelId: () => idPhone }))
    const pc = faire(base, enregistrerClassement(base, Q, { ordre: ['b', 'a', 'c', JSNP], ecartees: [] }, '', { maintenant: () => dateOrdi, nouvelId: () => idOrdi }))
    const telPuisPc = faire(tel, fusionner(donneesDepuisEtat(tel), donneesDepuisEtat(pc)).ecritures)
    const pcPuisTel = faire(pc, fusionner(donneesDepuisEtat(pc), donneesDepuisEtat(tel)).ecritures)
    return { telPuisPc, pcPuisTel }
  }

  it('le plus récent l’emporte (réordonné après l’écart) ; les deux classements restent dans l’historique', () => {
    const { telPuisPc, pcPuisTel } = scenario(J(10), J(11))
    for (const e of [telPuisPc, pcPuisTel]) {
      expect(classementEffectif(e, Q)).toEqual({ ordre: ['b', 'a', 'c', JSNP], ecartees: [] })
      expect(classementsDe(e, Q).map((c) => c.id)).toEqual(['base-1', 'tel', 'pc'])
    }
  })

  it('le plus récent l’emporte (écarté après le réordonnancement)', () => {
    const { telPuisPc, pcPuisTel } = scenario(J(12), J(11))
    for (const e of [telPuisPc, pcPuisTel]) {
      expect(classementEffectif(e, Q)).toEqual({ ordre: ['a', 'c', JSNP], ecartees: ['b'] })
      expect(estEcartee(e, 'b')).toBe(true)
    }
  })

  it('à la même milliseconde : départagé par l’id, identique dans les deux sens', () => {
    const a = scenario(J(10), J(10), 'zzz', 'aaa')
    expect(classementEffectif(a.telPuisPc, Q)).toEqual(classementEffectif(a.pcPuisTel, Q))
    expect(classementEffectif(a.telPuisPc, Q).ecartees).toEqual(['b']) // 'zzz' (téléphone) > 'aaa'
    const b = scenario(J(10), J(10), 'aaa', 'zzz')
    expect(classementEffectif(b.telPuisPc, Q)).toEqual(classementEffectif(b.pcPuisTel, Q))
    expect(n1(b.telPuisPc, Q)).toBe('b')
  })

  it('réimporter le même fichier ne change rien (idempotent)', () => {
    const { telPuisPc } = scenario(J(10), J(11))
    expect(fusionner(donneesDepuisEtat(telPuisPc), donneesDepuisEtat(telPuisPc)).ecritures).toEqual([])
  })
})
