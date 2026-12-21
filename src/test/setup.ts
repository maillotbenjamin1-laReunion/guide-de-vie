import 'fake-indexeddb/auto'
import '@testing-library/jest-dom/vitest'
import { createRequire } from 'node:module'
import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'

/**
 * Noms et descriptions accessibles comparés sans tenir compte des espaces insécables de `typo()` (`ui/texte.ts`) :
 * « vie ? » et « vie ? » (espace fine insécable) se lisent pareil (VoiceOver, et Playwright, qui normalise les
 * espaces). Testing Library compare le nom calculé tel quel ; on le normalise ici, pour Testing Library et
 * jest-dom (chacun a sa copie de `dom-accessibility-api`, modules CommonJS aux exports réassignables).
 */
const exiger = createRequire(import.meta.url)
for (const depuis of ['@testing-library/dom', '@testing-library/jest-dom']) {
  const api = createRequire(exiger.resolve(depuis))('dom-accessibility-api') as Record<string, unknown>
  for (const nom of ['computeAccessibleName', 'computeAccessibleDescription']) {
    const original = api[nom] as (...a: unknown[]) => string
    if ((original as { normalise?: boolean }).normalise) continue
    const normalisee = Object.assign((...a: unknown[]) => original(...a).replace(/[  ]/g, ' '), { normalise: true })
    api[nom] = normalisee
  }
}

afterEach(() => {
  cleanup()
  // Brouillon de la saisie express (sessionStorage) : chaque test repart d'un onglet neuf.
  sessionStorage.clear()
})
