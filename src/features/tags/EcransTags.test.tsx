/** Écran Tags, vue Tag et accès (F3, T5 : CA-61 puces cliquables, CA-67, CA-68, DT3, DT7, DT8, DT10), via l'appli complète. */
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { App } from '../../App'
import { db } from '../../db/schema'
import type { QuestionTag, Tag } from '../../db/types'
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
const sp = (t: string | null) => (t ?? '').replace(/[  ]/g, ' ').replace(/\s+/g, ' ').trim()
/** Texte d'un bouton, ses blocs séparés par une espace (nom + compteur, texte + état). */
const texte = (b: HTMLElement) =>
  sp([...(b.querySelector(':scope > .corps') ?? b).children].filter((e) => e.tagName === 'SPAN').map((e) => e.textContent).join(' '))
const annonce = () => within(screen.getByRole('main')).getByRole('status')

beforeEach(async () => {
  window.location.hash = ''
  sessionStorage.clear()
  await db.open()
  await Promise.all(db.tables.map((t) => t.clear()))
})
afterEach(() => {
  window.location.hash = ''
})

async function demarrer(hash = '', tags: Tag[] = [], liens: QuestionTag[] = []) {
  await db.tags.bulkAdd(tags)
  await db.questionTags.bulkAdd(liens)
  window.location.hash = hash
  const u = userEvent.setup()
  render(<App />)
  return u
}

/** Réponse (avec sa version) écrite directement dans la base, comme après un import. */
async function repondre(questionId: string, id = `r-${questionId}`, texte = `Réponse de ${questionId}`) {
  await db.reponses.put({ id, questionId, creeLe: J(3), modifieLe: J(3) })
  await db.reponseVersions.put({ id: `v-${id}`, reponseId: id, texte, pourquoi: '', creeLe: J(3) })
}

const TAGS = [tag('tag:sante', 'Santé'), tag('tag:couple', 'Couple'), tag('tag:sens', 'Sens'), tag('tag:vide', 'Zen')]
const LIENS = [
  lien('tag:sante', 'seed-vie'),
  lien('tag:sante', 'seed-corps'),
  lien('tag:sante', 'seed-mort'),
  lien('tag:couple', 'seed-autres'),
  lien('tag:couple', 'seed-bonheur'),
  lien('tag:sens', 'seed-sens'),
]

describe('Accueil : ligne « Tags (N) » (CA-68, DT3, I1)', () => {
  it('absente sans tag', async () => {
    await demarrer()
    await screen.findByRole('heading', { level: 1, name: 'Guide de vie' })
    await screen.findByRole('button', { name: /^Pas encore répondues/ })
    expect(screen.queryByRole('button', { name: /^Tags/ })).not.toBeInTheDocument()
  })

  it('dans la carte « Idées à trier », nom « Tags (N) », les 3 plus utilisés en description ; ouvre l’écran Tags', async () => {
    const u = await demarrer('', TAGS, LIENS)
    const ligne = await screen.findByRole('button', { name: 'Tags (4)' })
    expect(ligne).toHaveAccessibleDescription('Santé · Couple · Sens')
    const items = within(ligne.closest('ul')!).getAllByRole('listitem')
    expect(items).toHaveLength(3)
    expect(items[2]).toContainElement(ligne)
    await u.click(ligne)
    const h1 = await screen.findByRole('heading', { level: 1, name: 'Tags' })
    await waitFor(() => expect(h1).toHaveFocus())
    expect(window.location.hash).toBe('#/tags')
    expect(screen.getByRole('button', { name: 'Retour : Accueil' })).toBeInTheDocument()
  })
})

describe('écran Tags (CA-68, DT8)', () => {
  it('tous les tags actifs par ordre alphabétique avec leur compteur (0 compris, questions supprimées non comptées) ; toucher ouvre la vue', async () => {
    const u = await demarrer(
      '#/tags',
      [...TAGS, tag('tag:supprime', 'Supprimé', { supprimeLe: J(3) }), tag('tag:ancien', 'Ancien', { fusionneDans: 'tag:sante' })],
      [...LIENS, lien('tag:ancien', 'seed-hasard'), lien('tag:couple', 'q-supprimee')],
    )
    await db.questions.put({ id: 'q-supprimee', texte: 'Supprimée ?', creeLe: J(1), modifieLe: J(2), supprimeLe: J(2) })
    const liste = await screen.findByRole('list', { name: 'Tes tags' })
    await waitFor(() => expect([...liste.querySelectorAll<HTMLElement>('[data-tag]')].map(texte)).toEqual([
      'Couple 2 questions',
      'Santé 4 questions',
      'Sens 1 question',
      'Zen aucune question',
    ]))
    expect(screen.getByText('4 tags')).toBeInTheDocument()
    // Pas de filtre à 20 tags ou moins (I4).
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument()
    await u.click(within(liste).getByRole('button', { name: /^Santé/ }))
    await screen.findByRole('heading', { level: 1, name: 'Santé' })
    expect(window.location.hash).toBe('#/tags/tag%3Asante')
    expect(screen.getByRole('button', { name: 'Retour : Tags' })).toBeInTheDocument()
  })

  it('au-delà de 20 tags : « Filtrer les tags » (accents, casse), gardé au retour ; sans résultat, message', async () => {
    const tags = Array.from({ length: 21 }, (_, i) => tag(`t${i}`, `Thème ${String(i).padStart(2, '0')}`))
    tags.push(tag('t-emo', 'Émotions'))
    const u = await demarrer('#/tags', tags)
    const champ = await screen.findByRole('searchbox', { name: 'Filtrer les tags' })
    await u.type(champ, 'EMO')
    const liste = screen.getByRole('list', { name: 'Tes tags' })
    await waitFor(() => expect(liste.querySelectorAll('[data-tag]')).toHaveLength(1))
    await u.click(within(liste).getByRole('button', { name: /^Émotions/ }))
    await screen.findByRole('heading', { level: 1, name: 'Émotions' })
    await u.click(screen.getByRole('button', { name: 'Retour : Tags' }))
    expect(await screen.findByRole('searchbox', { name: 'Filtrer les tags' })).toHaveValue('EMO')
    await u.clear(screen.getByRole('searchbox', { name: 'Filtrer les tags' }))
    await u.type(screen.getByRole('searchbox', { name: 'Filtrer les tags' }), 'zzz')
    expect(await screen.findByText(/Aucun tag pour\s«\szzz\s»\./)).toBeInTheDocument()
  })

  it('« Filtrer les tags » : gardé au retour d’une vue Tag, vidé quand on revient depuis l’Accueil', async () => {
    const tags = Array.from({ length: 21 }, (_, i) => tag(`t${i}`, `Thème ${String(i).padStart(2, '0')}`))
    tags.push(tag('t-emo', 'Émotions'))
    const u = await demarrer('', tags)
    await u.click(await screen.findByRole('button', { name: 'Tags (22)' }))
    const champ = await screen.findByRole('searchbox', { name: 'Filtrer les tags' })
    await u.type(champ, 'emo')
    await u.click(within(screen.getByRole('list', { name: 'Tes tags' })).getByRole('button', { name: /^Émotions/ }))
    await screen.findByRole('heading', { level: 1, name: 'Émotions' })
    await u.click(screen.getByRole('button', { name: 'Retour : Tags' }))
    expect(await screen.findByRole('searchbox', { name: 'Filtrer les tags' })).toHaveValue('emo')
    await u.click(screen.getByRole('button', { name: 'Retour : Accueil' }))
    await u.click(await screen.findByRole('button', { name: 'Tags (22)' }))
    expect(await screen.findByRole('searchbox', { name: 'Filtrer les tags' })).toHaveValue('')
    expect(screen.getByRole('list', { name: 'Tes tags' }).querySelectorAll('[data-tag]')).toHaveLength(22)
  })

  it('doublons de nom (fusion de deux appareils) : signalés en tête, lignes « (en double) »', async () => {
    await demarrer('#/tags', [tag('tag:sante', 'Santé'), tag('autre-id', 'santé'), tag('tag:couple', 'Couple')])
    expect(await screen.findByText(/Deux tags s'appellent\s«\s(S|s)anté\s»\./)).toBeInTheDocument()
    const liste = screen.getByRole('list', { name: 'Tes tags' })
    const doubles = within(liste).getAllByText('(en double)')
    expect(doubles).toHaveLength(2)
    expect(within(liste).getByRole('button', { name: /^Couple/ })).not.toHaveTextContent('en double')
  })

  it('aucun tag (accès direct) : message', async () => {
    await demarrer('#/tags')
    expect(await screen.findByText(/Pas encore de tag\. Ajoutes-en depuis une question avec/)).toBeInTheDocument()
  })
})

describe('vue Tag (CA-67, DT7)', () => {
  it('nom, « N questions », questions par ordre alphabétique avec leur état ; filtres aria-pressed, désactivés à 0 ; toucher ouvre la question', async () => {
    await repondre('seed-corps', 'r-corps', 'Bouger chaque jour')
    await db.classementVersions.put({ id: 'c-corps', questionId: 'seed-corps', ordre: ['r-corps', '?'], ecartees: [], creeLe: J(4) })
    // seed-mort : une réponse écartée → « je ne sais pas ».
    await repondre('seed-mort', 'r-mort', 'Rien')
    await db.classementVersions.put({ id: 'c-mort', questionId: 'seed-mort', ordre: ['?'], ecartees: ['r-mort'], creeLe: J(4) })
    const u = await demarrer('#/tags/tag%3Asante', TAGS, LIENS)
    const h1 = await screen.findByRole('heading', { level: 1, name: 'Santé' })
    expect(h1.previousElementSibling).toHaveTextContent('Tag')
    expect(screen.getByText('3 questions')).toBeInTheDocument()
    const liste = screen.getByRole('list', { name: 'Questions du tag Santé' })
    expect(within(liste).getAllByRole('button').map(texte)).toEqual([
      // n°1 dans le fil vert (pastille « Fil vert : »), « Pas encore répondue », « ? Je ne sais pas encore ».
      'Comment prendre soin de son corps et de sa santé ? Fil vert : Bouger chaque jour',
      "Qu'est-ce que la vie ? Pas encore répondue",
      'Que penser de la mort ? ?Je ne sais pas encore',
    ])
    const filtres = screen.getByRole('group', { name: 'Filtrer' })
    const [toutes, pasRep, jsnp] = within(filtres).getAllByRole('button')
    expect(toutes).toHaveTextContent('Toutes (3)')
    expect(toutes).toHaveAttribute('aria-pressed', 'true')
    expect(pasRep).toHaveTextContent('Pas répondues (1)')
    expect(jsnp).toHaveTextContent('Je ne sais pas (1)')
    expect(pasRep).toHaveAttribute('aria-pressed', 'false')

    await u.click(pasRep)
    expect(pasRep).toHaveAttribute('aria-pressed', 'true')
    expect(within(liste).getAllByRole('button')).toHaveLength(1)
    expect(annonce()).toHaveTextContent('1 question')
    expect(sessionStorage.getItem('guide-de-vie:filtre-tag:tag:sante')).toBe('pas_repondues')

    await u.click(within(liste).getByRole('button'))
    await screen.findByRole('heading', { level: 1, name: "Qu'est-ce que la vie ?" })
    expect(window.location.hash).toBe('#/q/seed-vie')
    // Retour : le filtre est gardé.
    await u.click(screen.getByRole('button', { name: 'Retour : Santé' }))
    await screen.findByRole('heading', { level: 1, name: 'Santé' })
    expect(within(screen.getByRole('group', { name: 'Filtrer' })).getByRole('button', { name: 'Pas répondues (1)' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  })

  it('filtre à 0 : désactivé avec son nombre ; filtre actif qui tombe à 0 → « Toutes », annoncé', async () => {
    sessionStorage.setItem('guide-de-vie:filtre-tag:tag:couple', 'pas_repondues')
    await demarrer('#/tags/tag%3Acouple', TAGS, LIENS)
    await screen.findByRole('heading', { level: 1, name: 'Couple' })
    const filtres = screen.getByRole('group', { name: 'Filtrer' })
    expect(within(filtres).getByRole('button', { name: 'Je ne sais pas (0)' })).toBeDisabled()
    expect(within(filtres).getByRole('button', { name: 'Pas répondues (2)' })).toHaveAttribute('aria-pressed', 'true')
    await repondre('seed-autres')
    await repondre('seed-bonheur')
    await waitFor(() => expect(within(filtres).getByRole('button', { name: 'Toutes (2)' })).toHaveAttribute('aria-pressed', 'true'))
    expect(within(filtres).getByRole('button', { name: 'Pas répondues (0)' })).toBeDisabled()
    expect(annonce()).toHaveTextContent('Plus aucune question dans ce filtre.')
    await waitFor(() => expect(sessionStorage.getItem('guide-de-vie:filtre-tag:tag:couple')).toBeNull())
  })

  it('au-delà de 100 questions : « Afficher plus (N restantes) », focus sur la première nouvelle ligne', async () => {
    const questions = Array.from({ length: 105 }, (_, i) => ({ id: `q${i}`, texte: `Question ${String(i).padStart(3, '0')} ?`, creeLe: J(1), modifieLe: J(1) }))
    await db.questions.bulkAdd(questions)
    const u = await demarrer(
      '#/tags/tag%3Asante',
      [tag('tag:sante', 'Santé')],
      questions.map((q) => lien('tag:sante', q.id)),
    )
    await screen.findByRole('heading', { level: 1, name: 'Santé' })
    const liste = screen.getByRole('list', { name: 'Questions du tag Santé' })
    expect(within(liste).getAllByRole('listitem')).toHaveLength(100)
    await u.click(screen.getByRole('button', { name: 'Afficher plus (5 restantes)' }))
    expect(within(liste).getAllByRole('listitem')).toHaveLength(105)
    expect(within(liste).getAllByRole('button')[100]).toHaveFocus()
    expect(within(liste).getAllByRole('button')[100]).toHaveTextContent(/^Question 100/)
    expect(screen.queryByRole('button', { name: /^Afficher plus/ })).not.toBeInTheDocument()
  })

  it('tag sans question : message ; tag fusionné : vue du tag qui le remplace + note ; tag supprimé : « Ce tag n’existe plus. »', async () => {
    await demarrer('#/tags/tag%3Avide', [...TAGS, tag('tag:ancien', 'Ancien', { fusionneDans: 'tag:sante' }), tag('tag:mort', 'Parti', { supprimeLe: J(2) })], LIENS)
    await screen.findByRole('heading', { level: 1, name: 'Zen' })
    expect(screen.getByText(/Aucune question n'a ce tag\. Ajoute-le depuis une question avec/)).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'Filtrer' })).not.toBeInTheDocument()

    window.location.hash = '#/tags/tag%3Aancien'
    await screen.findByRole('heading', { level: 1, name: 'Santé' })
    expect(screen.getByText(/«\sAncien\s» a été fusionné dans\s«\sSanté\s»\./)).toBeInTheDocument()

    window.location.hash = '#/tags/tag%3Amort'
    expect(await screen.findByText("Ce tag n'existe plus.")).toBeInTheDocument()
    expect(screen.getByRole('button', { name: "Revenir à l'Accueil" })).toBeInTheDocument()
  })
})

describe('écran Question : les puces ouvrent la vue du tag (CA-61)', () => {
  it('« Tag : Santé » ouvre la vue ; le retour revient à la question', async () => {
    const u = await demarrer('#/q/seed-vie', TAGS, LIENS)
    await screen.findByRole('heading', { level: 1, name: "Qu'est-ce que la vie ?" })
    await u.click(screen.getByRole('button', { name: 'Tag : Santé' }))
    await screen.findByRole('heading', { level: 1, name: 'Santé' })
    await u.click(screen.getByRole('button', { name: "Retour : Qu'est-ce que la vie ?" }))
    await screen.findByRole('heading', { level: 1, name: "Qu'est-ce que la vie ?" })
  })
})
