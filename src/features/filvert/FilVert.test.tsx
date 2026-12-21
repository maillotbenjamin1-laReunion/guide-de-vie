import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { App } from '../../App'
import { db } from '../../db/schema'
import { TABLES } from '../../domain/etat'
import { donneesDepuisEtat } from '../../domain/sauvegarde'
import { CLE_SEED_FAIT } from '../../domain/seed'
import { graphe, type Graphe } from '../../test/graphe'
import { oublierReplis } from './replis'

/**
 * A → a1 (n°1) → B → b1 → D → d1 ; a1 → C (« ? ») ; A → a2 → H (branche non retenue) ;
 * E → e1 → C (pont : C est développée sous a1, renvoi sous e1).
 */
const EXEMPLE: Graphe = {
  racines: ['A', 'E'],
  reponses: { A: ['a1', 'a2'], B: ['b1'], C: [], D: ['d1'], E: ['e1'], H: ['h1'] },
  sous: { a1: ['B', 'C'], b1: ['D'], a2: ['H'], e1: ['C'] },
}

async function remplir(g: Graphe) {
  const d = donneesDepuisEtat(graphe(g))
  for (const t of TABLES) await db.table(t).bulkPut(d[t])
  await db.meta.put({ cle: CLE_SEED_FAIT, valeur: '2026-12-01T00:00:00.000Z' }) // pas de grandes questions de départ
}

beforeEach(async () => {
  window.location.hash = ''
  oublierReplis()
  await db.open()
  await Promise.all(db.tables.map((t) => t.clear()))
})
afterEach(() => {
  window.location.hash = ''
})

async function ouvrirFilVert(g: Graphe = EXEMPLE) {
  await remplir(g)
  const u = userEvent.setup()
  render(<App />)
  await u.click(await screen.findByRole('button', { name: 'Fil vert' }))
  await screen.findByRole('heading', { level: 1, name: 'Fil vert' })
  return u
}
const arbre = () => screen.getByRole('list', { name: 'Ton fil vert' })
const q = (nom: string) => screen.getByRole('button', { name: new RegExp(`^${nom.replace('?', '\\?')}`) })
/** Réponse du fil vert (pastille + « Fil vert : » masqué). */
const n1 = (texte: string) => screen.getByRole('button', { name: new RegExp(`^Fil vert :\\s*${texte}$`) })
const jsnp = () => screen.queryAllByRole('button', { name: 'Je ne sais pas encore' })
/** Chevron séparé (décision de B) : « Replier « … » » quand dépliée, « Déplier « … » » quand repliée. */
const chevron = (nom: string) => screen.getByRole('button', { name: new RegExp(`^(Replier|Déplier) « ${nom.replace('?', '\\?')} »$`) })
const ouvertes = () => screen.getByRole('button', { name: /^Encore ouvertes \(\d+\)$/ })
const ariane = () => screen.getByRole('navigation', { name: "Fil d'Ariane" })

describe('onglet Fil vert (CA-31 à CA-35)', () => {
  it('plan indenté sur 2 niveaux, n°1 vertes, « ? », renvoi, « plus loin », bilan', async () => {
    await ouvrirFilVert()
    const racines = within(arbre()).getAllByRole('listitem').filter((li) => li.parentElement === arbre())
    expect(racines).toHaveLength(2)
    expect(chevron('Question A ?')).toHaveAttribute('aria-expanded', 'true')
    expect(q('Question A ?')).not.toHaveAttribute('aria-expanded')
    expect(n1('Réponse a1')).toBeInTheDocument()
    // Niveau 2 : B et C ; D (niveau 3) seulement derrière « 1 question plus loin ».
    expect(q('Question B ?')).toBeInTheDocument()
    expect(n1('Réponse b1')).toBeInTheDocument()
    expect(screen.queryByText('Question D ?')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^1 question plus loin\s*sous « Question B \? »$/ })).toBeInTheDocument()
    // C : « Je ne sais pas encore » : ni dans l'arbre ni en renvoi, mais dans « Encore ouvertes (1) », repliée (CA-32).
    expect(screen.queryByRole('button', { name: /^Question C/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /déjà développée sous/ })).not.toBeInTheDocument()
    expect(jsnp()).toHaveLength(0)
    expect(ouvertes()).toHaveTextContent(/^Encore ouvertes \(1\)$/)
    expect(ouvertes()).toHaveAttribute('aria-expanded', 'false')
    // E n'a plus rien à déplier (son seul enfant, C, est ouverte) : pas de chevron.
    expect(screen.queryByRole('button', { name: /« Question E \? »$/ })).not.toBeInTheDocument()
    // Branche non retenue : H absente.
    expect(screen.queryByText('Question H ?')).not.toBeInTheDocument()
    // Bilan (CA-35, CA-60) : a1, b1, d1, e1 ; C n'a aucune réponse (« je ne sais pas » à 0 : omis).
    expect(screen.getByText(/^Au .+ 2026 : 4 réponses · 1 pas encore répondue$/)).toBeInTheDocument()
  })

  it('replier une question, la retrouver repliée en revenant ; tout déplier / tout replier', async () => {
    const u = await ouvrirFilVert()
    await u.click(chevron('Question A ?'))
    expect(chevron('Question A ?')).toHaveAttribute('aria-expanded', 'false')
    expect(chevron('Question A ?')).toHaveAccessibleName(/^Déplier «\sQuestion A\s\?\s»$/)
    expect(chevron('Question A ?')).toHaveFocus()
    expect(screen.queryByText('Question B ?')).not.toBeInTheDocument()
    expect(n1('Réponse a1')).toBeInTheDocument() // la n°1 reste
    // Autre onglet puis retour : l'état est conservé pendant la session.
    await u.click(screen.getByRole('button', { name: 'Accueil' }))
    await screen.findByRole('heading', { level: 1, name: 'Guide de vie' })
    await u.click(screen.getByRole('button', { name: 'Fil vert' }))
    await screen.findByRole('heading', { level: 1, name: 'Fil vert' })
    expect(chevron('Question A ?')).toHaveAttribute('aria-expanded', 'false')

    await u.click(screen.getByRole('button', { name: 'Tout déplier' }))
    expect(chevron('Question A ?')).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('Tout est déplié.')).toHaveAttribute('role', 'status')
    await u.click(screen.getByRole('button', { name: 'Tout replier' }))
    expect(chevron('Question A ?')).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByText('Tout est replié.')).toHaveAttribute('role', 'status')
  })

  it('toucher le titre d’une question l’ouvre toujours, dépliée ou repliée (décision de B)', async () => {
    const u = await ouvrirFilVert()
    await u.click(q('Question A ?'))
    expect(await screen.findByRole('heading', { level: 1, name: 'Question A ?' })).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Retour : Fil vert' }))
    await screen.findByRole('heading', { level: 1, name: 'Fil vert' })
    expect(chevron('Question A ?')).toHaveAttribute('aria-expanded', 'true') // rien n'a été replié
    await u.click(chevron('Question A ?'))
    await u.click(q('Question A ?'))
    expect(await screen.findByRole('heading', { level: 1, name: 'Question A ?' })).toBeInTheDocument()
  })

  it('« Encore ouvertes (N) » : repliée, puis la liste avec l’endroit ; état gardé en session ; « Ta vérité » en haut', async () => {
    const u = await ouvrirFilVert()
    await u.click(ouvertes())
    expect(ouvertes()).toHaveAttribute('aria-expanded', 'true')
    // Chaque ligne porte son état (CA-60) : C n'a aucune réponse.
    const ligne = screen.getByRole('button', { name: /^Question C \?\s*Pas encore répondue\s*Sous « Question A \? »$/ })
    // En fin de liste : après l'arbre.
    expect(arbre().compareDocumentPosition(ligne) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    await u.click(screen.getByRole('button', { name: 'Accueil' }))
    await screen.findByRole('heading', { level: 1, name: 'Guide de vie' })
    await u.click(screen.getByRole('button', { name: 'Fil vert' }))
    await screen.findByRole('heading', { level: 1, name: 'Fil vert' })
    expect(ouvertes()).toHaveAttribute('aria-expanded', 'true')
    sessionStorage.clear()
  })

  it('« N questions plus loin » : entrer dans la branche, fil d’Ariane, retour', async () => {
    const u = await ouvrirFilVert()
    await u.click(screen.getByRole('button', { name: /^1 question plus loin/ }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Fil vert : Question B ?' })).toHaveFocus()
    expect(within(ariane()).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Fil vert', 'Question A ?', 'Question B ?'])
    expect(screen.getByRole('list', { name: 'Fil vert sous « Question B ? »' })).toBeInTheDocument()
    expect(q('Question D ?')).toBeInTheDocument()
    expect(n1('Réponse d1')).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Retour : Fil vert' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Fil vert' })).toBeInTheDocument()
  })

  it('renvoi « déjà développée sous … » : entre dans la branche où elle est développée', async () => {
    // C a une n°1 ici (un renvoi vers une question encore ouverte est masqué).
    const u = await ouvrirFilVert({ racines: ['A', 'E'], reponses: { A: ['a1'], C: ['c1'], E: ['e1'] }, sous: { a1: ['C'], e1: ['C'] } })
    expect(screen.getByRole('button', { name: /^Question C \?\s*\(rangée/ })).toHaveAccessibleName(/^Question C\s\?\s*\(rangée à plusieurs endroits\)$/)
    // Nom exact, sans espace avant la virgule.
    expect(screen.getByRole('button', { name: 'Question C ?, déjà développée sous « Question A ? »' })).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: /déjà développée sous/ }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Fil vert : Question C ?' })).toBeInTheDocument()
    expect(within(ariane()).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Fil vert', 'Question A ?', 'Question C ?'])
  })

  it('toucher une réponse ouvre la réponse ; « Je ne sais pas encore » ou une question sans suite ouvre la question', async () => {
    const u = await ouvrirFilVert()
    await u.click(n1('Réponse a1'))
    expect(await screen.findByText('Réponse n°1 · dans ton fil vert')).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Retour : Fil vert' }))
    await screen.findByRole('heading', { level: 1, name: 'Fil vert' })
    // Une question encore ouverte s'ouvre depuis « Encore ouvertes », avec son chemin.
    await u.click(ouvertes())
    await u.click(screen.getByRole('button', { name: /^Question C \?/ }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Question C ?' })).toBeInTheDocument()
    expect(within(ariane()).getAllByRole('listitem').map((li) => li.textContent?.replace(/\s/g, ' '))).toEqual(['Accueil', 'Question A ?'])
    sessionStorage.clear()
  })

  it('tout en « ? » : la note, et tout est dans « Encore ouvertes (2) » ; pas d’arbre vide ni de « Tout déplier »', async () => {
    await ouvrirFilVert({ racines: ['A', 'E'], reponses: { A: ['a1'], E: [] }, sous: {}, classements: { A: { ordre: ['?', 'a1'] } } })
    expect(screen.getByText('Ton fil vert se remplit quand tu mets une réponse en n°1.')).toBeInTheDocument()
    expect(screen.queryByRole('list', { name: 'Ton fil vert' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Tout déplier' })).not.toBeInTheDocument()
    // Même N que le total du bilan : A en « ? » (une réponse), E sans aucune réponse (CA-60).
    expect(ouvertes()).toHaveTextContent(/^Encore ouvertes \(2\)$/)
    expect(screen.getByText(/0 réponse · 1 « je ne sais pas » · 1 pas encore répondue$/)).toBeInTheDocument()
    await userEvent.setup().click(ouvertes())
    expect(screen.getByRole('button', { name: /^Question A \?\s*Je ne sais pas encore\s*Grande question$/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Question E \?\s*Pas encore répondue\s*Grande question$/ })).toBeInTheDocument()
    sessionStorage.clear()
  })

  it('aucune grande question : message, pas d’arbre', async () => {
    await ouvrirFilVert({ racines: [], reponses: {}, sous: {} })
    expect(screen.getByText(/Pas encore de grande question/)).toBeInTheDocument()
    expect(screen.queryByRole('list', { name: 'Ton fil vert' })).not.toBeInTheDocument()
  })

  it('branche d’une question qui n’est plus dans le fil vert (lien ancien) : message et accès à la question', async () => {
    await remplir(EXEMPLE)
    window.location.hash = '#/filvert/H'
    const u = userEvent.setup()
    render(<App />)
    expect(await screen.findByText(/« Question H \? » n'est plus dans ton fil vert/)).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Ouvrir la question' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Question H ?' })).toBeInTheDocument()
  })

  it('boucle (après une fusion) : l’affichage se termine, la question déjà vue en renvoi (CA-34)', async () => {
    await ouvrirFilVert({ racines: ['A'], reponses: { A: ['a1'], B: ['b1'] }, sous: { a1: ['B'], b1: ['A'] } })
    await userEvent.setup().click(screen.getByRole('button', { name: /^1 question plus loin/ }))
    await screen.findByRole('heading', { level: 1, name: 'Fil vert : Question B ?' })
    expect(screen.getByRole('button', { name: /^Question A \?.*déjà développée sous tes grandes questions$/ })).toBeInTheDocument()
  })

  it('grand arbre (2 000 questions) : seuls 2 niveaux sont rendus', async () => {
    const racines: string[] = []
    const reponses: Record<string, string[]> = {}
    const sous: Record<string, string[]> = {}
    for (let g = 0; g < 20; g++) {
      racines.push(`G${g}`)
      reponses[`G${g}`] = [`G${g}r`]
      sous[`G${g}r`] = []
      for (let k = 0; k < 3; k++) {
        const s = `G${g}_${k}`
        sous[`G${g}r`].push(s)
        reponses[s] = [`${s}r`]
        sous[`${s}r`] = []
        for (let m = 0; m < 32; m++) {
          const t = `${s}_${m}`
          sous[`${s}r`].push(t)
          reponses[t] = [`${t}r`]
        }
      }
    }
    await remplir({ racines, reponses, sous })
    const u = userEvent.setup()
    render(<App />)
    const t0 = performance.now()
    await u.click(await screen.findByRole('button', { name: 'Fil vert' }))
    await screen.findByRole('heading', { level: 1, name: 'Fil vert' })
    const duree = performance.now() - t0
    expect(screen.getAllByRole('button', { name: /plus loin/ })).toHaveLength(60)
    expect(screen.getAllByRole('button', { name: /^32 questions plus loin/ })).toHaveLength(60)
    expect(screen.getAllByRole('button', { name: /^Fil vert :/ })).toHaveLength(80)
    expect(screen.getByText(/^Au .+ : 2000 réponses/)).toBeInTheDocument()
    expect(duree).toBeLessThan(3000) // jsdom, large marge ; mesure indicative
  })
})
