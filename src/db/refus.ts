/**
 * Paires de contradictions refusées (F6, CA-112 ; SPEC F6 §4.3) : clé `contradictionsRefusees` de la table `meta`,
 * liste d'ids `a~b` (ceux d'`idContradiction`), les plus anciens d'abord, au plus `REFUS_MAX`.
 * LOCALE : ni exportée, ni fusionnée, ni touchée par « Tout remplacer » (qui ne vide pas `meta`), et l'écrire ne
 * compte pas comme modification à sauvegarder (pas de `compterModification`, CA-11).
 * Lue et écrite seulement par le chunk d'Approfondir (rien dans le bundle d'entrée).
 */
import { db, type BaseGuide } from './schema'

export const CLE_REFUS = 'contradictionsRefusees'
/** Au-delà, les refus les plus anciens sont oubliés. */
export const REFUS_MAX = 1_000

/** Une valeur lue ne garde que des ids plausibles (texte court avec un « ~ »). */
const valides = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.length <= 300 && x.includes('~')) : []

/** Refus mémorisés, du plus ancien au plus récent. Absents, invalides ou illisibles : ensemble vide, jamais d'erreur. */
export async function lireRefus(base: BaseGuide = db): Promise<Set<string>> {
  try {
    return new Set(valides((await base.meta.get(CLE_REFUS))?.valeur))
  } catch {
    return new Set()
  }
}

/**
 * Ajoute des refus (un refus déjà connu redevient le plus récent), coupe aux `REFUS_MAX` plus récents. Une transaction
 * sur `meta` seule ; rien n'est écrit s'il n'y a rien à ajouter.
 */
export async function ajouterRefus(ids: Iterable<string>, base: BaseGuide = db): Promise<void> {
  const ajout = new Set(ids)
  if (!ajout.size) return
  await base.transaction('rw', base.meta, async () => {
    const avant = valides((await base.meta.get(CLE_REFUS))?.valeur).filter((id) => !ajout.has(id))
    await base.meta.put({ cle: CLE_REFUS, valeur: [...avant, ...ajout].slice(-REFUS_MAX) })
  })
}
