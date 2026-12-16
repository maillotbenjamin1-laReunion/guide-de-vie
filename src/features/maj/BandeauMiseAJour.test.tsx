import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { BandeauMiseAJour } from './BandeauMiseAJour'
import { creerMiseAJour } from './etatMaj'

describe('BandeauMiseAJour', () => {
  it('absent tant qu’aucune version n’attend, puis « Mettre à jour »', async () => {
    const recharger = vi.fn()
    const source = creerMiseAJour({ recharger, minuterie: () => 0 })
    const appliquer = vi.fn()
    source.brancher(appliquer)
    render(<BandeauMiseAJour source={source} />)
    expect(screen.queryByRole('button', { name: 'Mettre à jour' })).toBeNull()

    act(() => source.signalerPrete())
    expect(screen.getByRole('status')).toHaveTextContent("Une nouvelle version de l'appli est prête.")
    await userEvent.click(screen.getByRole('button', { name: 'Mettre à jour' }))
    expect(appliquer).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: 'Mise à jour…' })).toBeDisabled()
    act(() => source.signalerNouvelleVersionActive())
    expect(recharger).toHaveBeenCalledTimes(1)
  })
})
