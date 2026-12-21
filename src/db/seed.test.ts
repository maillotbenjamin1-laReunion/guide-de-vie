import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ajouterReponse, renommerQuestion, suppressionQuestion } from '../domain/actions'
import { classementEffectif, n1 } from '../domain/classement'
import { construireEtat } from '../domain/etat'
import { grandesQuestions } from '../domain/questions'
import { construireExport, donneesDepuisEtat, lireSuivi } from '../domain/sauvegarde'
import { CLE_SEED_FAIT } from '../domain/seed'
import { ecrire, importerEnFusion } from './ecrire'
import { chargerDonnees, chargerInstantane } from './etat'
import { ouvrirEtPreparer } from './ouvrir'
import { BaseGuide } from './schema'
import { seederSiBesoin } from './seed'
import { JSNP } from './types'

let base: BaseGuide
let n = 0
beforeEach(async () => {
  base = new BaseGuide(`test-seed-${++n}`)
  await base.open()
})
afterEach(async () => {
  await base.delete()
})

const etat = async () => (await chargerInstantane(base)).etat

describe('seederSiBesoin', () => {
  it('appareil neuf : 14 grandes questions, seedFait posé, aucune modification à sauvegarder', async () => {
    expect(await seederSiBesoin(base, '2026-12-17T10:00:00.000Z')).toBe(true)
    expect(grandesQuestions(await etat())).toHaveLength(14)
    expect(await base.meta.get(CLE_SEED_FAIT)).toEqual({ cle: CLE_SEED_FAIT, valeur: '2026-12-17T10:00:00.000Z' })
    expect(lireSuivi(await base.meta.toArray()).modifsDepuisSauvegarde).toBe(0)
  })

  it('une seule fois : même si B a tout supprimé, rien ne revient', async () => {
    await seederSiBesoin(base)
    let e = await etat()
    for (const g of grandesQuestions(e)) {
      await ecrire(suppressionQuestion(e, g.question.id).ecritures, base)
      e = await etat()
    }
    expect(await seederSiBesoin(base)).toBe(false)
    expect(grandesQuestions(await etat())).toHaveLength(0)
  })

  it('n’écrase jamais une fiche déjà présente (même id)', async () => {
    await base.questions.put({ id: 'seed-vie', texte: 'Déjà là', creeLe: '2026-12-02T00:00:00.000Z', modifieLe: '2026-12-05T00:00:00.000Z' })
    await seederSiBesoin(base)
    expect((await base.questions.get('seed-vie'))?.texte).toBe('Déjà là')
    expect(await base.questions.count()).toBe(14)
  })

  it('deux lancements simultanés (deux onglets) : un seul seed', async () => {
    const r = await Promise.all([seederSiBesoin(base), seederSiBesoin(base)])
    expect(r.filter(Boolean)).toHaveLength(1)
    expect(await base.questions.count()).toBe(14)
  })
})

describe('ouvrirEtPreparer', () => {
  it('ouvre puis seede', async () => {
    const b = new BaseGuide(`test-seed-ouvrir-${++n}`)
    await ouvrirEtPreparer(b)
    expect(await b.questions.count()).toBe(14)
    await b.delete()
  })

  it('un échec du seed ne bloque pas le démarrage (retenté au prochain lancement)', async () => {
    const b = new BaseGuide(`test-seed-echec-${++n}`)
    await b.open()
    const espion = vi.spyOn(b, 'transaction').mockRejectedValueOnce(new Error('quota'))
    await expect(ouvrirEtPreparer(b)).resolves.toBeUndefined()
    espion.mockRestore()
    expect(await b.meta.get(CLE_SEED_FAIT)).toBeUndefined()
    expect(await seederSiBesoin(b)).toBe(true)
    await b.delete()
  })
})

describe('persistance des réponses et fusion (CA-7, CA-8)', () => {
  it('réponse ajoutée en n°1 : réponse, version et classement écrits en une transaction', async () => {
    await seederSiBesoin(base)
    await ecrire(ajouterReponse(await etat(), 'seed-vie', { texte: 'Un processus chimique', enN1: true }), base)
    const e = await etat()
    const rid = n1(e, 'seed-vie')!
    expect(rid).toBeTruthy()
    expect(classementEffectif(e, 'seed-vie').ordre).toEqual([rid, JSNP])
    expect(await base.reponseVersions.count()).toBe(1)
    expect(await base.classementVersions.count()).toBe(1)
    expect(lireSuivi(await base.meta.toArray()).modifsDepuisSauvegarde).toBe(1)
  })

  it('deux appareils neufs : fusion sans doublon ; les modifications d’un côté arrivent de l’autre', async () => {
    const pc = new BaseGuide(`test-seed-pc-${++n}`)
    await pc.open()
    await seederSiBesoin(base, '2026-12-10T10:00:00.000Z') // téléphone
    await seederSiBesoin(pc, '2026-12-15T10:00:00.000Z') // ordinateur, seedé plus tard
    // Téléphone : renomme une question et y répond.
    await ecrire(renommerQuestion(await etat(), 'seed-vie', 'La vie ?'), base)
    await ecrire(ajouterReponse(await etat(), 'seed-vie', { texte: 'Chimie', enN1: true }), base)

    const exportTel = construireExport(donneesDepuisEtat(await etat()), new Date().toISOString())
    const exportPc = construireExport(await chargerDonnees(pc), new Date().toISOString())

    // Ordinateur → téléphone : rien ne change (l'ordinateur n'a que les fiches de départ).
    expect(await importerEnFusion(exportPc, base)).toEqual({ ajouts: 0, misesAJour: 0 })
    // Téléphone → ordinateur : le renommage et la réponse arrivent, aucune question en double.
    await importerEnFusion(exportTel, pc)
    const ePc = construireEtat(await chargerDonnees(pc))
    expect(await pc.questions.count()).toBe(14)
    expect(grandesQuestions(ePc)[0].question.texte).toBe('La vie ?')
    expect(n1(ePc, 'seed-vie')).toBe(n1(await etat(), 'seed-vie'))
    // Réimporter : idempotent.
    expect(await importerEnFusion(exportTel, pc)).toEqual({ ajouts: 0, misesAJour: 0 })
    await pc.delete()
  })
})
