/**
 * F6 (C1, CA-113 / CA-110) : carte à deux côtés des propositions de contradiction dans Approfondir — côtés non
 * cliquables, « contredit », « Pourquoi, selon l'IA » complet, côté hors fil vert, réponse supprimée, « existe déjà ».
 */
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { App } from '../../App'
import { db } from '../../db/schema'
import { JSNP, type Proposition } from '../../db/types'
import { nouvelleSession } from '../../domain/approfondir/session'
import { oublierReplis } from '../filvert/replis'
import { oublierReprise } from './reprise'
import { attendreEtiquette } from '../../test/etiquette'

const J = (j: number) => `2026-12-${String(j).padStart(2, '0')}T10:00:00.000Z`
const LONGUE = 'Si rien n’existe après la mort, on ne peut y retrouver personne : '.repeat(5).trim()

beforeEach(async () => {
  window.location.hash = ''
  oublierReplis()
  oublierReprise()
  await db.open()
  await Promise.all(db.tables.map((t) => t.clear()))
})
afterEach(() => {
  window.location.hash = ''
})

const contra = (id: string, autre: string, extra: Partial<Proposition> = {}): Proposition => ({
  id,
  type: 'contradiction',
  texte: '',
  reponseVisee: 'a',
  autreReponse: autre,
  decision: null,
  modifiee: false,
  ...extra,
})

/** Alpha (n°1), Bêta sur « vie » ; Gamma (n°1) sur « machine » ; Delta supprimée. Session à 3/3 sur « vie ». */
async function demarrer(propositions: Proposition[]) {
  const reps = [
    { id: 'a', q: 'seed-vie', texte: 'Alpha' },
    { id: 'b', q: 'seed-vie', texte: 'Bêta' },
    { id: 'c', q: 'seed-machine', texte: 'Gamma' },
    { id: 'd', q: 'seed-machine', texte: 'Delta', supprimeLe: J(6) },
  ]
  await db.reponses.bulkAdd(
    reps.map((r, i) => ({ id: r.id, questionId: r.q, creeLe: J(i + 1), modifieLe: J(i + 1), ...(r.supprimeLe ? { supprimeLe: r.supprimeLe } : {}) })),
  )
  await db.reponseVersions.bulkAdd(reps.map((r, i) => ({ id: `v${r.id}`, reponseId: r.id, texte: r.texte, pourquoi: '', creeLe: J(i + 1) })))
  await db.classementVersions.bulkAdd([
    { id: 'c1', questionId: 'seed-vie', ordre: ['a', 'b', JSNP], ecartees: [], creeLe: J(5) },
    { id: 'c2', questionId: 'seed-machine', ordre: ['c', 'd', JSNP], ecartees: [], creeLe: J(5) },
  ])
  await db.sessions.put({
    ...nouvelleSession({ type: 'question', id: 'seed-vie' }, J(9)),
    inclureFilVert: true,
    etape: 3,
    texteColle: 'x',
    propositions,
  })
  window.location.hash = '#/approfondir'
  const u = userEvent.setup()
  render(<App />)
  await screen.findByRole('heading', { level: 1, name: 'Trier les propositions' })
  return u
}

const cartes = () => [...document.querySelectorAll<HTMLElement>('li.carte.prop')]

it('deux côtés non cliquables (réponse puis question), « contredit », « Pourquoi, selon l’IA » complet ; en-tête « Contradiction avec ton fil vert »', async () => {
  const u = await demarrer([contra('p1', 'c', { explication: LONGUE })])
  const [carte] = cartes()
  const c = within(carte)
  attendreEtiquette(carte, 'Contradiction avec ton fil vert', 'contradiction')
  expect(c.getByText('1 sur 1')).toBeInTheDocument()
  const cotes = carte.querySelectorAll('.citation-rep')
  expect(cotes).toHaveLength(2)
  // Aucun bouton ni lien dans les côtés : on ne sort pas au milieu du tri.
  for (const cote of cotes) expect(cote.querySelector('button, a')).toBeNull()
  expect(cotes[0].querySelector('strong')?.textContent?.replace(/\s/g, ' ')).toBe('Fil vert : « Alpha »')
  expect(cotes[0]).toHaveTextContent("Qu'est-ce que la vie ?")
  expect(cotes[1]).toHaveTextContent('« Gamma »')
  expect(cotes[1]).toHaveTextContent("L'être humain n'est-il qu'une machine biologique ?")
  expect(cotes[0].nextElementSibling).toHaveTextContent('contredit')
  expect(cotes[0].nextElementSibling?.querySelector('.ico, svg')).not.toBeNull()
  const p = carte.querySelector('.contra-pourquoi')!
  expect(p.textContent?.replace(/\s/g, ' ')).toBe(`Pourquoi, selon l'IA : ${LONGUE}`.replace(/\s/g, ' '))
  expect(p.closest('button')).toBeNull()
  // Plus de l'ancienne carte « Ta réponse « … » ⟷ « … » » ni de « — explication ».
  expect(carte.textContent).not.toMatch(/⟷|Ta réponse/)
  // Boutons du gabarit, sans « Tout accepter ».
  expect(c.getAllByRole('button').map((b) => b.textContent)).toEqual(['Rejeter', 'Marquer contredit'])
  expect(screen.queryByRole('button', { name: /Tout accepter/ })).not.toBeInTheDocument()
  // Après décision : ligne repliée existante.
  await u.click(c.getByRole('button', { name: 'Marquer contredit' }))
  expect(await screen.findByText(/« Alpha » ⟷ « Gamma »/)).toBeInTheDocument()
})

it('côté hors fil vert : texte normal sans pastille et « (hors fil vert) » ; « Marquer contredit » reste possible', async () => {
  await demarrer([contra('p1', 'b')])
  const [carte] = cartes()
  const cote = carte.querySelectorAll('.citation-rep')[1]
  expect(cote.querySelector('.point')).toBeNull()
  expect(cote.querySelector('strong')).not.toHaveClass('n1')
  expect(cote).toHaveTextContent('« Bêta »')
  expect(within(cote as HTMLElement).getByText('(hors fil vert)')).toBeInTheDocument()
  expect(carte.querySelector('.contra-pourquoi')).toBeNull()
  expect(within(carte).getByRole('button', { name: 'Marquer contredit' })).toBeEnabled()
})

it('réponse supprimée : « Réponse supprimée », « Marquer contredit » désactivé et décrit par « Une des deux réponses n’existe plus. »', async () => {
  await demarrer([contra('p1', 'd', { explication: 'x' })])
  const [carte] = cartes()
  expect(carte.querySelectorAll('.citation-rep')[1]).toHaveTextContent('Réponse supprimée')
  expect(carte.querySelectorAll('.citation-rep')[1]).not.toHaveTextContent('Delta')
  const marquer = within(carte).getByRole('button', { name: 'Marquer contredit' })
  expect(marquer).toBeDisabled()
  expect(marquer).toHaveAccessibleDescription('Une des deux réponses n’existe plus.')
})

it('« existe déjà » : étiquette et seul bouton « Rejeter »', async () => {
  await demarrer([contra('p1', 'c', { existeDeja: true })])
  const c = within(cartes()[0])
  expect(c.getByText('existe déjà')).toBeInTheDocument()
  expect(c.getAllByRole('button').map((b) => b.textContent)).toEqual(['Rejeter'])
})
