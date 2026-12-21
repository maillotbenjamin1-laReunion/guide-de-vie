import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { App } from '../../App'
import { db } from '../../db/schema'
import { TABLES } from '../../domain/etat'
import { donneesDepuisEtat } from '../../domain/sauvegarde'
import { graphe } from '../../test/graphe'

/** A → a1 (n°1) → B → b1 → C ; A → a2 → D ; E → e1 → C (pont). Rangées après les grandes questions de départ. */
async function remplir() {
  const d = donneesDepuisEtat(
    graphe({
      racines: ['A', 'E'],
      reponses: { A: ['a1', 'a2'], B: ['b1'], C: ['c1'], D: [], E: ['e1'] },
      sous: { a1: ['B'], b1: ['C'], a2: ['D'], e1: ['C'] },
    }),
  )
  d.rattachements = d.rattachements.map((r) => (r.parentId === 'racine' ? { ...r, ordre: r.ordre + 100 } : r))
  for (const t of TABLES) await db.table(t).bulkPut(d[t])
}

beforeEach(async () => {
  window.location.hash = ''
  await db.open()
  await Promise.all(db.tables.map((t) => t.clear()))
  await remplir()
})
afterEach(() => {
  window.location.hash = ''
})

async function ouvrirA() {
  const u = userEvent.setup()
  render(<App />)
  await u.click(await screen.findByRole('button', { name: /^Question A \?/ }))
  await screen.findByRole('heading', { level: 1, name: 'Question A ?' })
  return u
}
const ariane = () => screen.getByRole('navigation', { name: "Fil d'Ariane" })

describe('sous-questions dans la vue question (CA-18, CA-25)', () => {
  it('celles de la n°1 dépliées, les autres repliées ; déplier sur place', async () => {
    const u = await ouvrirA()
    const boutons = screen.getAllByRole('button', { name: /^Sous-questions \(1\)/ })
    expect(boutons[0]).toHaveAttribute('aria-expanded', 'true')
    expect(boutons[1]).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByRole('button', { name: /^Question B \?/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Question D \?/ })).not.toBeInTheDocument()
    await u.click(boutons[1])
    expect(boutons[1]).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('button', { name: /^Question D \?/ })).toBeInTheDocument()
  })

  it('« + Sous-question » : apparaît sous la réponse', async () => {
    const u = await ouvrirA()
    await u.click(screen.getByRole('button', { name: 'Sous-question sous la réponse n°1' }))
    const f = screen.getByRole('dialog', { name: 'Nouvelle sous-question' })
    await u.type(within(f).getByRole('textbox', { name: 'Question' }), 'Et ensuite ?')
    await u.click(within(f).getByRole('button', { name: 'Ajouter' }))
    expect(await screen.findByRole('button', { name: /^Et ensuite \?/ })).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /^Sous-questions \(2\)/ })).toHaveLength(1)
  })

  it('première sous-question d’une n°1 : le bouton d’origine disparaît, le focus revient sur celui de la liste', async () => {
    const u = await ouvrirA()
    await u.click(screen.getByRole('button', { name: /^Question B \?/ }))
    await screen.findByRole('heading', { level: 1, name: 'Question B ?' })
    await u.click(screen.getByRole('button', { name: /^Question C \?/ }))
    await screen.findByRole('heading', { level: 1, name: 'Question C ?' })
    expect(screen.queryByRole('button', { name: /^Sous-questions \(/ })).not.toBeInTheDocument()
    const avant = screen.getByRole('button', { name: 'Sous-question sous la réponse n°1' })
    await u.click(avant)
    const f = screen.getByRole('dialog', { name: 'Nouvelle sous-question' })
    await u.type(within(f).getByRole('textbox', { name: 'Question' }), 'Et la suite ?')
    await u.click(within(f).getByRole('button', { name: 'Ajouter' }))
    expect(await screen.findByRole('button', { name: /^Et la suite \?/ })).toBeInTheDocument()
    const apres = screen.getByRole('button', { name: 'Sous-question sous la réponse n°1' })
    expect(apres).not.toBe(avant)
    await waitFor(() => expect(apres).toHaveFocus())
  })
})

describe('fil d’Ariane et « Aussi sous » (CA-17, CA-26)', () => {
  it('suit le chemin d’arrivée ; l’autre endroit est proposé', async () => {
    const u = await ouvrirA()
    await u.click(screen.getByRole('button', { name: /^Question B \?/ }))
    await screen.findByRole('heading', { level: 1, name: 'Question B ?' })
    await u.click(screen.getByRole('button', { name: /^Question C \?/ }))
    await screen.findByRole('heading', { level: 1, name: 'Question C ?' })
    // Sans la question courante, déjà en titre (Design, phase 2).
    expect(within(ariane()).getAllByRole('listitem').map((li) => li.textContent?.replace(/\s/g, ' '))).toEqual([
      'Accueil',
      'Question A ?',
      'Question B ?',
    ])
    const aussi = screen.getByRole('button', { name: /Aussi sous : « Question E \? › Réponse e1 »/ })
    await u.click(aussi)
    expect(await screen.findByRole('heading', { level: 1, name: 'Réponse e1' })).toBeInTheDocument()
  })
})

describe('« Ranger aussi sous… » (CA-27)', () => {
  it('une boucle est refusée avec un message clair', async () => {
    const u = await ouvrirA()
    await u.click(screen.getByRole('button', { name: 'Actions pour cette question' }))
    await u.click(within(screen.getByRole('dialog', { name: 'Cette question' })).getByRole('button', { name: 'Ranger aussi sous…' }))
    const sel = screen.getByRole('dialog', { name: 'Ranger aussi sous…' })
    await u.type(within(sel).getByRole('searchbox'), 'c1')
    await u.click(await within(sel).findByRole('button', { name: /Réponse c1/ }))
    const refus = await screen.findByRole('alertdialog', { name: 'Impossible de la ranger ici' })
    expect(refus).toHaveTextContent('Cette question contient déjà cette réponse plus bas : la ranger ici ferait une boucle.')
    expect(await db.rattachements.get('c1>A')).toBeUndefined()
  })

  it('« Retirer d’ici » sur un pont : seul ce rangement disparaît', async () => {
    const u = await ouvrirA()
    await u.click(screen.getByRole('button', { name: /^Question B \?/ }))
    await u.click(await screen.findByRole('button', { name: /^Question C \?/ }))
    await screen.findByRole('heading', { level: 1, name: 'Question C ?' })
    await u.click(screen.getByRole('button', { name: 'Actions pour cette question' }))
    await u.click(within(screen.getByRole('dialog', { name: 'Cette question' })).getByRole('button', { name: "Retirer d'ici" }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Question B ?' })).toBeInTheDocument()
    await waitFor(async () => expect((await db.rattachements.get('b1>C'))?.supprimeLe).toBeTruthy())
    expect((await db.rattachements.get('e1>C'))?.supprimeLe).toBeUndefined()
  })
})
