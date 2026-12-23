/**
 * F5 « Ma situation » sur l'écran Question (CA-86, CA-87, DP2, DP5). Textes inventés.
 */
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { App } from '../../App'
import { ecrire } from '../../db/ecrire'
import { db } from '../../db/schema'
import { lireSuivi } from '../../domain/sauvegarde'

const J = (jour: number) => `2026-12-${String(jour).padStart(2, '0')}T10:00:00.000Z`
const VIE = "Qu'est-ce que la vie ?"
const espaces = (t: string | null | undefined) => (t ?? '').replace(/[  ]/g, ' ')

beforeEach(async () => {
  window.location.hash = ''
  await db.open()
  await Promise.all(db.tables.map((t) => t.clear()))
})
afterEach(() => {
  window.location.hash = ''
  vi.useRealTimers()
})

async function ouvrirQuestion(contexte?: string) {
  if (contexte !== undefined) {
    // Le seed est écrit au démarrage : la question est écrite ici avec ses champs (même id, mêmes dates).
    await db.questions.put({ id: 'seed-vie', texte: VIE, creeLe: '2026-01-01T00:00:00.000Z', modifieLe: '2026-01-01T00:00:00.000Z', contexte, contexteLe: J(5) })
  }
  window.location.hash = '#/q/seed-vie'
  const u = userEvent.setup()
  render(<App />)
  await screen.findByRole('heading', { level: 1, name: VIE })
  return u
}

const contexteEnBase = async () => (await db.questions.get('seed-vie'))?.contexte

describe('écran Question : « Ma situation » (CA-86)', () => {
  it('sans situation : « + Ajouter ma situation » sous le titre, avant les tags ; feuille ; enregistrer ; focus sur « Modifier »', async () => {
    const u = await ouvrirQuestion()
    const ajouter = screen.getByRole('button', { name: 'Ajouter ma situation' })
    expect(ajouter).toHaveAttribute('aria-haspopup', 'dialog')
    // Ordre : h1 → Ma situation → tags.
    const h1 = screen.getByRole('heading', { level: 1, name: VIE })
    const tags = screen.getByRole('list', { name: 'Tags de cette question' })
    expect(h1.nextElementSibling).toBe(ajouter)
    expect(ajouter.nextElementSibling).toBe(tags)

    await u.click(ajouter)
    const f = screen.getByRole('dialog', { name: 'Ma situation' })
    expect(espaces(document.getElementById(f.getAttribute('aria-describedby')!)?.textContent)).toBe(`« ${VIE} »`)
    const champ = within(f).getByRole('textbox', { name: /^Ma situation\s*\(facultatif\)$/ })
    expect(champ).toHaveFocus()
    expect(champ).not.toHaveAttribute('maxlength')
    expect(champ).toHaveAccessibleDescription('Qui, quoi, depuis quand… Ex. : un ami proche, une trahison il y a 5 ans.')
    expect(f).toHaveTextContent('Reste sur cet appareil et dans tes sauvegardes. Ne part chez une IA que si tu l\'inclus dans Approfondir.')
    expect(within(f).queryByRole('button', { name: 'Retirer ma situation' })).not.toBeInTheDocument()
    await u.type(champ, 'Une ligne inventée{Enter}une deuxième')
    await u.click(within(f).getByRole('button', { name: 'Enregistrer' }))

    expect(await screen.findByText('Situation enregistrée')).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Ma situation' })).not.toBeInTheDocument())
    const modifier = screen.getByRole('button', { name: 'Modifier ma situation' })
    await waitFor(() => expect(modifier).toHaveFocus())
    expect(modifier).toHaveTextContent('Modifier')
    const bloc = modifier.closest('.ma-situation')!
    expect(bloc).toHaveTextContent('Ma situation')
    expect(bloc.querySelector('.ms-texte')?.textContent).toBe('Une ligne inventée\nune deuxième')
    expect(screen.queryByRole('button', { name: 'Tout lire' })).not.toBeInTheDocument()
    expect(await contexteEnBase()).toBe('Une ligne inventée\nune deuxième')
    // Le texte n'est jamais dans le toast (CA-87).
    expect(screen.getByRole('status', { name: '' }).textContent ?? '').not.toContain('inventée')
    expect(lireSuivi(await db.meta.toArray()).modifsDepuisSauvegarde).toBeGreaterThan(0)
  })

  it('texte long (> 160 car.) : replié avec « Tout lire » / « Réduire » (aria-expanded, aria-controls), replié à chaque ouverture', async () => {
    const long = 'Texte inventé assez long. '.repeat(8)
    const u = await ouvrirQuestion(long)
    const lire = screen.getByRole('button', { name: 'Tout lire' })
    const texte = document.getElementById(lire.getAttribute('aria-controls')!)!
    expect(texte).toHaveClass('ms-replie')
    expect(lire).toHaveAttribute('aria-expanded', 'false')
    await u.click(lire)
    expect(lire).toHaveAttribute('aria-expanded', 'true')
    expect(lire).toHaveTextContent('Réduire')
    expect(texte).not.toHaveClass('ms-replie')
    // Ordre de lecture DP11 : étiquette, texte, (Tout lire), Modifier.
    const bloc = texte.closest('.ma-situation')!
    expect([...bloc.children].map((e) => e.className.split(' ').find((c) => c.startsWith('ms-') || c === 'etiquette'))).toEqual([
      'etiquette',
      'ms-texte',
      'ms-lire',
      'ms-modifier',
    ])
  })

  it('3 retours à la ligne : texte long ; 2 retours à la ligne et 160 caractères : jamais de repli', async () => {
    const u = await ouvrirQuestion('un\ndeux\ntrois\nquatre')
    expect(screen.getByRole('button', { name: 'Tout lire' })).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Modifier ma situation' }))
    const f = screen.getByRole('dialog', { name: 'Ma situation' })
    const champ = within(f).getByRole('textbox')
    expect(champ).toHaveValue('un\ndeux\ntrois\nquatre')
    await u.clear(champ)
    await u.type(champ, `un{Enter}deux{Enter}${'c'.repeat(152)}`)
    await u.click(within(f).getByRole('button', { name: 'Enregistrer' }))
    await screen.findByText('Situation enregistrée')
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Tout lire' })).not.toBeInTheDocument())
    expect(document.querySelector('.ms-replie')).toBeNull()
  })

  it('« Retirer ma situation » vide le champ (focus gardé, message), « Enregistrer » retire ; focus sur « + Ajouter »', async () => {
    const u = await ouvrirQuestion('Situation inventée')
    await u.click(screen.getByRole('button', { name: 'Modifier ma situation' }))
    const f = screen.getByRole('dialog', { name: 'Ma situation' })
    const champ = within(f).getByRole('textbox')
    await u.click(within(f).getByRole('button', { name: 'Retirer ma situation' }))
    expect(champ).toHaveValue('')
    expect(champ).toHaveFocus()
    expect(espaces(within(f).getAllByRole('status').map((s) => s.textContent).join(''))).toContain(
      'Champ vide : « Enregistrer » retirera ta situation.',
    )
    await u.click(within(f).getByRole('button', { name: 'Enregistrer' }))
    expect(await screen.findByText('Situation retirée')).toBeInTheDocument()
    const ajouter = await screen.findByRole('button', { name: 'Ajouter ma situation' })
    await waitFor(() => expect(ajouter).toHaveFocus())
    expect(await contexteEnBase()).toBe('')
  })

  it('« Annuler » après « Retirer » : rien d’écrit, la situation reste', async () => {
    const u = await ouvrirQuestion('Situation inventée')
    await u.click(screen.getByRole('button', { name: 'Modifier ma situation' }))
    const f = screen.getByRole('dialog', { name: 'Ma situation' })
    await u.click(within(f).getByRole('button', { name: 'Retirer ma situation' }))
    await u.click(within(f).getByRole('button', { name: 'Annuler' }))
    expect(screen.queryByRole('dialog', { name: 'Ma situation' })).not.toBeInTheDocument()
    expect(await contexteEnBase()).toBe('Situation inventée')
    expect(screen.getByRole('button', { name: 'Modifier ma situation' })).toBeInTheDocument()
  })

  it('texte identique : la feuille se ferme sans rien écrire ni toast', async () => {
    const u = await ouvrirQuestion('Situation inventée')
    const avant = lireSuivi(await db.meta.toArray()).modifsDepuisSauvegarde
    await u.click(screen.getByRole('button', { name: 'Modifier ma situation' }))
    const f = screen.getByRole('dialog', { name: 'Ma situation' })
    await u.type(within(f).getByRole('textbox'), '  ')
    await u.click(within(f).getByRole('button', { name: 'Enregistrer' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Ma situation' })).not.toBeInTheDocument())
    expect(screen.queryByText('Situation enregistrée')).not.toBeInTheDocument()
    expect(lireSuivi(await db.meta.toArray()).modifsDepuisSauvegarde).toBe(avant)
  })

  it('compteur à partir de 900 caractères, rouge au-delà de 1 000 ; à l’envoi : erreur, focus, rien d’écrit', async () => {
    const u = await ouvrirQuestion('a'.repeat(899))
    await u.click(screen.getByRole('button', { name: 'Modifier ma situation' }))
    const f = screen.getByRole('dialog', { name: 'Ma situation' })
    const champ = within(f).getByRole('textbox')
    expect(f).not.toHaveTextContent('/ 1')
    await u.type(champ, 'b')
    expect(espaces(f.textContent)).toContain('900 / 1 000')
    // Au-delà de 1 000 : collé d'un coup (dictée, copier-coller).
    await u.click(champ)
    await u.paste('c'.repeat(143))
    const compteur = [...f.querySelectorAll('p')].find((p) => espaces(p.textContent) === '1 043 / 1 000')!
    expect(compteur).toHaveClass('erreur-champ')
    await u.click(within(f).getByRole('button', { name: 'Enregistrer' }))
    expect(espaces(within(f).getByText(/caractères au plus/).textContent)).toBe('1 000 caractères au plus (1 043).')
    expect(champ).toHaveAttribute('aria-invalid', 'true')
    expect(champ).toHaveFocus()
    expect(screen.getByRole('dialog', { name: 'Ma situation' })).toBeInTheDocument()
    expect(await contexteEnBase()).toBe('a'.repeat(899))
  })

  it('compteur annoncé aux lecteurs d’écran au plus toutes les 2 s, la dernière valeur toujours annoncée', async () => {
    const u = await ouvrirQuestion('a'.repeat(950))
    await u.click(screen.getByRole('button', { name: 'Modifier ma situation' }))
    const f = screen.getByRole('dialog', { name: 'Ma situation' })
    const annonce = f.querySelector('[aria-live="polite"]')!
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const champ = within(f).getByRole('textbox')
    await act(async () => {
      champ.focus()
    })
    const v = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    await v.type(champ, 'x')
    await act(async () => {
      vi.advanceTimersByTime(10)
    })
    expect(espaces(annonce.textContent)).toBe('951 caractères sur 1 000')
    await v.type(champ, 'y')
    await act(async () => {
      vi.advanceTimersByTime(500)
    })
    expect(espaces(annonce.textContent)).toBe('951 caractères sur 1 000')
    await act(async () => {
      vi.advanceTimersByTime(2000)
    })
    expect(espaces(annonce.textContent)).toBe('952 caractères sur 1 000')
    void u
  })

  it('erreur d’écriture : feuille ouverte, texte gardé, « Pas enregistré. Réessaie. »', async () => {
    const u = await ouvrirQuestion()
    await u.click(screen.getByRole('button', { name: 'Ajouter ma situation' }))
    const f = screen.getByRole('dialog', { name: 'Ma situation' })
    await u.type(within(f).getByRole('textbox'), 'Situation inventée')
    vi.spyOn(db, 'transaction').mockRejectedValueOnce(new Error('disque plein'))
    await u.click(within(f).getByRole('button', { name: 'Enregistrer' }))
    expect(await within(f).findByRole('alert')).toHaveTextContent('Pas enregistré. Réessaie.')
    expect(within(f).getByRole('textbox')).toHaveValue('Situation inventée')
    vi.restoreAllMocks()
  })
})

describe('« Ma situation » n’apparaît nulle part ailleurs (CA-87)', () => {
  it('ni sur l’Accueil, ni dans les résultats de Chercher', async () => {
    await db.open()
    window.location.hash = '#/'
    const u = userEvent.setup()
    render(<App />)
    await screen.findByRole('button', { name: /^Qu'est-ce que la vie \?/ })
    const q = (await db.questions.get('seed-vie'))!
    await act(async () => {
      await ecrire([{ table: 'questions', fiche: { ...q, contexte: 'SECRET-123 inventé', contexteLe: J(5) } }])
    })
    await waitFor(async () => expect((await db.questions.get('seed-vie'))?.contexte).toBe('SECRET-123 inventé'))
    expect(document.body).not.toHaveTextContent('SECRET-123')
    await u.click(screen.getByRole('button', { name: 'Chercher' }))
    await u.type(await screen.findByRole('searchbox'), 'SECRET')
    await screen.findByText(/Rien trouvé pour/)
    expect(document.body).not.toHaveTextContent('SECRET-123')
  })
})

describe('écran Historique : chunk paresseux (F5 P1)', () => {
  it('s’ouvre depuis la question et revient', async () => {
    const u = await ouvrirQuestion()
    await u.click(screen.getByRole('button', { name: /^Historique/ }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Historique' })).toBeInTheDocument()
    expect(screen.getByText("Rien n'a encore changé depuis la création.")).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: /^Retour : / }))
    expect(await screen.findByRole('heading', { level: 1, name: VIE })).toBeInTheDocument()
  })
})
