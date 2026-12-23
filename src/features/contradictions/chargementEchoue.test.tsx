/** Écran Contradictions dont le chunk ne se charge pas (F6, CA-105) : message + « Réessayer », jamais d'écran blanc. */
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { App } from '../../App'
import { db } from '../../db/schema'

const essais = vi.hoisted(() => ({ n: 0 }))

vi.mock('./acces', async () => {
  const { creerChargeur } = await import('../../ui/chargeur')
  return {
    chargeurContradictions: creerChargeur(() => {
      essais.n++
      return essais.n === 1 ? Promise.reject(new Error('chunk absent')) : import('./Contradictions')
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

it('rechargement sur #/contradictions, échec : « Impossible d’afficher cet écran. » ; « Réessayer » charge vraiment', async () => {
  window.location.hash = '#/contradictions'
  const u = userEvent.setup()
  render(<App />)
  expect(await screen.findByRole('alert')).toHaveTextContent("Impossible d'afficher cet écran.")
  expect(screen.getByRole('heading', { level: 1, name: 'Contradictions' })).toBeInTheDocument()
  await u.click(screen.getByRole('button', { name: 'Réessayer' }))
  expect(await screen.findByRole('heading', { level: 1, name: 'Contradictions (0)' })).toBeInTheDocument()
  expect(essais.n).toBe(2)
})
