/** Durée d'affichage d'un toast (Design D4) : 4 s, + 60 ms par caractère au-delà de 40, plafond 8 s. */
export function dureeToast(message: string): number {
  return Math.min(8000, 4000 + Math.max(0, message.length - 40) * 60)
}
