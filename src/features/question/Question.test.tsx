import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { App } from '../../App'
import { db } from '../../db/schema'

beforeEach(async () => {
  window.location.hash = ''
  await db.open()
  await Promise.all(db.tables.map((t) => t.clear()))
})
afterEach(() => {
  window.location.hash = ''
})

async function demarrer() {
  const u = userEvent.setup()
  render(<App />)
  await screen.findByRole('heading', { level: 1, name: 'Guide de vie' })
  await screen.findByRole('button', { name: /^Qu'est-ce que la vie \?/ })
  return u
}

const section = () => screen.getByRole('region', { name: 'Mes grandes questions' })

describe('Accueil : grandes questions (CA-14 à CA-16)', () => {
  it('premier lancement : les 14 questions, chacune « Pas encore répondue » (CA-14 modifié par CA-55)', async () => {
    await demarrer()
    const items = within(section()).getAllByRole('listitem')
    expect(items).toHaveLength(14)
    for (const li of items) {
      expect(li).toHaveTextContent('Pas encore répondue')
      expect(li).not.toHaveTextContent('Je ne sais pas encore')
    }
    expect(await db.reponses.count()).toBe(0)
  })

  it('nouvelle grande question : ajoutée en bas', async () => {
    const u = await demarrer()
    await u.click(screen.getByRole('button', { name: 'Nouvelle grande question' }))
    const f = screen.getByRole('dialog', { name: 'Nouvelle grande question' })
    await u.type(within(f).getByRole('textbox', { name: 'Question' }), 'Le temps existe-t-il ?')
    await u.click(within(f).getByRole('button', { name: 'Créer' }))
    expect(await screen.findByText('Grande question ajoutée')).toBeInTheDocument()
    await waitFor(() => expect(within(section()).getAllByRole('listitem')).toHaveLength(15))
    expect(within(section()).getAllByRole('listitem')[14]).toHaveTextContent('Le temps existe-t-il ?')
  })

  it('menu : descendre, renommer, supprimer (avec confirmation)', async () => {
    const u = await demarrer()
    await u.click(screen.getByRole('button', { name: "Actions pour « Qu'est-ce que la vie ? »" }))
    let menu = screen.getByRole('dialog', { name: 'Cette grande question' })
    expect(within(menu).getByText("Position 1 sur 14 sur l'Accueil.")).toBeInTheDocument()
    expect(within(menu).getByRole('button', { name: 'Monter' })).toBeDisabled()
    await u.click(within(menu).getByRole('button', { name: 'Descendre' }))
    expect(await within(menu).findByText('Maintenant en position 2 sur 14.')).toBeInTheDocument()
    await waitFor(() => expect(within(section()).getAllByRole('listitem')[1]).toHaveTextContent("Qu'est-ce que la vie ?"))

    await u.click(within(menu).getByRole('button', { name: 'Renommer' }))
    const f = screen.getByRole('dialog', { name: 'Renommer la question' })
    const champ = within(f).getByRole('textbox', { name: 'Question' })
    await u.clear(champ)
    await u.type(champ, 'La vie ?')
    await u.click(within(f).getByRole('button', { name: 'Enregistrer' }))
    expect(await screen.findByRole('button', { name: /^La vie \?/ })).toBeInTheDocument()

    await u.click(screen.getByRole('button', { name: 'Actions pour « La vie ? »' }))
    menu = screen.getByRole('dialog', { name: 'Cette grande question' })
    await u.click(within(menu).getByRole('button', { name: 'Supprimer…' }))
    const conf = screen.getByRole('alertdialog', { name: 'Supprimer cette question ?' })
    expect(within(conf).getByRole('button', { name: 'Annuler' })).toHaveFocus()
    await u.click(within(conf).getByRole('button', { name: 'Supprimer' }))
    expect(await screen.findByText('Question supprimée')).toBeInTheDocument()
    await waitFor(() => expect(within(section()).getAllByRole('listitem')).toHaveLength(13))
    expect((await db.questions.get('seed-vie'))?.supprimeLe).toBeTruthy()
  })
})

describe('question et réponse (CA-17, CA-19, CA-23, CA-24)', () => {
  it('première réponse cochée n°1 d’office → verte sur l’Accueil ; la suivante arrive en dernier', async () => {
    const u = await demarrer()
    await u.click(screen.getByRole('button', { name: /^Qu'est-ce que la vie \?/ }))
    expect(await screen.findByRole('heading', { level: 1, name: "Qu'est-ce que la vie ?" })).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Écrire ta première réponse' }))
    let f = screen.getByRole('dialog', { name: 'Nouvelle réponse' })
    const caseN1 = within(f).getByRole('checkbox', { name: "C'est ma réponse n°1" })
    expect(caseN1).toBeChecked()
    expect(caseN1).toHaveAccessibleDescription('Ce sera ta réponse n°1. Décoche si elle ne te convainc pas encore.')
    await u.type(within(f).getByRole('textbox', { name: 'Réponse' }), 'Un processus chimique')
    await u.click(within(f).getByRole('button', { name: 'Ajouter' }))
    expect(await screen.findByText('Ajoutée en n°1 : elle entre dans ton fil vert')).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: 'Réponse n°1, dans ton fil vert : Un processus chimique' })).toBeInTheDocument()

    await u.click(await screen.findByRole('button', { name: 'Ajouter une réponse' }))
    f = screen.getByRole('dialog', { name: 'Nouvelle réponse' })
    expect(within(f).getByRole('checkbox', { name: "C'est ma réponse n°1" })).not.toBeChecked()
    await u.type(within(f).getByRole('textbox', { name: 'Réponse' }), 'Un mystère')
    await u.click(within(f).getByRole('button', { name: 'Ajouter' }))
    expect(await screen.findByText('Ajoutée en dernier du classement')).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: 'Réponse n°2 : Un mystère' })).toBeInTheDocument()

    await u.click(screen.getByRole('button', { name: "Retour : Accueil" }))
    const ligne = await screen.findByRole('button', { name: /^Qu'est-ce que la vie \?/ })
    expect(ligne).toHaveTextContent('Fil vert : Un processus chimique')
  })

  it('question sans réponse : « Pas encore répondue » à la place de « ? Je ne sais pas encore » (CA-58) ; puis « ? » (CA-56, CA-57)', async () => {
    const u = await demarrer()
    await u.click(screen.getByRole('button', { name: /^Qu'est-ce que la vie \?/ }))
    await screen.findByRole('heading', { level: 1, name: "Qu'est-ce que la vie ?" })
    const mes = screen.getByRole('region', { name: 'Mes réponses' })
    expect(within(mes).getByText('Pas encore répondue')).toBeInTheDocument()
    expect(within(mes).getByText('Écris ce que tu en penses, même provisoire.')).toBeInTheDocument()
    expect(within(mes).queryByText('Je ne sais pas encore')).not.toBeInTheDocument()
    expect(within(mes).queryByRole('list')).not.toBeInTheDocument() // rien de classable
    expect(within(mes).queryByText('de la plus à la moins convaincante')).not.toBeInTheDocument()
    expect(within(mes).queryByRole('button', { name: 'Réordonner' })).not.toBeInTheDocument()
    expect(within(mes).getByRole('button', { name: 'Écrire ta première réponse' })).toBeInTheDocument()

    // Première réponse, case n°1 décochée : « ? » reste en tête → « Je ne sais pas encore », partout sans rechargement.
    await u.click(screen.getByRole('button', { name: 'Écrire ta première réponse' }))
    const f = screen.getByRole('dialog', { name: 'Nouvelle réponse' })
    await u.click(within(f).getByRole('checkbox', { name: "C'est ma réponse n°1" }))
    await u.type(within(f).getByRole('textbox', { name: 'Réponse' }), 'Un mystère')
    await u.click(within(f).getByRole('button', { name: 'Ajouter' }))
    expect(await within(mes).findByText('Je ne sais pas encore')).toBeInTheDocument()
    expect(within(mes).queryByText('Pas encore répondue')).not.toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Retour : Accueil' }))
    const ligne = await screen.findByRole('button', { name: /^Qu'est-ce que la vie \?/ })
    expect(ligne).toHaveTextContent('Je ne sais pas encore')
    expect(ligne).not.toHaveTextContent('Pas encore répondue')
  })

  it('vue réponse : rang, pourquoi, Modifier crée une version, l’ancien texte reste visible', async () => {
    const u = await demarrer()
    await u.click(screen.getByRole('button', { name: /^Le hasard existe-t-il \?/ }))
    await u.click(await screen.findByRole('button', { name: 'Écrire ta première réponse' }))
    const f = screen.getByRole('dialog', { name: 'Nouvelle réponse' })
    await u.type(within(f).getByRole('textbox', { name: 'Réponse' }), 'Non')
    await u.click(within(f).getByRole('button', { name: 'Ajouter' }))
    await u.click(await screen.findByRole('button', { name: /Réponse n°1, dans ton fil vert : Non/ }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Non' })).toBeInTheDocument()
    expect(screen.getByText('Réponse n°1 · dans ton fil vert')).toBeInTheDocument()
    expect(screen.getByText('Pas encore écrit.')).toBeInTheDocument()
    expect(screen.getByText(/· réponse ajoutée en n°1/)).toBeInTheDocument()

    await u.click(screen.getByRole('button', { name: 'Modifier' }))
    const m = screen.getByRole('dialog', { name: 'Modifier la réponse' })
    const texte = within(m).getByRole('textbox', { name: 'Réponse' })
    await u.clear(texte)
    await u.type(texte, 'Non, tout a une cause')
    await u.type(within(m).getByRole('textbox', { name: /Pourquoi ce changement/ }), 'plus précis')
    await u.click(within(m).getByRole('button', { name: 'Enregistrer' }))
    expect(await screen.findByText('Réponse modifiée')).toBeInTheDocument()
    expect(await screen.findByRole('heading', { level: 1, name: 'Non, tout a une cause' })).toBeInTheDocument()
    expect(screen.getByText(/· réponse modifiée/)).toBeInTheDocument()
    expect(screen.getByText('Avant : « Non »')).toBeInTheDocument()
    expect(screen.getByText('« plus précis »')).toBeInTheDocument()
    expect(await db.reponseVersions.count()).toBe(2)
  })

  it('question inconnue : « Cet élément n’existe plus. »', async () => {
    window.location.hash = '#/q/inconnue'
    render(<App />)
    expect(await screen.findByText("Cet élément n'existe plus.")).toBeInTheDocument()
  })
})

describe('ranger une idée (CA-3)', () => {
  async function noterEtOuvrirIdees(u: ReturnType<typeof userEvent.setup>, texte: string) {
    await u.type(screen.getByRole('textbox', { name: 'Noter une idée ou une question' }), `${texte}{Enter}`)
    await u.click(await screen.findByRole('button', { name: /Idées à trier \(1\)/ }))
    await screen.findByRole('heading', { level: 1, name: 'Idées à trier (1)' })
  }

  it('en question : en bas des grandes questions, l’idée quitte la liste et reste en base', async () => {
    const u = await demarrer()
    await noterEtOuvrirIdees(u, 'Le temps existe-t-il ?')
    await u.click(screen.getByRole('button', { name: 'Question' }))
    const f = screen.getByRole('dialog', { name: 'Ranger en question' })
    expect(within(f).getByRole('textbox', { name: 'Question' })).toHaveValue('Le temps existe-t-il ?')
    await u.click(within(f).getByRole('button', { name: 'Ranger' }))
    expect(await screen.findByText('Idée rangée en question')).toBeInTheDocument()
    expect(await screen.findByRole('heading', { level: 1, name: 'Idées à trier (0)' })).toBeInTheDocument()
    const [i] = await db.idees.toArray()
    expect(i.rangeeEn?.type).toBe('question')
    expect((await db.questions.get(i.rangeeEn!.id))?.texte).toBe('Le temps existe-t-il ?')
  })

  it('en réponse : choix de la question, case n°1 selon la question, idée rangée avec lien', async () => {
    const u = await demarrer()
    await noterEtOuvrirIdees(u, 'Par la sélection naturelle')
    await u.click(screen.getByRole('button', { name: 'Réponse' }))
    const f = screen.getByRole('dialog', { name: 'Ranger en réponse' })
    expect(within(f).queryByRole('checkbox')).not.toBeInTheDocument()
    await u.click(within(f).getByRole('button', { name: 'Ranger' }))
    expect(within(f).getByText('Choisis une question.')).toBeInTheDocument()
    await u.selectOptions(within(f).getByRole('combobox', { name: 'Elle répond à :' }), 'seed-vie')
    expect(within(f).getByRole('checkbox', { name: "C'est ma réponse n°1" })).toBeChecked()
    await u.click(within(f).getByRole('button', { name: 'Ranger' }))
    expect(await screen.findByText('Rangée en n°1 : elle entre dans ton fil vert')).toBeInTheDocument()
    const [i] = await db.idees.toArray()
    expect(i).toMatchObject({ rangeeEn: { type: 'reponse' } })
    const [v] = await db.reponseVersions.toArray()
    expect(v).toMatchObject({ texte: 'Par la sélection naturelle', via: 'idee', reponseId: i.rangeeEn!.id })
  })
})
