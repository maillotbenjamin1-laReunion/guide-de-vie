/** « Envoyer un retour » (F4) : nom accessible (DR3), `href` recalculé au toucher, hors ligne sans rechargement (CA-82). */
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Router } from 'wouter'
import { useHashLocation } from 'wouter/use-hash-location'
import { FournisseurNavigation } from '../../ui/Navigation'
import { FournisseurToast } from '../../ui/Toast'
import { LienRetour, MESSAGE_HORS_LIGNE } from './LienRetour'

let onLine = true

beforeEach(() => {
  onLine = true
  vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => onLine)
})
afterEach(() => {
  window.location.hash = ''
})

function monter(hash: string) {
  window.location.hash = hash
  render(
    <Router hook={useHashLocation}>
      <FournisseurToast>
        <FournisseurNavigation>
          <main>
            <LienRetour />
          </main>
        </FournisseurNavigation>
      </FournisseurToast>
    </Router>,
  )
  return screen.getByRole('link', { name: /^Envoyer un retour/ })
}

function basculer(etat: boolean) {
  onLine = etat
  act(() => {
    window.dispatchEvent(new Event(etat ? 'online' : 'offline'))
  })
}

describe('LienRetour', () => {
  it('nom accessible complet, sans aria-label, nouvelle fenêtre sans referrer', () => {
    const lien = monter('#/q/SECRET-123')
    expect(lien).toHaveAccessibleName(/^Envoyer un retour\s+S'ouvre sur GitHub\s*dans une autre fenêtre$/)
    expect(lien).not.toHaveAttribute('aria-label')
    expect(lien).toHaveAttribute('target', '_blank')
    expect(lien).toHaveAttribute('rel', 'noopener noreferrer')
    expect(lien.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
  })

  it('href : écran de la route, aucun id (CA-78)', () => {
    const lien = monter('#/q/SECRET-123/sous/racine')
    const url = new URL(lien.getAttribute('href')!)
    expect(url.searchParams.get('ecran')).toBe('Question')
    expect(url.searchParams.get('title')).toBe('Retour : Question')
    // `dev` en local, 7 caractères du commit en CI (`GITHUB_SHA`, CA-80).
    expect(url.searchParams.get('contexte')).toMatch(/\nVersion : (dev|[0-9a-f]{7})\n/)
    expect(decodeURIComponent(lien.getAttribute('href')!)).not.toMatch(/secret/i)
  })

  it('href recalculé au toucher : largeur du moment (rotation)', () => {
    const lien = monter('#/filvert')
    const avant = window.innerWidth
    try {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: 843.7 })
      // L'action par défaut (ouvrir) n'existe pas dans jsdom : seul le `href` au moment du clic compte.
      fireEvent.click(lien)
      expect(new URL(lien.getAttribute('href')!).searchParams.get('contexte')).toContain('Largeur : 844 px')
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: avant })
    }
  })

  it('hors ligne : 2e ligne et nom changent sans rechargement, toucher → toast, rien ne s’ouvre, focus gardé (CA-82)', () => {
    const lien = monter('#/')
    basculer(false)
    expect(screen.getByText("Pas de connexion pour l'instant")).toBeInTheDocument()
    expect(lien).toHaveAccessibleName("Envoyer un retour Pas de connexion pour l'instant")
    lien.focus()
    const ev = new MouseEvent('click', { bubbles: true, cancelable: true })
    act(() => {
      lien.dispatchEvent(ev)
    })
    expect(ev.defaultPrevented).toBe(true)
    expect(screen.getByRole('status')).toHaveTextContent(MESSAGE_HORS_LIGNE)
    expect(lien).toHaveFocus()
    expect(lien).not.toHaveAttribute('aria-disabled')

    basculer(true)
    expect(lien).toHaveAccessibleName(/S'ouvre sur GitHub\s*dans une autre fenêtre$/)
    // L'appli ne bloque plus l'ouverture (lu après React, puis empêché : jsdom ne navigue pas).
    let bloque: boolean | undefined
    const espion = (e: Event) => {
      bloque = e.defaultPrevented
      e.preventDefault()
    }
    document.addEventListener('click', espion, { once: true })
    act(() => {
      lien.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    })
    expect(bloque).toBe(false)
  })

  it('hors ligne au démarrage', () => {
    onLine = false
    const lien = monter('#/')
    expect(lien).toHaveTextContent("Pas de connexion pour l'instant")
  })
})
