import 'fake-indexeddb/auto'
import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'

afterEach(() => {
  cleanup()
  // Brouillon de la saisie express (sessionStorage) : chaque test repart d'un onglet neuf.
  sessionStorage.clear()
})
