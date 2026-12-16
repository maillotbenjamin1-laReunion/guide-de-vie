/** Formats de date de l'interface (fuseau local, français). */

const debutDuJour = (d: Date): number => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()

/** Nombre de jours calendaires entre `iso` et `maintenant` (0 = aujourd'hui). */
export function joursCalendaires(iso: string, maintenant: Date = new Date()): number {
  return Math.round((debutDuJour(maintenant) - debutDuJour(new Date(iso))) / 864e5)
}

/** « 12 déc. » cette année, « 12 déc. 2025 » sinon. */
export function fmtJour(iso: string, maintenant: Date = new Date()): string {
  const d = new Date(iso)
  return d.toLocaleDateString(
    'fr-FR',
    d.getFullYear() === maintenant.getFullYear()
      ? { day: 'numeric', month: 'short' }
      : { day: 'numeric', month: 'short', year: 'numeric' },
  )
}

/** Date d'une idée : « aujourd'hui 14:05 », « hier 09:12 », sinon « 12 déc. ». */
export function fmtIdee(iso: string, maintenant: Date = new Date()): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const j = joursCalendaires(iso, maintenant)
  const h = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
  if (j <= 0) return `aujourd'hui ${h}`
  if (j === 1) return `hier ${h}`
  return fmtJour(iso, maintenant)
}

/** « 6 déc. 2026 » (toujours avec l'année). */
export function fmtJourAnnee(iso: string): string {
  return new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })
}

/** « aujourd'hui », « hier », « il y a 9 jours ». */
export function ilYA(iso: string, maintenant: Date = new Date()): string {
  const j = joursCalendaires(iso, maintenant)
  if (j <= 0) return "aujourd'hui"
  if (j === 1) return 'hier'
  return `il y a ${j} jours`
}
