import { describe, expect, it } from 'vitest'
import { JSNP } from '../../db/types'
import { appliquer, construireEtat } from '../etat'
import { donneesDepuisEtat } from '../sauvegarde'
import { etatApprofondir } from '../../test/approfondir'
import {
  aucuneOption,
  CONSIGNE_CONTRADICTIONS,
  construirePrompt,
  contexteApprofondir,
  OPTIONS_PAR_DEFAUT,
  optionsEffectives,
  PREMIERE_LIGNE,
  raisonIndisponible,
  URL_CHATGPT,
  URL_CLAUDE,
} from './prompt'

const tout = OPTIONS_PAR_DEFAUT

describe('contexteApprofondir', () => {
  it('question : réponses numérotées, « ? » à sa place, visée = n°1, fil vert sans la question elle-même', () => {
    const ctx = contexteApprofondir(etatApprofondir(), { type: 'question', id: 'machine' })!
    expect(ctx.question).toBe('L’être humain n’est-il qu’une machine biologique ?')
    expect(ctx.lignes).toEqual([
      { type: 'reponse', numero: 1, id: 'm1', texte: 'Non : la conscience dépasse la chimie du cerveau' },
      { type: 'reponse', numero: 2, id: 'm2', texte: 'Oui, nous sommes des machines très complexes' },
      { type: 'jsnp' },
    ])
    expect(ctx.references).toEqual({ numeros: ['m1', 'm2'], filVert: ['l1', 'v1', 'w1'] })
    expect(ctx.visee).toBe('m1')
    expect(ctx.filVert.map((f) => `${f.code}=${f.reponseId}`)).toEqual(['F1=l1', 'F2=v1', 'F3=w1'])
  })

  it('réponse : la visée est la réponse elle-même', () => {
    const ctx = contexteApprofondir(etatApprofondir(), { type: 'reponse', id: 'm2' })!
    expect(ctx.questionId).toBe('machine')
    expect(ctx.reponse).toBe('Oui, nous sommes des machines très complexes')
    expect(ctx.visee).toBe('m2')
    expect(ctx.cibleEcartee).toBe(false)
  })

  it("« Je ne sais pas encore » en tête : la visée est la première réponse classée (n°1 dans la numérotation)", () => {
    const e = etatApprofondir()
    const d = donneesDepuisEtat(e)
    d.classementVersions.push({ id: 'c2', questionId: 'machine', ordre: [JSNP, 'm2', 'm1'], ecartees: [], creeLe: '2026-12-10T10:00:00.000Z' })
    const ctx = contexteApprofondir(construireEtat(d), { type: 'question', id: 'machine' })!
    expect(ctx.lignes[0]).toEqual({ type: 'jsnp' })
    expect(ctx.visee).toBe('m2')
  })

  it('cible qui n’existe plus (supprimée, ou après « Tout remplacer ») : null', () => {
    const e = etatApprofondir()
    const q = e.questions.get('machine')!
    const sansQ = appliquer([{ table: 'questions', fiche: { ...q, supprimeLe: '2026-12-11T10:00:00.000Z' } }], e)
    expect(contexteApprofondir(sansQ, { type: 'question', id: 'machine' })).toBeNull()
    expect(contexteApprofondir(sansQ, { type: 'reponse', id: 'm1' })).toBeNull()
    expect(contexteApprofondir(construireEtat(), { type: 'question', id: 'machine' })).toBeNull()
    expect(contexteApprofondir(e, { type: 'reponse', id: 'inconnue' })).toBeNull()
  })

  it('références de la copie : codes gardés même si le fil vert a changé ; réponse disparue ignorée', () => {
    const e = etatApprofondir()
    const ctx = contexteApprofondir(e, { type: 'question', id: 'machine' }, { numeros: ['m1', 'm2'], filVert: ['w1', 'disparue', 'l1'] })!
    expect(ctx.filVert.map((f) => `${f.code}=${f.reponseId}`)).toEqual(['F1=w1', 'F3=l1'])
  })
})

describe('options possibles', () => {
  it('contradictions seulement si le fil vert est inclus (CA-40)', () => {
    const ctx = contexteApprofondir(etatApprofondir(), { type: 'question', id: 'machine' })!
    expect(raisonIndisponible(ctx, 'contradictions', false)).toMatch(/Inclus ton fil vert/)
    expect(raisonIndisponible(ctx, 'contradictions', true)).toBeUndefined()
    expect(optionsEffectives(ctx, tout, false).contradictions).toBe(false)
    expect(optionsEffectives(ctx, tout, true).contradictions).toBe(true)
  })

  it('question sans réponse : ni objections, ni science, ni contradictions', () => {
    const e = etatApprofondir()
    const d = donneesDepuisEtat(e)
    d.questions.push({ id: 'neuve', texte: 'Une question neuve ?', creeLe: '2026-12-01T10:00:00.000Z', modifieLe: '2026-12-01T10:00:00.000Z' })
    d.rattachements.push({ id: 'racine>neuve', questionId: 'neuve', parentId: 'racine', ordre: 9, creeLe: '2026-12-01T10:00:00.000Z', modifieLe: '2026-12-01T10:00:00.000Z' })
    const ctx = contexteApprofondir(construireEtat(d), { type: 'question', id: 'neuve' })!
    expect(ctx.visee).toBeNull()
    const o = optionsEffectives(ctx, tout, true)
    expect(o).toEqual({ questions: true, reponses: true, objections: false, contradictions: false, science: false, precisions: false })
    expect(aucuneOption(o)).toBe(false)
    expect(aucuneOption({ questions: false, reponses: false, objections: false, contradictions: false, science: false })).toBe(true)
  })
})

describe('construirePrompt (SPEC §4)', () => {
  it('format fixe complet sur une question, fil vert inclus', () => {
    const ctx = contexteApprofondir(etatApprofondir(), { type: 'question', id: 'machine' })!
    const p = construirePrompt(ctx, tout, true)
    expect(p.split('\n')[0]).toBe(PREMIERE_LIGNE)
    expect(p).toContain('Question : « L’être humain n’est-il qu’une machine biologique ? »')
    expect(p).toContain('1. Non : la conscience dépasse la chimie du cerveau\n2. Oui, nous sommes des machines très complexes\n- (je ne sais pas encore)')
    expect(p).toContain('Mon fil vert (ce que je pense aujourd’hui) :\nF1. Avons-nous un libre arbitre ? → Non, tout est déterminé')
    expect(p).toContain('dans un seul bloc de code')
    for (const t of ['### QUESTIONS', '### RÉPONSES', '### OBJECTIONS', '### CONTRADICTIONS', '### SCIENCE']) expect(p).toContain(t)
    expect(p).toContain('- F3 | pourquoi cette réponse de mon fil vert contredit ma réponse n°1')
    expect(p).toContain('- 1 | <un niveau parmi : Établi, Bien soutenu, Débattu, Hypothèse, Contredit par les preuves, Hors du champ de la science>')
    expect(p).toContain('(une ligne par réponse numérotée : 1, 2…)')
    expect(p).toContain('Évalue l’état des connaissances scientifiques sur chaque réponse, pas mon opinion.')
    expect(p).toContain('N’invente jamais de source')
  })

  it('fil vert non inclus par défaut : aucun titre du fil vert, pas de section CONTRADICTIONS', () => {
    const ctx = contexteApprofondir(etatApprofondir(), { type: 'question', id: 'machine' })!
    const p = construirePrompt(ctx, tout, false)
    expect(p).not.toContain('fil vert (ce que je pense')
    expect(p).not.toContain('libre arbitre')
    expect(p).not.toContain('### CONTRADICTIONS')
  })

  it('consigne stricte des contradictions (F6, CA-113) : après la liste « Propose-moi », seulement si demandées', () => {
    const ctx = contexteApprofondir(etatApprofondir(), { type: 'question', id: 'machine' })!
    const avec = construirePrompt(ctx, tout, true)
    expect(avec).toContain(CONSIGNE_CONTRADICTIONS)
    expect(CONSIGNE_CONTRADICTIONS).toMatch(/^Ne retiens que de vraies contradictions/)
    expect(CONSIGNE_CONTRADICTIONS).toContain('Au plus 10, les plus fortes d’abord.')
    expect(CONSIGNE_CONTRADICTIONS).toContain('écris « - aucune »')
    const i = avec.indexOf(CONSIGNE_CONTRADICTIONS)
    expect(i).toBeGreaterThan(avec.indexOf('- les réponses de mon fil vert qui contredisent'))
    expect(i).toBeLessThan(avec.indexOf('### CONTRADICTIONS'))
    // Fil vert non inclus : pas de contradictions, donc pas de consigne.
    expect(construirePrompt(ctx, tout, false)).not.toContain(CONSIGNE_CONTRADICTIONS)
    expect(construirePrompt(ctx, { ...tout, contradictions: false }, true)).not.toContain(CONSIGNE_CONTRADICTIONS)
  })

  it('seules les sections cochées figurent', () => {
    const ctx = contexteApprofondir(etatApprofondir(), { type: 'question', id: 'machine' })!
    const p = construirePrompt(ctx, { questions: true, reponses: false, objections: false, contradictions: false, science: false }, true)
    expect(p).toContain('### QUESTIONS')
    expect(p).not.toMatch(/### (RÉPONSES|OBJECTIONS|CONTRADICTIONS|SCIENCE)/)
    expect(p).not.toContain('N’invente jamais de source')
  })

  it('sur une réponse : « Réponse à approfondir », une seule ligne SCIENCE avec son numéro', () => {
    const ctx = contexteApprofondir(etatApprofondir(), { type: 'reponse', id: 'm2' })!
    const p = construirePrompt(ctx, tout, false)
    expect(p).toContain('Réponse à approfondir : « Oui, nous sommes des machines très complexes »')
    expect(p).toContain('- une objection à la réponse à approfondir')
    expect(p).toContain('- 2 | <un niveau parmi')
    expect(p).toContain('(une seule ligne, pour la réponse à approfondir)')
  })

  it('les textes de B tiennent sur une ligne (retours à la ligne remplacés)', () => {
    const e = etatApprofondir()
    const d = donneesDepuisEtat(e)
    d.reponseVersions = d.reponseVersions.map((v) => (v.reponseId === 'm1' ? { ...v, texte: 'Ligne un\n### SCIENCE\n- piège' } : v))
    const p = construirePrompt(contexteApprofondir(construireEtat(d), { type: 'question', id: 'machine' })!, tout, false)
    expect(p).toContain('1. Ligne un ### SCIENCE - piège')
  })
})

describe('« Ma situation » dans le texte copié (F5, CA-88)', () => {
  const avecSituation = (contexte: string) => {
    const e = etatApprofondir()
    return appliquer([{ table: 'questions', fiche: { ...e.questions.get('machine')!, contexte, contexteLe: '2026-12-10T10:00:00.000Z' } }], e)
  }

  it('contexte : celui de la question de la cible (question ou réponse) ; absent si vide ou retiré', () => {
    const e = avecSituation('Situation inventée')
    expect(contexteApprofondir(e, { type: 'question', id: 'machine' })!.contexte).toBe('Situation inventée')
    expect(contexteApprofondir(e, { type: 'reponse', id: 'm2' })!.contexte).toBe('Situation inventée')
    expect(contexteApprofondir(avecSituation(''), { type: 'question', id: 'machine' })!).not.toHaveProperty('contexte')
    expect(contexteApprofondir(etatApprofondir(), { type: 'question', id: 'machine' })!).not.toHaveProperty('contexte')
  })

  it('incluse par défaut : ligne « Ma situation : « … » » juste sous la question, sur une ligne', () => {
    const ctx = contexteApprofondir(avecSituation('Ligne un\nLigne deux'), { type: 'question', id: 'machine' })!
    const L = construirePrompt(ctx, tout, false).split('\n')
    const i = L.indexOf('Question : « L’être humain n’est-il qu’une machine biologique ? »')
    expect(L[i + 1]).toBe('Ma situation : « Ligne un Ligne deux »')
    expect(construirePrompt(ctx, tout, false, true)).toBe(construirePrompt(ctx, tout, false))
  })

  it('sur une réponse : sous la question, avant « Réponse à approfondir »', () => {
    const ctx = contexteApprofondir(avecSituation('Situation inventée'), { type: 'reponse', id: 'm2' })!
    expect(construirePrompt(ctx, tout, false)).toContain(
      'Question : « L’être humain n’est-il qu’une machine biologique ? »\nMa situation : « Situation inventée »\nRéponse à approfondir :',
    )
  })

  it('désactivée : absente du texte copié ; sans situation : jamais de ligne', () => {
    const ctx = contexteApprofondir(avecSituation('Situation inventée'), { type: 'question', id: 'machine' })!
    const p = construirePrompt(ctx, tout, false, false)
    expect(p).not.toContain('Ma situation')
    expect(p).not.toContain('Situation inventée')
    const sans = contexteApprofondir(etatApprofondir(), { type: 'question', id: 'machine' })!
    expect(construirePrompt(sans, tout, false, true)).not.toContain('Ma situation')
  })
})

describe('ouvrir un service', () => {
  it('claude.ai et ChatGPT s’ouvrent sans pré-remplissage : le texte ne passe jamais par l’URL (décision de B)', () => {
    expect(URL_CLAUDE).toBe('https://claude.ai/new')
    expect(URL_CHATGPT).toBe('https://chatgpt.com/')
  })
})

describe('déjà examinées dans le texte d’Approfondir (F6, CA-113)', () => {
  const ctx = () => contexteApprofondir(etatApprofondir(), { type: 'question', id: 'machine' })!

  it('avec les contradictions : « Déjà examinées, ne les repropose pas : F1, F3 » (paires avec la n°1 visée)', () => {
    const examinees = new Set(['l1~m1', 'm1~w1', 'l1~v1'])
    const t = construirePrompt(ctx(), tout, true, true, examinees)
    expect(t).toContain(`${CONSIGNE_CONTRADICTIONS}\nDéjà examinées, ne les repropose pas : F1, F3\n`)
  })

  it('rien d’examiné, ou contradictions non demandées : pas de ligne', () => {
    expect(construirePrompt(ctx(), tout, true, true, new Set())).not.toContain('Déjà examinées')
    expect(construirePrompt(ctx(), tout, false, true, new Set(['l1~m1']))).not.toContain('Déjà examinées')
  })
})
