import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { App } from '../../App'
import { db } from '../../db/schema'
import { GRANDES_QUESTIONS_DEPART } from '../../domain/seed'

beforeEach(async () => {
  window.location.hash = ''
  await db.open()
  await Promise.all(db.tables.map((t) => t.clear()))
})
afterEach(() => {
  window.location.hash = ''
})

const D = '2026-12-20T10:00:00.000Z'

async function demarrer() {
  const u = userEvent.setup()
  render(<App />)
  await screen.findByRole('heading', { level: 1, name: 'Guide de vie' })
  await screen.findByRole('button', { name: /^Qu'est-ce que la vie \?/ })
  return u
}

/** Réponse (avec sa version) écrite directement dans la base, comme après un import. */
async function repondre(questionId: string, id = `r-${questionId}`, texte = `Réponse de ${questionId}`) {
  await db.reponses.put({ id, questionId, creeLe: D, modifieLe: D })
  await db.reponseVersions.put({ id: `v-${id}`, reponseId: id, texte, pourquoi: '', creeLe: D })
}

describe('« Pas encore répondues » (CA-59, CA-55/I3, DT3, DT4)', () => {
  it('Accueil : la ligne est dans la carte « Idées à trier », avec le nombre ; elle ouvre la liste', async () => {
    const u = await demarrer()
    const ligne = screen.getByRole('button', { name: /^Pas encore répondues \(14\)\s*Sans aucune réponse écrite$/ })
    // Même carte que « Idées à trier », juste en dessous (DT3).
    const carte = ligne.closest('ul')!
    const items = within(carte).getAllByRole('listitem')
    expect(items).toHaveLength(2)
    expect(items[0]).toHaveTextContent(/^Idées à trier \(0\)/)
    expect(carte.querySelector('.pt-vide')).toHaveAttribute('aria-hidden', 'true')

    await u.click(ligne)
    // Écran chargé à la demande (chunk paresseux) : l'écran de chargement porte déjà le titre.
    expect(await screen.findByText('14 questions sans aucune réponse')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'Pas encore répondues' })).toHaveFocus()
    expect(screen.getByRole('button', { name: 'Retour : Accueil' })).toBeInTheDocument()
    const grandes = screen.getByRole('region', { name: 'Grandes questions (14)' })
    const lignes = within(grandes).getAllByRole('button')
    expect(lignes.map((b) => b.textContent)).toEqual(GRANDES_QUESTIONS_DEPART.map((g) => g.texte.replace(' ?', '\u202F?')))
    // La marque est en tête, une seule fois, jamais répétée sur les lignes (I3).
    expect(document.querySelectorAll('main .pt-vide')).toHaveLength(1)
    expect(screen.queryByText('Pas encore répondue')).not.toBeInTheDocument()
    expect(screen.queryByRole('region', { name: /^Sous-questions/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('region', { name: /^Sans place/ })).not.toBeInTheDocument()
  })

  it('sous-questions avec leur endroit, sans place ; toucher ouvre la question au bon endroit', async () => {
    await repondre('seed-vie', 'r-vie', 'La vie est un processus')
    await db.questions.bulkPut([
      { id: 'sq', texte: 'Où commence le vivant ?', creeLe: D, modifieLe: D },
      { id: 'perdue', texte: 'Question perdue ?', creeLe: D, modifieLe: D },
    ])
    await db.rattachements.put({ id: 'r-vie>sq', questionId: 'sq', parentId: 'r-vie', ordre: 0, creeLe: D, modifieLe: D })
    window.location.hash = '#/pas-repondues'
    const u = userEvent.setup()
    render(<App />)
    await screen.findByRole('heading', { level: 1, name: 'Pas encore répondues' })
    expect(await screen.findByText('15 questions sans aucune réponse')).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Grandes questions (13)' })).toBeInTheDocument()
    const sous = screen.getByRole('region', { name: 'Sous-questions (1)' })
    const b = within(sous).getByRole('button')
    expect(b).toHaveTextContent(/^Où commence le vivant\s\?Sous\s«\sLa vie est un processus\s»\sdans\s:\sQu'est-ce que la vie\s\?$/)
    const sansPlace = screen.getByRole('region', { name: 'Sans place (1)' })
    expect(within(sansPlace).getByRole('button')).toHaveTextContent(/^Question perdue\s\?$/)

    await u.click(b)
    await screen.findByRole('heading', { level: 1, name: 'Où commence le vivant ?' })
    expect(window.location.hash).toBe('#/q/sq/sous/r-vie')
  })

  it('une question qui reçoit une réponse sort de la liste sans rechargement ; liste vide : message', async () => {
    await demarrer()
    await userEvent.setup().click(screen.getByRole('button', { name: /^Pas encore répondues \(14\)/ }))
    await screen.findByRole('region', { name: 'Grandes questions (14)' })
    await repondre('seed-vie')
    expect(await screen.findByRole('region', { name: 'Grandes questions (13)' })).toBeInTheDocument()
    expect(screen.getByText('13 questions sans aucune réponse')).toBeInTheDocument()

    for (const g of GRANDES_QUESTIONS_DEPART.slice(1, -1)) await repondre(g.id)
    expect(await screen.findByText('1 question sans aucune réponse')).toBeInTheDocument()
    await repondre(GRANDES_QUESTIONS_DEPART[GRANDES_QUESTIONS_DEPART.length - 1].id)
    expect(await screen.findByText('Toutes tes questions ont au moins une réponse.')).toBeInTheDocument()
    expect(screen.queryByRole('region')).not.toBeInTheDocument()
  })

  it('Accueil : ligne absente quand toutes les questions ont une réponse (N = 0)', async () => {
    await demarrer()
    for (const g of GRANDES_QUESTIONS_DEPART) await repondre(g.id)
    await waitFor(() => expect(screen.queryByRole('button', { name: /^Pas encore répondues/ })).not.toBeInTheDocument())
    expect(screen.getByRole('button', { name: /^Idées à trier/ })).toBeInTheDocument()
  })
})
