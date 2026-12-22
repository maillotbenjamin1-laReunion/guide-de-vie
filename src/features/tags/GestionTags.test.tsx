/** Gérer les tags (F3, T7 : CA-69 à CA-71, Design DT7, DT8) : menu « ⋯ », renommer, fusionner, supprimer, doublons. */
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { App } from '../../App'
import { db } from '../../db/schema'
import type { QuestionTag, Tag } from '../../db/types'
import { CLES_META } from '../../domain/sauvegarde'
import { normaliserTag } from '../../domain/tags'

const J = (j: number) => `2026-12-${String(j).padStart(2, '0')}T10:00:00.000Z`
const tag = (id: string, nom: string, plus: Partial<Tag> = {}): Tag => ({
  id,
  nom,
  cle: normaliserTag(nom),
  creeLe: J(1),
  modifieLe: J(1),
  ...plus,
})
const lien = (tagId: string, questionId: string): QuestionTag => ({
  id: `${tagId}>${questionId}`,
  tagId,
  questionId,
  creeLe: J(2),
  modifieLe: J(2),
})
/** Espaces insécables et fines remplacées par des espaces ordinaires. */
const sp = (t: string | null) => (t ?? '').replace(/[\u00a0\u202f]/g, ' ').replace(/\s+/g, ' ').trim()

beforeEach(async () => {
  window.location.hash = ''
  sessionStorage.clear()
  await db.open()
  await Promise.all(db.tables.map((t) => t.clear()))
})
afterEach(() => {
  window.location.hash = ''
})

async function demarrer(hash: string, tags: Tag[] = TAGS, liens: QuestionTag[] = LIENS) {
  await db.tags.bulkAdd(tags)
  await db.questionTags.bulkAdd(liens)
  window.location.hash = hash
  const u = userEvent.setup()
  render(<App />)
  return u
}

const TAGS = [tag('tag:sante', 'Santé'), tag('tag:couple', 'Couple'), tag('tag:sens', 'Sens'), tag('tag:zen', 'Zen')]
const LIENS = [
  lien('tag:sante', 'seed-vie'),
  lien('tag:sante', 'seed-corps'),
  lien('tag:sante', 'seed-mort'),
  lien('tag:couple', 'seed-autres'),
  lien('tag:couple', 'seed-vie'),
  lien('tag:sens', 'seed-sens'),
]

/** Noms et compteurs de l'écran Tags (boutons principaux, sans les « ⋯ »). */
async function lignes() {
  const liste = await screen.findByRole('list', { name: 'Tes tags' })
  return [...liste.querySelectorAll<HTMLElement>('[data-tag]')].map((b) => sp([...b.children].map((e) => e.textContent).join(' ')))
}
const ligne = (nom: RegExp) => within(screen.getByRole('list', { name: 'Tes tags' })).getByRole('button', { name: nom })
const menuDe = (nom: string) => screen.getByRole('button', { name: `Actions pour le tag « ${nom} »` })
const dialogue = (nom: RegExp) => screen.getByRole('dialog', { name: nom })
const alerte = (nom: RegExp) => screen.getByRole('alertdialog', { name: nom })
const selecteur = () => screen.getByRole('dialog', { name: /^Fusionner.*dans…$/ })
const toast = () => document.querySelector('.toast')
const modifs = async () => (await db.meta.get(CLES_META.modifsDepuisSauvegarde))?.valeur ?? 0

async function ouvrirMenu(u: ReturnType<typeof userEvent.setup>, nom: string) {
  await screen.findByRole('list', { name: 'Tes tags' })
  await u.click(menuDe(nom))
  return dialogue(new RegExp(`^«\\s${nom}\\s»$`))
}

describe('menu « ⋯ » (CA-68, DT8)', () => {
  it('chaque ligne a son « ⋯ » (44×44, nom accessible) ; le menu propose Renommer, Fusionner avec…, Supprimer… ; focus sur Renommer, retour au « ⋯ »', async () => {
    const u = await demarrer('#/tags')
    expect(await lignes()).toEqual(['Couple 2 questions', 'Santé 3 questions', 'Sens 1 question', 'Zen aucune question'])
    const bouton = menuDe('Santé')
    expect(bouton).toHaveAttribute('aria-haspopup', 'dialog')
    const menu = await ouvrirMenu(u, 'Santé')
    const actions = within(menu).getAllByRole('button').map((b) => b.textContent)
    expect(actions).toEqual(['Renommer', 'Fusionner avec…', 'Supprimer…', 'Fermer'])
    expect(within(menu).getByRole('button', { name: 'Renommer' })).toHaveFocus()
    expect(within(menu).getByRole('button', { name: 'Supprimer…' })).toHaveClass('btn-danger')
    await u.click(within(menu).getByRole('button', { name: 'Fermer' }))
    await waitFor(() => expect(bouton).toHaveFocus())
  })
})

describe('Renommer (CA-69)', () => {
  it('prérempli et sélectionné ; le nouveau nom change partout ; toast ; focus rendu au « ⋯ »', async () => {
    const u = await demarrer('#/tags')
    const menu = await ouvrirMenu(u, 'Santé')
    await u.click(within(menu).getByRole('button', { name: 'Renommer' }))
    const champ = within(dialogue(/^Renommer le tag$/)).getByRole('textbox', { name: 'Nouveau nom' }) as HTMLInputElement
    expect(champ).toHaveValue('Santé')
    expect(champ).toHaveFocus()
    expect([champ.selectionStart, champ.selectionEnd]).toEqual([0, 5])
    await u.keyboard('Forme{Enter}')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(await lignes()).toEqual(['Couple 2 questions', 'Forme 3 questions', 'Sens 1 question', 'Zen aucune question'])
    expect(sp(toast()?.textContent ?? '')).toBe('Renommé en « Forme »')
    await waitFor(() => expect(menuDe('Forme')).toHaveFocus())
    expect((await db.tags.get('tag:sante'))?.nom).toBe('Forme')
  })

  it('erreurs sous le champ : vide, plus de 40 caractères ; même nom → ferme sans écrire ; casse seule autorisée', async () => {
    const u = await demarrer('#/tags')
    await u.click(within(await ouvrirMenu(u, 'Santé')).getByRole('button', { name: 'Renommer' }))
    const champ = screen.getByRole('textbox', { name: 'Nouveau nom' })
    await u.clear(champ)
    await u.click(screen.getByRole('button', { name: 'Renommer' }))
    expect(screen.getByRole('alert')).toHaveTextContent('À remplir.')
    expect(champ).toHaveAttribute('aria-invalid', 'true')
    expect(champ).toHaveAccessibleDescription('À remplir.')
    await u.type(champ, 'x'.repeat(41))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    await u.keyboard('{Enter}')
    expect(screen.getByRole('alert')).toHaveTextContent('40 caractères maximum.')
    // Même nom : rien n'est écrit, pas de toast.
    await u.clear(champ)
    await u.type(champ, 'Santé{Enter}')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(await modifs()).toBe(0)
    expect(sp(toast()?.textContent ?? '')).toBe('')
    // Casse seule.
    await u.click(within(await ouvrirMenu(u, 'Santé')).getByRole('button', { name: 'Renommer' }))
    await u.clear(screen.getByRole('textbox', { name: 'Nouveau nom' }))
    await u.type(screen.getByRole('textbox', { name: 'Nouveau nom' }), 'SANTÉ{Enter}')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(await lignes()).toContain('SANTÉ 3 questions')
  })

  it('nom d’un autre tag (casse, accents) : refusé avec « Un tag « Couple » existe déjà. » et « Fusionner avec « Couple » » → confirmation directe', async () => {
    const u = await demarrer('#/tags')
    await u.click(within(await ouvrirMenu(u, 'Santé')).getByRole('button', { name: 'Renommer' }))
    const champ = screen.getByRole('textbox', { name: 'Nouveau nom' })
    await u.clear(champ)
    await u.type(champ, ' couplé {Enter}')
    expect(sp(screen.getByRole('alert').textContent)).toBe('Un tag « Couple » existe déjà.')
    expect(await modifs()).toBe(0)
    await u.click(screen.getByRole('button', { name: /^Fusionner avec\s«\sCouple\s»$/ }))
    const conf = alerte(/^Fusionner\s«\sSanté\s»\sdans\s«\sCouple\s»\s\?$/)
    expect(sp(within(conf).getByText(/passeront/).textContent)).toBe(
      'Les 3 questions de « Santé » passeront dans « Couple ». « Santé » disparaîtra. 1 question avait déjà les deux.',
    )
    expect(within(conf).getByRole('button', { name: 'Annuler' })).toHaveFocus()
    await u.click(within(conf).getByRole('button', { name: 'Fusionner' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
    // seed-vie portait les deux : compté une seule fois.
    expect(await lignes()).toEqual(['Couple 4 questions', 'Sens 1 question', 'Zen aucune question'])
  })
})

describe('Fusionner avec… (CA-70)', () => {
  it('sélecteur des autres tags (recherche, compteurs) → confirmation → A disparaît, B compte juste ; toast ; focus sur la ligne suivante', async () => {
    const u = await demarrer('#/tags')
    await u.click(within(await ouvrirMenu(u, 'Couple')).getByRole('button', { name: 'Fusionner avec…' }))
    const sel = dialogue(/^Fusionner\s«\sCouple\s»\sdans…$/)
    expect(sel).toHaveAccessibleDescription(/«\sCouple\s»\sdisparaîtra ; ses questions passeront dans le tag choisi\./)
    const champ = within(sel).getByRole('searchbox', { name: 'Chercher un tag' })
    expect(champ).toHaveFocus()
    const choix = () => within(sel).queryAllByRole('button', { name: /question/ }).map((b) => sp([...b.children].map((e) => e.textContent).join(' ')))
    expect(choix()).toEqual(['Santé 3 questions', 'Sens 1 question', 'Zen aucune question'])
    await u.type(champ, 'SANTE')
    expect(choix()).toEqual(['Santé 3 questions'])
    await u.clear(champ)
    await u.type(champ, 'zzz')
    expect(within(sel).getByText('Aucun tag trouvé.')).toBeInTheDocument()
    await u.clear(champ)
    await u.type(champ, 'san')
    await u.click(within(sel).getByRole('button', { name: /^Santé/ }))
    const conf = alerte(/^Fusionner\s«\sCouple\s»\sdans\s«\sSanté\s»\s\?$/)
    expect(sp(within(conf).getByText(/passeront/).textContent)).toBe(
      'Les 2 questions de « Couple » passeront dans « Santé ». « Couple » disparaîtra. 1 question avait déjà les deux.',
    )
    await u.click(within(conf).getByRole('button', { name: 'Fusionner' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
    expect(await lignes()).toEqual(['Santé 4 questions', 'Sens 1 question', 'Zen aucune question'])
    expect(sp(toast()?.textContent ?? '')).toBe('« Couple » fusionné dans « Santé »')
    await waitFor(() => expect(ligne(/^Santé/)).toHaveFocus())
    expect((await db.tags.get('tag:couple'))?.fusionneDans).toBe('tag:sante')
  })

  it('Annuler ne change rien ; échec d’écriture → « Pas enregistré. Réessaie. », on peut réessayer', async () => {
    const u = await demarrer('#/tags')
    await u.click(within(await ouvrirMenu(u, 'Zen')).getByRole('button', { name: 'Fusionner avec…' }))
    await u.click(within(selecteur()).getByRole('button', { name: /^Sens/ }))
    const conf = alerte(/^Fusionner\s«\sZen\s»\sdans\s«\sSens\s»/)
    expect(sp(within(conf).getByText(/disparaîtra/).textContent)).toBe("« Zen » n'est sur aucune question. « Zen » disparaîtra.")
    await u.click(within(conf).getByRole('button', { name: 'Annuler' }))
    expect(await lignes()).toHaveLength(4)
    let refuser = true
    const refus = function () {
      if (refuser) {
        refuser = false
        throw new Error('disque plein')
      }
    }
    db.tags.hook('updating', refus)
    try {
      await u.click(within(await ouvrirMenu(u, 'Zen')).getByRole('button', { name: 'Fusionner avec…' }))
      await u.click(within(selecteur()).getByRole('button', { name: /^Sens/ }))
      await u.click(screen.getByRole('button', { name: 'Fusionner' }))
      expect(await within(screen.getByRole('alertdialog')).findByRole('alert')).toHaveTextContent('Pas enregistré. Réessaie.')
      await u.click(screen.getByRole('button', { name: 'Fusionner' }))
      await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
      expect(await lignes()).toEqual(['Couple 2 questions', 'Santé 3 questions', 'Sens 1 question'])
    } finally {
      db.tags.hook('updating').unsubscribe(refus)
    }
  })
})

describe('Supprimer… (CA-71)', () => {
  it('confirmation (focus sur Annuler) → le tag disparaît (suppression logique) ; focus sur la ligne suivante, puis la précédente ; double tap = une écriture', async () => {
    const u = await demarrer('#/tags')
    await u.click(within(await ouvrirMenu(u, 'Santé')).getByRole('button', { name: 'Supprimer…' }))
    const conf = alerte(/^Supprimer le tag\s«\sSanté\s»\s\?$/)
    expect(sp(within(conf).getByText(/retiré/).textContent)).toBe('« Santé » sera retiré de 3 questions. Les questions ne sont pas supprimées.')
    expect(within(conf).getByRole('button', { name: 'Annuler' })).toHaveFocus()
    await u.dblClick(within(conf).getByRole('button', { name: 'Supprimer' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
    expect(await lignes()).toEqual(['Couple 2 questions', 'Sens 1 question', 'Zen aucune question'])
    expect(sp(toast()?.textContent ?? '')).toBe('Tag « Santé » supprimé')
    await waitFor(() => expect(ligne(/^Sens/)).toHaveFocus())
    expect((await db.tags.get('tag:sante'))?.supprimeLe).toBeTruthy()
    expect(await db.questionTags.count()).toBe(LIENS.length)
    expect(await modifs()).toBe(1)
    // Dernière ligne : focus sur la précédente.
    await u.click(within(await ouvrirMenu(u, 'Zen')).getByRole('button', { name: 'Supprimer…' }))
    expect(sp(within(screen.getByRole('alertdialog')).getByText(/aucune/).textContent)).toBe("« Zen » n'est sur aucune question.")
    await u.click(screen.getByRole('button', { name: 'Supprimer' }))
    await waitFor(() => expect(ligne(/^Sens/)).toHaveFocus())
  })

  it('dernier tag supprimé : message « Pas encore de tag », focus sur le titre', async () => {
    const u = await demarrer('#/tags', [tag('tag:zen', 'Zen')], [])
    await u.click(within(await ouvrirMenu(u, 'Zen')).getByRole('button', { name: 'Supprimer…' }))
    await u.click(screen.getByRole('button', { name: 'Supprimer' }))
    expect(await screen.findByText(/Pas encore de tag\./)).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('heading', { level: 1, name: 'Tags' })).toHaveFocus())
  })
})

describe('doublons de nom : « Les fusionner » (DT8)', () => {
  it('le moins porté passe dans le plus porté ; il n’en reste qu’un, la note disparaît', async () => {
    const u = await demarrer(
      '#/tags',
      [...TAGS, tag('autre-id', 'santé')],
      [...LIENS, lien('autre-id', 'seed-sens'), lien('autre-id', 'seed-vie')],
    )
    await screen.findByText(/Deux tags s'appellent/)
    await u.click(screen.getByRole('button', { name: 'Les fusionner' }))
    const conf = alerte(/^Fusionner les deux\s«\sSanté\s»\s\?$/)
    expect(sp(within(conf).getByText(/restera/).textContent)).toBe(
      "Le tag « santé » à 2 questions passera dans celui à 3 questions. Il n'en restera qu'un.",
    )
    await u.click(within(conf).getByRole('button', { name: 'Fusionner' }))
    await waitFor(() => expect(screen.queryByText(/Deux tags s'appellent/)).not.toBeInTheDocument())
    expect(await lignes()).toEqual(['Couple 2 questions', 'Santé 4 questions', 'Sens 1 question', 'Zen aucune question'])
    await waitFor(() => expect(ligne(/^Santé/)).toHaveFocus())
    expect((await db.tags.get('autre-id'))?.fusionneDans).toBe('tag:sante')
  })
})

describe('vue Tag : « ⋯ » dans l’en-tête (DT7, I4)', () => {
  it('renommer : le titre suit, focus rendu au « ⋯ »', async () => {
    const u = await demarrer('#/tags/tag%3Asante')
    await screen.findByRole('heading', { level: 1, name: 'Santé' })
    await u.click(menuDe('Santé'))
    await u.click(screen.getByRole('button', { name: 'Renommer' }))
    await u.clear(screen.getByRole('textbox', { name: 'Nouveau nom' }))
    await u.type(screen.getByRole('textbox', { name: 'Nouveau nom' }), 'Forme{Enter}')
    await screen.findByRole('heading', { level: 1, name: 'Forme' })
    await waitFor(() => expect(menuDe('Forme')).toHaveFocus())
  })

  it('fusionner : on arrive sur la vue du tag cible, qui remplace celle-ci dans la pile ; focus sur le titre', async () => {
    const u = await demarrer('#/tags')
    await u.click(await screen.findByRole('button', { name: /^Couple/ }))
    await screen.findByRole('heading', { level: 1, name: 'Couple' })
    await u.click(menuDe('Couple'))
    await u.click(screen.getByRole('button', { name: 'Fusionner avec…' }))
    await u.click(within(selecteur()).getByRole('button', { name: /^Santé/ }))
    await u.click(screen.getByRole('button', { name: 'Fusionner' }))
    const h1 = await screen.findByRole('heading', { level: 1, name: 'Santé' })
    expect(window.location.hash).toBe('#/tags/tag%3Asante')
    await waitFor(() => expect(h1).toHaveFocus())
    await waitFor(() => expect(screen.getByText('4 questions')).toBeInTheDocument())
    expect(screen.queryByText(/a été fusionné dans/)).not.toBeInTheDocument()
    // Retour : l'écran Tags (la vue de « Couple » n'est plus dans la pile).
    await u.click(screen.getByRole('button', { name: 'Retour : Tags' }))
    expect(await lignes()).toEqual(['Santé 4 questions', 'Sens 1 question', 'Zen aucune question'])
  })

  it('supprimer : retour à l’écran précédent, le tag n’y est plus', async () => {
    const u = await demarrer('#/tags')
    await u.click(await screen.findByRole('button', { name: /^Zen/ }))
    await screen.findByRole('heading', { level: 1, name: 'Zen' })
    await u.click(menuDe('Zen'))
    await u.click(screen.getByRole('button', { name: 'Supprimer…' }))
    await u.click(screen.getByRole('button', { name: 'Supprimer' }))
    const h1 = await screen.findByRole('heading', { level: 1, name: 'Tags' })
    await waitFor(() => expect(h1).toHaveFocus())
    await waitFor(async () => expect(await lignes()).toEqual(['Couple 2 questions', 'Santé 3 questions', 'Sens 1 question']))
    expect(screen.queryByText("Ce tag n'existe plus.")).not.toBeInTheDocument()
    expect(sp(toast()?.textContent ?? '')).toBe('Tag « Zen » supprimé')
  })
})
