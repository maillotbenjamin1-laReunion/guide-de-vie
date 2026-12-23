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

describe('« + Nouvelle grande question » fixe en bas de l’Accueil (retour #2, CA-84)', () => {
  it('hors de la zone qui défile, après « Envoyer un retour » et avant les onglets ; cible ≥ 44 px (classe .btn)', async () => {
    render(<App />)
    await screen.findByRole('heading', { level: 1, name: 'Guide de vie' })
    const bouton = screen.getByRole('button', { name: 'Nouvelle grande question' })
    const main = document.querySelector('main.defile')!
    expect(main).not.toContainElement(bouton)
    const pied = bouton.closest('.pied')!
    expect(pied).toHaveClass('pied-accueil')
    expect(pied.previousElementSibling).toBe(main)
    expect(pied.nextElementSibling).toBe(screen.getByRole('navigation', { name: 'Navigation principale' }))
    expect(bouton).toHaveClass('btn')
    // « Envoyer un retour » reste le dernier élément focusable de main (CA-76).
    const focusables = main.querySelectorAll('a[href], button:not([disabled])')
    expect(focusables[focusables.length - 1]).toHaveTextContent(/Envoyer un retour/)
  })

  it('crée une grande question en bas de la liste ; à la fermeture de la feuille, le focus revient sur le bouton', async () => {
    const u = userEvent.setup()
    render(<App />)
    await screen.findByRole('heading', { level: 1, name: 'Guide de vie' })
    const bouton = screen.getByRole('button', { name: 'Nouvelle grande question' })
    await u.click(bouton)
    const f = await screen.findByRole('dialog', { name: 'Nouvelle grande question' })
    await u.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await waitFor(() => expect(bouton).toHaveFocus())
    expect(f).not.toBeInTheDocument()

    await u.click(bouton)
    const f2 = within(await screen.findByRole('dialog', { name: 'Nouvelle grande question' }))
    await u.type(f2.getByRole('textbox'), 'Que faire de ma vie ?')
    await u.click(f2.getByRole('button', { name: 'Créer' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    const lignes = await screen.findAllByRole('button', { name: /^Actions pour « / })
    await waitFor(() => expect(screen.getAllByRole('button', { name: /^Actions pour « / }).at(-1)).toHaveAccessibleName('Actions pour « Que faire de ma vie ? »'))
    expect(lignes.length).toBeGreaterThan(0)
    await waitFor(() => expect(bouton).toHaveFocus())
  })
})
