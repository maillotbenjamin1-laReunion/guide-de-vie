/**
 * Lecture : charge toutes les tables de données en mémoire et construit l'`Etat`.
 * `useEtat()` se met à jour à chaque écriture (useLiveQuery).
 */
import { useLiveQuery } from 'dexie-react-hooks'
import { construireEtat, TABLES, type Donnees, type Etat } from '../domain/etat'
import { lireSuivi, type SuiviSauvegarde } from '../domain/sauvegarde'
import { db, type BaseGuide } from './schema'

export async function chargerDonnees(base: BaseGuide = db): Promise<Donnees> {
  const tables = TABLES.map((nom) => base.table(nom))
  return base.transaction('r', tables, async () => {
    const listes = await Promise.all(tables.map((t) => t.toArray()))
    return Object.fromEntries(TABLES.map((nom, i) => [nom, listes[i]])) as unknown as Donnees
  })
}

/**
 * Données + compteur de modifications non sauvegardées, lus dans UNE transaction :
 * le compteur correspond exactement aux données (un export soustrait ce compteur, CA-11).
 */
export interface Instantane {
  etat: Etat
  modifsDepuisSauvegarde: number
}

export async function chargerInstantane(base: BaseGuide = db): Promise<Instantane> {
  return base.transaction('r', [...TABLES.map((nom) => base.table(nom)), base.meta], async () => {
    const [donnees, metas] = await Promise.all([chargerDonnees(base), base.meta.toArray()])
    return { etat: construireEtat(donnees), modifsDepuisSauvegarde: lireSuivi(metas).modifsDepuisSauvegarde }
  })
}

/** `undefined` pendant le premier chargement. Une erreur de lecture est relancée au rendu (ErrorBoundary). */
export function useEtat(): Instantane | undefined {
  return useLiveQuery(() => chargerInstantane(), [])
}

/** Suivi des sauvegardes (table `meta`), mis à jour à chaque écriture. `undefined` pendant le chargement. */
export function useSuiviSauvegarde(): SuiviSauvegarde | undefined {
  return useLiveQuery(async () => lireSuivi(await db.meta.toArray()), [])
}
