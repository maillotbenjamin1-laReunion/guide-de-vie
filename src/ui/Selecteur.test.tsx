import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { JSNP, RACINE } from '../db/types'
import { construireEtat, type Etat } from '../domain/etat'
import { choixPour, MAX_CHOIX, reponsesSansRequete } from './choix'
import { FournisseurEtat } from './Donnees'
import { SelecteurQuestion, SelecteurReponse } from './Selecteur'

const J = (j: number) => `2026-12-${String(j).padStart(2, '0')}T10:00:00.000Z`

/** q1 (grande question, n°1 = r1), q2 (hors grandes questions, n°1 = r3) ; r2 classée n°2 de q1. */
function etat(): Etat {
  return construireEtat({
    questions: [
      { id: 'q1', texte: 'Qu’est-ce que la raison ?', creeLe: J(1), modifieLe: J(1) },
      { id: 'q2', texte: 'Autre question sur la raison', creeLe: J(1), modifieLe: J(1) },
    ],
    rattachements: [{ id: `${RACINE}>q1`, questionId: 'q1', parentId: RACINE, ordre: 0, creeLe: J(1), modifieLe: J(1) }],
    reponses: [
      { id: 'r1', questionId: 'q1', creeLe: J(2), modifieLe: J(2) },
      { id: 'r2', questionId: 'q1', creeLe: J(3), modifieLe: J(3) },
      { id: 'r3', questionId: 'q2', creeLe: J(4), modifieLe: J(4) },
    ],
    reponseVersions: [
      { id: 'v1', reponseId: 'r1', texte: 'La raison est un outil', pourquoi: '', creeLe: J(2) },
      { id: 'v2', reponseId: 'r2', texte: 'La raison raisonne toujours', pourquoi: '', creeLe: J(3) },
      { id: 'v3', reponseId: 'r3', texte: 'Une raison parmi d’autres', pourquoi: '', creeLe: J(4) },
    ],
    classementVersions: [
      { id: 'c1', questionId: 'q1', ordre: ['r1', 'r2', JSNP], ecartees: [], creeLe: J(5) },
      { id: 'c2', questionId: 'q2', ordre: ['r3', JSNP], ecartees: [], creeLe: J(5) },
    ],
  })
}

/** Comme dans l'appli, `#vue` et `#feuilles` existent avant l'ouverture d'une feuille. */
function monter(el: React.ReactNode, e: Etat = etat()) {
  const coquille = document.createElement('div')
  coquille.innerHTML = '<div id="vue"></div><div id="feuilles"></div>'
  document.body.append(coquille)
  onTestFinished(() => coquille.remove())
  return render(<FournisseurEtat instantane={{ etat: e, modifsDepuisSauvegarde: 0 }}>{el}</FournisseurEtat>)
}

describe('choix (logique des sélecteurs)', () => {
  it('sans requête : réponses du fil vert d’abord, puis les plus récentes ; exclusions respectées', () => {
    expect(reponsesSansRequete(etat(), new Set())).toEqual(['r1', 'r3', 'r2'])
    expect(reponsesSansRequete(etat(), new Set(['r1']))).toEqual(['r3', 'r2'])
  })

  it('avec requête : même moteur, fil vert en tête, 25 au plus', () => {
    const ids = choixPour(etat(), 'reponse', 'raison', new Set()).map((c) => c.id)
    expect(ids[0]).toBe('r1')
    expect(ids.sort()).toEqual(['r1', 'r2', 'r3'])
    expect(choixPour(etat(), 'reponse', 'raisno', new Set(['r1'])).map((c) => c.id).sort()).toEqual(['r2', 'r3'])
    expect(choixPour(etat(), 'question', 'autre', new Set()).map((c) => c.id)).toEqual(['q2'])
    expect(MAX_CHOIX).toBe(25)
  })

  it('questions sans requête : grandes questions d’abord', () => {
    expect(choixPour(etat(), 'question', '', new Set()).map((c) => c.id)).toEqual(['q1', 'q2'])
  })
})

describe('SelecteurReponse', () => {
  it('feuille avec champ focalisé, résultats surlignés, choix et annulation', async () => {
    const u = userEvent.setup()
    const onChoisir = vi.fn()
    const onFermer = vi.fn()
    monter(<SelecteurReponse titre="Contredit quelle réponse ?" exclure={['r2']} onChoisir={onChoisir} onFermer={onFermer} />)
    const f = screen.getByRole('dialog', { name: 'Contredit quelle réponse ?' })
    const champ = within(f).getByRole('searchbox', { name: 'Chercher une réponse' })
    expect(champ).toHaveFocus()
    // Sans requête : fil vert d'abord (pastille), r2 exclue.
    const lignes = () => within(f).getAllByRole('button').filter((b) => b.classList.contains('ligne-lien'))
    expect(lignes().map((b) => b.textContent?.replace(/\s/g, ' '))).toEqual([
      expect.stringContaining('Fil vert : « La raison est un outil »'),
      expect.stringContaining('« Une raison parmi d’autres »'),
    ])
    expect(lignes()[0]).toHaveTextContent('n°1')

    await u.type(champ, 'autres')
    await waitFor(() => expect(lignes()).toHaveLength(1))
    expect(lignes()[0].querySelector('mark')).toHaveTextContent('autres')
    await u.click(lignes()[0])
    expect(onChoisir).toHaveBeenCalledWith('r3')

    await u.clear(champ)
    await u.type(champ, 'xyzzy')
    expect(await within(f).findByText('Aucune réponse trouvée.')).toBeInTheDocument()
    await u.click(within(f).getByRole('button', { name: 'Annuler' }))
    expect(onFermer).toHaveBeenCalled()
  })

  it('Échap ferme (feuille non bloquante)', async () => {
    const u = userEvent.setup()
    const onFermer = vi.fn()
    monter(<SelecteurReponse titre="Soutenir quelle réponse ?" onChoisir={() => {}} onFermer={onFermer} />)
    await u.keyboard('{Escape}')
    expect(onFermer).toHaveBeenCalled()
  })
})

describe('SelecteurQuestion', () => {
  it('cherche les questions avec tolérance aux fautes', async () => {
    const u = userEvent.setup()
    const onChoisir = vi.fn()
    monter(<SelecteurQuestion titre="Ranger aussi sous…" onChoisir={onChoisir} onFermer={() => {}} />)
    const f = screen.getByRole('dialog', { name: 'Ranger aussi sous…' })
    await u.type(within(f).getByRole('searchbox', { name: 'Chercher une question' }), 'qeustion')
    // Seule q2 contient « question » ; le mot est surligné malgré la faute.
    await waitFor(() => expect(within(f).queryByRole('button', { name: /Qu’est-ce que la raison/ })).not.toBeInTheDocument())
    const b = within(f).getByRole('button', { name: /Autre question sur la raison/ })
    expect(b.querySelector('mark')).toHaveTextContent('question')
    await u.click(b)
    expect(onChoisir).toHaveBeenCalledWith('q2')
  })
})
