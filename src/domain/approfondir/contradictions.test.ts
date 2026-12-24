import { describe, expect, it } from 'vitest'
import type { Proposition } from '../../db/types'
import type { Contexte } from '../actions'
import { appliquer, construireEtat, type Etat } from '../etat'
import { idContradiction } from '../ids'
import { donneesDepuisEtat } from '../sauvegarde'
import { etatApprofondir, TEXTES_REPONSES } from '../../test/approfondir'
import { lire } from './analyse'
import {
  analyserContradictions,
  construirePromptContradictions,
  contexteContradictions,
  ecrituresContradictions,
  EXAMINEES_MAX_TEXTE,
  examineesCodees,
  lirePaire,
  pairesExaminees,
  PREMIERE_LIGNE_CONTRADICTIONS,
  refusDeLaSession,
} from './contradictions'
import { CONSIGNE_CONTRADICTIONS, EXEMPLES, FIL_VERT_MAX } from './prompt'
import { CONTRADICTIONS_MAX } from './propositions'

/** Fil vert complet d'`etatApprofondir` (ordre de l'arbre) : F1 = m1, F2 = l1, F3 = v1, F4 = w1. */
const CODES = { F1: 'm1', F2: 'l1', F3: 'v1', F4: 'w1' }
const T = '2026-12-05T10:00:00.000Z'
const lien = (x: string, y: string, extra: Record<string, unknown> = {}) => ({
  table: 'contradictions' as const,
  fiche: { id: idContradiction(x, y), a: x < y ? x : y, b: x < y ? y : x, creeLe: T, modifieLe: T, ...extra },
})

function horloge(): Contexte {
  let n = 0
  return { maintenant: () => '2026-12-20T10:00:00.000Z', nouvelId: () => `id${++n}` }
}

const analyse = (texte: string, etat: Etat = etatApprofondir(), examinees: ReadonlySet<string> = new Set()) =>
  analyserContradictions(texte, contexteContradictions(etat), etat, examinees)
const paires = (ps: readonly Proposition[]) => ps.map((p) => `${p.reponseVisee}~${p.autreReponse}${p.explication ? ` ${p.explication}` : ''}`)

describe('contexteContradictions (CA-107)', () => {
  it('tout le fil vert, codes F1… dans l’ordre de l’arbre, sans numéros de réponses', () => {
    const ctx = contexteContradictions(etatApprofondir())
    expect(ctx.filVert.map((f) => `${f.code}=${f.reponseId}`)).toEqual(Object.entries(CODES).map(([c, r]) => `${c}=${r}`))
    expect(ctx.references).toEqual({ numeros: [], filVert: ['m1', 'l1', 'v1', 'w1'] })
    expect(ctx.total).toBe(4)
    expect(ctx.filVertCoupe).toBe(0)
  })

  it('avec les références de la copie : mêmes codes, une réponse supprimée depuis est sautée', () => {
    const e = etatApprofondir()
    const sansL1 = appliquer([{ table: 'reponses', fiche: { ...e.reponses.get('l1')!, supprimeLe: T } }], e)
    const ctx = contexteContradictions(sansL1, { numeros: [], filVert: ['m1', 'l1', 'v1', 'w1'] })
    expect(ctx.filVert.map((f) => `${f.code}=${f.reponseId}`)).toEqual(['F1=m1', 'F3=v1', 'F4=w1'])
  })
})

describe('pairesExaminees et examineesCodees (CA-107, CA-112)', () => {
  it('= tous les liens (actifs, hors fil vert, retirés) ∪ refus ; les refus en dernier (les plus récents)', () => {
    const etat = appliquer([lien('m1', 'l1', { modifieLe: '2026-12-06T10:00:00.000Z' }), lien('v1', 'w1', { supprimeLe: T }), lien('m2', 'l1')], etatApprofondir())
    const ex = pairesExaminees(etat, ['l1~v1', 'l1~m1'])
    expect([...ex]).toEqual(['v1~w1', 'l1~m2', 'l1~v1', 'l1~m1'])
  })

  it('seulement les paires dont les deux réponses ont un code, petit code d’abord', () => {
    const ctx = contexteContradictions(etatApprofondir())
    expect(examineesCodees(ctx, ['l1~m1', 'v1~w1', 'l1~m2', 'pas-une-paire'])).toEqual(['F1-F2', 'F3-F4'])
  })
})

describe('texte copié de la recherche (CA-108)', () => {
  /** Situation témoin, « pourquoi j'y crois » et une réponse non n°1 : rien de tout ça ne doit partir. */
  function etatPrive(): Etat {
    const d = donneesDepuisEtat(etatApprofondir())
    d.questions = d.questions.map((q) => (q.id === 'libre' ? { ...q, contexte: 'SECRET-123', contexteLe: T } : q))
    d.reponseVersions = d.reponseVersions.map((v) => (v.reponseId === 'l1' ? { ...v, pourquoi: 'POURQUOI-456' } : v))
    return construireEtat(d)
  }

  it('première ligne, fil vert, consigne stricte, format ### CONTRADICTIONS avec sa ligne d’exemple', () => {
    const t = construirePromptContradictions(contexteContradictions(etatApprofondir()), [])
    const lignes = t.split('\n')
    expect(lignes[0]).toBe(PREMIERE_LIGNE_CONTRADICTIONS)
    expect(t).toContain('\nF1. L’être humain n’est-il qu’une machine biologique ? → Non : la conscience dépasse la chimie du cerveau\n')
    expect(t).toContain('\nF4. Comment bien vivre ? → Prendre soin de quelques proches\n')
    expect(t).toContain(CONSIGNE_CONTRADICTIONS)
    expect(t).not.toContain('déjà examinées')
    expect(lignes.slice(-2)).toEqual(['### CONTRADICTIONS', `- ${EXEMPLES.paire}`])
  })

  it('jamais « Ma situation », ni le « pourquoi », ni les réponses non n°1, ni d’identifiant interne', () => {
    const t = construirePromptContradictions(contexteContradictions(etatPrive()), ['l1~m1'])
    expect(t).not.toContain('SECRET-123')
    expect(t).not.toMatch(/situation/i)
    expect(t).not.toContain('POURQUOI-456')
    expect(t).not.toContain(TEXTES_REPONSES.l2)
    expect(t).not.toContain(TEXTES_REPONSES.m2)
    expect(t).not.toMatch(/\b(l1|l2|m1|m2|v1|w1)\b|~/)
  })

  it('« Paires déjà examinées » : au plus 100, les plus récentes', () => {
    const t = construirePromptContradictions(contexteContradictions(etatApprofondir()), ['l1~m1', 'v1~w1'])
    expect(t).toContain(`${CONSIGNE_CONTRADICTIONS}\nPaires déjà examinées, ne les repropose pas : F1-F2, F3-F4\n`)
    // 20 codes → 190 paires examinées : seules les 100 dernières sont écrites.
    const faux = { filVert: Array.from({ length: 20 }, (_, i) => ({ code: `F${i + 1}`, reponseId: `r${String(i + 1).padStart(2, '0')}`, question: 'q', reponse: 'r' })), references: { numeros: [], filVert: [] }, filVertCoupe: 0, total: 20 }
    const toutes: string[] = []
    for (let i = 1; i <= 20; i++) for (let j = i + 1; j <= 20; j++) toutes.push(idContradiction(`r${String(i).padStart(2, '0')}`, `r${String(j).padStart(2, '0')}`))
    const ligne = construirePromptContradictions(faux, toutes).split('\n').find((l) => l.startsWith('Paires déjà examinées'))!
    const listees = ligne.split(' : ')[1].split(', ')
    expect(listees).toHaveLength(EXAMINEES_MAX_TEXTE)
    expect(listees.at(-1)).toBe('F19-F20')
    expect(listees).not.toContain('F1-F2')
  })

  it(`au-delà de ${FIL_VERT_MAX} réponses : coupe annoncée en dernière ligne du fil vert`, () => {
    const faux = { filVert: [], references: { numeros: [], filVert: [] }, filVertCoupe: 13, total: 163 }
    expect(construirePromptContradictions(faux, [])).toContain('(et 13 autres, non recopiées)\n\nTrouve les paires')
  })

  it('recollé par erreur à la place de la réponse : reconnu', () => {
    expect(lire(construirePromptContradictions(contexteContradictions(etatApprofondir()), [])).ressembleAuPrompt).toBe(true)
  })
})

describe('lirePaire (CA-109)', () => {
  it.each([
    ['F3 | F7 | pourquoi', 3, 7, 'pourquoi'],
    ['F3 et F7 | pourquoi', 3, 7, 'pourquoi'],
    ['F3 ↔ F7 : pourquoi', 3, 7, 'pourquoi'],
    ['F3/F7 - pourquoi', 3, 7, 'pourquoi'],
    ['F3 - F7', 3, 7, ''],
    ['[F3] | [F7]', 3, 7, ''],
    ['F3 <-> F7', 3, 7, ''],
    ['(F3), (F7) — car', 3, 7, 'car'],
    ['f12 vs F1 : x | y', 12, 1, 'x — y'],
    ['F3 → F7 : pourquoi', 3, 7, 'pourquoi'],
  ])('%s', (texte, a, b, explication) => {
    expect(lirePaire(texte)).toEqual({ a, b, explication })
  })

  it.each([
    'La réponse F3 et F7 se contredisent', // code dans une phrase : jamais lu
    'F3 | pourquoi seul', // un seul code (format d'Approfondir)
    'F1a | F2',
    'F12F3 | x',
  ])('pas une paire : %s', (texte) => {
    expect(lirePaire(texte)).toBeNull()
  })

  it('« F12 » n’est jamais lu « F1 »', () => {
    expect(lirePaire('F12 | F3')).toMatchObject({ a: 12, b: 3 })
  })
})

describe('analyserContradictions (CA-109)', () => {
  it('variantes, ordre de l’IA, explication gardée ; doublon dans les deux ordres → une carte', () => {
    const a = analyse(`Voici :
\`\`\`
### CONTRADICTIONS
- F1 | F2 | La conscience libre contre le déterminisme.
- F3 et F4 | Deux critères opposés.
- F2 ↔ F1 : doublon inversé
- F1/F3
\`\`\``)
    expect(paires(a.propositions)).toEqual(['m1~l1 La conscience libre contre le déterminisme.', 'v1~w1 Deux critères opposés.', 'm1~v1'])
    expect(a.propositions.map((p) => p.id)).toEqual(['p1', 'p2', 'p3'])
    expect(a.propositions.every((p) => p.type === 'contradiction' && p.decision === null && p.texte === '')).toBe(true)
    expect(a).toMatchObject({ ignorees: 0, dejaExaminees: 0, auDelaContradictions: 0, sectionTrouvee: true, promptRecolle: false })
  })

  it('code inconnu, même code des deux côtés, ligne d’exemple, phrase, autre section : lignes non reconnues', () => {
    const a = analyse(`### QUESTIONS
- Une question ?
### CONTRADICTIONS
- F1 | F9 | inconnu
- F2 | F2 | même
- ${EXEMPLES.paire}
- La réponse F3 et F4 se contredisent
- F3 | F4 | bonne`)
    expect(paires(a.propositions)).toEqual(['v1~w1 bonne'])
    expect(a.ignorees).toBe(5)
  })

  it('« - aucune » (et variantes) : ni carte ni ligne non reconnue, section trouvée', () => {
    for (const l of ['- aucune', '- Aucune contradiction.']) {
      const a = analyse(`### CONTRADICTIONS\n${l}`)
      expect(a).toMatchObject({ propositions: [], ignorees: 0, sectionTrouvee: true })
    }
  })

  it('paire déjà examinée (refus, lien existant ou retiré) : écartée et comptée à part', () => {
    const etat = appliquer([lien('v1', 'w1'), lien('m1', 'v1', { supprimeLe: T })], etatApprofondir())
    const a = analyse('### CONTRADICTIONS\n- F1 | F2 | refusée\n- F3 | F4 | lien\n- F1 | F3 | retirée\n- F2 | F4 | nouvelle', etat, pairesExaminees(etat, ['l1~m1']))
    expect(paires(a.propositions)).toEqual(['l1~w1 nouvelle'])
    expect(a.dejaExaminees).toBe(3)
    expect(a.ignorees).toBe(0)
  })

  it(`au plus ${CONTRADICTIONS_MAX} cartes ; les suivantes comptées « au-delà »`, () => {
    const etat = etatApprofondir()
    const ctx = { filVert: Array.from({ length: 6 }, (_, i) => ({ code: `F${i + 1}`, reponseId: ['m1', 'm2', 'l1', 'l2', 'v1', 'w1'][i], question: '', reponse: '' })) }
    const lignes: string[] = []
    for (let i = 1; i <= 6; i++) for (let j = i + 1; j <= 6; j++) lignes.push(`- F${i} | F${j}`)
    const a = analyserContradictions(`### CONTRADICTIONS\n${lignes.join('\n')}`, ctx, etat, new Set())
    expect(a.propositions).toHaveLength(CONTRADICTIONS_MAX)
    expect(a.auDelaContradictions).toBe(15 - CONTRADICTIONS_MAX)
    expect(a.auDela).toBe(0)
  })

  it('rien de reconnu : section absente ; le texte copié recollé : promptRecolle', () => {
    expect(analyse('Je ne vois pas de contradiction.')).toMatchObject({ propositions: [], sectionTrouvee: false, promptRecolle: false })
    const prompt = construirePromptContradictions(contexteContradictions(etatApprofondir()), [])
    expect(analyse(prompt)).toMatchObject({ propositions: [], promptRecolle: true })
  })
})

describe('ecrituresContradictions et refusDeLaSession (CA-111, CA-112)', () => {
  const p = (id: string, a: string, b: string, decision: Proposition['decision'], extra: Partial<Proposition> = {}): Proposition => ({
    id,
    type: 'contradiction',
    texte: '',
    reponseVisee: a,
    autreReponse: b,
    decision,
    modifiee: false,
    ...extra,
  })

  it('chaque paire acceptée → un lien « contredit » via Approfondir, avec son « Pourquoi », dates +1 ms', () => {
    const etat = etatApprofondir()
    const app = ecrituresContradictions(
      etat,
      [p('p1', 'm1', 'l1', 'acceptee', { explication: 'Raison A' }), p('p2', 'v1', 'w1', 'rejetee'), p('p3', 'v1', 'm1', 'acceptee'), p('p4', 'w1', 'l1', null)],
      horloge(),
    )
    expect(app.ajoutees).toEqual(['l1~m1', 'm1~v1'])
    expect(app.appliquees).toBe(2)
    const fiches = app.ecritures.map((e) => e.fiche as unknown as Record<string, unknown>)
    expect(fiches.map((f) => [f.id, f.via, f.note, f.creeLe])).toEqual([
      ['l1~m1', 'approfondir', 'Raison A', '2026-12-20T10:00:00.000Z'],
      ['m1~v1', 'approfondir', undefined, '2026-12-20T10:00:00.001Z'],
    ])
  })

  it('paire empêchée (réponse supprimée, lien marqué entre-temps) : non appliquée, avec sa raison', () => {
    const e = etatApprofondir()
    const etat = appliquer([{ table: 'reponses', fiche: { ...e.reponses.get('w1')!, supprimeLe: T } }, lien('m1', 'l1')], e)
    const app = ecrituresContradictions(etat, [p('p1', 'v1', 'w1', 'acceptee'), p('p2', 'm1', 'l1', 'acceptee')], horloge())
    expect(app.ecritures).toEqual([])
    expect(app.ignorees).toEqual([
      { id: 'p1', raison: 'Une des deux réponses n’existe plus.' },
      { id: 'p2', raison: 'Elles sont déjà marquées comme contradictoires.' },
    ])
  })

  it('refus = cartes contradiction rejetées, hors « existe déjà » et hors non traitées', () => {
    expect(
      refusDeLaSession([
        p('p1', 'm1', 'l1', 'rejetee'),
        p('p2', 'w1', 'v1', 'rejetee'),
        p('p3', 'v1', 'm1', 'rejetee', { existeDeja: true }),
        p('p4', 'w1', 'l1', null),
        p('p5', 'm1', 'w1', 'acceptee'),
        { id: 'p6', type: 'question', texte: 'Q ?', decision: 'rejetee', modifiee: false },
      ]),
    ).toEqual(['l1~m1', 'v1~w1'])
  })
})
