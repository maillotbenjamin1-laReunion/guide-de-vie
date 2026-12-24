/**
 * Tests qui posent une session Approfondir APRÈS le démarrage (« un approfondissement est en cours ») : il faut que
 * la reprise au démarrage (`RepriseAuDemarrage`, CA-42) ait fini de lire la session avant, sinon, sous la charge de
 * la suite complète, elle lit la session du test et ouvre « Reprendre ton approfondissement ? » (flaky du journal du
 * 2026-12-24, reproduit : ce n'était pas un délai trop court).
 *
 * Dans le fichier de test :
 *   vi.mock('../../db/etat', async (original) => (await import('../../test/reprise')).espionnerLireSession(await original()))
 * puis `oublierLectures()` dans `beforeEach` et `await repriseVerifiee()` avant `db.sessions.put(…)`.
 */
import { waitFor } from '@testing-library/react'
import { expect } from 'vitest'

const lectures: Promise<unknown>[] = []

export function espionnerLireSession<M extends { lireSession: (...a: never[]) => Promise<unknown> }>(m: M): M {
  return {
    ...m,
    lireSession: (...a: Parameters<M['lireSession']>) => {
      const p = m.lireSession(...a)
      lectures.push(p)
      return p
    },
  }
}

export const oublierLectures = (): void => {
  lectures.length = 0
}

/** Attend la 1re lecture de la session (celle de la reprise au démarrage) et sa fin. */
export async function repriseVerifiee(): Promise<void> {
  await waitFor(() => expect(lectures.length).toBeGreaterThan(0))
  await Promise.all(lectures)
}
