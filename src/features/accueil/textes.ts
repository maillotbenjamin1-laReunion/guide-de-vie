import { couper, surUneLigne } from '../../ui/texte'

/** Ce qui sera masqué (CA-29 : la confirmation le dit). */
export function phraseSuppression(texte: string, nbReponses: number): string {
  const avec = nbReponses === 0 ? '' : nbReponses === 1 ? ', avec sa réponse' : `, avec ses ${nbReponses} réponses`
  return `« ${couper(surUneLigne(texte), 80)} » sera masquée${avec}. Rien n'est effacé : elle reste dans tes sauvegardes.`
}
