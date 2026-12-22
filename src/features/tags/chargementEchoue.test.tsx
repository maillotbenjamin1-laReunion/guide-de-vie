/** Écrans des tags dont le chunk ne se charge pas (DT10) : message + « Réessayer », jamais d'écran blanc. */
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { App } from '../../App'
import { db } from '../../db/schema'

const essais = vi.hoisted(() => ({ n: 0 }))

vi.mock('./acces', async (original) => {
  const { creerChargeur } = await import('../../ui/chargeur')
  return {
    ...(await original<typeof import('./acces')>()),
    chargeurEcransTags: creerChargeur(() => {
      essais.n++
      return essais.n === 1 ? Promise.reject(new Error('chunk absent')) : import('./Ecrans')
    }),
  }
})

beforeEach(async () => {
  window.location.hash = ''
  await db.open()
  await Promise.all(db.tables.map((t) => t.clear()))
})
afterEach(() => {
  window.location.hash = ''
})

it('échec du chargement : « Impossible d’afficher cet écran. » avec le retour ; « Réessayer » charge vraiment', async () => {
  window.location.hash = '#/tags'
  const u = userEvent.setup()
  render(<App />)
  expect(await screen.findByRole('alert')).toHaveTextContent("Impossible d'afficher cet écran.")
  expect(screen.getByRole('heading', { level: 1, name: 'Tags' })).toBeInTheDocument()
  await u.click(screen.getByRole('button', { name: 'Réessayer' }))
  expect(await screen.findByText(/Pas encore de tag\./)).toBeInTheDocument()
  expect(essais.n).toBe(2)
})
