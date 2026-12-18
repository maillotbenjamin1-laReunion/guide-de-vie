/**
 * Graphe + sauvegarde : une fusion de deux appareils peut créer une boucle que l'interface refuse (CA-27, CA-34).
 * Tous les parcours doivent se terminer ; l'export / import garde les rattachements.
 */
import { describe, expect, it } from 'vitest'
import { graphe, J } from '../test/graphe'
import { mettreDansGrandesQuestions, rangerAussiSous, retraitRangement, suppressionReponse, type Contexte } from './actions'
import { cheminLePlusCourt, creeraitUneBoucle, parents, sansPlace } from './arbre'
import { appliquer, type Etat } from './etat'
import { placeFilVert } from './filVert'
import { historiqueQuestion } from './historique'
import { construireExport, donneesDepuisEtat, fusionner, lireFichier } from './sauvegarde'

const ctx = (maintenant: string): Contexte => ({ maintenant: () => maintenant, nouvelId: () => 'x' })

/** A et B sont deux grandes questions, chacune avec une réponse. */
const depart = () => graphe({ racines: ['A', 'B'], reponses: { A: ['a1'], B: ['b1'] }, sous: {} })

const fusion = (local: Etat, distant: Etat): Etat => appliquer(fusionner(donneesDepuisEtat(local), donneesDepuisEtat(distant)).ecritures, local)

describe('fusion de deux appareils et boucles', () => {
  it('B sous a1 sur le téléphone, A sous b1 sur l’ordinateur : boucle après fusion, tout se termine', () => {
    let tel = depart()
    tel = appliquer(rangerAussiSous(tel, 'B', 'a1', ctx(J(10))), tel)
    let ordi = depart()
    ordi = appliquer(rangerAussiSous(ordi, 'A', 'b1', ctx(J(11))), ordi)
    // Chaque rangement seul est permis ; ensemble, ils font une boucle A → a1 → B → b1 → A.
    const f = fusion(tel, ordi)
    expect(parents(f, 'A').map((r) => r.parentId)).toEqual(['racine', 'b1'])
    expect(parents(f, 'B').map((r) => r.parentId)).toEqual(['racine', 'a1'])
    expect(cheminLePlusCourt(f, 'A').questions).toEqual(['A'])
    expect(creeraitUneBoucle(f, 'A', 'b1')).toBe(true)
    expect([...placeFilVert(f).place.keys()]).toEqual(['A', 'B'])
    expect(sansPlace(f)).toEqual([])
    // Même fusion dans l'autre sens : même résultat.
    const g = fusion(ordi, tel)
    expect([...placeFilVert(g).place.keys()]).toEqual(['A', 'B'])
  })

  it('boucle sans lien avec les grandes questions : « sans place », et la remettre dans les grandes questions répare', () => {
    let tel = depart()
    tel = appliquer(rangerAussiSous(tel, 'B', 'a1', ctx(J(10))), tel)
    tel = appliquer(retraitRangement(tel, 'B', 'racine', 'rien', ctx(J(10, 11))).ecritures, tel)
    let ordi = depart()
    ordi = appliquer(rangerAussiSous(ordi, 'A', 'b1', ctx(J(11))), ordi)
    ordi = appliquer(retraitRangement(ordi, 'A', 'racine', 'rien', ctx(J(11, 11))).ecritures, ordi)
    const f = fusion(tel, ordi)
    expect(sansPlace(f).map((q) => q.id)).toEqual(['A', 'B'])
    expect(cheminLePlusCourt(f, 'A')).toEqual({ questions: [], parent: null })
    expect(placeFilVert(f).place.size).toBe(0)
    // L'historique de B montre que A a été rangée sous sa réponse.
    expect(historiqueQuestion(f, 'B')[0]).toMatchObject({ type: 'sousQuestion', questionId: 'A', reponseId: 'b1' })
    // Remettre A dans les grandes questions répare tout (B retrouve sa place à travers A).
    const r = appliquer(mettreDansGrandesQuestions(f, 'A', ctx(J(12))), f)
    expect(sansPlace(r)).toEqual([])
    expect(cheminLePlusCourt(r, 'B').questions).toEqual(['A', 'B'])
  })

  it('supprimer une réponse sur un appareil, ranger sous elle sur l’autre : la fusion garde la suppression', () => {
    let tel = depart()
    tel = appliquer(suppressionReponse(tel, 'a1', ctx(J(12))).ecritures, tel)
    let ordi = depart()
    ordi = appliquer(rangerAussiSous(ordi, 'B', 'a1', ctx(J(11))), ordi)
    const f = fusion(tel, ordi)
    expect(f.reponses.get('a1')?.supprimeLe).toBe(J(12))
    expect(parents(f, 'B').map((r) => r.parentId)).toEqual(['racine'])
  })

  it('export puis import : rattachements (y compris retirés) intacts, réimport idempotent', () => {
    let etat = depart()
    etat = appliquer(rangerAussiSous(etat, 'B', 'a1', ctx(J(10))), etat)
    etat = appliquer(retraitRangement(etat, 'B', 'a1', 'rien', ctx(J(11))).ecritures, etat)
    const fichier = JSON.stringify(construireExport(donneesDepuisEtat(etat), J(12)))
    const lecture = lireFichier(fichier, new Date(J(12)))
    expect(lecture.ok).toBe(true)
    if (!lecture.ok) return
    expect(lecture.fichier.donnees.rattachements.find((r) => r.id === 'a1>B')).toMatchObject({ supprimeLe: J(11) })
    expect(fusionner(donneesDepuisEtat(etat), lecture.fichier.donnees).ecritures).toEqual([])
    const neuf = appliquer(fusionner(donneesDepuisEtat(depart()), lecture.fichier.donnees).ecritures, depart())
    expect(parents(neuf, 'B').map((r) => r.parentId)).toEqual(['racine'])
  })
})
