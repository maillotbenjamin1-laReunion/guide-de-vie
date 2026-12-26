/**
 * F5 P2 « Préciser avec l'IA » (composants, App entière) : entrées (CA-98), mode Préciser (CA-91), en-tête du groupe et
 * case (CA-93, CA-94), confirmation et navigation de « Terminer » (CA-96), historique (CA-97). Textes inventés.
 */
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { App } from '../../App'
import { db } from '../../db/schema'
import { JSNP, type Proposition, type SessionApprofondir } from '../../db/types'
import { nouvelleSession } from '../../domain/approfondir/session'
import { oublierReplis } from '../filvert/replis'
import { oublierReprise } from './reprise'
import { oublierLectures, repriseVerifiee } from '../../test/reprise'
import { attendreEtiquette } from '../../test/etiquette'

// Sessions posées après le démarrage : attendre la lecture de la reprise au démarrage (src/test/reprise.ts).
vi.mock('../../db/etat', async (original) => (await import('../../test/reprise')).espionnerLireSession(await original<typeof import('../../db/etat')>()))

const J = (j: number) => `2026-12-${String(j).padStart(2, '0')}T10:00:00.000Z`
const DEPART = 'Faut-il pardonner ?'
const VIE = "Qu'est-ce que la vie ?"

beforeEach(async () => {
  window.location.hash = ''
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

/** « Faut-il pardonner ? » (grande question, sans réponse) ; « Qu'est-ce que la vie ? » a Alpha (n°1). */
async function demarrer(hash: string, session?: SessionApprofondir) {
  await db.questions.add({ id: 'pardon', texte: DEPART, creeLe: J(1), modifieLe: J(1) })
  await db.rattachements.add({ id: 'racine>pardon', questionId: 'pardon', parentId: 'racine', ordre: 0, creeLe: J(1), modifieLe: J(1) })
  await db.reponses.add({ id: 'a', questionId: 'seed-vie', creeLe: J(1), modifieLe: J(1) })
  await db.reponseVersions.add({ id: 'va', reponseId: 'a', texte: 'Alpha', pourquoi: '', creeLe: J(1) })
  await db.classementVersions.add({ id: 'c1', questionId: 'seed-vie', ordre: ['a', JSNP], ecartees: [], creeLe: J(2) })
  if (session) await db.sessions.put(session)
  window.location.hash = hash
  const u = userEvent.setup()
  render(<App />)
  return u
}

const session = () => db.sessions.get('courante')
const prec = (id: string, texte: string): Proposition => ({ id, type: 'precision', texte, decision: null, modifiee: false })

function sessionTri(id = 'pardon', propositions: Proposition[] = [prec('p1', 'V1 ?'), prec('p2', 'V2 ?'), { ...prec('p3', DEPART), existeDeja: true }]): SessionApprofondir {
  return { ...nouvelleSession({ type: 'question', id }, J(9), 'preciser'), etape: 3, texteColle: 'x', propositions }
}

async function reprendre(u: ReturnType<typeof userEvent.setup>) {
  const d = within(await screen.findByRole('alertdialog', { name: 'Reprendre ton approfondissement ?' }))
  await u.click(d.getByRole('button', { name: 'Reprendre' }))
}

describe('entrées « … préciser avec l’IA » (CA-98)', () => {
  it('question sans réponse : bouton secondaire décrit → Approfondir en mode Préciser (en-tête, note, seule option cochée)', async () => {
    const u = await demarrer('#/q/pardon')
    const b = await screen.findByRole('button', { name: 'Préciser la question avec l’IA' })
    expect(b).toHaveAccessibleDescription(/Question trop vague \? Une IA te propose des versions plus précises/)
    await u.click(b)
    await screen.findByRole('heading', { level: 1, name: `« ${DEPART} »` })
    expect(document.querySelector('.entete-label')).toHaveTextContent('Préciser')
    expect(screen.getByText('Une IA va te proposer des versions plus précises de ta question.')).toBeInTheDocument()
    const opt = screen.getByRole('checkbox', { name: 'des versions plus précises de ma question' })
    expect(opt).toBeChecked()
    expect(opt).toHaveAccessibleDescription('Pour une question vague : 3 à 5 reformulations concrètes, tu gardes celles que tu veux.')
    expect(screen.getByRole('checkbox', { name: 'des questions que je ne me suis pas posées' })).not.toBeChecked()
    // Sans situation et option cochée : « + Ajouter ma situation » + aide (CA-88).
    expect(screen.getByRole('button', { name: /Ajouter ma situation/ })).toHaveAccessibleDescription(
      'Ta situation aide l’IA à proposer des versions qui te ressemblent.',
    )
    await waitFor(async () => expect((await session())?.mode).toBe('preciser'))
    await u.click(screen.getByRole('button', { name: 'Voir le texte qui sera copié' }))
    expect(document.querySelector('pre.prompt')!.textContent).toContain('### PRÉCISIONS')
  })

  it('question avec réponse : pas de bouton d’état vide ; menu « ⋯ » → « Préciser avec l’IA… » entre « Ranger aussi sous… » et « Retirer… »', async () => {
    const u = await demarrer('#/q/seed-vie')
    await screen.findByRole('heading', { level: 1, name: VIE })
    expect(screen.queryByRole('button', { name: 'Préciser la question avec l’IA' })).not.toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Actions pour cette question' }))
    const menu = within(await screen.findByRole('dialog', { name: 'Cette question' }))
    const noms = menu.getAllByRole('button').map((b) => b.textContent)
    expect(noms.indexOf('Préciser avec l’IA…')).toBe(noms.indexOf('Ranger aussi sous…') + 1)
    await u.click(menu.getByRole('button', { name: 'Préciser avec l’IA…' }))
    await screen.findByRole('heading', { level: 1, name: `« ${VIE} »` })
    expect(document.querySelector('.entete-label')).toHaveTextContent('Préciser')
  })

  it('Approfondir sur une réponse : l’option est absente', async () => {
    const u = await demarrer('#/r/a')
    await u.click(await screen.findByRole('button', { name: 'Approfondir' }))
    await screen.findByRole('heading', { level: 1, name: '« Alpha »' })
    expect(screen.queryByRole('checkbox', { name: 'des versions plus précises de ma question' })).not.toBeInTheDocument()
  })

  it('« Approfondir » sur une question : option en tête, décochée', async () => {
    const u = await demarrer('#/q/seed-vie')
    await u.click(await screen.findByRole('button', { name: 'Approfondir' }))
    await screen.findByRole('heading', { level: 1, name: `« ${VIE} »` })
    const cases = screen.getAllByRole('checkbox')
    expect(cases[0]).toHaveAccessibleName('des versions plus précises de ma question')
    expect(cases[0]).not.toBeChecked()
    expect(document.querySelector('.entete-label')).toHaveTextContent('Approfondir')
  })

  it('« Nouvelle grande question » → « Créer et préciser avec l’IA » : question créée, toast, Approfondir en mode Préciser', async () => {
    const u = await demarrer('#/')
    await u.click(await screen.findByRole('button', { name: /Nouvelle grande question/ }))
    const f = within(await screen.findByRole('dialog', { name: 'Nouvelle grande question' }))
    // Même validation que « Créer ».
    await u.click(f.getByRole('button', { name: 'Créer et préciser avec l’IA' }))
    expect(f.getByText('À remplir.')).toBeInTheDocument()
    await u.type(f.getByRole('textbox', { name: /Question/ }), 'Faut-il tout dire ?')
    expect(f.getByRole('button', { name: 'Créer et préciser avec l’IA' })).toHaveAccessibleDescription(
      'Une IA te propose des versions plus précises ; tu gardes celles que tu veux.',
    )
    await u.click(f.getByRole('button', { name: 'Créer et préciser avec l’IA' }))
    await screen.findByRole('heading', { level: 1, name: '« Faut-il tout dire ? »' })
    expect(screen.getByText('Grande question ajoutée')).toBeInTheDocument()
    expect(document.querySelector('.entete-label')).toHaveTextContent('Préciser')
    const q = (await db.questions.toArray()).find((x) => x.texte === 'Faut-il tout dire ?')!
    expect((await session())?.cible).toEqual({ type: 'question', id: q.id })
  })

  it('autre approfondissement en cours : « Ta question est bien ajoutée. » en tête, et la question reste créée', async () => {
    const u = await demarrer('#/')
    // Session posée après le démarrage (sinon la reprise au démarrage ouvrirait Approfondir).
    await screen.findByRole('button', { name: /Nouvelle grande question/ })
    await repriseVerifiee()
    await db.sessions.put({ ...nouvelleSession({ type: 'question', id: 'seed-vie' }, J(9)), texteColle: 'du contenu' })
    await u.click(await screen.findByRole('button', { name: /Nouvelle grande question/ }))
    const f = within(await screen.findByRole('dialog', { name: 'Nouvelle grande question' }))
    await u.type(f.getByRole('textbox', { name: /Question/ }), 'Faut-il tout dire ?')
    await u.click(f.getByRole('button', { name: 'Créer et préciser avec l’IA' }))
    const d = within(await screen.findByRole('alertdialog', { name: 'Un approfondissement est en cours' }, { timeout: 3000 }))
    expect(d.getByText(/^Ta question est bien ajoutée\. Sur/)).toBeInTheDocument()
    await u.click(d.getByRole('button', { name: 'Annuler' }))
    expect((await db.questions.toArray()).some((x) => x.texte === 'Faut-il tout dire ?')).toBe(true)
    expect((await session())?.texteColle).toBe('du contenu')
  })

  it('même question, Approfondir en cours avec du contenu → « Préciser avec l’IA… » demande ; « Le remplacer » → mode Préciser, option cochée', async () => {
    const u = await demarrer('#/q/seed-vie')
    await screen.findByRole('heading', { level: 1, name: VIE })
    await repriseVerifiee()
    await db.sessions.put({ ...nouvelleSession({ type: 'question', id: 'seed-vie' }, J(9)), etape: 2, texteColle: 'du contenu' })
    await u.click(screen.getByRole('button', { name: 'Actions pour cette question' }))
    await u.click(within(await screen.findByRole('dialog', { name: 'Cette question' })).getByRole('button', { name: 'Préciser avec l’IA…' }))
    const d = within(await screen.findByRole('alertdialog', { name: 'Un approfondissement est en cours' }, { timeout: 3000 }))
    expect(d.getByText(/étape 2 sur 3\. Le remplacer perd le texte collé et les décisions\./)).toBeInTheDocument()
    expect((await session())?.texteColle).toBe('du contenu')
    await u.click(d.getByRole('button', { name: 'Le remplacer' }))
    await screen.findByRole('heading', { level: 1, name: `« ${VIE} »` })
    expect(document.querySelector('.entete-label')).toHaveTextContent('Préciser')
    expect(screen.getByRole('checkbox', { name: 'des versions plus précises de ma question' })).toBeChecked()
    const s = await session()
    expect(s).toMatchObject({ mode: 'preciser', etape: 1, texteColle: '' })
  })

  it('même question, « Reprendre celui-là » : l’approfondissement en cours est repris tel quel (mode Approfondir)', async () => {
    const u = await demarrer('#/q/seed-vie')
    await screen.findByRole('heading', { level: 1, name: VIE })
    await repriseVerifiee()
    await db.sessions.put({ ...nouvelleSession({ type: 'question', id: 'seed-vie' }, J(9)), texteColle: 'du contenu' })
    await u.click(screen.getByRole('button', { name: 'Actions pour cette question' }))
    await u.click(within(await screen.findByRole('dialog', { name: 'Cette question' })).getByRole('button', { name: 'Préciser avec l’IA…' }))
    const d = within(await screen.findByRole('alertdialog', { name: 'Un approfondissement est en cours' }, { timeout: 3000 }))
    await u.click(d.getByRole('button', { name: 'Reprendre celui-là' }))
    await screen.findByRole('heading', { level: 1, name: `« ${VIE} »` })
    expect(document.querySelector('.entete-label')).toHaveTextContent('Approfondir')
    expect((await session())).toMatchObject({ texteColle: 'du contenu' })
    expect((await session())?.mode).toBeUndefined()
  })

  it('même question, session sans contenu dans l’autre mode : bascule directement en mode Préciser (option cochée)', async () => {
    const u = await demarrer('#/q/seed-vie')
    await screen.findByRole('heading', { level: 1, name: VIE })
    await repriseVerifiee()
    await db.sessions.put(nouvelleSession({ type: 'question', id: 'seed-vie' }, J(9)))
    await u.click(screen.getByRole('button', { name: 'Actions pour cette question' }))
    await u.click(within(await screen.findByRole('dialog', { name: 'Cette question' })).getByRole('button', { name: 'Préciser avec l’IA…' }))
    await screen.findByRole('heading', { level: 1, name: `« ${VIE} »` })
    expect(screen.queryByRole('alertdialog', { name: 'Un approfondissement est en cours' })).not.toBeInTheDocument()
    expect(document.querySelector('.entete-label')).toHaveTextContent('Préciser')
    expect(screen.getByRole('checkbox', { name: 'des versions plus précises de ma question' })).toBeChecked()
  })

  it('même question, Préciser en cours avec du contenu → « Approfondir » demande aussi', async () => {
    const u = await demarrer('#/q/seed-vie')
    await screen.findByRole('heading', { level: 1, name: VIE })
    await repriseVerifiee()
    await db.sessions.put({ ...nouvelleSession({ type: 'question', id: 'seed-vie' }, J(9), 'preciser'), texteColle: 'du contenu' })
    await u.click(screen.getByRole('button', { name: 'Approfondir' }))
    const d = within(await screen.findByRole('alertdialog', { name: 'Un approfondissement est en cours' }, { timeout: 3000 }))
    await u.click(d.getByRole('button', { name: 'Annuler' }))
    expect(await session()).toMatchObject({ mode: 'preciser', texteColle: 'du contenu' })
  })
})

describe('entrées des feuilles (CA-98 a)', () => {
  it('« Ranger en question » (idée) → « Ranger et préciser avec l’IA » ; « Renommer » n’a pas l’action', async () => {
    await db.idees.add({ id: 'i1', texte: 'Pardonner, vraiment ?', creeLe: J(2), modifieLe: J(2) })
    const u = await demarrer('#/idees')
    await u.click(await screen.findByRole('button', { name: 'Question' }))
    const f = within(await screen.findByRole('dialog', { name: 'Ranger en question' }))
    await u.click(f.getByRole('button', { name: 'Ranger et préciser avec l’IA' }))
    await screen.findByRole('heading', { level: 1, name: '« Pardonner, vraiment ? »' })
    expect(document.querySelector('.entete-label')).toHaveTextContent('Préciser')
    expect((await db.idees.get('i1'))?.rangeeLe).toBeTruthy()
  })

  it('sous-question depuis une réponse : « Ajouter et préciser avec l’IA » ; Renommer : rien', async () => {
    const u = await demarrer('#/q/seed-vie')
    await screen.findByRole('heading', { level: 1, name: VIE })
    await u.click(screen.getByRole('button', { name: 'Actions pour cette question' }))
    await u.click(within(await screen.findByRole('dialog', { name: 'Cette question' })).getByRole('button', { name: 'Renommer' }))
    const r = within(await screen.findByRole('dialog', { name: 'Renommer la question' }))
    expect(r.queryByRole('button', { name: /préciser avec l’IA/ })).not.toBeInTheDocument()
    await u.click(r.getByRole('button', { name: 'Annuler' }))
    await u.click(await screen.findByRole('button', { name: 'Sous-question sous la réponse n°1' }))
    const f = within(await screen.findByRole('dialog', { name: 'Nouvelle sous-question' }))
    await u.type(f.getByRole('textbox', { name: /Question/ }), 'Et pour un ami ?')
    await u.click(f.getByRole('button', { name: 'Ajouter et préciser avec l’IA' }))
    await screen.findByRole('heading', { level: 1, name: '« Et pour un ami ? »' })
    expect(screen.getByText('Sous-question ajoutée')).toBeInTheDocument()
  })
})

describe('3/3 en mode Préciser (CA-93, CA-94, CA-96)', () => {
  it('étiquette de type sur chaque carte, quel que soit le type (retour #5, CA-115)', async () => {
    const autres: Proposition[] = [
      { id: 'q1', type: 'question', texte: 'Q racine ?', reponseVisee: 'racine', decision: null, modifiee: false },
      { id: 'r1', type: 'reponse', texte: 'Oui, toujours', decision: null, modifiee: false },
      { id: 'o1', type: 'objection', texte: 'Pardonner, c’est oublier.', decision: null, modifiee: false },
    ]
    const u = await demarrer('#/q/pardon', sessionTri('pardon', [prec('p1', 'V1 ?'), ...autres]))
    await reprendre(u)
    await screen.findByRole('heading', { level: 1, name: 'Trier les propositions' })
    const carte = (t: string) => screen.getByText(t, { exact: false }).closest('li')!
    attendreEtiquette(carte('V1'), 'Question précisée', 'precision')
    attendreEtiquette(carte('Q racine'), 'Nouvelle grande question', 'question')
    attendreEtiquette(carte('Oui, toujours'), 'Autre réponse possible', 'reponse')
    // Pas de réponse classée visée : « Objection » seule.
    attendreEtiquette(carte('Pardonner, c’est oublier.'), 'Objection', 'objection')
    // Chaque libellé est différent : le type se lit sans la couleur.
    const libelles = [...document.querySelectorAll('.liste-props .prop-type')].map((e) => e.textContent)
    expect(new Set(libelles).size).toBe(libelles.length)
  })

  it('en-tête de groupe (destination une fois), cartes allégées, « existe déjà : c’est la question de départ », case gardée en session', async () => {
    const u = await demarrer('#/q/pardon', sessionTri())
    await reprendre(u)
    const groupe = within(await screen.findByRole('heading', { level: 2, name: 'Versions plus précises (3)' }).then((h) => h.closest('li')!))
    expect(groupe.getByText(/rangée juste après « Faut-il pardonner\s\? » dans tes grandes questions\./)).toBeInTheDocument()
    const caseG = groupe.getByRole('checkbox', { name: 'Garder aussi la question de départ' })
    expect(caseG).toBeChecked()
    expect(caseG).toHaveAccessibleDescription(/^«\s*Faut-il pardonner\s*\?\s*»\s*reste, à côté des versions acceptées\.$/)
    await u.click(caseG)
    expect(caseG).toHaveAccessibleDescription(/sera remplacée par les versions que tu acceptes/)
    await waitFor(async () => expect((await session())?.garderDepart).toBe(false))
    expect(screen.getByText('existe déjà : c’est la question de départ')).toBeInTheDocument()
    // Pas de « Tout accepter » pour ce groupe ; les cartes ne répètent pas la destination.
    expect(screen.queryByRole('button', { name: /Tout accepter/ })).not.toBeInTheDocument()
    expect(screen.queryByText(/Se rangera/)).not.toBeInTheDocument()
    const etiquettes = screen.getAllByText('Question précisée')
    expect(etiquettes).toHaveLength(3)
    for (const e of etiquettes) attendreEtiquette(e.closest('li')!, 'Question précisée', 'precision')
  })

  it('après un remplacement : l’écran d’arrivée défile jusqu’à la première question créée (DP7), focus sur son h1', async () => {
    // Le défilement mesure la ligne visée (`getBoundingClientRect`) : on relève sur quelle ligne `[data-question]`.
    const mesure = vi.spyOn(Element.prototype, 'getBoundingClientRect')
    const lignesMesurees = () => mesure.mock.contexts.map((e) => (e as Element).getAttribute('data-question')).filter(Boolean)
    try {
      const u = await demarrer('#/q/pardon', { ...sessionTri(), garderDepart: false })
      await reprendre(u)
      await screen.findByRole('heading', { level: 2, name: 'Versions plus précises (3)' })
      await u.click(screen.getAllByRole('button', { name: 'Accepter' })[0])
      await u.click(screen.getAllByRole('button', { name: 'Accepter' })[0])
      await u.click(screen.getByRole('button', { name: 'Rejeter' }))
      await u.click(screen.getByRole('button', { name: 'Terminer (2 acceptées)' }))
      await u.click(within(screen.getByRole('alertdialog', { name: 'Terminer ?' })).getByRole('button', { name: 'Terminer' }))
      await waitFor(() => expect(window.location.hash).toBe('#/'))
      const v1 = (await db.questions.toArray()).find((q) => q.texte === 'V1 ?')!
      await waitFor(() => expect(lignesMesurees()).toEqual([v1.id]))
      expect(document.activeElement?.id).toBe('titre-ecran')
    } finally {
      mesure.mockRestore()
    }
  })

  it('case décochée, toutes cartes traitées : confirmation quand même ; « Revenir » n’écrit rien ; « Terminer » remplace et revient avant l’écran de la question', async () => {
    const u = await demarrer('#/q/pardon', { ...sessionTri(), garderDepart: false })
    await reprendre(u)
    await screen.findByRole('heading', { level: 2, name: 'Versions plus précises (3)' })
    const cartes = () => screen.getAllByRole('button', { name: 'Accepter' })
    await u.click(cartes()[0])
    await u.click(cartes()[0])
    await u.click(screen.getByRole('button', { name: 'Rejeter' }))
    await u.click(screen.getByRole('button', { name: 'Terminer (2 acceptées)' }))
    let c = within(screen.getByRole('alertdialog', { name: 'Terminer ?' }))
    expect(c.getByText('« Faut-il pardonner ? » sera remplacée par 2 questions. Tu retrouveras son texte dans leur historique.')).toBeInTheDocument()
    expect(c.getByRole('button', { name: 'Revenir' })).toHaveFocus()
    await u.click(c.getByRole('button', { name: 'Revenir' }))
    expect(await db.questions.count()).toBeGreaterThan(0)
    expect((await db.questions.get('pardon'))?.supprimeLe).toBeUndefined()
    await u.click(screen.getByRole('button', { name: 'Terminer (2 acceptées)' }))
    c = within(screen.getByRole('alertdialog', { name: 'Terminer ?' }))
    await u.click(c.getByRole('button', { name: 'Terminer' }))
    expect(await screen.findByText('2 questions créées à la place de « Faut-il pardonner ? ».')).toBeInTheDocument()
    // Retour à l'Accueil (l'écran de la question remplacée est sauté), les versions à sa place.
    await waitFor(() => expect(window.location.hash).toBe('#/'))
    expect((await db.questions.get('pardon'))?.supprimeLe).toBeTruthy()
    const vs = (await db.questions.toArray()).filter((q) => q.preciseDe === 'pardon').map((q) => q.texte)
    expect(vs.sort()).toEqual(['V1 ?', 'V2 ?'])
    expect(await db.sessions.count()).toBe(0)
  })

  it('remplacement + alerte de contradiction → « Revoir » : un retour saute l’écran de la question remplacée (jamais « n’existe plus »)', async () => {
    await db.questions.add({ id: 'autre', texte: 'Faut-il mentir ?', creeLe: J(1), modifieLe: J(1) })
    await db.rattachements.add({ id: 'racine>autre', questionId: 'autre', parentId: 'racine', ordre: 1, creeLe: J(1), modifieLe: J(1) })
    await db.reponses.add({ id: 'b', questionId: 'autre', creeLe: J(1), modifieLe: J(1) })
    await db.reponseVersions.add({ id: 'vb', reponseId: 'b', texte: 'Bêta', pourquoi: '', creeLe: J(1) })
    await db.classementVersions.add({ id: 'c2', questionId: 'autre', ordre: ['b', JSNP], ecartees: [], creeLe: J(2) })
    const contra: Proposition = { id: 'c1', type: 'contradiction', texte: '', reponseVisee: 'a', autreReponse: 'b', decision: null, modifiee: false }
    const u = await demarrer('#/q/pardon', { ...sessionTri('pardon', [prec('p1', 'V1 ?'), contra]), garderDepart: false })
    await reprendre(u)
    await screen.findByRole('heading', { level: 2, name: 'Versions plus précises (1)' })
    await u.click(screen.getAllByRole('button', { name: 'Accepter' })[0])
    await u.click(screen.getByRole('button', { name: 'Marquer contredit' }))
    await u.click(screen.getByRole('button', { name: 'Terminer (2 acceptées)' }))
    await u.click(within(screen.getByRole('alertdialog', { name: 'Terminer ?' })).getByRole('button', { name: 'Terminer' }))
    const alerte = within(await screen.findByRole('alertdialog', { name: 'Contradiction dans ton fil vert' }))
    await u.click(alerte.getByRole('button', { name: /^Revoir/ }))
    await waitFor(() => expect(window.location.hash).toMatch(/^#\/q\/(seed-vie|autre)$/))
    await waitFor(async () => expect((await db.questions.get('pardon'))?.supprimeLe).toBeTruthy())
    await waitFor(async () => expect(await db.sessions.count()).toBe(0))
    await screen.findByRole('heading', { level: 1, name: /Qu'est-ce que la vie|Faut-il mentir/ })
    await u.click(document.querySelector<HTMLButtonElement>('.btn-retour')!)
    await waitFor(() => expect(window.location.hash).toBe('#/'))
    expect(screen.queryByText(/n’existe plus/)).not.toBeInTheDocument()
  })

  it('question avec réponses : la case est remplacée par « elle reste » ; départ gardée → message « ajoutées juste après »', async () => {
    const u = await demarrer('#/q/seed-vie', sessionTri('seed-vie', [prec('p1', 'V1 ?')]))
    await reprendre(u)
    const groupe = within(await screen.findByRole('heading', { level: 2, name: 'Versions plus précises (1)' }).then((h) => h.closest('li')!))
    expect(groupe.queryByRole('checkbox')).not.toBeInTheDocument()
    expect(groupe.getByText(/a des réponses : elle reste\. Tu pourras la supprimer toi-même\./)).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Accepter' }))
    await u.click(screen.getByRole('button', { name: 'Terminer (1 acceptée)' }))
    expect(await screen.findByText(/1 version plus précise ajoutée juste après « Qu'est-ce que la vie\s\? »\./)).toBeInTheDocument()
    await waitFor(() => expect(window.location.hash).toBe('#/q/seed-vie'))
  })

  it('une autre réponse acceptée : la phrase « recevra la réponse acceptée » est annoncée (role=status)', async () => {
    const rep: Proposition = { id: 'r1', type: 'reponse', texte: 'Oui, pour soi.', decision: null, modifiee: false }
    const u = await demarrer('#/q/pardon', sessionTri('pardon', [prec('p1', 'V1 ?'), rep]))
    await reprendre(u)
    await screen.findByRole('checkbox', { name: 'Garder aussi la question de départ' })
    const carte = within(screen.getByText('« Oui, pour soi. »').closest('li')!)
    await u.click(carte.getByRole('button', { name: 'Accepter' }))
    expect(screen.queryByRole('checkbox', { name: 'Garder aussi la question de départ' })).not.toBeInTheDocument()
    const statuts = screen.getAllByRole('status').map((s) => s.textContent ?? '')
    expect(statuts.some((t) => /recevra la réponse acceptée plus bas : elle reste\./.test(t.replace(/\s/g, ' ')))).toBe(true)
  })

  it('mode Préciser sans version reconnue : note « L’IA n’a proposé aucune version plus précise »', async () => {
    const q: Proposition = { id: 'q1', type: 'question', texte: 'Une autre ?', reponseVisee: 'racine', decision: null, modifiee: false }
    const u = await demarrer('#/q/pardon', sessionTri('pardon', [q]))
    await reprendre(u)
    expect(await screen.findByText(/L’IA n’a proposé aucune version plus précise\. Tu peux recopier le texte \(1\/3\) et réessayer\./)).toBeInTheDocument()
  })
})

describe('historique (CA-97)', () => {
  it('« Créée en précisant « départ » · via Approfondir » ; départ supprimée : « (supprimée) »', async () => {
    await db.questions.add({ id: 'v1', texte: 'V1 ?', preciseDe: 'pardon', creeLe: J(3), modifieLe: J(3) })
    await db.rattachements.add({ id: 'racine>v1', questionId: 'v1', parentId: 'racine', ordre: 1, creeLe: J(3), modifieLe: J(3) })
    const u = await demarrer('#/q/v1/historique')
    const lien = await screen.findByRole('button', { name: '« Faut-il pardonner ? »' })
    expect(screen.getByText(/Créée en précisant/)).toBeInTheDocument()
    expect(screen.getByText(/via Approfondir/)).toBeInTheDocument()
    await u.click(lien)
    await screen.findByRole('heading', { level: 1, name: DEPART })
    // Côté départ : « Précisée en « V1 ? » ».
    await u.click(screen.getByRole('button', { name: /^Historique/ }))
    expect(await screen.findByText(/Précisée en/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '« V1 ? »' })).toBeInTheDocument()
  })
})

describe('liste « Versions plus précises (N) » (CA-100)', () => {
  it('sur la question de départ : versions actives seulement, 5 puis « Afficher les N autres », ouvre la question ; absente sans version', async () => {
    for (let i = 1; i <= 8; i++) await db.questions.add({ id: `v${i}`, texte: `Version ${i} ?`, preciseDe: 'pardon', creeLe: J(3 + i), modifieLe: J(3 + i), ...(i === 8 ? { supprimeLe: J(20) } : {}) })
    const u = await demarrer('#/q/pardon')
    const section = within(await screen.findByRole('region', { name: 'Versions plus précises (7)' }))
    expect(section.getAllByRole('button', { name: /^Version \d \?/ })).toHaveLength(5)
    expect(section.queryByRole('button', { name: /Version 8/ })).not.toBeInTheDocument()
    await u.click(section.getByRole('button', { name: 'Afficher les 2 autres' }))
    expect(section.getAllByRole('button', { name: /^Version \d \?/ })).toHaveLength(7)
    // Placée après « Aussi sous », avant « Mes réponses ».
    const titres = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)
    expect(titres.indexOf('Versions plus précises (7)')).toBeLessThan(titres.indexOf('Mes réponses'))
    await u.click(section.getByRole('button', { name: /^Version 1 \?/ }))
    await screen.findByRole('heading', { level: 1, name: 'Version 1 ?' })
    expect(screen.queryByRole('region', { name: /Versions plus précises/ })).not.toBeInTheDocument()
  })
})

