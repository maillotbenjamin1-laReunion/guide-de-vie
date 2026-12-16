import { describe, expect, it, vi } from 'vitest'
import { estInstallee, estIOS, estTactile } from '../../ui/plateforme'
import { exporterFichier, lireTexte, telechargerParLien, type OutilsExport } from './fichier'

const outils = (o: Partial<OutilsExport> = {}): OutilsExport & { telecharger: ReturnType<typeof vi.fn> } =>
  ({ preferePartage: true, telecharger: vi.fn(), ...o }) as OutilsExport & { telecharger: ReturnType<typeof vi.fn> }

describe('exporterFichier (CA-6)', () => {
  it('feuille de partage avec le fichier JSON quand elle est disponible (iPhone en HTTPS)', async () => {
    const share = vi.fn(async (_d: ShareData) => {})
    const o = outils({ share, canShare: () => true })
    expect(await exporterFichier('guide-de-vie-2026-12-16.json', '{"a":1}', o)).toBe('partage')
    const f = share.mock.calls[0][0].files![0]
    expect(f.name).toBe('guide-de-vie-2026-12-16.json')
    expect(f.type).toBe('application/json')
    expect(await lireTexte(f)).toBe('{"a":1}')
    expect(o.telecharger).not.toHaveBeenCalled()
  })

  it('appelle share sans attendre (le geste de l’utilisateur doit être encore valide)', () => {
    const share = vi.fn(() => new Promise<void>(() => {}))
    void exporterFichier('f.json', '{}', outils({ share, canShare: () => true }))
    expect(share).toHaveBeenCalledTimes(1)
  })

  it('partage annulé par l’utilisateur : ni erreur, ni téléchargement', async () => {
    const share = vi.fn(async () => {
      throw Object.assign(new Error('annulé'), { name: 'AbortError' })
    })
    const o = outils({ share, canShare: () => true })
    expect(await exporterFichier('f.json', '{}', o)).toBe('annule')
    expect(o.telecharger).not.toHaveBeenCalled()
  })

  it('partage refusé pour une autre raison : repli sur le téléchargement', async () => {
    const share = vi.fn(async () => {
      throw Object.assign(new Error('geste expiré'), { name: 'NotAllowedError' })
    })
    const o = outils({ share, canShare: () => true })
    expect(await exporterFichier('f.json', '{}', o)).toBe('telecharge')
    expect(o.telecharger).toHaveBeenCalledTimes(1)
  })

  it.each<[string, Partial<OutilsExport>]>([
    ['pas de navigator.share (HTTP, Firefox, Linux)', {}],
    ['fichiers non partageables', { share: vi.fn(), canShare: () => false }],
    ['canShare absent', { share: vi.fn() }],
    ['ordinateur (pas tactile)', { share: vi.fn(), canShare: () => true, preferePartage: false }],
  ])('téléchargement si %s', async (_nom, o) => {
    const x = outils(o)
    expect(await exporterFichier('f.json', '{}', x)).toBe('telecharge')
    expect(x.telecharger).toHaveBeenCalledTimes(1)
    expect(x.share ?? vi.fn()).not.toHaveBeenCalled()
  })

  it('telechargerParLien clique sur un lien download puis le retire', () => {
    const creer = vi.fn(() => 'blob:x')
    Object.assign(URL, { createObjectURL: creer, revokeObjectURL: vi.fn() })
    const clic = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      expect(this.download).toBe('guide.json')
      expect(this.getAttribute('href')).toBe('blob:x')
    })
    telechargerParLien(new File(['{}'], 'guide.json'))
    expect(clic).toHaveBeenCalledTimes(1)
    expect(document.querySelector('a[download]')).toBeNull()
  })
})

describe('plateforme', () => {
  const env = (userAgent: string, o: Partial<Parameters<typeof estIOS>[0]> = {}) => ({ userAgent, maxTouchPoints: 0, ...o })
  const media = (requetes: string[]) => (q: string) => ({ matches: requetes.includes(q) })

  it('estIOS : iPhone, iPad (même déguisé en Mac), pas Android ni Linux', () => {
    expect(estIOS(env('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)'))).toBe(true)
    expect(estIOS(env('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', { maxTouchPoints: 5 }))).toBe(true)
    expect(estIOS(env('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)'))).toBe(false)
    expect(estIOS(env('Mozilla/5.0 (Linux; Android 15; Pixel 7)', { maxTouchPoints: 5 }))).toBe(false)
    expect(estIOS(env('Mozilla/5.0 (X11; Linux x86_64)'))).toBe(false)
  })

  it('estInstallee : navigator.standalone (iOS) ou display-mode standalone', () => {
    expect(estInstallee(env('', { standalone: true }))).toBe(true)
    expect(estInstallee(env('', { matchMedia: media(['(display-mode: standalone)']) }))).toBe(true)
    expect(estInstallee(env('', { standalone: false, matchMedia: media([]) }))).toBe(false)
    expect(estInstallee(env(''))).toBe(false)
  })

  it('estTactile : pointeur grossier', () => {
    expect(estTactile(env('', { matchMedia: media(['(pointer: coarse)']) }))).toBe(true)
    expect(estTactile(env('', { matchMedia: media([]) }))).toBe(false)
    expect(estTactile(env(''))).toBe(false)
  })
})
