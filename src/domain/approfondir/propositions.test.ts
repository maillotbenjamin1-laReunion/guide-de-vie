import { describe, expect, it } from 'vitest'
import { RACINE, type Proposition } from '../../db/types'
import type { Contexte } from '../actions'
import { sousQuestions } from '../arbre'
import { classementEffectif } from '../classement'
import { appliquer, type Etat } from '../etat'
import { reponsesFilVert } from '../filVert'
import { historiqueQuestion } from '../historique'
import { idContradiction } from '../ids'
import { texteReponse, versionCourante } from '../reponses'
import { evaluationCourante } from '../science'
import { etatApprofondir } from '../../test/approfondir'
import { construirePrompt, contexteApprofondir, OPTIONS_PAR_DEFAUT, type Cible } from './prompt'
import { construireEtat } from '../etat'
import { donneesDepuisEtat } from '../sauvegarde'
import {
  analyser,
  ecrituresPropositions,
  empechement,
  marquerDoublons,
  CONTRADICTIONS_MAX,
  PROPOSITIONS_MAX,
  pourquoiSource,
  questionObjection,
  SOURCES_MAX,
} from './propositions'

const SUR_MACHINE: Cible = { type: 'question', id: 'machine' }

function analyse(texte: string, cible: Cible = SUR_MACHINE, etat: Etat = etatApprofondir()) {
  const ctx = contexteApprofondir(etat, cible)!
  return analyser(texte, ctx, etat)
}
const resume = (ps: readonly Proposition[]) =>
  ps.map((p) => {
    if (p.type === 'contradiction') return `contradiction ${p.reponseVisee}⟷${p.autreReponse}${p.explication ? ` (${p.explication})` : ''}`
    if (p.type === 'science') return `science ${p.reponseVisee ?? '?'} ${p.niveau ?? `?« ${p.niveauTexte ?? ''} »`}`
    return `${p.type} ${p.texte}${p.source ? ` [${p.source}]` : ''}`
  })

/* Réponses « réelles » imaginées, telles que collées depuis l'iPhone. */

const CLAUDE_BOUTON_COPIER = `### QUESTIONS
- Une machine pourrait-elle avoir une vie intérieure ?
- Si on copiait ton cerveau neurone par neurone, la copie serait-elle toi ?
### RÉPONSES
- Le panpsychisme : la conscience est une propriété de toute matière | Source : Philip Goff, Galileo's Error, 2019
- Le fonctionnalisme : l'esprit est ce que fait le cerveau, pas ce qu'il est | Source : aucune
### OBJECTIONS
- Ne pas savoir expliquer le ressenti ne prouve pas qu'il dépasse la chimie.
### CONTRADICTIONS
- F2 | Ta n°1 ici ne peut pas être testée, or c'est ton critère de vérité.
### SCIENCE
- 1 | Débattu | Aucune théorie de la conscience ne fait consensus. | Sources : Goff, Galileo's Error, 2019 ; Chalmers, The Conscious Mind, 1996
- 2 | Bien soutenu | Les neurosciences relient les fonctions mentales connues à l'activité du cerveau. | Sources : aucune`

const CHATGPT_AVEC_TEXTE_AUTOUR = `Bien sûr ! Voici mes propositions, dans le format demandé :

\`\`\`
### QUESTIONS
* Le ressenti sert-il à quelque chose pour survivre ?
### RÉPONSES
* Le dualisme de Descartes | Source : René Descartes, Méditations métaphysiques, 1641
### OBJECTIONS
* L'expérience subjective pourrait n'être qu'une illusion produite par le cerveau.
### CONTRADICTIONS
* F1 | Si tout est déterminé, la conscience ne peut rien « dépasser ».
### SCIENCE
* n°1 | Hypothèse | Rien de mesurable ne montre une conscience indépendante du cerveau. | Sources : https://plato.stanford.edu/entries/consciousness/
* n°2 | Bien soutenu | Neurosciences cognitives. | Sources : Dehaene, Le Code de la conscience, 2014
\`\`\`

N'hésite pas si tu veux que je développe un point !`

const COPIE_A_LA_MAIN = `Voici mes propositions.

QUESTIONS
Une machine pourrait-elle avoir une vie intérieure ?
RÉPONSES
Il n'y a peut-être pas une seule réponse (Source : Montaigne, Essais, 1580)
OBJECTIONS
Ta réponse repose sur une intuition : quel fait pourrait la contredire ?
SCIENCE
1 | Débattu | La question reste ouverte. | Sources : aucune

J'espère que cela t'aide !`

describe('analyser : réponses réelles imaginées', () => {
  it('claude.ai, copié par le bouton du bloc de code : tout est reconnu', () => {
    const a = analyse(CLAUDE_BOUTON_COPIER)
    expect(resume(a.propositions)).toEqual([
      'question Une machine pourrait-elle avoir une vie intérieure ?',
      'question Si on copiait ton cerveau neurone par neurone, la copie serait-elle toi ?',
      "reponse Le panpsychisme : la conscience est une propriété de toute matière [Philip Goff, Galileo's Error, 2019]",
      "reponse Le fonctionnalisme : l'esprit est ce que fait le cerveau, pas ce qu'il est",
      "objection Ne pas savoir expliquer le ressenti ne prouve pas qu'il dépasse la chimie.",
      "contradiction m1⟷v1 (Ta n°1 ici ne peut pas être testée, or c'est ton critère de vérité.)",
      'science m1 debattu',
      'science m2 soutenu',
    ])
    expect(a.ignorees).toBe(0)
    expect(a.auDela).toBe(0)
    const s = a.propositions.find((p) => p.type === 'science')!
    expect(s.justification).toBe('Aucune théorie de la conscience ne fait consensus.')
    expect(s.sources).toEqual([
      { texte: "Goff, Galileo's Error, 2019", verifiee: false },
      { texte: 'Chalmers, The Conscious Mind, 1996', verifiee: false },
    ])
    expect(a.propositions.filter((p) => p.type === 'question').every((p) => p.reponseVisee === 'm1')).toBe(true)
    expect(a.propositions.every((p) => p.decision === null && !p.modifiee)).toBe(true)
    expect(new Set(a.propositions.map((p) => p.id)).size).toBe(a.propositions.length)
  })

  it('ChatGPT, bloc de code avec phrases avant et après, puces *', () => {
    const a = analyse(CHATGPT_AVEC_TEXTE_AUTOUR)
    expect(resume(a.propositions)).toEqual([
      'question Le ressenti sert-il à quelque chose pour survivre ?',
      'reponse Le dualisme de Descartes [René Descartes, Méditations métaphysiques, 1641]',
      "objection L'expérience subjective pourrait n'être qu'une illusion produite par le cerveau.",
      'contradiction m1⟷l1 (Si tout est déterminé, la conscience ne peut rien « dépasser ».)',
      'science m1 hypothese',
      'science m2 soutenu',
    ])
    expect(a.ignorees).toBe(0)
    const s = a.propositions.find((p) => p.type === 'science')!
    expect(s.sources).toEqual([{ texte: 'https://plato.stanford.edu/entries/consciousness/', url: 'https://plato.stanford.edu/entries/consciousness/', verifiee: false }])
  })

  it('texte affiché copié à la main : sans ###, sans puces, source entre parenthèses, politesse finale ignorée', () => {
    const a = analyse(COPIE_A_LA_MAIN)
    expect(resume(a.propositions)).toEqual([
      'question Une machine pourrait-elle avoir une vie intérieure ?',
      "reponse Il n'y a peut-être pas une seule réponse [Montaigne, Essais, 1580]",
      'objection Ta réponse repose sur une intuition : quel fait pourrait la contredire ?',
      'science m1 debattu',
    ])
    expect(a.ignorees).toBe(1)
  })

  it('accents et majuscules différents dans les titres, puces numérotées', () => {
    const a = analyse('## questions\n1. Une ?\n2) Deux ?\n## reponses possibles\n• Trois | source: X\n## OBJECTION\n- Quatre')
    expect(resume(a.propositions)).toEqual(['question Une ?', 'question Deux ?', 'reponse Trois [X]', 'objection Quatre'])
  })

  it('sections dans le désordre : cartes rangées par type', () => {
    const a = analyse('### SCIENCE\n- 1 | Établi | x\n### QUESTIONS\n- Une ?')
    expect(a.propositions.map((p) => p.type)).toEqual(['question', 'science'])
  })

  it('rien de reconnu : aucune proposition (le texte reste, message clair à l’écran)', () => {
    const a = analyse('Je ne peux pas t’aider avec ça.')
    expect(a.propositions).toEqual([])
    expect(a.promptRecolle).toBe(false)
    expect(a.sectionTrouvee).toBe(false)
  })

  it('« - aucune » dans CONTRADICTIONS : `sectionTrouvee`, sans carte ni ligne ignorée ; titres seuls : rien reconnu (CA-43)', () => {
    for (const t of ['### CONTRADICTIONS\n- aucune', '### CONTRADICTIONS\n- Aucune contradiction\n### QUESTIONS']) {
      const a = analyse(t)
      expect(a.propositions).toEqual([])
      expect(a.ignorees).toBe(0)
      expect(a.sectionTrouvee).toBe(true)
    }
    for (const t of ['### QUESTIONS\n### RÉPONSES\n### OBJECTIONS', '### CONTRADICTIONS\n']) expect(analyse(t).sectionTrouvee).toBe(false)
  })

  it('le texte copié recollé à la place de la réponse est reconnu', () => {
    const etat = etatApprofondir()
    const ctx = contexteApprofondir(etat, SUR_MACHINE)!
    // Le texte copié contient les titres et des lignes d'exemple : ces lignes ne deviennent pas des propositions.
    const { construirePrompt, OPTIONS_PAR_DEFAUT } = awaitPrompt
    const a = analyser(construirePrompt(ctx, OPTIONS_PAR_DEFAUT, true), ctx, etat)
    expect(a.propositions).toEqual([])
    expect(a.promptRecolle).toBe(true)
  })
})

// Import synchrone pour le test ci-dessus.
import * as awaitPrompt from './prompt'

describe('analyser : cas limites', () => {
  it('champs vides : réponse sans texte ignorée ; science sans niveau → la carte demandera', () => {
    const a = analyse('### RÉPONSES\n- | Source : X\n### SCIENCE\n- 1 |  |  | Sources : aucune')
    expect(resume(a.propositions)).toEqual(['science m1 ?«  »'])
    expect(a.ignorees).toBe(1)
  })

  it('injection HTML : gardée telle quelle comme texte brut', () => {
    const a = analyse('### QUESTIONS\n- <img src=x onerror=alert(1)>\n### RÉPONSES\n- <b>gras</b> | Source : <a href="javascript:alert(1)">x</a>')
    expect(a.propositions[0].texte).toBe('<img src=x onerror=alert(1)>')
    expect(a.propositions[1].texte).toBe('<b>gras</b>')
    expect(a.propositions[1].source).toBe('<a href="javascript:alert(1)">x</a>')
  })

  it('sources : seulement des liens http(s), au plus 10, « non vérifiées »', () => {
    const vingt = Array.from({ length: 20 }, (_, i) => `S${i}`).join(' ; ')
    const a = analyse(
      `### SCIENCE\n- 1 | Établi | x | Sources : javascript:alert(1) ; Rapport (https://exemple.org/r.pdf) ; data:text/html,x\n- 2 | Établi | y | Sources : ${vingt}`,
    )
    const [s1, s2] = a.propositions
    expect(s1.sources).toEqual([
      { texte: 'javascript:alert(1)', verifiee: false },
      { texte: 'Rapport', url: 'https://exemple.org/r.pdf', verifiee: false },
      { texte: 'data:text/html,x', verifiee: false },
    ])
    expect(s2.sources).toHaveLength(SOURCES_MAX)
  })

  it('au plus 50 propositions, le reste compté', () => {
    const t = '### QUESTIONS\n' + Array.from({ length: 60 }, (_, i) => `- Question ${i} ?`).join('\n')
    const a = analyse(t)
    expect(a.propositions).toHaveLength(PROPOSITIONS_MAX)
    expect(a.auDela).toBe(10)
  })

  it('lignes non reconnues comptées : code inconnu, ligne sans puce, objection sans réponse visée', () => {
    const a = analyse('### CONTRADICTIONS\n- F9 | inconnue\n- F1 | ok\nPhrase sans puce.')
    expect(resume(a.propositions)).toEqual(['contradiction m1⟷l1 (ok)'])
    expect(a.ignorees).toBe(2)
  })

  it('lignes d’exemple du format recopiées par l’IA : ignorées', () => {
    const a = analyse('### QUESTIONS\n- une question que je ne me suis pas posée\n- Une vraie ?')
    expect(resume(a.propositions)).toEqual(['question Une vraie ?'])
    expect(a.ignorees).toBe(1)
  })

  it('guillemets autour du texte retirés ; texte trop long borné', () => {
    const a = analyse(`### QUESTIONS\n- « Une question ? »\n- ${'x'.repeat(900)}`)
    expect(a.propositions[0].texte).toBe('Une question ?')
    expect(a.propositions[1].texte.length).toBe(500)
  })
})

describe('contradictions', () => {
  it('repli : texte cité exact, puis approché, comparé aux réponses du fil vert', () => {
    const a = analyse(
      "### CONTRADICTIONS\n- « Quand elle résiste aux tests » : ta n°1 ne peut pas être testée.\n- « quand une chose résiste aux tests »\n- « Le chat dort » : rien à voir",
    )
    expect(resume(a.propositions)).toEqual([
      'contradiction m1⟷v1 (ta n°1 ne peut pas être testée.)',
      'contradiction m1⟷v1 (« quand une chose résiste aux tests »)',
    ])
    expect(a.propositions[1].existeDeja).toBe(true)
    expect(a.ignorees).toBe(1)
  })

  it('code n’importe où dans la ligne, sans barre', () => {
    expect(resume(analyse('### CONTRADICTIONS\n- Ta réponse F3 contredit ta n°1').propositions)).toEqual([
      'contradiction m1⟷w1 (Ta réponse F3 contredit ta n°1)',
    ])
  })

  it('sur une réponse : la réponse visée est la cible', () => {
    expect(resume(analyse('### CONTRADICTIONS\n- F1 | x', { type: 'reponse', id: 'm2' }).propositions)).toEqual(['contradiction m2⟷l1 (x)'])
  })

  it('lien déjà marqué : « existe déjà »', () => {
    const e = etatApprofondir()
    const avecLien = appliquer(
      [{ table: 'contradictions', fiche: { id: idContradiction('m1', 'l1'), a: 'l1', b: 'm1', creeLe: '2026-12-05T10:00:00.000Z', modifieLe: '2026-12-05T10:00:00.000Z' } }],
      e,
    )
    expect(analyse('### CONTRADICTIONS\n- F1 | x', SUR_MACHINE, avecLien).propositions[0].existeDeja).toBe(true)
  })
})

describe('contradictions : consigne stricte (F6, CA-113)', () => {
  it(`au plus ${CONTRADICTIONS_MAX} cartes, dans l’ordre de l’IA ; les suivantes comptées « au-delà »`, () => {
    const lignes = Array.from({ length: 13 }, (_, i) => `- F${(i % 3) + 1} | raison ${i + 1}`)
    const a = analyse(`### QUESTIONS\n- Une question ?\n### CONTRADICTIONS\n${lignes.join('\n')}`)
    const contra = a.propositions.filter((p) => p.type === 'contradiction')
    expect(contra).toHaveLength(CONTRADICTIONS_MAX)
    expect(contra.map((p) => p.explication)).toEqual(Array.from({ length: 10 }, (_, i) => `raison ${i + 1}`))
    expect(a.propositions.filter((p) => p.type === 'question')).toHaveLength(1)
    // Compté à part du plafond de 50 propositions (le message dit « 10 au plus », textes.ts).
    expect(a.auDela).toBe(0)
    expect(a.auDelaContradictions).toBe(3)
    expect(a.ignorees).toBe(0)
  })

  it.each(['- Aucune contradiction', '- aucune nouvelle contradiction trouvée.', '- Pas de contradiction', '- None'])(
    'variante de « aucune » (%s) : ni carte, ni ligne ignorée',
    (ligne) => {
      const a = analyse(`### CONTRADICTIONS\n${ligne}`)
      expect(a.propositions).toEqual([])
      expect(a.ignorees).toBe(0)
    },
  )
})

describe('contradictions : déjà examinées (F6, CA-112, CA-113)', () => {
  const T = '2026-12-05T10:00:00.000Z'
  const lien = (x: string, y: string, retire = false) => ({
    table: 'contradictions' as const,
    fiche: { id: idContradiction(x, y), a: x < y ? x : y, b: x < y ? y : x, creeLe: T, modifieLe: T, ...(retire ? { supprimeLe: T } : {}) },
  })

  it('paire refusée ou lien retiré : écartée et comptée ; lien vivant : carte « existe déjà » (inchangé)', () => {
    const etat = appliquer([lien('m1', 'v1', true), lien('m1', 'w1')], etatApprofondir())
    const ctx = contexteApprofondir(etat, SUR_MACHINE)!
    const examinees = new Set([idContradiction('m1', 'l1'), idContradiction('m1', 'v1'), idContradiction('m1', 'w1')])
    const a = analyser('### CONTRADICTIONS\n- F1 | refusée\n- F2 | retirée\n- F3 | vivante', ctx, etat, examinees)
    expect(a.dejaExaminees).toBe(2)
    expect(a.propositions).toHaveLength(1)
    expect(a.propositions[0]).toMatchObject({ autreReponse: 'w1', existeDeja: true })
    expect(a.ignorees).toBe(0)
  })

  it('sans `examinees` : rien n’est écarté (comportement d’avant)', () => {
    const a = analyse('### CONTRADICTIONS\n- F1 | x')
    expect(a.dejaExaminees).toBe(0)
    expect(a.propositions).toHaveLength(1)
  })


  it('« - aucune » : ni carte, ni ligne ignorée', () => {
    const a = analyse('### QUESTIONS\n- Une question ?\n### CONTRADICTIONS\n- aucune')
    expect(resume(a.propositions)).toEqual(['question Une question ?'])
    expect(a.ignorees).toBe(0)
    expect(a.auDela).toBe(0)
  })

  it('l’explication devient la note du lien ; sans explication, pas de note', () => {
    const etat = etatApprofondir()
    const ctx = contexteApprofondir(etat, SUR_MACHINE)!
    const { propositions } = analyser('### CONTRADICTIONS\n- F1 | Si tout est déterminé, rien ne dépasse.\n- F2', ctx, etat)
    const apres = appliquer(ecrituresPropositions(etat, 'machine', accepter(propositions), horloge()).ecritures, etat)
    expect(apres.contradictions.get(idContradiction('m1', 'l1'))?.note).toBe('Si tout est déterminé, rien ne dépasse.')
    expect(apres.contradictions.get(idContradiction('m1', 'v1'))).toBeDefined()
    expect(apres.contradictions.get(idContradiction('m1', 'v1'))?.note).toBeUndefined()
  })
})

describe('science', () => {
  it.each([
    ['- 1 | Établi | x', 'm1', 'etabli'],
    ['- n°2 | Contredit par les preuves | x', 'm2', 'contraire'],
    ['- #1 | Hors du champ de la science | x', 'm1', 'hors_science'],
    ['- Réponse 2 | DÉBATTU | x', 'm2', 'debattu'],
    ['- R1 | hypothèse (spéculatif) | x', 'm1', 'hypothese'],
    ['1. Bien soutenu | x', 'm1', 'soutenu'],
  ])('%s → %s %s', (ligne, rep, niveau) => {
    const [p] = analyse(`### SCIENCE\n${ligne}`).propositions
    expect(p.reponseVisee).toBe(rep)
    expect(p.niveau).toBe(niveau)
  })

  it('niveau suivi d’une justification dans le même champ : le début seul compte', () => {
    const [p] = analyse('### SCIENCE\n- 1 | Débattu : certains travaux contredisent cette idée | Sources : aucune').propositions
    expect(p.niveau).toBe('debattu')
    expect(p.justification).toBe('certains travaux contredisent cette idée')
  })

  it('niveau non reconnu : gardé pour l’affichage, à choisir', () => {
    const [p] = analyse('### SCIENCE\n- 1 | plutôt probable | x').propositions
    expect(p.niveau).toBeUndefined()
    expect(p.niveauTexte).toBe('plutôt probable')
  })

  it('« Non évalué » proposé par l’IA : à choisir', () => {
    expect(analyse('### SCIENCE\n- 1 | Non évalué | x').propositions[0].niveau).toBeUndefined()
  })

  it('numéro non reconnu ou hors liste : réponse à choisir', () => {
    const a = analyse('### SCIENCE\n- 7 | Établi | x\n- Établi | y')
    expect(a.propositions.map((p) => p.reponseVisee)).toEqual([undefined, undefined])
  })

  it('sur une réponse : sans numéro (ou « R ») → la réponse à approfondir', () => {
    const a = analyse('### SCIENCE\n- R | Hypothèse | x', { type: 'reponse', id: 'm2' })
    expect(a.propositions[0].reponseVisee).toBe('m2')
    expect(a.propositions[0].niveau).toBe('hypothese')
  })

  it('réponse ÉCARTÉE (CA-S5) : le prompt demande « R | … » et la réponse « R | niveau | … » est relue (non-régression)', () => {
    const d = donneesDepuisEtat(etatApprofondir())
    d.classementVersions.push({ id: 'c2', questionId: 'machine', ordre: ['m1'], ecartees: ['m2'], creeLe: '2026-12-10T10:00:00.000Z' })
    const etat = construireEtat(d)
    const ctx = contexteApprofondir(etat, { type: 'reponse', id: 'm2' })!
    expect(ctx.cibleEcartee).toBe(true)
    expect(construirePrompt(ctx, OPTIONS_PAR_DEFAUT, false)).toMatch(/^- R \| /m)
    for (const ligne of ['- R | Hypothèse | x | Sources : aucune', '- [R] | Hypothèse | x', '* R. | Hypothèse | x', '- r : | Hypothèse | x']) {
      const a = analyser(`### SCIENCE\n${ligne}`, ctx, etat)
      expect(a.propositions, ligne).toHaveLength(1)
      expect(a.propositions[0].reponseVisee, ligne).toBe('m2')
      expect(a.propositions[0].niveau, ligne).toBe('hypothese')
      expect(a.propositions[0].niveauTexte, ligne).toBeUndefined()
      expect(empechement(a.propositions[0], etat), ligne).toBeUndefined()
    }
  })

  it('« R » sur une question (le prompt ne le demande pas) : pas de réponse visée, le niveau reste lu', () => {
    const [p] = analyse('### SCIENCE\n- R | Établi | x').propositions
    expect(p.reponseVisee).toBeUndefined()
    expect(p.niveau).toBe('etabli')
  })

  it('deux avis pour la même réponse : le second « existe déjà »', () => {
    const a = analyse('### SCIENCE\n- 1 | Établi | x\n- 1 | Débattu | y')
    expect(a.propositions.map((p) => !!p.existeDeja)).toEqual([false, true])
  })
})

describe('réponse visée figée au moment de la copie (non-régression)', () => {
  // Copie quand m1 était n°1 ; avant de coller, B classe m2 en n°1.
  const avant = etatApprofondir()
  const refs = contexteApprofondir(avant, SUR_MACHINE)!.references
  const d = donneesDepuisEtat(avant)
  d.classementVersions.push({ id: 'c2', questionId: 'machine', ordre: ['m2', 'm1'], ecartees: [], creeLe: '2026-12-10T10:00:00.000Z' })
  const apres = construireEtat(d)
  const texte = '### QUESTIONS\n- Une question nouvelle ?\n### OBJECTIONS\n- Une objection nouvelle\n### CONTRADICTIONS\n- F1 | pourquoi\n### SCIENCE\n- 1 | Établi | x'

  it('questions, objections, contradictions et science visent la n°1 de la copie, pas la n°1 actuelle', () => {
    expect(contexteApprofondir(apres, SUR_MACHINE)!.visee).toBe('m2') // sans références : l'état actuel
    const ctx = contexteApprofondir(apres, SUR_MACHINE, refs)!
    expect(ctx.visee).toBe('m1')
    const a = analyser(texte, ctx, apres)
    expect(a.propositions.map((p) => `${p.type} ${p.reponseVisee}`)).toEqual([
      'question m1',
      'objection m1',
      'contradiction m1',
      'science m1',
    ])
    expect(a.propositions.find((p) => p.type === 'contradiction')?.autreReponse).toBe('l1')
    const { ecritures } = ecrituresPropositions(apres, 'machine', accepter(a.propositions), horloge())
    const e = appliquer(ecritures, apres)
    expect(sousQuestions(e, 'm1')).toHaveLength(2)
    expect(sousQuestions(e, 'm2')).toHaveLength(0)
    expect(e.contradictions.has(idContradiction('m1', 'l1'))).toBe(true)
  })

  it('la n°1 de la copie a été supprimée depuis : aucune visée (rien n’est rattaché en silence à une autre réponse)', () => {
    const m1 = apres.reponses.get('m1')!
    const sansM1 = appliquer([{ table: 'reponses', fiche: { ...m1, supprimeLe: '2026-12-11T10:00:00.000Z' } }], apres)
    const ctx = contexteApprofondir(sansM1, SUR_MACHINE, refs)!
    expect(ctx.visee).toBeNull()
    const a = analyser(texte, ctx, sansM1)
    expect(a.propositions.some((p) => p.reponseVisee === 'm2')).toBe(false)
  })
})

describe('doublons « existe déjà »', () => {
  it('question identique à une question existante (texte normalisé) ou répétée', () => {
    const a = analyse('### QUESTIONS\n- avons nous un LIBRE-ARBITRE ?\n- Une ?\n- une ?')
    expect(a.propositions.map((p) => !!p.existeDeja)).toEqual([true, false, true])
  })

  it('autre réponse identique à une réponse de la question', () => {
    const a = analyse('### RÉPONSES\n- Oui, nous sommes des machines très complexes.\n- Neuve')
    expect(a.propositions.map((p) => !!p.existeDeja)).toEqual([true, false])
  })

  it('objection dont la sous-question existe déjà', () => {
    const e = etatApprofondir()
    const q = { id: 'obj', texte: questionObjection('Et si tout était chimie.'), creeLe: '2026-12-05T10:00:00.000Z', modifieLe: '2026-12-05T10:00:00.000Z' }
    const avec = appliquer([{ table: 'questions', fiche: q }], e)
    expect(analyse('### OBJECTIONS\n- Et si tout était chimie', SUR_MACHINE, avec).propositions[0].existeDeja).toBe(true)
  })

  it('marquerDoublons recalcule après une modification du texte', () => {
    const etat = etatApprofondir()
    const ctx = contexteApprofondir(etat, SUR_MACHINE)!
    const [p] = analyser('### QUESTIONS\n- Avons-nous un libre arbitre ?', ctx, etat).propositions
    expect(p.existeDeja).toBe(true)
    const [apres] = marquerDoublons([{ ...p, texte: 'Autre chose ?', modifiee: true }], etat, ctx)
    expect(apres.existeDeja).toBeUndefined()
  })
})

describe('questionObjection', () => {
  it('« Que répondre à : « … » ? », ponctuation finale et guillemets retirés', () => {
    expect(questionObjection('Ne pas savoir expliquer ne prouve rien.')).toBe('Que répondre à : « Ne pas savoir expliquer ne prouve rien » ?')
    expect(questionObjection('« Et alors ? »')).toBe('Que répondre à : « Et alors » ?')
  })
})

/* ---------- Terminer ---------- */

function horloge(): Contexte {
  let n = 0
  return { maintenant: () => '2026-12-18T10:00:00.000Z', nouvelId: () => `n${++n}` }
}

const accepter = (ps: readonly Proposition[]) => ps.map((p) => ({ ...p, decision: 'acceptee' as const }))

describe('ecrituresPropositions (CA-44, CA-45, CA-S5)', () => {
  it('chaque type devient ce qui est prévu, « via Approfondir », et le classement ne change jamais', () => {
    const etat = etatApprofondir()
    const ctx = contexteApprofondir(etat, SUR_MACHINE)!
    const { propositions } = analyser(CLAUDE_BOUTON_COPIER, ctx, etat)
    const fvAvant = [...reponsesFilVert(etat)]
    const classementAvant = classementEffectif(etat, 'machine').ordre.slice()
    const app = ecrituresPropositions(etat, 'machine', accepter(propositions), horloge())
    expect(app.ignorees).toEqual([])
    expect(app.appliquees).toBe(8)
    const apres = appliquer(app.ecritures, etat)

    // Questions et objection : sous-questions de la n°1, rattachement « via Approfondir ».
    const sous = sousQuestions(apres, 'm1').map((s) => s.question.texte)
    expect(sous).toEqual([
      'Une machine pourrait-elle avoir une vie intérieure ?',
      'Si on copiait ton cerveau neurone par neurone, la copie serait-elle toi ?',
      "Que répondre à : « Ne pas savoir expliquer le ressenti ne prouve pas qu'il dépasse la chimie » ?",
    ])
    expect(sousQuestions(apres, 'm1').every((s) => s.rattachement.via === 'approfondir')).toBe(true)
    expect(historiqueQuestion(apres, 'machine').some((e) => e.type === 'sousQuestion' && e.via === 'approfondir')).toBe(true)

    // Autres réponses : en dernier, dans l'ordre des cartes, source dans le « pourquoi », via Approfondir.
    const ordre = classementEffectif(apres, 'machine').ordre
    expect(ordre.slice(0, 3)).toEqual(classementAvant)
    const nouvelles = ordre.slice(3).map((id) => texteReponse(apres, id))
    expect(nouvelles).toEqual([
      'Le panpsychisme : la conscience est une propriété de toute matière',
      "Le fonctionnalisme : l'esprit est ce que fait le cerveau, pas ce qu'il est",
    ])
    const v = versionCourante(apres, ordre[3])!
    expect(v.via).toBe('approfondir')
    expect(v.pourquoi).toBe(pourquoiSource("Philip Goff, Galileo's Error, 2019"))
    expect(versionCourante(apres, ordre[4])!.pourquoi).toBe('')

    // Contradiction : lien « contredit » via Approfondir, avec l'explication de l'IA comme « Pourquoi » (F6, CA-104).
    expect(apres.contradictions.get(idContradiction('m1', 'v1'))).toMatchObject({
      via: 'approfondir',
      note: "Ta n°1 ici ne peut pas être testée, or c'est ton critère de vérité.",
    })

    // Science : évaluation origine « ia », sources non vérifiées.
    const ev = evaluationCourante(apres, 'm1')!
    expect(ev.origine).toBe('ia')
    expect(ev.niveau).toBe('debattu')
    expect(ev.sources.every((s) => !s.verifiee)).toBe(true)
    expect(evaluationCourante(apres, 'm2')!.niveau).toBe('soutenu')

    // L'IA ne change jamais le fil vert.
    expect([...reponsesFilVert(apres)]).toEqual(fvAvant)
  })

  it('rejetées et non traitées : rien ; science modifiée → « ia_modifiee »', () => {
    const etat = etatApprofondir()
    const ctx = contexteApprofondir(etat, SUR_MACHINE)!
    const [q, s] = analyser('### QUESTIONS\n- Une ?\n### SCIENCE\n- 1 | Établi | x', ctx, etat).propositions
    const app = ecrituresPropositions(etat, 'machine', [{ ...q, decision: 'rejetee' }, { ...s, decision: 'acceptee', niveau: 'debattu', modifiee: true }], horloge())
    expect(app.appliquees).toBe(1)
    const ev = evaluationCourante(appliquer(app.ecritures, etat), 'm1')!
    expect(ev.origine).toBe('ia_modifiee')
    expect(ev.niveau).toBe('debattu')
    expect(ecrituresPropositions(etat, 'machine', [q, s], horloge()).ecritures).toEqual([])
  })

  it('question rangée ailleurs (« Changer ») ou dans les grandes questions', () => {
    const etat = etatApprofondir()
    const ctx = contexteApprofondir(etat, SUR_MACHINE)!
    const [a, b] = analyser('### QUESTIONS\n- Une ?\n- Deux ?', ctx, etat).propositions
    const app = ecrituresPropositions(etat, 'machine', accepter([{ ...a, reponseVisee: 'l2' }, { ...b, reponseVisee: RACINE }]), horloge())
    const apres = appliquer(app.ecritures, etat)
    expect(sousQuestions(apres, 'l2').map((s) => s.question.texte)).toEqual(['Une ?'])
    expect(apres.rattachements.get(`racine>${app.ecritures.find((e) => e.table === 'questions' && e.fiche.texte === 'Deux ?')!.fiche.id}`)?.via).toBe('approfondir')
  })

  it('cible disparue entre-temps (suppression, « Tout remplacer ») : ignorée avec la raison, le reste s’applique', () => {
    const etat = etatApprofondir()
    const ctx = contexteApprofondir(etat, SUR_MACHINE)!
    const ps = accepter(analyser('### OBJECTIONS\n- Non.\n### CONTRADICTIONS\n- F1 | x\n### RÉPONSES\n- Neuve', ctx, etat).propositions)
    const r = etat.reponses.get('l1')!
    const m = etat.reponses.get('m1')!
    const sans = appliquer(
      [
        { table: 'reponses', fiche: { ...r, supprimeLe: '2026-12-17T10:00:00.000Z' } },
        { table: 'reponses', fiche: { ...m, supprimeLe: '2026-12-17T10:00:00.000Z' } },
      ],
      etat,
    )
    const app = ecrituresPropositions(sans, 'machine', ps, horloge())
    expect(app.appliquees).toBe(1)
    expect(app.ignorees.map((i) => i.raison)).toEqual(['La réponse visée n’existe plus.', 'Une des deux réponses n’existe plus.'])
  })

  it('lien marqué entre-temps : ignoré (« déjà marquées »)', () => {
    const etat = etatApprofondir()
    const ctx = contexteApprofondir(etat, SUR_MACHINE)!
    const ps = accepter(analyser('### CONTRADICTIONS\n- F1 | x\n- F1 | encore', ctx, etat).propositions)
    const app = ecrituresPropositions(etat, 'machine', ps, horloge())
    expect(app.appliquees).toBe(1)
    expect(app.ignorees).toHaveLength(1)
  })

  it('empechement : science sans niveau ou sans réponse', () => {
    const etat = etatApprofondir()
    const ctx = contexteApprofondir(etat, SUR_MACHINE)!
    const [sansNiveau, sansReponse] = analyser('### SCIENCE\n- 1 | bof | x\n- 9 | Établi | y', ctx, etat).propositions
    expect(empechement(sansNiveau, etat)).toBe('Choisis d’abord un niveau.')
    expect(empechement(sansReponse, etat)).toBe('Choisis d’abord la réponse.')
    expect(empechement({ ...sansNiveau, niveau: 'etabli' }, etat)).toBeUndefined()
  })
})

describe('lignes d’exemple : pas de faux positifs', () => {
  it('une vraie objection qui commence par « Une objection à » est gardée', () => {
    expect(analyse('### OBJECTIONS\n- Une objection à cela : le cerveau suffit.').propositions).toHaveLength(1)
  })
})
