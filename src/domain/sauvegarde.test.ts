import { describe, expect, it } from 'vitest'
import type {
  Astuce,
  ClassementVersion,
  Contradiction,
  EvaluationScience,
  Idee,
  Question,
  Rattachement,
  Reponse,
  ReponseVersion,
  Soutien,
} from '../db/types'
import { appliquer, construireEtat, TABLES, type Donnees, type Etat } from './etat'
import { idContradiction, idRattachement, idSoutien } from './ids'
import {
  APP,
  AVANCE_MAX_MS,
  bandeauSauvegarde,
  construireExport,
  dedoublonner,
  donneesDepuisEtat,
  estUrlWeb,
  fusionner,
  lireFichier,
  lireSuivi,
  nombreFiches,
  nomFichierExport,
  SCHEMA_VERSION,
  serialiser,
  TAILLE_MAX_OCTETS,
  type FichierExport,
} from './sauvegarde'

/* ---------- Fabriques ---------- */

const J = (jour: number, heure = 10) => `2026-12-${String(jour).padStart(2, '0')}T${String(heure).padStart(2, '0')}:00:00.000Z`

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

const question = (id: string, texte: string, modifieLe = J(1), extra: Partial<Question> = {}): Question => ({
  id,
  texte,
  creeLe: J(1),
  modifieLe,
  ...extra,
})
const rattachement = (parentId: string, questionId: string, ordre = 0, modifieLe = J(1), extra: Partial<Rattachement> = {}): Rattachement => ({
  id: idRattachement(parentId, questionId),
  questionId,
  parentId,
  ordre,
  creeLe: J(1),
  modifieLe,
  ...extra,
})
const reponse = (id: string, questionId: string, modifieLe = J(1), extra: Partial<Reponse> = {}): Reponse => ({
  id,
  questionId,
  creeLe: J(1),
  modifieLe,
  ...extra,
})
const version = (id: string, reponseId: string, texte: string, creeLe = J(1)): ReponseVersion => ({
  id,
  reponseId,
  texte,
  pourquoi: '',
  creeLe,
})
const classement = (id: string, questionId: string, ordre: string[], creeLe = J(1)): ClassementVersion => ({
  id,
  questionId,
  ordre,
  ecartees: [],
  creeLe,
})
const contradiction = (a: string, b: string, modifieLe = J(1), extra: Partial<Contradiction> = {}): Contradiction => ({
  id: idContradiction(a, b),
  a: a < b ? a : b,
  b: a < b ? b : a,
  creeLe: J(1),
  modifieLe,
  ...extra,
})
const astuce = (id: string, texte: string, modifieLe = J(1)): Astuce => ({
  id,
  situation: 'Avant une réunion',
  astuce: texte,
  pourquoi: 'Ça calme',
  declencheurs: ['trancher', 'réunion'],
  creeLe: J(1),
  modifieLe,
})
const soutien = (astuceId: string, reponseId: string, modifieLe = J(1)): Soutien => ({
  id: idSoutien(astuceId, reponseId),
  astuceId,
  reponseId,
  creeLe: J(1),
  modifieLe,
})
const evaluation = (id: string, cibleId: string, creeLe = J(1)): EvaluationScience => ({
  id,
  cible: 'reponse',
  cibleId,
  niveau: 'debattu',
  justification: 'Les études divergent.',
  sources: [{ texte: 'Goff, 2019', url: 'https://exemple.org', verifiee: false }],
  origine: 'manuel',
  creeLe,
})
const idee = (id: string, texte: string, modifieLe = J(1), extra: Partial<Idee> = {}): Idee => ({
  id,
  texte,
  creeLe: J(1),
  modifieLe,
  ...extra,
})

/** Un jeu de données qui remplit toutes les tables. */
function complet(): Donnees {
  return {
    questions: [question('seed-vie', "Qu'est-ce que la vie ?"), question('q2', 'Le hasard existe-t-il ?')],
    rattachements: [rattachement('racine', 'seed-vie', 0), rattachement('r1', 'q2', 0)],
    reponses: [reponse('r1', 'seed-vie'), reponse('r2', 'seed-vie')],
    reponseVersions: [version('v1', 'r1', 'Un processus chimique'), version('v2', 'r2', 'Un mystère')],
    classementVersions: [classement('c1', 'seed-vie', ['r1', '?', 'r2'])],
    contradictions: [contradiction('r1', 'r2', J(1), { note: 'à voir', via: 'saisie' })],
    astuces: [astuce('a1', 'Respirer 4 s')],
    soutiens: [soutien('a1', 'r1')],
    evaluationsScience: [evaluation('e1', 'r1')],
    idees: [
      idee('i1', 'Une idée'),
      idee('i2', 'Rangée', J(2), { rangeeLe: J(2), rangeeEn: { type: 'question', id: 'q2' } }),
      idee('i3', 'Supprimée', J(3), { supprimeLe: J(3) }),
    ],
    tags: [
      { id: 'tag:sante', nom: 'Santé', cle: 'sante', creeLe: J(1), modifieLe: J(1) },
      { id: 'tag:corps', nom: 'Corps', cle: 'corps', fusionneDans: 'tag:sante', creeLe: J(1), modifieLe: J(2) },
      { id: 'u-1', nom: 'santé', cle: 'sante', creeLe: J(1), modifieLe: J(3), supprimeLe: J(3) },
    ],
    questionTags: [
      { id: 'tag:sante>seed-vie', tagId: 'tag:sante', questionId: 'seed-vie', creeLe: J(1), modifieLe: J(1) },
      {
        id: 'tag:corps>q2',
        tagId: 'tag:corps',
        questionId: 'q2',
        evenements: [
          { type: 'fait', le: J(1) },
          { type: 'retire', le: J(2) },
        ],
        creeLe: J(3),
        modifieLe: J(3),
      },
    ],
  }
}

const fichier = (donnees: Donnees, exporteLe = J(10)): FichierExport => construireExport(donnees, exporteLe)
const json = (x: unknown) => JSON.stringify(x)

/** Applique une fusion et renvoie les données obtenues (comme si on avait écrit en base). */
function apresFusion(local: Donnees, distant: Donnees): Donnees {
  const { ecritures } = fusionner(local, distant)
  return donneesDepuisEtat(appliquer(ecritures, construireEtat(local)))
}

/** Données triées par id dans chaque table (comparaison indépendante de l'ordre). */
function trie(d: Donnees): Donnees {
  return Object.fromEntries(
    TABLES.map((t) => [t, [...(d[t] as { id: string }[])].sort((a, b) => (a.id < b.id ? -1 : 1))]),
  ) as unknown as Donnees
}

const ids = (d: Donnees) => TABLES.flatMap((t) => (d[t] as { id: string }[]).map((f) => `${t}:${f.id}`)).sort()

/* ---------- Export ---------- */

describe('export', () => {
  it('format 3 : app, schemaVersion, exporteLe et les 12 tables de données (sans sessions ni meta)', () => {
    const f = construireExport(complet(), J(10))
    expect(f.app).toBe('guide-de-vie')
    expect(f.schemaVersion).toBe(3)
    expect(TABLES).toHaveLength(12)
    expect(TABLES).toEqual(expect.arrayContaining(['tags', 'questionTags']))
    expect(f.exporteLe).toBe(J(10))
    expect(Object.keys(f.donnees).sort()).toEqual([...TABLES].sort())
    expect(f.donnees).not.toHaveProperty('sessions')
    expect(f.donnees).not.toHaveProperty('meta')
  })

  it("donneesDepuisEtat reprend toutes les fiches de l'état en mémoire", () => {
    const d = complet()
    expect(trie(donneesDepuisEtat(construireEtat(d)))).toEqual(trie(d))
  })

  it('aller-retour : un export relu redonne exactement les mêmes données', () => {
    const d = complet()
    const l = lireFichier(serialiser(fichier(d)))
    expect(l.ok).toBe(true)
    if (!l.ok) return
    expect(l.fichier.donnees).toEqual(d)
    expect(l.fichier.exporteLe).toBe(J(10))
  })

  it('nom de fichier guide-de-vie-AAAA-MM-JJ.json en date locale', () => {
    expect(nomFichierExport(new Date(2026, 0, 5, 23, 59))).toBe('guide-de-vie-2026-01-05.json')
    expect(nomFichierExport(new Date(2026, 11, 16, 0, 1))).toBe('guide-de-vie-2026-12-16.json')
  })

  it('nombreFiches compte toutes les tables', () => {
    expect(nombreFiches(vide())).toBe(0)
    expect(nombreFiches(complet())).toBe(21)
  })
})

/* ---------- Lecture et validation ---------- */

describe('lireFichier : refus clairs, sans rien modifier (CA-9)', () => {
  const valide = () => JSON.parse(serialiser(fichier(complet())))

  it('fichier vide (0 octet, espaces, BOM seul)', () => {
    for (const t of ['', '   \n\t', '﻿']) {
      const l = lireFichier(t)
      expect(l).toMatchObject({ ok: false, motif: 'vide', message: 'Ce fichier est vide.' })
    }
  })

  it('accepte un fichier précédé d’un BOM UTF-8', () => {
    expect(lireFichier('﻿' + serialiser(fichier(complet()))).ok).toBe(true)
  })

  it('JSON corrompu ou tronqué', () => {
    const texte = serialiser(fichier(complet()))
    for (const t of [texte.slice(0, texte.length / 2), '{app: guide}', 'bonjour', '<html></html>']) {
      const l = lireFichier(t)
      expect(l.ok).toBe(false)
      if (!l.ok) {
        expect(l.motif).toBe('illisible')
        expect(l.message).toMatch(/n'est pas une sauvegarde du Guide de vie/)
      }
    }
  })

  it("JSON valide mais pas une sauvegarde de l'appli", () => {
    for (const x of [null, 42, 'texte', [], {}, { app: 'autre-appli', schemaVersion: 1 }, [valide()]]) {
      expect(lireFichier(json(x))).toMatchObject({ ok: false, motif: 'pas-une-sauvegarde' })
    }
  })

  it('version de schéma plus récente : refus explicite, même si le reste a une autre forme', () => {
    const l = lireFichier(json({ app: APP, schemaVersion: SCHEMA_VERSION + 1, exporteLe: J(1), donnees: { autre: 'forme' } }))
    expect(l).toMatchObject({ ok: false, motif: 'version-recente' })
    if (!l.ok) {
      expect(l.message).toContain('version plus récente')
      expect(l.message).toContain('Mets l\'appli à jour')
    }
  })

  it('en-tête invalide : version absente, nulle, décimale ou en texte ; date absente', () => {
    const base = valide()
    for (const entete of [
      { schemaVersion: undefined },
      { schemaVersion: 0 },
      { schemaVersion: 1.5 },
      { schemaVersion: '1' },
      { exporteLe: undefined },
      { exporteLe: 'hier' },
    ]) {
      expect(lireFichier(json({ ...base, ...entete }))).toMatchObject({ ok: false, motif: 'invalide' })
    }
  })

  it('donnees absentes ou table manquante', () => {
    const base = valide()
    expect(lireFichier(json({ ...base, donnees: undefined })).ok).toBe(false)
    const sansIdees = { ...base, donnees: { ...base.donnees, idees: undefined } }
    const l = lireFichier(json(sansIdees))
    expect(l).toMatchObject({ ok: false, motif: 'invalide' })
    if (!l.ok) expect(l.message).toContain('(idées)')
  })

  it("un champ invalide est localisé dans le message (table, n°, champ)", () => {
    const base = valide()
    base.donnees.idees[2].texte = 42
    const l = lireFichier(json(base))
    expect(l).toMatchObject({ ok: false, motif: 'invalide' })
    if (!l.ok) expect(l.message).toBe('Ce fichier de sauvegarde est abîmé ou incomplet (idées n°3, champ « texte »).')
  })

  it.each([
    ['id vide', (d: Donnees) => ((d.questions[0] as { id: string }).id = '')],
    ['date illisible', (d: Donnees) => ((d.reponses[0] as { modifieLe: string }).modifieLe = '16/12/2026')],
    ['niveau science inconnu', (d: Donnees) => ((d.evaluationsScience[0] as { niveau: string }).niveau = 'certain')],
    ['via inconnu', (d: Donnees) => ((d.reponseVersions[0] as { via?: string }).via = 'magie')],
    ['ordre non numérique', (d: Donnees) => ((d.rattachements[0] as { ordre: unknown }).ordre = '1')],
    ['classement qui n’est pas une liste', (d: Donnees) => ((d.classementVersions[0] as { ordre: unknown }).ordre = 'r1,r2')],
    ['déclencheurs non textuels', (d: Donnees) => ((d.astuces[0] as { declencheurs: unknown }).declencheurs = [1, 2])],
    ['source sans « vérifiée »', (d: Donnees) => ((d.evaluationsScience[0].sources[0] as { verifiee?: boolean }).verifiee = undefined)],
    ['rangeeEn de type inconnu', (d: Donnees) => ((d.idees[1].rangeeEn as { type: string }).type = 'theorie')],
    ['fiche nulle', (d: Donnees) => ((d.soutiens as unknown[])[0] = null)],
  ])('refuse : %s', (_nom, abimer) => {
    const base = valide()
    abimer(base.donnees)
    expect(lireFichier(json(base))).toMatchObject({ ok: false, motif: 'invalide' })
  })

  it('accepte les dates sans millisecondes ou avec décalage horaire', () => {
    const base = valide()
    base.donnees.questions[0].modifieLe = '2026-12-01T10:00:00Z'
    base.donnees.questions[1].modifieLe = '2026-12-01T11:00:00+01:00'
    expect(lireFichier(json(base)).ok).toBe(true)
  })

  it('ignore les champs inconnus (rien de superflu n’entre en base)', () => {
    const base = valide()
    base.donnees.questions[0].pirate = '<script>'
    base.inconnu = true
    const l = lireFichier(json(base))
    expect(l.ok).toBe(true)
    if (l.ok) expect(l.fichier.donnees.questions[0]).not.toHaveProperty('pirate')
  })

  it('accepte un export sans aucune donnée', () => {
    const l = lireFichier(serialiser(fichier(vide())))
    expect(l.ok).toBe(true)
    if (l.ok) expect(nombreFiches(l.fichier.donnees)).toBe(0)
  })

  it('refuse un fichier trop gros sans l’analyser', () => {
    expect(lireFichier(' '.repeat(TAILLE_MAX_OCTETS + 1))).toMatchObject({ ok: false, motif: 'trop-gros' })
  })

  describe('liens des sources : seulement http(s), 2 000 caractères au plus (SPEC §6)', () => {
    it.each([
      'https://exemple.org/article?x=1#y',
      'http://exemple.org',
      'HTTPS://EXEMPLE.ORG',
      `https://exemple.org/${'a'.repeat(2000 - 'https://exemple.org/'.length)}`,
    ])('accepte %s', (url) => {
      expect(estUrlWeb(url)).toBe(true)
      const base = valide()
      base.donnees.evaluationsScience[0].sources[0].url = url
      expect(lireFichier(json(base)).ok).toBe(true)
    })

    it.each([
      ['javascript:', 'javascript:alert(1)'],
      ['data:', 'data:text/html,<script>alert(1)</script>'],
      ['file:', 'file:///etc/passwd'],
      ['ftp:', 'ftp://exemple.org'],
      ['sans schéma', 'exemple.org'],
      ['vide', ''],
      ['trop long', `https://exemple.org/${'a'.repeat(2000)}`],
    ])('refuse un lien %s, avec le lieu de l’erreur', (_nom, url) => {
      expect(estUrlWeb(url)).toBe(false)
      const base = valide()
      base.donnees.evaluationsScience[0].sources[0].url = url
      const l = lireFichier(json(base))
      expect(l).toMatchObject({ ok: false, motif: 'invalide' })
      if (!l.ok) expect(l.message).toBe('Ce fichier de sauvegarde est abîmé ou incomplet (évaluations science n°1, champ « sources »).')
    })

    it('une source sans lien reste acceptée', () => {
      const base = valide()
      delete base.donnees.evaluationsScience[0].sources[0].url
      expect(lireFichier(json(base)).ok).toBe(true)
    })
  })

  describe('identifiants déterministes vérifiés (sinon doublons à la fusion)', () => {
    it.each([
      ['rattachement', 'rattachements', 'rangements de questions', (d: Donnees) => (d.rattachements[0].id = 'au-hasard')],
      ['rattachement inversé', 'rattachements', 'rangements de questions', (d: Donnees) => (d.rattachements[0].id = 'seed-vie>racine')],
      ['contradiction non triée', 'contradictions', 'contradictions', (d: Donnees) => (d.contradictions[0].id = 'r2~r1')],
      ['contradiction au hasard', 'contradictions', 'contradictions', (d: Donnees) => (d.contradictions[0].id = 'c1')],
      ['soutien inversé', 'soutiens', 'soutiens', (d: Donnees) => (d.soutiens[0].id = 'r1>a1')],
      ['soutien au hasard', 'soutiens', 'soutiens', (d: Donnees) => (d.soutiens[0].id = 's1')],
    ])('refuse un id de %s incohérent', (_nom, _table, libelle, abimer) => {
      const base = valide()
      abimer(base.donnees)
      const l = lireFichier(json(base))
      expect(l).toMatchObject({ ok: false, motif: 'invalide' })
      if (!l.ok) expect(l.message).toBe(`Ce fichier de sauvegarde est abîmé ou incomplet (${libelle} n°1, champ « id »).`)
    })

    it('accepte une contradiction dont a et b sont dans le désordre si l’id est trié', () => {
      const base = valide()
      base.donnees.contradictions[0] = { ...base.donnees.contradictions[0], a: 'r2', b: 'r1', id: 'r1~r2' }
      expect(lireFichier(json(base)).ok).toBe(true)
    })
  })

  describe('dates dans le futur (horloge déréglée)', () => {
    const maintenant = new Date('2026-12-16T12:00:00.000Z')
    const dans = (ms: number) => new Date(maintenant.getTime() + ms).toISOString()

    it('accepte jusqu’à 24 h d’avance (fuseaux, petites dérives)', () => {
      const base = valide()
      base.exporteLe = dans(AVANCE_MAX_MS)
      base.donnees.idees[0].modifieLe = dans(AVANCE_MAX_MS)
      expect(lireFichier(json(base), maintenant).ok).toBe(true)
    })

    it.each([
      ['modifieLe', 'idées n°1, champ « modifieLe »', (d: Donnees, v: string) => (d.idees[0].modifieLe = v)],
      ['creeLe', 'questions n°2, champ « creeLe »', (d: Donnees, v: string) => (d.questions[1].creeLe = v)],
      ['supprimeLe', 'idées n°3, champ « supprimeLe »', (d: Donnees, v: string) => (d.idees[2].supprimeLe = v)],
      ['rangeeLe', 'idées n°2, champ « rangeeLe »', (d: Donnees, v: string) => (d.idees[1].rangeeLe = v)],
      ['creeLe (ajout seul)', 'versions de réponses n°1, champ « creeLe »', (d: Donnees, v: string) => (d.reponseVersions[0].creeLe = v)],
    ])('refuse un %s à plus de 24 h dans le futur, avec un message clair', (_nom, lieu, abimer) => {
      const base = valide()
      abimer(base.donnees, dans(AVANCE_MAX_MS + 1))
      const l = lireFichier(json(base), maintenant)
      expect(l).toMatchObject({ ok: false, motif: 'date-future' })
      if (!l.ok) {
        expect(l.message).toContain('une date dans le futur (17 déc. 2026')
        expect(l.message).toContain(lieu)
        expect(l.message).toContain("L'horloge de l'appareil qui l'a créé était sans doute déréglée")
      }
    })

    it('refuse une date d’export dans le futur', () => {
      const base = valide()
      base.exporteLe = '2030-01-01T00:00:00.000Z'
      const l = lireFichier(json(base), maintenant)
      expect(l).toMatchObject({ ok: false, motif: 'date-future' })
      if (!l.ok) expect(l.message).toContain('1 janv. 2030, date de l’export')
    })

    it('compare des instants : un décalage horaire ne trompe pas la vérification', () => {
      const base = valide()
      // 13:00+02:00 = 11:00Z : dans le passé, même si l'heure affichée est plus tard que maintenant (12:00Z).
      base.donnees.idees[0].modifieLe = '2026-12-16T13:00:00+02:00'
      expect(lireFichier(json(base), maintenant).ok).toBe(true)
      // 23:00-14:00 le 16 = 13:00Z le 17 : 25 h d'avance.
      base.donnees.idees[0].modifieLe = '2026-12-16T23:00:00-14:00'
      expect(lireFichier(json(base), maintenant)).toMatchObject({ ok: false, motif: 'date-future' })
    })
  })

  it('dédoublonne un id présent deux fois : la plus récente (modifiable) ou la première (ajout seul)', () => {
    const d = vide()
    d.idees = [idee('i1', 'ancienne', J(1)), idee('i1', 'récente', J(5)), idee('i1', 'moyenne', J(3))]
    d.reponseVersions = [version('v1', 'r1', 'premier'), version('v1', 'r1', 'second')]
    const l = lireFichier(serialiser(fichier(d)))
    expect(l.ok).toBe(true)
    if (!l.ok) return
    expect(l.fichier.donnees.idees).toEqual([idee('i1', 'récente', J(5))])
    expect(l.fichier.donnees.reponseVersions).toEqual([version('v1', 'r1', 'premier')])
    expect(dedoublonner(l.fichier.donnees)).toEqual(l.fichier.donnees)
  })
})

/* ---------- Fusion ---------- */

describe('format 2 (tags) et anciens fichiers format 1 (CA-74)', () => {
  /** Un fichier format 1 tel que l'appli précédente l'écrivait : 10 tables, sans tags. */
  const formatUn = (d: Donnees = complet()) => {
    const { tags: _t, questionTags: _q, ...dix } = d
    return { app: APP, schemaVersion: 1, exporteLe: J(10), donnees: dix }
  }

  /** Fichier JSON brut (`any`), modifié par chaque test pour l'abîmer. */
  const valide = () => JSON.parse(serialiser(fichier(complet())))

  it('SCHEMA_VERSION vaut 3 (F5)', () => {
    expect(SCHEMA_VERSION).toBe(3)
  })

  it('un export format 1 est accepté : mêmes données, tags et questionTags vides, format d’origine noté', () => {
    const l = lireFichier(json(formatUn()))
    expect(l.ok).toBe(true)
    if (!l.ok) return
    expect(l.fichier.schemaVersion).toBe(3)
    expect(l.fichier.formatOrigine).toBe(1)
    const { tags: _t, questionTags: _q, ...attendu } = complet()
    expect(l.fichier.donnees).toEqual({ ...attendu, tags: [], questionTags: [] })
  })

  it('format 1 : ce qui traînerait sous les noms tags / questionTags est ignoré (l’ancienne appli ne les écrivait pas)', () => {
    const f = formatUn()
    const l = lireFichier(json({ ...f, donnees: { ...f.donnees, tags: [{ id: 'abîmé' }], questionTags: 'n’importe quoi' } }))
    expect(l.ok).toBe(true)
    if (l.ok) expect(l.fichier.donnees.tags).toEqual([])
  })

  it('format 1 incomplet ou abîmé : toujours refusé proprement (la migration ne répare rien)', () => {
    const f = formatUn()
    const { idees: _i, ...sansIdees } = f.donnees
    expect(lireFichier(json({ ...f, donnees: sansIdees }))).toMatchObject({ ok: false, motif: 'invalide' })
    expect(lireFichier(json({ ...f, donnees: [] }))).toMatchObject({ ok: false, motif: 'invalide' })
    expect(lireFichier(json({ ...f, donnees: null }))).toMatchObject({ ok: false, motif: 'invalide' })
  })

  it('format 2 : les deux tables sont obligatoires', () => {
    const v = valide()
    delete v.donnees.tags
    expect(lireFichier(json(v))).toMatchObject({ ok: false, motif: 'invalide' })
  })

  it('format inconnu (4, 99) : refusé avec « Mets l’appli à jour », rien n’est lu', () => {
    for (const schemaVersion of [4, 99]) {
      const l = lireFichier(json({ ...valide(), schemaVersion }))
      expect(l).toMatchObject({ ok: false, motif: 'version-recente' })
      if (!l.ok) expect(l.message).toContain(`format ${schemaVersion}, cette appli lit jusqu'au format 3`)
    }
  })

  it('aller-retour format 3 : tags (fusionné, supprimé) et liens (avec evenements) relus à l’identique', () => {
    const l = lireFichier(serialiser(fichier(complet())))
    expect(l.ok).toBe(true)
    if (!l.ok) return
    expect(l.fichier.formatOrigine).toBe(3)
    expect(l.fichier.donnees.tags).toEqual(complet().tags)
    expect(l.fichier.donnees.questionTags).toEqual(complet().questionTags)
  })

  it('tag abîmé : clé incohérente, nom vide ou trop long, champ manquant → refus qui dit où', () => {
    const casse = (modif: (t: Record<string, unknown>) => void) => {
      const v = valide()
      modif(v.donnees.tags[0])
      return lireFichier(json(v))
    }
    const l = casse((t) => (t.cle = 'autre'))
    expect(l).toMatchObject({ ok: false, motif: 'invalide' })
    if (!l.ok) expect(l.message).toContain('(tags n°1, champ « cle »)')
    expect(casse((t) => ((t.nom = '  '), (t.cle = '')))).toMatchObject({ ok: false })
    expect(casse((t) => ((t.nom = 'x'.repeat(41)), (t.cle = 'x'.repeat(41))))).toMatchObject({ ok: false })
    expect(casse((t) => delete t.modifieLe)).toMatchObject({ ok: false })
    expect(casse((t) => (t.fusionneDans = ''))).toMatchObject({ ok: false })
    // 40 caractères (emoji compris) : accepté.
    expect(casse((t) => ((t.nom = '🌱'.repeat(40)), (t.cle = '🌱'.repeat(40)))).ok).toBe(true)
  })

  it('lien question-tag : id déterministe vérifié (sans découper sur « > », la clé peut en contenir)', () => {
    const v = valide()
    v.donnees.questionTags[0].id = 'autre>seed-vie'
    const l = lireFichier(json(v))
    expect(l).toMatchObject({ ok: false, motif: 'invalide' })
    if (!l.ok) expect(l.message).toContain('tags de questions n°1')
    const ok = valide()
    ok.donnees.tags.push({ id: 'tag:a>b', nom: 'a>b', cle: 'a>b', creeLe: J(1), modifieLe: J(1) })
    ok.donnees.questionTags.push({ id: 'tag:a>b>q2', tagId: 'tag:a>b', questionId: 'q2', creeLe: J(1), modifieLe: J(1) })
    expect(lireFichier(json(ok)).ok).toBe(true)
  })

  it('dates dans le futur dans les tags ou leurs evenements : refus « date-future »', () => {
    const futur = '2027-06-01T00:00:00.000Z'
    const a = valide()
    a.donnees.tags[0].modifieLe = futur
    expect(lireFichier(json(a), new Date(J(20)))).toMatchObject({ ok: false, motif: 'date-future' })
    const b = valide()
    b.donnees.questionTags[1].evenements[0].le = futur
    const l = lireFichier(json(b), new Date(J(20)))
    expect(l).toMatchObject({ ok: false, motif: 'date-future' })
    if (!l.ok) expect(l.message).toContain('tags de questions n°2, champ « evenements »')
  })

  it('un même tag deux fois dans un fichier : dédoublonné avec les champs collants', () => {
    const v = valide()
    v.donnees.tags.push({ ...v.donnees.tags[0], nom: 'SANTÉ', modifieLe: J(5) })
    v.donnees.tags[0].supprimeLe = J(4)
    v.donnees.tags[0].modifieLe = J(4)
    const l = lireFichier(json(v), new Date(J(20)))
    expect(l.ok).toBe(true)
    if (l.ok) expect(l.fichier.donnees.tags.find((t) => t.id === 'tag:sante')).toMatchObject({ nom: 'SANTÉ', supprimeLe: J(4) })
  })
})

describe('fusionner (CA-7, CA-8)', () => {
  it('appareil vide : tout le fichier est ajouté', () => {
    const d = complet()
    const { ecritures, bilan } = fusionner(vide(), d)
    expect(bilan).toEqual({ ajouts: 21, misesAJour: 0 })
    expect(ecritures).toHaveLength(21)
    expect(trie(apresFusion(vide(), d))).toEqual(trie(d))
  })

  it('fichier vide : rien ne change', () => {
    expect(fusionner(complet(), vide())).toEqual({ ecritures: [], bilan: { ajouts: 0, misesAJour: 0 } })
  })

  it('fusionner ses propres données : rien ne change', () => {
    const d = complet()
    expect(fusionner(d, d).ecritures).toEqual([])
  })

  it('idempotent : importer le même fichier deux fois ne change rien la seconde fois', () => {
    const local = complet()
    const distant = vide()
    distant.idees = [idee('i-pc', 'Notée sur le PC', J(4))]
    distant.questions = [question('seed-vie', 'Renommée sur le PC', J(6))]
    distant.reponseVersions = [version('v-pc', 'r1', 'Texte du PC', J(6))]

    const une = apresFusion(local, distant)
    const r2 = fusionner(une, distant)
    expect(r2.ecritures).toEqual([])
    expect(r2.bilan).toEqual({ ajouts: 0, misesAJour: 0 })
    expect(trie(apresFusion(une, distant))).toEqual(trie(une))
  })

  it('les écritures produites passent la garde « ajout seul » (jamais d’écrasement)', () => {
    const local = complet()
    const distant = complet()
    distant.reponseVersions.push(version('v3', 'r1', 'Nouvelle version', J(5)))
    distant.classementVersions.push(classement('c2', 'seed-vie', ['r2', 'r1', '?'], J(5)))
    distant.evaluationsScience.push(evaluation('e2', 'r1', J(5)))
    const { ecritures } = fusionner(local, distant)
    expect(() => appliquer(ecritures, construireEtat(local))).not.toThrow()
    expect(ecritures.map((e) => e.fiche.id).sort()).toEqual(['c2', 'e2', 'v3'])
  })

  it("tables en ajout seul : une fiche existante n'est JAMAIS remplacée, même si le fichier diffère", () => {
    const local = vide()
    local.reponseVersions = [version('v1', 'r1', 'texte local', J(1))]
    local.classementVersions = [classement('c1', 'q', ['r1', '?'], J(1))]
    local.evaluationsScience = [evaluation('e1', 'r1', J(1))]
    const distant = vide()
    distant.reponseVersions = [version('v1', 'r1', 'texte trafiqué', J(9))]
    distant.classementVersions = [classement('c1', 'q', ['?', 'r1'], J(9))]
    distant.evaluationsScience = [{ ...evaluation('e1', 'r1', J(9)), niveau: 'etabli' }]
    expect(fusionner(local, distant).ecritures).toEqual([])
  })

  it('historiques réunis sans perte : les versions et classements des deux appareils coexistent', () => {
    const tel = vide()
    tel.reponseVersions = [version('v0', 'r1', 'v0'), version('v-tel', 'r1', 'modifiée sur le téléphone', J(5))]
    tel.classementVersions = [classement('c0', 'q', ['r1', '?']), classement('c-tel', 'q', ['?', 'r1'], J(5))]
    const pc = vide()
    pc.reponseVersions = [version('v0', 'r1', 'v0'), version('v-pc', 'r1', 'modifiée sur le PC', J(6))]
    pc.classementVersions = [classement('c0', 'q', ['r1', '?']), classement('c-pc', 'q', ['r1', '?'], J(6))]
    const r = apresFusion(tel, pc)
    expect(r.reponseVersions.map((v) => v.id).sort()).toEqual(['v-pc', 'v-tel', 'v0'])
    expect(r.classementVersions.map((v) => v.id).sort()).toEqual(['c-pc', 'c-tel', 'c0'])
  })

  it('tables modifiables : la fiche du fichier remplace la locale seulement si elle est plus récente', () => {
    const local = vide()
    local.idees = [idee('i-recente-ici', 'locale récente', J(5)), idee('i-ancienne-ici', 'locale ancienne', J(1))]
    const distant = vide()
    distant.idees = [idee('i-recente-ici', 'fichier ancien', J(2)), idee('i-ancienne-ici', 'fichier récent', J(4))]
    const { ecritures, bilan } = fusionner(local, distant)
    expect(bilan).toEqual({ ajouts: 0, misesAJour: 1 })
    expect(ecritures).toEqual([{ table: 'idees', fiche: idee('i-ancienne-ici', 'fichier récent', J(4)) }])
  })

  it('à égalité de modifieLe, la fiche locale reste', () => {
    const local = vide()
    local.astuces = [astuce('a1', 'version locale', J(3))]
    const distant = vide()
    distant.astuces = [astuce('a1', 'version du fichier', J(3))]
    expect(fusionner(local, distant).ecritures).toEqual([])
  })

  it('compare les dates comme des instants, pas comme du texte (formats différents)', () => {
    const local = vide()
    local.idees = [idee('i1', 'locale', '2026-12-01T10:00:00.500Z')]
    const distant = vide()
    // Même jour, 11 h à Paris = 10 h UTC : plus ancienne que 10:00:00.500Z.
    distant.idees = [idee('i1', 'fichier', '2026-12-01T11:00:00+01:00')]
    expect(fusionner(local, distant).ecritures).toEqual([])
    // Sans millisecondes mais une demi-seconde plus tard : plus récente.
    distant.idees = [idee('i1', 'fichier', '2026-12-01T10:00:01Z')]
    expect(fusionner(local, distant).bilan.misesAJour).toBe(1)
  })

  it('une suppression logique plus récente se propage', () => {
    const local = complet()
    const distant = vide()
    distant.questions = [question('q2', 'Le hasard existe-t-il ?', J(7), { supprimeLe: J(7) })]
    distant.rattachements = [rattachement('r1', 'q2', 0, J(7), { supprimeLe: J(7) })]
    distant.contradictions = [contradiction('r1', 'r2', J(7), { note: 'à voir', via: 'saisie', supprimeLe: J(7) })]
    const r = apresFusion(local, distant)
    expect(r.questions.find((q) => q.id === 'q2')?.supprimeLe).toBe(J(7))
    expect(r.rattachements.find((x) => x.id === 'r1>q2')?.supprimeLe).toBe(J(7))
    expect(r.contradictions[0].supprimeLe).toBe(J(7))
    // Rien n'est effacé physiquement.
    expect(ids(r)).toEqual(ids(local))
  })

  it('une suppression locale plus récente que le fichier est conservée', () => {
    const local = vide()
    local.idees = [idee('i1', 'x', J(8), { supprimeLe: J(8) })]
    const distant = vide()
    distant.idees = [idee('i1', 'x', J(2))]
    expect(fusionner(local, distant).ecritures).toEqual([])
  })

  it('une relation retirée puis remise (même id déterministe) : la plus récente l’emporte', () => {
    const local = vide()
    local.soutiens = [{ ...soutien('a1', 'r1', J(9)), creeLe: J(9) }] // remise le 9 (fiche d'avant `evenements`)
    const distant = vide()
    distant.soutiens = [{ ...soutien('a1', 'r1', J(5)), supprimeLe: J(5) }] // retirée le 5
    // La locale (plus récente) reste en cours ; seul le cycle passé du fichier lui est ajouté.
    const passe = [
      { type: 'fait', le: J(1) },
      { type: 'retire', le: J(5) },
    ]
    expect(fusionner(local, distant).ecritures).toEqual([
      { table: 'soutiens', fiche: { ...local.soutiens[0], evenements: passe } },
    ])
    expect(apresFusion(distant, local).soutiens[0]).toEqual({ ...local.soutiens[0], evenements: passe })
  })

  it('ne perd jamais une fiche locale : tous les ids locaux restent après fusion', () => {
    const local = complet()
    const distant = vide()
    distant.idees = [idee('autre', 'y')]
    const r = apresFusion(local, distant)
    for (const id of ids(local)) expect(ids(r)).toContain(id)
  })

  it('CA-8 : deux appareils neufs avec les mêmes grandes questions de départ → pas de doublon', () => {
    const seed = (quand: string): Donnees => ({
      ...vide(),
      questions: [question('seed-vie', "Qu'est-ce que la vie ?", quand, { creeLe: quand }), question('seed-machine', "L'être humain n'est-il qu'une machine biologique ?", quand, { creeLe: quand })],
      rattachements: [rattachement('racine', 'seed-vie', 0, quand), rattachement('racine', 'seed-machine', 1, quand)],
    })
    const tel = seed(J(1, 8))
    const pc = seed(J(2, 20))
    for (const [a, b] of [
      [tel, pc],
      [pc, tel],
    ]) {
      const r = apresFusion(a, b)
      expect(r.questions).toHaveLength(2)
      expect(r.rattachements).toHaveLength(2)
      expect(new Set(r.questions.map((q) => q.texte)).size).toBe(2)
    }
  })

  it('même relation créée sur deux appareils (ids déterministes) → une seule fiche', () => {
    const tel = vide()
    tel.contradictions = [contradiction('r1', 'r2', J(3))]
    tel.soutiens = [soutien('a1', 'r1', J(3))]
    tel.rattachements = [rattachement('r1', 'q2', 0, J(3))]
    const pc = vide()
    pc.contradictions = [contradiction('r2', 'r1', J(4))] // créée dans l'autre sens
    pc.soutiens = [soutien('a1', 'r1', J(4))]
    pc.rattachements = [rattachement('r1', 'q2', 3, J(4))]
    const r = apresFusion(tel, pc)
    expect(r.contradictions).toHaveLength(1)
    expect(r.soutiens).toHaveLength(1)
    expect(r.rattachements).toEqual([rattachement('r1', 'q2', 3, J(4))])
  })

  describe('deux appareils divergents', () => {
    // Base commune exportée du téléphone et fusionnée sur le PC le 10, puis chacun travaille.
    function scenario() {
      const commun = complet()
      const tel: Donnees = structuredClone(commun)
      const pc: Donnees = structuredClone(commun)

      // Téléphone (le 11) : nouvelle idée, idée i1 modifiée, réponse r2 supprimée, nouveau classement,
      // nouvelle version de r1, contradiction retirée.
      tel.idees.push(idee('i-tel', 'Notée dans le métro', J(11)))
      tel.idees[0] = { ...tel.idees[0], texte: 'Une idée (tel)', modifieLe: J(11) }
      tel.reponses[1] = { ...tel.reponses[1], supprimeLe: J(11), modifieLe: J(11) }
      tel.classementVersions.push(classement('c-tel', 'seed-vie', ['r1', '?'], J(11)))
      tel.reponseVersions.push(version('v-tel', 'r1', 'Processus chimique (tel)', J(11)))
      tel.contradictions[0] = { ...tel.contradictions[0], supprimeLe: J(11), modifieLe: J(11) }

      // PC (le 12) : nouvelle question rangée, idée i1 modifiée plus tard, astuce modifiée,
      // nouvelle évaluation, nouveau classement.
      pc.questions.push(question('q-pc', 'Notée sur le PC', J(12)))
      pc.rattachements.push(rattachement('racine', 'q-pc', 1, J(12)))
      pc.idees[0] = { ...pc.idees[0], texte: 'Une idée (pc)', modifieLe: J(12) }
      pc.astuces[0] = { ...pc.astuces[0], astuce: 'Respirer 5 s', modifieLe: J(12) }
      pc.evaluationsScience.push(evaluation('e-pc', 'r1', J(12)))
      pc.classementVersions.push(classement('c-pc', 'seed-vie', ['?', 'r1', 'r2'], J(12)))
      return { commun, tel, pc }
    }

    it('chaque appareil reçoit tout ce que l’autre a fait, sans rien perdre', () => {
      const { tel, pc } = scenario()
      const r = apresFusion(tel, pc)
      const tousLesIds = new Set([...ids(tel), ...ids(pc)])
      expect(new Set(ids(r))).toEqual(tousLesIds)
      // Les ajouts des deux côtés.
      expect(r.idees.find((i) => i.id === 'i-tel')).toBeDefined()
      expect(r.questions.find((q) => q.id === 'q-pc')).toBeDefined()
      // Modifications : la plus récente l'emporte.
      expect(r.idees.find((i) => i.id === 'i1')?.texte).toBe('Une idée (pc)')
      expect(r.astuces[0].astuce).toBe('Respirer 5 s')
      // Suppressions logiques du téléphone propagées.
      expect(r.reponses.find((x) => x.id === 'r2')?.supprimeLe).toBe(J(11))
      expect(r.contradictions[0].supprimeLe).toBe(J(11))
      // Historiques des deux côtés.
      expect(r.classementVersions.map((c) => c.id).sort()).toEqual(['c-pc', 'c-tel', 'c1'])
      expect(r.reponseVersions.map((v) => v.id)).toContain('v-tel')
      expect(r.evaluationsScience.map((e) => e.id)).toContain('e-pc')
    })

    it('les deux appareils convergent vers le même état, dans un sens comme dans l’autre', () => {
      const { tel, pc } = scenario()
      expect(trie(apresFusion(tel, pc))).toEqual(trie(apresFusion(pc, tel)))
    })

    it('aller-retour complet (tel → pc → tel) puis réimport : stable', () => {
      const { tel, pc } = scenario()
      const pc2 = apresFusion(pc, tel)
      const tel2 = apresFusion(tel, pc2)
      expect(trie(tel2)).toEqual(trie(pc2))
      expect(fusionner(tel2, pc2).ecritures).toEqual([])
      expect(fusionner(pc2, tel2).ecritures).toEqual([])
    })

    it('le bilan compte ajouts et mises à jour', () => {
      const { tel, pc } = scenario()
      const { bilan } = fusionner(tel, pc)
      // Ajouts : q-pc, racine>q-pc, e-pc, c-pc. Mises à jour : i1, a1.
      expect(bilan).toEqual({ ajouts: 4, misesAJour: 2 })
    })
  })

  it('tolère les références orphelines (réponse dont la question manque)', () => {
    const distant = vide()
    distant.reponses = [reponse('r-orpheline', 'q-absente')]
    distant.reponseVersions = [version('v-orph', 'r-orpheline', 'perdue ?')]
    const r = apresFusion(vide(), distant)
    expect(r.reponses).toHaveLength(1)
    expect(r.reponseVersions).toHaveLength(1)
  })

  it('fichier relu puis fusionné : même résultat que les données d’origine', () => {
    const d = complet()
    const l = lireFichier(serialiser(fichier(d)))
    if (!l.ok) throw new Error(l.message)
    expect(fusionner(d, l.fichier.donnees).ecritures).toEqual([])
  })
})

/* ---------- Suivi et bandeau (CA-11) ---------- */

describe('suivi des sauvegardes', () => {
  it('lireSuivi : valeurs par défaut et valeurs invalides ignorées', () => {
    expect(lireSuivi([])).toEqual({ modifsDepuisSauvegarde: 0, derniereSauvegardeLe: undefined, modifsDepuisLe: undefined })
    expect(
      lireSuivi([
        { cle: 'derniereSauvegardeLe', valeur: 'pas une date' },
        { cle: 'modifsDepuisSauvegarde', valeur: -3 },
        { cle: 'modifsDepuisLe', valeur: 12 },
      ]),
    ).toEqual({ modifsDepuisSauvegarde: 0, derniereSauvegardeLe: undefined, modifsDepuisLe: undefined })
    expect(
      lireSuivi([
        { cle: 'derniereSauvegardeLe', valeur: J(1) },
        { cle: 'modifsDepuisSauvegarde', valeur: 4 },
        { cle: 'seedFait', valeur: true },
      ]),
    ).toEqual({ modifsDepuisSauvegarde: 4, derniereSauvegardeLe: J(1), modifsDepuisLe: undefined })
  })

  const le = (jour: number) => new Date(2026, 11, jour, 12)
  const local = (jour: number) => new Date(2026, 11, jour, 9).toISOString()

  it('aucun bandeau sans modification depuis la dernière sauvegarde, même très ancienne', () => {
    expect(bandeauSauvegarde({ derniereSauvegardeLe: local(1), modifsDepuisSauvegarde: 0 }, le(30))).toBeNull()
  })

  it('aucun bandeau à 7 jours ou moins', () => {
    expect(bandeauSauvegarde({ derniereSauvegardeLe: local(1), modifsDepuisSauvegarde: 5 }, le(8))).toBeNull()
  })

  it('bandeau au-delà de 7 jours avec des modifications', () => {
    expect(bandeauSauvegarde({ derniereSauvegardeLe: local(1), modifsDepuisSauvegarde: 1 }, le(9))).toEqual({
      jamais: false,
      jours: 8,
    })
  })

  it('jamais sauvegardé : compte depuis la première modification', () => {
    expect(bandeauSauvegarde({ modifsDepuisSauvegarde: 3, modifsDepuisLe: local(2) }, le(5))).toBeNull()
    expect(bandeauSauvegarde({ modifsDepuisSauvegarde: 3, modifsDepuisLe: local(2) }, le(12))).toEqual({
      jamais: true,
      jours: 10,
    })
    expect(bandeauSauvegarde({ modifsDepuisSauvegarde: 3 }, le(12))).toBeNull()
  })
})

// Vérifie que les fabriques couvrent bien un état complet (garde-fou des tests eux-mêmes).
it('le jeu de données de test remplit toutes les tables', () => {
  const e: Etat = construireEtat(complet())
  for (const t of TABLES) expect(e[t].size).toBeGreaterThan(0)
})
