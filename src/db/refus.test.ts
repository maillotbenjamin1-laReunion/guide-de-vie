import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { construireExport, lireSuivi, serialiser, type FichierExport } from '../domain/sauvegarde'
import type { Donnees } from '../domain/etat'
import { ecrire, importerEnFusion, remplacerTout } from './ecrire'
import { chargerDonnees } from './etat'
import { ajouterRefus, CLE_REFUS, lireRefus, REFUS_MAX } from './refus'
import { BaseGuide } from './schema'

let base: BaseGuide
let n = 0

beforeEach(async () => {
  base = new BaseGuide(`test-refus-${++n}`)
  await base.open()
})
afterEach(async () => {
  await base.delete()
})

const J = (jour: number) => `2026-12-${String(jour).padStart(2, '0')}T10:00:00.000Z`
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
const fichier = (d: Partial<Donnees>): FichierExport => construireExport({ ...vide(), ...d }, J(10))
const suivi = async () => lireSuivi(await base.meta.toArray())

describe('refus de paires mémorisés (F6, CA-112, db/refus.ts)', () => {
  it('lus vides au départ ; ajoutés sans doublon, un refus connu redevient le plus récent', async () => {
    expect([...(await lireRefus(base))]).toEqual([])
    await ajouterRefus(['a~b', 'c~d', 'a~b'], base)
    await ajouterRefus(['e~f', 'a~b'], base)
    expect([...(await lireRefus(base))]).toEqual(['c~d', 'e~f', 'a~b'])
  })

  it('rien à ajouter : rien n’est écrit', async () => {
    await ajouterRefus([], base)
    expect(await base.meta.get(CLE_REFUS)).toBeUndefined()
  })

  it(`au plus ${REFUS_MAX}, les plus anciens oubliés`, async () => {
    await ajouterRefus(Array.from({ length: REFUS_MAX }, (_, i) => `r${i}~s`), base)
    await ajouterRefus(['x~y', 'z~w'], base)
    const r = [...(await lireRefus(base))]
    expect(r).toHaveLength(REFUS_MAX)
    expect(r[0]).toBe('r2~s')
    expect(r.slice(-2)).toEqual(['x~y', 'z~w'])
  })

  it('valeur invalide ou abîmée : ensemble vide (ou seulement les ids plausibles), jamais d’erreur', async () => {
    await base.meta.put({ cle: CLE_REFUS, valeur: 'pas une liste' })
    expect([...(await lireRefus(base))]).toEqual([])
    await base.meta.put({ cle: CLE_REFUS, valeur: ['a~b', 3, null, 'sans-tilde', 'x'.repeat(400) + '~y'] })
    expect([...(await lireRefus(base))]).toEqual(['a~b'])
    await ajouterRefus(['c~d'], base)
    expect((await base.meta.get(CLE_REFUS))?.valeur).toEqual(['a~b', 'c~d'])
  })

  it('base illisible : ensemble vide', async () => {
    base.close()
    expect([...(await lireRefus(base))]).toEqual([])
  })

  it('ne compte pas comme modification à sauvegarder (CA-11)', async () => {
    await ecrire([{ table: 'idees', fiche: { id: 'i1', texte: 'x', creeLe: J(1), modifieLe: J(1) } }], base)
    const avant = await suivi()
    await ajouterRefus(['a~b'], base)
    expect(await suivi()).toEqual(avant)
  })

  it('jamais dans l’export : export identique avant et après', async () => {
    await ecrire([{ table: 'idees', fiche: { id: 'i1', texte: 'x', creeLe: J(1), modifieLe: J(1) } }], base)
    const avant = serialiser(construireExport(await chargerDonnees(base), J(10)))
    await ajouterRefus(['a~b'], base)
    const apres = serialiser(construireExport(await chargerDonnees(base), J(10)))
    expect(apres).toBe(avant)
    expect(apres).not.toContain('a~b')
  })

  it('ni effacés ni remplacés par « Tout remplacer », ni touchés par une fusion', async () => {
    await ajouterRefus(['a~b'], base)
    await remplacerTout(fichier({ idees: [{ id: 'i9', texte: 'y', creeLe: J(2), modifieLe: J(2) }] }), base)
    expect([...(await lireRefus(base))]).toEqual(['a~b'])
    await importerEnFusion(fichier({ idees: [{ id: 'i8', texte: 'z', creeLe: J(3), modifieLe: J(3) }] }), base)
    expect([...(await lireRefus(base))]).toEqual(['a~b'])
  })
})
