import { describe, expect, it } from 'vitest'
import type { EvaluationScience, NiveauScience } from '../db/types'
import { J, graphe } from '../test/graphe'
import {
  enregistrerClassement,
  ErreurAction,
  ErreurSource,
  evaluerScience,
  marquerSourceVerifiee,
  modifierReponse,
  nettoyerSources,
  type Contexte,
} from './actions'
import { classementEffectif } from './classement'
import { appliquer, type Etat } from './etat'
import { arbreFilVert, reponsesFilVert } from './filVert'
import { historiqueQuestion, historiqueReponse } from './historique'
import {
  aRevoir,
  contrairesFilVert,
  derniereModifTexte,
  evaluationCourante,
  evaluationsDe,
  infoNiveau,
  libelleOrigine,
  motResume,
  niveauCourant,
  niveauDepuisTexte,
  NIVEAUX,
  nouveauxContraires,
  resumeFilVert,
  sourcesAffichables,
  texteLigneResume,
  urlVerification,
} from './science'

let n = 0
const horloge = (jour: number, heure = 10): Contexte => ({ maintenant: () => J(jour, heure), nouvelId: () => `id-${jour}-${heure}-${n++}` })

/** Q1 : a1 (n°1), a2 ; Q2 : b1 (n°1) ; sous a2 (branche non retenue) : Q3 : c1. */
const base = () => graphe({ racines: ['Q1', 'Q2'], reponses: { Q1: ['a1', 'a2'], Q2: ['b1'], Q3: ['c1'] }, sous: { a2: ['Q3'] } })

const evaluer = (etat: Etat, id: string, niveau: NiveauScience, jour = 10, heure = 10, extra: Partial<{ justification: string }> = {}) =>
  appliquer(evaluerScience(etat, 'reponse', id, { niveau, justification: extra.justification ?? '', sources: [] }, horloge(jour, heure)), etat)

const fiche = (p: Partial<EvaluationScience> & { id: string; creeLe: string }): EvaluationScience => ({
  cible: 'reponse',
  cibleId: 'a1',
  niveau: 'debattu',
  justification: '',
  sources: [],
  origine: 'manuel',
  ...p,
})

describe('NIVEAUX', () => {
  it('7 niveaux dans l’ordre de l’échelle, avec libellés détaillé et court', () => {
    expect(NIVEAUX.map((x) => x.code)).toEqual(['etabli', 'soutenu', 'debattu', 'hypothese', 'contraire', 'hors_science', 'non_evalue'])
    expect(infoNiveau('soutenu')).toMatchObject({ libelle: 'Bien soutenu', court: 'Soutenu', jauge: 3 })
    expect(infoNiveau('contraire')).toMatchObject({ libelle: 'Contredit par les preuves', court: 'Contredit', jauge: 0 })
    // Hors science : pas un barreau de la jauge (SPEC F2 « Échelle retenue »).
    expect(infoNiveau('hors_science').jauge).toBeNull()
    expect(infoNiveau('etabli').exemple).toMatch(/feu/)
    expect(infoNiveau('hors_science').exemple).toMatch(/sens/)
    expect(infoNiveau('inconnu' as NiveauScience).code).toBe('non_evalue')
  })
})

describe('évaluation courante', () => {
  it('« Non évalué » sans évaluation ; sinon la plus récente', () => {
    let e = base()
    expect(niveauCourant(e, 'a1')).toBe('non_evalue')
    expect(evaluationCourante(e, 'a1')).toBeUndefined()
    e = evaluer(e, 'a1', 'hypothese', 10)
    e = evaluer(e, 'a1', 'debattu', 11)
    expect(niveauCourant(e, 'a1')).toBe('debattu')
    expect(evaluationsDe(e, 'a1').map((x) => x.niveau)).toEqual(['hypothese', 'debattu'])
  })

  it('après fusion de deux évaluations à la même date : le plus grand id l’emporte (même résultat partout)', () => {
    const d = J(10)
    const x = fiche({ id: 'b', creeLe: d, niveau: 'etabli' })
    const y = fiche({ id: 'a', creeLe: d, niveau: 'hypothese' })
    const e1 = appliquer([{ table: 'evaluationsScience', fiche: x }, { table: 'evaluationsScience', fiche: y }], base())
    const e2 = appliquer([{ table: 'evaluationsScience', fiche: y }, { table: 'evaluationsScience', fiche: x }], base())
    expect(niveauCourant(e1, 'a1')).toBe('etabli')
    expect(niveauCourant(e2, 'a1')).toBe('etabli')
  })

  it('compare les instants, pas les chaînes (fuseaux différents)', () => {
    const e = appliquer(
      [
        { table: 'evaluationsScience', fiche: fiche({ id: 'x', creeLe: '2026-12-10T12:00:00+02:00', niveau: 'etabli' }) },
        { table: 'evaluationsScience', fiche: fiche({ id: 'y', creeLe: '2026-12-10T11:00:00Z', niveau: 'hypothese' }) },
      ],
      base(),
    )
    expect(niveauCourant(e, 'a1')).toBe('hypothese')
  })
})

describe('evaluerScience (CA-S2)', () => {
  it('ajoute une nouvelle évaluation à chaque fois (ajout seul), sans toucher au classement (CA-S4)', () => {
    let e = base()
    const avant = classementEffectif(e, 'Q1')
    const filVertAvant = [...reponsesFilVert(e)]
    e = evaluer(e, 'a1', 'debattu', 10)
    e = evaluer(e, 'a1', 'contraire', 11)
    expect(e.evaluationsScience.size).toBe(2)
    expect(classementEffectif(e, 'Q1')).toEqual(avant)
    expect([...reponsesFilVert(e)]).toEqual(filVertAvant)
    expect(arbreFilVert(e).racines).toEqual(arbreFilVert(base()).racines)
  })

  it('écrit le niveau, la justification nettoyée, les sources, l’origine et une date', () => {
    const w = evaluerScience(
      base(),
      'reponse',
      'a1',
      { niveau: 'etabli', justification: '  Massif.  ', sources: [{ texte: ' Goff, 2019 ', url: ' https://exemple.org/a ' }, { texte: '', url: '' }] },
      horloge(10),
    )
    expect(w).toHaveLength(1)
    expect(w[0].table).toBe('evaluationsScience')
    expect(w[0].fiche).toMatchObject({
      cible: 'reponse',
      cibleId: 'a1',
      niveau: 'etabli',
      justification: 'Massif.',
      sources: [{ texte: 'Goff, 2019', url: 'https://exemple.org/a', verifiee: true }],
      origine: 'manuel',
      creeLe: J(10),
    })
  })

  it('refuse un lien qui n’est pas http(s), en indiquant la source fautive', () => {
    for (const url of ['javascript:alert(1)', 'data:text/html,x', 'file:///etc', 'ftp://x.org', 'exemple.org']) {
      let err: unknown
      try {
        evaluerScience(base(), 'reponse', 'a1', { niveau: 'etabli', justification: '', sources: [{ texte: 'ok' }, { texte: 'x', url }] }, horloge(10))
      } catch (e) {
        err = e
      }
      expect(err).toBeInstanceOf(ErreurSource)
      expect((err as ErreurSource).index).toBe(1)
      expect((err as Error).message).toBe('Le lien doit commencer par https:// ou http://')
    }
  })

  it('une source sans texte prend son lien comme texte ; une source reprise garde son état « vérifiée »', () => {
    expect(nettoyerSources([{ texte: '', url: 'https://a.org' }, { texte: 'IA', verifiee: false }])).toEqual([
      { texte: 'https://a.org', url: 'https://a.org', verifiee: true },
      { texte: 'IA', verifiee: false },
    ])
  })

  it('refuse un niveau inconnu, une réponse supprimée ou inexistante', () => {
    expect(() => evaluerScience(base(), 'reponse', 'a1', { niveau: 'vrai' as NiveauScience, justification: '', sources: [] })).toThrow(ErreurAction)
    expect(() => evaluerScience(base(), 'reponse', 'zz', { niveau: 'etabli', justification: '', sources: [] })).toThrow("Cette réponse n'existe plus.")
    expect(() => evaluerScience(base(), 'astuce', 'zz', { niveau: 'etabli', justification: '', sources: [] })).toThrow("Cette astuce n'existe plus.")
  })

  it('« Non évalué » sans évaluation : rien à écrire ; après une évaluation : remise à zéro datée', () => {
    expect(evaluerScience(base(), 'reponse', 'a1', { niveau: 'non_evalue', justification: '', sources: [] }, horloge(10))).toEqual([])
    let e = evaluer(base(), 'a1', 'etabli', 10)
    e = evaluer(e, 'a1', 'non_evalue', 11)
    expect(niveauCourant(e, 'a1')).toBe('non_evalue')
    expect(evaluationsDe(e, 'a1')).toHaveLength(2)
  })

  it('le même niveau peut être réenregistré (redate l’évaluation)', () => {
    let e = evaluer(base(), 'a1', 'etabli', 10)
    e = evaluer(e, 'a1', 'etabli', 11)
    expect(evaluationsDe(e, 'a1')).toHaveLength(2)
  })

  it('reste la plus récente même si l’horloge a reculé', () => {
    let e = evaluer(base(), 'a1', 'etabli', 12)
    e = evaluer(e, 'a1', 'hypothese', 10)
    expect(niveauCourant(e, 'a1')).toBe('hypothese')
    expect(evaluationCourante(e, 'a1')!.creeLe).toBe('2026-12-12T10:00:00.001Z')
  })
})

describe('marquerSourceVerifiee (CA-S6)', () => {
  const avecSourceIA = () =>
    appliquer(
      [
        {
          table: 'evaluationsScience',
          fiche: fiche({
            id: 'ev1',
            creeLe: J(10),
            origine: 'ia',
            justification: 'J',
            sources: [
              { texte: 'A', verifiee: true },
              { texte: 'B', verifiee: false },
            ],
          }),
        },
      ],
      base(),
    )

  it('nouvelle évaluation datée, source marquée vérifiée, le reste inchangé ; l’ancienne reste intacte', () => {
    const e0 = avecSourceIA()
    const e = appliquer(marquerSourceVerifiee(e0, 'a1', 1, horloge(11)), e0)
    expect(evaluationsDe(e, 'a1')).toHaveLength(2)
    expect(e.evaluationsScience.get('ev1')!.sources[1].verifiee).toBe(false)
    expect(evaluationCourante(e, 'a1')).toMatchObject({
      niveau: 'debattu',
      justification: 'J',
      origine: 'ia',
      creeLe: J(11),
      sources: [
        { texte: 'A', verifiee: true },
        { texte: 'B', verifiee: true },
      ],
    })
    // Historique : « source vérifiée ».
    expect(historiqueReponse(e, 'a1').find((x) => x.type === 'science')).toMatchObject({ sourcesVerifiees: 1, precedent: 'debattu' })
  })

  it('déjà vérifiée : rien ; source ou évaluation absente : erreur', () => {
    expect(marquerSourceVerifiee(avecSourceIA(), 'a1', 0, horloge(11))).toEqual([])
    expect(() => marquerSourceVerifiee(avecSourceIA(), 'a1', 5, horloge(11))).toThrow(ErreurAction)
    expect(() => marquerSourceVerifiee(base(), 'a1', 0, horloge(11))).toThrow(ErreurAction)
  })
})

describe('aRevoir (CA-S3)', () => {
  it('vrai quand le texte a changé après l’évaluation, faux si seul le « pourquoi » a changé', () => {
    let e = evaluer(base(), 'a1', 'etabli', 10)
    expect(aRevoir(e, 'a1')).toBe(false)
    e = appliquer(modifierReponse(e, 'a1', { texte: 'Réponse a1', pourquoi: 'parce que' }, horloge(11)), e)
    expect(aRevoir(e, 'a1')).toBe(false)
    e = appliquer(modifierReponse(e, 'a1', { texte: 'Nouveau texte', pourquoi: 'parce que' }, horloge(12)), e)
    expect(derniereModifTexte(e, 'a1')).toBe(J(12))
    expect(aRevoir(e, 'a1')).toBe(true)
    // Réévaluer (même niveau) efface la mention.
    e = evaluer(e, 'a1', 'etabli', 13)
    expect(aRevoir(e, 'a1')).toBe(false)
  })

  it('faux sans évaluation ou après une remise à « Non évalué »', () => {
    let e = appliquer(modifierReponse(base(), 'a1', { texte: 'Autre', pourquoi: '' }, horloge(11)), base())
    expect(aRevoir(e, 'a1')).toBe(false)
    e = evaluer(e, 'a1', 'etabli', 10, 9)
    expect(aRevoir(e, 'a1')).toBe(true)
    e = evaluer(e, 'a1', 'non_evalue', 12)
    expect(aRevoir(e, 'a1')).toBe(false)
  })
})

describe('sources affichables', () => {
  it('retire au rendu tout lien qui n’est pas http(s), garde le texte', () => {
    expect(
      sourcesAffichables([
        { texte: 'a', url: 'https://ok.org', verifiee: true },
        { texte: 'b', url: 'javascript:alert(1)', verifiee: false },
        { texte: 'c', verifiee: true },
      ]),
    ).toEqual([
      { texte: 'a', url: 'https://ok.org', verifiee: true },
      { texte: 'b', verifiee: false },
      { texte: 'c', verifiee: true },
    ])
  })

  it('« Vérifier » ouvre Google Scholar sur le texte de la source (encodé)', () => {
    expect(urlVerification(" Goff, Galileo's Error & co, 2019 ")).toBe(
      'https://scholar.google.com/scholar?q=Goff%2C%20Galileo\'s%20Error%20%26%20co%2C%202019',
    )
  })

  it('libellés d’origine', () => {
    expect(libelleOrigine('manuel')).toBe('par toi')
    expect(libelleOrigine('ia')).toBe('proposé par l’IA')
    expect(libelleOrigine('ia_modifiee')).toBe('proposé par l’IA, modifié par toi')
  })
})

describe('résumé « Ta vérité » (CA-S8)', () => {
  it('seulement les niveaux présents, dans l’ordre de l’échelle, sur les réponses du fil vert', () => {
    let e = graphe({ racines: ['Q1', 'Q2', 'Q3', 'Q4'], reponses: { Q1: ['a1'], Q2: ['b1'], Q3: ['c1'], Q4: ['d1', 'd2'] }, sous: {} })
    e = evaluer(e, 'c1', 'hors_science', 10)
    e = evaluer(e, 'a1', 'etabli', 10)
    e = evaluer(e, 'b1', 'etabli', 10)
    // d2 n'est pas dans le fil vert : son niveau ne compte pas.
    e = evaluer(e, 'd2', 'contraire', 10)
    expect(resumeFilVert(e)).toEqual({
      total: 4,
      lignes: [
        { niveau: 'etabli', nombre: 2 },
        { niveau: 'hors_science', nombre: 1 },
        { niveau: 'non_evalue', nombre: 1 },
      ],
    })
  })

  it('fil vert vide : aucune ligne', () => {
    expect(resumeFilVert(graphe({ racines: ['Q1'], reponses: {}, sous: {} }))).toEqual({ total: 0, lignes: [] })
  })

  it('accords au singulier et au pluriel', () => {
    expect(texteLigneResume({ niveau: 'etabli', nombre: 3 })).toBe('3 établies')
    expect(texteLigneResume({ niveau: 'soutenu', nombre: 1 })).toBe('1 bien soutenue')
    expect(texteLigneResume({ niveau: 'hypothese', nombre: 2 })).toBe('2 hypothèses')
    expect(texteLigneResume({ niveau: 'contraire', nombre: 1 })).toBe('1 contredite par les preuves')
    expect(texteLigneResume({ niveau: 'hors_science', nombre: 5 })).toBe('5 hors science')
    expect(texteLigneResume({ niveau: 'non_evalue', nombre: 2 })).toBe('2 non évaluées')
    expect(motResume('debattu', 4)).toBe('débattues')
  })
})

describe('avertissement doux (CA-S9)', () => {
  it('nouvelle évaluation « contraire » d’une réponse du fil vert', () => {
    const avant = base()
    const apres = evaluer(avant, 'a1', 'contraire', 10)
    expect(nouveauxContraires(avant, apres)).toEqual(['a1'])
    expect(contrairesFilVert(apres)).toEqual(new Set(['a1']))
    // Déjà contraire : pas de nouvel avertissement.
    expect(nouveauxContraires(apres, evaluer(apres, 'a1', 'contraire', 11))).toEqual([])
  })

  it('réponse hors fil vert évaluée « contraire » : rien ; puis elle devient n°1 : avertissement', () => {
    const avant = base()
    const e = evaluer(avant, 'a2', 'contraire', 10)
    expect(nouveauxContraires(avant, e)).toEqual([])
    const apres = appliquer(enregistrerClassement(e, 'Q1', { ordre: ['a2', 'a1', '?'], ecartees: [] }, '', horloge(11)), e)
    expect(nouveauxContraires(e, apres)).toEqual(['a2'])
  })
})

describe('historique (CA-S2)', () => {
  it('les évaluations apparaissent dans l’historique de la réponse et de la question, avec le niveau précédent', () => {
    let e = evaluer(base(), 'a1', 'hypothese', 10)
    e = evaluer(e, 'a1', 'debattu', 11)
    const hr = historiqueReponse(e, 'a1').filter((x) => x.type === 'science')
    expect(hr.map((x) => [x.niveau, x.precedent])).toEqual([
      ['debattu', 'hypothese'],
      ['hypothese', undefined],
    ])
    const hq = historiqueQuestion(e, 'Q1')
    expect(hq.slice(0, 2).map((x) => x.type)).toEqual(['science', 'science'])
    expect(hq[0]).toMatchObject({ reponseId: 'a1', texte: 'Réponse a1', niveau: 'debattu', origine: 'manuel' })
  })
})

describe('niveauDepuisTexte (pour Approfondir)', () => {
  it.each([
    ['Établi', 'etabli'],
    ['ETABLI', 'etabli'],
    ['consensus scientifique', 'etabli'],
    ['Bien soutenu', 'soutenu'],
    ['Soutenu', 'soutenu'],
    ['Débattu', 'debattu'],
    ['controversé', 'debattu'],
    ['Hypothèse', 'hypothese'],
    ['spéculatif', 'hypothese'],
    ['Contredit par les preuves', 'contraire'],
    ['réfuté', 'contraire'],
    ['Hors du champ de la science', 'hors_science'],
    ['question philosophique', 'hors_science'],
    ['Non évalué', 'non_evalue'],
  ] as const)('« %s » → %s', (texte, attendu) => {
    expect(niveauDepuisTexte(texte)).toBe(attendu)
  })

  it('rien de reconnu → null (« incertain » n’est pas « certain »)', () => {
    expect(niveauDepuisTexte('plutôt probable')).toBeNull()
    expect(niveauDepuisTexte('incertain')).toBeNull()
    expect(niveauDepuisTexte('   ')).toBeNull()
  })
})
