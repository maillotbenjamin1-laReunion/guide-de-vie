import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { App } from '../../App'
import { db } from '../../db/schema'
import { JSNP } from '../../db/types'

const J = (j: number) => `2026-12-${String(j).padStart(2, '0')}T10:00:00.000Z`
const VIE = "Qu'est-ce que la vie ?"
const MACHINE = "L'être humain n'est-il qu'une machine biologique ?"

beforeEach(async () => {
  window.location.hash = ''
  await db.open()
  await Promise.all(db.tables.map((t) => t.clear()))
})
afterEach(() => {
  window.location.hash = ''
})

/**
 * « Qu'est-ce que la vie ? » : Alpha (n°1), Bêta ; « machine ? » : Gamma (n°1). Lien Bêta ~ Gamma (hors fil vert
 * tant que Bêta n'est pas n°1), plus d'autres liens éventuels.
 */
async function demarrer(hash: string, liens: [string, string][] = [['b', 'g']]) {
  const reps = [
    { id: 'a', q: 'seed-vie', texte: 'Alpha' },
    { id: 'b', q: 'seed-vie', texte: 'Bêta' },
    { id: 'g', q: 'seed-machine', texte: 'Gamma' },
  ]
  await db.reponses.bulkAdd(reps.map((r, i) => ({ id: r.id, questionId: r.q, creeLe: J(i + 1), modifieLe: J(i + 1) })))
  await db.reponseVersions.bulkAdd(reps.map((r, i) => ({ id: `v${r.id}`, reponseId: r.id, texte: r.texte, pourquoi: '', creeLe: J(i + 1) })))
  await db.classementVersions.bulkAdd([
    { id: 'c-vie', questionId: 'seed-vie', ordre: ['a', 'b', JSNP], ecartees: [], creeLe: J(4) },
    { id: 'c-machine', questionId: 'seed-machine', ordre: ['g', JSNP], ecartees: [], creeLe: J(4) },
  ])
  await db.contradictions.bulkAdd(
    liens.map(([x, y]) => ({ id: x < y ? `${x}~${y}` : `${y}~${x}`, a: x < y ? x : y, b: x < y ? y : x, creeLe: J(5), modifieLe: J(5) })),
  )
  window.location.hash = hash
  const u = userEvent.setup()
  render(<App />)
  return u
}

const alerte = () => screen.getByRole('alertdialog', { name: 'Contradiction dans ton fil vert' })

/** Ouvre « Qu'est-ce que la vie ? », monte Bêta en n°1, Terminé, Passer. */
async function mettreBetaEnN1(u: ReturnType<typeof userEvent.setup>) {
  await screen.findByRole('heading', { level: 1, name: VIE })
  await u.click(screen.getByRole('button', { name: 'Réordonner' }))
  const f = screen.getByRole('dialog', { name: 'Réordonner' })
  await u.click(within(f).getByRole('button', { name: 'Monter « Bêta »' }))
  await u.click(within(f).getByRole('button', { name: 'Terminé' }))
  await u.click(within(screen.getByRole('dialog', { name: 'Tu as changé ton classement' })).getByRole('button', { name: 'Passer' }))
  return within(await screen.findByRole('alertdialog'))
}

describe('alerte de contradiction (CA-37)', () => {
  it('avant tout enregistrement : les deux réponses, trois boutons, focus sur « Garder » ; « Annuler mon changement » n’écrit rien', async () => {
    const u = await demarrer('#/q/seed-vie')
    const a = await mettreBetaEnN1(u)
    // Rien n'est encore écrit.
    expect(await db.classementVersions.count()).toBe(2)
    expect(a.getByText('Tu viens de mettre en n°1 :')).toBeInTheDocument()
    expect(a.getByText('« Bêta »', { exact: false })).toBeInTheDocument()
    expect(a.getByText('Elle contredit ta n°1 :')).toBeInTheDocument()
    expect(a.getByText(MACHINE)).toBeInTheDocument()
    const boutons = a.getAllByRole('button').map((b) => b.textContent?.replace(/\s/g, ' '))
    expect(boutons).toEqual(['Garder les deux, je tranche plus tard', 'Revoir « L\'être humain n\'est-il qu\'une machine b… »', 'Annuler mon changement'])
    expect(a.getByRole('button', { name: 'Garder les deux, je tranche plus tard' })).toHaveFocus()
    expect(alerte()).toHaveAttribute('aria-describedby')
    // La feuille du dessous est inerte tant que l'alerte est ouverte.
    expect(screen.getByRole('dialog', { name: 'Tu as changé ton classement', hidden: true }).closest('[inert]')).not.toBeNull()
    // Échap ne ferme pas une alerte bloquante.
    await u.keyboard('{Escape}')
    expect(alerte()).toBeInTheDocument()

    await u.click(a.getByRole('button', { name: 'Annuler mon changement' }))
    expect(await screen.findByText("Changement annulé : rien n'a été enregistré")).toBeInTheDocument()
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(await db.classementVersions.count()).toBe(2)
    expect(screen.getByRole('button', { name: 'Réponse n°1, dans ton fil vert : Alpha' })).toBeInTheDocument()
    expect(document.getElementById('vue')).not.toHaveAttribute('inert')
  })

  it('« Garder les deux » enregistre ; bandeau sur l’Accueil et le Fil vert, marque dans le fil vert ; écran Contradictions puis retrait', async () => {
    const u = await demarrer('#/q/seed-vie')
    const a = await mettreBetaEnN1(u)
    await u.click(a.getByRole('button', { name: 'Garder les deux, je tranche plus tard' }))
    expect(await screen.findByText('Classement enregistré. Contradiction gardée : elle reste signalée')).toBeInTheDocument()
    expect(await db.classementVersions.count()).toBe(3)
    await waitFor(() => expect(screen.getByRole('button', { name: 'Réponse n°1, dans ton fil vert : Bêta' })).toBeInTheDocument())
    expect(screen.getByText('1 contradiction', { exact: false }).closest('.rep-meta')).not.toBeNull()

    // Accueil : bandeau (CA-38).
    await u.click(within(screen.getByRole('navigation', { name: 'Navigation principale' })).getByRole('button', { name: 'Accueil' }))
    expect(await screen.findByText('1 contradiction à trancher')).toBeInTheDocument()
    // Fil vert : ligne « Contradictions (1) · à trancher » (F6, CA-101, à la place du bandeau) et marque d'alerte sur les deux réponses.
    await u.click(within(screen.getByRole('navigation', { name: 'Navigation principale' })).getByRole('button', { name: 'Fil vert' }))
    await screen.findByRole('heading', { level: 1, name: 'Fil vert' })
    expect(screen.queryByText('1 contradiction à trancher')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Contradictions : 1 à trancher' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Fil vert :\s*Bêta\s*\(en contradiction\)$/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Fil vert :\s*Gamma\s*\(en contradiction\)$/ })).toBeInTheDocument()

    await u.click(screen.getByRole('button', { name: 'Contradictions : 1 à trancher' }))
    await screen.findByRole('heading', { level: 1, name: 'Contradictions (1)' })
    expect(screen.getByRole('button', { name: /^Fil vert :\s*« Bêta ».*Qu'est-ce que la vie \? · n°1/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Fil vert :\s*« Gamma »/ })).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: "Ce n'est plus une contradiction : « Bêta » et « Gamma »" }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Contradictions (0)' })).toHaveFocus()
    expect(screen.getByText(/^Une contradiction, ce sont deux réponses/)).toBeInTheDocument()
    expect((await db.contradictions.get('b~g'))?.supprimeLe).toBeTruthy()
  })

  it('« Revoir « … » » enregistre puis ouvre l’autre question', async () => {
    const u = await demarrer('#/q/seed-vie')
    const a = await mettreBetaEnN1(u)
    await u.click(a.getByRole('button', { name: /^Revoir/ }))
    expect(await screen.findByRole('heading', { level: 1, name: MACHINE })).toBeInTheDocument()
    expect(await db.classementVersions.count()).toBe(3)
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('« Écarter plutôt » la n°1 fait monter la suivante : alerte ; « Annuler » laisse tout en place', async () => {
    const u = await demarrer('#/r/a')
    await screen.findByRole('heading', { level: 1, name: 'Alpha' })
    await u.click(screen.getByRole('button', { name: 'Supprimer cette réponse…' }))
    await u.click(screen.getByRole('button', { name: 'Écarter plutôt' }))
    await u.click(
      within(await screen.findByRole('alertdialog', { name: 'Contradiction dans ton fil vert' })).getByRole('button', { name: 'Annuler mon changement' }),
    )
    expect(await db.classementVersions.count()).toBe(2)
    expect(screen.getByText('Réponse n°1 · dans ton fil vert')).toBeInTheDocument()
  })
})

describe('« Marquer une contradiction » (CA-36, CA-39)', () => {
  it('entre deux n°1 du fil vert : alerte, puis le lien apparaît des deux côtés', async () => {
    const u = await demarrer('#/r/a', [])
    await screen.findByRole('heading', { level: 1, name: 'Alpha' })
    expect(screen.getByText('Aucune contradiction marquée.')).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Marquer une contradiction' }))
    const sel = screen.getByRole('dialog', { name: 'Contredit quelle réponse ?' })
    // Elle-même n'est pas proposée.
    expect(within(sel).queryByRole('button', { name: /« Alpha »/ })).not.toBeInTheDocument()
    await u.click(within(sel).getByRole('button', { name: /« Gamma »/ }))
    const a = within(await screen.findByRole('alertdialog'))
    expect(a.getByText('Tu viens de marquer « contredit » sur ta n°1 :')).toBeInTheDocument()
    expect(await db.contradictions.count()).toBe(0)
    await u.click(a.getByRole('button', { name: 'Garder les deux, je tranche plus tard' }))
    await screen.findByText('Contradiction marquée des deux côtés. Contradiction gardée : elle reste signalée')
    expect(await db.contradictions.get('a~g')).toMatchObject({ a: 'a', b: 'g' })
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Contredit (1)' })).toBeInTheDocument())
    expect(screen.getByRole('button', { name: /« Gamma ».*à trancher/ })).toBeInTheDocument()

    // De l'autre côté.
    await u.click(screen.getByRole('button', { name: /^Fil vert :\s*« Gamma »/ }))
    await screen.findByRole('heading', { level: 1, name: 'Gamma' })
    expect(screen.getByRole('heading', { name: 'Contredit (1)' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Fil vert :\s*« Alpha »/ })).toBeInTheDocument()
    expect(screen.getAllByText('contradiction marquée', { exact: false }).length).toBeGreaterThan(0)
  })

  it('avec une réponse hors fil vert : pas d’alerte, « (hors fil vert) » ; « Retirer » enlève le lien des deux côtés', async () => {
    const u = await demarrer('#/r/g', [])
    await screen.findByRole('heading', { level: 1, name: 'Gamma' })
    await u.click(screen.getByRole('button', { name: 'Marquer une contradiction' }))
    await u.click(within(screen.getByRole('dialog', { name: 'Contredit quelle réponse ?' })).getByRole('button', { name: /« Bêta »/ }))
    expect(await screen.findByText('Contradiction marquée des deux côtés')).toBeInTheDocument()
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    const ligne = await screen.findByRole('button', { name: /« Bêta ».*n°2 \(hors fil vert\)/ })
    expect(ligne).not.toHaveTextContent('à trancher')
    expect(screen.getByRole('heading', { name: 'Contredit (1)' }).closest('section')).not.toHaveClass('bloc-contredit')

    await u.click(screen.getByRole('button', { name: "Ce n'est plus une contradiction avec « Bêta »" }))
    expect(await screen.findByText('Lien « contredit » retiré')).toBeInTheDocument()
    expect(await screen.findByText('Aucune contradiction marquée.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Marquer une contradiction' })).toHaveFocus()
    expect((await db.contradictions.get('b~g'))?.supprimeLe).toBeTruthy()
  })

  it('vue question : « N contradictions (hors fil vert) » sans triangle, ou triangle si active', async () => {
    await demarrer('#/q/seed-vie', [
      ['b', 'g'],
      ['a', 'g'],
    ])
    await screen.findByRole('heading', { level: 1, name: VIE })
    const metas = [...document.querySelectorAll('.rep-meta')].map((m) => [m.textContent, !!m.querySelector('.attention')])
    expect(metas).toEqual([
      [' 1 contradiction', true],
      ['1 contradiction (hors fil vert)', false],
    ])
  })
})
