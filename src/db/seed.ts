/**
 * Seed des grandes questions de départ, une seule fois par appareil (`meta.seedFait`).
 * Une transaction : deux onglets ouverts en même temps ne seedent qu'une fois.
 * Une fiche déjà présente (même id) n'est jamais écrasée. Le seed ne compte pas comme une modification
 * à sauvegarder (bandeau CA-11) : un appareil neuf n'a rien à exporter.
 */
import { CLE_SEED_FAIT, fichesSeed } from '../domain/seed'
import { db, type BaseGuide } from './schema'

/** Renvoie `true` si le seed vient d'être fait, `false` s'il l'était déjà. */
export async function seederSiBesoin(base: BaseGuide = db, quand: string = new Date().toISOString()): Promise<boolean> {
  return base.transaction('rw', [base.questions, base.rattachements, base.meta], async () => {
    if (await base.meta.get(CLE_SEED_FAIT)) return false
    const { questions, rattachements } = fichesSeed()
    const qExistantes = new Set((await base.questions.bulkGet(questions.map((q) => q.id))).filter(Boolean).map((q) => q!.id))
    const rExistants = new Set(
      (await base.rattachements.bulkGet(rattachements.map((r) => r.id))).filter(Boolean).map((r) => r!.id),
    )
    await base.questions.bulkAdd(questions.filter((q) => !qExistantes.has(q.id)))
    await base.rattachements.bulkAdd(rattachements.filter((r) => !rExistants.has(r.id)))
    await base.meta.put({ cle: CLE_SEED_FAIT, valeur: quand })
    return true
  })
}
