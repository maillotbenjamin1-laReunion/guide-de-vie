import { AIDE_PRECISER } from './preciser'

/**
 * « Créer et préciser avec l'IA » (CA-98 a, DP6) : action texte + aide, SOUS la rangée Annuler / principal d'une feuille
 * de création (le bouton principal ne bouge pas). Libellé = verbe du bouton principal + « et préciser avec l'IA ».
 */
export function ActionPreciser({ verbe, id, onClick }: { verbe: string; id: string; onClick: () => void }) {
  return (
    <div className="action-preciser">
      <button type="button" className="btn-texte" aria-describedby={`${id}-preciser`} onClick={onClick}>
        {verbe} et préciser avec l’IA
      </button>
      <p className="petit doux" id={`${id}-preciser`}>
        {AIDE_PRECISER}
      </p>
    </div>
  )
}
