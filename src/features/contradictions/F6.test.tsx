/**
 * F6 (C1) : ligne « Contradictions (N) » du Fil vert (CA-101), écran Contradictions (état vide, hors fil vert,
 * « Pourquoi, selon l'IA », CA-102 à CA-104), « Pourquoi » sur la vue réponse et dans l'alerte (CA-104).
 */
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { App } from '../../App'
import { db } from '../../db/schema'
import { JSNP, type Contradiction } from '../../db/types'
import { CLE_SEED_FAIT } from '../../domain/seed'

const J = (j: number) => `2026-12-${String(j).padStart(2, '0')}T10:00:00.000Z`
const DEFINITION = /^Une contradiction, ce sont deux réponses de ton fil vert qui ne peuvent pas être vraies en même temps\./
const A_LA_MAIN = /^À la main\s:\souvre une réponse, puis touche «\sMarquer une contradiction\s»\.$/
const OU_A_LA_MAIN = /^Ou à la main\s:\souvre une réponse, puis touche «\sMarquer une contradiction\s»\.$/
const AIDE_IA = /^Une IA relit tout ton fil vert et te propose des paires\s;\stu choisis\.$/
const MOINS_DE_DEUX = /^Il faut au moins 2 réponses dans ton fil vert/

beforeEach(async () => {
  window.location.hash = ''
  sessionStorage.clear()
  await db.open()
  await Promise.all(db.tables.map((t) => t.clear()))
})
afterEach(() => {
  window.location.hash = ''
})

type Lien = [string, string, string?]

/**
 * « Qu'est-ce que la vie ? » : Alpha (n°1), Bêta ; « machine ? » : Gamma (n°1) (sauf `sansGamma`). Fil vert : Alpha,
 * Gamma. Liens donnés avec leur note éventuelle.
 */
async function demarrer(hash: string, liens: Lien[] = [], { sansGamma = false } = {}) {
  const reps = [
    { id: 'a', q: 'seed-vie', texte: 'Alpha' },
    { id: 'b', q: 'seed-vie', texte: 'Bêta' },
    ...(sansGamma ? [] : [{ id: 'g', q: 'seed-machine', texte: 'Gamma' }]),
  ]
  await db.reponses.bulkAdd(reps.map((r, i) => ({ id: r.id, questionId: r.q, creeLe: J(i + 1), modifieLe: J(i + 1) })))
  await db.reponseVersions.bulkAdd(reps.map((r, i) => ({ id: `v${r.id}`, reponseId: r.id, texte: r.texte, pourquoi: '', creeLe: J(i + 1) })))
  await db.classementVersions.bulkAdd([
    { id: 'c-vie', questionId: 'seed-vie', ordre: ['a', 'b', JSNP], ecartees: [], creeLe: J(4) },
    ...(sansGamma ? [] : [{ id: 'c-machine', questionId: 'seed-machine', ordre: ['g', JSNP], ecartees: [], creeLe: J(4) }]),
  ])
  await db.contradictions.bulkAdd(
    liens.map(([x, y, note], i): Contradiction => ({
      id: x < y ? `${x}~${y}` : `${y}~${x}`,
      a: x < y ? x : y,
      b: x < y ? y : x,
      ...(note ? { note, via: 'approfondir' as const } : {}),
      creeLe: J(5 + i),
      modifieLe: J(5 + i),
    })),
  )
  window.location.hash = hash
  const u = userEvent.setup()
  render(<App />)
  return u
}

const nav = () => within(screen.getByRole('navigation', { name: 'Navigation principale' }))
const texte = (e: Element | null) => (e?.textContent ?? '').replace(/\s/g, ' ')

describe('ligne « Contradictions (N) » du Fil vert (CA-101, CA-31)', () => {
  it('à 0 : discrète, sans triangle, juste sous l’intro et avant « Ta vérité » ; ouvre l’écran', async () => {
    const u = await demarrer('#/filvert')
    const ligne = await screen.findByRole('button', { name: 'Contradictions : aucune' })
    expect(texte(ligne)).toBe('Contradictions (0)')
    expect(ligne.querySelector('.attention')).toBeNull()
    expect(ligne.closest('.ligne-contra')).not.toHaveClass('a-trancher')
    // Ordre : intro, ligne, puis le reste ; jamais de bandeau sur cet onglet.
    const intro = screen.getByText(/^Ce que je pense aujourd'hui/)
    expect(intro.nextElementSibling).toBe(ligne.closest('.ligne-contra'))
    expect(screen.queryByRole('button', { name: 'Voir les contradictions' })).not.toBeInTheDocument()
    await u.click(ligne)
    expect(await screen.findByRole('heading', { level: 1, name: 'Contradictions (0)' })).toBeInTheDocument()
  })

  it('à N ≥ 1 : triangle, « · à trancher », fond d’alerte ; pas de bandeau ici, mais toujours sur l’Accueil', async () => {
    const u = await demarrer('#/filvert', [['a', 'g']])
    const ligne = await screen.findByRole('button', { name: 'Contradictions : 1 à trancher' })
    expect(texte(ligne).trim()).toBe('Contradictions (1) · à trancher')
    expect(ligne.querySelector('.attention')).not.toBeNull()
    expect(ligne.closest('.ligne-contra')).toHaveClass('a-trancher')
    expect(screen.queryByText('1 contradiction à trancher')).not.toBeInTheDocument()
    await u.click(nav().getByRole('button', { name: 'Accueil' }))
    expect(await screen.findByText('1 contradiction à trancher')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Contradictions :/ })).not.toBeInTheDocument()
  })

  it('présente même sans grande question (fil vert vide)', async () => {
    await db.meta.put({ cle: CLE_SEED_FAIT, valeur: J(1) })
    window.location.hash = '#/filvert'
    render(<App />)
    expect(await screen.findByRole('button', { name: 'Contradictions : aucune' })).toBeInTheDocument()
    expect(screen.getByText(/^Pas encore de grande question/)).toBeInTheDocument()
  })

  it('absente d’une branche du fil vert', async () => {
    await demarrer('#/filvert/seed-vie')
    await screen.findByRole('heading', { level: 1, name: /^Fil vert\s:/ })
    expect(screen.queryByRole('button', { name: /^Contradictions :/ })).not.toBeInTheDocument()
  })
})

describe('écran Contradictions (CA-102, CA-103, CA-104)', () => {
  it('état vide, fil vert ≥ 2 réponses : définition + deux exemples, « Deux façons d’en trouver » (bouton plein, aide, à la main)', async () => {
    await demarrer('#/contradictions')
    await screen.findByRole('heading', { level: 1, name: 'Contradictions (0)' })
    const note = screen.getByText(DEFINITION).closest('.note')!
    const p = [...note.querySelectorAll('p')].map(texte)
    expect(p).toHaveLength(3)
    expect(p[1]).toMatch(/^Contradiction : « Il n'y a rien après la mort » et « Je retrouverai mes proches après ma mort »\. Si l'une est vraie, l'autre est fausse\.$/)
    expect(p[2]).toMatch(/^Simple tension : « Il faut dire la vérité » et « Il faut protéger ceux qu'on aime »\. Elles tirent parfois en sens contraires, mais les deux peuvent être vraies\.$/)
    expect([...note.querySelectorAll('strong')].map(texte)).toEqual(['Contradiction :', 'Simple tension :'])
    // F6 C2 (CA-102, DF3) : titre, bouton plein décrit par l'aide, puis la façon « à la main », dans cet ordre.
    const titre = screen.getByRole('heading', { level: 2, name: 'Deux façons d’en trouver'.replace('’', "'") })
    const bouton = screen.getByRole('button', { name: 'Chercher avec l’IA'.replace('’', "'") })
    expect(bouton).toHaveClass('btn-principal')
    expect(bouton).toHaveAccessibleDescription(AIDE_IA)
    const aLaMain = screen.getByText(A_LA_MAIN)
    expect(note.compareDocumentPosition(titre) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(titre.compareDocumentPosition(bouton) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(bouton.compareDocumentPosition(aLaMain) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.queryByText(/En trouver d/)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Hors fil vert/ })).not.toBeInTheDocument()
  })

  it('fil vert < 2 réponses : définition seule puis la note, ni exemples ni ligne « à la main »', async () => {
    await demarrer('#/contradictions', [], { sansGamma: true })
    await screen.findByRole('heading', { level: 1, name: 'Contradictions (0)' })
    expect(screen.getByText(DEFINITION)).toBeInTheDocument()
    expect(screen.getByText(MOINS_DE_DEUX)).toBeInTheDocument()
    expect(screen.queryByText(/Simple tension/)).not.toBeInTheDocument()
    expect(screen.queryByText(A_LA_MAIN)).not.toBeInTheDocument()
    expect(screen.queryByText(/Deux façons d/)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Chercher avec l/ })).not.toBeInTheDocument()
  })

  it('avec paires : nouvelle intro, « Pourquoi, selon l’IA » seulement si le lien en a un, ordre liste → « En trouver d’autres » → hors fil vert', async () => {
    await demarrer('#/contradictions', [
      ['a', 'g', 'Si rien\nn’existe, personne.'],
      ['b', 'g'],
    ])
    await screen.findByRole('heading', { level: 1, name: 'Contradictions (1)' })
    expect(screen.getByText(/^Chaque paire\s:\sdeux réponses de ton fil vert/)).toBeInTheDocument()
    const pourquoi = document.querySelectorAll('.contra-pourquoi')
    expect(pourquoi).toHaveLength(1)
    expect(texte(pourquoi[0])).toBe('Pourquoi, selon l\'IA : Si rien n’existe, personne.')
    expect(pourquoi[0].closest('button')).toBeNull()
    const liste = document.querySelector('.liste-contra')!
    // Chaque paire active porte son id (défilement après « Chercher avec l'IA », I7).
    expect(liste.querySelector('li')).toHaveAttribute('data-contra', 'a~g')
    const autres = screen.getByRole('heading', { level: 2, name: "En trouver d'autres" })
    const bouton = screen.getByRole('button', { name: "Chercher avec l'IA" })
    expect(bouton).not.toHaveClass('btn-principal')
    expect(bouton).toHaveAccessibleDescription(AIDE_IA)
    expect(liste.compareDocumentPosition(autres) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    const aLaMain = screen.getByText(OU_A_LA_MAIN)
    expect(screen.queryByText(/Deux façons d/)).not.toBeInTheDocument()
    const hors = screen.getByRole('button', { name: 'Hors fil vert (1)' })
    expect(liste.compareDocumentPosition(aLaMain) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(aLaMain.compareDocumentPosition(hors) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.queryByText(DEFINITION)).not.toBeInTheDocument()
  })

  it('« Hors fil vert (N) » : repliée par défaut, en dernier, état gardé pour la session ; sans triangle ni « Revoir »', async () => {
    const u = await demarrer('#/contradictions', [['b', 'g', 'Parce que.']])
    await screen.findByRole('heading', { level: 1, name: 'Contradictions (0)' })
    const bouton = screen.getByRole('button', { name: 'Hors fil vert (1)' })
    expect(bouton).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText(/Elles ne comptent pas/)).not.toBeInTheDocument()
    // Après l'état vide.
    expect(screen.getByText(A_LA_MAIN).compareDocumentPosition(bouton) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    await u.click(bouton)
    expect(bouton).toHaveAttribute('aria-expanded', 'true')
    const section = bouton.closest('section')!
    expect(within(section).getByText(/^Elles ne comptent pas tant qu'une des deux réponses/)).toBeInTheDocument()
    expect(within(section).getByRole('button', { name: /« Bêta ».*n°2 \(hors fil vert\)/ })).toBeInTheDocument()
    expect(within(section).getByRole('button', { name: /^Fil vert :\s*« Gamma »/ })).toBeInTheDocument()
    expect(section.querySelector('.attention')).toBeNull()
    expect(within(section).queryByRole('button', { name: /^Revoir/ })).not.toBeInTheDocument()
    expect(within(section).queryByText(/à trancher/)).not.toBeInTheDocument()
    expect(texte(section.querySelector('.contra-pourquoi'))).toBe("Pourquoi, selon l'IA : Parce que.")
    expect(sessionStorage.getItem('guide-de-vie:contra-hors-fil-vert')).toBe('ouvert')
  })

  it('« Ce n’est plus une contradiction » hors fil vert : retiré, focus sur la section, ou sur le titre quand elle disparaît', async () => {
    sessionStorage.setItem('guide-de-vie:contra-hors-fil-vert', 'ouvert')
    const u = await demarrer('#/contradictions', [
      ['b', 'g'],
      ['a', 'b'],
    ])
    await screen.findByRole('heading', { level: 1, name: 'Contradictions (0)' })
    expect(screen.getByRole('button', { name: 'Hors fil vert (2)' })).toHaveAttribute('aria-expanded', 'true')
    await u.click(screen.getByRole('button', { name: "Ce n'est plus une contradiction : « Bêta » et « Gamma »" }))
    expect(await screen.findByText('Lien « contredit » retiré')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Hors fil vert (1)' })).toHaveFocus())
    expect((await db.contradictions.get('b~g'))?.supprimeLe).toBeTruthy()
    await u.click(screen.getByRole('button', { name: "Ce n'est plus une contradiction : « Alpha » et « Bêta »" }))
    await waitFor(() => expect(screen.queryByRole('button', { name: /^Hors fil vert/ })).not.toBeInTheDocument())
    expect(screen.getByRole('heading', { level: 1, name: 'Contradictions (0)' })).toHaveFocus()
  })
})

describe('« Pourquoi, selon l’IA » ailleurs (CA-104)', () => {
  it('vue réponse : sous le lien, avant « Ce n’est plus une contradiction » ; absent sans note', async () => {
    await demarrer('#/r/g', [['a', 'g', 'Raison de l’IA.'], ['b', 'g']])
    await screen.findByRole('heading', { level: 1, name: 'Gamma' })
    const items = [...document.querySelectorAll('.liste-contredit > li')]
    expect(items).toHaveLength(2)
    const avec = items.find((li) => li.textContent?.includes('Alpha'))!
    const sans = items.find((li) => li.textContent?.includes('Bêta'))!
    const p = avec.querySelector('.contra-pourquoi')!
    expect(texte(p)).toBe("Pourquoi, selon l'IA : Raison de l’IA.")
    expect(p.previousElementSibling?.tagName).toBe('BUTTON')
    expect(p.nextElementSibling).toHaveTextContent("Ce n'est plus une contradiction")
    expect(sans.querySelector('.contra-pourquoi')).toBeNull()
  })

  it('alerte CA-37 : sous la seconde citation quand le lien présenté a une note (lien hors fil vert qui devient actif)', async () => {
    const u = await demarrer('#/q/seed-vie', [['b', 'g', 'Elles s’excluent.']])
    await screen.findByRole('heading', { level: 1, name: "Qu'est-ce que la vie ?" })
    await u.click(screen.getByRole('button', { name: 'Réordonner' }))
    const f = screen.getByRole('dialog', { name: 'Réordonner' })
    await u.click(within(f).getByRole('button', { name: 'Monter « Bêta »' }))
    await u.click(within(f).getByRole('button', { name: 'Terminé' }))
    await u.click(within(screen.getByRole('dialog', { name: 'Tu as changé ton classement' })).getByRole('button', { name: 'Passer' }))
    const alerte = await screen.findByRole('alertdialog', { name: 'Contradiction dans ton fil vert' })
    const p = alerte.querySelector('.contra-pourquoi')!
    expect(texte(p)).toBe("Pourquoi, selon l'IA : Elles s’excluent.")
    const citations = alerte.querySelectorAll('.citation-rep')
    expect(citations[1].nextElementSibling).toBe(p)
  })

  it('alerte CA-37 sans note : aucune ligne « Pourquoi »', async () => {
    const u = await demarrer('#/q/seed-vie', [['b', 'g']])
    await screen.findByRole('heading', { level: 1, name: "Qu'est-ce que la vie ?" })
    await u.click(screen.getByRole('button', { name: 'Réordonner' }))
    const f = screen.getByRole('dialog', { name: 'Réordonner' })
    await u.click(within(f).getByRole('button', { name: 'Monter « Bêta »' }))
    await u.click(within(f).getByRole('button', { name: 'Terminé' }))
    await u.click(within(screen.getByRole('dialog', { name: 'Tu as changé ton classement' })).getByRole('button', { name: 'Passer' }))
    const alerte = await screen.findByRole('alertdialog')
    expect(alerte.querySelector('.contra-pourquoi')).toBeNull()
  })
})
