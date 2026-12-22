import { describe, expect, it } from 'vitest'
import { basculer, navInitiale, nomEcran, ongletParDefaut, pileCourante, precedent, remplacerSommet, sommet, suivre } from './navigation'

describe('navInitiale', () => {
  it("à l'Accueil : chaque onglet est à sa racine", () => {
    const n = navInitiale('/')
    expect(n.onglet).toBe('accueil')
    expect(n.piles).toEqual({ accueil: ['/'], filvert: ['/filvert'], astuces: ['/astuces'], chercher: ['/chercher'] })
    expect(n.mouvement).toBe('initial')
  })

  it('rechargement sur un écran profond : la racine de son onglet est dessous', () => {
    const n = navInitiale('/idees')
    expect(n.piles.accueil).toEqual(['/', '/idees'])
    expect(precedent(n)).toBe('/')
  })

  it("onglet par défaut d'après le chemin", () => {
    expect(ongletParDefaut('/filvert/q1')).toBe('filvert')
    expect(ongletParDefaut('/a/x')).toBe('astuces')
    expect(ongletParDefaut('/chercher')).toBe('chercher')
    expect(ongletParDefaut('/pas-repondues')).toBe('accueil')
    expect(ongletParDefaut('/q/1')).toBe('accueil')
  })
})

describe('suivre', () => {
  it("empile un nouvel écran dans l'onglet courant", () => {
    const n = suivre(navInitiale('/'), '/idees')
    expect(n.piles.accueil).toEqual(['/', '/idees'])
    expect(n.mouvement).toBe('avant')
    expect(sommet(n)).toBe('/idees')
  })

  it("dépile en revenant à l'écran précédent", () => {
    const n = suivre(suivre(navInitiale('/'), '/idees'), '/')
    expect(n.piles.accueil).toEqual(['/'])
    expect(n.mouvement).toBe('retour')
  })

  it("ne change rien si l'URL est déjà le sommet", () => {
    const n = navInitiale('/')
    expect(suivre(n, '/')).toBe(n)
  })

  it("une racine d'un autre onglet bascule sur cet onglet", () => {
    const n = suivre(suivre(navInitiale('/'), '/idees'), '/filvert')
    expect(n.onglet).toBe('filvert')
    expect(n.mouvement).toBe('onglet')
    expect(n.piles.accueil).toEqual(['/', '/idees'])
  })
})

describe('basculer', () => {
  it("un autre onglet garde sa pile ; on retrouve celle de l'Accueil en revenant", () => {
    let n = suivre(navInitiale('/'), '/idees')
    n = basculer(n, 'filvert')
    expect(n.onglet).toBe('filvert')
    expect(sommet(n)).toBe('/filvert')
    n = basculer(n, 'accueil')
    expect(sommet(n)).toBe('/idees')
    expect(n.mouvement).toBe('onglet')
  })

  it("toucher l'onglet actif revient à sa racine", () => {
    const n = basculer(suivre(navInitiale('/'), '/idees'), 'accueil')
    expect(n.piles.accueil).toEqual(['/'])
    expect(sommet(n)).toBe('/')
  })
})

describe('nomEcran', () => {
  it('donne le libellé du bouton retour', () => {
    expect(nomEcran('/')).toBe('Accueil')
    expect(nomEcran('/idees')).toBe('Idées à trier')
    expect(nomEcran('/pas-repondues')).toBe('Pas encore répondues')
    expect(nomEcran('/inconnu')).toBe('Retour')
  })
})

describe('remplacerSommet', () => {
  it('remplace l’écran affiché sans allonger la pile (tag fusionné depuis sa vue)', () => {
    const n = remplacerSommet(suivre(suivre(navInitiale('/'), '/tags'), '/tags/a'), '/tags/b')
    expect(pileCourante(n)).toEqual(['/', '/tags', '/tags/b'])
    expect(n.mouvement).toBe('avant')
    expect(suivre(n, '/tags/b')).toBe(n)
  })
  it('sur une racine : comme une navigation normale', () => {
    expect(pileCourante(remplacerSommet(navInitiale('/'), '/tags'))).toEqual(['/', '/tags'])
  })
})
