/**
 * F6 (C2) : « Chercher avec l'IA » depuis l'écran Contradictions (CA-106 à CA-112) et refus mémorisés dans
 * l'Approfondir existant (CA-113). Composants réels, base fake-indexeddb.
 */
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { App } from '../../App'
import { CLE_REFUS } from '../../db/refus'
import { db } from '../../db/schema'
import { JSNP, type SessionApprofondir } from '../../db/types'
import { CIBLE_FIL_VERT, nouvelleSession } from '../../domain/approfondir/session'
import { oublierReplis } from '../filvert/replis'
import { oublierReprise } from './reprise'
import { oublierLectures, repriseVerifiee } from '../../test/reprise'
import { attendreEtiquette } from '../../test/etiquette'

// Sessions posées après le démarrage : attendre la lecture de la reprise au démarrage (src/test/reprise.ts).
vi.mock('../../db/etat', async (original) => (await import('../../test/reprise')).espionnerLireSession(await original<typeof import('../../db/etat')>()))

const J = (j: number) => `2026-12-${String(j).padStart(2, '0')}T10:00:00.000Z`

beforeEach(async () => {
  window.location.hash = ''
  sessionStorage.clear()
  oublierReplis()
  oublierReprise()
  oublierLectures()
  await db.open()
  await Promise.all(db.tables.map((t) => t.clear()))
})
afterEach(() => {
  window.location.hash = ''
  vi.restoreAllMocks()
})

/**
 * Fil vert (ordre de l'Accueil) : F1 = Alpha (« Qu'est-ce que la vie ? », Bêta en n°2), F2 = Gamma (machine),
 * F3 = Delta (libre arbitre), sauf `seulementAlpha`.
 */
async function demarrer(hash: string, { session, seulementAlpha = false }: { session?: SessionApprofondir; seulementAlpha?: boolean } = {}) {
  const reps = [
    { id: 'a', q: 'seed-vie', texte: 'Alpha' },
    { id: 'b', q: 'seed-vie', texte: 'Bêta' },
    ...(seulementAlpha
      ? []
      : [
          { id: 'c', q: 'seed-machine', texte: 'Gamma' },
          { id: 'd', q: 'seed-libre-arbitre', texte: 'Delta' },
        ]),
  ]
  await db.reponses.bulkAdd(reps.map((r, i) => ({ id: r.id, questionId: r.q, creeLe: J(i + 1), modifieLe: J(i + 1) })))
  await db.reponseVersions.bulkAdd(reps.map((r, i) => ({ id: `v${r.id}`, reponseId: r.id, texte: r.texte, pourquoi: '', creeLe: J(i + 1) })))
  await db.classementVersions.bulkAdd([
    { id: 'c1', questionId: 'seed-vie', ordre: ['a', 'b', JSNP], ecartees: [], creeLe: J(5) },
    ...(seulementAlpha
      ? []
      : [
          { id: 'c2', questionId: 'seed-machine', ordre: ['c', JSNP], ecartees: [], creeLe: J(5) },
          { id: 'c3', questionId: 'seed-libre-arbitre', ordre: ['d', JSNP], ecartees: [], creeLe: J(5) },
        ]),
  ])
  if (session) await db.sessions.put(session)
  window.location.hash = hash
  const u = userEvent.setup()
  render(<App />)
  return u
}

const session = () => db.sessions.get('courante')
const refus = async () => (await db.meta.get(CLE_REFUS))?.valeur

const REPONSE_3 = `\`\`\`
### CONTRADICTIONS
- F1 | F2 | Alpha exclut Gamma.
- F1 et F3 | Alpha exclut Delta.
- F2 ↔ F3 : Gamma exclut Delta.
\`\`\``

async function ouvrirRecherche(u: ReturnType<typeof userEvent.setup>) {
  await u.click(await screen.findByRole('button', { name: "Chercher avec l'IA" }))
  return screen.findByRole('heading', { level: 1, name: 'Chercher des contradictions' })
}

async function collerEtAnalyser(u: ReturnType<typeof userEvent.setup>, texte: string) {
  await u.click(screen.getByRole('button', { name: 'J’ai la réponse de l’IA → étape 2' }))
  await u.click(await screen.findByLabelText('Réponse de l’IA'))
  await u.paste(texte)
  await u.click(screen.getByRole('button', { name: 'Analyser' }))
}

describe('Chercher avec l’IA : étape 1/3 (CA-106, CA-107, CA-108)', () => {
  it('depuis l’écran Contradictions : en-tête « Contradictions », mode d’emploi, « Ce qui part », ni case ni interrupteur', async () => {
    const u = await demarrer('#/contradictions')
    await ouvrirRecherche(u)
    expect(document.querySelector('.entete-label')).toHaveTextContent('Contradictions')
    expect(screen.getByLabelText('Étape 1 sur 3')).toHaveTextContent('1/3')
    expect(screen.getByText(/^Une IA va relire tout ton fil vert/)).toBeInTheDocument()
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0)
    expect(screen.queryAllByRole('switch')).toHaveLength(0)
    expect(screen.getByText(/^Tout ton fil vert \(3 réponses\) part chez le service d'IA choisi/)).toHaveTextContent(
      /« Ma situation » n'est jamais envoyée\.$/,
    )
    expect(screen.queryByText(/déjà examinée/)).not.toBeInTheDocument()
    expect(screen.queryByText(/n’a plus d’objet/)).not.toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Voir le texte qui sera copié' }))
    const texte = document.querySelector('pre.prompt')!.textContent!
    expect(texte.split('\n')[0]).toBe('Tu m’aides à repérer les contradictions de ma réflexion personnelle.')
    expect(texte).toContain("\nF1. Qu'est-ce que la vie ? → Alpha\nF2. L'être humain n'est-il qu'une machine biologique ? → Gamma\nF3. Avons-nous un libre arbitre ? → Delta\n")
    expect(texte).not.toContain('Bêta')
    expect(screen.getByRole('link', { name: 'Ouvrir claude.ai' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'J’ai la réponse de l’IA → étape 2' })).toBeInTheDocument()
    expect(await session()).toMatchObject({ cible: { type: 'filvert' }, mode: 'contradictions', etape: 1 })
  })

  it('« Copier le texte » garde le texte et les codes F de la copie', async () => {
    const u = await demarrer('#/contradictions')
    await ouvrirRecherche(u)
    await u.click(screen.getByRole('button', { name: 'Copier le texte' }))
    expect(await screen.findByRole('button', { name: 'Copié ✓ — copier à nouveau' })).toBeInTheDocument()
    const copie = await navigator.clipboard.readText()
    expect(copie.startsWith('Tu m’aides à repérer les contradictions')).toBe(true)
    await waitFor(async () => expect((await session())?.references).toEqual({ numeros: [], filVert: ['a', 'c', 'd'] }))
  })

  it('fil vert passé sous 2 réponses : la note, « Copier » désactivé, services et « J’ai la réponse » masqués', async () => {
    await demarrer('#/contradictions', { seulementAlpha: true, session: nouvelleSession(CIBLE_FIL_VERT, J(10), 'contradictions') })
    // Reprise au démarrage : la fenêtre « Reprendre » nomme la recherche.
    const reprise = await screen.findByRole('alertdialog', { name: 'Reprendre ton approfondissement ?' })
    expect(within(reprise).getByText(/^Sur « Contradictions de ton fil vert », étape 1 sur 3\.$/)).toBeInTheDocument()
    await userEvent.click(within(reprise).getByRole('button', { name: 'Reprendre' }))
    const note = screen.getByText(/^Il faut au moins 2 réponses dans ton fil vert/)
    const copier = screen.getByRole('button', { name: 'Copier le texte' })
    expect(copier).toBeDisabled()
    expect(copier).toHaveAccessibleDescription(note.textContent!)
    expect(screen.queryByRole('link', { name: 'Ouvrir claude.ai' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /J’ai la réponse/ })).not.toBeInTheDocument()
    expect(screen.queryByText(/Les services gratuits/)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Voir le texte qui sera copié' })).not.toBeInTheDocument()
  })
})

describe('Chercher avec l’IA : analyse, tri et « Terminer » (CA-109 à CA-112)', () => {
  it('rien de reconnu : le message cite « ### CONTRADICTIONS »', async () => {
    const u = await demarrer('#/contradictions')
    await ouvrirRecherche(u)
    await collerEtAnalyser(u, 'Je ne vois rien.')
    const alerte = await screen.findByRole('alert')
    expect(alerte).toHaveTextContent('Je n’ai pas reconnu le format. Vérifie que tu as copié toute la réponse, depuis « ### CONTRADICTIONS ».')
    expect(alerte).not.toHaveTextContent(/QUESTIONS|premier titre/)
  })

  it('parcours complet : 3 paires, rejeter 1, accepter 2, « Revenir aux paires » puis « Les garder » ; refus mémorisé ; 2e recherche', async () => {
    const u = await demarrer('#/contradictions')
    await ouvrirRecherche(u)
    await collerEtAnalyser(u, REPONSE_3)
    expect(await screen.findByRole('heading', { level: 1, name: 'Trier les paires' })).toBeInTheDocument()
    expect(screen.getByText(/^Marquer une paire ne change pas ton fil vert\s:\stu trancheras ensuite\.$/)).toBeInTheDocument()
    expect(screen.queryByText(/L’IA ne change jamais ton fil vert/)).not.toBeInTheDocument()
    const cartes = () => [...document.querySelectorAll('.liste-props > li.prop')]
    expect(cartes()).toHaveLength(3)
    const premiere = cartes()[0] as HTMLElement
    for (const c of cartes()) attendreEtiquette(c as HTMLElement, 'Contradiction possible', 'contradiction')
    expect(within(premiere).getByText('1 sur 3')).toBeInTheDocument()
    expect(premiere.querySelectorAll('.citation-rep')).toHaveLength(2)
    expect(premiere.querySelector('.citation-rep button, .citation-rep a')).toBeNull()
    expect(premiere.querySelector('.contra-pourquoi')).toHaveTextContent(/Pourquoi, selon l'IA\s:\sAlpha exclut Gamma\./)
    expect(screen.queryByRole('button', { name: /Tout accepter/ })).not.toBeInTheDocument()

    // Rejeter la 3e (Gamma / Delta), accepter les deux autres.
    await u.click(within(cartes()[2] as HTMLElement).getByRole('button', { name: 'Rejeter' }))
    await u.click(within(cartes()[0] as HTMLElement).getByRole('button', { name: 'Marquer contredit' }))
    await u.click(within(cartes()[0] as HTMLElement).getByRole('button', { name: 'Marquer contredit' }))
    const terminer = screen.getByRole('button', { name: 'Terminer (2 acceptées)' })
    await u.click(terminer)
    let alerte = await screen.findByRole('alertdialog', { name: '2 contradictions dans ton fil vert' })
    expect(within(alerte).queryByRole('button', { name: /^Revoir/ })).not.toBeInTheDocument()
    expect(within(alerte).getByRole('button', { name: 'Les garder, je tranche plus tard' })).toHaveFocus()
    // Insécables avant « : », après « « » et avant « » » (typo).
    expect(within(alerte).getByText(/^Et 1 autre contradiction/).textContent).toBe(
      'Et 1 autre contradiction\u00A0: tu la retrouveras dans «\u00A0Contradictions\u00A0».',
    )
    const revenir = within(alerte).getByRole('button', { name: 'Revenir aux paires' })
    expect(revenir).not.toHaveClass('btn-danger')
    await u.click(revenir)
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
    expect(await db.contradictions.count()).toBe(0)
    expect(await refus()).toBeUndefined()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Terminer (2 acceptées)' })).toHaveFocus())
    expect(screen.getByRole('heading', { level: 1, name: 'Trier les paires' })).toBeInTheDocument()

    await u.click(screen.getByRole('button', { name: 'Terminer (2 acceptées)' }))
    alerte = await screen.findByRole('alertdialog', { name: '2 contradictions dans ton fil vert' })
    await u.click(within(alerte).getByRole('button', { name: 'Les garder, je tranche plus tard' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Contradictions (2)' })).toBeInTheDocument()
    expect(await screen.findByText('2 contradictions ajoutées')).toBeInTheDocument()
    const liens = await db.contradictions.toArray()
    expect(liens.map((c) => [c.id, c.via, c.note])).toEqual([
      ['a~c', 'approfondir', 'Alpha exclut Gamma.'],
      ['a~d', 'approfondir', 'Alpha exclut Delta.'],
    ])
    expect(await refus()).toEqual(['c~d'])
    expect(await session()).toBeUndefined()
    expect(document.querySelector('[data-contra="a~c"]')).not.toBeNull()

    // 2e recherche : les 3 paires sont déjà examinées (2 liens + 1 refus) et ne reviennent pas.
    await ouvrirRecherche(u)
    expect(screen.getByText('3 paires déjà examinées ne te seront pas reproposées.')).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Voir le texte qui sera copié' }))
    expect(document.querySelector('pre.prompt')!.textContent).toContain('Paires déjà examinées, ne les repropose pas : F1-F2, F1-F3, F2-F3')
    await collerEtAnalyser(u, REPONSE_3)
    expect(await screen.findByText('L’IA n’a trouvé aucune nouvelle contradiction.')).toBeInTheDocument()
    expect(screen.getByText('3 paires déjà examinées, non reproposées.')).toBeInTheDocument()
    expect(document.querySelectorAll('.liste-props')).toHaveLength(0)
    await u.click(screen.getByRole('button', { name: 'Terminer' }))
    expect(await screen.findByText('Rien ajouté')).toBeInTheDocument()
    expect(await screen.findByRole('heading', { level: 1, name: 'Contradictions (2)' })).toBeInTheDocument()
    expect(await db.contradictions.count()).toBe(2)
  })

  it('une seule paire : « Contradiction dans ton fil vert », « Garder les deux, je tranche plus tard »', async () => {
    const u = await demarrer('#/contradictions')
    await ouvrirRecherche(u)
    await collerEtAnalyser(u, '### CONTRADICTIONS\n- F2 | F3 | Raison.')
    await u.click(await screen.findByRole('button', { name: 'Marquer contredit' }))
    await u.click(screen.getByRole('button', { name: 'Terminer (1 acceptée)' }))
    const alerte = await screen.findByRole('alertdialog', { name: 'Contradiction dans ton fil vert' })
    expect(within(alerte).getByRole('button', { name: 'Garder les deux, je tranche plus tard' })).toBeInTheDocument()
    expect(within(alerte).getByRole('button', { name: 'Revenir aux paires' })).toBeInTheDocument()
    expect(within(alerte).getAllByRole('button')).toHaveLength(2)
    expect(alerte.querySelector('.contra-pourquoi')).toHaveTextContent(/Raison\./)
  })

  it('alerte : la paire présentée est la 1re acceptée (par son id), même si une autre partage le même côté', async () => {
    const u = await demarrer('#/contradictions')
    await ouvrirRecherche(u)
    // Ordre de l'IA : Alpha/Delta (a~d) puis Alpha/Gamma (a~c) ; les deux ont Alpha du même côté.
    await collerEtAnalyser(u, '### CONTRADICTIONS\n- F1 | F3 | Alpha exclut Delta.\n- F1 | F2 | Alpha exclut Gamma.')
    await u.click((await screen.findAllByRole('button', { name: 'Marquer contredit' }))[0])
    await u.click(screen.getAllByRole('button', { name: 'Marquer contredit' })[0])
    await u.click(screen.getByRole('button', { name: 'Terminer (2 acceptées)' }))
    const alerte = await screen.findByRole('alertdialog', { name: '2 contradictions dans ton fil vert' })
    expect(alerte.querySelector('.contra-pourquoi')).toHaveTextContent(/Alpha exclut Delta\./)
    const citations = [...alerte.querySelectorAll('.citation-rep strong')].map((e) => e.textContent?.replace(/\s/g, ' '))
    expect(citations).toEqual(['Fil vert : « Alpha »', 'Fil vert : « Delta »'])
  })

  it('« - aucune » : 3/3 sans carte, « Terminer » n’écrit rien', async () => {
    const u = await demarrer('#/contradictions')
    await ouvrirRecherche(u)
    await collerEtAnalyser(u, '### CONTRADICTIONS\n- aucune')
    expect(await screen.findByText('L’IA n’a trouvé aucune nouvelle contradiction.')).toBeInTheDocument()
    expect(screen.queryByText(/déjà examinée/)).not.toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Terminer' }))
    expect(await screen.findByText('Rien ajouté')).toBeInTheDocument()
    expect(await db.contradictions.count()).toBe(0)
  })
})

describe('sessions et reprise (CA-106, CA-42)', () => {
  it('une session Approfondir en cours : demande « Reprendre / Le remplacer », et dans l’autre sens', async () => {
    const autre = { ...nouvelleSession({ type: 'question', id: 'seed-machine' }, J(10)), etape: 2 as const, texteColle: 'texte' }
    const u = await demarrer('#/contradictions')
    await screen.findByRole('heading', { level: 1, name: 'Contradictions (0)' })
    // Session ouverte ailleurs (autre onglet) après le démarrage.
    await repriseVerifiee()
    await db.sessions.put(autre)
    await u.click(screen.getByRole('button', { name: "Chercher avec l'IA" }))
    const d = within(await screen.findByRole('alertdialog', { name: 'Un approfondissement est en cours' }))
    expect(d.getByText(/^Sur « L'être humain n'est-il qu'une machine biologique \? », étape 2 sur 3/)).toBeInTheDocument()
    await u.click(d.getByRole('button', { name: 'Le remplacer' }))
    await screen.findByRole('heading', { level: 1, name: 'Chercher des contradictions' })
    expect(await session()).toMatchObject({ cible: { type: 'filvert' }, mode: 'contradictions' })
  })

  it('recherche en cours avec du contenu, puis « Approfondir » une question : « Contradictions de ton fil vert »', async () => {
    const recherche = { ...nouvelleSession(CIBLE_FIL_VERT, J(10), 'contradictions'), etape: 2 as const, texteColle: 'x' }
    await demarrer('#/q/seed-vie')
    await screen.findByRole('heading', { level: 1, name: "Qu'est-ce que la vie ?" })
    await repriseVerifiee()
    await db.sessions.put(recherche)
    await userEvent.click(screen.getByRole('button', { name: 'Approfondir' }))
    const d = within(await screen.findByRole('alertdialog', { name: 'Un approfondissement est en cours' }))
    expect(d.getByText(/^Sur « Contradictions de ton fil vert », étape 2 sur 3\./)).toBeInTheDocument()
  })

  it('rechargement à 3/3 : même étape, mêmes cartes, jamais « n’a plus d’objet »', async () => {
    const s: SessionApprofondir = {
      ...nouvelleSession(CIBLE_FIL_VERT, J(10), 'contradictions'),
      etape: 3,
      references: { numeros: [], filVert: ['a', 'c', 'd'] },
      texteColle: REPONSE_3,
      propositions: [{ id: 'p1', type: 'contradiction', texte: '', reponseVisee: 'a', autreReponse: 'c', explication: 'E.', decision: 'acceptee', modifiee: false }],
      analyse: { ignorees: 0, auDela: 0, dejaExaminees: 2 },
    }
    const u = await demarrer('#/', { session: s })
    const reprise = await screen.findByRole('alertdialog', { name: 'Reprendre ton approfondissement ?' })
    expect(within(reprise).getByText(/^Sur « Contradictions de ton fil vert », étape 3 sur 3\.$/)).toBeInTheDocument()
    await u.click(within(reprise).getByRole('button', { name: 'Reprendre' }))
    expect(screen.getByRole('heading', { level: 1, name: 'Trier les paires' })).toBeInTheDocument()
    expect(screen.getByText('2 paires déjà examinées, non reproposées.')).toBeInTheDocument()
    expect(screen.getByText(/^Acceptée ✓/)).toBeInTheDocument()
    expect(screen.queryByText(/n’a plus d’objet/)).not.toBeInTheDocument()
  })

  it.each([
    ['avec une paire gardée', true],
    ['sans écriture', false],
  ])('rechargement à 3/3 puis « Terminer » (%s) : retour à l’écran Contradictions, pas à l’Accueil', async (_, garder) => {
    const s: SessionApprofondir = {
      ...nouvelleSession(CIBLE_FIL_VERT, J(10), 'contradictions'),
      etape: 3,
      references: { numeros: [], filVert: ['a', 'c', 'd'] },
      texteColle: REPONSE_3,
      propositions: [
        { id: 'p1', type: 'contradiction', texte: '', reponseVisee: 'a', autreReponse: 'c', decision: garder ? 'acceptee' : 'rejetee', modifiee: false },
      ],
      analyse: { ignorees: 0, auDela: 0 },
    }
    const u = await demarrer('#/', { session: s })
    await u.click(within(await screen.findByRole('alertdialog', { name: 'Reprendre ton approfondissement ?' })).getByRole('button', { name: 'Reprendre' }))
    if (garder) {
      await u.click(screen.getByRole('button', { name: 'Terminer (1 acceptée)' }))
      const alerte = await screen.findByRole('alertdialog', { name: 'Contradiction dans ton fil vert' })
      await u.click(within(alerte).getByRole('button', { name: 'Garder les deux, je tranche plus tard' }))
    } else await u.click(screen.getByRole('button', { name: 'Terminer (0 acceptée)' }))
    expect(await screen.findByRole('heading', { level: 1, name: `Contradictions (${garder ? 1 : 0})` })).toBeInTheDocument()
    expect(window.location.hash).toBe('#/contradictions')
    expect(await session()).toBeUndefined()
  })
})

describe('Approfondir existant : déjà examinées et refus mémorisés (CA-113)', () => {
  it('une contradiction rejetée est mémorisée à « Terminer », puis listée « Déjà examinées » et écartée', async () => {
    const s = { ...nouvelleSession({ type: 'question', id: 'seed-vie' }, J(10)), inclureFilVert: true }
    const u = await demarrer('#/', { session: s })
    await u.click(within(await screen.findByRole('alertdialog', { name: 'Reprendre ton approfondissement ?' })).getByRole('button', { name: 'Reprendre' }))
    await u.click(screen.getByRole('button', { name: 'J’ai la réponse de l’IA → étape 2' }))
    await u.click(await screen.findByLabelText('Réponse de l’IA'))
    await u.paste('### CONTRADICTIONS\n- F1 | Gamma exclut Alpha.')
    await u.click(screen.getByRole('button', { name: 'Analyser' }))
    await u.click(await screen.findByRole('button', { name: 'Rejeter' }))
    await u.click(screen.getByRole('button', { name: 'Terminer (0 acceptée)' }))
    await waitFor(async () => expect(await refus()).toEqual(['a~c']))
    expect(await session()).toBeUndefined()

    // Nouvel approfondissement de la même question : « Déjà examinées : F1 », et la paire est écartée.
    window.location.hash = '#/q/seed-vie'
    await u.click(await screen.findByRole('button', { name: 'Approfondir' }))
    await u.click(await screen.findByRole('switch', { name: /Inclure mon fil vert/ }))
    await u.click(screen.getByRole('button', { name: 'Voir le texte qui sera copié' }))
    expect(document.querySelector('pre.prompt')!.textContent).toContain('Déjà examinées, ne les repropose pas : F1\n')
    await u.click(screen.getByRole('button', { name: 'J’ai la réponse de l’IA → étape 2' }))
    await u.click(await screen.findByLabelText('Réponse de l’IA'))
    await u.paste('### QUESTIONS\n- Une question ?\n### CONTRADICTIONS\n- F1 | encore')
    await u.click(screen.getByRole('button', { name: 'Analyser' }))
    expect(await screen.findByText('1 paire déjà examinée, non reproposée.')).toBeInTheDocument()
    expect(document.querySelectorAll('.liste-props .contra-pourquoi')).toHaveLength(0)
  })
})
