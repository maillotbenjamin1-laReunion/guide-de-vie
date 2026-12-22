/**
 * Grandes questions de l'Accueil : retour du focus après une feuille ouverte depuis le menu « ⋯ ». Le bug T7 (focus
 * sur le titre) ne se reproduit pas dans jsdom (`inert` sans effet) : le test de non-régression est l'e2e
 * `questions.spec.ts` « Focus : menu des grandes questions → feuille suivante » ; celui-ci garde le comportement attendu.
 */
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { App } from '../../App'
import { db } from '../../db/schema'

beforeEach(async () => {
  window.location.hash = ''
  await db.open()
  await Promise.all(db.tables.map((t) => t.clear()))
})
afterEach(() => {
  window.location.hash = ''
})

describe('menu « ⋯ » des grandes questions : focus', () => {
  it('« ⋯ » → Renommer → Échap : le focus revient sur « ⋯ », pas sur le titre', async () => {
    const u = userEvent.setup()
    render(<App />)
    await screen.findByRole('heading', { level: 1, name: 'Guide de vie' })
    const menu = (await screen.findAllByRole('button', { name: /^Actions pour « / }))[0]
    await u.click(menu)
    await u.click(within(screen.getByRole('dialog', { name: 'Cette grande question' })).getByRole('button', { name: 'Renommer' }))
    const ren = await screen.findByRole('dialog', { name: 'Renommer la question' })
    await waitFor(() => expect(ren).toContainElement(document.activeElement as HTMLElement))
    await u.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await waitFor(() => expect(screen.getAllByRole('button', { name: /^Actions pour « / })[0]).toHaveFocus())
  })
})
