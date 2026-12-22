/**
 * Recherche (SPEC §4 `recherche.ts`, CA-48 à CA-51). Pur : ni React ni Dexie.
 *
 * - `normaliser` : minuscules, sans accents, « œ » → « oe » (« TRANCHÉR » = « trancher »).
 * - Un seul index MiniSearch pour tout (onglet Chercher et sélecteurs) : plein texte, préfixe (« tranch »)
 *   et tolérance aux fautes (« tranhcer » : 2 fautes permises à partir de 7 lettres, 1 de 4 à 6).
 * - L'index est **incrémental** : `IndexRecherche.synchroniser(etat)` compare chaque document à sa dernière
 *   version indexée et n'ajoute / remplace / retire que ce qui a changé. Comme chaque écriture produit un nouvel
 *   `Etat`, l'index suit chaque écriture sans être reconstruit.
 * - Extensible : chaque type de résultat a son extracteur (`EXTRACTEURS`).
 */
import MiniSearch, { type Query, type SearchResult } from 'minisearch'
import { JSNP } from '../db/types'
import type { Etat } from './etat'
import { classementEffectif } from './classement'
import { estATrier } from './idees'
import { normaliser } from './normaliser'
import { versionCourante } from './reponses'
import { compteurs, tagsActifs, tagsDeLaQuestion } from './tags'

/** Types de résultats, dans l'ordre d'affichage des groupes (CA-48). */
export type TypeResultat = 'astuce' | 'tag' | 'question' | 'reponse' | 'idee'
export const ORDRE_GROUPES: readonly TypeResultat[] = ['astuce', 'tag', 'question', 'reponse', 'idee']

/**
 * Document indexé. `texte` = champ principal ; `secondaire` = « pourquoi »… ; `motsCles` = déclencheurs (astuces),
 * noms des tags (questions).
 */
export interface DocRecherche {
  /** `${type}:${ref}` (unique dans l'index). */
  id: string
  type: TypeResultat
  /** Id de la fiche (question, réponse, idée…). */
  ref: string
  texte: string
  secondaire: string
  motsCles: string
}

type Extracteur = (etat: Etat) => Iterable<DocRecherche>

/** Noms des tags de la question, un par ligne (mots-clés du document). */
const nomsDesTags = (etat: Etat, questionId: string): string =>
  tagsDeLaQuestion(etat, questionId)
    .map((t) => t.nom)
    .join('\n')

const doc = (type: TypeResultat, ref: string, texte: string, secondaire = '', motsCles = ''): DocRecherche => ({
  id: `${type}:${ref}`,
  type,
  ref,
  texte,
  secondaire,
  motsCles,
})

/**
 * Ce qui est cherché (CA-51). Astuces non supprimées (tous les champs : situation et astuce en texte principal,
 * « pourquoi ça marche » en secondaire, déclencheurs en mots-clés, pondérés comme le texte, CA-49) ; questions non
 * supprimées ; réponses non supprimées d'une question non supprimée (texte et « pourquoi » de la version courante ;
 * écartées incluses, l'affichage les marque) ; idées non rangées. Tags (F3, CA-66) : tags effectifs actifs (nom en
 * texte) ; chaque question a les noms de ses tags en mots-clés (même poids que son texte). Renommer, fusionner ou
 * supprimer un tag change la signature des questions concernées : l'index incrémental ne remplace qu'elles.
 */
export const EXTRACTEURS: Partial<Record<TypeResultat, Extracteur>> = {
  *astuce(etat) {
    for (const a of etat.astuces.values())
      if (!a.supprimeLe) yield doc('astuce', a.id, `${a.situation}\n${a.astuce}`, a.pourquoi, a.declencheurs.join('\n'))
  },
  *tag(etat) {
    for (const t of tagsActifs(etat)) yield doc('tag', t.id, t.nom)
  },
  *question(etat) {
    for (const q of etat.questions.values())
      if (!q.supprimeLe) yield doc('question', q.id, q.texte, '', nomsDesTags(etat, q.id))
  },
  *reponse(etat) {
    for (const r of etat.reponses.values()) {
      if (r.supprimeLe) continue
      const q = etat.questions.get(r.questionId)
      if (!q || q.supprimeLe) continue
      const v = versionCourante(etat, r.id)
      if (v) yield doc('reponse', r.id, v.texte, v.pourquoi)
    }
  },
  *idee(etat) {
    for (const i of etat.idees.values()) if (estATrier(i)) yield doc('idee', i.id, i.texte)
  },
}

/** Types réellement indexés (les groupes affichés). */
export const TYPES_INDEXES: readonly TypeResultat[] = ORDRE_GROUPES.filter((t) => EXTRACTEURS[t])

export function* documents(etat: Etat): Generator<DocRecherche> {
  for (const t of TYPES_INDEXES) yield* EXTRACTEURS[t]!(etat)
}

/* ---------- Normalisation ---------- */

export { normaliser }

/** Découpe en mots (lettres et chiffres ; apostrophes, tirets, ponctuation séparent). */
export const decouper = (texte: string): string[] => texte.split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean)

/** Mots normalisés d'une requête (vide → pas de recherche). */
export const jetons = (requete: string): string[] => decouper(normaliser(requete)).filter(Boolean)

/** Fautes tolérées selon la longueur du mot tapé (comme la maquette) : 0 jusqu'à 3 lettres, 1 jusqu'à 6, puis 2. */
export const fautesTolerees = (mot: string): number => (mot.length <= 3 ? 0 : mot.length <= 6 ? 1 : 2)

/**
 * Variantes d'un mot tapé avec deux lettres voisines inversées (« raisno » → « raison », « tranhc » → « tranch »).
 * MiniSearch compte une inversion comme 2 fautes : sans ces variantes, elle ne serait tolérée qu'à partir de
 * 7 lettres, et jamais dans un début de mot en cours de frappe. À partir de 4 lettres, comme les fautes.
 */
export function inversions(mot: string): string[] {
  if (mot.length < 4) return []
  const v = new Set<string>()
  for (let i = 0; i < mot.length - 1; i++) {
    if (mot[i] === mot[i + 1]) continue
    v.add(mot.slice(0, i) + mot[i + 1] + mot[i] + mot.slice(i + 2))
  }
  v.delete(mot)
  return [...v]
}

/**
 * Requête MiniSearch : tous les mots doivent être trouvés (ET) ; chaque mot est cherché tel quel (préfixe +
 * fautes) OU sous une de ses variantes inversées (préfixe seulement, sans faute : peu coûteux).
 */
export function requeteMiniSearch(requete: string): Query {
  return {
    combineWith: 'AND',
    queries: jetons(requete).map((m) => {
      const v = inversions(m)
      return v.length ? { combineWith: 'OR', queries: [m, { combineWith: 'OR', fuzzy: false, queries: v }] } : m
    }),
  }
}

/* ---------- Index ---------- */

const CHAMPS = ['texte', 'secondaire', 'motsCles'] as const

function nouveauMiniSearch(): MiniSearch<DocRecherche> {
  return new MiniSearch<DocRecherche>({
    fields: [...CHAMPS],
    storeFields: ['type', 'ref'],
    tokenize: decouper,
    processTerm: (t) => normaliser(t) || null,
    searchOptions: {
      prefix: true,
      fuzzy: (t) => fautesTolerees(t) || false,
      // Tous les mots tapés doivent se trouver dans le document.
      combineWith: 'AND',
      boost: { texte: 2, motsCles: 2, secondaire: 1 },
    },
  })
}

const signature = (d: DocRecherche): string => `${d.texte}\u0000${d.secondaire}\u0000${d.motsCles}`

/** Un élément trouvé : la fiche, son type, le score et les mots de l'index qui ont correspondu (pour surligner). */
export interface Trouve {
  type: TypeResultat
  id: string
  score: number
  termes: readonly string[]
}

export interface OptionsRecherche {
  /** Limiter à certains types (sélecteurs). */
  types?: readonly TypeResultat[]
  /** Ids de fiches à ne pas proposer. */
  exclure?: ReadonlySet<string>
}

export class IndexRecherche {
  private ms = nouveauMiniSearch()
  private signatures = new Map<string, string>()
  private dernier: Etat | undefined
  private changes = 0

  /** Nombre de documents ajoutés, remplacés ou retirés par le dernier `synchroniser` (tests de l'incrémental). */
  get derniersChangements(): number {
    return this.changes
  }

  /** Nombre de documents indexés. */
  get taille(): number {
    return this.signatures.size
  }

  /**
   * Met l'index à jour d'après l'état : n'ajoute, ne remplace ou ne retire que ce qui a changé.
   * Sans effet si l'état est le même objet que la dernière fois.
   */
  synchroniser(etat: Etat): void {
    if (etat === this.dernier) return
    let changes = 0
    const vus = new Set<string>()
    for (const d of documents(etat)) {
      vus.add(d.id)
      const sig = signature(d)
      const avant = this.signatures.get(d.id)
      if (avant === sig) continue
      changes++
      if (avant === undefined) this.ms.add(d)
      else this.ms.replace(d)
      this.signatures.set(d.id, sig)
    }
    for (const id of this.signatures.keys()) {
      if (vus.has(id)) continue
      this.ms.discard(id)
      this.signatures.delete(id)
      changes++
    }
    this.changes = changes
    this.dernier = etat
  }

  /** Résultats par score décroissant. Requête vide (après normalisation) → aucun résultat. */
  chercher(requete: string, options: OptionsRecherche = {}): Trouve[] {
    if (jetons(requete).length === 0) return []
    const { types, exclure } = options
    const filtre =
      types || exclure
        ? (r: SearchResult) => (!types || types.includes(r.type)) && (!exclure || !exclure.has(r.ref))
        : undefined
    return this.ms.search(requeteMiniSearch(requete), filtre ? { filter: filtre } : undefined).map((r) => ({
      type: r.type as TypeResultat,
      id: r.ref as string,
      score: r.score,
      termes: r.terms,
    }))
  }
}

/**
 * Résultats rangés par groupe, dans l'ordre `ORDRE_GROUPES`, chaque groupe par score décroissant. Avec `etat`, les tags
 * de même score (doublons de nom après une fusion d'appareils) sont rangés du plus porté au moins porté (DT9).
 */
export function grouper(trouves: readonly Trouve[], etat?: Etat): Map<TypeResultat, Trouve[]> {
  const g = new Map<TypeResultat, Trouve[]>(TYPES_INDEXES.map((t) => [t, []]))
  for (const t of trouves) g.get(t.type)?.push(t)
  if (etat) {
    const n = compteurs(etat)
    g.get('tag')?.sort((a, b) => b.score - a.score || (n.get(b.id) ?? 0) - (n.get(a.id) ?? 0))
  }
  return g
}

/* ---------- Surlignage (sans HTML : des segments que React affiche) ---------- */

export interface Segment {
  texte: string
  trouve: boolean
}

/**
 * Découpe `texte` en segments ; un mot est marqué « trouvé » si sa forme normalisée fait partie des `termes`
 * (mots de l'index qui ont correspondu, donc déjà normalisés). Le texte d'origine est conservé tel quel.
 */
export function segmenter(texte: string, termes: readonly string[]): Segment[] {
  if (!texte) return []
  const cherches = new Set(termes)
  const sortie: Segment[] = []
  const pousser = (t: string, trouve: boolean) => {
    const der = sortie[sortie.length - 1]
    if (der && der.trouve === trouve) der.texte += t
    else sortie.push({ texte: t, trouve })
  }
  for (const morceau of texte.split(/([\p{L}\p{M}\p{N}]+)/u)) {
    if (!morceau) continue
    const mot = /^[\p{L}\p{M}\p{N}]/u.test(morceau)
    pousser(morceau, mot && cherches.size > 0 && cherches.has(normaliser(morceau)))
  }
  return sortie
}

/** Vrai si `texte` contient au moins un des `termes`. */
export const contientTerme = (texte: string, termes: readonly string[]): boolean =>
  segmenter(texte, termes).some((s) => s.trouve)

/**
 * Extrait d'environ `longueur` caractères autour du premier mot trouvé (pour un « pourquoi » long),
 * avec « … » aux coupures. Sans mot trouvé : le début du texte.
 */
export function extrait(texte: string, termes: readonly string[], longueur = 90): string {
  const t = texte.replace(/\s+/g, ' ').trim()
  if (t.length <= longueur) return t
  let pos = 0
  let debut = 0
  for (const s of segmenter(t, termes)) {
    if (s.trouve) {
      debut = pos
      break
    }
    pos += s.texte.length
  }
  let a = Math.max(0, debut - Math.floor(longueur / 3))
  if (a > 0) {
    const espace = t.indexOf(' ', a)
    if (espace >= 0 && espace < debut) a = espace + 1
  }
  const b = Math.min(t.length, a + longueur)
  return `${a > 0 ? '…' : ''}${t.slice(a, b).trim()}${b < t.length ? '…' : ''}`
}

/* ---------- Informations d'affichage d'une réponse ---------- */

/** Rang d'une réponse dans sa question (1 = n°1), ou `'ecartee'`. Calculé une fois par question. */
export function rangsDe(etat: Etat): (reponseId: string) => number | 'ecartee' | null {
  const cache = new Map<string, Map<string, number | 'ecartee'>>()
  return (reponseId) => {
    const r = etat.reponses.get(reponseId)
    if (!r || r.supprimeLe) return null
    let m = cache.get(r.questionId)
    if (!m) {
      const c = classementEffectif(etat, r.questionId)
      m = new Map()
      let n = 0
      for (const x of c.ordre) if (x !== JSNP) m.set(x, ++n)
      for (const x of c.ecartees) m.set(x, 'ecartee')
      cache.set(r.questionId, m)
    }
    return m.get(reponseId) ?? null
  }
}

/* ---------- Index partagé de l'appli ---------- */

let partage: IndexRecherche | undefined

/**
 * Index unique de l'appli (onglet Chercher et sélecteurs), synchronisé avec `etat` à chaque appel :
 * après une écriture, seul ce qui a changé est réindexé.
 */
export function indexRecherche(etat: Etat): IndexRecherche {
  partage ??= new IndexRecherche()
  partage.synchroniser(etat)
  return partage
}
