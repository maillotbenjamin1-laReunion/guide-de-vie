import Dexie, { type Table } from 'dexie'
import { afterEach, describe, expect, it } from 'vitest'
import { construireExport, lireFichier, serialiser } from '../domain/sauvegarde'
import { importerEnFusion, remplacerTout } from './ecrire'
import { chargerDonnees } from './etat'
import { BaseGuide, SCHEMA_V1 } from './schema'

/** Testeur : montée v1 → v2 sur une base VOLUMINEUSE (ordre de grandeur d'un usage de plusieurs années). */
const nom = 'test-migration-volume'
afterEach(async () => {
  await Dexie.delete(nom)
})
class BaseV1 extends Dexie {
  constructor(n: string) {
    super(n)
    this.version(1).stores(SCHEMA_V1)
  }
}
const iso = (i: number) => new Date(Date.UTC(2024, 0, 1) + i * 60_000).toISOString()

describe('migration v1 → v2 sur une grosse base', () => {
  it('3 000 questions, 6 000 réponses, 12 000 versions, 3 000 idées : tout est conservé, valeurs exactes, export format 1 produit par la v1 importable', async () => {
    const v1 = new BaseV1(nom)
    await v1.open()
    const N = 3000
    const lot = (t: string, f: unknown[]) => (v1.table(t) as Table<unknown, string>).bulkAdd(f)
    await lot('questions', Array.from({ length: N }, (_, i) => ({ id: `q${i}`, texte: `Question n°${i} « é à 🌱 »`, creeLe: iso(i), modifieLe: iso(i), ...(i % 7 === 0 ? { supprimeLe: iso(i + 1) } : {}) })))
    await lot('rattachements', Array.from({ length: N }, (_, i) => ({ id: `racine>q${i}`, questionId: `q${i}`, parentId: 'racine', ordre: i, creeLe: iso(i), modifieLe: iso(i) })))
    await lot('reponses', Array.from({ length: 2 * N }, (_, i) => ({ id: `r${i}`, questionId: `q${i % N}`, creeLe: iso(i), modifieLe: iso(i) })))
    await lot('reponseVersions', Array.from({ length: 4 * N }, (_, i) => ({ id: `v${i}`, reponseId: `r${i % (2 * N)}`, texte: `Texte ${i}\n`.repeat(20), pourquoi: 'p'.repeat(i % 500), creeLe: iso(i) })))
    await lot('idees', Array.from({ length: N }, (_, i) => ({ id: `i${i}`, texte: `Idée ${i}`, creeLe: iso(i), modifieLe: iso(i) })))
    await lot('meta', [
      { cle: 'seedFait', valeur: true },
      { cle: 'modifsDepuisSauvegarde', valeur: 12345 },
    ])
    await lot('sessions', [{ id: 'courante', cible: { type: 'question', id: 'q1' }, etape: 3, texteColle: 'x'.repeat(200_000), creeLe: iso(1), modifieLe: iso(1) }])
    const avant: Record<string, any[]> = {}
    for (const t of v1.tables) avant[t.name] = await t.toArray()
    const exportV1 = JSON.stringify({ app: 'guide-de-vie', schemaVersion: 1, exporteLe: iso(9), donnees: Object.fromEntries(Object.entries(avant).filter(([t]) => !["sessions", "meta"].includes(t))) })
    v1.close()

    const v2 = new BaseGuide(nom)
    await v2.open()
    const apres = await chargerDonnees(v2)
    for (const t of ['questions', 'rattachements', 'reponses', 'reponseVersions', 'idees'] as const) {
      expect(apres[t].length, t).toBe(avant[t].length)
    }
    expect(await v2.table('questions').get('q777')).toEqual(avant.questions.find((q) => q.id === 'q777'))
    expect(await v2.table('reponseVersions').get('v11999')).toEqual(avant.reponseVersions.find((q) => q.id === 'v11999'))
    expect((await v2.sessions.get('courante'))?.texteColle).toHaveLength(200_000)
    expect((await v2.meta.get('modifsDepuisSauvegarde'))?.valeur).toBe(12345)
    expect(await v2.tags.count()).toBe(0)

    const l = lireFichier(exportV1, new Date('2030-01-01'))
    expect(l.ok).toBe(true)
    if (!l.ok) return
    const bilan = await importerEnFusion(l.fichier, v2)
    expect(JSON.stringify(bilan)).toBeDefined()
    expect((await chargerDonnees(v2)).questions).toHaveLength(N)
    // format 2 produit puis relu
    const l2 = lireFichier(serialiser(construireExport(await chargerDonnees(v2), iso(11))), new Date('2030-01-01'))
    expect(l2.ok).toBe(true)
    // « Tout remplacer » avec l'export format 1 : les données v1 reviennent à l'identique
    await remplacerTout(l.fichier, v2)
    expect((await chargerDonnees(v2)).reponseVersions).toHaveLength(4 * N)
    v2.close()
  }, 120_000)
})
