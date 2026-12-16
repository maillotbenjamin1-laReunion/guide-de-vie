/**
 * Stockage persistant (CA-12) : demande au navigateur de ne pas purger la base.
 * `navigator.storage.persist` n'existe qu'en contexte sécurisé (HTTPS) : en HTTP sur l'IP locale,
 * tout renvoie `null` (« indisponible »).
 */
import { CLES_META } from '../domain/sauvegarde'
import { marquerPersistanceDemandee } from './ecrire'
import { db, type BaseGuide } from './schema'

export interface StockageMinimal {
  persist?: () => Promise<boolean>
  persisted?: () => Promise<boolean>
}

const stockageDuNavigateur = (): StockageMinimal | undefined =>
  typeof navigator === 'undefined' ? undefined : navigator.storage

/** `true` / `false`, ou `null` si l'information n'est pas disponible ici. */
export async function stockageProtege(s: StockageMinimal | undefined = stockageDuNavigateur()): Promise<boolean | null> {
  if (typeof s?.persisted !== 'function') return null
  try {
    return await s.persisted()
  } catch {
    return null
  }
}

/**
 * Au démarrage : demande le stockage persistant s'il ne l'est pas encore.
 * Une seule demande par appareil (Firefox l'affiche sous forme de question), sauf dans
 * l'appli installée où la demande est silencieuse et a plus de chances d'aboutir.
 * Ne lève jamais d'erreur (le démarrage ne doit pas en dépendre).
 */
export async function demanderStockagePersistant(
  { installee }: { installee: boolean },
  s: StockageMinimal | undefined = stockageDuNavigateur(),
  base: BaseGuide = db,
): Promise<boolean | null> {
  try {
    if (typeof s?.persist !== 'function' || typeof s.persisted !== 'function') return null
    if (await s.persisted()) return true
    const dejaDemande = await base.meta.get(CLES_META.persistanceDemandee)
    if (dejaDemande && !installee) return false
    const accorde = await s.persist()
    await marquerPersistanceDemandee(base)
    return accorde
  } catch {
    return null
  }
}
