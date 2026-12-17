import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { App } from '../../App'
import { db } from '../../db/schema'
import { JSNP } from '../../db/types'

const J = (j: number) => `2026-12-${String(j).padStart(2, '0')}T10:00:00.000Z`

beforeEach(async () => {
  window.location.hash = ''
  await db.open()
  await Promise.all(db.tables.map((t) => t.clear()))
})
afterEach(() => {
  window.location.hash = ''
})

/** « Qu'est-ce que la vie ? » avec Alpha (n°1), Bêta, Gamma, puis « Je ne sais pas encore ». */
async function ouvrirQuestion(classement = { ordre: ['a', 'b', 'c', JSNP], ecartees: [] as string[] }) {
  const reps = ['a', 'b', 'c']
  const textes = ['Alpha', 'Bêta', 'Gamma']
  await db.reponses.bulkAdd(reps.map((id, i) => ({ id, questionId: 'seed-vie', creeLe: J(i + 1), modifieLe: J(i + 1) })))
  await db.reponseVersions.bulkAdd(reps.map((id, i) => ({ id: `v${id}`, reponseId: id, texte: textes[i], pourquoi: '', creeLe: J(i + 1) })))
  await db.classementVersions.add({ id: 'c0', questionId: 'seed-vie', ...classement, creeLe: J(5) })
  window.location.hash = '#/q/seed-vie'
  const u = userEvent.setup()
  render(<App />)
  await screen.findByRole('heading', { level: 1, name: "Qu'est-ce que la vie ?" })
  await screen.findByRole('button', { name: /Historique/ })
  return u
}

const feuille = () => screen.getByRole('dialog', { name: 'Réordonner' })
const reponses = () => screen.getAllByRole('button', { name: /^Réponse n°/ }).map((b) => b.textContent)

describe('Réordonner (CA-20 à CA-22)', () => {
  it('↑/↓ avec libellés VoiceOver, rang annoncé, focus qui suit ; « Pourquoi ? » puis classement enregistré avec la raison', async () => {
    const u = await ouvrirQuestion()
    await u.click(screen.getByRole('button', { name: 'Réordonner' }))
    const f = feuille()
    expect(within(f).getByRole('button', { name: 'Monter « Alpha »' })).toBeDisabled()
    expect(within(f).getByRole('button', { name: 'Descendre « Je ne sais pas encore »' })).toBeDisabled()
    expect(within(f).queryByRole('button', { name: /Écarter « Je ne sais pas encore »/ })).not.toBeInTheDocument()

    await u.click(within(f).getByRole('button', { name: 'Monter « Gamma »' }))
    expect(within(f).getByRole('button', { name: 'Monter « Gamma »' })).toHaveFocus()
    expect(await within(f).findByText('« Gamma » est maintenant en position 2, n°2.')).toBeInTheDocument()
    await u.click(within(f).getByRole('button', { name: 'Monter « Gamma »' }))
    // Arrivé en tête, « Monter » se désactive : le focus passe sur « Descendre ».
    expect(within(f).getByRole('button', { name: 'Descendre « Gamma »' })).toHaveFocus()
    expect(await within(f).findByText('« Gamma » est maintenant en position 1, n°1.')).toBeInTheDocument()

    await u.click(within(f).getByRole('button', { name: 'Terminé' }))
    const p = screen.getByRole('dialog', { name: 'Tu as changé ton classement' })
    await u.type(within(p).getByRole('textbox', { name: /Pourquoi \?/ }), 'Lu un article')
    await u.click(within(p).getByRole('button', { name: 'Enregistrer' }))
    expect(await screen.findByText('Classement enregistré')).toBeInTheDocument()
    await waitFor(() => expect(reponses()[0]).toContain('Gamma'))
    expect(screen.getByRole('button', { name: 'Réponse n°1, dans ton fil vert : Gamma' })).toBeInTheDocument()

    const cs = await db.classementVersions.orderBy('id').toArray()
    expect(cs).toHaveLength(2)
    expect(cs.find((c) => c.id === 'c0')?.ordre).toEqual(['a', 'b', 'c', JSNP]) // l'ancien reste intact
    expect(cs.find((c) => c.id !== 'c0')).toMatchObject({ ordre: ['c', 'a', 'b', JSNP], ecartees: [], raison: 'Lu un article' })
    expect(screen.getByRole('button', { name: /Historique/ })).toHaveTextContent('5 changements')
  })

  it('« Je ne sais pas encore » en tête puis « Passer » : « ? » sur l’Accueil, aucune réponse supprimée (CA-21)', async () => {
    const u = await ouvrirQuestion()
    await u.click(screen.getByRole('button', { name: 'Réordonner' }))
    for (let i = 0; i < 3; i++) await u.click(within(feuille()).getByRole('button', { name: 'Monter « Je ne sais pas encore »' }))
    expect(await within(feuille()).findByText('« Je ne sais pas encore » est maintenant en position 1.')).toBeInTheDocument()
    await u.click(within(feuille()).getByRole('button', { name: 'Terminé' }))
    await u.click(within(screen.getByRole('dialog', { name: 'Tu as changé ton classement' })).getByRole('button', { name: 'Passer' }))
    expect(await screen.findByText(/ton fil vert affiche « \? » ici/)).toBeInTheDocument()
    expect(reponses()).toHaveLength(3)
    const c = (await db.classementVersions.toArray()).find((x) => x.id !== 'c0')
    expect(c?.ordre[0]).toBe(JSNP)
    expect(c).not.toHaveProperty('raison')
    await u.click(screen.getByRole('button', { name: 'Retour : Accueil' }))
    expect(await screen.findByRole('button', { name: /^Qu'est-ce que la vie \?/ })).toHaveTextContent('Je ne sais pas encore')
  })

  it('« Annuler » ou « Terminé » sans changement : rien n’est enregistré', async () => {
    const u = await ouvrirQuestion()
    await u.click(screen.getByRole('button', { name: 'Réordonner' }))
    await u.click(within(feuille()).getByRole('button', { name: 'Descendre « Alpha »' }))
    await u.click(within(feuille()).getByRole('button', { name: 'Annuler' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Réordonner' })).toHaveFocus()
    await u.click(screen.getByRole('button', { name: 'Réordonner' }))
    await u.click(within(feuille()).getByRole('button', { name: 'Terminé' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(await db.classementVersions.count()).toBe(1)
  })

  it('feuille bloquante : Échap ne la ferme pas', async () => {
    const u = await ouvrirQuestion()
    await u.click(screen.getByRole('button', { name: 'Réordonner' }))
    await u.keyboard('{Escape}')
    expect(feuille()).toBeInTheDocument()
  })

  it('Écarter, Garder, puis Écarter et enregistrer : zone « Écartées » repliée, Rétablir en dernier (CA-22)', async () => {
    const u = await ouvrirQuestion()
    await u.click(screen.getByRole('button', { name: 'Réordonner' }))
    await u.click(within(feuille()).getByRole('button', { name: 'Écarter « Alpha »' }))
    expect(within(feuille()).getByRole('heading', { name: 'Seront écartées' })).toBeInTheDocument()
    expect(within(feuille()).getByRole('button', { name: 'Terminé' })).toHaveFocus()
    await u.click(within(feuille()).getByRole('button', { name: 'Garder « Alpha »' }))
    expect(within(feuille()).queryByRole('heading', { name: 'Seront écartées' })).not.toBeInTheDocument()
    expect(within(feuille()).getByRole('button', { name: 'Descendre « Alpha »' })).toBeDisabled() // revenue en dernier
    await u.click(within(feuille()).getByRole('button', { name: 'Écarter « Bêta »' }))
    await u.click(within(feuille()).getByRole('button', { name: 'Terminé' }))
    await u.click(within(screen.getByRole('dialog', { name: 'Tu as changé ton classement' })).getByRole('button', { name: 'Passer' }))
    expect(await screen.findByText('Classement enregistré')).toBeInTheDocument()

    const deplier = await screen.findByRole('button', { name: 'Écartées (1)' })
    expect(deplier).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('button', { name: /Rétablir/ })).not.toBeInTheDocument()
    await u.click(deplier)
    expect(deplier).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText("Gardées pour l'historique, hors du classement.")).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Réponse écartée : Bêta' })).toBeInTheDocument()
    expect(reponses().join()).not.toContain('Bêta')

    await u.click(screen.getByRole('button', { name: 'Rétablir « Bêta »' }))
    expect(await screen.findByText('Rétablie en dernier du classement')).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByRole('button', { name: /Écartées/ })).not.toBeInTheDocument())
    // Le focus est replacé par un effet, juste après l'affichage.
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toHaveFocus())
    expect(screen.getByRole('button', { name: 'Réponse n°3 : Bêta' })).toBeInTheDocument()
    expect(await db.classementVersions.count()).toBe(3)
  })

  it('à la fermeture de la feuille, la liste affiche déjà le nouvel ordre (jamais l’ancien, même un instant)', async () => {
    const u = await ouvrirQuestion()
    await u.click(screen.getByRole('button', { name: 'Réordonner' }))
    for (let i = 0; i < 2; i++) await u.click(within(feuille()).getByRole('button', { name: 'Monter « Gamma »' }))
    await u.click(within(feuille()).getByRole('button', { name: 'Terminé' }))

    // Chaque état du DOM où aucune feuille n'est ouverte : quelle réponse est en tête ?
    const tetesSansFeuille: (string | null)[] = []
    const observer = new MutationObserver(() => {
      if (screen.queryByRole('dialog')) return
      tetesSansFeuille.push(screen.queryAllByRole('button', { name: /^Réponse n°1/ })[0]?.textContent ?? null)
    })
    observer.observe(document.body, { childList: true, subtree: true, characterData: true })
    try {
      await u.click(within(screen.getByRole('dialog', { name: 'Tu as changé ton classement' })).getByRole('button', { name: 'Passer' }))
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
      await screen.findByText('Classement enregistré')
      await waitFor(() => expect(reponses()[0]).toContain('Gamma'))
    } finally {
      observer.disconnect()
    }
    expect(tetesSansFeuille.length).toBeGreaterThan(0)
    expect(tetesSansFeuille.filter((t) => !t?.includes('Gamma'))).toEqual([])
  })

  it('« Réordonner » absent quand aucune réponse n’est classée (toutes écartées)', async () => {
    await ouvrirQuestion({ ordre: [JSNP], ecartees: ['a', 'b', 'c'] })
    expect(screen.queryByRole('button', { name: 'Réordonner' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Écartées (3)' })).toBeInTheDocument()
  })
})

describe('historique (CA-30 partie étape 5, CA-23, CA-24)', () => {
  it('écran Historique de la question : classement avant → après avec la raison ; historique de la réponse', async () => {
    const u = await ouvrirQuestion()
    await u.click(screen.getByRole('button', { name: 'Réordonner' }))
    await u.click(within(feuille()).getByRole('button', { name: 'Monter « Bêta »' }))
    await u.click(within(feuille()).getByRole('button', { name: 'Terminé' }))
    const p = screen.getByRole('dialog', { name: 'Tu as changé ton classement' })
    await u.type(within(p).getByRole('textbox', { name: /Pourquoi \?/ }), 'Plus convaincant')
    await u.click(within(p).getByRole('button', { name: 'Enregistrer' }))
    await screen.findByText('Classement enregistré')

    await u.click(screen.getByRole('button', { name: /Historique/ }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Historique' })).toBeInTheDocument()
    expect(screen.getAllByText(/· classement changé/)).toHaveLength(2) // le classement de départ (c0) et le nouveau
    expect(screen.getByText('« Plus convaincant »')).toBeInTheDocument()
    const [avant, apres] = screen.getAllByRole('list').filter((l) => l.classList.contains('liste-classement'))
    expect(within(avant).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      '1. n°1 : Alpha',
      '2. n°2 : Bêta',
      '3. n°3 : Gamma',
      '? Je ne sais pas encore',
    ])
    expect(within(apres).getAllByRole('listitem')[0]).toHaveTextContent('Bêta')

    await u.click(screen.getByRole('button', { name: /^Retour : / }))
    await u.click(await screen.findByRole('button', { name: /Réponse n°2 : Alpha/ }))
    expect(await screen.findByText(/· passée de n°1 à n°2/)).toBeInTheDocument()
    expect(screen.getByText('« Plus convaincant »')).toBeInTheDocument()
  })

  it('historique vide : « Rien n’a encore changé depuis la création. »', async () => {
    window.location.hash = '#/q/seed-vie/historique'
    render(<App />)
    expect(await screen.findByText("Rien n'a encore changé depuis la création.")).toBeInTheDocument()
  })
})
