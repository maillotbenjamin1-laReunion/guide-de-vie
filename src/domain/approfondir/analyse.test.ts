import { describe, expect, it } from 'vitest'
import {
  borner,
  CHAMP_MAX,
  cle,
  COLLE_MAX,
  estAucune,
  lire,
  lireCode,
  estMarqueCible,
  lireNumero,
  ressemblance,
  sansGuillemets,
  texteCite,
  titreSection,
  urlDans,
} from './analyse'

const sections = (t: string) => lire(t).sections
const champs = (t: string) => lire(t).elements.map((e) => `${e.section}: ${e.champs.join(' ‖ ')}`)

describe('titres de section', () => {
  it.each([
    ['### QUESTIONS', 'question'],
    ['## Questions', 'question'],
    ['# questions :', 'question'],
    ['**Questions :**', 'question'],
    ['QUESTIONS (3)', 'question'],
    ['Questions ouvertes', 'question'],
    ['### RÉPONSES', 'reponse'],
    ['### Reponses', 'reponse'],
    ['Autres réponses', 'reponse'],
    ['**RÉPONSES POSSIBLES**', 'reponse'],
    ['### OBJECTIONS', 'objection'],
    ['Objection', 'objection'],
    ['### CONTRADICTIONS', 'contradiction'],
    ['__Contradiction__', 'contradiction'],
    ['### SCIENCE', 'science'],
    ["Ce qu'en dit la science", 'science'],
    ['🔬 Science :', 'science'],
  ])('« %s » → %s', (ligne, attendu) => {
    expect(titreSection(ligne)).toBe(attendu)
  })

  it.each([
    '- Questions de fond',
    '* Réponses',
    '1. Questions',
    'Question de fond : faut-il tout remettre en cause ?',
    'Réponse 1 | Établi | …',
    'Réponses que je trouve intéressantes et à creuser plus tard vraiment',
    'Voici mes propositions',
    '',
  ])('« %s » n’est pas un titre', (ligne) => {
    expect(titreSection(ligne)).toBeNull()
  })
})

describe('lire : structure', () => {
  it('ignore ce qui précède la première section et les clôtures de bloc de code', () => {
    const l = lire('Voici mes propositions :\n\n```text\n### QUESTIONS\n- Une ?\n```\n')
    expect(l.sections).toEqual(['question'])
    expect(champs('Voici :\n```\n### QUESTIONS\n- Une ?\n```')).toEqual(['question: Une ?'])
    expect(l.ignorees).toBe(0)
  })

  it('puces -, *, •, –, 1., 1), (1) retirées', () => {
    const t = '### QUESTIONS\n- a ?\n* b ?\n• c ?\n– d ?\n1. e ?\n2) f ?\n(3) g ?\n-h ?'
    expect(champs(t)).toEqual(['question: a ?', 'question: b ?', 'question: c ?', 'question: d ?', 'question: e ?', 'question: f ?', 'question: g ?', 'question: h ?'])
  })

  it('numéro de puce gardé (repli pour la science)', () => {
    expect(lire('### SCIENCE\n2. Débattu | x').elements[0].numeroPuce).toBe(2)
  })

  it('section avec puces : une ligne sans puce est ignorée et comptée (phrase de l’IA)', () => {
    const l = lire('### QUESTIONS\n- Une ?\nJ’espère que ces pistes t’aideront.\n- Deux ?')
    expect(l.elements.map((e) => e.champs[0])).toEqual(['Une ?', 'Deux ?'])
    expect(l.ignorees).toBe(1)
  })

  it('section sans aucune puce (copie à la main) : chaque ligne est un élément, sauf les politesses', () => {
    const l = lire('QUESTIONS\nUne machine peut-elle penser ?\nLa copie serait-elle moi ?\nJ’espère que cela t’aide !\nN’hésite pas à me demander.')
    expect(l.elements.map((e) => e.champs[0])).toEqual(['Une machine peut-elle penser ?', 'La copie serait-elle moi ?'])
    expect(l.ignorees).toBe(2)
  })

  it.each([
    ['**Gras entier**', 'Gras entier'],
    ['__Gras entier__', 'Gras entier'],
    ['*Italique*', 'Italique'],
    ['_Italique entier_', 'Italique entier'],
    ['***Les deux***', 'Les deux'],
    ['Le **libre arbitre** existe-t-il ?', 'Le libre arbitre existe-t-il ?'],
    ['(**entre parenthèses**)', '(entre parenthèses)'],
    ['Que fait la méthode __init__ en Python ?', 'Que fait la méthode __init__ en Python ?'],
    ['__init__', '__init__'],
    ['_x_', '_x_'],
    ['window.__x vaut 2', 'window.__x vaut 2'],
    ['a**b**c', 'a**b**c'],
    ['5 ** 2 ** 3', '5 ** 2 ** 3'],
    ['f(**kwargs)', 'f(**kwargs)'],
    ['mon_nom__complet', 'mon_nom__complet'],
  ])('Markdown : « %s » → « %s » (jamais dans un mot ni autour d’un identifiant)', (entree, sortie) => {
    expect(lire(`### QUESTIONS\n- ${entree}`).elements[0].champs[0]).toBe(sortie)
  })

  it('champs séparés par « | », vides retirés, Markdown léger retiré', () => {
    expect(lire('### RÉPONSES\n- **Le panpsychisme** | Source : `Goff`, 2019 |  ').elements[0].champs).toEqual(['Le panpsychisme', 'Source : Goff, 2019'])
  })

  it('séparateurs --- et lignes vides ignorés sans être comptés', () => {
    const l = lire('### QUESTIONS\n\n- Une ?\n---\n\n### OBJECTIONS\n- Non.')
    expect(l.sections).toEqual(['question', 'objection'])
    expect(l.ignorees).toBe(0)
  })

  it('fins de ligne Windows, espaces insécables, caractères invisibles', () => {
    expect(champs('### QUESTIONS\r\n- Une​ question ?\r\n')).toEqual(['question: Une question ?'])
  })

  it('caractères de contrôle retirés', () => {
    expect(champs('### QUESTIONS\n- A\u0007b\u0000c ?')).toEqual(['question: Abc ?'])
  })

  it('rien de reconnu : aucun élément', () => {
    const l = lire('Désolé, je ne peux pas répondre à cette demande.')
    expect(l.elements).toEqual([])
    expect(l.sections).toEqual([])
  })

  it('reconnaît le texte copié recollé par erreur', () => {
    expect(lire('Tu m’aides à approfondir ma réflexion personnelle.\n\nQuestion : « x »').ressembleAuPrompt).toBe(true)
    expect(lire("Tu m'aides a approfondir ma reflexion personnelle.").ressembleAuPrompt).toBe(true)
    expect(lire('### QUESTIONS\n- x ?').ressembleAuPrompt).toBe(false)
  })

  it('longueurs bornées : texte collé, champ', () => {
    const long = 'a'.repeat(CHAMP_MAX + 500)
    const c = lire(`### QUESTIONS\n- ${long}`).elements[0].champs[0]
    expect(c.length).toBe(CHAMP_MAX)
    expect(c.endsWith('…')).toBe(true)
    const enorme = '### QUESTIONS\n' + '- x ?\n'.repeat(COLLE_MAX)
    expect(lire(enorme).elements.length).toBeLessThan(2_000)
  })

  it('HTML collé : jamais interprété, gardé comme texte brut', () => {
    expect(champs('### QUESTIONS\n- <img src=x onerror="alert(1)"> pourquoi ?\n- <script>alert(1)</script>')).toEqual([
      'question: <img src=x onerror="alert(1)"> pourquoi ?',
      'question: <script>alert(1)</script>',
    ])
  })
})

describe('petits lecteurs', () => {
  it.each([
    ['1', 1],
    ['n°2', 2],
    ['N° 2', 2],
    ['#3', 3],
    ['réponse 1', 1],
    ['Réponse n°2', 2],
    ['R1', 1],
    ['(1)', 1],
    ['1.', 1],
    ['no. 4', 4],
  ])('lireNumero(« %s ») = %s', (s, n) => expect(lireNumero(s)).toBe(n))

  it.each(['Débattu', 'F1', 'R', 'un', ''])('lireNumero(« %s ») = null', (s) => expect(lireNumero(s)).toBeNull())
  it.each(['R', 'r', '[R]', '(R)', 'R.', 'R :', ' R '])('estMarqueCible(« %s »)', (s) => expect(estMarqueCible(s)).toBe(true))
  it.each(['R1', 'Réponse', 'Rien', '1', ''])('estMarqueCible(« %s ») = false', (s) => expect(estMarqueCible(s)).toBe(false))

  it('lireCode', () => {
    expect(lireCode('F3')).toEqual({ numero: 3, reste: '' })
    expect(lireCode('[F12] : car…')).toEqual({ numero: 12, reste: 'car…' })
    expect(lireCode('f 2 - parce que')).toEqual({ numero: 2, reste: 'parce que' })
    expect(lireCode('Ta réponse F3')).toBeNull()
    expect(lireCode('Faux')).toBeNull()
  })

  it('estAucune', () => {
    for (const s of ['aucune', 'Aucune.', 'aucun', 'none', 'N/A', '-', 'néant']) expect(estAucune(s)).toBe(true)
    expect(estAucune('Goff, 2019')).toBe(false)
  })

  it('urlDans : seulement http(s), ponctuation finale retirée', () => {
    expect(urlDans('voir https://exemple.org/a?b=1.')).toBe('https://exemple.org/a?b=1')
    expect(urlDans('(http://x.fr)')).toBe('http://x.fr')
    expect(urlDans('javascript:alert(1)')).toBeNull()
    expect(urlDans('data:text/html,<b>')).toBeNull()
  })

  it('texteCite, sansGuillemets, cle, borner, ressemblance', () => {
    expect(texteCite('« Quand elle résiste aux tests » : car…')).toBe('Quand elle résiste aux tests')
    expect(texteCite('"abc def" x')).toBe('abc def')
    expect(sansGuillemets('« Une question ? »')).toBe('Une question ?')
    expect(sansGuillemets('Pas de guillemets')).toBe('Pas de guillemets')
    expect(cle('  L’Être, HUMAIN !  ')).toBe('l etre humain')
    expect(borner('abcdef', 4)).toBe('abc…')
    expect(ressemblance('Quand une chose résiste aux tests', 'Quand elle résiste aux tests')).toBeGreaterThanOrEqual(0.6)
    expect(ressemblance('Le chat dort', 'Quand elle résiste aux tests')).toBe(0)
  })
})

describe('sections dans des réponses réelles imaginées', () => {
  it('claude.ai, bouton « Copier » du bloc de code', () => {
    expect(sections('### QUESTIONS\n- a ?\n### RÉPONSES\n- b\n### OBJECTIONS\n- c\n### CONTRADICTIONS\n- F1 | d\n### SCIENCE\n- 1 | Établi | e')).toEqual([
      'question',
      'reponse',
      'objection',
      'contradiction',
      'science',
    ])
  })

  it('texte affiché copié à la main : titres sans ###, en gras', () => {
    expect(sections('Voici :\n\nQuestions\n\nUne ?\n\nRéponses\n\nDeux | Source : x\n\n**Science**\n\n1 | Débattu | y')).toEqual([
      'question',
      'reponse',
      'science',
    ])
  })
})
