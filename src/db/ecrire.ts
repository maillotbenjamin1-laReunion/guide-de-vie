/**
 * SEUL code qui écrit dans la base. Applique des `Ecritures` en une transaction :
 * tout est écrit, ou rien. Tables en ajout seul : `add` (refuse d'écraser).
 * Chaque écriture de données compte comme une modification non sauvegardée (bandeau CA-11).
 */
import type { Table } from 'dexie'
import { TABLES, TABLES_AJOUT_SEUL, type Ecritures, type NomTable } from '../domain/etat'
import { CLES_META, fusionner, lireSuivi, tablesDuFormat, type BilanFusion, type FichierExport } from '../domain/sauvegarde'
import { ID_SESSION } from '../domain/approfondir/session'
import { chargerDonnees } from './etat'
import { db, type BaseGuide } from './schema'
import type { SessionApprofondir } from './types'

const maintenant = () => new Date().toISOString()

/** Ajoute une modification au suivi des sauvegardes (à appeler DANS une transaction qui inclut `meta`). */
async function compterModification(base: BaseGuide, quand: string): Promise<void> {
  const suivi = lireSuivi(await base.meta.toArray())
  await base.meta.put({ cle: CLES_META.modifsDepuisSauvegarde, valeur: suivi.modifsDepuisSauvegarde + 1 })
  if (suivi.modifsDepuisSauvegarde === 0) await base.meta.put({ cle: CLES_META.modifsDepuisLe, valeur: quand })
}

async function appliquerEcritures(ecritures: Ecritures, base: BaseGuide): Promise<void> {
  const parTable = new Map<NomTable, unknown[]>()
  for (const { table, fiche } of ecritures) {
    const liste = parTable.get(table) ?? []
    liste.push(fiche)
    parTable.set(table, liste)
  }
  for (const [nom, fiches] of parTable) {
    const t = base.table(nom) as Table<unknown, string>
    if (TABLES_AJOUT_SEUL.has(nom)) await t.bulkAdd(fiches)
    else await t.bulkPut(fiches)
  }
}

export async function ecrire(ecritures: Ecritures, base: BaseGuide = db): Promise<void> {
  if (ecritures.length === 0) return
  const noms = new Set(ecritures.map((e) => e.table))
  const tables = [...noms].map((nom) => base.table(nom))
  await base.transaction('rw', [...tables, base.meta], async () => {
    await appliquerEcritures(ecritures, base)
    await compterModification(base, maintenant())
  })
}

/* ---------- Sauvegarde ---------- */

/**
 * Un export vient d'être produit (CA-11) : note la date et retire du compteur les
 * `modifsExportees` (compteur lu en même temps que les données exportées). Les modifications
 * faites pendant l'export (feuille de partage ouverte…) restent comptées. Sans
 * `modifsExportees`, le compteur est remis à zéro.
 */
export async function marquerSauvegarde(
  quand: string = maintenant(),
  base: BaseGuide = db,
  modifsExportees: number = Number.POSITIVE_INFINITY,
): Promise<void> {
  await base.transaction('rw', base.meta, async () => {
    const restantes = Math.max(0, lireSuivi(await base.meta.toArray()).modifsDepuisSauvegarde - modifsExportees)
    await base.meta.put({ cle: CLES_META.derniereSauvegardeLe, valeur: quand })
    await base.meta.put({ cle: CLES_META.modifsDepuisSauvegarde, valeur: restantes })
    if (restantes === 0) await base.meta.delete(CLES_META.modifsDepuisLe)
  })
}

const tablesDonnees = (base: BaseGuide) => TABLES.map((nom) => base.table(nom))

/**
 * « Fusionner » (CA-7, CA-8) : lit l'état local et écrit ce qui manque ou est plus récent,
 * dans UNE transaction (rien n'est écrit si une erreur survient).
 */
export async function importerEnFusion(fichier: FichierExport, base: BaseGuide = db): Promise<BilanFusion> {
  return base.transaction('rw', [...tablesDonnees(base), base.meta], async () => {
    const local = await chargerDonnees(base)
    const { ecritures, bilan } = fusionner(local, fichier.donnees)
    if (ecritures.length) {
      await appliquerEcritures(ecritures, base)
      await compterModification(base, maintenant())
    }
    return bilan
  })
}

/**
 * « Tout remplacer » (CA-10) : vide les tables de données et y met le contenu du fichier,
 * dans UNE transaction. `meta` (suivi, seed) et la session Approfondir locale ne sont pas touchées.
 * Un fichier d'un ancien format ne remplace que les tables qu'il connaissait : les tags restent intacts avec un
 * fichier format 1 (CA-74).
 */
export async function remplacerTout(fichier: FichierExport, base: BaseGuide = db): Promise<void> {
  await base.transaction('rw', [...tablesDonnees(base), base.meta], async () => {
    for (const nom of tablesDuFormat(fichier.formatOrigine)) {
      const t = base.table(nom) as Table<unknown, string>
      await t.clear()
      await t.bulkAdd(fichier.donnees[nom])
    }
    await compterModification(base, maintenant())
  })
}

/** Note qu'on a déjà demandé le stockage persistant sur cet appareil (CA-12). */
export async function marquerPersistanceDemandee(base: BaseGuide = db): Promise<void> {
  await base.meta.put({ cle: CLES_META.persistanceDemandee, valeur: maintenant() })
}

/* ---------- Session Approfondir (locale, non exportée, SPEC §4) ---------- */

/**
 * Enregistre la session Approfondir en cours (une seule, id `'courante'`). Ce n'est pas une donnée sauvegardée :
 * elle ne compte pas comme modification (bandeau CA-11) et n'est jamais exportée.
 */
export async function enregistrerSession(session: SessionApprofondir, base: BaseGuide = db): Promise<void> {
  await base.sessions.put(session)
}

/** « Terminer » ou « Abandonner » : la session disparaît. */
export async function supprimerSession(base: BaseGuide = db): Promise<void> {
  await base.sessions.delete(ID_SESSION)
}
