import { describe, expect, it } from 'vitest'
import { RACINE } from '../db/types'
import { appliquer, construireEtat, type Donnees } from './etat'
import { deplacerGrandeQuestion, renommerQuestion, suppressionQuestion, type Contexte } from './actions'
import { grandesQuestions } from './questions'
import { construireExport, donneesDepuisEtat, fusionner, lireFichier, serialiser } from './sauvegarde'
import { DATE_SEED, fichesSeed, GRANDES_QUESTIONS_DEPART } from './seed'

const SPEC = [
  "Qu'est-ce que la vie ?",
  "L'être humain n'est-il qu'une machine biologique ?",
  "Qu'est-ce que la conscience ?",
  'Avons-nous un libre arbitre ?',
  "D'où vient l'univers ?",
  'Le hasard existe-t-il ?',
  "Comment sait-on qu'une chose est vraie ?",
  'Comment bien vivre ?',
  "Qu'est-ce que le bonheur ?",
  'Comment bien vivre avec les autres ?',
  'Comment prendre soin de son corps et de sa santé ?',
  'Comment fonctionne la société ?',
  'La vie a-t-elle un sens ?',
  'Que penser de la mort ?',
]

const vide = (): Donnees => ({
  questions: [],
  rattachements: [],
  reponses: [],
  reponseVersions: [],
  classementVersions: [],
  contradictions: [],
  astuces: [],
  soutiens: [],
  evaluationsScience: [],
  idees: [],
  tags: [],
  questionTags: [],
})
const appareilNeuf = (): Donnees => ({ ...vide(), ...fichesSeed() })
const ctx = (maintenant: string): Contexte => ({ maintenant: () => maintenant, nouvelId: () => 'id' })

describe('grandes questions de départ (SPEC §4)', () => {
  it('les 14 questions de la SPEC, dans l’ordre, ids `seed-…` uniques, sans réponse (CA-14)', () => {
    const { questions, rattachements } = fichesSeed()
    expect(questions.map((q) => q.texte)).toEqual(SPEC)
    expect(new Set(questions.map((q) => q.id)).size).toBe(14)
    expect(questions.every((q) => q.id.startsWith('seed-'))).toBe(true)
    expect(questions[0].id).toBe('seed-vie')
    expect(questions[1].id).toBe('seed-machine')
    expect(rattachements.map((r) => [r.id, r.parentId, r.ordre])).toEqual(
      GRANDES_QUESTIONS_DEPART.map((q, i) => [`racine>${q.id}`, RACINE, i]),
    )
    const etat = construireEtat(appareilNeuf())
    expect(grandesQuestions(etat).map((g) => g.question.texte)).toEqual(SPEC)
    expect(etat.reponses.size).toBe(0)
  })

  it('déterministe : ids, textes ET dates identiques à chaque appel (donc sur chaque appareil)', () => {
    expect(fichesSeed()).toEqual(fichesSeed())
    expect(fichesSeed().questions.every((q) => q.creeLe === DATE_SEED && q.modifieLe === DATE_SEED)).toBe(true)
  })

  it('un export d’appareil neuf est un fichier valide (ids de rattachement vérifiés)', () => {
    const texte = serialiser(construireExport(appareilNeuf(), '2026-12-17T10:00:00.000Z'))
    const l = lireFichier(texte, new Date('2026-12-17T10:00:00.000Z'))
    expect(l.ok).toBe(true)
  })
})

describe('CA-8 : fusion de deux appareils neufs', () => {
  it('aucune écriture, aucun doublon, dans les deux sens', () => {
    const tel = appareilNeuf()
    const pc = appareilNeuf()
    expect(fusionner(tel, pc)).toEqual({ ecritures: [], bilan: { ajouts: 0, misesAJour: 0 } })
    expect(fusionner(pc, tel).ecritures).toEqual([])
  })

  it('une question renommée sur le téléphone l’emporte sur l’appareil seedé PLUS TARD (date fixe du seed)', () => {
    const tel = construireEtat(appareilNeuf())
    const telModifie = appliquer(renommerQuestion(tel, 'seed-vie', 'La vie, c’est quoi ?', ctx('2026-12-10T08:00:00.000Z')), tel)
    // L'ordinateur est seedé le 15 : ses fiches portent quand même la date fixe.
    const pc = appareilNeuf()
    // Téléphone → ordinateur : le renommage arrive.
    const versPc = fusionner(pc, donneesDepuisEtat(telModifie))
    expect(versPc.ecritures.map((e) => e.fiche.id)).toEqual(['seed-vie'])
    // Ordinateur → téléphone : rien n'écrase le renommage.
    expect(fusionner(donneesDepuisEtat(telModifie), pc).ecritures).toEqual([])
  })

  it('une question supprimée ou déplacée sur un appareil ne revient pas après fusion avec un appareil neuf', () => {
    const tel = construireEtat(appareilNeuf())
    let e = appliquer(suppressionQuestion(tel, 'seed-mort', ctx('2026-12-10T08:00:00.000Z')).ecritures, tel)
    e = appliquer(deplacerGrandeQuestion(e, 'seed-sens', -1, ctx('2026-12-10T09:00:00.000Z')), e)
    const donnees = donneesDepuisEtat(e)
    expect(fusionner(donnees, appareilNeuf()).ecritures).toEqual([])
    const pc = construireEtat(appareilNeuf())
    const pcApres = appliquer(fusionner(donneesDepuisEtat(pc), donnees).ecritures, pc)
    expect(grandesQuestions(pcApres).map((g) => g.question.id)).toEqual(grandesQuestions(e).map((g) => g.question.id))
    expect(grandesQuestions(pcApres).some((g) => g.question.id === 'seed-mort')).toBe(false)
  })
})
