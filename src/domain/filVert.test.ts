import { describe, expect, it } from 'vitest'
import { JSNP, RACINE } from '../db/types'
import { graphe } from '../test/graphe'
import { construireEtat } from './etat'
import {
  arbreFilVert,
  bilanFilVert,
  cheminFilVert,
  placeFilVert,
  questionDansFilVert,
  questionsPlusLoin,
  questionsOuvertes,
  estMasqueDansLArbre,
  enfantsAffiches,
  reponsesFilVert,
  type NoeudDeveloppe,
  type NoeudFilVert,
} from './filVert'

describe('placeFilVert (emplacement canonique, partagé avec l’étape 8)', () => {
  it('descend seulement par les n°1 ; branche non retenue hors fil vert (CA-23)', () => {
    const etat = graphe({
      racines: ['A'],
      reponses: { A: ['a1', 'a2'], B: ['b1'], C: ['c1'] },
      sous: { a1: ['B'], a2: ['C'] },
    })
    expect(questionDansFilVert(etat, 'A')).toBe(true)
    expect(questionDansFilVert(etat, 'B')).toBe(true)
    expect(questionDansFilVert(etat, 'C')).toBe(false) // sous a2, qui n'est pas n°1
    expect([...reponsesFilVert(etat)]).toEqual(['a1', 'b1'])
    expect(reponsesFilVert(etat).has('c1')).toBe(false) // n°1 de C, mais branche non retenue
  })

  it('« Je ne sais pas encore » en tête : la question est dans le fil vert, ses sous-questions non (CA-21)', () => {
    const etat = graphe({
      racines: ['A'],
      reponses: { A: ['a1'], B: ['b1'] },
      sous: { a1: ['B'] },
      classements: { A: { ordre: [JSNP, 'a1'] } },
    })
    expect(questionDansFilVert(etat, 'A')).toBe(true)
    expect(questionDansFilVert(etat, 'B')).toBe(false)
    expect(reponsesFilVert(etat).size).toBe(0)
  })

  it('pont : développée à l’endroit le plus proche des grandes questions', () => {
    const etat = graphe({
      racines: ['A', 'E'],
      reponses: { A: ['a1'], B: ['b1'], C: ['c1'], E: ['e1'] },
      sous: { a1: ['B'], b1: ['C'], e1: ['C'] },
    })
    expect(placeFilVert(etat).place.get('C')).toBe('e1')
    expect(placeFilVert(etat).place.get('A')).toBe(RACINE)
  })

  it('boucle après fusion : se termine, chaque question une seule fois', () => {
    const etat = graphe({
      racines: ['A'],
      reponses: { A: ['a1'], B: ['b1'] },
      sous: { a1: ['B'], b1: ['A'] },
    })
    expect([...placeFilVert(etat).place.keys()]).toEqual(['A', 'B'])
    expect([...reponsesFilVert(etat)]).toEqual(['a1', 'b1'])
  })

  it('calculé une fois par état', () => {
    const etat = graphe({ racines: ['A'], reponses: { A: [] }, sous: {} })
    expect(placeFilVert(etat)).toBe(placeFilVert(etat))
  })
})

/** Forme lisible d'un nœud : « A:a1[B:b1[], ↔C] », « A:? » pour « Je ne sais pas encore ». */
function forme(n: NoeudFilVert): string {
  if (n.type === 'renvoi') return `↔${n.questionId}`
  const tete = `${n.questionId}:${n.reponseId ?? '?'}`
  return n.enfants.length ? `${tete}[${n.enfants.map(forme).join(', ')}]` : tete
}
const formes = (etat: ReturnType<typeof graphe>) => arbreFilVert(etat).racines.map(forme)

describe('arbreFilVert (arbre affiché, SPEC §4 étape 3)', () => {
  it('grandes questions dans l’ordre, n°1, sous-questions de la n°1 dans leur ordre (CA-31)', () => {
    const etat = graphe({
      racines: ['A', 'E'],
      reponses: { A: ['a1', 'a2'], B: ['b1'], C: ['c1'], D: ['d1'], E: [] },
      sous: { a1: ['B', 'C'], b1: ['D'] },
    })
    expect(formes(etat)).toEqual(['A:a1[B:b1[D:d1], C:c1]', 'E:?'])
    const a = arbreFilVert(etat).racines[0]
    expect(a.parent).toBe(RACINE)
    expect((a.enfants[0] as NoeudDeveloppe).parent).toBe('a1')
  })

  it('« Je ne sais pas encore » en tête : « ? » et la branche s’arrête là (CA-32)', () => {
    const etat = graphe({
      racines: ['A'],
      reponses: { A: ['a1'], B: ['b1'] },
      sous: { a1: ['B'] },
      classements: { A: { ordre: [JSNP, 'a1'] } },
    })
    expect(formes(etat)).toEqual(['A:?'])
  })

  it('branche non retenue : les sous-questions d’une réponse qui n’est pas n°1 n’apparaissent pas', () => {
    const etat = graphe({
      racines: ['A'],
      reponses: { A: ['a1', 'a2'], B: ['b1'], C: ['c1'] },
      sous: { a1: ['B'], a2: ['C'] },
    })
    expect(formes(etat)).toEqual(['A:a1[B:b1]'])
    expect(arbreFilVert(etat).developpees.has('C')).toBe(false)
  })

  it('réponse écartée ou n°1 qui change : l’arbre suit le classement courant', () => {
    const etat = graphe({
      racines: ['A'],
      reponses: { A: ['a1', 'a2'], B: ['b1'], C: ['c1'] },
      sous: { a1: ['B'], a2: ['C'] },
      classements: { A: { ordre: ['a2', JSNP], ecartees: ['a1'] } },
    })
    expect(formes(etat)).toEqual(['A:a2[C:c1]'])
  })

  it('question partagée : développée une seule fois, à l’endroit le plus proche des grandes questions (CA-33)', () => {
    // C est sous b1 (niveau 3) et sous e1 (niveau 2) : développée sous e1, même si E vient après A à l’écran.
    const etat = graphe({
      racines: ['A', 'E'],
      reponses: { A: ['a1'], B: ['b1'], C: ['c1'], D: ['d1'], E: ['e1'] },
      sous: { a1: ['B'], b1: ['C'], c1: ['D'], e1: ['C'] },
    })
    expect(formes(etat)).toEqual(['A:a1[B:b1[↔C]]', 'E:e1[C:c1[D:d1]]'])
    const renvoi = (arbreFilVert(etat).racines[0].enfants[0] as NoeudDeveloppe).enfants[0]
    expect(renvoi).toEqual({ type: 'renvoi', questionId: 'C', parent: 'b1', developpeeSous: 'e1' })
  })

  it('grande question aussi rangée sous une réponse : développée dans les grandes questions, renvoi ailleurs', () => {
    const etat = graphe({
      racines: ['A', 'E'],
      reponses: { A: ['a1'], E: ['e1'] },
      sous: { a1: ['E'] },
    })
    expect(formes(etat)).toEqual(['A:a1[↔E]', 'E:e1'])
    expect((arbreFilVert(etat).racines[0].enfants[0] as { developpeeSous: string }).developpeeSous).toBe(RACINE)
  })

  it('pont au même niveau : la première dans l’ordre de l’Accueil gagne', () => {
    const etat = graphe({
      racines: ['A', 'E'],
      reponses: { A: ['a1'], C: ['c1'], E: ['e1'] },
      sous: { a1: ['C'], e1: ['C'] },
    })
    expect(formes(etat)).toEqual(['A:a1[C:c1]', 'E:e1[↔C]'])
  })

  it('boucle après fusion : se termine, la question déjà vue est en renvoi (CA-34)', () => {
    const etat = graphe({
      racines: ['A'],
      reponses: { A: ['a1'], B: ['b1'], C: ['c1'] },
      sous: { a1: ['B'], b1: ['C'], c1: ['A', 'B'] },
    })
    expect(formes(etat)).toEqual(['A:a1[B:b1[C:c1[↔A, ↔B]]]'])
  })

  it('boucle entre deux questions qui ne sont pas des grandes questions', () => {
    const etat = graphe({
      racines: ['A'],
      reponses: { A: ['a1'], B: ['b1'], C: ['c1'] },
      sous: { a1: ['B'], b1: ['C'], c1: ['B'] },
    })
    expect(formes(etat)).toEqual(['A:a1[B:b1[C:c1[↔B]]]'])
  })

  it('question supprimée ou rangement retiré : absente de l’arbre', () => {
    const base = graphe({ racines: ['A'], reponses: { A: ['a1'], B: ['b1'], C: [] }, sous: { a1: ['B', 'C'] } })
    const supprime = '2026-12-03T00:00:00.000Z'
    const etat = construireEtat({
      questions: [...base.questions.values()].map((q) => (q.id === 'B' ? { ...q, supprimeLe: supprime } : q)),
      reponses: [...base.reponses.values()],
      reponseVersions: [...base.reponseVersions.values()],
      classementVersions: [...base.classementVersions.values()],
      rattachements: [...base.rattachements.values()].map((r) => (r.questionId === 'C' ? { ...r, supprimeLe: supprime } : r)),
    })
    expect(formes(etat)).toEqual(['A:a1'])
  })

  it('aucune grande question : arbre vide, bilan à zéro', () => {
    const etat = graphe({ racines: [], reponses: {}, sous: {} })
    expect(arbreFilVert(etat).racines).toEqual([])
    expect(bilanFilVert(etat)).toEqual({ reponses: 0, jsnp: 0, pasRepondues: 0 })
  })

  it('calculé une fois par état', () => {
    const etat = graphe({ racines: ['A'], reponses: { A: [] }, sous: {} })
    expect(arbreFilVert(etat)).toBe(arbreFilVert(etat))
  })
})

describe('questionsPlusLoin (« N questions plus loin », CA-31)', () => {
  it('compte les questions différentes sous le nœud, renvois compris, sans le nœud lui-même', () => {
    const etat = graphe({
      racines: ['A', 'E'],
      reponses: { A: ['a1'], B: ['b1'], C: ['c1'], D: ['d1'], E: ['e1'], F: ['f1'] },
      sous: { a1: ['B'], b1: ['C', 'D'], c1: ['D', 'F', 'A'], e1: ['F'] },
    })
    const { developpees } = arbreFilVert(etat)
    // Sous B : C, D (développées), puis D (renvoi, déjà comptée), F (renvoi : développée sous e1), A (renvoi = boucle).
    expect(questionsPlusLoin(developpees.get('B')!, etat)).toBe(4)
    expect(questionsPlusLoin(developpees.get('A')!, etat)).toBe(4) // B, C, D, F (A elle-même exclue)
    expect(questionsPlusLoin(developpees.get('D')!, etat)).toBe(0)
  })

  it('« Je ne sais pas encore » : 0', () => {
    const etat = graphe({ racines: ['A'], reponses: { A: [] }, sous: {} })
    expect(questionsPlusLoin(arbreFilVert(etat).racines[0], etat)).toBe(0)
  })
})

describe('questions encore ouvertes (décision de B, CA-32)', () => {
  /** A (n°1 a1) → B (ouverte), C (n°1 c1) → D (ouverte) ; E (ouverte, grande question) ; renvoi vers B sous e… */
  const etat = () =>
    graphe({
      racines: ['A', 'E', 'G'],
      reponses: { A: ['a1'], B: [], C: ['c1'], D: [], E: [], G: ['g1'] },
      sous: { a1: ['B', 'C'], c1: ['D'], g1: ['B'] },
    })

  it('listées une fois, dans l’ordre de l’arbre ; leur nombre est celui du bilan', () => {
    const e = etat()
    expect(questionsOuvertes(e).map((n) => n.questionId)).toEqual(['B', 'D', 'E'])
    const b = bilanFilVert(e)
    expect(questionsOuvertes(e)).toHaveLength(b.jsnp + b.pasRepondues)
  })

  it('masquées dans l’arbre, renvois vers elles compris ; « plus loin » ne les compte pas', () => {
    const e = etat()
    const { developpees, racines } = arbreFilVert(e)
    expect(racines.filter((n) => !estMasqueDansLArbre(e, n)).map((n) => n.questionId)).toEqual(['A', 'G'])
    expect(enfantsAffiches(e, developpees.get('A')!).map((n) => n.questionId)).toEqual(['C'])
    // Sous G : seul un renvoi vers B (ouverte) : masqué.
    expect(enfantsAffiches(e, developpees.get('G')!)).toEqual([])
    expect(questionsPlusLoin(developpees.get('A')!, e)).toBe(1) // C seulement (B et D sont ouvertes)
    expect(questionsPlusLoin(developpees.get('G')!, e)).toBe(0)
  })

  it('dans une branche : seulement celles sous la question d’entrée', () => {
    const e = etat()
    expect(questionsOuvertes(e, arbreFilVert(e).developpees.get('C')).map((n) => n.questionId)).toEqual(['D'])
  })
})

describe('cheminFilVert (fil d’Ariane d’une branche)', () => {
  it('remonte les emplacements canoniques jusqu’à la grande question', () => {
    const etat = graphe({
      racines: ['A', 'E'],
      reponses: { A: ['a1'], B: ['b1'], C: ['c1'], E: ['e1'] },
      sous: { a1: ['B'], b1: ['C'], e1: ['C'] },
    })
    expect(cheminFilVert(etat, 'B')).toEqual(['A', 'B'])
    expect(cheminFilVert(etat, 'C')).toEqual(['E', 'C']) // emplacement canonique, pas le plus long chemin
    expect(cheminFilVert(etat, 'A')).toEqual(['A'])
  })

  it('question hors fil vert ou inconnue : vide', () => {
    const etat = graphe({ racines: ['A'], reponses: { A: ['a1', 'a2'], C: [] }, sous: { a2: ['C'] } })
    expect(cheminFilVert(etat, 'C')).toEqual([])
    expect(cheminFilVert(etat, 'inconnue')).toEqual([])
  })

  it('boucle : se termine', () => {
    const etat = graphe({ racines: ['A'], reponses: { A: ['a1'], B: ['b1'] }, sous: { a1: ['B'], b1: ['A'] } })
    expect(cheminFilVert(etat, 'B')).toEqual(['A', 'B'])
  })
})

describe('bilanFilVert (CA-35, CA-60)', () => {
  it('compte les réponses n°1, les « je ne sais pas » et les pas encore répondues du fil vert, une fois chacune', () => {
    const etat = graphe({
      racines: ['A', 'E', 'G'],
      reponses: { A: ['a1', 'a2'], B: ['b1'], C: [], D: ['d1'], E: ['e1'], G: ['g1'] },
      // C partagée (une fois), D sous une réponse non retenue (hors bilan), G en « ? ».
      sous: { a1: ['B', 'C'], e1: ['C'], a2: ['D'] },
      classements: { G: { ordre: [JSNP, 'g1'] } },
    })
    // a1, b1, e1 ; G en « ? » avec une réponse ; C sans aucune réponse.
    expect(bilanFilVert(etat)).toEqual({ reponses: 3, jsnp: 1, pasRepondues: 1 })
  })

  it('réponses toutes écartées : « je ne sais pas » ; réponses toutes supprimées : pas encore répondue', () => {
    const base = graphe({
      racines: ['A', 'B'],
      reponses: { A: ['a1'], B: ['b1'] },
      sous: {},
      classements: { A: { ordre: [JSNP], ecartees: ['a1'] } },
    })
    const etat = construireEtat({
      questions: [...base.questions.values()],
      reponses: [...base.reponses.values()].map((r) => (r.id === 'b1' ? { ...r, supprimeLe: '2026-12-03T00:00:00.000Z' } : r)),
      reponseVersions: [...base.reponseVersions.values()],
      classementVersions: [...base.classementVersions.values()],
      rattachements: [...base.rattachements.values()],
    })
    expect(bilanFilVert(etat)).toEqual({ reponses: 0, jsnp: 1, pasRepondues: 1 })
  })
})

describe('performance (grand arbre)', () => {
  it('2 000 questions : arbre, bilan et « plus loin » en un temps raisonnable, chaîne profonde sans débordement', () => {
    // 20 grandes questions × 99 descendants : arbre large ; plus une chaîne de 2 000 niveaux.
    const racines: string[] = []
    const reponses: Record<string, string[]> = {}
    const sous: Record<string, string[]> = {}
    for (let g = 0; g < 20; g++) {
      const r = `G${g}`
      racines.push(r)
      let file = [r]
      let n = 0
      while (n < 99) {
        const suivante: string[] = []
        for (const q of file) {
          reponses[q] = [`${q}r`]
          sous[`${q}r`] = []
          for (let k = 0; k < 3 && n < 99; k++, n++) {
            const s = `${r}_${n}`
            sous[`${q}r`].push(s)
            suivante.push(s)
          }
        }
        file = suivante
      }
      for (const q of file) reponses[q] ??= [`${q}r`]
      // Ponts : chaque grande question renvoie vers la suivante (renvois).
      sous[`${r}r`].push(`G${(g + 1) % 20}_5`)
    }
    let t0 = performance.now()
    const large = graphe({ racines, reponses, sous })
    const construction = performance.now() - t0
    t0 = performance.now()
    const a = arbreFilVert(large)
    const total = a.racines.reduce((s, n) => s + questionsPlusLoin(n, large), 0)
    const b = bilanFilVert(large)
    const duree = performance.now() - t0
    expect(a.developpees.size).toBe(2000)
    expect(b.reponses).toBe(2000)
    expect(total).toBe(20 * 100) // 99 descendants + 1 renvoi par grande question
    expect(duree).toBeLessThan(Math.max(200, construction))

    const chaineRep: Record<string, string[]> = {}
    const chaineSous: Record<string, string[]> = {}
    for (let i = 0; i < 2000; i++) {
      chaineRep[`Q${i}`] = [`R${i}`]
      if (i < 1999) chaineSous[`R${i}`] = [`Q${i + 1}`]
    }
    chaineSous.R1999 = ['Q0'] // boucle tout en bas
    const chaine = graphe({ racines: ['Q0'], reponses: chaineRep, sous: chaineSous })
    expect(arbreFilVert(chaine).developpees.size).toBe(2000)
    expect(questionsPlusLoin(arbreFilVert(chaine).racines[0], chaine)).toBe(1999)
    expect(cheminFilVert(chaine, 'Q1999')).toHaveLength(2000)
  })
})
