import { describe, expect, it, vi } from 'vitest'
import { ECART_MINIMUM, INTERVALLE_VERIFICATION, surveillerMisesAJour } from './surveillance'

function preparer({ enLigne = true } = {}) {
  let t = 1_000_000
  let visibilite: DocumentVisibilityState = 'visible'
  const ecouteurs: Array<() => void> = []
  const intervalles: Array<{ f: () => void; ms: number }> = []
  const r = { update: vi.fn(() => Promise.resolve()) }
  const env = {
    document: {
      get visibilityState() {
        return visibilite
      },
      addEventListener: (_type: string, f: () => void) => ecouteurs.push(f),
    } as unknown as Pick<Document, 'addEventListener' | 'visibilityState'>,
    enLigne: () => enLigne,
    maintenant: () => t,
    toutesLes: (f: () => void, ms: number) => intervalles.push({ f, ms }),
  }
  surveillerMisesAJour(r, env)
  return {
    r,
    intervalles,
    avancer: (ms: number) => (t += ms),
    revenir: () => {
      visibilite = 'visible'
      ecouteurs.forEach((f) => f())
    },
    partir: () => {
      visibilite = 'hidden'
      ecouteurs.forEach((f) => f())
    },
  }
}

describe('surveillerMisesAJour', () => {
  it('vérifie toutes les heures', () => {
    const s = preparer()
    expect(s.intervalles).toEqual([{ f: expect.any(Function), ms: INTERVALLE_VERIFICATION }])
    s.avancer(INTERVALLE_VERIFICATION)
    s.intervalles[0].f()
    expect(s.r.update).toHaveBeenCalledTimes(1)
  })

  it('vérifie au retour au premier plan, au plus une fois par minute', () => {
    const s = preparer()
    s.revenir() // juste après l'enregistrement : inutile
    expect(s.r.update).not.toHaveBeenCalled()
    s.avancer(ECART_MINIMUM)
    s.partir()
    expect(s.r.update).not.toHaveBeenCalled()
    s.revenir()
    expect(s.r.update).toHaveBeenCalledTimes(1)
    s.avancer(10_000)
    s.revenir()
    expect(s.r.update).toHaveBeenCalledTimes(1)
  })

  it('hors connexion : ne tente rien', () => {
    const s = preparer({ enLigne: false })
    s.avancer(INTERVALLE_VERIFICATION)
    s.revenir()
    s.intervalles[0].f()
    expect(s.r.update).not.toHaveBeenCalled()
  })

  it('une erreur réseau est ignorée', async () => {
    const s = preparer()
    s.r.update.mockImplementation(() => Promise.reject(new Error('réseau')))
    s.avancer(ECART_MINIMUM)
    expect(() => s.revenir()).not.toThrow()
    await Promise.resolve()
    expect(s.r.update).toHaveBeenCalledTimes(1)
  })
})
