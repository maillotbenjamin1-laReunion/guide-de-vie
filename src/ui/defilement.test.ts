import { afterEach, describe, expect, it, vi } from 'vitest'
import { defilerALArrivee, defilerVers, prendreDefilement } from './defilement'

afterEach(() => {
  prendreDefilement()
  delete (Element.prototype as Partial<Element>).scrollIntoView
})

describe('défilement à l’arrivée (F5, DP7 ; F6, I7)', () => {
  it('une demande est prise une seule fois', () => {
    expect(prendreDefilement()).toBeNull()
    defilerALArrivee('q1')
    expect(prendreDefilement()).toBe('[data-question="q1"]')
    expect(prendreDefilement()).toBeNull()
  })

  it('défile au plus près jusqu’à la ligne de la question ; absente : rien', () => {
    const appel = vi.fn()
    Element.prototype.scrollIntoView = appel
    const zone = document.createElement('main')
    zone.innerHTML = '<ul><li data-question="a">A</li><li data-question="b&quot;c">B</li></ul>'
    defilerALArrivee('b"c')
    expect(defilerVers(zone, prendreDefilement()!)).toBe(true)
    expect(appel).toHaveBeenCalledWith({ block: 'nearest' })
    expect(appel.mock.contexts[0]).toBe(zone.querySelectorAll('li')[1])
    defilerALArrivee('zzz')
    expect(defilerVers(zone, prendreDefilement()!)).toBe(false)
    expect(appel).toHaveBeenCalledTimes(1)
  })

  it('F6 : vers une paire de l’écran Contradictions (`data-contra`, id a~b)', () => {
    const appel = vi.fn()
    Element.prototype.scrollIntoView = appel
    const zone = document.createElement('main')
    zone.innerHTML = '<ul><li data-contra="a~b">1</li><li data-contra="c~d">2</li><li data-question="c~d">x</li></ul>'
    defilerALArrivee('c~d', 'contra')
    expect(defilerVers(zone, prendreDefilement()!)).toBe(true)
    expect(appel.mock.contexts[0]).toBe(zone.querySelectorAll('li')[1])
  })
})
