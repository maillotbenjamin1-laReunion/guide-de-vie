/**
 * Tags et synchro par fichier entre deux appareils (CA-72, CA-73) : cas concurrents dans les deux sens, réimport sans
 * effet. Chaque synchro passe par un vrai fichier (sérialisé, relu, validé par zod).
 */
import { describe, expect, it } from 'vitest'
import type { QuestionTag, Tag } from '../db/types'
import { J, graphe } from '../test/graphe'
import { ajouterTag, fusionnerTags, renommerTag, retirerTag, supprimerTag, type Contexte } from './actions'
import { appliquer, type Ecritures, type Etat } from './etat'
import { evenementsDuLien } from './liens'
import { construireExport, donneesDepuisEtat, fusionner, fusionnerTag, lireFichier, serialiser } from './sauvegarde'
import { doublonsDeNom, questionsDuTag, resoudre, tagsActifs, tagsDeLaQuestion } from './tags'

const horloge = (jour: number, heure = 10, id = 'jamais'): Contexte => ({ maintenant: () => J(jour, heure), nouvelId: () => id })
const neuf = () => graphe({ racines: ['Q1', 'Q2', 'Q3'], reponses: {}, sous: {} })
const faire = (e: Etat, w: Ecritures) => appliquer(w, e)

function fichierDe(source: Etat) {
  const l = lireFichier(serialiser(construireExport(donneesDepuisEtat(source), J(20))), new Date(J(20)))
  if (!l.ok) throw new Error(l.message)
  return l.fichier.donnees
}

/** Export de `source` fusionné dans `cible`. */
const synchroniser = (source: Etat, cible: Etat): Etat =>
  appliquer(fusionner(donneesDepuisEtat(cible), fichierDe(source)).ecritures, cible)

/** Synchro dans les deux sens (téléphone → ordinateur, puis ordinateur → téléphone). */
function allerRetour(tel: Etat, ordi: Etat): [Etat, Etat] {
  const o = synchroniser(tel, ordi)
  return [synchroniser(o, tel), o]
}

/** Ce que l'utilisateur voit : tags actifs, tags de chaque question. */
const vue = (e: Etat) => ({
  tags: tagsActifs(e).map((t) => `${t.id}=${t.nom}`),
  questions: Object.fromEntries(['Q1', 'Q2', 'Q3'].map((q) => [q, tagsDeLaQuestion(e, q).map((t) => t.nom)])),
})

const tri = <T extends { id: string }>(m: ReadonlyMap<string, T>) => [...m.values()].sort((a, b) => (a.id < b.id ? -1 : 1))

/** Les deux appareils ont exactement les mêmes fiches de tags et de liens, et un réimport n'écrit plus rien. */
function convergent(tel: Etat, ordi: Etat) {
  expect(tri(tel.tags)).toEqual(tri(ordi.tags))
  expect(tri(tel.questionTags)).toEqual(tri(ordi.questionTags))
  expect(vue(tel)).toEqual(vue(ordi))
  expect(fusionner(donneesDepuisEtat(tel), fichierDe(ordi)).ecritures).toEqual([])
  expect(fusionner(donneesDepuisEtat(ordi), fichierDe(tel)).ecritures).toEqual([])
}

/** Les deux ordres de synchro donnent le même résultat. */
function dansLesDeuxSens(tel: Etat, ordi: Etat): Etat {
  const [t1, o1] = allerRetour(tel, ordi)
  const [o2, t2] = allerRetour(ordi, tel)
  convergent(t1, o1)
  convergent(t2, o2)
  expect(vue(t1)).toEqual(vue(t2))
  expect(tri(t1.tags)).toEqual(tri(t2.tags))
  return t1
}

/** Point de départ commun : tags « A » sur Q1 et « B » sur Q2, synchronisés. */
function depart(): [Etat, Etat] {
  let tel = faire(neuf(), ajouterTag(neuf(), 'Q1', { nom: 'A' }, horloge(5)))
  tel = faire(tel, ajouterTag(tel, 'Q2', { nom: 'B' }, horloge(5, 11)))
  return [tel, synchroniser(tel, neuf())]
}

describe('CA-72 : même tag créé sur les deux appareils avant toute synchro', () => {
  it('un seul tag « Santé », qui porte les questions des deux appareils', () => {
    const tel = faire(neuf(), ajouterTag(neuf(), 'Q1', { nom: 'Santé' }, horloge(5)))
    const ordi = faire(neuf(), ajouterTag(neuf(), 'Q2', { nom: 'santé' }, horloge(6)))
    const fin = dansLesDeuxSens(tel, ordi)
    expect(tagsActifs(fin).map((t) => t.id)).toEqual(['tag:sante'])
    expect(questionsDuTag(fin, 'tag:sante').map((q) => q.id)).toEqual(['Q1', 'Q2'])
    expect(tagsActifs(fin)[0].nom).toBe('santé') // la fiche la plus récente donne le nom
  })

  it('même question taguée des deux côtés : un seul lien, ses deux marquages gardés', () => {
    const tel = faire(neuf(), ajouterTag(neuf(), 'Q1', { nom: 'Santé' }, horloge(5)))
    const ordi = faire(neuf(), ajouterTag(neuf(), 'Q1', { nom: 'Santé' }, horloge(6)))
    const fin = dansLesDeuxSens(tel, ordi)
    expect(fin.questionTags.size).toBe(1)
    expect(evenementsDuLien(fin.questionTags.get('tag:sante>Q1') as QuestionTag).map((e) => e.le)).toEqual([J(5), J(6)])
  })
})

describe('CA-73 : fusion et suppression de tags l’emportent toujours', () => {
  it('A fusionné dans B sur le téléphone, A ajouté à Q3 sur l’ordinateur plus tard : Q3 porte B partout', () => {
    let [tel, ordi] = depart()
    tel = faire(tel, fusionnerTags(tel, 'tag:a', 'tag:b', horloge(6)))
    ordi = faire(ordi, ajouterTag(ordi, 'Q3', { tagId: 'tag:a' }, horloge(7)))
    const fin = dansLesDeuxSens(tel, ordi)
    expect(vue(fin)).toEqual({ tags: ['tag:b=B'], questions: { Q1: ['B'], Q2: ['B'], Q3: ['B'] } })
  })

  it('A fusionné dans B d’un côté, A renommé (plus tard) de l’autre : le nom suit, la fusion reste', () => {
    let [tel, ordi] = depart()
    tel = faire(tel, fusionnerTags(tel, 'tag:a', 'tag:b', horloge(6)))
    ordi = faire(ordi, renommerTag(ordi, 'tag:a', 'A renommé', horloge(7)))
    const fin = dansLesDeuxSens(tel, ordi)
    expect(fin.tags.get('tag:a')).toMatchObject({ nom: 'A renommé', fusionneDans: 'tag:b' })
    expect(vue(fin).tags).toEqual(['tag:b=B'])
    expect(vue(fin).questions.Q1).toEqual(['B'])
  })

  it('A supprimé d’un côté, renommé (plus tard) de l’autre : A reste supprimé', () => {
    let [tel, ordi] = depart()
    tel = faire(tel, supprimerTag(tel, 'tag:a', horloge(6)))
    ordi = faire(ordi, renommerTag(ordi, 'tag:a', 'A renommé', horloge(7)))
    const fin = dansLesDeuxSens(tel, ordi)
    expect(fin.tags.get('tag:a')).toMatchObject({ nom: 'A renommé', supprimeLe: J(6) })
    expect(vue(fin)).toEqual({ tags: ['tag:b=B'], questions: { Q1: [], Q2: ['B'], Q3: [] } })
  })

  it('A supprimé d’un côté, A ajouté à une autre question (plus tard) de l’autre : A reste supprimé, rien ne réapparaît', () => {
    let [tel, ordi] = depart()
    tel = faire(tel, supprimerTag(tel, 'tag:a', horloge(6)))
    ordi = faire(ordi, ajouterTag(ordi, 'Q3', { tagId: 'tag:a' }, horloge(7)))
    const fin = dansLesDeuxSens(tel, ordi)
    expect(vue(fin)).toEqual({ tags: ['tag:b=B'], questions: { Q1: [], Q2: ['B'], Q3: [] } })
    expect(fin.questionTags.get('tag:a>Q3')?.supprimeLe).toBeUndefined() // le lien existe, ignoré
  })

  it('supprimé d’un côté, fusionné dans un autre de l’autre : supprimé reste vrai ; ses questions vont dans la cible de la fusion', () => {
    let [tel, ordi] = depart()
    tel = faire(tel, supprimerTag(tel, 'tag:a', horloge(6)))
    ordi = faire(ordi, fusionnerTags(ordi, 'tag:a', 'tag:b', horloge(7)))
    const fin = dansLesDeuxSens(tel, ordi)
    expect(fin.tags.get('tag:a')).toMatchObject({ supprimeLe: J(6), fusionneDans: 'tag:b' })
    expect(vue(fin)).toEqual({ tags: ['tag:b=B'], questions: { Q1: ['B'], Q2: ['B'], Q3: [] } })
  })

  it('A fusionné dans B sur un appareil, B fusionné dans A sur l’autre (cycle) : même représentant partout', () => {
    let [tel, ordi] = depart()
    tel = faire(tel, fusionnerTags(tel, 'tag:a', 'tag:b', horloge(6)))
    ordi = faire(ordi, fusionnerTags(ordi, 'tag:b', 'tag:a', horloge(7)))
    const fin = dansLesDeuxSens(tel, ordi)
    expect(resoudre(fin, 'tag:b')).toBe('tag:a')
    expect(vue(fin)).toEqual({ tags: ['tag:a=A'], questions: { Q1: ['A'], Q2: ['A'], Q3: [] } })
  })

  it('A fusionné dans B sur un appareil, dans C sur l’autre : la fusion la plus récente l’emporte, partout', () => {
    let [tel, ordi] = depart()
    tel = faire(tel, ajouterTag(tel, 'Q3', { nom: 'C' }, horloge(5, 12)))
    ordi = synchroniser(tel, ordi)
    tel = faire(tel, fusionnerTags(tel, 'tag:a', 'tag:b', horloge(6)))
    ordi = faire(ordi, fusionnerTags(ordi, 'tag:a', 'tag:c', horloge(7)))
    const fin = dansLesDeuxSens(tel, ordi)
    expect(vue(fin).questions.Q1).toEqual(['C'])
  })
})

describe('liens et renommages concurrents', () => {
  it('tag retiré d’une question d’un côté, puis remis plus tard de l’autre : le plus récent l’emporte, tous les cycles gardés', () => {
    let [tel, ordi] = depart()
    tel = faire(tel, retirerTag(tel, 'Q1', 'tag:a', horloge(6)))
    ordi = faire(ordi, retirerTag(ordi, 'Q1', 'tag:a', horloge(6, 8)))
    ordi = faire(ordi, ajouterTag(ordi, 'Q1', { tagId: 'tag:a' }, horloge(7)))
    const fin = dansLesDeuxSens(tel, ordi)
    expect(vue(fin).questions.Q1).toEqual(['A'])
    expect(evenementsDuLien(fin.questionTags.get('tag:a>Q1') as QuestionTag).map((e) => `${e.type}@${e.le}`)).toEqual([
      `fait@${J(5)}`,
      `retire@${J(6, 8)}`,
      `retire@${J(6)}`,
      `fait@${J(7)}`,
    ])
  })

  it('tag retiré d’un côté (plus tard), resté de l’autre : retiré partout', () => {
    let [tel, ordi] = depart()
    tel = faire(tel, retirerTag(tel, 'Q1', 'tag:a', horloge(8)))
    const fin = dansLesDeuxSens(tel, ordi)
    expect(vue(fin).questions.Q1).toEqual([])
  })

  it('renommé des deux côtés : le renommage le plus récent l’emporte, partout', () => {
    let [tel, ordi] = depart()
    tel = faire(tel, renommerTag(tel, 'tag:a', 'Alpha', horloge(6)))
    ordi = faire(ordi, renommerTag(ordi, 'tag:a', 'Aleph', horloge(7)))
    const fin = dansLesDeuxSens(tel, ordi)
    expect(vue(fin).tags).toEqual(['tag:a=Aleph', 'tag:b=B'])
  })

  it('renommages croisés vers le même nom : deux tags actifs de même nom, signalés comme doublons', () => {
    let [tel, ordi] = depart()
    tel = faire(tel, renommerTag(tel, 'tag:a', 'Santé', horloge(6)))
    ordi = faire(ordi, renommerTag(ordi, 'tag:b', 'santé', horloge(7)))
    const fin = dansLesDeuxSens(tel, ordi)
    expect(doublonsDeNom(fin).map((g) => g.map((t) => t.id))).toEqual([['tag:a', 'tag:b']])
  })

  it('lien vers un tag pas encore reçu : accepté, invisible, puis visible quand le tag arrive', () => {
    const tag: Tag = { id: 'tag:x', nom: 'X', cle: 'x', creeLe: J(5), modifieLe: J(5) }
    const lien: QuestionTag = { id: 'tag:x>Q1', tagId: 'tag:x', questionId: 'Q1', creeLe: J(5), modifieLe: J(5) }
    const sansTag = faire(neuf(), [{ table: 'questionTags', fiche: lien }])
    let ordi = synchroniser(sansTag, neuf())
    expect(ordi.questionTags.size).toBe(1)
    expect(vue(ordi).questions.Q1).toEqual([])
    ordi = synchroniser(faire(sansTag, [{ table: 'tags', fiche: tag }]), ordi)
    expect(vue(ordi).questions.Q1).toEqual(['X'])
  })
})

describe('même nom créé indépendamment sur les deux appareils (même id `tag:<cle>`, `creeLe` différents)', () => {
  it('supprimé sur le téléphone, recréé ensuite sur l’ordinateur avec ses questions : reste actif, dans les deux sens', () => {
    let tel = faire(neuf(), ajouterTag(neuf(), 'Q1', { nom: 'Santé' }, horloge(5)))
    tel = faire(tel, supprimerTag(tel, 'tag:sante', horloge(6)))
    let ordi = faire(neuf(), ajouterTag(neuf(), 'Q2', { nom: 'santé' }, horloge(7)))
    ordi = faire(ordi, ajouterTag(ordi, 'Q3', { tagId: 'tag:sante' }, horloge(7, 11)))
    const fin = dansLesDeuxSens(tel, ordi)
    expect(fin.tags.get('tag:sante')?.supprimeLe).toBeUndefined()
    expect(vue(fin).tags).toEqual(['tag:sante=santé'])
    expect(vue(fin).questions.Q2).toEqual(['santé'])
    expect(vue(fin).questions.Q3).toEqual(['santé'])
  })

  it('l’inverse (création sur l’ordinateur, puis création et suppression plus récentes sur le téléphone) : la plus récente l’emporte, supprimé', () => {
    const ordi = faire(neuf(), ajouterTag(neuf(), 'Q2', { nom: 'santé' }, horloge(5)))
    let tel = faire(neuf(), ajouterTag(neuf(), 'Q1', { nom: 'Santé' }, horloge(6)))
    tel = faire(tel, supprimerTag(tel, 'tag:sante', horloge(7)))
    const fin = dansLesDeuxSens(tel, ordi)
    expect(fin.tags.get('tag:sante')?.supprimeLe).toBe(J(7))
    expect(vue(fin).tags).toEqual([])
  })

  it('fusionné dans B sur le téléphone, recréé ensuite sur l’ordinateur : la recréation n’est pas fusionnée', () => {
    let tel = faire(neuf(), ajouterTag(neuf(), 'Q1', { nom: 'A' }, horloge(5)))
    tel = faire(tel, ajouterTag(tel, 'Q2', { nom: 'B' }, horloge(5, 11)))
    tel = faire(tel, fusionnerTags(tel, 'tag:a', 'tag:b', horloge(6)))
    const ordi = faire(neuf(), ajouterTag(neuf(), 'Q3', { nom: 'A' }, horloge(7)))
    const fin = dansLesDeuxSens(tel, ordi)
    expect(fin.tags.get('tag:a')?.fusionneDans).toBeUndefined()
    expect(vue(fin)).toEqual({ tags: ['tag:a=A', 'tag:b=B'], questions: { Q1: ['A'], Q2: ['B'], Q3: ['A'] } })
  })

  it('renommé sur le téléphone, même nom d’origine recréé ensuite sur l’ordinateur : une seule fiche, la plus récente (documenté, SPEC 4.4)', () => {
    let tel = faire(neuf(), ajouterTag(neuf(), 'Q1', { nom: 'Santé' }, horloge(5)))
    tel = faire(tel, renommerTag(tel, 'tag:sante', 'Corps', horloge(6)))
    const ordi = faire(neuf(), ajouterTag(neuf(), 'Q2', { nom: 'santé' }, horloge(7)))
    const fin = dansLesDeuxSens(tel, ordi)
    expect(vue(fin)).toEqual({ tags: ['tag:sante=santé'], questions: { Q1: ['santé'], Q2: ['santé'], Q3: [] } })
  })
})

describe('fusions concurrentes au même instant', () => {
  it('A fusionné dans B et dans C avec le même modifieLe : la plus petite cible (B), dans les deux sens', () => {
    let [tel, ordi] = depart()
    tel = faire(tel, ajouterTag(tel, 'Q3', { nom: 'C' }, horloge(5, 12)))
    ordi = synchroniser(tel, ordi)
    tel = faire(tel, fusionnerTags(tel, 'tag:a', 'tag:c', horloge(6)))
    ordi = faire(ordi, fusionnerTags(ordi, 'tag:a', 'tag:b', horloge(6)))
    const fin = dansLesDeuxSens(tel, ordi)
    expect(fin.tags.get('tag:a')?.fusionneDans).toBe('tag:b')
    expect(vue(fin).questions.Q1).toEqual(['B'])
  })
})

describe('fusionnerTag (règle des champs collants)', () => {
  const t = (extra: Partial<Tag>): Tag => ({ id: 'tag:a', nom: 'A', cle: 'a', creeLe: J(1), modifieLe: J(1), ...extra })

  it('reprend supprimeLe et fusionneDans du perdant s’ils manquent au gagnant ; sinon garde ceux du gagnant', () => {
    expect(fusionnerTag(t({ nom: 'Neuf', modifieLe: J(3) }), t({ supprimeLe: J(2), fusionneDans: 'B', modifieLe: J(2) }))).toEqual(
      t({ nom: 'Neuf', modifieLe: J(3), supprimeLe: J(2), fusionneDans: 'B' }),
    )
    expect(fusionnerTag(t({ fusionneDans: 'C', supprimeLe: J(3), modifieLe: J(3) }), t({ fusionneDans: 'B', supprimeLe: J(2) }))).toMatchObject({
      fusionneDans: 'C',
      supprimeLe: J(3),
    })
  })

  it('ne recopie rien d’une autre création du même id (creeLe différent) : le gagnant reste tel quel', () => {
    const gagnant = t({ creeLe: J(4), modifieLe: J(4) })
    expect(fusionnerTag(gagnant, t({ supprimeLe: J(2), fusionneDans: 'B', modifieLe: J(2) }))).toEqual(gagnant)
  })

  it('même modifieLe, fusionneDans différents : la plus petite valeur, quel que soit l’ordre', () => {
    const b = t({ fusionneDans: 'tag:b', modifieLe: J(3) })
    const c = t({ fusionneDans: 'tag:c', modifieLe: J(3) })
    expect(fusionnerTag(b, c).fusionneDans).toBe('tag:b')
    expect(fusionnerTag(c, b).fusionneDans).toBe('tag:b')
    expect(fusionnerTag(t({ fusionneDans: 'tag:c', modifieLe: J(4) }), t({ fusionneDans: 'tag:b', modifieLe: J(3) })).fusionneDans).toBe('tag:c')
  })

  it('local plus récent sans le champ collant : seul ce champ est ajouté (et réimporter ne change plus rien)', () => {
    const local = t({ nom: 'Local', modifieLe: J(5) })
    const distant = t({ supprimeLe: J(3), modifieLe: J(3) })
    const d = (tags: Tag[]) => ({ ...donneesDepuisEtat(neuf()), tags })
    const { ecritures } = fusionner(d([local]), d([distant]))
    expect(ecritures).toEqual([{ table: 'tags', fiche: { ...local, supprimeLe: J(3) } }])
    expect(fusionner(d([{ ...local, supprimeLe: J(3) }]), d([distant])).ecritures).toEqual([])
  })
})
