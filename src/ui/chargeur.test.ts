import { describe, expect, it, vi } from 'vitest'
import { creerChargeur } from './chargeur'

describe('creerChargeur (chunk paresseux)', () => {
  it('un seul import pour plusieurs appels ; module() synchrone une fois chargé', async () => {
    const importer = vi.fn(() => Promise.resolve({ a: 1 }))
    const c = creerChargeur(importer)
    expect(c.module()).toBeNull()
    const [m1, m2] = await Promise.all([c.charger(), c.charger()])
    expect(m1).toBe(m2)
    expect(c.module()).toBe(m1)
    await c.charger()
    expect(importer).toHaveBeenCalledTimes(1)
  })

  it('échec (chunk absent, hors ligne) : rejeté, puis réessayé au prochain appel', async () => {
    const importer = vi.fn<() => Promise<{ a: number }>>().mockRejectedValueOnce(new Error('réseau')).mockResolvedValue({ a: 2 })
    const c = creerChargeur(importer)
    await expect(c.charger()).rejects.toThrow('réseau')
    expect(c.module()).toBeNull()
    expect(await c.charger()).toEqual({ a: 2 })
    expect(importer).toHaveBeenCalledTimes(2)
  })
})
