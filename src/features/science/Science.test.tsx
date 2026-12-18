import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { App } from '../../App'
import { db } from '../../db/schema'
import { JSNP, type EvaluationScience } from '../../db/types'
import { oublierReplis } from '../filvert/replis'

const J = (j: number) => `2026-12-${String(j).padStart(2, '0')}T10:00:00.000Z`
const VIE = "Qu'est-ce que la vie ?"

beforeEach(async () => {
  window.location.hash = ''
  oublierReplis()
  await db.open()
  await Promise.all(db.tables.map((t) => t.clear()))
})
afterEach(() => {
  window.location.hash = ''
})

const ev = (p: Partial<EvaluationScience> & { id: string; cibleId: string }): EvaluationScience => ({
  cible: 'reponse',
  niveau: 'debattu',
  justification: '',
  sources: [],
  origine: 'manuel',
  creeLe: J(5),
  ...p,
})

/** « Qu'est-ce que la vie ? » : Alpha (n°1), Bêta. */
async function demarrer(hash: string, evaluations: EvaluationScience[] = []) {
  const reps = [
    { id: 'a', texte: 'Alpha' },
    { id: 'b', texte: 'Bêta' },
  ]
  await db.reponses.bulkAdd(reps.map((r, i) => ({ id: r.id, questionId: 'seed-vie', creeLe: J(i + 1), modifieLe: J(i + 1) })))
  await db.reponseVersions.bulkAdd(reps.map((r, i) => ({ id: `v${r.id}`, reponseId: r.id, texte: r.texte, pourquoi: '', creeLe: J(i + 1) })))
  await db.classementVersions.add({ id: 'c', questionId: 'seed-vie', ordre: ['a', 'b', JSNP], ecartees: [], creeLe: J(3) })
  if (evaluations.length) await db.evaluationsScience.bulkAdd(evaluations)
  window.location.hash = hash
  const u = userEvent.setup()
  render(<App />)
  return u
}

const carte = () => screen.getByRole('region', { name: "Ce qu'en dit la science" })

describe('fiche réponse : carte « Ce qu’en dit la science » (CA-S1)', () => {
  it('non évaluée : « Non évalué », la question d’aide et « Évaluer »', async () => {
    await demarrer('#/r/a')
    await screen.findByRole('heading', { level: 1, name: 'Alpha' })
    const c = within(carte())
    expect(c.getByText('Non évalué')).toBeInTheDocument()
    expect(c.getByText('Est-ce établi par la science, débattu, ou hors de son champ ?')).toBeInTheDocument()
    expect(c.getByRole('button', { name: 'Évaluer' })).toBeInTheDocument()
    expect(c.queryByRole('button', { name: /Historique de l'évaluation/ })).not.toBeInTheDocument()
  })

  it('évaluer : niveau, justification, source ; nouvelle évaluation datée, toast, historique', async () => {
    const u = await demarrer('#/r/a')
    await screen.findByRole('heading', { level: 1, name: 'Alpha' })
    await u.click(within(carte()).getByRole('button', { name: 'Évaluer' }))
    const f = within(screen.getByRole('dialog', { name: "Ce qu'en dit la science" }))
    // Aucun niveau : « Enregistrer » désactivé, avec l'explication.
    expect(f.getByRole('button', { name: 'Enregistrer' })).toBeDisabled()
    expect(f.getByText('Choisis un niveau pour enregistrer.')).toBeInTheDocument()
    expect(f.getAllByRole('radio')).toHaveLength(7)
    expect(f.getByText('Ex. : le feu brûle la peau.')).toBeInTheDocument()
    await u.click(f.getByRole('radio', { name: /^Établi/ }))
    await u.type(f.getByLabelText(/^Justification/), 'Physique de base.')
    await u.click(f.getByRole('button', { name: 'Ajouter une source' }))
    const texte = f.getByLabelText('Source 1 : auteur, titre, année')
    await waitFor(() => expect(texte).toHaveFocus())
    await u.type(texte, 'Manuel de physique, 2020')
    // « Vérifier » : Google Scholar, nouvel onglet, sans référent.
    const verifier = f.getByRole('link', { name: 'Vérifier la source 1 sur Google Scholar' })
    expect(verifier).toHaveAttribute('href', 'https://scholar.google.com/scholar?q=Manuel%20de%20physique%2C%202020')
    expect(verifier).toHaveAttribute('target', '_blank')
    expect(verifier).toHaveAttribute('rel', 'noopener noreferrer')
    await u.type(f.getByLabelText(/^Lien/), 'https://exemple.org/physique')
    await u.click(f.getByRole('button', { name: 'Enregistrer' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(await screen.findByRole('status', { hidden: true }, { timeout: 2000 })).toBeInTheDocument()
    await waitFor(() => expect(screen.getAllByText('Évaluation enregistrée').length).toBeGreaterThan(0))
    const c = within(carte())
    expect(c.getByText('Établi')).toBeInTheDocument()
    expect(c.getByText('« Physique de base. »')).toBeInTheDocument()
    const lien = c.getByRole('link', { name: /Manuel de physique, 2020/ })
    expect(lien).toHaveAttribute('href', 'https://exemple.org/physique')
    expect(lien).toHaveAttribute('rel', 'noopener noreferrer')
    expect(lien).toHaveAttribute('target', '_blank')
    expect(c.getByText('✓ vérifiée')).toBeInTheDocument()
    expect(c.getByText(/^Par toi · /)).toBeInTheDocument()
    expect(c.getByRole('button', { name: 'Mettre à jour' })).toBeInTheDocument()
    const evals = await db.evaluationsScience.toArray()
    expect(evals).toHaveLength(1)
    expect(evals[0]).toMatchObject({ cibleId: 'a', niveau: 'etabli', origine: 'manuel', justification: 'Physique de base.' })
    // Historique de la réponse.
    expect(screen.getByText(/science : évaluée « Établi »/)).toBeInTheDocument()
  })

  it('lien de source refusé s’il ne commence pas par http(s) : message sous le champ, rien n’est écrit', async () => {
    const u = await demarrer('#/r/a')
    await screen.findByRole('heading', { level: 1, name: 'Alpha' })
    await u.click(within(carte()).getByRole('button', { name: 'Évaluer' }))
    const f = within(screen.getByRole('dialog', { name: "Ce qu'en dit la science" }))
    await u.click(f.getByRole('radio', { name: /^Débattu/ }))
    await u.click(f.getByRole('button', { name: 'Ajouter une source' }))
    await u.type(f.getByLabelText('Source 1 : auteur, titre, année'), 'X')
    await u.type(f.getByLabelText(/^Lien/), 'javascript:alert(1)')
    await u.click(f.getByRole('button', { name: 'Enregistrer' }))
    const champ = f.getByLabelText(/^Lien/)
    expect(champ).toHaveAttribute('aria-invalid', 'true')
    expect(champ).toHaveAccessibleDescription('Le lien doit commencer par https:// ou http://')
    expect(champ).toHaveFocus()
    expect(await db.evaluationsScience.count()).toBe(0)
    // Feuille bloquante (quelque chose a été saisi) : Échap ne la ferme pas.
    await u.keyboard('{Escape}')
    expect(screen.getByRole('dialog', { name: "Ce qu'en dit la science" })).toBeInTheDocument()
    // Retirer la source puis enregistrer.
    await u.click(f.getByRole('button', { name: 'Retirer la source 1' }))
    await u.click(f.getByRole('button', { name: 'Enregistrer' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(await db.evaluationsScience.count()).toBe(1)
  })

  it('n°1 du fil vert évaluée « Contredit » : avertissement doux (toast et note sur la fiche)', async () => {
    const u = await demarrer('#/r/a')
    await screen.findByRole('heading', { level: 1, name: 'Alpha' })
    await u.click(within(carte()).getByRole('button', { name: 'Évaluer' }))
    const f = within(screen.getByRole('dialog', { name: "Ce qu'en dit la science" }))
    await u.click(f.getByRole('radio', { name: /^Contredit par les preuves/ }))
    await u.click(f.getByRole('button', { name: 'Enregistrer' }))
    const phrase = 'Cette réponse de ton fil vert va contre les preuves disponibles. Tu peux la garder : c’est ton choix.'
    await waitFor(() => expect(screen.getAllByText(phrase)).toHaveLength(2))
    expect(within(carte()).getByText(phrase)).toBeInTheDocument()
    // Le classement n'a pas changé (CA-S4).
    const cl = await db.classementVersions.toArray()
    expect(cl).toHaveLength(1)
  })

  it('réponse hors fil vert évaluée « Contredit » : pas d’avertissement', async () => {
    const u = await demarrer('#/r/b')
    await screen.findByRole('heading', { level: 1, name: 'Bêta' })
    await u.click(within(carte()).getByRole('button', { name: 'Évaluer' }))
    const f = within(screen.getByRole('dialog', { name: "Ce qu'en dit la science" }))
    await u.click(f.getByRole('radio', { name: /^Contredit par les preuves/ }))
    await u.click(f.getByRole('button', { name: 'Enregistrer' }))
    await waitFor(() => expect(screen.getAllByText('Évaluation enregistrée').length).toBeGreaterThan(0))
    expect(screen.queryByText(/va contre les preuves disponibles/)).not.toBeInTheDocument()
  })

  it('à revoir après modification du texte ; source non vérifiée : Vérifier puis « J’ai vérifié »', async () => {
    const u = await demarrer('#/r/a', [
      ev({ id: 'e1', cibleId: 'a', niveau: 'hypothese', creeLe: J(4), origine: 'ia', sources: [{ texte: 'Goff, 2019', verifiee: false }] }),
    ])
    await db.reponseVersions.add({ id: 'va2', reponseId: 'a', texte: 'Alpha modifiée', pourquoi: '', creeLe: J(6) })
    await screen.findByRole('heading', { level: 1, name: 'Alpha modifiée' })
    const c = within(carte())
    expect(c.getByText('Évaluée avant la dernière modification du texte — à revoir ?')).toBeInTheDocument()
    expect(c.getByText(/^Proposé par l’IA · /)).toBeInTheDocument()
    expect(c.getByText('non vérifiée')).toBeInTheDocument()
    const verifier = c.getByRole('link', { name: 'Vérifier « Goff, 2019 » sur Google Scholar' })
    expect(verifier).toHaveAttribute('rel', 'noopener noreferrer')
    expect(c.queryByRole('button', { name: "J'ai vérifié la source 1" })).not.toBeInTheDocument()
    verifier.addEventListener('click', (e) => e.preventDefault())
    await u.click(verifier)
    await u.click(c.getByRole('button', { name: "J'ai vérifié la source 1" }))
    await waitFor(() => expect(within(carte()).getByText('✓ vérifiée')).toBeInTheDocument())
    const evals = await db.evaluationsScience.toArray()
    expect(evals).toHaveLength(2)
    expect(evals.find((e) => e.id === 'e1')!.sources[0].verifiee).toBe(false)
    // Historique de l'évaluation (2), replié.
    const h = within(carte()).getByRole('button', { name: "Historique de l'évaluation (2)" })
    expect(h).toHaveAttribute('aria-expanded', 'false')
    await u.click(h)
    expect(h).toHaveAttribute('aria-expanded', 'true')
  })

  it('un lien de source non http(s) en base n’est jamais rendu comme lien', async () => {
    await demarrer('#/r/a', [ev({ id: 'e1', cibleId: 'a', sources: [{ texte: 'Piège', url: 'javascript:alert(1)', verifiee: true }] })])
    await screen.findByRole('heading', { level: 1, name: 'Alpha' })
    expect(within(carte()).getByText('Piège')).toBeInTheDocument()
    expect(within(carte()).queryByRole('link', { name: /Piège/ })).not.toBeInTheDocument()
  })
})

describe('variantes compactes (CA-S7) et « Ta vérité » (CA-S8)', () => {
  it('vue question : « Science : Débattu » dans la ligne méta ; rien pour une réponse non évaluée', async () => {
    await demarrer('#/q/seed-vie', [ev({ id: 'e1', cibleId: 'a', niveau: 'debattu' })])
    await screen.findByRole('heading', { level: 1, name: VIE })
    const metas = document.querySelectorAll('.rep-meta')
    expect(metas).toHaveLength(1)
    expect(metas[0].textContent).toBe('Science : Débattu')
  })

  it('fil vert : indicateur compact sous la n°1, « Contredit par les preuves » en long ; résumé « Ta vérité »', async () => {
    await db.reponses.add({ id: 'g', questionId: 'seed-machine', creeLe: J(1), modifieLe: J(1) })
    await db.reponseVersions.add({ id: 'vg', reponseId: 'g', texte: 'Gamma', pourquoi: '', creeLe: J(1) })
    await db.reponses.add({ id: 'h', questionId: 'seed-conscience', creeLe: J(1), modifieLe: J(1) })
    await db.reponseVersions.add({ id: 'vh', reponseId: 'h', texte: 'Hêtre', pourquoi: '', creeLe: J(1) })
    await db.classementVersions.bulkAdd([
      { id: 'cg', questionId: 'seed-machine', ordre: ['g', JSNP], ecartees: [], creeLe: J(3) },
      { id: 'ch', questionId: 'seed-conscience', ordre: ['h', JSNP], ecartees: [], creeLe: J(3) },
    ])
    const u = await demarrer('#/', [
      ev({ id: 'e1', cibleId: 'a', niveau: 'contraire' }),
      ev({ id: 'e2', cibleId: 'g', niveau: 'hors_science' }),
      ev({ id: 'e3', cibleId: 'b', niveau: 'etabli' }), // hors fil vert : ne compte pas
    ])
    await u.click(await screen.findByRole('button', { name: 'Fil vert' }))
    await screen.findByRole('heading', { level: 1, name: 'Fil vert' })
    expect(screen.getByRole('button', { name: /^Fil vert :\s*Alpha\s+Science :\s*Contredit par les preuves$/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Fil vert :\s*Gamma\s+Science :\s*Hors science$/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Fil vert :\s*Hêtre$/ })).toBeInTheDocument()
    const tv = within(screen.getByRole('region', { name: 'Ta vérité' }))
    expect(tv.getByText('Ce qu’en dit la science sur tes 3 réponses du fil vert'.replace('’', "'"))).toBeInTheDocument()
    expect(tv.getAllByRole('listitem').map((li) => li.querySelector('.sr')!.textContent)).toEqual([
      '1 contredite par les preuves',
      '1 hors science',
      '1 non évaluée',
    ])
  })

  it('fil vert sans réponse : pas de carte « Ta vérité »', async () => {
    window.location.hash = '#/filvert'
    render(<App />)
    await screen.findByRole('heading', { level: 1, name: 'Fil vert' })
    expect(screen.queryByRole('region', { name: 'Ta vérité' })).not.toBeInTheDocument()
  })
})

describe('avertissement doux après un changement de n°1 (CA-S9)', () => {
  it('Bêta « Contredit » passe n°1 : le message du classement est suivi de l’avertissement', async () => {
    const u = await demarrer('#/q/seed-vie', [ev({ id: 'e1', cibleId: 'b', niveau: 'contraire' })])
    await screen.findByRole('heading', { level: 1, name: VIE })
    await u.click(screen.getByRole('button', { name: 'Réordonner' }))
    const f = within(screen.getByRole('dialog', { name: 'Réordonner' }))
    await u.click(f.getByRole('button', { name: 'Monter « Bêta »' }))
    await u.click(f.getByRole('button', { name: 'Terminé' }))
    await u.click(within(screen.getByRole('dialog', { name: 'Tu as changé ton classement' })).getByRole('button', { name: 'Passer' }))
    await waitFor(() =>
      expect(
        screen.getByText(
          'Classement enregistré. Cette réponse de ton fil vert va contre les preuves disponibles. Tu peux la garder : c’est ton choix.',
        ),
      ).toBeInTheDocument(),
    )
    // Jamais de fenêtre bloquante.
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  })
})
