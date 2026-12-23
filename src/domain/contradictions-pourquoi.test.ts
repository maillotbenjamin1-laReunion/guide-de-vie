/**
 * F6 (C1) : « Pourquoi, selon l'IA » d'un lien « contredit » (`Contradiction.note`, CA-104) — création, reprise
 * manuelle (effacé), reprise par l'IA (remplacé), fusion, export → import sans changement de format ; liens hors fil
 * vert (CA-103).
 */
import { describe, expect, it } from 'vitest'
import { J, graphe } from '../test/graphe'
import { marquerContradiction, NOTE_CONTRADICTION_MAX, retirerContradiction, type Contexte } from './actions'
import { contradictionsActives, contradictionsHorsFilVert } from './contradictions'
import { appliquer, type Etat } from './etat'
import { construireExport, donneesDepuisEtat, fusionner, lireFichier, NOTE_IMPORT_MAX, SCHEMA_VERSION, serialiser } from './sauvegarde'

const horloge = (jour: number, heure = 10): Contexte => ({ maintenant: () => J(jour, heure), nouvelId: () => `id-${jour}-${heure}` })

/** Q1 (a1 n°1, a2) et Q2 (b1 n°1) en grandes questions : a1~b1 actif, a2~b1 hors fil vert. */
const appareil = () => graphe({ racines: ['Q1', 'Q2'], reponses: { Q1: ['a1', 'a2'], Q2: ['b1'] }, sous: {} })

const fiche = (ecritures: ReturnType<typeof marquerContradiction>) => ecritures[0].fiche as { note?: string }

function synchroniser(source: Etat, cible: Etat): Etat {
  const texte = serialiser(construireExport(donneesDepuisEtat(source), J(15)))
  const lecture = lireFichier(texte, new Date(J(15)))
  if (!lecture.ok) throw new Error(lecture.message)
  return appliquer(fusionner(donneesDepuisEtat(cible), lecture.fichier.donnees).ecritures, cible)
}

describe('marquerContradiction : note (« Pourquoi, selon l’IA »)', () => {
  it('à la création : écrite si donnée, nettoyée sur une ligne ; absente à la main ou vide', () => {
    const e = appareil()
    expect(fiche(marquerContradiction(e, 'a1', 'b1', horloge(10), 'approfondir', '  Si rien\n n’existe,\tpersonne.  '))).toMatchObject({
      note: 'Si rien n’existe, personne.',
    })
    expect('note' in fiche(marquerContradiction(e, 'a1', 'b1', horloge(10)))).toBe(false)
    expect('note' in fiche(marquerContradiction(e, 'a1', 'b1', horloge(10), 'approfondir', ' \n '))).toBe(false)
  })

  it(`bornée à ${NOTE_CONTRADICTION_MAX} caractères`, () => {
    const n = fiche(marquerContradiction(appareil(), 'a1', 'b1', horloge(10), 'approfondir', 'x'.repeat(800))).note
    expect(n).toHaveLength(NOTE_CONTRADICTION_MAX)
  })

  it('reprise d’un lien retiré : remarqué à la main → l’ancienne explication est retirée', () => {
    let e = appareil()
    e = appliquer(marquerContradiction(e, 'a1', 'b1', horloge(10), 'approfondir', 'Ancienne.'), e)
    e = appliquer(retirerContradiction(e, 'a1~b1', horloge(11)), e)
    expect(e.contradictions.get('a1~b1')?.note).toBe('Ancienne.')
    e = appliquer(marquerContradiction(e, 'a1', 'b1', horloge(12)), e)
    const c = e.contradictions.get('a1~b1')!
    expect(c.supprimeLe).toBeUndefined()
    expect('note' in c).toBe(false)
    expect(c.evenements?.length).toBeGreaterThan(0)
  })

  it('reprise d’un lien retiré : remarqué depuis l’IA → la nouvelle explication remplace l’ancienne', () => {
    let e = appareil()
    e = appliquer(marquerContradiction(e, 'a1', 'b1', horloge(10), 'approfondir', 'Ancienne.'), e)
    e = appliquer(retirerContradiction(e, 'a1~b1', horloge(11)), e)
    e = appliquer(marquerContradiction(e, 'b1', 'a1', horloge(12), 'approfondir', 'Nouvelle.'), e)
    expect(e.contradictions.get('a1~b1')).toMatchObject({ note: 'Nouvelle.', via: 'approfondir' })
  })
})

describe('note : export, import et fusion (format 3 inchangé)', () => {
  it('export → import d’un lien avec note : relu tel quel, au format 3', () => {
    let e = appareil()
    e = appliquer(marquerContradiction(e, 'a1', 'b1', horloge(10), 'approfondir', 'Parce que.'), e)
    const fichier = construireExport(donneesDepuisEtat(e), J(15))
    expect(fichier.schemaVersion).toBe(SCHEMA_VERSION)
    expect(SCHEMA_VERSION).toBe(3)
    const l = lireFichier(serialiser(fichier), new Date(J(15)))
    expect(l.ok).toBe(true)
    if (!l.ok) return
    expect(l.fichier.donnees.contradictions[0]).toMatchObject({ id: 'a1~b1', note: 'Parce que.' })
    expect(contradictionsActives(synchroniser(e, appareil()))[0]).toMatchObject({ note: 'Parce que.' })
  })

  it(`note de plus de ${NOTE_IMPORT_MAX} caractères dans un fichier : refusé`, () => {
    let e = appareil()
    e = appliquer(marquerContradiction(e, 'a1', 'b1', horloge(10)), e)
    const fichier = construireExport(donneesDepuisEtat(e), J(15))
    const brut = JSON.parse(serialiser(fichier))
    brut.donnees.contradictions[0].note = 'x'.repeat(NOTE_IMPORT_MAX + 1)
    expect(lireFichier(JSON.stringify(brut), new Date(J(15))).ok).toBe(false)
    brut.donnees.contradictions[0].note = 'x'.repeat(NOTE_IMPORT_MAX)
    expect(lireFichier(JSON.stringify(brut), new Date(J(15))).ok).toBe(true)
  })

  it('fusion : la fiche la plus récente apporte sa note (ou son absence), dans les deux sens', () => {
    // Téléphone : marqué depuis l'IA (jour 10). Ordinateur : synchronisé, retiré puis remarqué à la main (jour 12).
    let tel = appareil()
    tel = appliquer(marquerContradiction(tel, 'a1', 'b1', horloge(10), 'approfondir', 'Selon l’IA.'), tel)
    let ordi = synchroniser(tel, appareil())
    expect(ordi.contradictions.get('a1~b1')?.note).toBe('Selon l’IA.')
    ordi = appliquer(retirerContradiction(ordi, 'a1~b1', horloge(11)), ordi)
    ordi = appliquer(marquerContradiction(ordi, 'a1', 'b1', horloge(12)), ordi)
    tel = synchroniser(ordi, tel)
    expect(tel.contradictions.get('a1~b1')?.note).toBeUndefined()
    // Puis retiré et remarqué depuis l'IA sur le téléphone (plus récent) : l'ordinateur reçoit la nouvelle note.
    tel = appliquer(retirerContradiction(tel, 'a1~b1', horloge(13)), tel)
    tel = appliquer(marquerContradiction(tel, 'a1', 'b1', horloge(14), 'approfondir', 'Nouvelle raison.'), tel)
    ordi = synchroniser(tel, ordi)
    expect(ordi.contradictions.get('a1~b1')?.note).toBe('Nouvelle raison.')
  })
})

describe('contradictionsHorsFilVert (CA-103)', () => {
  it('liens vivants non actifs seulement, du plus ancien au plus récent ; retirés et réponses supprimées exclus', () => {
    let e = graphe({ racines: ['Q1', 'Q2'], reponses: { Q1: ['a1', 'a2', 'a3'], Q2: ['b1', 'b2'] }, sous: {} })
    e = appliquer(marquerContradiction(e, 'a1', 'b1', horloge(10)), e) // actif
    e = appliquer(marquerContradiction(e, 'a2', 'b1', horloge(11)), e) // hors fil vert
    e = appliquer(marquerContradiction(e, 'a3', 'b2', horloge(9)), e) // hors fil vert (les deux)
    e = appliquer(marquerContradiction(e, 'a2', 'b2', horloge(12)), e) // retiré
    e = appliquer(retirerContradiction(e, 'a2~b2', horloge(13)), e)
    expect(contradictionsActives(e).map((c) => c.id)).toEqual(['a1~b1'])
    expect(contradictionsHorsFilVert(e).map((c) => c.id)).toEqual(['a3~b2', 'a2~b1'])
    // Réponse supprimée : le lien n'apparaît nulle part.
    const r = e.reponses.get('a3')!
    e = appliquer([{ table: 'reponses', fiche: { ...r, supprimeLe: J(14), modifieLe: J(14) } }], e)
    expect(contradictionsHorsFilVert(e).map((c) => c.id)).toEqual(['a2~b1'])
  })
})
