/**
 * Reprise au démarrage (CA-42) : si une session Approfondir existe quand l'appli démarre (iOS l'a fermée pendant le
 * passage par Safari), l'écran Approfondir s'ouvre à son étape avec « Reprendre / Abandonner ».
 * Ce drapeau dit à l'écran qu'il a été ouvert par la reprise (et non par le bouton « Approfondir »).
 */
export const CHEMIN_APPROFONDIR = '/approfondir'

let aReprendre = false

export const marquerReprise = (): void => {
  aReprendre = true
}
export const lireReprise = (): boolean => aReprendre
export const oublierReprise = (): void => {
  aReprendre = false
}
