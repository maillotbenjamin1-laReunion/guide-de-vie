import { describe, expect, it } from 'vitest'
import { JSNP, RACINE, type Idee, type Question, type Rattachement, type Reponse, type ReponseVersion } from '../db/types'
import { ajouterTag, fusionnerTags, renommerTag, retirerTag, supprimerTag, type Contexte } from './actions'
import { appliquer, construireEtat, type Donnees, type Etat } from './etat'
import { reponsesFilVert } from './filVert'
import {
  contientTerme,
  documents,
  extrait,
  fautesTolerees,
  grouper,
  IndexRecherche,
  indexRecherche,
  inversions,
  jetons,
  normaliser,
  ORDRE_GROUPES,
  rangsDe,
  segmenter,
  TYPES_INDEXES,
} from './recherche'

const J = (jour: number) => `2026-12-${String(jour).padStart(2, '0')}T10:00:00.000Z`
const q = (id: string, texte: string, extra: Partial<Question> = {}): Question => ({
  id,
  texte,
  creeLe: J(1),
  modifieLe: J(1),
  ...extra,
})
const ratt = (questionId: string, ordre: number): Rattachement => ({
  id: `${RACINE}>${questionId}`,
  questionId,
  parentId: RACINE,
  ordre,
  creeLe: J(1),
  modifieLe: J(1),
})
const rep = (id: string, questionId: string, extra: Partial<Reponse> = {}): Reponse => ({
  id,
  questionId,
  creeLe: J(2),
  modifieLe: J(2),
  ...extra,
})
const ver = (id: string, reponseId: string, texte: string, pourquoi = '', jour = 2): ReponseVersion => ({
  id,
  reponseId,
  texte,
  pourquoi,
  creeLe: J(jour),
})
const idee = (id: string, texte: string, extra: Partial<Idee> = {}): Idee => ({
  id,
  texte,
  creeLe: J(3),
  modifieLe: J(3),
  ...extra,
})

function base(d: Partial<Donnees> = {}): Etat {
  return construireEtat({
    questions: [q('q1', 'Comment trancher entre raison et émotion ?'), q('q2', "D'où vient l'univers ?")],
    rattachements: [ratt('q1', 0), ratt('q2', 1)],
    reponses: [rep('r1', 'q1'), rep('r2', 'q1')],
    reponseVersions: [
      ver('v1', 'r1', 'Les émotions savent souvent avant la raison', 'Lu chez Damasio : les marqueurs somatiques.'),
      ver('v2', 'r2', 'Toujours la raison'),
    ],
    idees: [idee('i1', 'Noter mes cœurs de décision')],
    ...d,
  })
}

const chercher = (etat: Etat, requete: string) => {
  const i = new IndexRecherche()
  i.synchroniser(etat)
  return i.chercher(requete)
}
const ids = (etat: Etat, requete: string) => chercher(etat, requete).map((t) => `${t.type}:${t.id}`)

describe('normalisation', () => {
  it('minuscules, sans accents ni ligatures', () => {
    expect(normaliser('TRANCHÉR')).toBe('trancher')
    expect(normaliser('Cœur Æther Ça')).toBe('coeur aether ca')
    // Accent « décomposé » (e + accent combinant) : même résultat.
    expect(normaliser('tranchér')).toBe('trancher')
  })

  it('jetons : apostrophes, tirets et ponctuation séparent les mots ; requête vide → aucun jeton', () => {
    expect(jetons("D'où vient-il ?")).toEqual(['d', 'ou', 'vient', 'il'])
    expect(jetons('  ?! … ')).toEqual([])
    expect(jetons('tranchér')).toEqual(['trancher'])
  })

  it('fautes tolérées selon la longueur', () => {
    expect(fautesTolerees('abc')).toBe(0)
    expect(fautesTolerees('abcd')).toBe(1)
    expect(fautesTolerees('abcdef')).toBe(1)
    expect(fautesTolerees('abcdefg')).toBe(2)
  })
})

describe('recherche tolérante (CA-49)', () => {
  it.each(['trancher', 'tranchér', 'TRANCHER', 'tranhcer', 'tranch', 'Tranch'])('« %s » trouve « trancher »', (requete) => {
    expect(ids(base(), requete)).toContain('question:q1')
  })

  it.each(['tranhc', 'tranhce', 'rtancher'])('frappe en cours avec lettres inversées : « %s » trouve « trancher »', (requete) => {
    expect(ids(base(), requete)).toContain('question:q1')
  })

  it('inversion dans un mot court : « raisno » trouve « raison » (une inversion = une seule faute)', () => {
    expect(ids(base(), 'raisno')).toEqual(expect.arrayContaining(['question:q1', 'reponse:r1', 'reponse:r2']))
  })

  it('variantes inversées : lettres voisines, à partir de 4 lettres, sans doublon', () => {
    expect(inversions('abc')).toEqual([])
    expect(inversions('abcd')).toEqual(['bacd', 'acbd', 'abdc'])
    expect(inversions('aabb')).toEqual(['abab'])
  })

  it('accents de la requête ou du texte ignorés (« emotion » trouve « émotion », « coeur » trouve « cœurs »)', () => {
    expect(ids(base(), 'emotion')).toEqual(expect.arrayContaining(['question:q1', 'reponse:r1']))
    expect(ids(base(), 'coeur')).toEqual(['idee:i1'])
  })

  it('tous les mots tapés doivent être présents', () => {
    expect(ids(base(), 'raison émotion')).toEqual(expect.arrayContaining(['question:q1', 'reponse:r1']))
    expect(ids(base(), 'raison émotion')).not.toContain('reponse:r2')
  })

  it('mots courts : pas de faute tolérée (« rai » ne trouve pas « lui »), mais le préfixe marche', () => {
    expect(ids(base(), 'rai')).toEqual(expect.arrayContaining(['question:q1', 'reponse:r2']))
    expect(ids(base(), 'xyz')).toEqual([])
  })

  it('requête vide ou faite de ponctuation : aucun résultat', () => {
    expect(chercher(base(), '')).toEqual([])
    expect(chercher(base(), ' ? ')).toEqual([])
  })

  it('le « pourquoi » de la version courante est cherché, avec un score moindre que le texte', () => {
    expect(ids(base(), 'Damasio')).toEqual(['reponse:r1'])
  })
})

describe('ce qui est cherché (CA-51)', () => {
  it('astuces (étape 12), questions, réponses (texte et pourquoi courants) et idées à trier', () => {
    const etat = base({
      astuces: [
        {
          id: 'a1',
          situation: 'Quand je dois trancher',
          astuce: 'Écrire',
          pourquoi: '',
          declencheurs: ['trancher'],
          creeLe: J(1),
          modifieLe: J(1),
        },
      ],
    })
    expect([...documents(etat)].map((d) => d.id).sort()).toEqual(['astuce:a1', 'idee:i1', 'question:q1', 'question:q2', 'reponse:r1', 'reponse:r2'])
    expect(TYPES_INDEXES).toEqual(['astuce', 'tag', 'question', 'reponse', 'idee'])
    expect(ORDRE_GROUPES).toEqual(['astuce', 'tag', 'question', 'reponse', 'idee'])
  })

  it('seulement la version courante d’une réponse : un ancien texte n’est plus trouvé', () => {
    const etat = base({
      reponseVersions: [ver('v1', 'r1', 'Ancien texte girafe'), ver('v1b', 'r1', 'Nouveau texte zèbre', '', 5), ver('v2', 'r2', 'x')],
    })
    expect(ids(etat, 'girafe')).toEqual([])
    expect(ids(etat, 'zebre')).toEqual(['reponse:r1'])
  })

  it('exclut supprimés, réponses d’une question supprimée, idées rangées ou supprimées ; garde les écartées', () => {
    const etat = base({
      questions: [q('q1', 'Trancher ?', { supprimeLe: J(4) }), q('q2', 'Trancher encore ?')],
      reponses: [rep('r1', 'q1'), rep('r2', 'q2'), rep('r3', 'q2', { supprimeLe: J(4) }), rep('r4', 'q2')],
      reponseVersions: [ver('v1', 'r1', 'trancher a'), ver('v2', 'r2', 'trancher b'), ver('v3', 'r3', 'trancher c'), ver('v4', 'r4', 'trancher d')],
      classementVersions: [{ id: 'c', questionId: 'q2', ordre: ['r2', JSNP], ecartees: ['r4'], creeLe: J(5) }],
      idees: [
        idee('i1', 'trancher 1'),
        idee('i2', 'trancher 2', { rangeeLe: J(4), rangeeEn: { type: 'question', id: 'q2' } }),
        idee('i3', 'trancher 3', { supprimeLe: J(4) }),
      ],
    })
    expect(ids(etat, 'trancher').sort()).toEqual(['idee:i1', 'question:q2', 'reponse:r2', 'reponse:r4'])
  })
})

describe('options : types et exclusions (sélecteurs)', () => {
  it('limite aux types demandés et retire les ids exclus', () => {
    const i = new IndexRecherche()
    i.synchroniser(base())
    expect(i.chercher('raison', { types: ['reponse'] }).map((t) => t.id).sort()).toEqual(['r1', 'r2'])
    expect(i.chercher('raison', { types: ['reponse'], exclure: new Set(['r1']) }).map((t) => t.id)).toEqual(['r2'])
    expect(i.chercher('raison', { types: ['question'] }).map((t) => t.id)).toEqual(['q1'])
  })
})

describe('index incrémental (mis à jour à chaque écriture)', () => {
  it('ajout, modification et suppression d’une fiche sont pris en compte sans reconstruire', () => {
    const i = new IndexRecherche()
    const e0 = base()
    i.synchroniser(e0)
    expect(i.taille).toBe(5)

    const e1 = appliquer([{ table: 'idees', fiche: idee('i9', 'Pélican dansant') }], e0)
    i.synchroniser(e1)
    expect(i.taille).toBe(6)
    expect(i.chercher('pelican').map((t) => t.id)).toEqual(['i9'])

    const e2 = appliquer([{ table: 'idees', fiche: idee('i9', 'Flamant rose', { modifieLe: J(6) }) }], e1)
    i.synchroniser(e2)
    expect(i.chercher('pelican')).toEqual([])
    expect(i.chercher('flamant').map((t) => t.id)).toEqual(['i9'])

    const e3 = appliquer([{ table: 'reponseVersions', fiche: ver('v1b', 'r1', 'Plutôt le cœur', '', 7) }], e2)
    i.synchroniser(e3)
    expect(i.chercher('damasio')).toEqual([])
    expect(i.chercher('coeur', { types: ['reponse'] }).map((t) => t.id)).toEqual(['r1'])

    const e4 = appliquer([{ table: 'idees', fiche: idee('i9', 'Flamant rose', { modifieLe: J(8), supprimeLe: J(8) }) }], e3)
    i.synchroniser(e4)
    expect(i.taille).toBe(5)
    expect(i.chercher('flamant')).toEqual([])

    // Remise d'une fiche retirée (même id) : de nouveau trouvée.
    i.synchroniser(e1)
    expect(i.chercher('pelican').map((t) => t.id)).toEqual(['i9'])
  })

  it('indexRecherche : index partagé, toujours synchronisé avec l’état passé', () => {
    const e0 = base()
    expect(indexRecherche(e0).chercher('univers').map((t) => t.id)).toEqual(['q2'])
    const e1 = appliquer([{ table: 'questions', fiche: q('q2', 'Pourquoi le cosmos ?', { modifieLe: J(5) }) }], e0)
    expect(indexRecherche(e1).chercher('univers')).toEqual([])
    expect(indexRecherche(e1).chercher('cosmos').map((t) => t.id)).toEqual(['q2'])
  })
})

describe('tags (F3, T6, CA-66)', () => {
  let n = 0
  const ctx = (jour: number): Contexte => ({ maintenant: () => J(jour), nouvelId: () => `id-${++n}` })
  const faire = (e: Etat, w: Parameters<typeof appliquer>[0]) => appliquer(w, e)
  /** q1 et q2 portent « Santé », q1 porte aussi « Émotions ». */
  function avecTags(): Etat {
    let e = base()
    e = faire(e, ajouterTag(e, 'q1', { nom: 'Santé' }, ctx(5)))
    e = faire(e, ajouterTag(e, 'q2', { nom: 'Santé' }, ctx(5)))
    e = faire(e, ajouterTag(e, 'q1', { nom: 'Émotions' }, ctx(5)))
    return e
  }

  it('documents : un par tag actif (nom en texte) ; noms des tags de la question en mots-clés', () => {
    const docs = [...documents(avecTags())]
    expect(docs.filter((d) => d.type === 'tag').map((d) => [d.ref, d.texte])).toEqual([
      ['tag:emotions', 'Émotions'],
      ['tag:sante', 'Santé'],
    ])
    expect(docs.find((d) => d.id === 'question:q1')!.motsCles).toBe('Émotions\nSanté')
    expect(docs.find((d) => d.id === 'question:q2')!.motsCles).toBe('Santé')
  })

  it('le nom d’un tag trouve le tag et ses questions, avec casse, accents, préfixe et fautes (CA-49)', () => {
    const e = avecTags()
    for (const r of ['santé', 'sante', 'SANTÉ', 'sant', 'snaté', 'santr']) {
      const g = grouper(chercher(e, r))
      expect(g.get('tag')!.map((t) => t.id), r).toEqual(['tag:sante'])
      expect(g.get('question')!.map((t) => t.id).sort(), r).toEqual(['q1', 'q2'])
    }
    // Les termes trouvés surlignent le nom du tag (étiquette dans le résultat de la question).
    const [q] = chercher(e, 'snaté').filter((t) => t.type === 'question')
    expect(contientTerme('Santé', q.termes)).toBe(true)
  })

  it('groupe « Tags » entre Astuces et Questions', () => {
    expect([...grouper(chercher(avecTags(), 'sante')).keys()]).toEqual(['astuce', 'tag', 'question', 'reponse', 'idee'])
  })

  it('tag retiré d’une question : elle n’est plus trouvée par ce tag ; le tag inutilisé reste trouvé', () => {
    const i = new IndexRecherche()
    let e = avecTags()
    i.synchroniser(e)
    e = faire(e, retirerTag(e, 'q2', 'tag:sante', ctx(6)))
    i.synchroniser(e)
    expect(i.derniersChangements).toBe(1)
    expect(i.chercher('sante', { types: ['question'] }).map((t) => t.id)).toEqual(['q1'])
    e = faire(e, retirerTag(e, 'q1', 'tag:sante', ctx(6)))
    i.synchroniser(e)
    expect(i.chercher('sante').map((t) => `${t.type}:${t.id}`)).toEqual(['tag:tag:sante'])
  })

  it('renommer : l’ancien nom n’est plus trouvé, le nouveau trouve le tag et ses questions (seuls eux réindexés)', () => {
    const i = new IndexRecherche()
    let e = avecTags()
    i.synchroniser(e)
    e = faire(e, renommerTag(e, 'tag:sante', 'Corps', ctx(6)))
    i.synchroniser(e)
    expect(i.derniersChangements).toBe(3) // le tag + q1 + q2
    expect(i.chercher('sante')).toEqual([])
    expect(i.chercher('corps').map((t) => `${t.type}:${t.id}`).sort()).toEqual(['question:q1', 'question:q2', 'tag:tag:sante'])
  })

  it('fusionner A dans B : A disparaît, ses questions sont trouvées par B', () => {
    const i = new IndexRecherche()
    let e = avecTags()
    i.synchroniser(e)
    e = faire(e, fusionnerTags(e, 'tag:emotions', 'tag:sante', ctx(6)))
    i.synchroniser(e)
    expect(i.chercher('emotions', { types: ['tag'] })).toEqual([])
    expect([...documents(e)].find((d) => d.id === 'question:q1')!.motsCles).toBe('Santé')
    expect(i.chercher('sante', { types: ['tag'] }).map((t) => t.id)).toEqual(['tag:sante'])
    expect(i.chercher('sante', { types: ['question'] }).map((t) => t.id).sort()).toEqual(['q1', 'q2'])
  })

  it('supprimer : le tag et ses liens ne sont plus trouvés ; les questions restent (par leur texte)', () => {
    const i = new IndexRecherche()
    let e = avecTags()
    i.synchroniser(e)
    e = faire(e, supprimerTag(e, 'tag:sante', ctx(6)))
    i.synchroniser(e)
    expect(i.chercher('sante')).toEqual([])
    expect(i.chercher('univers').map((t) => t.id)).toEqual(['q2'])
  })

  it('question supprimée : plus trouvée par son tag ; le tag reste', () => {
    let e = avecTags()
    e = faire(e, [{ table: 'questions', fiche: q('q2', "D'où vient l'univers ?", { modifieLe: J(6), supprimeLe: J(6) }) }])
    expect(ids(e, 'sante').sort()).toEqual(['question:q1', 'tag:tag:sante'])
  })

  it('les sélecteurs (types restreints) ne proposent jamais de tag', () => {
    const i = new IndexRecherche()
    i.synchroniser(avecTags())
    expect(i.chercher('sante', { types: ['question'] }).every((t) => t.type === 'question')).toBe(true)
  })

  it('doublons de nom (fusion d’appareils), même score : avec l’état, le plus porté d’abord', () => {
    let e = avecTags() // « Santé » (tag:sante) sur q1 et q2
    const doublon = { id: 'u1', nom: 'santé', cle: 'sante', creeLe: J(6), modifieLe: J(6) }
    e = faire(e, [{ table: 'tags', fiche: doublon }])
    const trouves = chercher(e, 'sante').filter((t) => t.type === 'tag')
    expect(trouves[0].score).toBe(trouves[1].score)
    expect(grouper(trouves, e).get('tag')!.map((t) => t.id)).toEqual(['tag:sante', 'u1'])
    e = faire(e, retirerTag(e, 'q1', 'tag:sante', ctx(7)))
    e = faire(e, retirerTag(e, 'q2', 'tag:sante', ctx(7)))
    e = faire(e, ajouterTag(e, 'q1', { tagId: 'u1' }, ctx(7)))
    expect(grouper(chercher(e, 'sante'), e).get('tag')!.map((t) => t.id)).toEqual(['u1', 'tag:sante'])
  })
})

describe('grouper', () => {
  it('un groupe par type indexé, dans l’ordre d’affichage, même vide', () => {
    const g = grouper(chercher(base(), 'raison'))
    expect([...g.keys()]).toEqual(['astuce', 'tag', 'question', 'reponse', 'idee'])
    expect(g.get('question')!.map((t) => t.id)).toEqual(['q1'])
    expect(g.get('reponse')!.map((t) => t.id).sort()).toEqual(['r1', 'r2'])
    expect(g.get('idee')).toEqual([])
  })
})

describe('surlignage', () => {
  it('marque les mots dont la forme normalisée a correspondu, texte d’origine intact', () => {
    expect(segmenter('Comment TRANCHÉR, vite ?', ['trancher'])).toEqual([
      { texte: 'Comment ', trouve: false },
      { texte: 'TRANCHÉR', trouve: true },
      { texte: ', vite ?', trouve: false },
    ])
  })

  it('apostrophes et mots composés ; pas de terme → rien de marqué ; texte vide → aucun segment', () => {
    expect(segmenter("l'univers", ['univers'])).toEqual([
      { texte: "l'", trouve: false },
      { texte: 'univers', trouve: true },
    ])
    expect(segmenter('abc', [])).toEqual([{ texte: 'abc', trouve: false }])
    expect(segmenter('', ['a'])).toEqual([])
  })

  it('le HTML reste du texte (jamais interprété)', () => {
    const s = segmenter('<img src=x onerror=alert(1)> trancher', ['trancher'])
    expect(s.map((x) => x.texte).join('')).toBe('<img src=x onerror=alert(1)> trancher')
    expect(s.filter((x) => x.trouve).map((x) => x.texte)).toEqual(['trancher'])
  })

  it('les termes renvoyés par la recherche surlignent le mot mal tapé trouvé', () => {
    const [t] = chercher(base(), 'tranhcer')
    expect(segmenter('Comment trancher ?', t.termes).filter((s) => s.trouve).map((s) => s.texte)).toEqual(['trancher'])
    expect(contientTerme('Comment trancher ?', t.termes)).toBe(true)
    expect(contientTerme('Autre chose', t.termes)).toBe(false)
  })

  it('extrait autour du premier mot trouvé, avec « … »', () => {
    const long = 'Un début assez long pour dépasser la limite. '.repeat(3) + 'Ici Damasio parle. ' + 'Et une fin. '.repeat(10)
    const e = extrait(long, ['damasio'], 60)
    expect(e.startsWith('…')).toBe(true)
    expect(e.endsWith('…')).toBe(true)
    expect(e).toContain('Damasio')
    expect(extrait('court', ['x'])).toBe('court')
  })
})

describe('rangs et fil vert (affichage des réponses)', () => {
  it('rang dans le classement effectif, « écartée », inconnue', () => {
    const etat = base({
      classementVersions: [{ id: 'c', questionId: 'q1', ordre: [JSNP, 'r2'], ecartees: ['r1'], creeLe: J(5) }],
    })
    const rang = rangsDe(etat)
    expect(rang('r2')).toBe(1)
    expect(rang('r1')).toBe('ecartee')
    expect(rang('inconnue')).toBeNull()
  })

  it('réponses du fil vert : n°1 des grandes questions', () => {
    const etat = base({
      classementVersions: [{ id: 'c', questionId: 'q1', ordre: ['r2', 'r1', JSNP], ecartees: [], creeLe: J(5) }],
    })
    expect([...reponsesFilVert(etat)]).toEqual(['r2'])
    expect([...reponsesFilVert(base())]).toEqual([]) // « ? » en tête par défaut
  })
})
