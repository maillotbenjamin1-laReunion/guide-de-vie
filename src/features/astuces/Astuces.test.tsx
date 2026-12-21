/**
 * Astuces (étape 12) : onglet (CA-46), fiche, « Soutenir une réponse » / « Accrocher une astuce » (CA-47), ranger une
 * idée en astuce (CA-3), recherche (CA-49), science du « pourquoi » (CA-S10), suppression logique.
 */
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { App } from '../../App'
import { db } from '../../db/schema'
import { JSNP } from '../../db/types'
import { filtreGarde } from './textes'

const J = (j: number) => `2026-12-${String(j).padStart(2, '0')}T10:00:00.000Z`

beforeEach(async () => {
  window.location.hash = ''
  filtreGarde.ecrire('')
  await db.open()
  await Promise.all(db.tables.map((t) => t.clear()))
})
afterEach(() => {
  window.location.hash = ''
})

/** « Qu'est-ce que la vie ? » : Alpha (n°1). Astuce a1 « Quand je n'arrive pas à trancher » (déclencheur trancher). */
async function donnees({ astuce = true, soutien = false } = {}) {
  await db.reponses.add({ id: 'ra', questionId: 'seed-vie', creeLe: J(1), modifieLe: J(1) })
  await db.reponseVersions.add({ id: 'va', reponseId: 'ra', texte: 'Alpha', pourquoi: '', creeLe: J(1) })
  await db.classementVersions.add({ id: 'c', questionId: 'seed-vie', ordre: ['ra', JSNP], ecartees: [], creeLe: J(2) })
  if (astuce)
    await db.astuces.add({
      id: 'a1',
      situation: "Quand je n'arrive pas à trancher",
      astuce: 'Pile ou face, et observer ce que j’espère',
      pourquoi: 'La réaction révèle ma préférence',
      declencheurs: ['décider', 'trancher'],
      creeLe: J(3),
      modifieLe: J(3),
    })
  if (soutien) await db.soutiens.add({ id: 'a1>ra', astuceId: 'a1', reponseId: 'ra', creeLe: J(4), modifieLe: J(4) })
}

async function demarrer(hash: string) {
  window.location.hash = hash
  const u = userEvent.setup()
  render(<App />)
  return u
}

describe('onglet Astuces (CA-46)', () => {
  it('vide : « Pas encore d’astuce. » ; création avec champs obligatoires, déclencheurs en étiquettes', async () => {
    const u = await demarrer('#/astuces')
    await screen.findByRole('heading', { level: 1, name: 'Astuces (0)' })
    expect(screen.getByText(/Pas encore d'astuce\./)).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Nouvelle astuce' }))
    const f = screen.getByRole('dialog', { name: 'Nouvelle astuce' })
    await u.click(within(f).getByRole('button', { name: 'Créer' }))
    expect(within(f).getAllByText('À remplir.')).toHaveLength(2)
    expect(within(f).getByRole('textbox', { name: 'Situation' })).toHaveFocus()
    expect(await db.astuces.count()).toBe(0)
    await u.type(within(f).getByRole('textbox', { name: 'Situation' }), 'Quand je panique')
    await u.type(within(f).getByRole('textbox', { name: 'Astuce' }), 'Respirer 4 s')
    await u.type(within(f).getByRole('textbox', { name: /Pourquoi ça marche/ }), 'Le cœur ralentit')
    await u.type(within(f).getByRole('textbox', { name: /Mots-déclencheurs/ }), 'stress, réunion,, Stress')
    await u.click(within(f).getByRole('button', { name: 'Créer' }))
    await screen.findByText('Astuce créée')
    expect(screen.queryByRole('dialog')).toBeNull()
    await screen.findByRole('heading', { level: 1, name: 'Astuces (1)' })
    const ligne = within(screen.getByRole('list', { name: 'Tes astuces' })).getByRole('button')
    expect(ligne).toHaveTextContent('Quand je panique')
    expect(ligne).toHaveTextContent('→ Respirer 4 s')
    expect([...ligne.querySelectorAll('.tag')].map((t) => t.textContent)).toEqual(['stress', 'réunion'])
    expect((await db.astuces.toArray())[0]).toMatchObject({ pourquoi: 'Le cœur ralentit', declencheurs: ['stress', 'réunion'] })
  })

  it('filtre tolérant (fautes, accents, déclencheurs) ; sans résultat : « Aucune astuce pour « … ». » ; gardé au retour', async () => {
    await donnees()
    const u = await demarrer('#/astuces')
    await screen.findByRole('heading', { level: 1, name: 'Astuces (1)' })
    const champ = screen.getByRole('searchbox', { name: 'Filtrer les astuces' })
    await u.type(champ, 'tranhcer')
    const ligne = await waitFor(() => within(screen.getByRole('list', { name: 'Tes astuces' })).getByRole('button'))
    expect([...ligne.querySelectorAll('mark')].map((m) => m.textContent)).toContain('trancher')
    await u.click(ligne)
    await screen.findByRole('heading', { level: 1, name: "Quand je n'arrive pas à trancher" })
    await u.click(screen.getByRole('button', { name: /^Retour : Astuces/ }))
    expect(await screen.findByRole('searchbox', { name: 'Filtrer les astuces' })).toHaveValue('tranhcer')
    await u.clear(screen.getByRole('searchbox', { name: 'Filtrer les astuces' }))
    await u.type(screen.getByRole('searchbox', { name: 'Filtrer les astuces' }), 'ornithorynque')
    expect(await screen.findByText('Aucune astuce pour « ornithorynque ».')).toBeInTheDocument()
  })

  it('indicateur science compact du « pourquoi » dans la liste (CA-S10) ; rien si non évaluée', async () => {
    await donnees()
    await db.evaluationsScience.add({
      id: 'e1',
      cible: 'astuce',
      cibleId: 'a1',
      niveau: 'hypothese',
      justification: '',
      sources: [],
      origine: 'manuel',
      creeLe: J(5),
    })
    await demarrer('#/astuces')
    const ligne = await waitFor(() => within(screen.getByRole('list', { name: 'Tes astuces' })).getByRole('button'))
    expect(ligne).toHaveTextContent('Science : Hypothèse')
  })
})

describe('fiche astuce', () => {
  it('sections, « Le pourquoi, selon la science » évaluable ; Modifier', async () => {
    await donnees()
    const u = await demarrer('#/a/a1')
    await screen.findByRole('heading', { level: 1, name: "Quand je n'arrive pas à trancher" })
    expect(screen.getByRole('region', { name: 'Astuce' })).toHaveTextContent('Pile ou face')
    expect(screen.getByRole('region', { name: 'Pourquoi ça marche' })).toHaveTextContent('La réaction révèle ma préférence')
    expect(screen.getByRole('region', { name: 'Mots-déclencheurs' })).toHaveTextContent('décidertrancher')
    const science = screen.getByRole('region', { name: 'Le pourquoi, selon la science' })
    expect(science).toHaveTextContent('Non évalué')
    await u.click(within(science).getByRole('button', { name: 'Évaluer' }))
    const fe = screen.getByRole('dialog', { name: "Ce qu'en dit la science" })
    expect(fe).toHaveTextContent('La réaction révèle ma préférence')
    await u.click(within(fe).getByRole('radio', { name: /Bien soutenu/ }))
    await u.click(within(fe).getByRole('button', { name: 'Enregistrer' }))
    await waitFor(() => expect(within(screen.getByRole('region', { name: 'Le pourquoi, selon la science' })).getByText('Bien soutenu')).toBeInTheDocument())
    expect((await db.evaluationsScience.toArray())[0]).toMatchObject({ cible: 'astuce', cibleId: 'a1', niveau: 'soutenu' })

    await u.click(screen.getByRole('button', { name: 'Modifier' }))
    const f = screen.getByRole('dialog', { name: "Modifier l'astuce" })
    expect(within(f).getByRole('textbox', { name: /Mots-déclencheurs/ })).toHaveValue('décider, trancher')
    await u.clear(within(f).getByRole('textbox', { name: 'Astuce' }))
    await u.type(within(f).getByRole('textbox', { name: 'Astuce' }), 'Lancer une pièce')
    await u.click(within(f).getByRole('button', { name: 'Enregistrer' }))
    await screen.findByText('Astuce modifiée')
    expect(screen.getByRole('region', { name: 'Astuce' })).toHaveTextContent('Lancer une pièce')
    expect(await db.astuces.count()).toBe(1)
  })

  it('« Soutenir une réponse » : le lien apparaît des deux côtés (CA-47), et dans la ligne méta de la question', async () => {
    await donnees()
    const u = await demarrer('#/a/a1')
    await screen.findByRole('heading', { level: 1, name: "Quand je n'arrive pas à trancher" })
    expect(screen.getByRole('heading', { level: 2, name: "Réponses qu'elle soutient (0)" })).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Soutenir une réponse' }))
    const sel = screen.getByRole('dialog', { name: 'Soutenir quelle réponse ?' })
    await u.click(within(sel).getByRole('button', { name: /Alpha/ }))
    await screen.findByText("L'astuce soutient maintenant cette réponse")
    expect(screen.getByRole('heading', { level: 2, name: "Réponses qu'elle soutient (1)" })).toBeInTheDocument()
    expect((await db.soutiens.toArray()).map((s) => s.id)).toEqual(['a1>ra'])
    // Classement inchangé : aucun nouveau classement écrit.
    expect(await db.classementVersions.count()).toBe(1)

    await u.click(within(screen.getByRole('region', { name: "Réponses qu'elle soutient (1)" })).getByRole('button', { name: /Alpha.*n°1/ }))
    await screen.findByRole('heading', { level: 1, name: 'Alpha' })
    const soutenue = screen.getByRole('region', { name: 'Astuces qui la soutiennent (1)' })
    expect(soutenue).toHaveTextContent("Quand je n'arrive pas à trancher")

    await u.click(screen.getByRole('button', { name: /^Répond à/ }))
    await screen.findByRole('heading', { level: 1, name: "Qu'est-ce que la vie ?" })
    expect(document.querySelector('.rep-meta')).toHaveTextContent('1 astuce')
  })

  it('« Accrocher une astuce » depuis la réponse, puis « Retirer » (retrait logique) ; déjà accrochées non proposées', async () => {
    await donnees()
    const u = await demarrer('#/r/ra')
    await screen.findByRole('heading', { level: 1, name: 'Alpha' })
    await u.click(screen.getByRole('button', { name: 'Accrocher une astuce' }))
    const sel = screen.getByRole('dialog', { name: 'Accrocher quelle astuce ?' })
    await u.click(within(sel).getByRole('button', { name: /Quand je n'arrive pas à trancher/ }))
    await screen.findByText("L'astuce soutient maintenant cette réponse")
    expect(screen.getByRole('region', { name: 'Astuces qui la soutiennent (1)' })).toBeInTheDocument()

    await u.click(screen.getByRole('button', { name: 'Accrocher une astuce' }))
    expect(within(screen.getByRole('dialog', { name: 'Accrocher quelle astuce ?' })).getByText('Aucune astuce trouvée.')).toBeInTheDocument()
    await u.click(within(screen.getByRole('dialog', { name: 'Accrocher quelle astuce ?' })).getByRole('button', { name: 'Annuler' }))

    await u.click(screen.getByRole('button', { name: "Retirer le lien avec l'astuce « Quand je n'arrive pas à trancher »" }))
    await screen.findByText('Lien « soutient » retiré')
    expect(screen.getByRole('region', { name: 'Astuces qui la soutiennent (0)' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Accrocher une astuce' })).toHaveFocus()
    expect((await db.soutiens.get('a1>ra'))?.supprimeLe).toBeTruthy()
  })

  it('« Supprimer cette astuce… » : suppression logique, retour à la liste, plus sur la réponse', async () => {
    await donnees({ soutien: true })
    const u = await demarrer('#/astuces')
    await u.click(await waitFor(() => within(screen.getByRole('list', { name: 'Tes astuces' })).getByRole('button')))
    await screen.findByRole('heading', { level: 1, name: "Quand je n'arrive pas à trancher" })
    await u.click(screen.getByRole('button', { name: 'Supprimer cette astuce…' }))
    const c = screen.getByRole('alertdialog', { name: 'Supprimer cette astuce ?' })
    expect(c).toHaveTextContent("Rien n'est effacé")
    expect(c).toHaveTextContent("Elle n'apparaîtra plus sur la réponse qu'elle soutient.")
    await u.click(within(c).getByRole('button', { name: 'Supprimer' }))
    await screen.findByText('Astuce supprimée')
    await screen.findByRole('heading', { level: 1, name: 'Astuces (0)' })
    expect((await db.astuces.get('a1'))?.supprimeLe).toBeTruthy()
    expect((await db.soutiens.get('a1>ra'))?.supprimeLe).toBeUndefined()
  })

  it('astuce disparue : « Cet élément n’existe plus. »', async () => {
    await demarrer('#/a/inconnue')
    expect(await screen.findByText("Cet élément n'existe plus.")).toBeInTheDocument()
  })
})

describe('ranger une idée en astuce (CA-3)', () => {
  it('bouton « Astuce » dans « Ranger en », formulaire pré-rempli, l’idée quitte la liste', async () => {
    await db.idees.add({ id: 'i1', texte: 'Marcher dix minutes', creeLe: J(1), modifieLe: J(1) })
    const u = await demarrer('#/idees')
    await screen.findByRole('heading', { level: 1, name: 'Idées à trier (1)' })
    const groupe = screen.getByRole('group', { name: 'Ranger « Marcher dix minutes » en :' })
    await u.click(within(groupe).getByRole('button', { name: 'Astuce' }))
    const f = screen.getByRole('dialog', { name: 'Ranger en astuce' })
    expect(within(f).getByRole('textbox', { name: 'Astuce' })).toHaveValue('Marcher dix minutes')
    await u.type(within(f).getByRole('textbox', { name: 'Situation' }), 'Quand je tourne en rond')
    await u.click(within(f).getByRole('button', { name: 'Ranger' }))
    await screen.findByText('Idée rangée en astuce')
    await screen.findByRole('heading', { level: 1, name: 'Idées à trier (0)' })
    const [a] = await db.astuces.toArray()
    expect(a).toMatchObject({ situation: 'Quand je tourne en rond', astuce: 'Marcher dix minutes' })
    expect((await db.idees.get('i1'))?.rangeeEn).toEqual({ type: 'astuce', id: a.id })
  })
})

describe('recherche (CA-48, CA-49)', () => {
  it('groupe Astuces en tête, déclencheur trouvé en étiquette ; ouvre la fiche', async () => {
    await donnees()
    const u = await demarrer('#/chercher')
    await u.type(await screen.findByRole('searchbox', { name: 'Chercher' }), 'TRANCHÉR')
    const g = await screen.findByRole('region', { name: /^Astuces \(1\)/ })
    expect(screen.getAllByRole('heading', { level: 2 })[0]).toHaveTextContent('Astuces (1)')
    const b = within(g).getByRole('button')
    expect(b).toHaveTextContent('déclencheur : trancher')
    await u.click(b)
    expect(await screen.findByRole('heading', { level: 1, name: "Quand je n'arrive pas à trancher" })).toBeInTheDocument()
  })
})
