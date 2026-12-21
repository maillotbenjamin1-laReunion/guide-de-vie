import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { TABLES } from '../domain/etat'
import { ecrire } from './ecrire'
import { chargerDonnees } from './etat'
import { BaseGuide, NOM_BASE, SCHEMA_V1, SCHEMA_V2 } from './schema'
import type { Idee, ReponseVersion } from './types'

let base: BaseGuide
let n = 0

beforeEach(async () => {
  base = new BaseGuide(`test-schema-${++n}`)
  await base.open()
})
afterEach(async () => {
  await base.delete()
})

const idee = (id: string, texte = 'x'): Idee => ({ id, texte, creeLe: '2026-12-16T10:00:00Z', modifieLe: '2026-12-16T10:00:00Z' })
const version = (id: string): ReponseVersion => ({ id, reponseId: 'r1', texte: 't', pourquoi: '', creeLe: '2026-12-16T10:00:00Z' })

describe('schéma v2', () => {
  it('la base de l\'appli s\'appelle « guide-de-vie »', () => {
    expect(NOM_BASE).toBe('guide-de-vie')
  })

  it('pose les 12 tables v1 inchangées + tags et questionTags, en version 2', () => {
    expect(base.verno).toBe(2)
    expect(base.tables.map((t) => t.name).sort()).toEqual(Object.keys(SCHEMA_V2).sort())
    expect(Object.keys(SCHEMA_V2).sort()).toEqual([...Object.keys(SCHEMA_V1), 'tags', 'questionTags'].sort())
    for (const [t, def] of Object.entries(SCHEMA_V1)) expect(SCHEMA_V2[t as keyof typeof SCHEMA_V1]).toBe(def)
    for (const t of TABLES) expect(base.tables.map((x) => x.name)).toContain(t)
    expect(base.tables.map((x) => x.name)).toEqual(expect.arrayContaining(['sessions', 'meta']))
  })

  it('pose les index prévus par la SPEC', () => {
    const index = (t: string) => base.table(t).schema.indexes.map((i) => i.name).sort()
    expect(index('rattachements')).toEqual(['parentId', 'questionId'])
    expect(index('reponses')).toEqual(['questionId'])
    expect(index('reponseVersions')).toEqual(['reponseId'])
    expect(index('classementVersions')).toEqual(['questionId'])
    expect(index('contradictions')).toEqual(['a', 'b'])
    expect(index('soutiens')).toEqual(['astuceId', 'reponseId'])
    expect(index('evaluationsScience')).toEqual(['cibleId'])
    expect(index('idees')).toEqual(['creeLe'])
    expect(index('tags')).toEqual(['cle'])
    expect(index('questionTags')).toEqual(['questionId', 'tagId'])
    expect(base.meta.schema.primKey.name).toBe('cle')
  })
})

describe('ecrire / chargerDonnees', () => {
  it('écrit puis relit toutes les tables', async () => {
    await ecrire([{ table: 'idees', fiche: idee('i1', 'bonjour') }], base)
    const d = await chargerDonnees(base)
    expect(Object.keys(d).sort()).toEqual([...TABLES].sort())
    expect(d.idees).toEqual([idee('i1', 'bonjour')])
    expect(d.questions).toEqual([])
  })

  it('remplace une fiche modifiable', async () => {
    await ecrire([{ table: 'idees', fiche: idee('i1', 'avant') }], base)
    await ecrire([{ table: 'idees', fiche: idee('i1', 'après') }], base)
    expect((await base.idees.get('i1'))?.texte).toBe('après')
  })

  it("refuse d'écraser une fiche d'une table en ajout seul", async () => {
    await ecrire([{ table: 'reponseVersions', fiche: version('v1') }], base)
    await expect(ecrire([{ table: 'reponseVersions', fiche: version('v1') }], base)).rejects.toThrow()
  })

  it("tout ou rien : si une écriture échoue, aucune n'est enregistrée", async () => {
    await ecrire([{ table: 'reponseVersions', fiche: version('v1') }], base)
    await expect(
      ecrire(
        [
          { table: 'idees', fiche: idee('i-perdue') },
          { table: 'reponseVersions', fiche: version('v1') },
        ],
        base,
      ),
    ).rejects.toThrow()
    expect(await base.idees.get('i-perdue')).toBeUndefined()
  })

  it('ne fait rien sans écriture', async () => {
    await ecrire([], base)
    expect(await base.idees.count()).toBe(0)
  })
})
