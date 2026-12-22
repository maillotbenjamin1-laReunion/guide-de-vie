import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { App } from '../../App'
import { ecrire } from '../../db/ecrire'
import { db } from '../../db/schema'
import { JSNP, RACINE } from '../../db/types'
import { MAX_PAR_GROUPE } from './Chercher'

const J = (j: number) => `2026-12-${String(j).padStart(2, '0')}T10:00:00.000Z`

beforeEach(async () => {
  window.location.hash = ''
  await db.open()
  await Promise.all(db.tables.map((t) => t.clear()))
})
afterEach(() => {
  window.location.hash = ''
})

/** Une grande question « trancher », deux réponses (n°1 dans le fil vert, une écartée), une idée. */
async function donnees() {
  await db.questions.add({ id: 'q1', texte: 'Comment trancher entre raison et émotion ?', creeLe: J(1), modifieLe: J(1) })
  await db.rattachements.add({ id: `${RACINE}>q1`, questionId: 'q1', parentId: RACINE, ordre: 100, creeLe: J(1), modifieLe: J(1) })
  await db.reponses.bulkAdd([
    { id: 'r1', questionId: 'q1', creeLe: J(2), modifieLe: J(2) },
    { id: 'r2', questionId: 'q1', creeLe: J(2), modifieLe: J(2) },
  ])
  await db.reponseVersions.bulkAdd([
    { id: 'v1', reponseId: 'r1', texte: 'Les émotions savent souvent avant la raison', pourquoi: 'Lu chez Damasio.', creeLe: J(2) },
    { id: 'v2', reponseId: 'r2', texte: 'Il faut toujours trancher par la raison', pourquoi: '', creeLe: J(2) },
  ])
  await db.classementVersions.add({ id: 'c', questionId: 'q1', ordre: ['r1', JSNP], ecartees: ['r2'], creeLe: J(3) })
  await db.idees.add({ id: 'i1', texte: 'Trancher plus vite les petites décisions', creeLe: J(4), modifieLe: J(4) })
}

async function ouvrir(hash = '#/chercher') {
  window.location.hash = hash
  const u = userEvent.setup()
  render(<App />)
  await screen.findByRole('searchbox', { name: 'Chercher' })
  return u
}

const champ = () => screen.getByRole('searchbox', { name: 'Chercher' })
const groupe = (nom: RegExp) => screen.getByRole('region', { name: nom })

describe('onglet Chercher (CA-48 à CA-51)', () => {
  it('le champ a le focus en touchant l’onglet ; note d’aide quand il est vide', async () => {
    await donnees()
    window.location.hash = ''
    const u = userEvent.setup()
    render(<App />)
    await u.click(await screen.findByRole('button', { name: 'Chercher' }))
    expect(champ()).toHaveFocus()
    expect(screen.getByText(/essaie « tranhcer »/)).toBeInTheDocument()
    expect(champ()).toHaveAttribute('type', 'search')
    expect(champ()).toHaveAttribute('autocorrect', 'off')
  })

  it('« tranhcer » : résultats groupés (Questions, Réponses, Idées), mots surlignés, rang et fil vert', async () => {
    await donnees()
    const u = await ouvrir()
    expect(champ()).toHaveFocus() // ouverture directe sur l'onglet
    await u.type(champ(), 'tranhcer')

    const questions = await waitFor(() => groupe(/^Questions \(1\)/))
    const bQ = within(questions).getByRole('button')
    expect(bQ).toHaveTextContent('Comment trancher entre raison et émotion ?')
    expect(bQ.querySelector('mark')).toHaveTextContent('trancher')
    expect(bQ).toHaveTextContent('Les émotions savent souvent avant la raison') // sa n°1

    const reponses = groupe(/^Réponses \(1\)/)
    expect(within(reponses).getByRole('button')).toHaveTextContent('« Il faut toujours trancher par la raison »')
    expect(within(reponses).getByRole('button')).toHaveTextContent('écartée')
    expect(within(groupe(/^Idées à trier \(1\)/)).getByRole('button').querySelector('mark')).toHaveTextContent('Trancher')

    // Ordre des groupes (CA-48) ; un groupe vide (ici Astuces) est masqué dès qu'il y a un résultat (Design, phase 2).
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
      'Questions (1)',
      'Réponses (1)',
      'Idées à trier (1)',
    ])
    expect(screen.getByText('3 résultats.')).toBeInTheDocument()
  })

  it('réponse du fil vert : pastille, « n°1 » ; recherche dans le « pourquoi » avec extrait', async () => {
    await donnees()
    const u = await ouvrir()
    await u.type(champ(), 'damasio')
    const b = within(await waitFor(() => groupe(/^Réponses \(1\)/))).getByRole('button')
    expect(b).toHaveTextContent('Fil vert : « Les émotions savent souvent avant la raison »')
    expect(b).toHaveTextContent('Pourquoi : Lu chez Damasio.')
    expect(b).toHaveTextContent('n°1')
    expect(b.querySelector('.point')).not.toBeNull()
    expect(b.querySelector('mark')).toHaveTextContent('Damasio')
  })

  it('un résultat ouvre son écran ; au retour la recherche est toujours là', async () => {
    await donnees()
    const u = await ouvrir()
    await u.type(champ(), 'trancher')
    await u.click(within(await waitFor(() => groupe(/^Questions/))).getByRole('button'))
    expect(await screen.findByRole('heading', { level: 1, name: 'Comment trancher entre raison et émotion ?' })).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Retour : Chercher' }))
    expect(await screen.findByRole('searchbox', { name: 'Chercher' })).toHaveValue('trancher')
    expect(groupe(/^Questions \(1\)/)).toBeInTheDocument()
    await u.click(within(groupe(/^Idées/)).getByRole('button'))
    expect(await screen.findByRole('heading', { level: 1, name: 'Idées à trier (1)' })).toBeInTheDocument()
  })

  it('« Effacer la recherche » vide le champ et y laisse le focus', async () => {
    await donnees()
    const u = await ouvrir()
    await u.type(champ(), 'raison')
    await u.click(screen.getByRole('button', { name: 'Effacer la recherche' }))
    expect(champ()).toHaveValue('')
    expect(champ()).toHaveFocus()
    expect(screen.getByText(/essaie « tranhcer »/)).toBeInTheDocument()
  })

  it('rien trouvé → « L’ajouter en idée » : idée enregistrée, champ vidé (CA-50)', async () => {
    const u = await ouvrir()
    await u.type(champ(), 'Ornithorynque bleu')
    expect(await screen.findByText('Rien trouvé pour « Ornithorynque bleu ».')).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: "L'ajouter en idée" }))
    expect(await screen.findByText('Ajoutée dans « Idées à trier »')).toBeInTheDocument()
    expect(champ()).toHaveValue('')
    expect(champ()).toHaveFocus()
    const idees = await db.idees.toArray()
    expect(idees.map((i) => i.texte)).toEqual(['Ornithorynque bleu'])
    // L'index suit l'écriture : la nouvelle idée est trouvée.
    await u.type(champ(), 'ornitorynque')
    expect(within(await waitFor(() => groupe(/^Idées à trier \(1\)/))).getByRole('button')).toHaveTextContent('Ornithorynque bleu')
  })

  it('le texte trouvé reste du texte (jamais du HTML)', async () => {
    await db.idees.add({ id: 'x', texte: '<img src=x onerror="window.pirate=1"> piège', creeLe: J(1), modifieLe: J(1) })
    const u = await ouvrir()
    await u.type(champ(), 'piege')
    const b = within(await waitFor(() => groupe(/^Idées à trier \(1\)/))).getByRole('button')
    expect(b).toHaveTextContent('<img src=x onerror="window.pirate=1"> piège')
    expect(b.querySelector('img')).toBeNull()
  })

  it(`plus de ${MAX_PAR_GROUPE} résultats dans un groupe : liste coupée avec le nombre restant`, async () => {
    await db.idees.bulkAdd(
      Array.from({ length: MAX_PAR_GROUPE + 5 }, (_, i) => ({ id: `i${i}`, texte: `Zèbre ${i}`, creeLe: J(1), modifieLe: J(1) })),
    )
    const u = await ouvrir()
    await u.type(champ(), 'zebre')
    const g = await waitFor(() => groupe(new RegExp(`^Idées à trier \\(${MAX_PAR_GROUPE + 5}\\)`)))
    expect(within(g).getAllByRole('button')).toHaveLength(MAX_PAR_GROUPE)
    expect(within(g).getByText('… et 5 autres. Précise ta recherche pour les voir.')).toBeInTheDocument()
  })
})

describe('tags dans Chercher (F3, T6, CA-66, DT9)', () => {
  async function avecTags() {
    await donnees()
    await db.questions.add({ id: 'q2', texte: 'Faut-il courir chaque jour ?', creeLe: J(1), modifieLe: J(1) })
    await db.rattachements.add({ id: `${RACINE}>q2`, questionId: 'q2', parentId: RACINE, ordre: 101, creeLe: J(1), modifieLe: J(1) })
    await db.tags.bulkAdd([
      { id: 'tag:jardinage', nom: 'Jardinage', cle: 'jardinage', creeLe: J(1), modifieLe: J(1) },
      { id: 'tag:corps', nom: 'Corps', cle: 'corps', creeLe: J(1), modifieLe: J(1) },
    ])
    await db.questionTags.bulkAdd([
      { id: 'tag:jardinage>q1', tagId: 'tag:jardinage', questionId: 'q1', creeLe: J(1), modifieLe: J(1) },
      { id: 'tag:jardinage>q2', tagId: 'tag:jardinage', questionId: 'q2', creeLe: J(1), modifieLe: J(1) },
      { id: 'tag:corps>q2', tagId: 'tag:corps', questionId: 'q2', creeLe: J(1), modifieLe: J(1) },
    ])
  }

  it('« jradinage » : groupe « Tags » avant « Questions », puce surlignée et compteur ; étiquette du tag sur chaque question', async () => {
    await avecTags()
    const u = await ouvrir()
    await u.type(champ(), 'jradinage')
    const tags = await waitFor(() => groupe(/^Tags \(1\)/))
    const bT = within(tags).getByRole('button')
    expect(bT).toHaveTextContent('Tag : Jardinage')
    expect(bT).toHaveTextContent('2 questions')
    expect(bT.querySelector('.puce-tag mark')).toHaveTextContent('Jardinage')
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['Tags (1)', 'Questions (2)'])

    const lignes = within(groupe(/^Questions \(2\)/)).getAllByRole('button')
    for (const b of lignes) {
      const tag = b.querySelector('.tags-ligne .tag')!
      expect(tag).toHaveTextContent('Tag : Jardinage')
      expect(tag.querySelector('mark')).toHaveTextContent('Jardinage')
    }
    // Seul le tag trouvé est affiché (pas « Corps »).
    expect(within(groupe(/^Questions/)).queryByText('Corps')).toBeNull()
  })

  it('doublons de nom : le plus porté d’abord, chacun marqué « (en double) » (DT9)', async () => {
    await avecTags()
    await db.tags.add({ id: 'u1', nom: 'jardinage', cle: 'jardinage', creeLe: J(2), modifieLe: J(2) })
    const u = await ouvrir()
    await u.type(champ(), 'jardinage')
    const boutons = within(await waitFor(() => groupe(/^Tags \(2\)/))).getAllByRole('button')
    expect(boutons.map((b) => b.textContent?.replace(/\s+/g, ' ').trim())).toEqual([
      'Tag : Jardinage (en double)2 questions',
      'Tag : jardinage (en double)0 question',
    ])
  })

  it('une question trouvée par son texte n’affiche pas ses tags', async () => {
    await avecTags()
    const u = await ouvrir()
    await u.type(champ(), 'courir')
    const b = within(await waitFor(() => groupe(/^Questions \(1\)/))).getByRole('button')
    expect(b.querySelector('.tags-ligne')).toBeNull()
  })

  it('toucher le tag ouvre sa vue ; retour sur Chercher avec la recherche', async () => {
    await avecTags()
    const u = await ouvrir()
    await u.type(champ(), 'jardinage')
    await u.click(within(await waitFor(() => groupe(/^Tags \(1\)/))).getByRole('button'))
    expect(await screen.findByRole('heading', { level: 1, name: 'Jardinage' })).toBeInTheDocument()
    // Vue chargée (chunk paresseux : l'écran de chargement porte déjà le titre).
    expect(await screen.findByText('2 questions')).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Retour : Chercher' }))
    expect(await screen.findByRole('searchbox', { name: 'Chercher' })).toHaveValue('jardinage')
  })

  it('après suppression du tag, les résultats suivent sans rechargement', async () => {
    await avecTags()
    const u = await ouvrir()
    await u.type(champ(), 'jardinage')
    await waitFor(() => groupe(/^Tags \(1\)/))
    await ecrire([{ table: 'tags', fiche: { id: 'tag:jardinage', nom: 'Jardinage', cle: 'jardinage', creeLe: J(1), modifieLe: J(5), supprimeLe: J(5) } }])
    expect(await screen.findByText('Rien trouvé pour « jardinage ».')).toBeInTheDocument()
  })
})
