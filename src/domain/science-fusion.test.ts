/**
 * Évaluations science et synchro par fichier (CA-7) : table en ajout seul, union par id, aucune perte,
 * même évaluation courante sur les deux appareils, réimport idempotent.
 */
import { describe, expect, it } from 'vitest'
import { J, graphe } from '../test/graphe'
import { evaluerScience, type Contexte } from './actions'
import { appliquer, type Etat } from './etat'
import { evaluationsDe, niveauCourant } from './science'
import { construireExport, donneesDepuisEtat, fusionner, lireFichier, serialiser } from './sauvegarde'

const horloge = (jour: number, heure: number, id: string): Contexte => ({ maintenant: () => J(jour, heure), nouvelId: () => id })
const appareilNeuf = () => graphe({ racines: ['Q1'], reponses: { Q1: ['a1'] }, sous: {} })

function synchroniser(source: Etat, cible: Etat): Etat {
  const texte = serialiser(construireExport(donneesDepuisEtat(source), J(15)))
  const lecture = lireFichier(texte, new Date(J(15)))
  if (!lecture.ok) throw new Error(lecture.message)
  return appliquer(fusionner(donneesDepuisEtat(cible), lecture.fichier.donnees).ecritures, cible)
}

describe('science : fusion de deux appareils', () => {
  it('deux évaluations concurrentes : les deux sont gardées, la plus récente est la courante partout', () => {
    let tel = appareilNeuf()
    let ordi = appareilNeuf()
    tel = appliquer(
      evaluerScience(tel, 'reponse', 'a1', { niveau: 'debattu', justification: 'tel', sources: [{ texte: 'S', url: 'https://s.org' }] }, horloge(10, 9, 'ev-tel')),
      tel,
    )
    ordi = appliquer(evaluerScience(ordi, 'reponse', 'a1', { niveau: 'etabli', justification: 'ordi', sources: [] }, horloge(10, 11, 'ev-ordi')), ordi)
    tel = synchroniser(ordi, tel)
    ordi = synchroniser(tel, ordi)
    for (const e of [tel, ordi]) {
      expect(evaluationsDe(e, 'a1').map((x) => x.id)).toEqual(['ev-tel', 'ev-ordi'])
      expect(niveauCourant(e, 'a1')).toBe('etabli')
    }
    expect(ordi.evaluationsScience.get('ev-tel')!.sources).toEqual([{ texte: 'S', url: 'https://s.org', verifiee: true }])
    // Réimport : rien à écrire.
    const texte = serialiser(construireExport(donneesDepuisEtat(tel), J(15)))
    const l = lireFichier(texte, new Date(J(15)))
    if (!l.ok) throw new Error(l.message)
    expect(fusionner(donneesDepuisEtat(ordi), l.fichier.donnees).ecritures).toEqual([])
  })

  it('une évaluation de la même fiche (même id) n’est jamais écrasée par la fusion', () => {
    const tel = appliquer(evaluerScience(appareilNeuf(), 'reponse', 'a1', { niveau: 'debattu', justification: 'v1', sources: [] }, horloge(10, 9, 'ev')), appareilNeuf())
    const autre = appliquer(evaluerScience(appareilNeuf(), 'reponse', 'a1', { niveau: 'etabli', justification: 'v2', sources: [] }, horloge(11, 9, 'ev')), appareilNeuf())
    const apres = synchroniser(autre, tel)
    expect(apres.evaluationsScience.get('ev')!.justification).toBe('v1')
  })
})
