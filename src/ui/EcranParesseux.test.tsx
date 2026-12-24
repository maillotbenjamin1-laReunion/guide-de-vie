/** Écran paresseux en cours de chargement : il ne prend pas la demande de défilement (F6, relecture), l'écran chargé la prend. */
import { render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { App } from '../App'
import { db } from '../db/schema'
import { defilerALArrivee, prendreDefilement } from './defilement'

const attente = vi.hoisted(() => ({ liberer: () => {} }))

vi.mock('../features/contradictions/acces', async () => {
  const { creerChargeur } = await import('./chargeur')
  return {
    chargeurContradictions: creerChargeur(
      () =>
        new Promise((ok) => {
          attente.liberer = () => ok(import('../features/contradictions/Contradictions'))
        }),
    ),
  }
})

beforeEach(async () => {
  window.location.hash = ''
  await db.open()
  await Promise.all(db.tables.map((t) => t.clear()))
})
afterEach(() => {
  window.location.hash = ''
  prendreDefilement()
})

it('pendant le chargement du chunk, la demande de défilement reste en attente pour l’écran chargé', async () => {
  window.location.hash = '#/contradictions'
  defilerALArrivee('a~b', 'contra')
  render(<App />)
  expect(await screen.findByRole('heading', { level: 1, name: 'Contradictions' })).toBeInTheDocument()
  expect(await screen.findByText(/Chargement/)).toBeInTheDocument()
  // L'écran d'attente est affiché : la demande n'a pas été prise.
  expect(prendreDefilement()).toBe(`[data-contra="${CSS.escape('a~b')}"]`)
  defilerALArrivee('a~b', 'contra')
  attente.liberer()
  expect(await screen.findByRole('heading', { level: 1, name: 'Contradictions (0)' })).toBeInTheDocument()
  // L'écran chargé l'a prise (et oubliée), même si la paire n'y est pas.
  expect(prendreDefilement()).toBeNull()
})
