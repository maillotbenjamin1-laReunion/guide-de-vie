/**
 * F5 « Ma situation » (CA-86, CA-89, CA-90) : action `modifierContexte`, format d'export 3 et fusion champ par champ
 * entre deux appareils (chaque synchro passe par un vrai fichier : sérialisé, relu, validé par zod). Textes inventés.
 */
import { describe, expect, it } from 'vitest'
import type { Question } from '../db/types'
import { J, graphe } from '../test/graphe'
import { ErreurAction, milliers, modifierContexte, renommerQuestion, suppressionQuestion, type Contexte } from './actions'
import { appliquer, ecrituresVisibles, type Ecritures, type Etat } from './etat'
import {
  APP,
  construireExport,
  CONTEXTE_MAX,
  donneesDepuisEtat,
  fusionner,
  fusionnerQuestion,
  lireFichier,
  SCHEMA_VERSION,
  serialiser,
} from './sauvegarde'

const horloge = (jour: number, heure = 10): Contexte => ({ maintenant: () => J(jour, heure), nouvelId: () => 'jamais' })
const neuf = () => graphe({ racines: ['Q1', 'Q2'], reponses: { Q1: ['R1'] }, sous: {} })
const faire = (e: Etat, w: Ecritures) => appliquer(w, e)

function fichierDe(source: Etat) {
  const l = lireFichier(serialiser(construireExport(donneesDepuisEtat(source), J(20))), new Date(J(20)))
  if (!l.ok) throw new Error(l.message)
  return l.fichier.donnees
}
const synchroniser = (source: Etat, cible: Etat): Etat =>
  appliquer(fusionner(donneesDepuisEtat(cible), fichierDe(source)).ecritures, cible)
function allerRetour(tel: Etat, ordi: Etat): [Etat, Etat] {
  const o = synchroniser(tel, ordi)
  return [synchroniser(o, tel), o]
}
const q1 = (e: Etat) => e.questions.get('Q1')!
/** Les deux appareils ont la même fiche Q1, et un réimport dans les deux sens n'écrit plus rien. */
function convergent(tel: Etat, ordi: Etat) {
  expect(q1(tel)).toEqual(q1(ordi))
  expect(fusionner(donneesDepuisEtat(tel), fichierDe(ordi)).ecritures).toEqual([])
  expect(fusionner(donneesDepuisEtat(ordi), fichierDe(tel)).ecritures).toEqual([])
}
/** Les deux ordres de synchro donnent le même résultat. */
function dansLesDeuxSens(tel: Etat, ordi: Etat): Question {
  const [t1, o1] = allerRetour(tel, ordi)
  const [o2, t2] = allerRetour(ordi, tel)
  convergent(t1, o1)
  convergent(t2, o2)
  expect(q1(t1)).toEqual(q1(t2))
  return q1(t1)
}

describe('modifierContexte (CA-86)', () => {
  it('ajoute la situation avec sa propre date, sans toucher modifieLe (fusion champ par champ)', () => {
    const e = neuf()
    const w = modifierContexte(e, 'Q1', '  Ligne 1\r\nLigne 2  ', horloge(10))
    expect(w).toEqual([{ table: 'questions', fiche: { ...q1(e), contexte: 'Ligne 1\nLigne 2', contexteLe: J(10) } }])
    expect((w[0].fiche as Question).modifieLe).toBe(J(1))
  })

  it('texte identique (après nettoyage) : rien ; retrait d’une situation absente : rien', () => {
    let e = faire(neuf(), modifierContexte(neuf(), 'Q1', 'Texte inventé', horloge(10)))
    expect(modifierContexte(e, 'Q1', '  Texte inventé \n', horloge(11))).toEqual([])
    expect(modifierContexte(neuf(), 'Q1', '   ', horloge(11))).toEqual([])
    e = faire(e, modifierContexte(e, 'Q1', '', horloge(11)))
    expect(modifierContexte(e, 'Q1', '', horloge(12))).toEqual([])
  })

  it('champ vidé = retrait : `contexte` vaut "" (le retrait se propage), daté', () => {
    const e = faire(neuf(), modifierContexte(neuf(), 'Q1', 'Texte inventé', horloge(10)))
    const [w] = modifierContexte(e, 'Q1', '  ', horloge(11))
    expect(w.fiche).toMatchObject({ contexte: '', contexteLe: J(11), modifieLe: J(1) })
  })

  it('1 000 caractères acceptés ; au-delà, refus « 1 000 caractères au plus (N). », rien d’écrit', () => {
    expect(modifierContexte(neuf(), 'Q1', 'a'.repeat(CONTEXTE_MAX), horloge(10))).toHaveLength(1)
    expect(() => modifierContexte(neuf(), 'Q1', 'a'.repeat(1042), horloge(10))).toThrow(
      new ErreurAction('1 000 caractères au plus (1 042).'),
    )
    // Les espaces de début et de fin ne comptent pas.
    expect(modifierContexte(neuf(), 'Q1', `  ${'a'.repeat(CONTEXTE_MAX)}  `, horloge(10))).toHaveLength(1)
  })

  it('horloge qui recule : contexteLe reste plus récent que le précédent (et que la création de la fiche)', () => {
    const e = faire(neuf(), modifierContexte(neuf(), 'Q1', 'Avant', horloge(10)))
    const [w] = modifierContexte(e, 'Q1', 'Après', horloge(5))
    expect(Date.parse((w.fiche as Question).contexteLe!)).toBe(Date.parse(J(10)) + 1)
    const [premier] = modifierContexte(neuf(), 'Q1', 'Première', { ...horloge(1), maintenant: () => '2026-11-01T00:00:00.000Z' })
    expect(Date.parse((premier.fiche as Question).contexteLe!)).toBe(Date.parse(J(1)) + 1)
  })

  it('ecrituresVisibles reconnaît une écriture qui ne change que la situation (fermeture de la feuille)', () => {
    const e = neuf()
    const w = modifierContexte(e, 'Q1', 'Situation', horloge(10))
    expect(ecrituresVisibles(e, w)).toBe(false)
    expect(ecrituresVisibles(faire(e, w), w)).toBe(true)
  })

  it('question supprimée ou inconnue : refus', () => {
    const e = faire(neuf(), suppressionQuestion(neuf(), 'Q2', horloge(10)).ecritures)
    expect(() => modifierContexte(e, 'Q2', 'x', horloge(11))).toThrow(ErreurAction)
    expect(() => modifierContexte(e, 'inconnue', 'x', horloge(11))).toThrow(ErreurAction)
  })

  it('milliers : espace fine insécable', () => {
    expect(milliers(900)).toBe('900')
    expect(milliers(1000)).toBe('1 000')
    expect(milliers(1234567)).toBe('1 234 567')
  })
})

describe('format d’export 3 (CA-90)', () => {
  it('SCHEMA_VERSION vaut 3 ; contexte, contexteLe et preciseDe sont relus à l’identique', () => {
    expect(SCHEMA_VERSION).toBe(3)
    let e = faire(neuf(), modifierContexte(neuf(), 'Q1', 'Texte inventé\nsur deux lignes', horloge(10)))
    e = faire(e, [{ table: 'questions', fiche: { ...e.questions.get('Q2')!, preciseDe: 'Q1' } }])
    const d = fichierDe(e)
    expect(d.questions.find((q) => q.id === 'Q1')).toEqual(q1(e))
    expect(d.questions.find((q) => q.id === 'Q2')?.preciseDe).toBe('Q1')
  })

  it('un fichier format 2 (sans ces champs) est accepté tel quel, format d’origine noté', () => {
    const f = JSON.parse(serialiser(construireExport(donneesDepuisEtat(neuf()), J(20))))
    const l = lireFichier(JSON.stringify({ ...f, schemaVersion: 2 }), new Date(J(20)))
    expect(l.ok).toBe(true)
    if (!l.ok) return
    expect(l.fichier.formatOrigine).toBe(2)
    expect(l.fichier.schemaVersion).toBe(3)
    expect(l.fichier.donnees.questions).toEqual(donneesDepuisEtat(neuf()).questions)
  })

  it('un fichier format 4 est refusé (« Mets l’appli à jour »)', () => {
    const f = JSON.parse(serialiser(construireExport(donneesDepuisEtat(neuf()), J(20))))
    const l = lireFichier(JSON.stringify({ ...f, schemaVersion: 4 }), new Date(J(20)))
    expect(l).toMatchObject({ ok: false, motif: 'version-recente' })
    if (!l.ok) expect(l.message).toContain("Mets l'appli à jour")
  })

  it('champs abîmés : situation trop longue, date invalide ou dans le futur, preciseDe vide → refus qui dit où', () => {
    const casse = (modif: (q: Record<string, unknown>) => void) => {
      const f = JSON.parse(serialiser(construireExport(donneesDepuisEtat(neuf()), J(20))))
      modif(f.donnees.questions[0])
      return lireFichier(JSON.stringify(f), new Date(J(20)))
    }
    const l = casse((q) => (q.contexte = 'a'.repeat(1001)))
    expect(l).toMatchObject({ ok: false, motif: 'invalide' })
    if (!l.ok) expect(l.message).toContain('(questions n°1, champ « contexte »)')
    expect(casse((q) => (q.contexte = 42))).toMatchObject({ ok: false, motif: 'invalide' })
    expect(casse((q) => (q.contexteLe = 'hier'))).toMatchObject({ ok: false, motif: 'invalide' })
    expect(casse((q) => (q.preciseDe = ''))).toMatchObject({ ok: false, motif: 'invalide' })
    const futur = casse((q) => ((q.contexte = 'x'), (q.contexteLe = '2027-02-01T00:00:00.000Z')))
    expect(futur).toMatchObject({ ok: false, motif: 'date-future' })
    if (!futur.ok) expect(futur.message).toContain('champ « contexteLe »')
    expect(casse((q) => ((q.contexte = 'a'.repeat(1000)), (q.contexteLe = J(5)))).ok).toBe(true)
  })

  it('incohérences : situation sans contexteLe, question version précise d’elle-même → refus (message existant)', () => {
    const casse = (modif: (q: Record<string, unknown>) => void) => {
      const f = JSON.parse(serialiser(construireExport(donneesDepuisEtat(neuf()), J(20))))
      modif(f.donnees.questions[0])
      return lireFichier(JSON.stringify(f), new Date(J(20)))
    }
    const sansDate = casse((q) => (q.contexte = 'x'))
    expect(sansDate).toMatchObject({ ok: false, motif: 'invalide' })
    if (!sansDate.ok) expect(sansDate.message).toContain('(questions n°1, champ « contexteLe »)')
    expect(casse((q) => (q.contexte = ''))).toMatchObject({ ok: false, motif: 'invalide' })
    const elleMeme = casse((q) => (q.preciseDe = q.id))
    expect(elleMeme).toMatchObject({ ok: false, motif: 'invalide' })
    if (!elleMeme.ok) expect(elleMeme.message).toContain('(questions n°1, champ « preciseDe »)')
    // Date seule (sans situation) : acceptée ; preciseDe vers une autre question : acceptée.
    expect(casse((q) => (q.contexteLe = J(5))).ok).toBe(true)
    expect(casse((q) => (q.preciseDe = 'autre-question')).ok).toBe(true)
  })
})

describe('fusion de « Ma situation », champ par champ (CA-89, CA-90)', () => {
  it('situation ajoutée sur le téléphone, question renommée sur l’ordinateur (plus tard) : les deux restent', () => {
    const tel = faire(neuf(), modifierContexte(neuf(), 'Q1', 'Situation inventée', horloge(10)))
    const ordi = faire(neuf(), renommerQuestion(neuf(), 'Q1', 'Nouveau titre ?', horloge(11)))
    expect(dansLesDeuxSens(tel, ordi)).toMatchObject({ texte: 'Nouveau titre ?', contexte: 'Situation inventée', contexteLe: J(10) })
  })

  it('l’inverse : renommée d’abord sur le téléphone, situation modifiée ensuite sur l’ordinateur', () => {
    const base = faire(neuf(), modifierContexte(neuf(), 'Q1', 'Ancienne', horloge(5)))
    const tel = faire(base, renommerQuestion(base, 'Q1', 'Nouveau titre ?', horloge(10)))
    const ordi = faire(base, modifierContexte(base, 'Q1', 'Nouvelle situation', horloge(11)))
    expect(dansLesDeuxSens(tel, ordi)).toMatchObject({ texte: 'Nouveau titre ?', contexte: 'Nouvelle situation' })
  })

  it('situation modifiée sur les deux appareils : la plus récente par contexteLe l’emporte, quel que soit modifieLe', () => {
    const base = neuf()
    const tel = faire(base, modifierContexte(base, 'Q1', 'Téléphone', horloge(12)))
    let ordi = faire(base, modifierContexte(base, 'Q1', 'Ordinateur', horloge(10)))
    ordi = faire(ordi, renommerQuestion(ordi, 'Q1', 'Titre ordi ?', horloge(14)))
    expect(dansLesDeuxSens(tel, ordi)).toMatchObject({ texte: 'Titre ordi ?', contexte: 'Téléphone', contexteLe: J(12) })
  })

  it('un retrait plus récent se propage ; un retrait plus ancien qu’une nouvelle situation ne l’efface pas', () => {
    const base = faire(neuf(), modifierContexte(neuf(), 'Q1', 'Situation', horloge(5)))
    let tel = faire(base, modifierContexte(base, 'Q1', '', horloge(12)))
    let ordi = faire(base, renommerQuestion(base, 'Q1', 'Titre ?', horloge(13)))
    expect(dansLesDeuxSens(tel, ordi)).toMatchObject({ texte: 'Titre ?', contexte: '', contexteLe: J(12) })

    tel = faire(base, modifierContexte(base, 'Q1', '', horloge(10)))
    ordi = faire(base, modifierContexte(base, 'Q1', 'Réécrite', horloge(11)))
    expect(dansLesDeuxSens(tel, ordi)).toMatchObject({ contexte: 'Réécrite', contexteLe: J(11) })
  })

  it('même date, textes différents : le plus petit texte, même résultat dans les deux sens', () => {
    const base = neuf()
    const tel = faire(base, modifierContexte(base, 'Q1', 'Bbb', horloge(10)))
    const ordi = faire(base, modifierContexte(base, 'Q1', 'Aaa', horloge(10)))
    expect(dansLesDeuxSens(tel, ordi).contexte).toBe('Aaa')
  })

  it('fichier format 2 (pas de contexteLe) plus récent que la fiche locale : la situation locale reste (CA-90)', () => {
    const tel = faire(neuf(), modifierContexte(neuf(), 'Q1', 'Locale', horloge(10)))
    const ancien = faire(neuf(), renommerQuestion(neuf(), 'Q1', 'Titre de l’ancienne appli ?', horloge(15)))
    const f = JSON.parse(serialiser(construireExport(donneesDepuisEtat(ancien), J(20))))
    const l = lireFichier(JSON.stringify({ app: APP, schemaVersion: 2, exporteLe: f.exporteLe, donnees: f.donnees }), new Date(J(20)))
    if (!l.ok) throw new Error(l.message)
    const apres = appliquer(fusionner(donneesDepuisEtat(tel), l.fichier.donnees).ecritures, tel)
    expect(q1(apres)).toMatchObject({ texte: 'Titre de l’ancienne appli ?', contexte: 'Locale', contexteLe: J(10), modifieLe: J(15) })
    // Réimporter le même fichier ne change plus rien.
    expect(fusionner(donneesDepuisEtat(apres), l.fichier.donnees).ecritures).toEqual([])
  })

  it('locale plus récente mais situation du fichier plus récente : seule la situation est réécrite', () => {
    const tel = faire(neuf(), modifierContexte(neuf(), 'Q1', 'Du téléphone', horloge(10)))
    const ordi = faire(neuf(), renommerQuestion(neuf(), 'Q1', 'Titre ordi ?', horloge(12)))
    const { ecritures, bilan } = fusionner(donneesDepuisEtat(ordi), fichierDe(tel))
    expect(bilan.misesAJour).toBe(1)
    expect(ecritures).toEqual([
      { table: 'questions', fiche: { ...q1(ordi), contexte: 'Du téléphone', contexteLe: J(10) } },
    ])
  })

  it('réimporter le même fichier ne change rien ; ses propres données non plus', () => {
    const tel = faire(neuf(), modifierContexte(neuf(), 'Q1', 'Situation', horloge(10)))
    expect(fusionner(donneesDepuisEtat(tel), fichierDe(tel)).ecritures).toEqual([])
    const o = synchroniser(tel, neuf())
    expect(fusionner(donneesDepuisEtat(o), fichierDe(tel)).ecritures).toEqual([])
  })

  it('fusionnerQuestion : commutatif sur le couple de la situation, absent = plus ancien que tout', () => {
    const a: Question = { id: 'Q', texte: 'A', creeLe: J(1), modifieLe: J(5), contexte: 'x', contexteLe: J(3) }
    const b: Question = { id: 'Q', texte: 'B', creeLe: J(1), modifieLe: J(4) }
    expect(fusionnerQuestion(a, b)).toBe(a)
    expect(fusionnerQuestion(b, a)).toEqual({ ...b, contexte: 'x', contexteLe: J(3) })
    const c: Question = { ...b, contexte: '', contexteLe: J(6) }
    expect(fusionnerQuestion(a, c)).toEqual({ ...a, contexte: '', contexteLe: J(6) })
    // Le perdant sans `contexte` mais daté (cas impossible par l'appli, fichier assemblé à la main) : champ retiré.
    const d = { ...b, contexteLe: J(9) }
    expect(fusionnerQuestion(a, d)).toEqual({ id: 'Q', texte: 'A', creeLe: J(1), modifieLe: J(5), contexteLe: J(9) })
  })

  it('dédoublonnage d’un fichier : la même question deux fois garde la situation la plus récente', () => {
    const e = neuf()
    const f = JSON.parse(serialiser(construireExport(donneesDepuisEtat(e), J(20))))
    const q = f.donnees.questions.find((x: Question) => x.id === 'Q1')
    f.donnees.questions.push({ ...q, contexte: 'Doublon', contexteLe: J(3) })
    const l = lireFichier(JSON.stringify(f), new Date(J(20)))
    if (!l.ok) throw new Error(l.message)
    expect(l.fichier.donnees.questions.filter((x) => x.id === 'Q1')).toEqual([{ ...q, contexte: 'Doublon', contexteLe: J(3) }])
  })
})
