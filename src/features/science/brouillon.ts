/** Brouillon de la feuille d'évaluation (CA-S2, Design D9.4). Pur. */
import type { EvaluationScience, NiveauScience } from '../../db/types'
import { nettoyerTexte, type SourceSaisie } from '../../domain/actions'

/** Une source en cours de saisie (`depart` : telle qu'elle était dans l'évaluation précédente). */
export interface LigneSource {
  cle: number
  texte: string
  url: string
  depart?: { texte: string; url: string; verifiee: boolean }
}

export interface Brouillon {
  niveau: NiveauScience | null
  justification: string
  sources: LigneSource[]
}

/** Ce qui pré-remplit la feuille : l'évaluation courante, ou un avis proposé par l'IA (Approfondir). */
export type Depart = Pick<EvaluationScience, 'niveau' | 'justification' | 'sources'>

/** Point de départ de la feuille : l'évaluation courante (sans niveau présélectionné si non évaluée). */
export function brouillonInitial(courante: Depart | EvaluationScience | undefined): Brouillon {
  if (!courante) return { niveau: null, justification: '', sources: [] }
  return {
    niveau: courante.niveau === 'non_evalue' ? null : courante.niveau,
    justification: courante.justification,
    sources: courante.sources.map((s, i) => ({
      cle: i,
      texte: s.texte,
      url: s.url ?? '',
      depart: { texte: s.texte, url: s.url ?? '', verifiee: s.verifiee },
    })),
  }
}

/** Sources à enregistrer : une source reprise sans changement garde son état « vérifiée » ; sinon c'est une saisie. */
export function sourcesSaisies(lignes: readonly LigneSource[]): SourceSaisie[] {
  return lignes.map((l) => {
    const inchangee = l.depart && nettoyerTexte(l.texte) === l.depart.texte && l.url.trim() === l.depart.url
    return { texte: l.texte, url: l.url, ...(inchangee ? { verifiee: l.depart!.verifiee } : {}) }
  })
}

export const memeBrouillon = (a: Brouillon, b: Brouillon): boolean =>
  a.niveau === b.niveau &&
  a.justification === b.justification &&
  a.sources.length === b.sources.length &&
  a.sources.every((s, i) => s.texte === b.sources[i].texte && s.url === b.sources[i].url)
