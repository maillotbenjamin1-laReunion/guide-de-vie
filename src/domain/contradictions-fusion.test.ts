/**
 * Contradictions et synchro par fichier (CA-7) : un lien marqué sur un appareil et retiré sur l'autre, des liens
 * marqués des deux côtés, export → import (validation zod comprise), réimport idempotent.
 */
import { describe, expect, it } from 'vitest'
import { J, graphe } from '../test/graphe'
import { marquerContradiction, retirerContradiction, type Contexte } from './actions'
import { contradictionsActives, liensDe } from './contradictions'
import { appliquer, type Etat } from './etat'
import { historiqueReponse } from './historique'
import { construireExport, donneesDepuisEtat, fusionner, lireFichier, serialiser } from './sauvegarde'

const horloge = (jour: number, heure = 10): Contexte => ({ maintenant: () => J(jour, heure), nouvelId: () => `id-${jour}-${heure}` })

/** Deux grandes questions avec chacune sa n°1 (a1, b1) : un lien a1~b1 est actif. */
const appareilNeuf = () =>
  graphe({ racines: ['Q1', 'Q2'], reponses: { Q1: ['a1', 'a2'], Q2: ['b1'] }, sous: {} })

/** Export de `source` (fichier réel : sérialisé puis relu et validé) fusionné dans `cible`. */
function synchroniser(source: Etat, cible: Etat): Etat {
  const texte = serialiser(construireExport(donneesDepuisEtat(source), J(15)))
  const lecture = lireFichier(texte, new Date(J(15)))
  if (!lecture.ok) throw new Error(lecture.message)
  return appliquer(fusionner(donneesDepuisEtat(cible), lecture.fichier.donnees).ecritures, cible)
}

describe('contradictions : fusion de deux appareils', () => {
  it('marquée sur le téléphone, retirée sur l’ordinateur : retirée partout, dans les deux sens de synchro', () => {
    let tel = appareilNeuf()
    let ordi = appareilNeuf()
    tel = appliquer(marquerContradiction(tel, 'a1', 'b1', horloge(10)), tel)
    ordi = synchroniser(tel, ordi)
    expect(contradictionsActives(ordi)).toHaveLength(1)
    ordi = appliquer(retirerContradiction(ordi, 'a1~b1', horloge(11)), ordi)
    tel = synchroniser(ordi, tel)
    expect(contradictionsActives(tel)).toEqual([])
    expect(liensDe(tel, 'a1')).toEqual([])
    expect(tel.contradictions.get('a1~b1')?.supprimeLe).toBe(J(11))
    // L'historique garde la trace du marquage et du retrait, des deux côtés.
    expect(historiqueReponse(tel, 'b1').map((e) => e.type).slice(0, 2)).toEqual(['contradictionRetiree', 'contradiction'])
    // Réimporter un vieil export du téléphone (lien encore actif) ne le fait pas revenir.
    const vieuxTel = appliquer(marquerContradiction(appareilNeuf(), 'a1', 'b1', horloge(10)), appareilNeuf())
    expect(contradictionsActives(synchroniser(vieuxTel, tel))).toEqual([])
    // Réimport du même fichier : rien à écrire (idempotent).
    const texte = serialiser(construireExport(donneesDepuisEtat(ordi), J(15)))
    const l = lireFichier(texte, new Date(J(15)))
    if (!l.ok) throw new Error(l.message)
    expect(fusionner(donneesDepuisEtat(tel), l.fichier.donnees).ecritures).toEqual([])
  })

  it('retirée sur un appareil puis remarquée plus tard sur l’autre : la plus récente l’emporte (marquée)', () => {
    let tel = appliquer(marquerContradiction(appareilNeuf(), 'a1', 'b1', horloge(10)), appareilNeuf())
    let ordi = synchroniser(tel, appareilNeuf())
    tel = appliquer(retirerContradiction(tel, 'a1~b1', horloge(11)), tel)
    ordi = appliquer(retirerContradiction(ordi, 'a1~b1', horloge(11, 8)), ordi)
    ordi = appliquer(marquerContradiction(ordi, 'b1', 'a1', horloge(12)), ordi)
    tel = synchroniser(ordi, tel)
    ordi = synchroniser(tel, ordi)
    expect(contradictionsActives(tel)).toHaveLength(1)
    expect(contradictionsActives(ordi)).toHaveLength(1)
  })

  it('le même lien marqué sur les deux appareils (dans un sens et dans l’autre) : une seule fiche', () => {
    const tel = appliquer(marquerContradiction(appareilNeuf(), 'a1', 'b1', horloge(10)), appareilNeuf())
    const ordi = appliquer(marquerContradiction(appareilNeuf(), 'b1', 'a1', horloge(10, 12)), appareilNeuf())
    const fusion = synchroniser(ordi, tel)
    expect([...fusion.contradictions.keys()]).toEqual(['a1~b1'])
    expect(liensDe(fusion, 'a1')).toHaveLength(1)
    expect(liensDe(fusion, 'b1')).toHaveLength(1)
  })

  it('un lien vers une réponse que cet appareil n’a pas encore est gardé, puis s’affiche quand elle arrive', () => {
    let ordi = appareilNeuf()
    let tel = appareilNeuf()
    // Sur l'ordinateur : nouvelle réponse b2 mise en n°1 de Q2 puis liée à a1.
    ordi = appliquer(
      [
        { table: 'reponses', fiche: { id: 'b2', questionId: 'Q2', creeLe: J(9), modifieLe: J(9) } },
        { table: 'reponseVersions', fiche: { id: 'v-b2', reponseId: 'b2', texte: 'Réponse b2', pourquoi: '', creeLe: J(9) } },
        { table: 'classementVersions', fiche: { id: 'c2', questionId: 'Q2', ordre: ['b2', 'b1', '?'], ecartees: [], creeLe: J(9) } },
      ],
      ordi,
    )
    ordi = appliquer(marquerContradiction(ordi, 'a1', 'b2', horloge(10)), ordi)
    // Fichier partiel (seulement la contradiction) : référence orpheline tolérée, ignorée à l'affichage.
    const partiel = { ...donneesDepuisEtat(tel), contradictions: donneesDepuisEtat(ordi).contradictions }
    tel = appliquer(fusionner(donneesDepuisEtat(tel), partiel).ecritures, tel)
    expect(tel.contradictions.has('a1~b2')).toBe(true)
    expect(liensDe(tel, 'a1')).toEqual([])
    tel = synchroniser(ordi, tel)
    expect(contradictionsActives(tel).map((c) => c.id)).toEqual(['a1~b2'])
  })

  it('import : un id de contradiction qui ne correspond pas à `a~b` trié est refusé (fichier abîmé)', () => {
    const e = appliquer(marquerContradiction(appareilNeuf(), 'a1', 'b1', horloge(10)), appareilNeuf())
    const d = donneesDepuisEtat(e)
    const abime = { ...d, contradictions: d.contradictions.map((c) => ({ ...c, id: 'b1~a1' })) }
    const l = lireFichier(serialiser(construireExport(abime, J(15))), new Date(J(15)))
    expect(l.ok).toBe(false)
  })
})
