import { describe, expect, it } from 'vitest'
import { couperAuMot, FINE, guillemets, INSECABLE, typo } from './texte'

describe('typo (affichage seulement)', () => {
  it('espace fine insécable avant ? ! ; et insécable avant : et dans les guillemets', () => {
    expect(typo("Qu'est-ce que la vie ?")).toBe(`Qu'est-ce que la vie${FINE}?`)
    expect(typo('Oui ! Non ; peut-être : « bof »')).toBe(`Oui${FINE}! Non${FINE}; peut-être${INSECABLE}: «${INSECABLE}bof${INSECABLE}»`)
  })

  it('n’ajoute jamais d’espace et ne touche pas aux liens ni aux autres espaces', () => {
    expect(typo('Vraiment?')).toBe('Vraiment?')
    expect(typo('https://exemple.fr/a?b=1')).toBe('https://exemple.fr/a?b=1')
    expect(typo('un  deux')).toBe('un  deux')
  })

  it('guillemets : texte encadré, insécables des deux côtés', () => {
    expect(guillemets('La vie ?')).toBe(`«${INSECABLE}La vie${FINE}?${INSECABLE}»`)
  })
})

describe('couperAuMot', () => {
  it('texte assez court : inchangé', () => {
    expect(couperAuMot('La vie est belle', 16)).toBe('La vie est belle')
  })

  it('coupe au dernier espace, jamais au milieu d’un mot, n caractères au plus', () => {
    expect(couperAuMot('La vie est vraiment belle', 16)).toBe('La vie est…')
    expect(couperAuMot('La vie est belle encore', 17)).toBe('La vie est belle…')
    const long = `${'mot '.repeat(30)}fin`
    expect(couperAuMot(long, 80).length).toBeLessThanOrEqual(80)
    expect(couperAuMot(long, 80)).toMatch(/ mot…$/)
  })

  it('espace trop tôt (mot très long) : coupe nette', () => {
    expect(couperAuMot('Un anticonstitutionnellement', 16)).toBe('Un anticonstitu…')
  })
})
