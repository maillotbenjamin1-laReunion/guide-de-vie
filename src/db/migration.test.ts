import Dexie, { type Table } from 'dexie'
import { afterEach, describe, expect, it } from 'vitest'
import { TABLES } from '../domain/etat'
import { construireExport, lireFichier, serialiser } from '../domain/sauvegarde'
import { chargerDonnees } from './etat'
import { ecrire } from './ecrire'
import { BaseGuide, SCHEMA_V1 } from './schema'

/**
 * Montée de version de la base v1 → v2 (fonctionnalité 3, premier changement de schéma sur les vraies données) :
 * une base remplie par l'appli v1 (toutes les tables, y compris `meta` et `sessions`) doit se retrouver À L'IDENTIQUE
 * après ouverture par l'appli v2, avec deux tables vides en plus.
 */

let n = 0
const noms: string[] = []
const nomNeuf = () => {
  const nom = `test-migration-${++n}`
  noms.push(nom)
  return nom
}
afterEach(async () => {
  for (const nom of noms.splice(0)) await Dexie.delete(nom)
})

/** L'appli telle qu'elle était en ligne avant la fonctionnalité 3 : schéma v1 seul. */
class BaseV1 extends Dexie {
  constructor(nom: string) {
    super(nom)
    this.version(1).stores(SCHEMA_V1)
  }
}

const J = (jour: number, h = 10) => `2026-12-${String(jour).padStart(2, '0')}T${String(h).padStart(2, '0')}:00:00.000Z`

/** Un jeu de données v1 réaliste : toutes les tables, champs facultatifs, suppressions, caractères spéciaux. */
const DONNEES_V1: Record<string, Record<string, unknown>[]> = {
  questions: [
    { id: 'seed-vie', texte: "Qu'est-ce que la vie ?", creeLe: '2026-01-01T00:00:00.000Z', modifieLe: '2026-01-01T00:00:00.000Z' },
    { id: 'q-1', texte: 'Faut-il « tout » accepter ? 🌱 œuvre', creeLe: J(2), modifieLe: J(3) },
    { id: 'q-2', texte: 'Supprimée', creeLe: J(2), modifieLe: J(4), supprimeLe: J(4) },
  ],
  rattachements: [
    { id: 'racine>seed-vie', questionId: 'seed-vie', parentId: 'racine', ordre: 0, creeLe: J(1), modifieLe: J(1) },
    {
      id: 'r-1>q-1',
      questionId: 'q-1',
      parentId: 'r-1',
      ordre: 1.5,
      via: 'approfondir',
      evenements: [
        { type: 'fait', le: J(1) },
        { type: 'retire', le: J(2) },
      ],
      creeLe: J(3),
      modifieLe: J(3),
    },
  ],
  reponses: [
    { id: 'r-1', questionId: 'seed-vie', creeLe: J(2), modifieLe: J(2) },
    { id: 'r-2', questionId: 'seed-vie', creeLe: J(2), modifieLe: J(5), supprimeLe: J(5) },
  ],
  reponseVersions: [
    { id: 'v-1', reponseId: 'r-1', texte: 'Un processus\nsur deux lignes', pourquoi: '', creeLe: J(2) },
    { id: 'v-2', reponseId: 'r-1', texte: 'Un mystère', pourquoi: 'parce que', raison: 'relu', via: 'idee', creeLe: J(3) },
  ],
  classementVersions: [{ id: 'c-1', questionId: 'seed-vie', ordre: ['r-1', '?'], ecartees: ['r-2'], raison: 'test', creeLe: J(3) }],
  contradictions: [{ id: 'r-1~r-2', a: 'r-1', b: 'r-2', note: 'à voir', via: 'saisie', creeLe: J(3), modifieLe: J(3) }],
  astuces: [{ id: 'a-1', situation: 'Stress', astuce: 'Respirer', pourquoi: 'Vague', declencheurs: ['stress', 'peur'], creeLe: J(3), modifieLe: J(3) }],
  soutiens: [{ id: 'a-1>r-1', astuceId: 'a-1', reponseId: 'r-1', creeLe: J(3), modifieLe: J(3) }],
  evaluationsScience: [
    {
      id: 'e-1',
      cible: 'reponse',
      cibleId: 'r-1',
      niveau: 'soutenu',
      justification: 'méta-analyse',
      sources: [{ texte: 'Étude', url: 'https://exemple.org/a?b=c', verifiee: false }],
      origine: 'ia',
      creeLe: J(4),
    },
  ],
  idees: [
    { id: 'i-1', texte: 'À trier', creeLe: J(1), modifieLe: J(1) },
    { id: 'i-2', texte: 'Rangée', rangeeLe: J(2), rangeeEn: { type: 'question', id: 'q-1' }, creeLe: J(1), modifieLe: J(2) },
  ],
  sessions: [
    {
      id: 'courante',
      cible: { type: 'question', id: 'seed-vie' },
      etape: 2,
      options: { questions: true, reponses: true, objections: false, contradictions: true, science: false },
      inclureFilVert: true,
      texteCopie: 'texte',
      texteColle: '',
      propositions: [],
      creeLe: J(5),
      modifieLe: J(5),
    },
  ],
  meta: [
    { cle: 'seedFait', valeur: true },
    { cle: 'derniereSauvegardeLe', valeur: J(4) },
    { cle: 'modifsDepuisSauvegarde', valeur: 7 },
    { cle: 'modifsDepuisLe', valeur: J(4) },
  ],
}

async function remplirV1(nom: string): Promise<void> {
  const v1 = new BaseV1(nom)
  await v1.open()
  for (const [t, fiches] of Object.entries(DONNEES_V1)) await (v1.table(t) as Table<unknown, string>).bulkAdd(fiches)
  expect(v1.verno).toBe(1)
  v1.close()
}

/** Contenu brut de toutes les tables, lu par l'API IndexedDB (sans passer par le schéma Dexie). */
async function lireBrut(nom: string): Promise<{ version: number; tables: Record<string, unknown[]> }> {
  const idb = await new Promise<IDBDatabase>((ok, ko) => {
    const r = indexedDB.open(nom)
    r.onsuccess = () => ok(r.result)
    r.onerror = () => ko(r.error)
  })
  const tables: Record<string, unknown[]> = {}
  for (const t of [...idb.objectStoreNames]) {
    tables[t] = await new Promise<unknown[]>((ok, ko) => {
      const r = idb.transaction(t).objectStore(t).getAll()
      r.onsuccess = () => ok(r.result)
      r.onerror = () => ko(r.error)
    })
  }
  const version = idb.version
  idb.close()
  return { version, tables }
}

const trier = (fiches: unknown[]) =>
  [...(fiches as Record<string, string>[])].sort((a, b) => String(a.id ?? a.cle).localeCompare(String(b.id ?? b.cle)))

describe('montée de version v1 → v2 (données réelles)', () => {
  it('toutes les données v1 sont conservées à l’identique, meta et session comprises ; tags et questionTags vides', async () => {
    const nom = nomNeuf()
    await remplirV1(nom)
    const avant = await lireBrut(nom)
    expect(avant.version).toBe(10) // Dexie : version IndexedDB = verno × 10

    const v2 = new BaseGuide(nom)
    await v2.open()
    expect(v2.verno).toBe(2)
    v2.close()

    const apres = await lireBrut(nom)
    expect(apres.version).toBe(20)
    expect(Object.keys(apres.tables).sort()).toEqual([...Object.keys(avant.tables), 'tags', 'questionTags'].sort())
    for (const [t, fiches] of Object.entries(DONNEES_V1)) {
      expect(trier(apres.tables[t]), t).toEqual(trier(fiches))
      expect(trier(apres.tables[t]), t).toEqual(trier(avant.tables[t]))
    }
    expect(apres.tables.tags).toEqual([])
    expect(apres.tables.questionTags).toEqual([])
  })

  it('après la montée : l’appli relit tout, les index v1 répondent, on peut écrire des tags, et l’export réimporté redonne tout', async () => {
    const nom = nomNeuf()
    await remplirV1(nom)
    const v2 = new BaseGuide(nom)
    await v2.open()
    const d = await chargerDonnees(v2)
    expect(Object.keys(d).sort()).toEqual([...TABLES].sort())
    for (const t of TABLES) if (t in DONNEES_V1) expect(trier(d[t]), t).toEqual(trier(DONNEES_V1[t]))
    expect(d.tags).toEqual([])
    expect(await v2.rattachements.where('parentId').equals('r-1').count()).toBe(1)
    expect(await v2.reponseVersions.where('reponseId').equals('r-1').count()).toBe(2)

    await ecrire(
      [
        { table: 'tags', fiche: { id: 'tag:sante', nom: 'Santé', cle: 'sante', creeLe: J(6), modifieLe: J(6) } },
        { table: 'questionTags', fiche: { id: 'tag:sante>q-1', tagId: 'tag:sante', questionId: 'q-1', creeLe: J(6), modifieLe: J(6) } },
      ],
      v2,
    )
    expect(await v2.questionTags.where('questionId').equals('q-1').count()).toBe(1)
    expect((await v2.meta.get('modifsDepuisSauvegarde'))?.valeur).toBe(8) // le suivi v1 continue

    const tout = await chargerDonnees(v2)
    const l = lireFichier(serialiser(construireExport(tout, J(7))), new Date(J(8)))
    expect(l.ok).toBe(true)
    if (l.ok) for (const t of TABLES) expect(trier(l.fichier.donnees[t]), t).toEqual(trier(tout[t]))
    v2.close()
  })

  it('rouvrir une base déjà en v2 ne change rien (pas de seconde migration)', async () => {
    const nom = nomNeuf()
    await remplirV1(nom)
    const a = new BaseGuide(nom)
    await a.open()
    await a.tags.add({ id: 'tag:x', nom: 'x', cle: 'x', creeLe: J(6), modifieLe: J(6) })
    a.close()
    const avant = await lireBrut(nom)
    const b = new BaseGuide(nom)
    await b.open()
    b.close()
    expect(await lireBrut(nom)).toEqual(avant)
  })

  it('un autre onglet encore ouvert en v1 ne bloque pas la montée de version (Dexie ferme l’ancienne connexion)', async () => {
    const nom = nomNeuf()
    await remplirV1(nom)
    const ancienOnglet = new BaseV1(nom)
    await ancienOnglet.open()
    const v2 = new BaseGuide(nom)
    await v2.open() // résolu : l'ancienne connexion s'est fermée sur « versionchange »
    expect(v2.verno).toBe(2)
    expect(await v2.questions.count()).toBe(3)
    v2.close()
    ancienOnglet.close()
  })

  it('base vierge : création directe en v2 (nouvel appareil)', async () => {
    const nom = nomNeuf()
    const v2 = new BaseGuide(nom)
    await v2.open()
    v2.close()
    const brut = await lireBrut(nom)
    expect(brut.version).toBe(20)
    expect(Object.keys(brut.tables)).toHaveLength(14)
  })

  it('retour arrière : l’ancienne appli (v1) ouvre encore une base v2 (Dexie 4), lit ses données et ne touche pas aux tags', async () => {
    const nom = nomNeuf()
    await remplirV1(nom)
    const v2 = new BaseGuide(nom)
    await v2.open()
    await v2.tags.add({ id: 'tag:x', nom: 'x', cle: 'x', creeLe: J(6), modifieLe: J(6) })
    v2.close()
    const v1 = new BaseV1(nom)
    await v1.open()
    expect(await v1.table('questions').count()).toBe(3)
    await v1.table('idees').add({ id: 'i-3', texte: 'notée par l’ancienne appli', creeLe: J(7), modifieLe: J(7) })
    v1.close()
    const brut = await lireBrut(nom)
    expect(brut.version).toBe(20)
    expect(brut.tables.tags).toHaveLength(1)
    expect(brut.tables.idees).toHaveLength(3)
  })
})
