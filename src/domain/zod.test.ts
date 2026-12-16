import { afterEach, describe, expect, it, vi } from 'vitest'

/**
 * Non-régression CSP (étape 3) : zod 4 sonde `new Function("")` (« allowsEval ») à la création
 * d'un schéma objet, ce qui déclenche une violation `script-src` sous notre CSP stricte.
 * Les imports sont dynamiques pour que zod soit évalué ici, sous l'espion.
 */
describe('zod sans eval (CSP)', () => {
  const FunctionOrigine = globalThis.Function

  afterEach(() => {
    globalThis.Function = FunctionOrigine
    vi.resetModules()
  })

  it('créer et utiliser les schémas de sauvegarde ne construit jamais de Function', async () => {
    const appels: unknown[][] = []
    globalThis.Function = new Proxy(FunctionOrigine, {
      construct(cible, args, nouvelleCible) {
        appels.push(args)
        return Reflect.construct(cible, args, nouvelleCible) as object
      },
      apply(cible, ceci, args) {
        appels.push(args)
        return Reflect.apply(cible, ceci, args) as unknown
      },
    })
    vi.resetModules()

    const { lireFichier, construireExport, serialiser } = await import('./sauvegarde')
    const { TABLES } = await import('./etat')
    const vide = Object.fromEntries(TABLES.map((t) => [t, []])) as unknown as Parameters<typeof construireExport>[0]
    const lecture = lireFichier(serialiser(construireExport(vide, '2026-01-01T00:00:00.000Z')))

    expect(lecture.ok).toBe(true)
    expect(appels).toEqual([])
  })

  it('la configuration jitless est appliquée par le module zod du projet', async () => {
    const { z } = await import('./zod')
    expect(z.config().jitless).toBe(true)
  })
})
