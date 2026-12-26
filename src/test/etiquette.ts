import { expect } from 'vitest'
import type { TypeProposition } from '../db/types'

/**
 * Étiquette de type d'une carte d'Approfondir 3/3 (retour #5, CA-115) : libellé exact dans `.prop-type`, premier texte
 * de la carte (lu avant le contenu par VoiceOver), et classe `prop-<type>` qui porte la couleur.
 */
export function attendreEtiquette(carte: HTMLElement, libelle: string, type: TypeProposition): void {
  expect(carte.tagName).toBe('LI')
  expect(carte).toHaveClass('prop', `prop-${type}`)
  const etiquette = carte.querySelector('.prop-type')
  expect(etiquette?.textContent).toBe(libelle)
  expect(carte.querySelector('.prop-entete')).toBe(carte.firstElementChild)
  expect(carte.textContent?.startsWith(libelle)).toBe(true)
}
