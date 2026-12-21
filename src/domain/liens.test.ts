import { describe, expect, it } from 'vitest'
import { J, graphe } from '../test/graphe'
import {
  marquerContradiction,
  rangerAussiSous,
  retirerContradiction,
  retraitRangement,
  type Contexte,
} from './actions'
import { appliquer, type Donnees, type Etat } from './etat'
import { historiqueQuestion, historiqueReponse } from './historique'
import { evenementsDuLien, fusionnerLiens, memesEvenements } from './liens'
import { construireExport, donneesDepuisEtat, fusionner, lireFichier, serialiser } from './sauvegarde'
import { construireEtat } from './etat'

const ctx = (jour: number, heure = 10): Contexte => ({ maintenant: () => J(jour, heure), nouvelId: () => `id-${jour}-${heure}` })
const MAINTENANT = new Date('2026-12-28T00:00:00.000Z')

/** Export réel (JSON, relu par zod) : le champ `evenements` doit survivre à l'aller-retour. */
function exporter(e: Etat): Donnees {
  const lecture = lireFichier(serialiser(construireExport(donneesDepuisEtat(e), J(20))), MAINTENANT)
  if (!lecture.ok) throw new Error(lecture.message)
  return lecture.fichier.donnees
}

/** Données de `local` après l'import de `distant`. */
function importer(local: Etat, distant: Etat): Etat {
  const { ecritures } = fusionner(donneesDepuisEtat(local), exporter(distant))
  return appliquer(ecritures, local)
}

const base = () => graphe({ racines: ['Q1', 'Q2'], reponses: { Q1: ['a1', 'a2'], Q2: ['b1'] }, sous: {} })

describe('liens refaits : tous les cycles sont gardés (relecture finale)', () => {
  it('contradiction marquée, retirée, remarquée, retirée : quatre entrées d’historique', () => {
    let e = base()
    e = appliquer(marquerContradiction(e, 'a1', 'b1', ctx(5)), e)
    e = appliquer(retirerContradiction(e, 'a1~b1', ctx(6)), e)
    e = appliquer(marquerContradiction(e, 'b1', 'a1', ctx(7), 'approfondir'), e)
    e = appliquer(retirerContradiction(e, 'a1~b1', ctx(8)), e)
    const c = e.contradictions.get('a1~b1')!
    expect(c.evenements).toEqual([
      { type: 'fait', le: J(5) },
      { type: 'retire', le: J(6) },
    ])
    expect(evenementsDuLien(c)).toEqual([
      { type: 'fait', le: J(5) },
      { type: 'retire', le: J(6) },
      { type: 'fait', le: J(7), via: 'approfondir' },
      { type: 'retire', le: J(8) },
    ])
    const h = historiqueReponse(e, 'a1').filter((x) => x.type.startsWith('contradiction'))
    // Du plus récent au plus ancien.
    expect(h.map((x) => [x.type, x.date, 'via' in x ? x.via : undefined])).toEqual([
      ['contradictionRetiree', J(8), undefined],
      ['contradiction', J(7), 'approfondir'],
      ['contradictionRetiree', J(6), undefined],
      ['contradiction', J(5), undefined],
    ])
    expect(historiqueQuestion(e, 'Q1').filter((x) => x.type.startsWith('contradiction'))).toHaveLength(4)
  })

  it('rangement retiré puis refait : les deux cycles dans l’historique de la réponse et de la question', () => {
    let e = graphe({ racines: ['Q1'], reponses: { Q1: ['a1', 'a2'] }, sous: { a2: ['S'] } })
    e = appliquer(rangerAussiSous(e, 'S', 'a1', ctx(5)), e)
    e = appliquer(retraitRangement(e, 'S', 'a1', 'rien', ctx(6)).ecritures, e)
    e = appliquer(rangerAussiSous(e, 'S', 'a1', ctx(7)), e)
    const h = historiqueReponse(e, 'a1').filter((x) => x.type.startsWith('sousQuestion'))
    expect(h.map((x) => [x.type, x.date])).toEqual([
      ['sousQuestion', J(7)],
      ['sousQuestionRetiree', J(6)],
      ['sousQuestion', J(5)],
    ])
    expect(historiqueQuestion(e, 'Q1').filter((x) => x.type.startsWith('sousQuestion') && 'reponseId' in x && x.reponseId === 'a1')).toHaveLength(3)
  })

  it('un lien jamais refait n’a pas de champ `evenements` (fiches inchangées)', () => {
    let e = base()
    e = appliquer(marquerContradiction(e, 'a1', 'b1', ctx(5)), e)
    e = appliquer(retirerContradiction(e, 'a1~b1', ctx(6)), e)
    expect(e.contradictions.get('a1~b1')).not.toHaveProperty('evenements')
  })
})

describe('fusion de deux appareils aux cycles différents', () => {
  /** Lien commun marqué le 5 et déjà sauvegardé des deux côtés, puis chaque appareil vit sa vie. */
  function deuxAppareils(): { a: Etat; b: Etat } {
    let commun = base()
    commun = appliquer(marquerContradiction(commun, 'a1', 'b1', ctx(5)), commun)
    // A : retire le 6, remarque le 9.
    let a = appliquer(retirerContradiction(commun, 'a1~b1', ctx(6)), commun)
    a = appliquer(marquerContradiction(a, 'a1', 'b1', ctx(9)), a)
    // B : retire le 7, remarque le 8 (via Approfondir), retire le 10.
    let b = appliquer(retirerContradiction(commun, 'a1~b1', ctx(7)), commun)
    b = appliquer(marquerContradiction(b, 'a1', 'b1', ctx(8), 'approfondir'), b)
    b = appliquer(retirerContradiction(b, 'a1~b1', ctx(10)), b)
    return { a, b }
  }

  const TOUS = [
    { type: 'fait', le: J(5) },
    { type: 'retire', le: J(6) },
    { type: 'retire', le: J(7) },
    { type: 'fait', le: J(8), via: 'approfondir' },
    { type: 'fait', le: J(9) },
    { type: 'retire', le: J(10) },
  ]

  it('aucun cycle perdu, même résultat quel que soit l’appareil qui importe', () => {
    const { a, b } = deuxAppareils()
    const surA = importer(a, b).contradictions.get('a1~b1')!
    const surB = importer(b, a).contradictions.get('a1~b1')!
    expect(surA).toEqual(surB)
    // La plus récente (B, retrait du 10) donne l'état en cours.
    expect(surA.supprimeLe).toBe(J(10))
    expect(evenementsDuLien(surA)).toEqual(TOUS)
  })

  it('réimporter (dans les deux sens, plusieurs fois) n’écrit plus rien', () => {
    const { a, b } = deuxAppareils()
    const surA = importer(a, b)
    const surB = importer(b, a)
    expect(fusionner(donneesDepuisEtat(surA), exporter(b)).ecritures).toEqual([])
    expect(fusionner(donneesDepuisEtat(surA), exporter(surB)).ecritures).toEqual([])
    expect(fusionner(donneesDepuisEtat(surB), exporter(a)).ecritures).toEqual([])
    expect(fusionner(donneesDepuisEtat(surA), exporter(surA)).ecritures).toEqual([])
  })

  it('le local plus récent garde son état et reçoit seulement les cycles du fichier', () => {
    const { a, b } = deuxAppareils()
    const { ecritures, bilan } = fusionner(donneesDepuisEtat(b), exporter(a))
    expect(bilan).toEqual({ ajouts: 0, misesAJour: 1 })
    expect(ecritures).toHaveLength(1)
    const f = ecritures[0].fiche as { modifieLe: string; supprimeLe?: string; creeLe: string }
    const local = b.contradictions.get('a1~b1')!
    expect([f.creeLe, f.supprimeLe, f.modifieLe]).toEqual([local.creeLe, local.supprimeLe, local.modifieLe])
  })

  it('trois appareils : l’ordre des imports ne change pas le résultat', () => {
    const { a, b } = deuxAppareils()
    let c = base()
    c = appliquer(marquerContradiction(c, 'a1', 'b1', ctx(5)), c)
    c = appliquer(retirerContradiction(c, 'a1~b1', ctx(11)), c)
    const abc = importer(importer(a, b), c).contradictions.get('a1~b1')!
    const cba = importer(importer(c, b), a).contradictions.get('a1~b1')!
    const bca = importer(importer(b, c), a).contradictions.get('a1~b1')!
    expect(abc).toEqual(cba)
    expect(abc).toEqual(bca)
    expect(abc.supprimeLe).toBe(J(11))
    expect(evenementsDuLien(abc)).toEqual([...TOUS, { type: 'retire', le: J(11) }])
  })

  it('fiche d’avant ce champ (reprise sans `evenements`) : le cycle de l’autre appareil est retrouvé', () => {
    const ancienne = { id: 'x', creeLe: J(9), modifieLe: J(9) }
    const autre = { id: 'x', creeLe: J(5), modifieLe: J(6), supprimeLe: J(6) }
    expect(evenementsDuLien(fusionnerLiens(ancienne, autre))).toEqual([
      { type: 'fait', le: J(5) },
      { type: 'retire', le: J(6) },
      { type: 'fait', le: J(9) },
    ])
  })

  it('même lien, simple changement d’ordre d’un côté : aucun événement inventé', () => {
    const avant = { id: 'x', creeLe: J(5), modifieLe: J(5) }
    const apres = { ...avant, modifieLe: J(7) }
    expect(fusionnerLiens(apres, avant)).toEqual(apres)
    const retire = { ...avant, supprimeLe: J(8), modifieLe: J(8) }
    expect(fusionnerLiens(retire, avant)).toEqual(retire)
  })

  it('à date égale, le `via` retenu ne dépend pas de l’ordre', () => {
    const x = { id: 'x', creeLe: J(9), modifieLe: J(9), evenements: [{ type: 'fait' as const, le: J(5) }] }
    const y = { id: 'x', creeLe: J(9), modifieLe: J(9), evenements: [{ type: 'fait' as const, le: J(5), via: 'approfondir' as const }] }
    expect(fusionnerLiens(x, y).evenements).toEqual(fusionnerLiens(y, x).evenements)
    expect(memesEvenements(fusionnerLiens(x, y), fusionnerLiens(y, x))).toBe(true)
  })
})

describe('import : champ `evenements` validé', () => {
  const fichier = (evenements: unknown) =>
    JSON.stringify({
      app: 'guide-de-vie',
      schemaVersion: 1,
      exporteLe: J(20),
      donnees: {
        ...donneesDepuisEtat(construireEtat()),
        soutiens: [{ id: 'a>r', astuceId: 'a', reponseId: 'r', creeLe: J(9), modifieLe: J(9), evenements }],
      },
    })

  it('accepté au format 1, refusé s’il est abîmé ou dans le futur', () => {
    expect(lireFichier(fichier([{ type: 'fait', le: J(5) }]), MAINTENANT).ok).toBe(true)
    expect(lireFichier(fichier([{ type: 'autre', le: J(5) }]), MAINTENANT).ok).toBe(false)
    const futur = lireFichier(fichier([{ type: 'retire', le: '2027-06-01T00:00:00.000Z' }]), MAINTENANT)
    expect(futur.ok).toBe(false)
    if (!futur.ok) expect(futur.message).toContain('evenements')
  })
})
