import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { App } from '../../App'
import { db } from '../../db/schema'
import { JSNP, type SessionApprofondir } from '../../db/types'
import { nouvelleSession } from '../../domain/approfondir/session'
import { oublierReplis } from '../filvert/replis'
import { oublierReprise } from './reprise'
import { oublierLectures, repriseVerifiee } from '../../test/reprise'
import { attendreEtiquette } from '../../test/etiquette'

// Sessions posées après le démarrage : attendre la lecture de la reprise au démarrage (src/test/reprise.ts).
vi.mock('../../db/etat', async (original) => (await import('../../test/reprise')).espionnerLireSession(await original<typeof import('../../db/etat')>()))

const J = (j: number) => `2026-12-${String(j).padStart(2, '0')}T10:00:00.000Z`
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

/**
 * « Qu'est-ce que la vie ? » : Alpha (n°1), Bêta. « L'être humain n'est-il qu'une machine biologique ? » : Gamma (n°1)
 * → fil vert : Alpha, Gamma.
 */
async function demarrer(hash: string, session?: SessionApprofondir) {
  const reps = [
    { id: 'a', q: 'seed-vie', texte: 'Alpha' },
    { id: 'b', q: 'seed-vie', texte: 'Bêta' },
    { id: 'c', q: 'seed-machine', texte: 'Gamma' },
  ]
  await db.reponses.bulkAdd(reps.map((r, i) => ({ id: r.id, questionId: r.q, creeLe: J(i + 1), modifieLe: J(i + 1) })))
  await db.reponseVersions.bulkAdd(reps.map((r, i) => ({ id: `v${r.id}`, reponseId: r.id, texte: r.texte, pourquoi: '', creeLe: J(i + 1) })))
  await db.classementVersions.bulkAdd([
    { id: 'c1', questionId: 'seed-vie', ordre: ['a', 'b', JSNP], ecartees: [], creeLe: J(5) },
    { id: 'c2', questionId: 'seed-machine', ordre: ['c', JSNP], ecartees: [], creeLe: J(5) },
  ])
  if (session) await db.sessions.put(session)
  window.location.hash = hash
  const u = userEvent.setup()
  render(<App />)
  return u
}

async function ouvrirDepuisLaQuestion() {
  const u = await demarrer('#/q/seed-vie')
  await screen.findByRole('heading', { level: 1, name: VIE })
  await u.click(screen.getByRole('button', { name: 'Approfondir' }))
  await screen.findByRole('heading', { level: 1, name: `« ${VIE} »` })
  return u
}

const session = () => db.sessions.get('courante')

const REPONSE_IA = `Voici :
\`\`\`
### QUESTIONS
- Une première question ?
- <img src=x onerror=alert(1)>
### RÉPONSES
- Delta | Source : Auteur, 2020
### OBJECTIONS
- Rien ne le prouve.
### SCIENCE
- 1 | Débattu | Pas de consensus. | Sources : Goff, 2019
\`\`\``

describe('étape 1 : copier (CA-40, CA-41)', () => {
  it('ouvre depuis une question : tout coché, contradictions seulement avec le fil vert, fil vert décoché, sans onglets', async () => {
    const u = await ouvrirDepuisLaQuestion()
    expect(screen.queryByRole('navigation', { name: 'Navigation principale' })).not.toBeInTheDocument()
    expect(screen.getByLabelText('Étape 1 sur 3')).toHaveTextContent('1/3')
    expect(screen.getByRole('checkbox', { name: 'des questions que je ne me suis pas posées' })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'd’autres réponses possibles' })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'des objections à ma réponse n°1' })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'ce qu’en dit la science sur mes réponses' })).toBeChecked()
    const contra = screen.getByRole('checkbox', { name: 'les contradictions avec mon fil vert' })
    expect(contra).toBeDisabled()
    expect(contra).not.toBeChecked()
    expect(contra).toHaveAccessibleDescription('Inclus ton fil vert pour y chercher des contradictions.')
    const interrupteur = screen.getByRole('switch', { name: /Inclure mon fil vert/ })
    expect(interrupteur).not.toBeChecked()
    expect(screen.getByText(/Ce texte part chez le service que tu choisis/)).toBeInTheDocument()

    await u.click(screen.getByRole('button', { name: 'Voir le texte qui sera copié' }))
    const texte = document.querySelector('pre.prompt')!.textContent!
    expect(texte).toContain(`Question : « ${VIE} »`)
    expect(texte).toContain('1. Alpha\n2. Bêta\n- (je ne sais pas encore)')
    expect(texte).not.toContain('Gamma')
    expect(texte).not.toContain('### CONTRADICTIONS')

    await u.click(interrupteur)
    expect(contra).toBeEnabled()
    expect(contra).toBeChecked()
    expect(document.querySelector('pre.prompt')!.textContent).toMatch(/\nF1\. L.être humain n.est-il qu.une machine biologique \? → Gamma\n/)
    await waitFor(async () => expect((await session())?.inclureFilVert).toBe(true))
    expect((await session())?.cible).toEqual({ type: 'question', id: 'seed-vie' })
  })

  it('« Copier le texte » : presse-papiers, « Copié ✓ », texte et références gardés', async () => {
    const u = await ouvrirDepuisLaQuestion()
    await u.click(screen.getByRole('button', { name: 'Copier le texte' }))
    expect(await screen.findByRole('button', { name: 'Copié ✓ — copier à nouveau' })).toBeInTheDocument()
    const copie = await navigator.clipboard.readText()
    expect(copie.startsWith('Tu m’aides à approfondir ma réflexion personnelle.')).toBe(true)
    await waitFor(async () => expect((await session())?.texteCopie).toBe(copie))
    expect((await session())?.references?.numeros).toEqual(['a', 'b'])
  })

  it('copie refusée : le texte est affiché et sélectionné pour une copie à la main', async () => {
    const u = await ouvrirDepuisLaQuestion()
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('refusé'))
    await u.click(screen.getByRole('button', { name: 'Copier le texte' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Copie automatique impossible ici')
    const champ = screen.getByLabelText('Texte à copier') as HTMLTextAreaElement
    expect(champ).toHaveAttribute('readonly')
    expect(champ.value.startsWith('Tu m’aides')).toBe(true)
    await waitFor(() => expect(champ).toHaveFocus())
  })

  it('« Ouvrir claude.ai » (conversation vide, sans ?q=) et « Ouvrir ChatGPT » : nouvel onglet, sans référent ; la session passe à l’étape 2', async () => {
    const u = await ouvrirDepuisLaQuestion()
    const claude = screen.getByRole('link', { name: 'Ouvrir claude.ai' })
    expect(claude).toHaveAttribute('href', 'https://claude.ai/new')
    expect(screen.queryByText(/claude\.ai peut déjà afficher le texte/)).not.toBeInTheDocument()
    expect(claude).toHaveAttribute('target', '_blank')
    expect(claude).toHaveAttribute('rel', 'noopener noreferrer')
    const chatgpt = screen.getByRole('link', { name: 'Ouvrir ChatGPT' })
    expect(chatgpt).toHaveAttribute('href', 'https://chatgpt.com/')
    expect(chatgpt).toHaveAttribute('rel', 'noopener noreferrer')
    claude.addEventListener('click', (e) => e.preventDefault())
    await u.click(claude)
    expect(await screen.findByRole('heading', { level: 1, name: 'Colle la réponse de l’IA' })).toBeInTheDocument()
    await waitFor(async () => expect((await session())?.etape).toBe(2))
  })

  it('depuis une réponse : « Réponse à approfondir », objections à cette réponse', async () => {
    const u = await demarrer('#/r/b')
    await screen.findByRole('heading', { level: 1, name: 'Bêta' })
    await u.click(screen.getByRole('button', { name: 'Approfondir' }))
    await screen.findByRole('heading', { level: 1, name: '« Bêta »' })
    expect(screen.getByRole('checkbox', { name: 'des objections à cette réponse' })).toBeChecked()
    await u.click(screen.getByRole('button', { name: 'Voir le texte qui sera copié' }))
    expect(document.querySelector('pre.prompt')!.textContent).toContain('Réponse à approfondir : « Bêta »')
  })
})

describe('étape 1 : « Inclure ma situation » (F5, CA-88)', () => {
  const sp = (t: string | null | undefined) => (t ?? '').replace(/[\u00a0\u202f]/g, ' ')
  const avecSituation = async (contexte: string) => {
    await db.questions.put({ id: 'seed-vie', texte: VIE, creeLe: '2026-01-01T00:00:00.000Z', modifieLe: '2026-01-01T00:00:00.000Z', contexte, contexteLe: J(5) })
  }

  it('sans situation : pas de carte, note du bas sans « ta situation »', async () => {
    await ouvrirDepuisLaQuestion()
    expect(screen.queryByRole('switch', { name: 'Inclure ma situation' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Modifier ma situation' })).not.toBeInTheDocument()
    expect(screen.getByText(/Ce texte part chez le service que tu choisis/)).not.toHaveTextContent('ta situation')
  })

  it('avec situation : carte sous le sujet, activée par défaut, ligne dans le texte copié ; éteinte : absente, note qui change', async () => {
    await avecSituation('Situation inventée\nsur deux lignes')
    const u = await ouvrirDepuisLaQuestion()
    const sw = screen.getByRole('switch', { name: 'Inclure ma situation' })
    expect(sw).toBeChecked()
    expect(sp(document.getElementById('titre-ecran')!.parentElement!.nextElementSibling!.textContent)).toContain('Inclure ma situation')
    expect(sp(sw.getAttribute('aria-describedby')!.split(' ').map((i) => document.getElementById(i)!.textContent).join(' '))).toBe(
      "« Situation inventée sur deux lignes » Elle partira chez le service d'IA choisi, comme le reste du texte.",
    )
    expect(screen.getByText(/Ce texte part chez le service que tu choisis/)).toHaveTextContent(
      'la question et tes réponses, ta situation.',
    )
    await u.click(screen.getByRole('button', { name: 'Voir le texte qui sera copié' }))
    expect(document.querySelector('pre.prompt')!.textContent).toContain(`Question : « ${VIE} »\nMa situation : « Situation inventée sur deux lignes »\n`)

    await u.click(sw)
    expect(sw).not.toBeChecked()
    expect(document.querySelector('pre.prompt')!.textContent).not.toContain('Situation inventée')
    expect(screen.getByText('Elle reste sur ton appareil.')).toBeInTheDocument()
    expect(screen.getByText(/Ce texte part chez le service que tu choisis/)).not.toHaveTextContent('ta situation')
    await waitFor(async () => expect((await session())?.inclureContexte).toBe(false))
  })

  it('« Modifier ma situation » : même feuille ; le texte copié se recalcule, « Copié ✓ » repasse à « Copier le texte » ; focus sur l’interrupteur', async () => {
    await avecSituation('Avant')
    const u = await ouvrirDepuisLaQuestion()
    await u.click(screen.getByRole('button', { name: 'Copier le texte' }))
    expect(await screen.findByRole('button', { name: 'Copié ✓ — copier à nouveau' })).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Modifier ma situation' }))
    const f = screen.getByRole('dialog', { name: 'Ma situation' })
    const champ = within(f).getByRole('textbox')
    await u.clear(champ)
    await u.type(champ, 'Après')
    await u.click(within(f).getByRole('button', { name: 'Enregistrer' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Ma situation' })).not.toBeInTheDocument())
    await waitFor(() => expect(screen.getByRole('switch', { name: 'Inclure ma situation' })).toHaveFocus())
    expect(screen.getByRole('button', { name: 'Copier le texte' })).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Voir le texte qui sera copié' }))
    expect(document.querySelector('pre.prompt')!.textContent).toContain('Ma situation : « Après »')
    expect((await db.questions.get('seed-vie'))?.contexte).toBe('Après')
  })

  it('depuis une réponse : la situation de sa question est proposée', async () => {
    await avecSituation('Situation inventée')
    const u = await demarrer('#/r/b')
    await screen.findByRole('heading', { level: 1, name: 'Bêta' })
    await u.click(screen.getByRole('button', { name: 'Approfondir' }))
    await screen.findByRole('heading', { level: 1, name: '« Bêta »' })
    expect(screen.getByRole('switch', { name: 'Inclure ma situation' })).toBeChecked()
    await u.click(screen.getByRole('button', { name: 'Voir le texte qui sera copié' }))
    expect(document.querySelector('pre.prompt')!.textContent).toContain('Ma situation : « Situation inventée »\nRéponse à approfondir : « Bêta »')
  })
})

describe('étape 2 : coller et analyser (CA-43)', () => {
  async function aLEtape2() {
    const u = await ouvrirDepuisLaQuestion()
    await u.click(screen.getByRole('button', { name: 'J’ai la réponse de l’IA → étape 2' }))
    await screen.findByRole('heading', { level: 1, name: 'Colle la réponse de l’IA' })
    return u
  }

  it('format non reconnu : message clair, le texte reste, « Recopier le texte (1/3) »', async () => {
    const u = await aLEtape2()
    const champ = screen.getByLabelText('Réponse de l’IA')
    await u.click(champ)
    await u.paste('Désolé, je ne peux pas.')
    await u.click(screen.getByRole('button', { name: 'Analyser' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Je n’ai pas reconnu le format.')
    expect(champ).toHaveValue('Désolé, je ne peux pas.')
    await waitFor(async () => expect((await session())?.texteColle).toBe('Désolé, je ne peux pas.'))
    await u.click(screen.getByRole('button', { name: 'Recopier le texte (1/3)' }))
    expect(await screen.findByRole('heading', { level: 1, name: `« ${VIE} »` })).toBeInTheDocument()
  })

  it('section reconnue sans élément (« - aucune ») : pas d’erreur « format », 3/3 « rien trouvé de nouveau »', async () => {
    const u = await aLEtape2()
    await u.click(screen.getByLabelText('Réponse de l’IA'))
    await u.paste('### CONTRADICTIONS\n- aucune')
    await u.click(screen.getByRole('button', { name: 'Analyser' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Trier les propositions' })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByText('L’IA n’a rien trouvé de nouveau.')).toBeInTheDocument()
    expect(screen.queryByText(/0 proposition/)).not.toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Terminer' }))
    await waitFor(async () => expect(await session()).toBeUndefined())
  })

  it('vide : « Colle d’abord la réponse de l’IA. »', async () => {
    const u = await aLEtape2()
    await u.click(screen.getByRole('button', { name: 'Analyser' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Colle d’abord la réponse de l’IA.')
  })

  it('le texte copié recollé par erreur est signalé', async () => {
    const u = await aLEtape2()
    await u.click(screen.getByLabelText('Réponse de l’IA'))
    await u.paste('Tu m’aides à approfondir ma réflexion personnelle.\n### QUESTIONS\n- une question que je ne me suis pas posée')
    await u.click(screen.getByRole('button', { name: 'Analyser' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('C’est le texte de l’appli qui a été collé')
  })

  it('« Coller depuis le presse-papiers » ; refusé → « Appui long dans le champ → Coller »', async () => {
    const u = await aLEtape2()
    await navigator.clipboard.writeText('### QUESTIONS\n- Collée ?')
    await u.click(screen.getByRole('button', { name: 'Coller depuis le presse-papiers' }))
    await waitFor(() => expect(screen.getByLabelText('Réponse de l’IA')).toHaveValue('### QUESTIONS\n- Collée ?'))
    vi.spyOn(navigator.clipboard, 'readText').mockRejectedValue(new Error('refusé'))
    await u.click(screen.getByRole('button', { name: 'Coller depuis le presse-papiers' }))
    expect(await screen.findByText('Appui long dans le champ → Coller')).toBeInTheDocument()
  })
})

describe('étape 3 : trier et terminer (CA-44, CA-45, CA-S5)', () => {
  async function aLEtape3(texte = REPONSE_IA) {
    const u = await ouvrirDepuisLaQuestion()
    await u.click(screen.getByRole('button', { name: 'J’ai la réponse de l’IA → étape 2' }))
    await u.click(await screen.findByLabelText('Réponse de l’IA'))
    await u.paste(texte)
    await u.click(screen.getByRole('button', { name: 'Analyser' }))
    await screen.findByRole('heading', { level: 1, name: 'Trier les propositions' })
    return u
  }
  const carte = (texte: string | RegExp) => screen.getByText(texte).closest('li') as HTMLElement

  it('cartes par type, texte de l’IA en texte brut, « Se rangera sous », « en dernier (n°3) », objection', async () => {
    await aLEtape3()
    expect(screen.getByText('5 propositions · 0 acceptée')).toBeInTheDocument()
    expect(screen.getByText('« <img src=x onerror=alert(1)> »')).toBeInTheDocument()
    expect(document.querySelector('main img')).toBeNull()
    const q = within(carte('« Une première question ? »'))
    attendreEtiquette(carte('« Une première question ? »'), 'Nouvelle sous-question', 'question')
    expect(q.getByText('1 sur 5')).toBeInTheDocument() // compteur global (Design, phase 2)
    expect(q.getByText(/Se rangera sous : ta réponse n°1 « Alpha »/)).toBeInTheDocument()
    expect(q.getByRole('button', { name: 'Changer l’endroit où la ranger' })).toBeInTheDocument()
    attendreEtiquette(carte('« Delta »'), 'Autre réponse possible', 'reponse')
    const r = within(carte('« Delta »'))
    expect(r.getByText(/Source citée : Auteur, 2020/)).toBeInTheDocument()
    expect(r.getByText('non vérifiée')).toBeInTheDocument()
    expect(r.getByText('Se rangera en dernier (n°3). Tu réordonneras toi-même.')).toBeInTheDocument()
    const o = within(carte('« Rien ne le prouve. »'))
    attendreEtiquette(carte('« Rien ne le prouve. »'), 'Objection à ta n°1', 'objection')
    expect(o.getByText(/Deviendra la sous-question « Que répondre à : « Rien ne le prouve » \? »/)).toBeInTheDocument()
  })

  it('carte SCIENCE : réponse visée, proposé / actuel, sources non vérifiées, avertissement (CA-S5)', async () => {
    await aLEtape3()
    const s = within(carte('Réponse n°1 : « Alpha »'))
    attendreEtiquette(carte('Réponse n°1 : « Alpha »'), 'Ce qu’en dit la science', 'science')
    expect(s.getByText('Proposé :').nextElementSibling).toHaveTextContent('Débattu')
    expect(s.getByText('Actuel :').nextElementSibling).toHaveTextContent('Non évalué')
    expect(s.getByText('« Pas de consensus. »')).toBeInTheDocument()
    expect(s.getByText('Goff, 2019')).toBeInTheDocument()
    expect(s.getByText('non vérifiée')).toBeInTheDocument()
    expect(s.getByRole('link', { name: 'Vérifier « Goff, 2019 » sur Google Scholar' })).toHaveAttribute('rel', 'noopener noreferrer')
    expect(s.getByText(/L’IA peut se tromper et/)).toHaveTextContent('L’IA peut se tromper et inventer des sources : vérifie avant d’accepter.')
    expect(s.getByRole('button', { name: 'Modifier' })).toBeInTheDocument()
  })

  it('décider, annuler, modifier le texte ; « Terminer » avec des cartes non traitées demande confirmation ; ajouts « via Approfondir »', async () => {
    const u = await aLEtape3()
    // Modifier le texte avant d'accepter.
    await u.click(within(carte('« Une première question ? »')).getByRole('button', { name: 'Modifier le texte' }))
    const f = within(screen.getByRole('dialog', { name: 'Modifier la proposition' }))
    await u.clear(f.getByLabelText('Texte'))
    await u.type(f.getByLabelText('Texte'), 'Une question modifiée ?')
    await u.click(f.getByRole('button', { name: 'Enregistrer' }))
    await u.click(within(carte('« Une question modifiée ? »')).getByRole('button', { name: 'Accepter' }))
    const annuler = await screen.findByRole('button', { name: /Annuler la décision : acceptée, Une question modifiée/ })
    await waitFor(() => expect(annuler).toHaveFocus())
    expect(screen.getByText('5 propositions · 1 acceptée')).toBeInTheDocument()
    // Annuler puis rejeter l'image.
    await u.click(within(carte('« <img src=x onerror=alert(1)> »')).getByRole('button', { name: 'Rejeter' }))
    await u.click(screen.getByRole('button', { name: /Annuler la décision : rejetée/ }))
    await u.click(within(carte('« <img src=x onerror=alert(1)> »')).getByRole('button', { name: 'Rejeter' }))
    await u.click(within(carte('« Delta »')).getByRole('button', { name: 'Accepter' }))
    await u.click(within(carte('Réponse n°1 : « Alpha »')).getByRole('button', { name: 'Accepter' }))
    // Décisions gardées dans la session (CA-42).
    await waitFor(async () => expect((await session())?.propositions.filter((p) => p.decision === 'acceptee')).toHaveLength(3))

    await u.click(screen.getByRole('button', { name: 'Terminer (3 acceptées)' }))
    const c = within(screen.getByRole('alertdialog', { name: 'Terminer ?' }))
    expect(c.getByText('1 proposition non traitée sera abandonnée.')).toBeInTheDocument()
    await u.click(c.getByRole('button', { name: 'Terminer quand même' }))

    expect(await screen.findByRole('heading', { level: 1, name: VIE })).toBeInTheDocument()
    expect(screen.getByText('3 ajouts dans ton arbre')).toBeInTheDocument()
    expect(await session()).toBeUndefined()
    // Question → sous-question de la n°1, via Approfondir.
    const q = (await db.questions.toArray()).find((x) => x.texte === 'Une question modifiée ?')!
    expect(await db.rattachements.get(`a>${q.id}`)).toMatchObject({ via: 'approfondir' })
    // Autre réponse → en dernier, via Approfondir, source dans le « pourquoi ».
    const v = (await db.reponseVersions.toArray()).find((x) => x.texte === 'Delta')!
    expect(v.via).toBe('approfondir')
    expect(v.pourquoi).toBe('Source proposée par l’IA (non vérifiée) : Auteur, 2020')
    expect(await db.classementVersions.count()).toBe(2)
    // Science → évaluation « ia », source non vérifiée.
    const ev = await db.evaluationsScience.where('cibleId').equals('a').first()
    expect(ev).toMatchObject({ niveau: 'debattu', origine: 'ia', sources: [{ texte: 'Goff, 2019', verifiee: false }] })
    // L'objection non traitée n'a rien créé.
    expect((await db.questions.toArray()).some((x) => x.texte.startsWith('Que répondre à'))).toBe(false)
  })

  it('science modifiée par « Modifier » : feuille pré-remplie, rien d’écrit avant « Terminer », origine « ia_modifiee »', async () => {
    const u = await aLEtape3('### SCIENCE\n- 1 | plutôt probable | x')
    const s = () => within(carte('Réponse n°1 : « Alpha »'))
    expect(s().getByText('Niveau non reconnu : « plutôt probable »')).toBeInTheDocument()
    expect(s().getByRole('button', { name: 'Accepter' })).toBeDisabled()
    expect(s().getByRole('button', { name: 'Accepter' })).toHaveAccessibleDescription('Choisis d’abord un niveau.')
    await u.click(s().getByRole('button', { name: 'Choisir le niveau' }))
    const f = within(screen.getByRole('dialog', { name: "Ce qu'en dit la science" }))
    expect(f.getByRole('button', { name: 'Valider' })).toBeDisabled()
    await u.click(f.getByRole('radio', { name: /^Hypothèse/ }))
    await u.click(f.getByRole('button', { name: 'Valider' }))
    expect(await db.evaluationsScience.count()).toBe(0)
    await u.click(s().getByRole('button', { name: 'Accepter' }))
    await u.click(screen.getByRole('button', { name: 'Terminer (1 acceptée)' }))
    await screen.findByRole('heading', { level: 1, name: VIE })
    expect(await db.evaluationsScience.where('cibleId').equals('a').first()).toMatchObject({ niveau: 'hypothese', origine: 'ia_modifiee' })
  })

  it('écrit, mais la session ne peut pas être close : « Enregistré ; … », rien n’est réécrit (relecture finale)', async () => {
    const u = await aLEtape3('### SCIENCE\n- 1 | Débattu | x')
    await u.click(within(carte('Réponse n°1 : « Alpha »')).getByRole('button', { name: 'Accepter' }))
    const suppression = vi.spyOn(db.sessions, 'delete').mockRejectedValue(new Error('disque plein'))
    const terminer = screen.getByRole('button', { name: 'Terminer (1 acceptée)' })
    await u.click(terminer)
    await u.click(terminer).catch(() => {}) // 2e tap : le bouton a peut-être déjà disparu
    expect(await screen.findByText('Enregistré ; la session n’a pas pu être close.')).toBeInTheDocument()
    await screen.findByRole('heading', { level: 1, name: VIE })
    expect(suppression).toHaveBeenCalled()
    expect(await db.evaluationsScience.count()).toBe(1)
    expect(screen.queryByText('Pas enregistré. Réessaie.')).not.toBeInTheDocument()
  })

  it('contradiction acceptée qui devient active : alerte avant écriture (CA-37) ; « Annuler mon changement » n’écrit rien', async () => {
    const u = await ouvrirDepuisLaQuestion()
    await u.click(screen.getByRole('switch', { name: /Inclure mon fil vert/ }))
    await u.click(screen.getByRole('button', { name: 'J’ai la réponse de l’IA → étape 2' }))
    await u.click(await screen.findByLabelText('Réponse de l’IA'))
    await u.paste('### CONTRADICTIONS\n- F1 | Elles ne peuvent pas être vraies ensemble.')
    await u.click(screen.getByRole('button', { name: 'Analyser' }))
    const li = await screen.findByText('Contradiction avec ton fil vert').then((e) => e.closest('li') as HTMLElement)
    attendreEtiquette(li, 'Contradiction avec ton fil vert', 'contradiction')
    const c = within(li)
    // Carte à deux côtés (F6, CA-113) : « Alpha » contredit « Gamma », avec le « Pourquoi, selon l'IA ».
    expect(c.getByText('« Alpha »', { exact: false })).toBeInTheDocument()
    expect(c.getByText('« Gamma »', { exact: false })).toBeInTheDocument()
    expect(c.getByText(/Elles ne peuvent pas être vraies ensemble\./).textContent).toMatch(/^Pourquoi, selon l'IA\s:\sElles/)
    await u.click(c.getByRole('button', { name: 'Marquer contredit' }))
    await u.click(screen.getByRole('button', { name: 'Terminer (1 acceptée)' }))
    const alerte = within(await screen.findByRole('alertdialog', { name: 'Contradiction dans ton fil vert' }))
    expect(await db.contradictions.count()).toBe(0)
    await u.click(alerte.getByRole('button', { name: 'Annuler mon changement' }))
    expect(await db.contradictions.count()).toBe(0)
    expect(screen.getByRole('heading', { level: 1, name: 'Trier les propositions' })).toBeInTheDocument()
    expect(await session()).toBeDefined()
    // « Garder les deux » : le lien est écrit, via Approfondir.
    await u.click(screen.getByRole('button', { name: 'Terminer (1 acceptée)' }))
    await u.click(within(await screen.findByRole('alertdialog', { name: 'Contradiction dans ton fil vert' })).getByRole('button', { name: /Garder les deux/ }))
    await screen.findByRole('heading', { level: 1, name: VIE })
    expect(await db.contradictions.get('a~c')).toMatchObject({ via: 'approfondir', note: 'Elles ne peuvent pas être vraies ensemble.' })
    expect(await session()).toBeUndefined()
  })
})

describe('« Tout accepter » par type (retour #4, CA-85)', () => {
  const REPONSE_LOT = `### QUESTIONS
- Q un ?
- Q deux ?
- Q trois ?
### RÉPONSES
- Delta
### OBJECTIONS
- Obj un.
- Obj deux.
### SCIENCE
- 1 | Débattu | x
- 2 | Établi | y`

  async function aLEtape3Lot(texte = REPONSE_LOT) {
    const u = await ouvrirDepuisLaQuestion()
    await u.click(screen.getByRole('button', { name: 'J’ai la réponse de l’IA → étape 2' }))
    await u.click(await screen.findByLabelText('Réponse de l’IA'))
    await u.paste(texte)
    await u.click(screen.getByRole('button', { name: 'Analyser' }))
    await screen.findByRole('heading', { level: 1, name: 'Trier les propositions' })
    return u
  }
  const carte = (texte: string | RegExp) => screen.getByText(texte).closest('li') as HTMLElement

  it('un bouton par type question / objection s’il reste ≥ 2 cartes ; ni pour 1 seule réponse, ni pour la science', async () => {
    await aLEtape3Lot()
    expect(screen.getByRole('button', { name: 'Tout accepter (3 questions)' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Tout accepter (2 objections)' })).toBeInTheDocument()
    const lots = screen.getAllByRole('button', { name: /^Tout accepter/ })
    expect(lots).toHaveLength(2) // pas pour l'unique autre réponse, jamais pour la science (2 cartes)
    // En tête de son groupe, avant la première carte du type ; le compteur « k sur N » ne compte que les cartes.
    const items = [...document.querySelectorAll('.liste-props > li')]
    expect(items[0]).toContainElement(lots[0])
    expect(within(carte('« Q un ? »')).getByText('1 sur 8')).toBeInTheDocument()
    expect(within(carte('« Obj un. »')).getByText('5 sur 8')).toBeInTheDocument()
  })

  it('accepte les cartes non traitées du type (pas la rejetée), persiste, annonce, focus sur « Annuler » ; annulable carte par carte ; Terminer écrit via Approfondir', async () => {
    const u = await aLEtape3Lot()
    await u.click(within(carte('« Q deux ? »')).getByRole('button', { name: 'Rejeter' }))
    await u.click(screen.getByRole('button', { name: 'Tout accepter (2 questions)' }))

    expect(screen.queryByRole('button', { name: /Tout accepter \(.* questions?\)/ })).not.toBeInTheDocument()
    expect(screen.getByText('8 propositions · 2 acceptées')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Annuler la décision : rejetée, Q deux/ })).toBeInTheDocument()
    const premier = screen.getByRole('button', { name: /Annuler la décision : acceptée, Q un/ })
    await waitFor(() => expect(premier).toHaveFocus())
    expect(screen.getByRole('status')).toHaveTextContent('2 questions acceptées. Annulable carte par carte.')
    // Les objections, la réponse et la science n'ont pas bougé.
    expect(within(carte('« Obj un. »')).getByRole('button', { name: 'Accepter' })).toBeInTheDocument()
    expect(within(carte('« Delta »')).getByRole('button', { name: 'Accepter' })).toBeInTheDocument()
    // Persisté comme une décision individuelle (CA-42).
    await waitFor(async () =>
      expect(Object.fromEntries((await session())!.propositions.filter((p) => p.type === 'question').map((p) => [p.texte, p.decision]))).toEqual({
        'Q un ?': 'acceptee',
        'Q deux ?': 'rejetee',
        'Q trois ?': 'acceptee',
      }),
    )
    // Annuler une seule carte du lot : elle redevient non traitée, l'autre reste acceptée (1 restante : pas de bouton).
    await u.click(premier)
    expect(within(carte('« Q un ? »')).getByRole('button', { name: 'Accepter' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Annuler la décision : acceptée, Q trois/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Tout accepter \(1 question\)/ })).not.toBeInTheDocument()

    await u.click(screen.getByRole('button', { name: 'Tout accepter (2 objections)' }))
    await u.click(screen.getByRole('button', { name: 'Terminer (3 acceptées)' }))
    await u.click(within(screen.getByRole('alertdialog', { name: 'Terminer ?' })).getByRole('button', { name: 'Terminer quand même' }))
    expect(await screen.findByRole('heading', { level: 1, name: VIE })).toBeInTheDocument()
    const textes = (await db.questions.toArray()).map((q) => q.texte)
    expect(textes).toContain('Q trois ?')
    expect(textes).not.toContain('Q un ?')
    expect(textes).not.toContain('Q deux ?')
    expect(textes.filter((t) => t.startsWith('Que répondre à'))).toHaveLength(2)
    const q3 = (await db.questions.toArray()).find((q) => q.texte === 'Q trois ?')!
    expect(await db.rattachements.get(`a>${q3.id}`)).toMatchObject({ via: 'approfondir' })
    expect(await db.evaluationsScience.count()).toBe(0)
  })

  it('les cartes « existe déjà » ne sont ni comptées ni acceptées en lot', async () => {
    await aLEtape3Lot('### RÉPONSES\n- Bêta\n- Epsilon\n- Zêta')
    expect(within(carte('« Bêta »')).getByText('existe déjà')).toBeInTheDocument()
    const u = userEvent.setup()
    await u.click(screen.getByRole('button', { name: 'Tout accepter (2 autres réponses)' }))
    expect(within(carte('« Bêta »')).getByRole('button', { name: 'Accepter' })).toBeInTheDocument()
    expect(screen.getByText('3 propositions · 2 acceptées')).toBeInTheDocument()
  })
})

describe('session persistée (CA-42)', () => {
  it('au démarrage, une session en cours ramène à son étape avec « Reprendre / Abandonner »', async () => {
    const s: SessionApprofondir = { ...nouvelleSession({ type: 'question', id: 'seed-vie' }, J(10)), etape: 2, texteColle: '### QUESTIONS\n- Gardée ?' }
    const u = await demarrer('#/', s)
    const d = within(await screen.findByRole('alertdialog', { name: 'Reprendre ton approfondissement ?' }))
    expect(d.getByText(`Sur « ${VIE} », étape 2 sur 3.`)).toBeInTheDocument()
    await u.click(d.getByRole('button', { name: 'Reprendre' }))
    expect(screen.getByRole('heading', { level: 1, name: 'Colle la réponse de l’IA' })).toBeInTheDocument()
    expect(screen.getByLabelText('Réponse de l’IA')).toHaveValue('### QUESTIONS\n- Gardée ?')
  })

  it('« Abandonner » supprime la session et revient à l’écran précédent', async () => {
    const s = { ...nouvelleSession({ type: 'question', id: 'seed-vie' }, J(10)), etape: 3 as const }
    const u = await demarrer('#/', s)
    const d = within(await screen.findByRole('alertdialog', { name: 'Reprendre ton approfondissement ?' }))
    await u.click(d.getByRole('button', { name: 'Abandonner' }))
    await waitFor(async () => expect(await session()).toBeUndefined())
    expect(await screen.findByRole('navigation', { name: 'Navigation principale' })).toBeInTheDocument()
  })

  it('cible qui n’existe plus (après « Tout remplacer » par exemple) : message et « Abandonner »', async () => {
    const s = nouvelleSession({ type: 'reponse', id: 'disparue' }, J(10))
    const u = await demarrer('#/', s)
    expect(await screen.findByRole('heading', { level: 1, name: 'Cet approfondissement n’a plus d’objet' })).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Abandonner' }))
    await waitFor(async () => expect(await session()).toBeUndefined())
  })

  it('retour à l’étape 1 sans rien collé : la session est abandonnée sans question', async () => {
    const u = await ouvrirDepuisLaQuestion()
    await u.click(screen.getByRole('button', { name: /^Retour : / }))
    expect(await screen.findByRole('heading', { level: 1, name: VIE })).toBeInTheDocument()
    await waitFor(async () => expect(await session()).toBeUndefined())
  })

  it('une session sur une autre cible n’est jamais remplacée sans le demander', async () => {
    const u = await demarrer('#/q/seed-vie')
    await screen.findByRole('heading', { level: 1, name: VIE })
    // Session ouverte ailleurs (autre onglet) après le démarrage.
    await repriseVerifiee()
    await db.sessions.put({ ...nouvelleSession({ type: 'question', id: 'seed-machine' }, J(10)), etape: 2, texteColle: 'texte' })
    await u.click(screen.getByRole('button', { name: 'Approfondir' }))
    const d = within(await screen.findByRole('alertdialog', { name: 'Un approfondissement est en cours' }))
    expect(d.getByText(/Sur « L.être humain n.est-il qu.une machine biologique \? », étape 2 sur 3/)).toBeInTheDocument()
    await u.click(d.getByRole('button', { name: 'Annuler' }))
    expect((await session())?.cible).toEqual({ type: 'question', id: 'seed-machine' })
    await u.click(screen.getByRole('button', { name: 'Approfondir' }))
    await u.click(within(await screen.findByRole('alertdialog', { name: 'Un approfondissement est en cours' })).getByRole('button', { name: 'Le remplacer' }))
    await screen.findByRole('heading', { level: 1, name: `« ${VIE} »` })
    expect(await session()).toMatchObject({ cible: { id: 'seed-vie' }, etape: 1, texteColle: '' })
  })

  it('la même cible : la session est reprise telle quelle', async () => {
    const u = await demarrer('#/q/seed-vie')
    await screen.findByRole('heading', { level: 1, name: VIE })
    await repriseVerifiee()
    await db.sessions.put({ ...nouvelleSession({ type: 'question', id: 'seed-vie' }, J(10)), etape: 2, texteColle: 'déjà là' })
    await u.click(screen.getByRole('button', { name: 'Approfondir' }))
    expect(await screen.findByLabelText('Réponse de l’IA')).toHaveValue('déjà là')
  })
})
