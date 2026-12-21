/**
 * Indicateur « Ce qu'en dit la science » (Design D9.1, D9.2, D9.3) : glyphe + libellé TOUJOURS affiché.
 * - Jauge : 4 barres de même hauteur, pleines en `--accent` (bleu), vides en `--jauge-vide`. Jamais de vert.
 * - Contredit par les preuves : 4 barres vides barrées d'une croix `--alerte`, libellé `--alerte` en 600.
 * - Hors du champ de la science : bulle de pensée `--doux` à la place de la jauge (jamais « 0 barre »).
 * - Non évalué : 4 barres en pointillé (variante détaillée seulement ; rien en compact).
 * VoiceOver : glyphe masqué, « Science : Débattu » (texte masqué « Science : » devant le libellé visible).
 */
import type { NiveauScience } from '../db/types'
import { infoNiveau } from '../domain/science'

/** Glyphe seul (décoratif). Compact : 22×12 ; détaillé : 24×16. */
export function GlypheScience({ niveau, compact = false }: { niveau: NiveauScience; compact?: boolean }) {
  const l = compact ? 22 : 24
  const h = compact ? 12 : 16
  const info = infoNiveau(niveau)
  const x0 = (l - 22) / 2
  let contenu
  if (niveau === 'hors_science' && compact) {
    // Compact (Design, phase 2) : dessiné à sa taille, sans réduction (l'ancienne bulle réduite à 75 % était illisible) :
    // une bulle plus large, contour 1,6 px, et deux petites bulles pleines.
    contenu = (
      <g className="sc-bulle sc-bulle-compacte">
        <ellipse cx="13" cy="5.2" rx="7.2" ry="4.4" />
        <circle className="sc-bulle-point" cx="4.6" cy="10" r="1.7" />
        <circle className="sc-bulle-point" cx="1.4" cy="11.3" r=".9" />
      </g>
    )
  } else if (niveau === 'hors_science') {
    // Bulle de pensée : un nuage arrondi et deux petites bulles, contour 2 px.
    const s = h / 16
    contenu = (
      <g className="sc-bulle" transform={`translate(${(l - 16 * s) / 2} 0) scale(${s})`}>
        <ellipse cx="9.5" cy="6" rx="5.5" ry="4.2" />
        <circle cx="3.6" cy="12.2" r="1.6" />
        <circle cx="1.4" cy="15" r=".6" />
      </g>
    )
  } else {
    const barres = [0, 1, 2, 3].map((i) => {
      const plein = info.jauge !== null && i < info.jauge
      const cls = niveau === 'non_evalue' ? 'sc-barre-pointille' : plein ? 'sc-barre-pleine' : 'sc-barre-vide'
      return niveau === 'non_evalue' ? (
        <rect key={i} className={cls} x={x0 + i * 6 + 0.5} y={0.5} width={3} height={h - 1} rx={1} />
      ) : (
        <rect key={i} className={cls} x={x0 + i * 6} y={0} width={4} height={h} rx={1} />
      )
    })
    contenu = (
      <>
        {barres}
        {niveau === 'contraire' && <path className="sc-croix" d={`M${x0 + 3} 1L${x0 + 19} ${h - 1}M${x0 + 19} 1L${x0 + 3} ${h - 1}`} />}
      </>
    )
  }
  return (
    <svg className="sc-glyphe" width={l} height={h} viewBox={`0 0 ${l} ${h}`} aria-hidden="true" focusable="false">
      {contenu}
    </svg>
  )
}

interface Props {
  niveau: NiveauScience
  taille?: 'compacte' | 'detaillee'
  /** Compact avec le libellé long (« Contredit par les preuves » dans le fil vert, D9.2). */
  long?: boolean
  /** Compact : afficher aussi « Non évalué » (historique de l'évaluation). */
  afficherNonEvalue?: boolean
  /** Sans le préfixe masqué « Science : » (quand le contexte le dit déjà). */
  sansPrefixe?: boolean
}

/** Glyphe + libellé. Compact non évalué : rien (CA-S7). */
export function IndicateurScience({ niveau, taille = 'compacte', long = false, afficherNonEvalue = false, sansPrefixe = false }: Props) {
  const compact = taille === 'compacte'
  if (compact && niveau === 'non_evalue' && !afficherNonEvalue) return null
  const info = infoNiveau(niveau)
  const libelle = compact && !long ? info.court : info.libelle
  return (
    <span className={`sc sc-${taille} sc-${niveau}`}>
      <GlypheScience niveau={niveau} compact={compact} />
      <span className="sc-lib">
        {/* Espace hors du texte masqué : sans elle, certains moteurs collent « Science : » au libellé. */}
        {!sansPrefixe && <span className="sr">Science :</span>} {libelle}
      </span>
    </span>
  )
}
