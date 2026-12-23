/**
 * Double tap (non-régression) : un 2e tap qui arrive APRÈS la fin de l'écriture mais AVANT le nouvel affichage
 * (la feuille encore là, le champ pas encore vidé) ne doit rien créer de plus. C'est ce qui se passe sur un téléphone
 * lent : le verrou était relâché dans le `finally`, juste après `onFermer()` / `setRequete('')`, alors que l'ancien
 * bouton (et l'ancien texte) étaient encore à l'écran.
 *
 * Pour viser exactement ce moment, le 2e clic est déclenché dans une micro-tâche juste après le message de succès
 * (`toast`, appelé à la fin du traitement, avant le relâchement du verrou et avant que React ne réaffiche).
 */
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { App } from '../App'
import { db } from '../db/schema'
import { JSNP, RACINE } from '../db/types'
import { CLES_META } from '../domain/sauvegarde'

const crochet = vi.hoisted(() => ({ apresSucces: null as null | (() => void) }))

vi.mock('../ui/Toast', async (importOriginal) => {
  const m = await importOriginal<typeof import('../ui/Toast')>()
  return {
    ...m,
    useToast: () => {
      const afficher = m.useToast()
      return ((...args: Parameters<typeof afficher>) => {
        afficher(...args)
        const f = crochet.apresSucces
        crochet.apresSucces = null
        if (f) queueMicrotask(f)
      }) as typeof afficher
    },
  }
})

beforeEach(async () => {
  window.location.hash = ''
  crochet.apresSucces = null
  await db.open()
  await Promise.all(db.tables.map((t) => t.clear()))
})
afterEach(() => {
  window.location.hash = ''
})

async function demarrer(hash = '') {
  window.location.hash = hash
  const u = userEvent.setup()
  render(<App />)
  if (!hash) await screen.findByRole('button', { name: /^Qu'est-ce que la vie \?/ })
  return u
}

/** Clique `bouton`, puis le reclique juste après le succès, avant le nouvel affichage. */
async function doubleTap(u: ReturnType<typeof userEvent.setup>, bouton: HTMLElement) {
  crochet.apresSucces = () => bouton.click()
  await u.click(bouton)
}

/** Laisse finir toute écriture éventuellement lancée par le 2e tap. */
const laisserFinir = () => new Promise((r) => setTimeout(r, 300))

describe('double tap juste avant le nouvel affichage : une seule création', () => {
  it('« Ajouter » une réponse (FormulaireReponse)', async () => {
    const u = await demarrer()
    await u.click(screen.getByRole('button', { name: /^Qu'est-ce que la vie \?/ }))
    await u.click(await screen.findByRole('button', { name: 'Écrire ta première réponse' }))
    const f = screen.getByRole('dialog', { name: 'Nouvelle réponse' })
    await u.type(within(f).getByRole('textbox', { name: 'Réponse' }), 'Une seule fois')
    await doubleTap(u, within(f).getByRole('button', { name: 'Ajouter' }))
    await screen.findByRole('button', { name: /Une seule fois/ })
    await laisserFinir()
    expect(await db.reponses.count()).toBe(1)
    expect(await db.reponseVersions.count()).toBe(1)
  })

  it('« Créer » une grande question (FormulaireQuestion)', async () => {
    const u = await demarrer()
    await u.click(screen.getByRole('button', { name: 'Nouvelle grande question' }))
    const f = screen.getByRole('dialog', { name: 'Nouvelle grande question' })
    await u.type(within(f).getByRole('textbox', { name: 'Question' }), 'Le temps existe-t-il ?')
    await doubleTap(u, within(f).getByRole('button', { name: 'Créer' }))
    await screen.findByText('Grande question ajoutée')
    await laisserFinir()
    expect((await db.questions.toArray()).filter((q) => q.texte === 'Le temps existe-t-il ?')).toHaveLength(1)
  })

  it('« L’ajouter en idée » (Chercher)', async () => {
    const u = await demarrer('#/chercher')
    const champ = await screen.findByRole('searchbox', { name: 'Chercher' })
    await u.type(champ, 'Ornithorynque bleu')
    await screen.findByText('Rien trouvé pour « Ornithorynque bleu ».')
    await doubleTap(u, screen.getByRole('button', { name: "L'ajouter en idée" }))
    await waitFor(() => expect(champ).toHaveValue(''))
    await laisserFinir()
    expect((await db.idees.toArray()).map((i) => i.texte)).toEqual(['Ornithorynque bleu'])
  })

  it('« Ajouter » une idée depuis l’Accueil (SaisieExpress) ; un nouvel envoi reste possible ensuite', async () => {
    const u = await demarrer()
    const champ = screen.getByRole('textbox', { name: 'Noter une idée ou une question' })
    await u.type(champ, 'Idée unique')
    const form = champ.closest('form')!
    await doubleTap(u, within(form).getByRole('button', { name: 'Ajouter' }))
    await waitFor(() => expect(champ).toHaveValue(''))
    await laisserFinir()
    expect((await db.idees.toArray()).map((i) => i.texte)).toEqual(['Idée unique'])
    // Le verrou a bien été relâché après l'affichage : la suivante s'ajoute.
    await u.type(champ, 'Deuxième idée')
    await u.click(within(form).getByRole('button', { name: 'Ajouter' }))
    await waitFor(async () => expect((await db.idees.toArray()).map((i) => i.texte).sort()).toEqual(['Deuxième idée', 'Idée unique']))
  })

  it('« Ajouter » deux réponses de suite (feuille rouverte) : le verrou ne bloque pas la feuille suivante', async () => {
    const u = await demarrer()
    await u.click(screen.getByRole('button', { name: /^Qu'est-ce que la vie \?/ }))
    await u.click(await screen.findByRole('button', { name: 'Écrire ta première réponse' }))
    let f = screen.getByRole('dialog', { name: 'Nouvelle réponse' })
    await u.type(within(f).getByRole('textbox', { name: 'Réponse' }), 'Première')
    await doubleTap(u, within(f).getByRole('button', { name: 'Ajouter' }))
    await u.click(await screen.findByRole('button', { name: 'Ajouter une réponse' }))
    f = screen.getByRole('dialog', { name: 'Nouvelle réponse' })
    await u.type(within(f).getByRole('textbox', { name: 'Réponse' }), 'Deuxième')
    await u.click(within(f).getByRole('button', { name: 'Ajouter' }))
    await screen.findByRole('button', { name: /Deuxième/ })
    expect(await db.reponses.count()).toBe(2)
  })
})

/* ---------- Écritures sans verrou avant cette correction (feuilles de rangement, écrans qui restent) ---------- */

const J = (j: number) => `2026-12-${String(j).padStart(2, '0')}T10:00:00.000Z`
const modifs = async () => Number((await db.meta.get(CLES_META.modifsDepuisSauvegarde))?.valeur ?? 0)

/**
 * q1 (grande question) : r1 n°1, r3 n°2, r2 écartée ; q4 (grande question) : r4 n°1, contradiction r1~r4 (active) ;
 * q2 rangée seulement sous r1 (dernier endroit) ; q3 rangée sous r1 et dans les grandes questions ;
 * r1 évaluée avec une source non vérifiée ; une idée.
 */
async function donnees() {
  await db.questions.bulkAdd([
    { id: 'q1', texte: 'Question Un', creeLe: J(1), modifieLe: J(1) },
    { id: 'q2', texte: 'Question Deux', creeLe: J(1), modifieLe: J(1) },
    { id: 'q3', texte: 'Question Trois', creeLe: J(1), modifieLe: J(1) },
    { id: 'q4', texte: 'Question Quatre', creeLe: J(1), modifieLe: J(1) },
  ])
  await db.rattachements.bulkAdd([
    { id: `${RACINE}>q1`, questionId: 'q1', parentId: RACINE, ordre: 100, creeLe: J(1), modifieLe: J(1) },
    { id: `${RACINE}>q4`, questionId: 'q4', parentId: RACINE, ordre: 200, creeLe: J(1), modifieLe: J(1) },
    { id: `${RACINE}>q3`, questionId: 'q3', parentId: RACINE, ordre: 300, creeLe: J(1), modifieLe: J(1) },
    { id: 'r1>q2', questionId: 'q2', parentId: 'r1', ordre: 100, creeLe: J(1), modifieLe: J(1) },
    { id: 'r1>q3', questionId: 'q3', parentId: 'r1', ordre: 200, creeLe: J(1), modifieLe: J(1) },
  ])
  await db.reponses.bulkAdd(['r1', 'r2', 'r3'].map((id) => ({ id, questionId: 'q1', creeLe: J(2), modifieLe: J(2) })))
  await db.reponses.add({ id: 'r4', questionId: 'q4', creeLe: J(2), modifieLe: J(2) })
  await db.reponseVersions.bulkAdd([
    { id: 'v1', reponseId: 'r1', texte: 'Réponse Un', pourquoi: '', creeLe: J(2) },
    { id: 'v2', reponseId: 'r2', texte: 'Réponse Deux', pourquoi: '', creeLe: J(2) },
    { id: 'v3', reponseId: 'r3', texte: 'Réponse Trois', pourquoi: '', creeLe: J(2) },
    { id: 'v4', reponseId: 'r4', texte: 'Réponse Quatre', pourquoi: '', creeLe: J(2) },
  ])
  await db.classementVersions.bulkAdd([
    { id: 'c1', questionId: 'q1', ordre: ['r1', 'r3', JSNP], ecartees: ['r2'], creeLe: J(3) },
    { id: 'c4', questionId: 'q4', ordre: ['r4', JSNP], ecartees: [], creeLe: J(3) },
  ])
  await db.contradictions.add({ id: 'r1~r4', a: 'r1', b: 'r4', creeLe: J(4), modifieLe: J(4) })
  await db.evaluationsScience.add({
    id: 'e1',
    cible: 'reponse',
    cibleId: 'r1',
    niveau: 'debattu',
    justification: 'x',
    sources: [{ texte: 'Auteur 2020', verifiee: false }],
    origine: 'manuel',
    creeLe: J(4),
  })
  await db.idees.add({ id: 'i1', texte: 'Une idée à jeter', creeLe: J(4), modifieLe: J(4) })
}

async function ouvrirSur(hash: string, titre: RegExp | string) {
  await donnees()
  const avant = await modifs()
  const u = await demarrer(hash)
  await screen.findByRole('heading', { level: 1, name: titre })
  return { u, avant }
}

/**
 * Taps répétés : deux clics dans le même instant (le 2e pendant l'écriture), puis un 3e juste après le succès,
 * avant le nouvel affichage. Couvre les deux moments où un verrou manquant ou relâché trop tôt laisse réécrire.
 */
async function tapsRepetes(bouton: HTMLElement) {
  crochet.apresSucces = () => bouton.click()
  bouton.click()
  bouton.click()
}

/** Une seule écriture (une seule modification comptée), y compris après ce que le 2e tap aurait pu lancer. */
async function uneSeuleEcriture(avant: number) {
  await waitFor(async () => expect(await modifs()).toBeGreaterThan(avant))
  await laisserFinir()
  expect(await modifs()).toBe(avant + 1)
  expect(screen.queryByRole('alert')).toBeNull()
}

/** « Vérifier » (lien Scholar, navigation bloquée ici) fait apparaître « J'ai vérifié ». */
async function boutonJaiVerifie(u: ReturnType<typeof userEvent.setup>) {
  const lien = screen.getByRole('link', { name: 'Vérifier « Auteur 2020 » sur Google Scholar' })
  lien.addEventListener('click', (e) => e.preventDefault())
  await u.click(lien)
  return screen.getByRole('button', { name: "J'ai vérifié la source 1" })
}

const menuQuestion = async (u: ReturnType<typeof userEvent.setup>) => {
  await u.click(screen.getByRole('button', { name: 'Actions pour cette question' }))
  return screen.findByRole('dialog')
}

describe('double tap sur les actions qui écrivent sans formulaire : une seule écriture', () => {
  it('« Supprimer » une question (SupprimerQuestion)', async () => {
    const { u, avant } = await ouvrirSur('#/q/q1', 'Question Un')
    await u.click(within(await menuQuestion(u)).getByRole('button', { name: 'Supprimer la question…' }))
    const c = await screen.findByRole('alertdialog', { name: 'Supprimer cette question ?' })
    await tapsRepetes(within(c).getByRole('button', { name: /^Supprimer$/ }))
    await uneSeuleEcriture(avant)
  })

  it('« La mettre dans les grandes questions » (RetirerDIci, dernier endroit)', async () => {
    const { u, avant } = await ouvrirSur('#/q/q2/sous/r1', 'Question Deux')
    await u.click(within(await menuQuestion(u)).getByRole('button', { name: "Retirer d'ici" }))
    const c = await screen.findByRole('alertdialog', { name: "C'est son dernier endroit" })
    await tapsRepetes(within(c).getByRole('button', { name: 'La mettre dans les grandes questions' }))
    await uneSeuleEcriture(avant)
    expect((await db.rattachements.toArray()).filter((r) => r.questionId === 'q2' && r.parentId === RACINE)).toHaveLength(1)
  })

  it('« Retirer d’ici » direct (question rangée à deux endroits)', async () => {
    const { u, avant } = await ouvrirSur('#/q/q3/sous/r1', 'Question Trois')
    await tapsRepetes(within(await menuQuestion(u)).getByRole('button', { name: "Retirer d'ici" }))
    await uneSeuleEcriture(avant)
  })

  it('« Supprimer » une réponse', async () => {
    const { u, avant } = await ouvrirSur('#/r/r3', 'Réponse Trois')
    await u.click(screen.getByRole('button', { name: 'Supprimer cette réponse…' }))
    const c = await screen.findByRole('alertdialog', { name: 'Supprimer cette réponse ?' })
    await tapsRepetes(within(c).getByRole('button', { name: /^Supprimer$/ }))
    await uneSeuleEcriture(avant)
  })

  it('« Écarter plutôt »', async () => {
    const { u, avant } = await ouvrirSur('#/r/r3', 'Réponse Trois')
    await u.click(screen.getByRole('button', { name: 'Supprimer cette réponse…' }))
    const c = await screen.findByRole('alertdialog', { name: 'Supprimer cette réponse ?' })
    await tapsRepetes(within(c).getByRole('button', { name: 'Écarter plutôt' }))
    await uneSeuleEcriture(avant)
    expect(await db.classementVersions.where('questionId').equals('q1').count()).toBe(2)
  })

  it('retirer un lien « contredit » depuis la réponse', async () => {
    const { avant } = await ouvrirSur('#/r/r1', 'Réponse Un')
    await tapsRepetes(screen.getByRole('button', { name: /^Ce n'est plus une contradiction avec/ }))
    await uneSeuleEcriture(avant)
  })

  it('« Ce n’est plus une contradiction » (écran Contradictions)', async () => {
    const { avant } = await ouvrirSur('#/contradictions', /^Contradictions \(/)
    await tapsRepetes(screen.getByRole('button', { name: /^Ce n'est plus une contradiction/ }))
    await uneSeuleEcriture(avant)
  })

  it('« Rétablir » une réponse écartée', async () => {
    const { u, avant } = await ouvrirSur('#/q/q1', 'Question Un')
    await u.click(screen.getByRole('button', { name: /Écartées \(1\)/ }))
    await tapsRepetes(screen.getByRole('button', { name: /^Rétablir « Réponse Deux »/ }))
    await uneSeuleEcriture(avant)
    expect(await db.classementVersions.where('questionId').equals('q1').count()).toBe(2)
  })

  it('« J’ai vérifié » une source', async () => {
    const { u, avant } = await ouvrirSur('#/r/r1', 'Réponse Un')
    await tapsRepetes(await boutonJaiVerifie(u))
    await uneSeuleEcriture(avant)
    expect(await db.evaluationsScience.count()).toBe(2)
  })

  it('« Supprimer » une idée', async () => {
    const { u, avant } = await ouvrirSur('#/idees', /^Idées à trier/)
    await u.click(screen.getByRole('button', { name: /^Autres actions pour « Une idée à jeter »/ }))
    await tapsRepetes(within(await screen.findByRole('dialog')).getByRole('button', { name: /^Supprimer$/ }))
    await uneSeuleEcriture(avant)
  })

  it('après une action réussie, l’écran reste utilisable (verrou relâché après l’affichage)', async () => {
    const { u, avant } = await ouvrirSur('#/r/r1', 'Réponse Un')
    await tapsRepetes(await boutonJaiVerifie(u))
    await uneSeuleEcriture(avant)
    await u.click(await screen.findByRole('button', { name: /^Ce n'est plus une contradiction avec/ }))
    await waitFor(async () => expect(await modifs()).toBe(avant + 2))
  })
})

/* ---------- Astuces (étape 12) ---------- */

/** Données de base + astuce a1 qui soutient r1, astuce a2 sans lien. */
async function ouvrirAvecAstuces(hash: string, titre: RegExp | string) {
  await donnees()
  await db.astuces.bulkAdd([
    { id: 'a1', situation: 'Quand je bloque', astuce: 'Marcher', pourquoi: '', declencheurs: ['bloqué'], creeLe: J(5), modifieLe: J(5) },
    { id: 'a2', situation: 'Quand je doute', astuce: 'Écrire', pourquoi: '', declencheurs: [], creeLe: J(5), modifieLe: J(5) },
  ])
  await db.soutiens.add({ id: 'a1>r1', astuceId: 'a1', reponseId: 'r1', creeLe: J(5), modifieLe: J(5) })
  const avant = await modifs()
  const u = await demarrer(hash)
  await screen.findByRole('heading', { level: 1, name: titre })
  return { u, avant }
}

describe('double tap sur les astuces : une seule écriture', () => {
  it('« Créer » une astuce (FormulaireAstuce)', async () => {
    const { u, avant } = await ouvrirAvecAstuces('#/astuces', /^Astuces/)
    await u.click(screen.getByRole('button', { name: 'Nouvelle astuce' }))
    const f = screen.getByRole('dialog', { name: 'Nouvelle astuce' })
    await u.type(within(f).getByRole('textbox', { name: 'Situation' }), 'Quand je panique')
    await u.type(within(f).getByRole('textbox', { name: 'Astuce' }), 'Respirer')
    await doubleTap(u, within(f).getByRole('button', { name: 'Créer' }))
    await uneSeuleEcriture(avant)
    expect((await db.astuces.toArray()).filter((a) => a.situation === 'Quand je panique')).toHaveLength(1)
  })

  it('« Enregistrer » une astuce modifiée', async () => {
    const { u, avant } = await ouvrirAvecAstuces('#/a/a2', 'Quand je doute')
    await u.click(screen.getByRole('button', { name: 'Modifier' }))
    const f = screen.getByRole('dialog', { name: "Modifier l'astuce" })
    await u.type(within(f).getByRole('textbox', { name: 'Astuce' }), ' encore')
    await tapsRepetes(within(f).getByRole('button', { name: 'Enregistrer' }))
    await uneSeuleEcriture(avant)
  })

  it('« Ranger » une idée en astuce', async () => {
    const { u, avant } = await ouvrirAvecAstuces('#/idees', /^Idées à trier/)
    await u.click(within(screen.getByRole('group', { name: /^Ranger « Une idée à jeter »/ })).getByRole('button', { name: 'Astuce' }))
    const f = screen.getByRole('dialog', { name: 'Ranger en astuce' })
    await u.type(within(f).getByRole('textbox', { name: 'Situation' }), 'Quand je range')
    await tapsRepetes(within(f).getByRole('button', { name: 'Ranger' }))
    await uneSeuleEcriture(avant)
    expect(await db.astuces.count()).toBe(3)
  })

  it('« Soutenir une réponse » (choix dans le sélecteur)', async () => {
    const { u, avant } = await ouvrirAvecAstuces('#/a/a2', 'Quand je doute')
    await u.click(screen.getByRole('button', { name: 'Soutenir une réponse' }))
    const sel = screen.getByRole('dialog', { name: 'Soutenir quelle réponse ?' })
    await tapsRepetes(within(sel).getByRole('button', { name: /Réponse Trois/ }))
    await uneSeuleEcriture(avant)
    expect(await db.soutiens.get('a2>r3')).toBeTruthy()
  })

  it('« Accrocher une astuce » depuis une réponse', async () => {
    const { u, avant } = await ouvrirAvecAstuces('#/r/r1', 'Réponse Un')
    await u.click(screen.getByRole('button', { name: 'Accrocher une astuce' }))
    const sel = screen.getByRole('dialog', { name: 'Accrocher quelle astuce ?' })
    await tapsRepetes(within(sel).getByRole('button', { name: /Quand je doute/ }))
    await uneSeuleEcriture(avant)
  })

  it('« Retirer » un lien « soutient » depuis la réponse puis depuis l’astuce (l’écran reste utilisable)', async () => {
    const { avant } = await ouvrirAvecAstuces('#/r/r1', 'Réponse Un')
    await tapsRepetes(screen.getByRole('button', { name: "Retirer le lien avec l'astuce « Quand je bloque »" }))
    await uneSeuleEcriture(avant)
    expect((await db.soutiens.get('a1>r1'))?.supprimeLe).toBeTruthy()
  })

  it('« Retirer » un lien depuis la fiche astuce', async () => {
    const { avant } = await ouvrirAvecAstuces('#/a/a1', 'Quand je bloque')
    await tapsRepetes(screen.getByRole('button', { name: 'Retirer le lien avec « Réponse Un »' }))
    await uneSeuleEcriture(avant)
  })

  it('« Supprimer » une astuce', async () => {
    const { u, avant } = await ouvrirAvecAstuces('#/a/a2', 'Quand je doute')
    await u.click(screen.getByRole('button', { name: 'Supprimer cette astuce…' }))
    const c = await screen.findByRole('alertdialog', { name: 'Supprimer cette astuce ?' })
    await tapsRepetes(within(c).getByRole('button', { name: /^Supprimer$/ }))
    await uneSeuleEcriture(avant)
  })
})
