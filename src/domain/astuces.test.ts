/**
 * Astuces (CA-46, CA-47, CA-3, CA-49, CA-51) : actions pures, liens « soutient », recherche, fil vert inchangé,
 * fusion de deux appareils (export réel relu par zod, réimport idempotent).
 */
import { describe, expect, it } from 'vitest'
import { J, graphe } from '../test/graphe'
import {
  creerAstuce,
  ErreurAction,
  ErreurChampAstuce,
  evaluerScience,
  modifierAstuce,
  rangerIdeeEnAstuce,
  retirerSoutien,
  soutenirReponse,
  supprimerAstuce,
  suppressionReponse,
  type Contexte,
} from './actions'
import { astucesTriees, lireDeclencheurs, soutiensDeLAstuce, soutiensDeLaReponse, texteDeclencheurs } from './astuces'
import { classementEffectif } from './classement'
import { contradictionsActives } from './contradictions'
import { appliquer, construireEtat, type Etat } from './etat'
import { estATrier } from './idees'
import { arbreFilVert, reponsesFilVert } from './filVert'
import { IndexRecherche } from './recherche'
import { construireExport, donneesDepuisEtat, fusionner, lireFichier, serialiser } from './sauvegarde'
import { niveauCourant } from './science'

let compteur = 0
const horloge = (jour: number, heure = 10): Contexte => ({ maintenant: () => J(jour, heure), nouvelId: () => `id-${jour}-${heure}-${++compteur}` })

/** Q1 : a1 (n°1), a2 ; Q2 : b1 (n°1). */
const base = (): Etat => graphe({ racines: ['Q1', 'Q2'], reponses: { Q1: ['a1', 'a2'], Q2: ['b1'] }, sous: {} })

const saisie = { situation: "Quand je n'arrive pas à trancher", astuce: 'Pile ou face', pourquoi: 'Révèle ma préférence', declencheurs: 'décider, trancher' }

/** État avec une astuce créée (id connu). */
function avecAstuce(etat: Etat = base(), s = saisie, jour = 5): { etat: Etat; id: string } {
  const e = creerAstuce(etat, s, horloge(jour))
  return { etat: appliquer(e, etat), id: e[0].fiche.id }
}

describe('lireDeclencheurs (CA-46)', () => {
  it('virgules, points-virgules, retours à la ligne ; espaces, « # » et vides retirés ; doublons (casse, accents) ignorés', () => {
    expect(lireDeclencheurs(' décider ,trancher,, #hésiter ; Décider\nDECIDER\n  temps   libre ')).toEqual([
      'décider',
      'trancher',
      'hésiter',
      'temps libre',
    ])
    expect(lireDeclencheurs('')).toEqual([])
    expect(lireDeclencheurs(' , ; # ')).toEqual([])
    expect(texteDeclencheurs(['a', 'b c'])).toBe('a, b c')
  })
})

describe('créer, modifier, supprimer une astuce', () => {
  it('création : champs nettoyés, déclencheurs en liste, dates', () => {
    const e = creerAstuce(base(), { situation: '  Quand X ', astuce: ' Y ', declencheurs: 'a, b' }, horloge(5))
    expect(e).toHaveLength(1)
    expect(e[0]).toMatchObject({
      table: 'astuces',
      fiche: { situation: 'Quand X', astuce: 'Y', pourquoi: '', declencheurs: ['a', 'b'], creeLe: J(5), modifieLe: J(5) },
    })
  })

  it('Situation et Astuce obligatoires : erreur sur le bon champ', () => {
    const essai = (s: Partial<typeof saisie>) => {
      try {
        creerAstuce(base(), { ...saisie, ...s })
      } catch (e) {
        return e instanceof ErreurChampAstuce ? e.champ : 'autre'
      }
      return null
    }
    expect(essai({ situation: '   ' })).toBe('situation')
    expect(essai({ astuce: '\n' })).toBe('astuce')
    expect(essai({ pourquoi: '', declencheurs: '' })).toBeNull()
  })

  it('modification : fiche remplacée, `modifieLe` strictement après même si l’horloge recule ; rien si identique', () => {
    const { etat, id } = avecAstuce()
    expect(modifierAstuce(etat, id, { ...saisie, declencheurs: 'décider,trancher' }, horloge(6))).toEqual([])
    const e = modifierAstuce(etat, id, { ...saisie, astuce: 'Lancer une pièce', declencheurs: 'trancher' }, horloge(3))
    expect(e[0].fiche).toMatchObject({ id, astuce: 'Lancer une pièce', declencheurs: ['trancher'], creeLe: J(5) })
    expect(Date.parse((e[0].fiche as { modifieLe: string }).modifieLe)).toBe(Date.parse(J(5)) + 1)
  })

  it('suppression logique : la fiche reste, avec `supprimeLe` ; disparaît de la liste ; plus modifiable', () => {
    const { etat, id } = avecAstuce()
    const apres = appliquer(supprimerAstuce(etat, id, horloge(6)), etat)
    expect(apres.astuces.get(id)?.supprimeLe).toBe(J(6))
    expect(astucesTriees(apres)).toEqual([])
    expect(() => modifierAstuce(apres, id, saisie)).toThrow("Cette astuce n'existe plus.")
    expect(() => supprimerAstuce(apres, id)).toThrow(ErreurAction)
  })

  it('liste : la plus récente en haut', () => {
    let { etat } = avecAstuce(base(), saisie, 5)
    ;({ etat } = avecAstuce(etat, { ...saisie, situation: 'Quand plus tard' }, 7))
    ;({ etat } = avecAstuce(etat, { ...saisie, situation: 'Quand entre les deux' }, 6))
    expect(astucesTriees(etat).map((a) => a.situation)).toEqual(['Quand plus tard', 'Quand entre les deux', saisie.situation])
  })
})

describe('liens « soutient » (CA-47)', () => {
  it('id déterministe `astuce>reponse`, visible des deux côtés', () => {
    const { etat, id } = avecAstuce()
    const e = soutenirReponse(etat, id, 'a1', horloge(6))
    expect(e).toEqual([{ table: 'soutiens', fiche: { id: `${id}>a1`, astuceId: id, reponseId: 'a1', creeLe: J(6), modifieLe: J(6) } }])
    const apres = appliquer(e, etat)
    expect(soutiensDeLAstuce(apres, id).map((s) => s.reponseId)).toEqual(['a1'])
    expect(soutiensDeLaReponse(apres, 'a1').map((s) => s.astuceId)).toEqual([id])
    expect(soutiensDeLaReponse(apres, 'a2')).toEqual([])
  })

  it('refus : déjà liées, astuce ou réponse disparue', () => {
    const { etat, id } = avecAstuce()
    const lie = appliquer(soutenirReponse(etat, id, 'a1', horloge(6)), etat)
    expect(() => soutenirReponse(lie, id, 'a1')).toThrow('Cette astuce soutient déjà cette réponse.')
    expect(() => soutenirReponse(etat, 'zz', 'a1')).toThrow("Cette astuce n'existe plus.")
    expect(() => soutenirReponse(etat, id, 'zz')).toThrow("Cette réponse n'existe plus.")
  })

  it('retrait logique daté ; refait ensuite = même fiche reprise, sans `supprimeLe`', () => {
    const { etat, id } = avecAstuce()
    const lie = appliquer(soutenirReponse(etat, id, 'a1', horloge(6)), etat)
    const retire = appliquer(retirerSoutien(lie, `${id}>a1`, horloge(7)), lie)
    expect(retire.soutiens.get(`${id}>a1`)?.supprimeLe).toBe(J(7))
    expect(soutiensDeLaReponse(retire, 'a1')).toEqual([])
    expect(() => retirerSoutien(retire, `${id}>a1`)).toThrow("Ce lien « soutient » n'existe plus.")
    const refait = soutenirReponse(retire, id, 'a1', horloge(8))
    expect(refait[0].fiche).toEqual({
      id: `${id}>a1`,
      astuceId: id,
      reponseId: 'a1',
      creeLe: J(8),
      modifieLe: J(8),
      evenements: [
        { type: 'fait', le: J(6) },
        { type: 'retire', le: J(7) },
      ],
    })
    expect(retire.soutiens.size).toBe(1)
  })

  it('références disparues ignorées à l’affichage, rien n’est réécrit sur le lien', () => {
    const { etat, id } = avecAstuce()
    let e = appliquer([...soutenirReponse(etat, id, 'a1', horloge(6)), ...soutenirReponse(etat, id, 'b1', horloge(6))], etat)
    // Réponse supprimée : plus dans « Soutient ».
    e = appliquer(suppressionReponse(e, 'a1', horloge(7)).ecritures, e)
    expect(soutiensDeLAstuce(e, id).map((s) => s.reponseId)).toEqual(['b1'])
    // Astuce supprimée : plus dans « Soutenue par ».
    e = appliquer(supprimerAstuce(e, id, horloge(8)), e)
    expect(soutiensDeLaReponse(e, 'b1')).toEqual([])
    expect([...e.soutiens.values()].every((s) => !s.supprimeLe)).toBe(true)
    // Lien vers une réponse pas encore reçue (fusion partielle) : ignoré.
    const orphelin = construireEtat({ soutiens: [{ id: 'x>y', astuceId: 'x', reponseId: 'y', creeLe: J(1), modifieLe: J(1) }] })
    expect(soutiensDeLAstuce(orphelin, 'x')).toEqual([])
    expect(soutiensDeLaReponse(orphelin, 'y')).toEqual([])
  })

  it('soutenir ou retirer ne change ni le classement, ni le fil vert, ni les contradictions actives', () => {
    const { etat, id } = avecAstuce()
    const lie = appliquer(soutenirReponse(etat, id, 'a2', horloge(6)), etat)
    const retire = appliquer(retirerSoutien(lie, `${id}>a2`, horloge(7)), lie)
    for (const e of [lie, retire]) {
      expect(classementEffectif(e, 'Q1')).toEqual(classementEffectif(etat, 'Q1'))
      expect([...reponsesFilVert(e)]).toEqual([...reponsesFilVert(etat)])
      expect(arbreFilVert(e)).toEqual(arbreFilVert(etat))
      expect(contradictionsActives(e)).toEqual(contradictionsActives(etat))
    }
    // Les écritures ne touchent que la table des soutiens.
    expect(soutenirReponse(etat, id, 'a2').map((x) => x.table)).toEqual(['soutiens'])
  })
})

describe('ranger une idée en astuce (CA-3)', () => {
  const avecIdee = () =>
    appliquer([{ table: 'idees', fiche: { id: 'i1', texte: 'Respirer avant de parler', creeLe: J(2), modifieLe: J(2) } }], base())

  it('crée l’astuce, l’idée quitte la liste, marquée rangée avec un lien vers l’astuce', () => {
    const etat = avecIdee()
    const e = rangerIdeeEnAstuce(etat, 'i1', { situation: 'Quand je m’énerve', astuce: 'Respirer avant de parler', declencheurs: 'colère' }, horloge(5))
    const apres = appliquer(e, etat)
    const a = astucesTriees(apres)[0]
    expect(a).toMatchObject({ situation: 'Quand je m’énerve', astuce: 'Respirer avant de parler', declencheurs: ['colère'] })
    const i = apres.idees.get('i1')!
    expect(estATrier(i)).toBe(false)
    expect(i.rangeeEn).toEqual({ type: 'astuce', id: a.id })
    expect(i.rangeeLe).toBe(J(5))
    expect(i.supprimeLe).toBeUndefined()
  })

  it('refus : idée déjà rangée ou supprimée ; champ manquant', () => {
    const etat = avecIdee()
    const rangee = appliquer(rangerIdeeEnAstuce(etat, 'i1', saisie, horloge(5)), etat)
    expect(() => rangerIdeeEnAstuce(rangee, 'i1', saisie)).toThrow('Cette idée est déjà rangée.')
    expect(() => rangerIdeeEnAstuce(etat, 'zz', saisie)).toThrow("Cette idée n'existe plus.")
    expect(() => rangerIdeeEnAstuce(etat, 'i1', { ...saisie, situation: '' })).toThrow(ErreurChampAstuce)
  })
})

describe('recherche des astuces (CA-49, CA-51)', () => {
  const index = (etat: Etat) => {
    const i = new IndexRecherche()
    i.synchroniser(etat)
    return i
  }
  const astucesTrouvees = (etat: Etat, requete: string) => index(etat).chercher(requete, { types: ['astuce'] }).map((t) => t.id)

  it('le déclencheur « trancher » est trouvé par « tranchér », « TRANCHER », « tranhcer », « tranch »', () => {
    const { etat, id } = avecAstuce(base(), { situation: 'Quand je bloque', astuce: 'Lancer une pièce', pourquoi: '', declencheurs: 'trancher' })
    for (const r of ['tranchér', 'TRANCHER', 'tranhcer', 'tranch']) expect(astucesTrouvees(etat, r), r).toEqual([id])
  })

  it('tous les champs : situation, astuce, pourquoi, déclencheurs', () => {
    const { etat, id } = avecAstuce(base(), { situation: 'Quand je panique', astuce: 'Respirer lentement', pourquoi: 'Le cœur ralentit', declencheurs: 'réunion' })
    for (const r of ['panique', 'respirer', 'coeur', 'reunion']) expect(astucesTrouvees(etat, r), r).toEqual([id])
  })

  it('index à jour : modification, suppression', () => {
    const { etat, id } = avecAstuce(base(), { ...saisie, declencheurs: 'girafe' })
    const i = index(etat)
    expect(i.chercher('girafe').map((t) => t.id)).toEqual([id])
    const modifie = appliquer(modifierAstuce(etat, id, { ...saisie, declencheurs: 'zèbre' }, horloge(6)), etat)
    i.synchroniser(modifie)
    expect(i.chercher('girafe')).toEqual([])
    expect(i.chercher('zebre').map((t) => t.id)).toEqual([id])
    i.synchroniser(appliquer(supprimerAstuce(modifie, id, horloge(7)), modifie))
    expect(i.chercher('zebre')).toEqual([])
  })
})

describe('science sur le « Pourquoi ça marche » (CA-S10)', () => {
  it('évaluation à la main d’une astuce (cible `astuce`), refusée si elle est supprimée', () => {
    const { etat, id } = avecAstuce()
    const e = evaluerScience(etat, 'astuce', id, { niveau: 'soutenu', justification: 'x', sources: [] }, horloge(6))
    expect(e[0].fiche).toMatchObject({ cible: 'astuce', cibleId: id, niveau: 'soutenu', origine: 'manuel' })
    expect(niveauCourant(appliquer(e, etat), id)).toBe('soutenu')
    const supprimee = appliquer(supprimerAstuce(etat, id, horloge(6)), etat)
    expect(() => evaluerScience(supprimee, 'astuce', id, { niveau: 'soutenu', justification: '', sources: [] })).toThrow("Cette astuce n'existe plus.")
  })
})

describe('astuces et synchro par fichier (CA-7)', () => {
  /** Export de `source` (fichier réel : sérialisé, relu et validé par zod) fusionné dans `cible`. */
  function synchroniser(source: Etat, cible: Etat): Etat {
    const texte = serialiser(construireExport(donneesDepuisEtat(source), J(20)))
    const lecture = lireFichier(texte, new Date(J(20)))
    if (!lecture.ok) throw new Error(lecture.message)
    return appliquer(fusionner(donneesDepuisEtat(cible), lecture.fichier.donnees).ecritures, cible)
  }

  it('astuce et lien créés sur le téléphone arrivent sur l’ordinateur ; réimport sans effet', () => {
    const { etat: tel0, id } = avecAstuce()
    const tel = appliquer(soutenirReponse(tel0, id, 'a1', horloge(6)), tel0)
    const ordi = synchroniser(tel, base())
    expect(soutiensDeLaReponse(ordi, 'a1').map((s) => s.astuceId)).toEqual([id])
    expect(ordi.astuces.get(id)).toEqual(tel.astuces.get(id))
    const texte = serialiser(construireExport(donneesDepuisEtat(tel), J(20)))
    const lecture = lireFichier(texte, new Date(J(20)))
    if (!lecture.ok) throw new Error(lecture.message)
    expect(fusionner(donneesDepuisEtat(ordi), lecture.fichier.donnees).ecritures).toEqual([])
  })

  it('même lien fait des deux côtés : une seule fiche ; retiré d’un côté plus tard : retiré partout', () => {
    const { etat: commun, id } = avecAstuce()
    let tel = appliquer(soutenirReponse(commun, id, 'b1', horloge(6)), commun)
    let ordi = appliquer(soutenirReponse(commun, id, 'b1', horloge(7)), commun)
    tel = synchroniser(ordi, tel)
    expect([...tel.soutiens.keys()]).toEqual([`${id}>b1`])
    ordi = appliquer(retirerSoutien(ordi, `${id}>b1`, horloge(8)), ordi)
    tel = synchroniser(ordi, tel)
    expect(soutiensDeLaReponse(tel, 'b1')).toEqual([])
    ordi = synchroniser(tel, ordi)
    expect(soutiensDeLaReponse(ordi, 'b1')).toEqual([])
  })

  it('astuce modifiée des deux côtés : la plus récente l’emporte ; supprimée plus tard : supprimée partout', () => {
    const { etat: commun, id } = avecAstuce()
    let tel = appliquer(modifierAstuce(commun, id, { ...saisie, astuce: 'Version téléphone' }, horloge(6)), commun)
    const ordi = appliquer(modifierAstuce(commun, id, { ...saisie, astuce: 'Version ordinateur' }, horloge(7)), commun)
    tel = synchroniser(ordi, tel)
    expect(tel.astuces.get(id)?.astuce).toBe('Version ordinateur')
    tel = appliquer(supprimerAstuce(tel, id, horloge(9)), tel)
    expect(astucesTriees(synchroniser(tel, ordi))).toEqual([])
  })

  it('un soutien dont l’id ne correspond pas à `astuce>reponse` est refusé à l’import', () => {
    const { etat, id } = avecAstuce()
    const lie = appliquer(soutenirReponse(etat, id, 'a1', horloge(6)), etat)
    const f = construireExport(donneesDepuisEtat(lie), J(20))
    f.donnees.soutiens[0] = { ...f.donnees.soutiens[0], id: 'autre' }
    const lecture = lireFichier(serialiser(f), new Date(J(20)))
    expect(lecture.ok).toBe(false)
  })
})
