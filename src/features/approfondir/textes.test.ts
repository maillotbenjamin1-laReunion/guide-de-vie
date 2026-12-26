import { describe, expect, it } from 'vitest'
import { etatApprofondir } from '../../test/approfondir'
import {
  annonceToutAccepte,
  ENTETE_RECHERCHE,
  etiquetteCarte,
  messageFin,
  messageFinContradictions,
  texteDejaExaminees1,
  texteDejaExaminees3,
  sujetDe,
  texteCompte,
  texteIgnorees,
  texteNonTraitees,
  texteRemplacement,
  texteTerminer,
  texteToutAccepter,
  TYPES,
} from './textes'

describe('textes d’Approfondir', () => {
  it('sujetDe : question, réponse, ou null si elle n’existe plus', () => {
    const e = etatApprofondir()
    expect(sujetDe(e, { type: 'question', id: 'libre' })).toBe('Avons-nous un libre arbitre ?')
    expect(sujetDe(e, { type: 'reponse', id: 'l1' })).toBe('Non, tout est déterminé')
    expect(sujetDe(e, { type: 'reponse', id: 'x' })).toBeNull()
    expect(sujetDe(e, { type: 'question', id: 'x' })).toBeNull()
  })

  it('étiquette de type : ce que la carte deviendra, un libellé distinct par type (retour #5, CA-115)', () => {
    expect(etiquetteCarte('precision')).toBe('Question précisée')
    expect(etiquetteCarte('question')).toBe('Nouvelle sous-question')
    expect(etiquetteCarte('question', { racine: true })).toBe('Nouvelle grande question')
    expect(etiquetteCarte('reponse')).toBe('Autre réponse possible')
    expect(etiquetteCarte('objection')).toBe('Objection')
    expect(etiquetteCarte('objection', { rang: null })).toBe('Objection')
    expect(etiquetteCarte('objection', { rang: 2 })).toBe('Objection à ta n°2')
    expect(etiquetteCarte('contradiction')).toBe('Contradiction avec ton fil vert')
    expect(etiquetteCarte('science')).toBe('Ce qu’en dit la science')
    // « racine » et « rang » ne touchent qu'à leur type.
    expect(etiquetteCarte('reponse', { racine: true, rang: 1 })).toBe('Autre réponse possible')
    expect(ENTETE_RECHERCHE).toBe('Contradiction possible')
    const tous = [...Object.values(TYPES), ENTETE_RECHERCHE, etiquetteCarte('question', { racine: true })]
    expect(new Set(tous).size).toBe(tous.length)
  })

  it('« Tout accepter » : libellé et annonce, accordés (retour #4)', () => {
    expect(texteToutAccepter('question', 4)).toBe('Tout accepter (4 questions)')
    expect(texteToutAccepter('reponse', 2)).toBe('Tout accepter (2 autres réponses)')
    expect(texteToutAccepter('objection', 3)).toBe('Tout accepter (3 objections)')
    expect(annonceToutAccepte('question', 4)).toBe('4 questions acceptées. Annulable carte par carte.')
    expect(annonceToutAccepte('objection', 1)).toBe('1 objection acceptée. Annulable carte par carte.')
  })

  it('accords', () => {
    expect(texteCompte(1, 0)).toBe('1 proposition · 0 acceptée')
    expect(texteCompte(7, 2)).toBe('7 propositions · 2 acceptées')
    expect(texteIgnorees(0, 0)).toEqual([])
    expect(texteIgnorees(1, 0)).toEqual(['1 ligne non reconnue.'])
    expect(texteIgnorees(2, 10)).toEqual(['2 lignes non reconnues.', '10 propositions de plus ignorées (50 au plus).'])
    expect(texteTerminer(0)).toBe('Terminer (0 acceptée)')
    expect(texteTerminer(3)).toBe('Terminer (3 acceptées)')
    expect(texteNonTraitees(1)).toBe('1 proposition non traitée sera abandonnée.')
    expect(texteNonTraitees(2)).toBe('2 propositions non traitées seront abandonnées.')
  })

  it('messageFin', () => {
    expect(messageFin({ appliquees: 0, ignorees: [] })).toBe('Rien ajouté')
    expect(messageFin({ appliquees: 1, ignorees: [] })).toBe('1 ajout dans ton arbre')
    expect(messageFin({ appliquees: 3, ignorees: [{ id: 'p1', raison: 'La réponse visée n’existe plus.' }] })).toBe(
      '3 ajouts dans ton arbre. 1 proposition non appliquée : La réponse visée n’existe plus',
    )
  })

  it('F5 : messages de fin avec des versions plus précises (CA-96, DP7) et confirmation de remplacement', () => {
    const D = 'Faut-il pardonner ?'
    const base = { ignorees: [], departRemplace: false, departAReponses: false }
    expect(messageFin({ ...base, appliquees: 2, precisions: 2 }, { departTexte: D, enBas: false })).toBe(
      '2 versions plus précises ajoutées juste après « Faut-il pardonner ? ».',
    )
    expect(messageFin({ ...base, appliquees: 1, precisions: 1 }, { departTexte: D, enBas: true })).toBe(
      '1 version plus précise ajoutée en bas de tes grandes questions.',
    )
    expect(messageFin({ ...base, appliquees: 3, precisions: 2, departRemplace: true }, { departTexte: D, enBas: false })).toBe(
      '2 questions créées à la place de « Faut-il pardonner ? ». 1 autre ajout dans ton arbre.',
    )
    expect(messageFin({ ...base, appliquees: 2, precisions: 2, departAReponses: true }, { departTexte: D, enBas: false })).toBe(
      '2 questions créées. « Faut-il pardonner ? » a des réponses : elle reste.',
    )
    expect(
      messageFin({ ...base, appliquees: 1, precisions: 1, ignorees: [{ id: 'x', raison: 'La réponse visée n’existe plus.' }] }, { departTexte: D, enBas: false }),
    ).toBe('1 version plus précise ajoutée juste après « Faut-il pardonner ? ». 1 proposition non appliquée : La réponse visée n’existe plus')
    // Sans version : inchangé.
    expect(messageFin({ ...base, appliquees: 2, precisions: 0 }, { departTexte: D, enBas: false })).toBe('2 ajouts dans ton arbre')
    expect(texteRemplacement(D, 2)).toBe('« Faut-il pardonner ? » sera remplacée par 2 questions. Tu retrouveras son texte dans leur historique.')
    expect(texteRemplacement(D, 1)).toBe('« Faut-il pardonner ? » sera remplacée par 1 question. Tu retrouveras son texte dans leur historique.')
  })
})

describe('textes de la recherche de contradictions (F6)', () => {
  it('sujetDe : la recherche s’appelle « Contradictions de ton fil vert » (CA-106), elle existe toujours', () => {
    expect(sujetDe(etatApprofondir(), { type: 'filvert' })).toBe('Contradictions de ton fil vert')
  })

  it('texteIgnorees : plafond de 50 propositions et plafond de 10 contradictions, chacun avec son message', () => {
    expect(texteIgnorees(0, 10)).toEqual(['10 propositions de plus ignorées (50 au plus).'])
    expect(texteIgnorees(0, 0, 3)).toEqual(['3 contradictions de plus ignorées (10 au plus).'])
    expect(texteIgnorees(1, 1, 1)).toEqual([
      '1 ligne non reconnue.',
      '1 proposition de plus ignorée (50 au plus).',
      '1 contradiction de plus ignorée (10 au plus).',
    ])
  })

  it('déjà examinées : 1/3 et 3/3, singulier et pluriel', () => {
    expect(texteDejaExaminees1(1)).toBe('1 paire déjà examinée ne te sera pas reproposée.')
    expect(texteDejaExaminees1(4)).toBe('4 paires déjà examinées ne te seront pas reproposées.')
    expect(texteDejaExaminees3(1)).toBe('1 paire déjà examinée, non reproposée.')
    expect(texteDejaExaminees3(2)).toBe('2 paires déjà examinées, non reproposées.')
  })

  it('message de fin (CA-111)', () => {
    expect(messageFinContradictions({ appliquees: 0, ignorees: [] })).toBe('Rien ajouté')
    expect(messageFinContradictions({ appliquees: 1, ignorees: [] })).toBe('1 contradiction ajoutée')
    expect(messageFinContradictions({ appliquees: 2, ignorees: [{ id: 'p3', raison: 'Une des deux réponses n’existe plus.' }] })).toBe(
      '2 contradictions ajoutées. 1 proposition non appliquée : Une des deux réponses n’existe plus',
    )
  })
})
