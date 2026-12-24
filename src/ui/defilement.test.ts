import { afterEach, describe, expect, it, vi } from 'vitest'
import { defilerALArrivee, defilerVers, prendreDefilement } from './defilement'

afterEach(() => {
  prendreDefilement()
})

describe('défilement à l’arrivée (F5, DP7 ; F6, I7)', () => {
  it('une demande est prise une seule fois', () => {
    expect(prendreDefilement()).toBeNull()
    defilerALArrivee('q1')
    expect(prendreDefilement()).toBe('[data-question="q1"]')
    expect(prendreDefilement()).toBeNull()
  })

  /** Zone simulée : positions fixées, `scrollTop` enregistré (jsdom ne fait pas de mise en page). */
  function zoneAvec(html: string, tops: Record<string, number>, scrollTop = 100) {
    const zone = document.createElement('main')
    zone.innerHTML = html
    document.body.append(zone)
    let st = scrollTop
    Object.defineProperty(zone, 'scrollTop', {
      configurable: true,
      get: () => st,
      set: (v: number) => {
        st = v
      },
    })
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const t = this === zone ? 60 : (tops[this.textContent ?? ''] ?? 0)
      return { top: t, bottom: t, left: 0, right: 0, width: 0, height: 0, x: 0, y: t, toJSON: () => ({}) }
    })
    return zone
  }
  afterEach(() => {
    vi.restoreAllMocks()
    document.body.innerHTML = ''
  })

  it('défile la zone (seule) jusqu’à la ligne, alignée en haut à scroll-margin-top près ; absente : rien', () => {
    const zone = zoneAvec('<ul><li data-question="a">A</li><li data-question="b&quot;c" style="scroll-margin-top: 80px">B</li></ul>', { A: 70, B: 460 })
    defilerALArrivee('b"c')
    expect(defilerVers(zone, prendreDefilement()!)).toBe(true)
    // 100 + (460 − 60) − 80
    expect(zone.scrollTop).toBe(420)
    defilerALArrivee('zzz')
    expect(defilerVers(zone, prendreDefilement()!)).toBe(false)
    expect(zone.scrollTop).toBe(420)
  })

  it('même déjà visible, la ligne est remontée en haut (sans marge : au bord)', () => {
    const zone = zoneAvec('<ul><li data-question="a">A</li></ul>', { A: 200 }, 0)
    defilerALArrivee('a')
    defilerVers(zone, prendreDefilement()!)
    expect(zone.scrollTop).toBe(140)
  })

  it('F6 : vers une paire de l’écran Contradictions (`data-contra`, id a~b)', () => {
    const zone = zoneAvec('<ul><li data-contra="a~b">1</li><li data-contra="c~d">2</li><li data-question="c~d">x</li></ul>', { '1': 60, '2': 300, x: 900 }, 0)
    defilerALArrivee('c~d', 'contra')
    expect(defilerVers(zone, prendreDefilement()!)).toBe(true)
    expect(zone.scrollTop).toBe(240)
  })
})
