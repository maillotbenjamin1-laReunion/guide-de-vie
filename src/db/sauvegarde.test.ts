import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { construireExport, lireFichier, lireSuivi, type FichierExport } from '../domain/sauvegarde'
import type { Donnees } from '../domain/etat'
import { compteurs, questionsDuTag, souventUtilises, tagsDeLaQuestion } from '../domain/tags'
import { ecrire, importerEnFusion, marquerSauvegarde, remplacerTout } from './ecrire'
import { chargerDonnees, chargerInstantane } from './etat'
import { BaseGuide } from './schema'
import { demanderStockagePersistant, stockageProtege } from './stockage'
import type { Idee, QuestionTag, ReponseVersion, Tag } from './types'

let base: BaseGuide
let n = 0

beforeEach(async () => {
  base = new BaseGuide(`test-sauvegarde-${++n}`)
  await base.open()
})
afterEach(async () => {
  await base.delete()
})

const J = (jour: number) => `2026-12-${String(jour).padStart(2, '0')}T10:00:00.000Z`
const idee = (id: string, texte = 'x', modifieLe = J(1)): Idee => ({ id, texte, creeLe: J(1), modifieLe })
const version = (id: string, texte = 't'): ReponseVersion => ({ id, reponseId: 'r1', texte, pourquoi: '', creeLe: J(1) })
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

describe('suivi des modifications', () => {
  it('chaque écriture compte une modification ; la date de la première est notée', async () => {
    expect(await suivi()).toMatchObject({ modifsDepuisSauvegarde: 0 })
    await ecrire([{ table: 'idees', fiche: idee('i1') }], base)
    const s1 = await suivi()
    expect(s1.modifsDepuisSauvegarde).toBe(1)
    expect(s1.modifsDepuisLe).toBeDefined()
    await ecrire([{ table: 'idees', fiche: idee('i2') }], base)
    const s2 = await suivi()
    expect(s2.modifsDepuisSauvegarde).toBe(2)
    expect(s2.modifsDepuisLe).toBe(s1.modifsDepuisLe)
  })

  it('une écriture qui échoue ne compte pas', async () => {
    await ecrire([{ table: 'reponseVersions', fiche: version('v1') }], base)
    await expect(ecrire([{ table: 'reponseVersions', fiche: version('v1') }], base)).rejects.toThrow()
    expect((await suivi()).modifsDepuisSauvegarde).toBe(1)
  })

  it('marquerSauvegarde remet le compteur à zéro et note la date', async () => {
    await ecrire([{ table: 'idees', fiche: idee('i1') }], base)
    await marquerSauvegarde(J(5), base)
    expect(await suivi()).toEqual({ derniereSauvegardeLe: J(5), modifsDepuisSauvegarde: 0, modifsDepuisLe: undefined })
  })

  it('marquerSauvegarde retire seulement les modifications exportées : celles faites pendant l’export restent', async () => {
    await ecrire([{ table: 'idees', fiche: idee('i1') }], base)
    await ecrire([{ table: 'idees', fiche: idee('i2') }], base)
    // Données figées pour l'export, avec leur compteur (même transaction).
    const instantane = await chargerInstantane(base)
    expect(instantane.modifsDepuisSauvegarde).toBe(2)
    expect([...instantane.etat.idees.keys()].sort()).toEqual(['i1', 'i2'])
    // Pendant que la feuille de partage est ouverte, une nouvelle idée est notée.
    await ecrire([{ table: 'idees', fiche: idee('i3') }], base)
    await marquerSauvegarde(J(5), base, instantane.modifsDepuisSauvegarde)
    const s = await suivi()
    expect(s.derniereSauvegardeLe).toBe(J(5))
    expect(s.modifsDepuisSauvegarde).toBe(1)
  })

  it('marquerSauvegarde ne descend jamais sous zéro', async () => {
    await ecrire([{ table: 'idees', fiche: idee('i1') }], base)
    await marquerSauvegarde(J(5), base, 3)
    expect(await suivi()).toMatchObject({ modifsDepuisSauvegarde: 0, modifsDepuisLe: undefined })
  })
})

describe('importerEnFusion', () => {
  it('ajoute ce qui manque, puis ne change plus rien au second import (idempotent)', async () => {
    await ecrire([{ table: 'idees', fiche: idee('locale', 'ici') }], base)
    await marquerSauvegarde(J(5), base)
    const f = fichier({ idees: [idee('distante', 'là-bas')], reponseVersions: [version('v1')] })

    expect(await importerEnFusion(f, base)).toEqual({ ajouts: 2, misesAJour: 0 })
    const d1 = await chargerDonnees(base)
    expect(d1.idees.map((i) => i.id).sort()).toEqual(['distante', 'locale'])
    expect(d1.reponseVersions).toHaveLength(1)
    expect((await suivi()).modifsDepuisSauvegarde).toBe(1)

    expect(await importerEnFusion(f, base)).toEqual({ ajouts: 0, misesAJour: 0 })
    expect(await chargerDonnees(base)).toEqual(d1)
    // Un import sans effet ne compte pas comme une modification.
    expect((await suivi()).modifsDepuisSauvegarde).toBe(1)
  })

  it('remplace une fiche modifiable par une plus récente, jamais une fiche en ajout seul', async () => {
    await ecrire(
      [
        { table: 'idees', fiche: idee('i1', 'ancienne', J(1)) },
        { table: 'reponseVersions', fiche: version('v1', 'original') },
      ],
      base,
    )
    const f = fichier({ idees: [idee('i1', 'récente', J(3))], reponseVersions: [version('v1', 'trafiqué')] })
    expect(await importerEnFusion(f, base)).toEqual({ ajouts: 0, misesAJour: 1 })
    expect((await base.idees.get('i1'))?.texte).toBe('récente')
    expect((await base.reponseVersions.get('v1'))?.texte).toBe('original')
  })
})

describe('remplacerTout', () => {
  it('remplace toutes les tables de données ; garde meta et la session locale', async () => {
    await ecrire(
      [
        { table: 'idees', fiche: idee('ancienne') },
        { table: 'reponseVersions', fiche: version('v-ancienne') },
      ],
      base,
    )
    await base.meta.put({ cle: 'seedFait', valeur: true })
    await base.sessions.put({
      id: 'courante',
      cible: { type: 'question', id: 'q' },
      etape: 1,
      options: { questions: true, reponses: true, objections: true, contradictions: false, science: true },
      inclureFilVert: false,
      texteColle: '',
      propositions: [],
      creeLe: J(1),
      modifieLe: J(1),
    })

    await remplacerTout(fichier({ idees: [idee('nouvelle')], reponseVersions: [version('v-nouvelle')] }), base)

    const d = await chargerDonnees(base)
    expect(d.idees.map((i) => i.id)).toEqual(['nouvelle'])
    expect(d.reponseVersions.map((v) => v.id)).toEqual(['v-nouvelle'])
    expect(await base.meta.get('seedFait')).toEqual({ cle: 'seedFait', valeur: true })
    expect(await base.sessions.count()).toBe(1)
    expect((await suivi()).modifsDepuisSauvegarde).toBeGreaterThan(0)
  })

  it('tout ou rien : si une écriture échoue, les anciennes données sont intactes', async () => {
    await ecrire([{ table: 'idees', fiche: idee('precieuse') }], base)
    // Doublon d'id dans une table en ajout seul (fichier non dédoublonné) : bulkAdd échoue.
    const casse = fichier({ idees: [idee('nouvelle')], reponseVersions: [version('v1'), version('v1')] })
    await expect(remplacerTout(casse, base)).rejects.toThrow()
    const d = await chargerDonnees(base)
    expect(d.idees.map((i) => i.id)).toEqual(['precieuse'])
    expect(d.reponseVersions).toEqual([])
  })
})

describe('fichiers format 1 dans l’appli v2 (CA-74)', () => {
  const tag: Tag = { id: 'tag:sante', nom: 'Santé', cle: 'sante', creeLe: J(2), modifieLe: J(2) }
  const lien: QuestionTag = { id: 'tag:sante>q1', tagId: 'tag:sante', questionId: 'q1', creeLe: J(2), modifieLe: J(2) }
  /** Un vrai fichier format 1 (10 tables), relu comme l'appli le fait. */
  function fichierV1(idees: Idee[]): FichierExport {
    const { tags: _t, questionTags: _q, ...dix } = { ...vide(), idees }
    const l = lireFichier(JSON.stringify({ app: 'guide-de-vie', schemaVersion: 1, exporteLe: J(10), donnees: dix }), new Date(J(11)))
    if (!l.ok) throw new Error(l.message)
    expect(l.fichier.formatOrigine).toBe(1)
    return l.fichier
  }

  it('Fusionner : accepté, les tags locaux restent intacts', async () => {
    await ecrire([{ table: 'tags', fiche: tag }, { table: 'questionTags', fiche: lien }], base)
    const bilan = await importerEnFusion(fichierV1([idee('d1', 'Distante')]), base)
    expect(bilan).toEqual({ ajouts: 1, misesAJour: 0 })
    const d = await chargerDonnees(base)
    expect(d.tags).toEqual([tag])
    expect(d.questionTags).toEqual([lien])
  })

  it('Tout remplacer : les tables du format 1 sont remplacées, les tags de cet appareil restent intacts', async () => {
    await ecrire([{ table: 'tags', fiche: tag }, { table: 'questionTags', fiche: lien }, { table: 'idees', fiche: idee('locale') }], base)
    await remplacerTout(fichierV1([idee('d1', 'Distante')]), base)
    const d = await chargerDonnees(base)
    expect(d.idees.map((i) => i.id)).toEqual(['d1'])
    expect(d.tags).toEqual([tag])
    expect(d.questionTags).toEqual([lien])
  })

  it('Tout remplacer (format 1) : les liens locaux vers des questions disparues ne s’affichent nulle part et ne comptent pas', async () => {
    const q1 = { id: 'q1', texte: 'Locale', creeLe: J(1), modifieLe: J(1) }
    const q2 = { id: 'q2', texte: 'Distante', creeLe: J(1), modifieLe: J(1) }
    const lien2: QuestionTag = { ...lien, id: 'tag:sante>q2', questionId: 'q2' }
    await ecrire([{ table: 'questions', fiche: q1 }, { table: 'tags', fiche: tag }, { table: 'questionTags', fiche: lien }, { table: 'questionTags', fiche: lien2 }], base)
    const { tags: _t, questionTags: _q, ...dix } = { ...vide(), questions: [q2] }
    const l = lireFichier(JSON.stringify({ app: 'guide-de-vie', schemaVersion: 1, exporteLe: J(10), donnees: dix }), new Date(J(11)))
    if (!l.ok) throw new Error(l.message)
    await remplacerTout(l.fichier, base)
    const { etat } = await chargerInstantane(base)
    expect(etat.questions.has('q1')).toBe(false)
    expect(etat.questionTags.size).toBe(2) // conservés tels quels (CA-74)…
    expect(tagsDeLaQuestion(etat, 'q1')).toEqual([]) // … mais ignorés
    expect(questionsDuTag(etat, 'tag:sante').map((q) => q.id)).toEqual(['q2'])
    expect(compteurs(etat).get('tag:sante')).toBe(1)
    expect(souventUtilises(etat, 'q2')).toEqual([])
    expect(souventUtilises(etat, 'autre').map((t) => [t.id, compteurs(etat).get(t.id)])).toEqual([['tag:sante', 1]])
  })

  it('Tout remplacer avec un fichier format 2 remplace aussi les tags (y compris par rien)', async () => {
    await ecrire([{ table: 'tags', fiche: tag }, { table: 'questionTags', fiche: lien }], base)
    const autre: Tag = { id: 'tag:corps', nom: 'Corps', cle: 'corps', creeLe: J(3), modifieLe: J(3) }
    const l = lireFichier(JSON.stringify(fichier({ tags: [autre] })), new Date(J(11)))
    if (!l.ok) throw new Error(l.message)
    expect(l.fichier.formatOrigine).toBe(2)
    await remplacerTout(l.fichier, base)
    const d = await chargerDonnees(base)
    expect(d.tags).toEqual([autre])
    expect(d.questionTags).toEqual([])
  })
})

describe('stockage persistant (CA-12)', () => {
  it('indisponible (HTTP, vieux navigateur) : null, sans erreur', async () => {
    expect(await stockageProtege(undefined)).toBeNull()
    expect(await stockageProtege({})).toBeNull()
    expect(await demanderStockagePersistant({ installee: false }, undefined, base)).toBeNull()
    expect(await demanderStockagePersistant({ installee: false }, {}, base)).toBeNull()
  })

  it('stockageProtege renvoie l’état du navigateur, null si la question échoue', async () => {
    expect(await stockageProtege({ persisted: async () => true })).toBe(true)
    expect(await stockageProtege({ persisted: async () => false })).toBe(false)
    expect(await stockageProtege({ persisted: () => Promise.reject(new Error('non')) })).toBeNull()
  })

  it('déjà protégé : ne redemande pas', async () => {
    const persist = vi.fn(async () => true)
    expect(await demanderStockagePersistant({ installee: false }, { persist, persisted: async () => true }, base)).toBe(true)
    expect(persist).not.toHaveBeenCalled()
  })

  it('demande une seule fois dans un onglet, à chaque démarrage dans l’appli installée', async () => {
    const persist = vi.fn(async () => false)
    const s = { persist, persisted: async () => false }
    expect(await demanderStockagePersistant({ installee: false }, s, base)).toBe(false)
    expect(await demanderStockagePersistant({ installee: false }, s, base)).toBe(false)
    expect(persist).toHaveBeenCalledTimes(1)
    await demanderStockagePersistant({ installee: true }, s, base)
    expect(persist).toHaveBeenCalledTimes(2)
  })

  it('accordé : renvoie true ; une erreur du navigateur ne remonte pas', async () => {
    expect(await demanderStockagePersistant({ installee: false }, { persist: async () => true, persisted: async () => false }, base)).toBe(true)
    expect(
      await demanderStockagePersistant(
        { installee: true },
        { persist: () => Promise.reject(new Error('refus')), persisted: async () => false },
        base,
      ),
    ).toBeNull()
  })
})
