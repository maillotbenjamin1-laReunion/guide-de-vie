import { describe, expect, it } from 'vitest'
import { fmtIdee, fmtJour, joursCalendaires } from './dates'

// Dates construites en heure locale : le test ne dépend pas du fuseau de la machine.
const local = (a: number, m: number, j: number, h = 0, min = 0) => new Date(a, m - 1, j, h, min)
const maintenant = local(2026, 12, 16, 10, 30)

describe('joursCalendaires', () => {
  it('compte les jours de calendrier, pas les tranches de 24 h', () => {
    expect(joursCalendaires(local(2026, 12, 16, 0, 1).toISOString(), maintenant)).toBe(0)
    expect(joursCalendaires(local(2026, 12, 15, 23, 59).toISOString(), maintenant)).toBe(1)
    expect(joursCalendaires(local(2026, 12, 9, 12).toISOString(), maintenant)).toBe(7)
  })
})

describe('fmtIdee', () => {
  it("aujourd'hui avec l'heure", () => {
    expect(fmtIdee(local(2026, 12, 16, 9, 5).toISOString(), maintenant)).toBe("aujourd'hui 09:05")
  })

  it("hier avec l'heure", () => {
    expect(fmtIdee(local(2026, 12, 15, 22, 40).toISOString(), maintenant)).toBe('hier 22:40')
  })

  it('date courte au-delà', () => {
    expect(fmtIdee(local(2026, 12, 3, 8).toISOString(), maintenant)).toBe('3 déc.')
  })

  it("année affichée si ce n'est pas l'année en cours", () => {
    expect(fmtIdee(local(2025, 11, 20).toISOString(), maintenant)).toBe('20 nov. 2025')
  })

  it("une date dans le futur (horloge d'un autre appareil) reste « aujourd'hui »", () => {
    expect(fmtIdee(local(2026, 12, 17, 8).toISOString(), maintenant)).toBe("aujourd'hui 08:00")
  })

  it('date invalide → vide', () => {
    expect(fmtIdee('pas une date', maintenant)).toBe('')
  })
})

describe('fmtJour', () => {
  it('jour et mois cette année', () => {
    expect(fmtJour(local(2026, 1, 2).toISOString(), maintenant)).toBe('2 janv.')
  })
})
