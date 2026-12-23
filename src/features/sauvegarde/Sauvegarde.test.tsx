import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { App } from '../../App'
import { chargerDonnees } from '../../db/etat'
import { ecrire } from '../../db/ecrire'
import { db } from '../../db/schema'
import type { Idee } from '../../db/types'
import { lireSuivi, nomFichierExport } from '../../domain/sauvegarde'
import { messageFusion } from './messages'

const J = (jour: number) => `2026-12-${String(jour).padStart(2, '0')}T10:00:00.000Z`
const idee = (id: string, texte: string, modifieLe = J(1)): Idee => ({ id, texte, creeLe: J(1), modifieLe })

function exportDe(idees: Idee[], extra: Record<string, unknown> = {}) {
  return JSON.stringify({
    app: 'guide-de-vie',
    schemaVersion: 1,
    exporteLe: J(10),
    donnees: {
      questions: [],
      rattachements: [],
      reponses: [],
      reponseVersions: [],
      classementVersions: [],
      contradictions: [],
      astuces: [],
      soutiens: [],
      evaluationsScience: [],
      idees,
    },
    ...extra,
  })
}

const fichierJson = (contenu: string, nom = 'guide-de-vie-2026-12-10.json') =>
  new File([contenu], nom, { type: 'application/json' })

/** Liens de téléchargement cliqués (le clic réel est neutralisé). */
let telechargements: { nom: string; contenu: Promise<string> }[]
let blobs: Map<string, Blob>

beforeEach(async () => {
  await db.open()
  await Promise.all(db.tables.map((t) => t.clear()))
  telechargements = []
  blobs = new Map()
  let k = 0
  Object.assign(URL, {
    createObjectURL: (b: Blob) => {
      const u = `blob:test-${++k}`
      blobs.set(u, b)
      return u
    },
    revokeObjectURL: () => {},
  })
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    const b = blobs.get(this.getAttribute('href') ?? '')
    if (b) telechargements.push({ nom: this.download, contenu: b.text() })
  })
})
afterEach(() => {
  window.location.hash = ''
})

async function ouvrir(hash: string) {
  window.location.hash = hash
  const u = userEvent.setup()
  render(<App />)
  return u
}

const ouvrirSauvegarde = async () => {
  const u = await ouvrir('#/sauvegarde')
  await screen.findByRole('heading', { level: 1, name: 'Sauvegarde' })
  return u
}

const champFichier = () => screen.getByTestId('champ-fichier') as HTMLInputElement

describe('écran Sauvegarde', () => {
  it('jamais sauvegardé : le dit, et indique stockage protégé / appli installée', async () => {
    await ouvrirSauvegarde()
    expect(await screen.findByText('Jamais sauvegardé')).toBeInTheDocument()
    expect(screen.getByText('Aucun changement non sauvegardé')).toBeInTheDocument()
    expect(screen.getByText(/Stockage protégé :/)).toHaveTextContent('Stockage protégé : non')
    expect(screen.getByText(/Appli installée sur l'écran d'accueil :/)).toHaveTextContent(
      "Appli installée sur l'écran d'accueil : non",
    )
    expect(screen.getByText(new RegExp(`Crée ${nomFichierExport().replace(/\./g, '\\.')}`))).toBeInTheDocument()
  })

  it('compte les changements depuis la dernière sauvegarde', async () => {
    await db.meta.bulkPut([
      { cle: 'derniereSauvegardeLe', valeur: new Date(Date.now() - 9 * 864e5).toISOString() },
      { cle: 'modifsDepuisSauvegarde', valeur: 14 },
    ])
    await ouvrirSauvegarde()
    expect(await screen.findByText('14 changements non sauvegardés')).toBeInTheDocument()
    expect(screen.getByText(/\(il y a 9 jours\)/)).toBeInTheDocument()
  })

  it('« Exporter maintenant » sur ordinateur : télécharge un fichier valide et note la sauvegarde', async () => {
    await db.idees.put(idee('i1', 'Une idée à garder'))
    await db.meta.put({ cle: 'modifsDepuisSauvegarde', valeur: 3 })
    const u = await ouvrirSauvegarde()
    await u.click(screen.getByRole('button', { name: 'Exporter maintenant' }))

    await waitFor(() => expect(telechargements).toHaveLength(1))
    expect(telechargements[0].nom).toMatch(/^guide-de-vie-\d{4}-\d{2}-\d{2}\.json$/)
    const contenu = JSON.parse(await telechargements[0].contenu)
    expect(contenu).toMatchObject({ app: 'guide-de-vie', schemaVersion: 3 })
    expect(contenu.donnees.idees).toEqual([idee('i1', 'Une idée à garder')])

    expect(await screen.findByText(/\(aujourd'hui\)/)).toBeInTheDocument()
    expect(screen.getByText('Aucun changement non sauvegardé')).toBeInTheDocument()
    expect(lireSuivi(await db.meta.toArray()).derniereSauvegardeLe).toBeDefined()
    expect(screen.getByRole('status')).toHaveTextContent(`Fichier téléchargé : ${telechargements[0].nom}`)
  })

  describe('sur un téléphone en HTTPS (feuille de partage)', () => {
    let share: ReturnType<typeof vi.fn>
    beforeEach(() => {
      share = vi.fn(async (_d: ShareData) => {})
      Object.defineProperty(window, 'matchMedia', {
        configurable: true,
        value: (q: string) => ({ matches: q === '(pointer: coarse)' }),
      })
      Object.defineProperty(navigator, 'share', { configurable: true, value: share })
      Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true })
    })
    afterEach(() => {
      delete (window as { matchMedia?: unknown }).matchMedia
      delete (navigator as { share?: unknown }).share
      delete (navigator as { canShare?: unknown }).canShare
    })

    it('ouvre la feuille de partage avec le fichier, sans télécharger', async () => {
      const u = await ouvrirSauvegarde()
      await u.click(screen.getByRole('button', { name: 'Exporter maintenant' }))
      await waitFor(() => expect(share).toHaveBeenCalledTimes(1))
      const f: File = share.mock.calls[0][0].files[0]
      expect(f.name).toBe(nomFichierExport())
      expect(telechargements).toHaveLength(0)
      expect(await screen.findByText(/\(aujourd'hui\)/)).toBeInTheDocument()
    })

    it('une modification faite pendant le partage reste comptée comme non sauvegardée', async () => {
      await ecrire([{ table: 'idees', fiche: idee('i1', 'avant export') }])
      await ecrire([{ table: 'idees', fiche: idee('i2', 'avant export aussi') }])
      // Feuille de partage ouverte : une idée est notée ailleurs (autre onglet, raccourci…).
      share.mockImplementationOnce(async () => {
        await ecrire([{ table: 'idees', fiche: idee('i3', 'pendant le partage') }])
      })
      const u = await ouvrirSauvegarde()
      expect(await screen.findByText('2 changements non sauvegardés')).toBeInTheDocument()
      await u.click(screen.getByRole('button', { name: 'Exporter maintenant' }))
      await waitFor(() => expect(share).toHaveBeenCalledTimes(1))
      const f: File = share.mock.calls[0][0].files[0]
      expect(JSON.parse(await f.text()).donnees.idees.map((i: Idee) => i.id).sort()).toEqual(['i1', 'i2'])
      expect(await screen.findByText(/\(aujourd'hui\)/)).toBeInTheDocument()
      expect(await screen.findByText('1 changement non sauvegardé')).toBeInTheDocument()
      expect(lireSuivi(await db.meta.toArray()).modifsDepuisSauvegarde).toBe(1)
    })

    it("partage annulé : pas d'erreur, la sauvegarde n'est pas notée", async () => {
      share.mockRejectedValueOnce(Object.assign(new Error('annulé'), { name: 'AbortError' }))
      const u = await ouvrirSauvegarde()
      await u.click(screen.getByRole('button', { name: 'Exporter maintenant' }))
      await waitFor(() => expect(share).toHaveBeenCalled())
      await waitFor(() => expect(screen.getByRole('button', { name: 'Exporter maintenant' })).toBeEnabled())
      expect(screen.getByText('Jamais sauvegardé')).toBeInTheDocument()
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      expect(lireSuivi(await db.meta.toArray()).derniereSauvegardeLe).toBeUndefined()
    })
  })

  it('Fusionner : ajoute, puis le même fichier une seconde fois ne change rien', async () => {
    await db.idees.put(idee('locale', 'Notée ici'))
    const u = await ouvrirSauvegarde()
    const f = fichierJson(exportDe([idee('distante', 'Notée ailleurs')]))

    await u.click(screen.getByRole('button', { name: 'Fusionner avec mes données' }))
    await u.upload(champFichier(), f)
    expect((await screen.findAllByText(messageFusion(1, 0))).length).toBeGreaterThan(0)
    expect((await chargerDonnees()).idees.map((i) => i.id).sort()).toEqual(['distante', 'locale'])

    await u.upload(champFichier(), f)
    expect((await screen.findAllByText(messageFusion(0, 0))).length).toBeGreaterThan(0)
    expect(await db.idees.count()).toBe(2)
  })

  it.each([
    ['vide', '', 'Ce fichier est vide.'],
    ['corrompu', '{"app":"guide-de-vie","schemaVer', "n'est pas une sauvegarde du Guide de vie"],
    ['d’une autre appli', '{"app":"autre"}', "Ce fichier n'est pas une sauvegarde du Guide de vie."],
    ['plus récent', exportDe([], { schemaVersion: 4 }), 'version plus récente'],
  ])('fichier %s : message clair, « Rien n’a été modifié », base intacte', async (_nom, contenu, message) => {
    await db.idees.put(idee('locale', 'Notée ici'))
    const u = await ouvrirSauvegarde()
    // Lu après le démarrage : le seed des grandes questions (étape 4) a lieu à l'ouverture de l'appli.
    const avant = await chargerDonnees()
    await u.click(screen.getByRole('button', { name: 'Fusionner avec mes données' }))
    await u.upload(champFichier(), fichierJson(contenu))
    const alerte = await screen.findByRole('alert')
    expect(alerte).toHaveTextContent(message)
    expect(alerte).toHaveTextContent("Rien n'a été modifié.")
    expect(await chargerDonnees()).toEqual(avant)
  })

  it('Tout remplacer refuse aussi un fichier invalide avant toute confirmation', async () => {
    const u = await ouvrirSauvegarde()
    await u.click(screen.getByRole('button', { name: 'Tout remplacer' }))
    await u.upload(champFichier(), fichierJson('pas du json'))
    expect(await screen.findByRole('alert')).toHaveTextContent("Rien n'a été modifié.")
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  })

  it('Tout remplacer : propose d’exporter d’abord, puis remplace (CA-10)', async () => {
    await db.idees.put(idee('ancienne', 'Avant le remplacement'))
    const u = await ouvrirSauvegarde()
    await u.click(screen.getByRole('button', { name: 'Tout remplacer' }))
    await u.upload(champFichier(), fichierJson(exportDe([idee('nouvelle', 'Du fichier')]), 'sauvegarde-pc.json'))

    const dialogue = await screen.findByRole('alertdialog', { name: 'Tout remplacer ?' })
    expect(dialogue).toHaveTextContent('« sauvegarde-pc.json »')
    expect(dialogue).toHaveTextContent('1 élément')
    expect(within(dialogue).getByRole('button', { name: 'Annuler' })).toHaveFocus()
    // Rien n'est remplacé tant qu'on n'a pas confirmé.
    expect((await chargerDonnees()).idees.map((i) => i.id)).toEqual(['ancienne'])

    await u.click(within(dialogue).getByRole('button', { name: "1. Exporter d'abord mes données actuelles" }))
    await waitFor(() => expect(telechargements).toHaveLength(1))
    const exporte = JSON.parse(await telechargements[0].contenu)
    expect(exporte.donnees.idees.map((i: Idee) => i.id)).toEqual(['ancienne'])
    expect(await within(dialogue).findByText('✓ Tes données actuelles sont exportées.')).toBeInTheDocument()

    await u.click(within(dialogue).getByRole('button', { name: '2. Remplacer maintenant' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
    expect((await chargerDonnees()).idees.map((i) => i.id)).toEqual(['nouvelle'])
    expect((await screen.findAllByText('Données remplacées par celles du fichier.')).length).toBeGreaterThan(0)
  })

  it('Tout remplacer avec un fichier format 1 : la confirmation dit que les tags sont conservés, et ils le sont (CA-74)', async () => {
    await db.tags.put({ id: 'tag:sante', nom: 'Santé', cle: 'sante', creeLe: J(1), modifieLe: J(1) })
    const u = await ouvrirSauvegarde()
    await u.click(screen.getByRole('button', { name: 'Tout remplacer' }))
    await u.upload(champFichier(), fichierJson(exportDe([idee('nouvelle', 'Du fichier')])))
    const dialogue = await screen.findByRole('alertdialog', { name: 'Tout remplacer ?' })
    expect(dialogue).toHaveTextContent("Tes tags sont conservés : ce fichier n'en contient pas.")
    await u.click(within(dialogue).getByRole('button', { name: 'Remplacer sans exporter' }))
    await waitFor(async () => expect((await chargerDonnees()).idees.map((i) => i.id)).toEqual(['nouvelle']))
    expect((await chargerDonnees()).tags.map((t) => t.id)).toEqual(['tag:sante'])
  })

  it('Tout remplacer : pas de phrase sur les tags avec un fichier format 2, ni sans tag sur l’appareil', async () => {
    await db.tags.put({ id: 'tag:sante', nom: 'Santé', cle: 'sante', creeLe: J(1), modifieLe: J(1) })
    const u = await ouvrirSauvegarde()
    await u.click(screen.getByRole('button', { name: 'Tout remplacer' }))
    const format2 = JSON.parse(exportDe([idee('nouvelle', 'Du fichier')]))
    await u.upload(champFichier(), fichierJson(JSON.stringify({ ...format2, schemaVersion: 2, donnees: { ...format2.donnees, tags: [], questionTags: [] } })))
    let dialogue = await screen.findByRole('alertdialog', { name: 'Tout remplacer ?' })
    expect(dialogue).not.toHaveTextContent('Tes tags sont conservés')
    await u.click(within(dialogue).getByRole('button', { name: 'Annuler' }))

    await db.tags.clear()
    await u.click(screen.getByRole('button', { name: 'Tout remplacer' }))
    await u.upload(champFichier(), fichierJson(exportDe([idee('nouvelle', 'Du fichier')])))
    dialogue = await screen.findByRole('alertdialog', { name: 'Tout remplacer ?' })
    expect(dialogue).not.toHaveTextContent('Tes tags sont conservés')
  })

  it('Tout remplacer avec un fichier format 1 ou 2 : prévient que « Ma situation » sera perdue, seulement s’il y en a (F5)', async () => {
    const u = await ouvrirSauvegarde()
    const phrase = "Les textes « Ma situation » de tes questions seront perdus : ce fichier n'en contient pas."
    const format2 = JSON.parse(exportDe([idee('nouvelle', 'Du fichier')]))
    const f2 = JSON.stringify({ ...format2, schemaVersion: 2, donnees: { ...format2.donnees, tags: [], questionTags: [] } })
    // Aucune situation sur l'appareil : pas de phrase.
    await u.click(screen.getByRole('button', { name: 'Tout remplacer' }))
    await u.upload(champFichier(), fichierJson(f2))
    let dialogue = await screen.findByRole('alertdialog', { name: 'Tout remplacer ?' })
    expect(dialogue).not.toHaveTextContent('Ma situation')
    await u.click(within(dialogue).getByRole('button', { name: 'Annuler' }))

    const q = (await db.questions.get('seed-vie'))!
    await ecrire([{ table: 'questions', fiche: { ...q, contexte: 'Situation inventée', contexteLe: J(5) } }])
    for (const fichier of [f2, exportDe([idee('nouvelle', 'Du fichier')])]) {
      await u.click(screen.getByRole('button', { name: 'Tout remplacer' }))
      await u.upload(champFichier(), fichierJson(fichier))
      dialogue = await screen.findByRole('alertdialog', { name: 'Tout remplacer ?' })
      expect(dialogue.textContent?.replace(/[\u00a0\u202f]/g, ' ')).toContain(phrase)
      expect(dialogue).not.toHaveTextContent('Situation inventée')
      await u.click(within(dialogue).getByRole('button', { name: 'Annuler' }))
    }
    // Fichier format 3 : il contient les situations (éventuellement aucune), pas de phrase.
    const f3 = JSON.stringify({ ...JSON.parse(f2), schemaVersion: 3 })
    await u.click(screen.getByRole('button', { name: 'Tout remplacer' }))
    await u.upload(champFichier(), fichierJson(f3))
    dialogue = await screen.findByRole('alertdialog', { name: 'Tout remplacer ?' })
    expect(dialogue).not.toHaveTextContent('Ma situation')
  })

  it('Tout remplacer : « Annuler » ne touche à rien', async () => {
    await db.idees.put(idee('ancienne', 'Avant'))
    const u = await ouvrirSauvegarde()
    await u.click(screen.getByRole('button', { name: 'Tout remplacer' }))
    await u.upload(champFichier(), fichierJson(exportDe([])))
    const dialogue = await screen.findByRole('alertdialog')
    expect(dialogue).toHaveTextContent('ne contient aucune donnée')
    await u.click(within(dialogue).getByRole('button', { name: 'Annuler' }))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect((await chargerDonnees()).idees.map((i) => i.id)).toEqual(['ancienne'])
  })

  it('Tout remplacer sans exporter reste possible', async () => {
    await db.idees.put(idee('ancienne', 'Avant'))
    const u = await ouvrirSauvegarde()
    await u.click(screen.getByRole('button', { name: 'Tout remplacer' }))
    await u.upload(champFichier(), fichierJson(exportDe([idee('nouvelle', 'Du fichier')])))
    await u.click(await screen.findByRole('button', { name: 'Remplacer sans exporter' }))
    await waitFor(async () => expect((await chargerDonnees()).idees.map((i) => i.id)).toEqual(['nouvelle']))
    expect(telechargements).toHaveLength(0)
  })
})

describe('bandeau « Dernière sauvegarde » sur l’Accueil (CA-11)', () => {
  const ilYa = (jours: number) => new Date(Date.now() - jours * 864e5).toISOString()

  it('plus de 7 jours et des modifications : bandeau ; « Sauvegarder » exporte en un tap', async () => {
    await db.meta.bulkPut([
      { cle: 'derniereSauvegardeLe', valeur: ilYa(10) },
      { cle: 'modifsDepuisSauvegarde', valeur: 2 },
    ])
    const u = await ouvrir('#/')
    expect(await screen.findByText('Dernière sauvegarde : il y a 10 jours')).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Sauvegarder' }))
    await waitFor(() => expect(telechargements).toHaveLength(1))
    await waitFor(() => expect(screen.queryByText(/Dernière sauvegarde/)).not.toBeInTheDocument())
  })

  it('pas de bandeau sans modification, ni à 7 jours', async () => {
    await db.meta.bulkPut([
      { cle: 'derniereSauvegardeLe', valeur: ilYa(30) },
      { cle: 'modifsDepuisSauvegarde', valeur: 0 },
    ])
    await ouvrir('#/')
    await screen.findByRole('heading', { level: 1, name: 'Guide de vie' })
    await db.meta.bulkPut([
      { cle: 'derniereSauvegardeLe', valeur: ilYa(7) },
      { cle: 'modifsDepuisSauvegarde', valeur: 5 },
    ])
    // Laisse useLiveQuery relire la base.
    await new Promise((r) => setTimeout(r, 50))
    expect(screen.queryByText(/sauvegarde/i)).not.toBeInTheDocument()
  })

  it('jamais sauvegardé depuis plus de 7 jours de notes : bandeau', async () => {
    await db.meta.bulkPut([
      { cle: 'modifsDepuisSauvegarde', valeur: 4 },
      { cle: 'modifsDepuisLe', valeur: ilYa(12) },
    ])
    await ouvrir('#/')
    expect(await screen.findByText('Aucune sauvegarde depuis 12 jours')).toBeInTheDocument()
  })
})

describe('bandeau Safari (CA-13)', () => {
  const ua = navigator.userAgent
  afterEach(() => {
    Object.defineProperty(navigator, 'userAgent', { configurable: true, value: ua })
    delete (navigator as { standalone?: unknown }).standalone
  })
  const iPhone = (standalone: boolean) => {
    Object.defineProperty(navigator, 'userAgent', {
      configurable: true,
      value: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1',
    })
    Object.defineProperty(navigator, 'standalone', { configurable: true, value: standalone })
  }

  it('dans un onglet Safari sur iPhone : bandeau + « Comment installer »', async () => {
    iPhone(false)
    const u = await ouvrir('#/')
    expect(await screen.findByText("Safari : ces données sont séparées de l'appli installée.")).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Comment installer' }))
    const feuille = await screen.findByRole('dialog', { name: "Installer l'appli" })
    expect(feuille).toHaveTextContent("Sur l'écran d'accueil")
    await u.click(within(feuille).getByRole('button', { name: "J'ai compris" }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('dans l’appli installée : pas de bandeau ; « Appli installée : oui ✓ »', async () => {
    iPhone(true)
    await ouvrir('#/')
    await screen.findByRole('heading', { level: 1, name: 'Guide de vie' })
    expect(screen.queryByText(/Safari : ces données/)).not.toBeInTheDocument()
    window.location.hash = '#/sauvegarde'
    expect(await screen.findByText(/Appli installée sur l'écran d'accueil :/)).toHaveTextContent('oui ✓')
  })

  it('sur ordinateur : pas de bandeau', async () => {
    await ouvrir('#/')
    await screen.findByRole('heading', { level: 1, name: 'Guide de vie' })
    expect(screen.queryByText(/Safari : ces données/)).not.toBeInTheDocument()
  })
})
