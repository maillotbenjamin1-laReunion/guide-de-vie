import { describe, expect, it, vi } from 'vitest'
import { creerMiseAJour } from './etatMaj'

function preparer() {
  const recharger = vi.fn()
  const minuteries: Array<() => void> = []
  const maj = creerMiseAJour({ recharger, delaiSecours: 4000, minuterie: (f) => minuteries.push(f) })
  const appliquer = vi.fn()
  maj.brancher(appliquer)
  return { maj, recharger, appliquer, minuteries }
}

describe('creerMiseAJour', () => {
  it('rien à faire au départ', () => {
    const { maj, appliquer, recharger } = preparer()
    expect(maj.lire()).toBe('aucune')
    maj.mettreAJour()
    expect(appliquer).not.toHaveBeenCalled()
    expect(recharger).not.toHaveBeenCalled()
  })

  it('nouvelle version prête → bandeau, sans recharger tout seul', () => {
    const { maj, recharger } = preparer()
    const ecouteur = vi.fn()
    maj.abonner(ecouteur)
    maj.signalerPrete()
    expect(maj.lire()).toBe('prete')
    expect(ecouteur).toHaveBeenCalledTimes(1)
    maj.signalerPrete()
    expect(ecouteur).toHaveBeenCalledTimes(1)
    expect(recharger).not.toHaveBeenCalled()
  })

  it('geste « Mettre à jour » → la nouvelle version prend la main, puis rechargement', () => {
    const { maj, appliquer, recharger } = preparer()
    maj.signalerPrete()
    maj.mettreAJour()
    expect(maj.lire()).toBe('en-cours')
    expect(appliquer).toHaveBeenCalledTimes(1)
    expect(recharger).not.toHaveBeenCalled()
    maj.signalerNouvelleVersionActive()
    expect(recharger).toHaveBeenCalledTimes(1)
  })

  it('un double tap ne demande qu’une fois', () => {
    const { maj, appliquer } = preparer()
    maj.signalerPrete()
    maj.mettreAJour()
    maj.mettreAJour()
    expect(appliquer).toHaveBeenCalledTimes(1)
  })

  it('secours : si la nouvelle version ne prend pas la main, on recharge quand même (une seule fois)', () => {
    const { maj, recharger, minuteries } = preparer()
    maj.signalerPrete()
    maj.mettreAJour()
    expect(minuteries).toHaveLength(1)
    minuteries[0]()
    expect(recharger).toHaveBeenCalledTimes(1)
    maj.signalerNouvelleVersionActive()
    expect(recharger).toHaveBeenCalledTimes(1)
  })

  it('secours même si l’appel au service worker échoue', () => {
    const { maj, recharger, minuteries } = preparer()
    maj.brancher(() => {
      throw new Error('plus de service worker en attente')
    })
    maj.signalerPrete()
    expect(() => maj.mettreAJour()).toThrow()
    minuteries[0]()
    expect(recharger).toHaveBeenCalledTimes(1)
  })

  it('version activée par un autre onglet : pas de rechargement forcé ici, le bandeau reste', () => {
    const { maj, recharger, appliquer } = preparer()
    maj.signalerPrete()
    maj.signalerNouvelleVersionActive()
    expect(recharger).not.toHaveBeenCalled()
    expect(maj.lire()).toBe('prete')
    // Le geste recharge directement (plus rien à activer).
    maj.mettreAJour()
    expect(appliquer).not.toHaveBeenCalled()
    expect(recharger).toHaveBeenCalledTimes(1)
  })

  it('se désabonner', () => {
    const { maj } = preparer()
    const ecouteur = vi.fn()
    const fin = maj.abonner(ecouteur)
    fin()
    maj.signalerPrete()
    expect(ecouteur).not.toHaveBeenCalled()
  })
})
