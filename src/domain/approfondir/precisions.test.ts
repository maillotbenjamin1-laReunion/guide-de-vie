/**
 * F5 P2 « Versions plus précises » : prompt (CA-91), parseur (CA-92), propositions et doublons (CA-93), écritures
 * (placement juste après, tous les endroits, tags, situation, `preciseDe`, remplacement en dernier, CA-95, CA-96),
 * en-tête du groupe (DP7, CA-94), historique (CA-97). Textes de test inventés (jamais de vraie donnée).
 */
import { describe, expect, it } from 'vitest'
import { RACINE, type Proposition } from '../../db/types'
import { ajouterReponse, ajouterTag, ecarterReponse, type Contexte } from '../actions'
import { parents, sousQuestions } from '../arbre'
import { etatReponse } from '../classement'
import { appliquer, construireEtat, type Etat } from '../etat'
import { historiqueQuestion } from '../historique'
import { indexDe } from '../index'
import { grandesQuestions } from '../questions'
import { donneesDepuisEtat } from '../sauvegarde'
import { tagsDeLaQuestion } from '../tags'
import { graphe, J } from '../../test/graphe'
import { lire, titreSection } from './analyse'
import { destination, ecrituresPrecisions, endroitsDe, etatCaseDepart, peutRemplacer, texteCaseDepart } from './precisions'
import { construirePrompt, contexteApprofondir, OPTIONS_PAR_DEFAUT, optionsEffectives, type Options } from './prompt'
import { analyser, ecrituresPropositions, empechement, ORDRE_TYPES, remplacementPrevu } from './propositions'
import { nouvelleSession } from './session'

const DEPART = 'Faut-il pardonner ?'

function horloge(debut = '2026-12-20T10:00:00.000Z'): Contexte {
  let n = 0
  let t = Date.parse(debut)
  return { maintenant: () => new Date(t++).toISOString(), nouvelId: () => `n${++n}` }
}

/**
 * Grandes questions a, pardon, b ; a → ra1 → [x, pardon, y] (pardon est un pont : 2 endroits) ; b → rb1.
 * `pardon` n'a aucune réponse. Options : situation, tags.
 */
function etatPardon({ situation = false, tags = [] as string[], pont = true } = {}): Etat {
  let e = graphe({
    racines: ['a', 'pardon', 'b'],
    reponses: { a: ['ra1'], b: ['rb1'] },
    sous: { ra1: pont ? ['x', 'pardon', 'y'] : ['x', 'y'] },
  })
  const d = donneesDepuisEtat(e)
  d.questions = d.questions.map((q) =>
    q.id === 'pardon' ? { ...q, texte: DEPART, ...(situation ? { contexte: 'Un ami, une dispute ancienne (inventé).', contexteLe: J(3) } : {}) } : q,
  )
  e = construireEtat(d)
  const h = horloge('2026-12-05T10:00:00.000Z')
  for (const nom of tags) e = appliquer(ajouterTag(e, 'pardon', { nom }, h), e)
  return e
}

const precision = (id: string, texte: string, decision: Proposition['decision'] = 'acceptee'): Proposition => ({
  id,
  type: 'precision',
  texte,
  decision,
  modifiee: false,
})

const ordreSous = (e: Etat, parent: string): string[] =>
  parent === RACINE ? grandesQuestions(e).map((g) => g.question.texte) : sousQuestions(e, parent).map((s) => s.question.texte)

/* ---------- Prompt (CA-91) ---------- */

describe('prompt : option « versions plus précises » (CA-91)', () => {
  const avec = (o: Partial<Options>): Options => ({ ...OPTIONS_PAR_DEFAUT, questions: false, reponses: false, objections: false, contradictions: false, science: false, ...o })

  it('cochée : demande, consigne et section ### PRÉCISIONS avec une ligne d’exemple ; jamais un titre « QUESTIONS … »', () => {
    const e = etatPardon()
    const ctx = contexteApprofondir(e, { type: 'question', id: 'pardon' })!
    const p = construirePrompt(ctx, avec({ precisions: true }), false)
    expect(p).toContain('- 3 à 5 versions plus précises de ma question')
    expect(p).toMatch(/mots concrets \(qui, quoi, dans quelle situation\), une seule idée par question/)
    expect(p).toContain('### PRÉCISIONS\n- une version plus précise de ma question')
    expect(p).not.toMatch(/^### QUESTIONS/m)
    expect(p).not.toContain('Appuie-toi sur ma situation')
    // Les titres du texte copié sont relus comme la bonne section.
    expect(titreSection('### PRÉCISIONS')).toBe('precision')
  })

  it('décochée (défaut d’« Approfondir ») : rien sur les versions plus précises', () => {
    const e = etatPardon()
    const ctx = contexteApprofondir(e, { type: 'question', id: 'pardon' })!
    const p = construirePrompt(ctx, OPTIONS_PAR_DEFAUT, false)
    expect(p).not.toContain('PRÉCISIONS')
    expect(p).not.toContain('versions plus précises')
  })

  it('avec ma situation incluse : la consigne demande de s’appuyer dessus ; exclue : non', () => {
    const e = etatPardon({ situation: true })
    const ctx = contexteApprofondir(e, { type: 'question', id: 'pardon' })!
    expect(construirePrompt(ctx, avec({ precisions: true }), false, true)).toContain('Appuie-toi sur ma situation.')
    expect(construirePrompt(ctx, avec({ precisions: true }), false, false)).not.toContain('Appuie-toi sur ma situation.')
  })

  it('sur une réponse : forcée à non, sans message d’indisponibilité (I7)', () => {
    const e = etatPardon()
    const ctx = contexteApprofondir(e, { type: 'reponse', id: 'ra1' })!
    expect(optionsEffectives(ctx, avec({ precisions: true, questions: true }), false).precisions).toBe(false)
    expect(construirePrompt(ctx, avec({ precisions: true, questions: true }), false)).not.toContain('PRÉCISIONS')
  })

  it('session en mode Préciser : seule l’option cochée, mode gardé (I5)', () => {
    const s = nouvelleSession({ type: 'question', id: 'pardon' }, J(5), 'preciser')
    expect(s.mode).toBe('preciser')
    expect(s.options).toEqual({ questions: false, reponses: false, objections: false, contradictions: false, science: false, precisions: true })
  })

  it('aller-retour : la ligne d’exemple recopiée est ignorée', () => {
    const e = etatPardon()
    const ctx = contexteApprofondir(e, { type: 'question', id: 'pardon' })!
    const a = analyser(construirePrompt(ctx, avec({ precisions: true }), false), ctx, e)
    expect(a.propositions).toEqual([])
  })
})

/* ---------- Parseur (CA-92) ---------- */

describe('parseur : section des versions plus précises (CA-92)', () => {
  it.each([
    '### PRÉCISIONS',
    '### PRECISIONS',
    'Précisions',
    'precisions',
    '**Précisions :**',
    '## Précisions :',
    'Versions plus précises',
    '**Versions plus précises**',
    'VERSIONS PLUS PRÉCISES :',
  ])('« %s » est reconnu', (titre) => {
    expect(titreSection(titre)).toBe('precision')
  })

  it.each(['### QUESTIONS', 'Questions', '**Questions :**', 'Questions précises', 'Autres questions'])('« %s » reste QUESTIONS', (titre) => {
    expect(titreSection(titre)).toBe('question')
  })

  it('une ligne qui finit par « ? » n’est jamais un titre, même si elle commence par un mot de section', () => {
    expect(titreSection('Précisions sur le pardon ?')).toBeNull()
    expect(titreSection('Questions à se poser ?')).toBeNull()
    expect(titreSection('Versions plus précises ?')).toBeNull()
  })

  it('PRÉCISIONS puis QUESTIONS : deux sections distinctes, rien de mélangé', () => {
    const l = lire('### PRÉCISIONS\n- Faut-il pardonner à un ami ?\n### QUESTIONS\n- Que veut dire pardonner ?')
    expect(l.sections).toEqual(['precision', 'question'])
    expect(l.elements.map((x) => [x.section, x.champs[0]])).toEqual([
      ['precision', 'Faut-il pardonner à un ami ?'],
      ['question', 'Que veut dire pardonner ?'],
    ])
  })
})

/* Réponses « réelles » imaginées (formats de claude.ai et ChatGPT). De vraies réponses collées par B restent à ajouter. */

const CLAUDE_BLOC = `\`\`\`
### PRÉCISIONS
- Faut-il pardonner à un ami proche qui m'a trahi il y a longtemps ?
- Pardonner veut-il dire oublier ce qu'on m'a fait ?
- Puis-je pardonner sans reprendre contact ?
- Faut-il attendre des excuses pour pardonner ?
\`\`\``

const CHATGPT_MARKDOWN = `Voici quelques versions plus précises de ta question :

**Précisions :**

1. **Faut-il pardonner à un ami proche qui m'a trahi il y a longtemps ?**
2. **Pardonner veut-il dire oublier ce qu'on m'a fait ?**
3. **Puis-je pardonner sans reprendre contact ?**

J'espère que cela t'aide à y voir plus clair !`

const A_LA_MAIN_SANS_PUCES = `Precisions
Faut-il pardonner à un ami proche qui m'a trahi il y a longtemps ?
« Pardonner veut-il dire oublier ce qu'on m'a fait ? »
Puis-je pardonner sans reprendre contact ?
N'hésite pas si tu veux d'autres pistes.`

const AVEC_QUESTIONS = `### PRÉCISIONS
- Faut-il pardonner à un ami proche qui m'a trahi il y a longtemps ?
- une version plus précise de ma question
### QUESTIONS
- Qu'est-ce que je perds à ne pas pardonner ?`

describe('analyser : versions plus précises (formats claude.ai / ChatGPT imaginés)', () => {
  const analyse = (texte: string, e = etatPardon()) => analyser(texte, contexteApprofondir(e, { type: 'question', id: 'pardon' })!, e)

  it('claude.ai, bloc de code copié par le bouton : 4 versions, en premier', () => {
    const a = analyse(CLAUDE_BLOC)
    expect(a.propositions.map((p) => p.type)).toEqual(['precision', 'precision', 'precision', 'precision'])
    expect(a.propositions[0].texte).toBe("Faut-il pardonner à un ami proche qui m'a trahi il y a longtemps ?")
    expect(a.ignorees).toBe(0)
  })

  it('ChatGPT : titre en gras avec deux-points, puces numérotées en gras, phrases avant et après ignorées', () => {
    const a = analyse(CHATGPT_MARKDOWN)
    expect(a.propositions.map((p) => p.texte)).toEqual([
      "Faut-il pardonner à un ami proche qui m'a trahi il y a longtemps ?",
      "Pardonner veut-il dire oublier ce qu'on m'a fait ?",
      'Puis-je pardonner sans reprendre contact ?',
    ])
  })

  it('texte affiché copié à la main : sans ###, sans accent, sans puces, guillemets retirés, politesse ignorée', () => {
    const a = analyse(A_LA_MAIN_SANS_PUCES)
    expect(a.propositions.map((p) => p.texte)).toEqual([
      "Faut-il pardonner à un ami proche qui m'a trahi il y a longtemps ?",
      "Pardonner veut-il dire oublier ce qu'on m'a fait ?",
      'Puis-je pardonner sans reprendre contact ?',
    ])
  })

  it('avec une section QUESTIONS : chacune à sa place, ligne d’exemple ignorée, versions d’abord', () => {
    const a = analyse(AVEC_QUESTIONS)
    expect(a.propositions.map((p) => `${p.type} ${p.texte}`)).toEqual([
      "precision Faut-il pardonner à un ami proche qui m'a trahi il y a longtemps ?",
      "question Qu'est-ce que je perds à ne pas pardonner ?",
    ])
    expect(a.ignorees).toBe(1)
    expect(ORDRE_TYPES[0]).toBe('precision')
  })

  it('doublons : la question de départ, une question existante, une répétition, et une question ouverte au même texte', () => {
    const a = analyse(`### PRÉCISIONS
- Faut-il pardonner ?
- Question x ?
- Puis-je pardonner sans reprendre contact ?
- puis-je PARDONNER sans reprendre contact ?
### QUESTIONS
- Puis-je pardonner sans reprendre contact ?`)
    expect(a.propositions.map((p) => !!p.existeDeja)).toEqual([true, true, false, true, true])
  })

  it('sur une réponse : une section PRÉCISIONS n’est pas lue (préciser depuis une réponse : hors périmètre)', () => {
    const e = etatPardon()
    const a = analyser(CLAUDE_BLOC, contexteApprofondir(e, { type: 'reponse', id: 'ra1' })!, e)
    expect(a.propositions).toEqual([])
    expect(a.ignorees).toBe(4)
  })
})

/* ---------- Écritures (CA-95) ---------- */

describe('ecrituresPrecisions : placement, tags, situation, trace (CA-95)', () => {
  it('à chacun des endroits, juste après la question de départ, dans l’ordre des cartes ; frères renumérotés', () => {
    const e = etatPardon()
    const w = ecrituresPrecisions(e, 'pardon', ['V1 ?', 'V2 ?'], horloge())
    const apres = appliquer(w, e)
    expect(ordreSous(apres, RACINE)).toEqual(['Question a ?', DEPART, 'V1 ?', 'V2 ?', 'Question b ?'])
    expect(ordreSous(apres, 'ra1')).toEqual(['Question x ?', DEPART, 'V1 ?', 'V2 ?', 'Question y ?'])
    // Seuls les rattachements dont l'ordre change sont réécrits (b et y).
    const reecrits = w.filter((x) => x.table === 'rattachements' && e.rattachements.has(x.fiche.id)).map((x) => x.fiche.id)
    expect(reecrits.sort()).toEqual(['ra1>y', 'racine>b'])
    // Rangements « via Approfondir » (historique de l'endroit).
    const nouveaux = w.filter((x) => x.table === 'rattachements' && !e.rattachements.has(x.fiche.id))
    expect(nouveaux).toHaveLength(4)
    expect(nouveaux.every((x) => x.table === 'rattachements' && x.fiche.via === 'approfondir')).toBe(true)
  })

  it('question de départ rangée nulle part : en bas des grandes questions', () => {
    const e0 = etatPardon({ pont: false })
    const d = donneesDepuisEtat(e0)
    d.rattachements = d.rattachements.map((r) => (r.questionId === 'pardon' ? { ...r, supprimeLe: J(4) } : r))
    const e = construireEtat(d)
    expect(endroitsDe(e, 'pardon')).toEqual([])
    const apres = appliquer(ecrituresPrecisions(e, 'pardon', ['V1 ?'], horloge()), e)
    expect(ordreSous(apres, RACINE)).toEqual(['Question a ?', 'Question b ?', 'V1 ?'])
  })

  it('nouvelles questions : « Pas encore répondue », tous les tags effectifs, situation recopiée, `preciseDe`', () => {
    const e = etatPardon({ situation: true, tags: ['Santé', 'Couple'] })
    const apres = appliquer(ecrituresPrecisions(e, 'pardon', ['  V1 ?  '], horloge()), e)
    const v = [...apres.questions.values()].find((q) => q.texte === 'V1 ?')!
    expect(v.preciseDe).toBe('pardon')
    expect(v.contexte).toBe('Un ami, une dispute ancienne (inventé).')
    expect(v.contexteLe).toBe(v.creeLe)
    expect(etatReponse(apres, v.id)).toBe('pas_repondue')
    expect(tagsDeLaQuestion(apres, v.id).map((t) => t.nom)).toEqual(['Couple', 'Santé'])
    expect(parents(apres, v.id)).toHaveLength(2)
    // Le départ est inchangé.
    expect(apres.questions.get('pardon')).toEqual(e.questions.get('pardon'))
  })

  it('sans situation sur la question de départ : pas de champ `contexte` ; textes vides ignorés', () => {
    const e = etatPardon()
    const w = ecrituresPrecisions(e, 'pardon', ['V1 ?', '   '], horloge())
    const qs = w.filter((x) => x.table === 'questions')
    expect(qs).toHaveLength(1)
    expect(qs[0].fiche).not.toHaveProperty('contexte')
  })

  it('question de départ supprimée : erreur affichable, rien d’écrit', () => {
    const d = donneesDepuisEtat(etatPardon())
    d.questions = d.questions.map((q) => (q.id === 'pardon' ? { ...q, supprimeLe: J(4) } : q))
    expect(() => ecrituresPrecisions(construireEtat(d), 'pardon', ['V1 ?'], horloge())).toThrow('La question de départ n’existe plus.')
  })
})

describe('ecrituresPropositions avec des versions plus précises (CA-95, CA-96)', () => {
  it('départ gardée (par défaut) : versions créées, départ intacte', () => {
    const e = etatPardon()
    const app = ecrituresPropositions(e, 'pardon', [precision('p1', 'V1 ?'), precision('p2', 'V2 ?', 'rejetee'), precision('p3', 'V3 ?')], horloge())
    expect(app).toMatchObject({ appliquees: 2, precisions: 2, departRemplace: false, departAReponses: false, ignorees: [] })
    const apres = appliquer(app.ecritures, e)
    expect(ordreSous(apres, RACINE)).toEqual(['Question a ?', DEPART, 'V1 ?', 'V3 ?', 'Question b ?'])
  })

  it('case décochée, sans réponse : départ supprimée logiquement EN DERNIER, les versions prennent sa place partout', () => {
    const e = etatPardon({ situation: true })
    const app = ecrituresPropositions(e, 'pardon', [precision('p1', 'V1 ?'), precision('p2', 'V2 ?')], horloge(), { garderDepart: false })
    expect(app.departRemplace).toBe(true)
    const derniere = app.ecritures[app.ecritures.length - 1]
    expect(derniere.table === 'questions' && derniere.fiche.id === 'pardon' && !!derniere.fiche.supprimeLe).toBe(true)
    const apres = appliquer(app.ecritures, e)
    expect(apres.questions.get('pardon')?.supprimeLe).toBeTruthy() // toujours en base
    expect(ordreSous(apres, RACINE)).toEqual(['Question a ?', 'V1 ?', 'V2 ?', 'Question b ?'])
    expect(ordreSous(apres, 'ra1')).toEqual(['Question x ?', 'V1 ?', 'V2 ?', 'Question y ?'])
    // Historique des nouvelles : le texte de départ reste lisible, marqué supprimé.
    const v1 = [...apres.questions.values()].find((q) => q.texte === 'V1 ?')!
    expect(historiqueQuestion(apres, v1.id)).toContainEqual({ type: 'creeeEnPrecisant', date: v1.creeLe, depart: { id: 'pardon', texte: DEPART, supprimee: true } })
  })

  it('case décochée mais une autre réponse acceptée dans la session : départ gardée (état simulé)', () => {
    const e = etatPardon()
    const reponse: Proposition = { id: 'p9', type: 'reponse', texte: 'Oui, pour soi.', decision: 'acceptee', modifiee: false }
    const ps = [precision('p1', 'V1 ?'), reponse]
    const app = ecrituresPropositions(e, 'pardon', ps, horloge(), { garderDepart: false })
    expect(app).toMatchObject({ departRemplace: false, departAReponses: true, precisions: 1, appliquees: 2 })
    expect(remplacementPrevu(e, 'pardon', ps, false)).toBe(false)
    expect(remplacementPrevu(e, 'pardon', [precision('p1', 'V1 ?')], false)).toBe(true)
  })

  it('départ avec une réponse écartée : jamais remplacée (« elle a des réponses »)', () => {
    let e = etatPardon()
    const h = horloge('2026-12-06T10:00:00.000Z')
    e = appliquer(ajouterReponse(e, 'pardon', { texte: 'Peut-être', pourquoi: '', enN1: false }, h), e)
    const rid = [...e.reponses.values()].find((r) => r.questionId === 'pardon')!.id
    e = appliquer(ecarterReponse(e, rid, h), e)
    expect(peutRemplacer(e, 'pardon')).toBe(false)
    const app = ecrituresPropositions(e, 'pardon', [precision('p1', 'V1 ?')], horloge(), { garderDepart: false })
    expect(app.departRemplace).toBe(false)
    expect(app.departAReponses).toBe(true)
  })

  it('aucune version acceptée : la question de départ n’est jamais supprimée, quelle que soit la case', () => {
    const e = etatPardon()
    const app = ecrituresPropositions(e, 'pardon', [precision('p1', 'V1 ?', 'rejetee'), precision('p2', 'V2 ?', null)], horloge(), { garderDepart: false })
    expect(app.ecritures).toEqual([])
    expect(app.departRemplace).toBe(false)
    expect(remplacementPrevu(e, 'pardon', [precision('p1', 'V1 ?', 'rejetee')], false)).toBe(false)
  })

  it('case cochée : aucune confirmation de remplacement', () => {
    expect(remplacementPrevu(etatPardon(), 'pardon', [precision('p1', 'V1 ?')], true)).toBe(false)
  })

  it('départ supprimée entre-temps : empêchement sur la carte, versions ignorées avec la raison', () => {
    const d = donneesDepuisEtat(etatPardon())
    d.questions = d.questions.map((q) => (q.id === 'pardon' ? { ...q, supprimeLe: J(4) } : q))
    const e = construireEtat(d)
    expect(empechement(precision('p1', 'V1 ?'), e, 'pardon')).toBe('La question de départ n’existe plus.')
    expect(empechement(precision('p1', 'V1 ?'), etatPardon(), 'pardon')).toBeUndefined()
    const app = ecrituresPropositions(e, 'pardon', [precision('p1', 'V1 ?')], horloge(), { garderDepart: false })
    expect(app.ignorees).toEqual([{ id: 'p1', raison: 'La question de départ n’existe plus.' }])
    expect(app.ecritures).toEqual([])
  })
})

/* ---------- En-tête du groupe (DP7, CA-93, CA-94) ---------- */

describe('en-tête du groupe « Versions plus précises » (DP7)', () => {
  it('un endroit, grandes questions, sans tags ni situation : la phrase s’arrête après l’endroit', () => {
    expect(destination(etatPardon({ pont: false }), 'pardon')).toEqual({
      phrase: 'Chacune acceptée deviendra une question, rangée juste après « Faut-il pardonner ? » dans tes grandes questions.',
    })
  })

  it('un endroit sous une réponse, avec tags et situation', () => {
    const d = donneesDepuisEtat(etatPardon({ situation: true, tags: ['Santé', 'Couple'] }))
    d.rattachements = d.rattachements.map((r) => (r.id === 'racine>pardon' ? { ...r, supprimeLe: J(4) } : r))
    expect(destination(construireEtat(d), 'pardon')!.phrase).toBe(
      'Chacune acceptée deviendra une question, rangée juste après « Faut-il pardonner ? », sous « Réponse ra1 », avec ses tags (Couple, Santé) et ta situation.',
    )
  })

  it('plusieurs endroits : liste, puis « Avec ta situation. »', () => {
    expect(destination(etatPardon({ situation: true }), 'pardon')).toEqual({
      phrase: 'Chacune acceptée deviendra une question, rangée juste après « Faut-il pardonner ? » à ses 2 endroits :',
      endroits: ['dans tes grandes questions', 'sous « Réponse ra1 »'],
      suite: 'Avec ta situation.',
    })
  })

  it('aucun endroit : en bas des grandes questions ; départ supprimée : null', () => {
    const d = donneesDepuisEtat(etatPardon({ pont: false, tags: ['Santé'] }))
    d.rattachements = d.rattachements.map((r) => (r.questionId === 'pardon' ? { ...r, supprimeLe: J(4) } : r))
    expect(destination(construireEtat(d), 'pardon')!.phrase).toBe(
      'Chacune acceptée deviendra une question, rangée en bas de tes grandes questions, avec ses tags (Santé).',
    )
    d.questions = d.questions.map((q) => (q.id === 'pardon' ? { ...q, supprimeLe: J(4) } : q))
    expect(destination(construireEtat(d), 'pardon')).toBeNull()
  })

  it('textes coupés à 60 caractères', () => {
    const d = donneesDepuisEtat(etatPardon({ pont: false }))
    d.questions = d.questions.map((q) => (q.id === 'pardon' ? { ...q, texte: 'Faut-il '.repeat(20) + '?' } : q))
    const phrase = destination(construireEtat(d), 'pardon')!.phrase
    expect(phrase).toMatch(/« (Faut-il ){7}Fau… »/)
  })

  it('case, ou phrase qui la remplace (CA-94) ; aides qui suivent l’état', () => {
    const e = etatPardon()
    expect(etatCaseDepart(e, 'pardon', [precision('p1', 'V ?')])).toBe('case')
    const rep: Proposition = { id: 'r', type: 'reponse', texte: 'R', decision: 'acceptee', modifiee: false }
    expect(etatCaseDepart(e, 'pardon', [rep])).toBe('recevra')
    expect(etatCaseDepart(e, 'pardon', [{ ...rep, decision: 'rejetee' }])).toBe('case')
    const avecRep = appliquer(ajouterReponse(e, 'pardon', { texte: 'Oui', pourquoi: '', enN1: true }, horloge()), e)
    expect(etatCaseDepart(avecRep, 'pardon', [rep])).toBe('aReponses')
    expect(texteCaseDepart('case', true, DEPART)).toBe('« Faut-il pardonner ? » reste, à côté des versions acceptées.')
    expect(texteCaseDepart('case', false, DEPART)).toBe(
      '« Faut-il pardonner ? » sera remplacée par les versions que tu acceptes (si tu en acceptes au moins une).',
    )
    expect(texteCaseDepart('aReponses', true, DEPART)).toBe('« Faut-il pardonner ? » a des réponses : elle reste. Tu pourras la supprimer toi-même.')
    expect(texteCaseDepart('recevra', true, DEPART)).toBe('« Faut-il pardonner ? » recevra la réponse acceptée plus bas : elle reste.')
  })
})

/* ---------- Historique (CA-97) ---------- */

describe('historique : « Créée en précisant » / « Précisée en » (CA-97)', () => {
  it('versions et départ gardée ; une version supprimée depuis est marquée', () => {
    const e = etatPardon()
    const apres = appliquer(ecrituresPrecisions(e, 'pardon', ['V1 ?', 'V2 ?'], horloge()), e)
    const [v1, v2] = indexDe(apres).precisionsDe.get('pardon')!
    expect([v1.texte, v2.texte]).toEqual(['V1 ?', 'V2 ?'])
    const h1 = historiqueQuestion(apres, v1.id)
    expect(h1[h1.length - 1]).toEqual({ type: 'creeeEnPrecisant', date: v1.creeLe, depart: { id: 'pardon', texte: DEPART, supprimee: false } })
    // V2 supprimée ensuite : toujours listée côté départ, « (supprimée) ».
    const d = donneesDepuisEtat(apres)
    d.questions = d.questions.map((q) => (q.id === v2.id ? { ...q, supprimeLe: '2026-12-21T10:00:00.000Z' } : q))
    const h = historiqueQuestion(construireEtat(d), 'pardon').filter((x) => x.type === 'precisee')
    expect(h).toEqual([
      { type: 'precisee', date: v2.creeLe, question: { id: v2.id, texte: 'V2 ?', supprimee: true } },
      { type: 'precisee', date: v1.creeLe, question: { id: v1.id, texte: 'V1 ?', supprimee: false } },
    ])
  })
})
