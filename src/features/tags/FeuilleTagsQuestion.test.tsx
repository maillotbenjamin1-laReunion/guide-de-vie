/** Feuille « Tags de la question » (F3, T4 : CA-61 à CA-65, DT5, DT6, DT10), via l'appli complète. */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { App } from '../../App'
import { db } from '../../db/schema'
import type { QuestionTag, Tag } from '../../db/types'
import { normaliserTag } from '../../domain/tags'

const J = (j: number) => `2026-12-${String(j).padStart(2, '0')}T10:00:00.000Z`
const tag = (id: string, nom: string): Tag => ({ id, nom, cle: normaliserTag(nom), creeLe: J(1), modifieLe: J(1) })
const lien = (tagId: string, questionId: string): QuestionTag => ({
  id: `${tagId}>${questionId}`,
  tagId,
  questionId,
  creeLe: J(2),
  modifieLe: J(2),
})

beforeEach(async () => {
  window.location.hash = ''
  await db.open()
  await Promise.all(db.tables.map((t) => t.clear()))
})
afterEach(() => {
  window.location.hash = ''
})

/** Ouvre « Qu'est-ce que la vie ? » (seed-vie) avec les tags et liens donnés. */
async function ouvrir(tags: Tag[] = [], liens: QuestionTag[] = []) {
  await db.tags.bulkAdd(tags)
  await db.questionTags.bulkAdd(liens)
  window.location.hash = '#/q/seed-vie'
  const u = userEvent.setup()
  render(<App />)
  await screen.findByRole('heading', { level: 1, name: "Qu'est-ce que la vie ?" })
  return u
}

async function ouvrirFeuille(u: ReturnType<typeof userEvent.setup>) {
  await u.click(screen.getByRole('button', { name: 'Ajouter ou retirer un tag' }))
  const f = screen.getByRole('dialog', { name: 'Tags' })
  const champ = await within(f).findByRole('combobox', { name: 'Ajouter un tag' })
  await waitFor(() => expect(champ).toHaveFocus())
  return { f, champ }
}

const options = (f: HTMLElement) =>
  within(f)
    .queryAllByRole('option')
    .map((o) => [...o.children].map((c) => c.textContent).join(' ').replace(/\s+/g, ' ').trim())
const etat = (f: HTMLElement) => within(f).getAllByRole('status')[0]
const puces = () => within(screen.getByRole('list', { name: 'Tags de cette question' })).queryAllByText(/./, { selector: '.puce-tag:not(.puce-ajout)' })

describe('écran Question : puces et « + Tag » (CA-61, DT5)', () => {
  it('sans tag : seul « + Tag » ; avec tags : les puces par ordre alphabétique, « Tag : » pour VoiceOver', async () => {
    await ouvrir([tag('tag:sante', 'Santé'), tag('tag:corps', 'corps'), tag('tag:zen', 'Zen')], [lien('tag:sante', 'seed-vie'), lien('tag:corps', 'seed-vie')])
    const l = screen.getByRole('list', { name: 'Tags de cette question' })
    expect(within(l).getAllByRole('listitem').map((li) => li.textContent?.replace(/\s+/g, ' ').trim())).toEqual([
      'Tag : corps',
      'Tag : Santé',
      '+ Tag',
    ])
    const plus = within(l).getByRole('button', { name: 'Ajouter ou retirer un tag' })
    expect(plus).toHaveAttribute('aria-haspopup', 'dialog')
  })

  it('aucun tag : seul « + Tag »', async () => {
    await ouvrir()
    expect(puces()).toHaveLength(0)
    expect(screen.getByRole('button', { name: 'Ajouter ou retirer un tag' })).toBeInTheDocument()
  })
})

describe('feuille « Tags de la question » (CA-62 à CA-65, DT6)', () => {
  it('premier tag : note d’aide, Entrée crée (aucune suggestion), champ vidé et focus gardé ; Terminé → puce + focus sur « + Tag »', async () => {
    const u = await ouvrir()
    const { f, champ } = await ouvrirFeuille(u)
    expect(within(f).getByText(/Un tag regroupe des questions de toutes les branches/)).toBeInTheDocument()
    expect(champ).toHaveAttribute('aria-expanded', 'false')
    expect(within(f).getByText(/Sur cette question \(0\)/)).toBeInTheDocument()
    expect(within(f).getByText("Aucun tag pour l'instant.")).toBeInTheDocument()

    await u.type(champ, '  #Santé, ')
    expect(champ).toHaveAttribute('aria-expanded', 'true')
    expect(options(f)).toEqual(['+ Créer « Santé »'])
    expect(within(f).getByRole('option', { name: 'Créer le tag « Santé »' })).toBeInTheDocument()
    await u.keyboard('{Enter}')
    await waitFor(() => expect(etat(f)).toHaveTextContent('« Santé » ajouté.'))
    expect(champ).toHaveValue('')
    expect(champ).toHaveFocus()
    expect(within(f).getByText(/Sur cette question \(1\)/)).toBeInTheDocument()
    expect(within(f).getByRole('button', { name: 'Retirer « Santé »' })).toBeInTheDocument()
    expect(await db.tags.toArray()).toMatchObject([{ id: 'tag:sante', nom: 'Santé' }])
    expect(await db.questionTags.toArray()).toMatchObject([{ id: 'tag:sante>seed-vie' }])

    await u.click(within(f).getByRole('button', { name: 'Terminé' }))
    expect(screen.queryByRole('dialog', { name: 'Tags' })).not.toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Ajouter ou retirer un tag' })).toHaveFocus())
    expect(screen.getByRole('list', { name: 'Tags de cette question' })).toHaveTextContent('Tag : Santé')
  })

  it('petit écran : rappel de la question masqué dès que le champ contient du texte ; feuille marquée « feuille-tags »', async () => {
    const u = await ouvrir([tag('tag:sante', 'Santé')])
    const { f, champ } = await ouvrirFeuille(u)
    expect(f).toHaveClass('feuille', 'grande', 'feuille-tags')
    const rappel = () => f.querySelector('.ft-question')
    expect(rappel()).toHaveTextContent("Qu'est-ce que la vie")
    await u.type(champ, 's')
    expect(rappel()).toBeNull()
    await u.clear(champ)
    expect(rappel()).not.toBeNull()
  })

  it('CA-62 : « sante », « SANTÉ », «  santé  » proposent « Santé » en premier, sans « Créer » ; Entrée ajoute l’équivalent exact', async () => {
    const u = await ouvrir([tag('tag:sante', 'Santé'), tag('tag:sm', 'Santé mentale'), tag('tag:p', 'Psy santé')], [lien('tag:sante', 'seed-machine')])
    const { f, champ } = await ouvrirFeuille(u)
    for (const saisie of ['sante', 'SANTÉ', '  santé  ']) {
      await u.clear(champ)
      await u.type(champ, saisie)
      expect(options(f)).toEqual(['Santé 1 question', 'Santé mentale aucune question', 'Psy santé aucune question'])
    }
    // partie trouvée surlignée
    expect(within(f).getAllByRole('option')[0].querySelector('mark')?.textContent).toBe('Santé')
    await u.keyboard('{Enter}')
    await waitFor(() => expect(etat(f)).toHaveTextContent('« Santé » ajouté.'))
    expect(await db.tags.count()).toBe(3)
    expect((await db.questionTags.toArray()).map((l) => l.id).sort()).toEqual(['tag:sante>seed-machine', 'tag:sante>seed-vie'])
    // déjà sur la question : plus proposé, la ligne d'état le dit
    await u.type(champ, 'SANTE')
    expect(options(f)).toEqual(['Santé mentale aucune question', 'Psy santé aucune question'])
    expect(etat(f)).toHaveTextContent('« Santé » est déjà sur cette question.')
  })

  it('CA-63 (I2) : « emotion » + Entrée ne crée pas de doublon de « émotions » ; « Créer » en dernier le crée', async () => {
    const u = await ouvrir([tag('tag:emotions', 'émotions')])
    const { f, champ } = await ouvrirFeuille(u)
    await u.type(champ, 'emotion')
    expect(options(f)).toEqual(['émotions aucune question', '+ Créer « emotion »'])
    await u.keyboard('{Enter}')
    expect(etat(f)).toHaveTextContent('Choisis un tag proposé ou « Créer « emotion » ».')
    expect(await db.tags.count()).toBe(1)
    expect(await db.questionTags.count()).toBe(0)
    expect(champ).toHaveValue('emotion')

    await u.click(within(f).getByRole('option', { name: 'Créer le tag « emotion »' }))
    await waitFor(() => expect(etat(f)).toHaveTextContent('« emotion » ajouté.'))
    expect((await db.tags.toArray()).map((t) => t.nom).sort()).toEqual(['emotion', 'émotions'])
  })

  it('clavier : ↓/↑ (aria-activedescendant, aria-selected), Entrée = option active ; Échap vide puis ferme', async () => {
    const u = await ouvrir([tag('tag:a', 'Amour'), tag('tag:ami', 'Amitié')])
    const { f, champ } = await ouvrirFeuille(u)
    await u.type(champ, 'am')
    expect(champ).toHaveAttribute('aria-controls', 'suggestions-tags')
    expect(within(f).getByRole('listbox', { name: 'Suggestions' })).toHaveAttribute('id', 'suggestions-tags')
    expect(options(f)).toEqual(['Amitié aucune question', 'Amour aucune question', '+ Créer « am »'])
    expect(champ).not.toHaveAttribute('aria-activedescendant')
    await u.keyboard('{ArrowDown}{ArrowDown}')
    const opts = within(f).getAllByRole('option')
    expect(champ).toHaveAttribute('aria-activedescendant', opts[1].id)
    expect(opts[1]).toHaveAttribute('aria-selected', 'true')
    expect(opts[0]).toHaveAttribute('aria-selected', 'false')
    await u.keyboard('{ArrowDown}{ArrowDown}') // Créer, puis retour au premier
    expect(champ).toHaveAttribute('aria-activedescendant', within(f).getAllByRole('option')[0].id)
    await u.keyboard('{ArrowUp}{Enter}') // Créer « am »
    await waitFor(() => expect(etat(f)).toHaveTextContent('« am » ajouté.'))

    await u.type(champ, 'xy')
    await u.keyboard('{Escape}')
    expect(champ).toHaveValue('')
    expect(screen.getByRole('dialog', { name: 'Tags' })).toBeInTheDocument()
    await u.keyboard('{Escape}')
    expect(screen.queryByRole('dialog', { name: 'Tags' })).not.toBeInTheDocument()
  })

  it('nom de plus de 40 caractères : « Créer » désactivé avec « 40 caractères maximum (41) », rien n’est créé', async () => {
    const u = await ouvrir()
    const { f, champ } = await ouvrirFeuille(u)
    await u.type(champ, 'a'.repeat(41))
    const creer = within(f).getByRole('option', { name: `Créer le tag « ${'a'.repeat(41)} »` })
    expect(creer).toHaveAttribute('aria-disabled', 'true')
    expect(creer).toHaveAccessibleDescription('40 caractères maximum (41)')
    await u.click(creer)
    await u.keyboard('{Enter}')
    expect(etat(f)).toHaveTextContent('40 caractères maximum.')
    expect(await db.tags.count()).toBe(0)
  })

  it('« Souvent utilisés » (champ vide) : les plus portés, hors ceux de la question ; un toucher ajoute', async () => {
    const u = await ouvrir(
      [tag('tag:a', 'Amour'), tag('tag:b', 'Bien-être'), tag('tag:c', 'Corps')],
      [lien('tag:c', 'seed-machine'), lien('tag:c', 'seed-conscience'), lien('tag:b', 'seed-machine'), lien('tag:a', 'seed-vie')],
    )
    const { f } = await ouvrirFeuille(u)
    const section = within(f).getByRole('region', { name: 'Souvent utilisés' })
    expect(within(section).getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(['Ajouter « Corps »', 'Ajouter « Bien-être »'])
    await u.click(within(section).getByRole('button', { name: 'Ajouter « Corps »' }))
    await waitFor(() => expect(etat(f)).toHaveTextContent('« Corps » ajouté.'))
    expect(within(f).getByRole('combobox')).toHaveFocus()
    expect(within(within(f).getByRole('region', { name: 'Souvent utilisés' })).getAllByRole('button')).toHaveLength(1)
  })

  it('CA-64 : « Retirer » ne retire que ce lien (logique), le tag reste ; focus sur le « Retirer » suivant, puis le précédent, puis le champ', async () => {
    const u = await ouvrir(
      [tag('tag:a', 'Amour'), tag('tag:b', 'Bien-être'), tag('tag:c', 'Corps')],
      [lien('tag:a', 'seed-vie'), lien('tag:b', 'seed-vie'), lien('tag:c', 'seed-vie'), lien('tag:a', 'seed-machine')],
    )
    const { f, champ } = await ouvrirFeuille(u)
    await u.click(within(f).getByRole('button', { name: 'Retirer « Bien-être »' }))
    await waitFor(() => expect(etat(f)).toHaveTextContent('« Bien-être » retiré.'))
    await waitFor(() => expect(within(f).getByRole('button', { name: 'Retirer « Corps »' })).toHaveFocus())
    await u.click(within(f).getByRole('button', { name: 'Retirer « Corps »' }))
    await waitFor(() => expect(within(f).getByRole('button', { name: 'Retirer « Amour »' })).toHaveFocus())
    await u.click(within(f).getByRole('button', { name: 'Retirer « Amour »' }))
    await waitFor(() => expect(champ).toHaveFocus())
    expect(within(f).getByText("Aucun tag pour l'instant.")).toBeInTheDocument()
    expect(await db.tags.count()).toBe(3)
    const liens = await db.questionTags.toArray()
    expect(liens.filter((l) => l.supprimeLe).map((l) => l.id).sort()).toEqual(['tag:a>seed-vie', 'tag:b>seed-vie', 'tag:c>seed-vie'])
    expect(liens.find((l) => l.id === 'tag:a>seed-machine')?.supprimeLe).toBeUndefined()
    // rajouter le tag reprend la même fiche
    await u.type(champ, 'amour{Enter}')
    await waitFor(() => expect(etat(f)).toHaveTextContent('« Amour » ajouté.'))
    const repris = await db.questionTags.get('tag:a>seed-vie')
    expect(repris?.supprimeLe).toBeUndefined()
    expect(repris?.evenements?.length).toBeGreaterThan(0)
  })

  it('CA-65 : double tap simultané sur « Créer » ou sur une suggestion → un seul tag, un seul lien', async () => {
    const u = await ouvrir([tag('tag:a', 'Amour')])
    const { f, champ } = await ouvrirFeuille(u)
    await u.type(champ, 'Neuf')
    const creer = within(f).getByRole('option', { name: 'Créer le tag « Neuf »' })
    fireEvent.click(creer)
    fireEvent.click(creer)
    await waitFor(() => expect(etat(f)).toHaveTextContent('« Neuf » ajouté.'))
    await u.type(champ, 'amo')
    const sugg = within(f).getByRole('option', { name: /Amour/ })
    fireEvent.click(sugg)
    fireEvent.click(sugg)
    await waitFor(() => expect(etat(f)).toHaveTextContent('« Amour » ajouté.'))
    await new Promise((r) => setTimeout(r, 300))
    expect(await db.tags.count()).toBe(2)
    expect(await db.questionTags.count()).toBe(2)
  })

  it('annonce du nombre de suggestions (500 ms après la frappe)', async () => {
    const u = await ouvrir([tag('tag:a', 'Amour'), tag('tag:ami', 'Amitié')])
    const { f, champ } = await ouvrirFeuille(u)
    await u.type(champ, 'am')
    await waitFor(() => expect(within(f).getAllByRole('status')[1]).toHaveTextContent('2 tags proposés'))
    await u.clear(champ)
    await u.type(champ, 'zz')
    await waitFor(() => expect(within(f).getAllByRole('status')[1]).toHaveTextContent('Aucun tag proche, tu peux créer « zz »'))
  })
})
