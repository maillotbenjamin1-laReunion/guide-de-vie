/** Défilement à l'arrivée sous StrictMode (dev) : l'effet rejoué défile encore, avec la même demande. */
import { render, screen, waitFor } from '@testing-library/react'
import { StrictMode } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { App } from '../App'
import { db } from '../db/schema'
import { defilerALArrivee, prendreDefilement } from './defilement'

beforeEach(async () => {
  window.location.hash = ''
  await db.open()
  await Promise.all(db.tables.map((t) => t.clear()))
})
afterEach(() => {
  window.location.hash = ''
  prendreDefilement()
  vi.restoreAllMocks()
})

it('StrictMode rejoue l’effet d’arrivée (position restaurée) : la ligne demandée est visée à chaque passage', async () => {
  const mesure = vi.spyOn(Element.prototype, 'getBoundingClientRect')
  const visees = () => mesure.mock.contexts.filter((e) => (e as Element).getAttribute('data-question') === 'seed-hasard').length
  window.location.hash = '#/'
  defilerALArrivee('seed-hasard')
  render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
  await screen.findByRole('region', { name: 'Mes grandes questions' })
  await waitFor(() => expect(visees()).toBe(2))
  expect(prendreDefilement()).toBeNull()
})
