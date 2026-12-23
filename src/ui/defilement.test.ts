import { afterEach, describe, expect, it, vi } from 'vitest'
import { defilerALArrivee, defilerVersQuestion, prendreDefilement } from './defilement'

afterEach(() => {
  prendreDefilement()
  delete (Element.prototype as Partial<Element>).scrollIntoView
})

describe('défilement à l’arrivée (F5, DP7)', () => {
  it('une demande est prise une seule fois', () => {
    expect(prendreDefilement()).toBeNull()
    defilerALArrivee('q1')
    expect(prendreDefilement()).toBe('q1')
    expect(prendreDefilement()).toBeNull()
  })

  it('défile au plus près jusqu’à la ligne de la question ; absente : rien', () => {
    const appel = vi.fn()
    Element.prototype.scrollIntoView = appel
    const zone = document.createElement('main')
    zone.innerHTML = '<ul><li data-question="a">A</li><li data-question="b&quot;c">B</li></ul>'
    expect(defilerVersQuestion(zone, 'b"c')).toBe(true)
    expect(appel).toHaveBeenCalledWith({ block: 'nearest' })
    expect(appel.mock.contexts[0]).toBe(zone.querySelectorAll('li')[1])
    expect(defilerVersQuestion(zone, 'zzz')).toBe(false)
    expect(appel).toHaveBeenCalledTimes(1)
  })
})
