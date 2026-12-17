/**
 * Ouverture de la base au démarrage, et explication des échecs
 * pour l'écran « Impossible d'ouvrir tes données sur cet appareil » (Design D5).
 */
import { db, type BaseGuide } from './schema'
import { seederSiBesoin } from './seed'

export async function ouvrirBase(base: BaseGuide = db): Promise<void> {
  if (typeof indexedDB === 'undefined') {
    const e = new Error('IndexedDB est absent de ce navigateur.')
    e.name = 'MissingAPIError'
    throw e
  }
  if (!base.isOpen()) await base.open()
}

/**
 * Démarrage : ouvre la base (une erreur ici → écran « Impossible d'ouvrir tes données »), puis pose les
 * grandes questions de départ si ce n'est pas déjà fait. Un échec du seed ne bloque pas l'accès aux
 * données : il sera retenté au prochain lancement (`seedFait` n'est posé qu'en cas de succès).
 */
export async function ouvrirEtPreparer(base: BaseGuide = db): Promise<void> {
  await ouvrirBase(base)
  try {
    await seederSiBesoin(base)
  } catch {
    // Rien : l'appli reste utilisable ; le seed sera retenté au prochain lancement.
  }
}

/** Nom de l'erreur, en remontant les erreurs internes enveloppées par Dexie. */
function nomsErreur(err: unknown): string[] {
  const noms: string[] = []
  let e: unknown = err
  for (let i = 0; i < 5 && e && typeof e === 'object'; i++) {
    const o = e as { name?: unknown; inner?: unknown; cause?: unknown }
    if (typeof o.name === 'string') noms.push(o.name)
    e = o.inner ?? o.cause
  }
  return noms
}

/** Cause probable, en français, d'un échec d'ouverture de la base. */
export function causeProbable(err: unknown): string {
  const noms = nomsErreur(err)
  if (noms.includes('QuotaExceededError'))
    return "L'espace de stockage de l'appareil semble plein. Libère de la place, puis réessaie."
  if (noms.includes('VersionError'))
    return "Tes données ont été enregistrées par une version plus récente de l'appli. Recharge la page pour obtenir la dernière version."
  if (noms.includes('MissingAPIError'))
    return "Ce navigateur ne permet pas d'enregistrer des données. La navigation privée en est la cause la plus fréquente."
  if (noms.some((n) => n === 'SecurityError' || n === 'InvalidStateError'))
    return "Le navigateur refuse l'accès au stockage. La navigation privée ou un réglage de confidentialité en est la cause la plus fréquente."
  return "Le navigateur n'a pas pu ouvrir le stockage. Causes fréquentes : navigation privée, espace de stockage plein, ou Safari à redémarrer."
}
