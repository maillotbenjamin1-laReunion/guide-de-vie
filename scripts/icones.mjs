/**
 * Génère les icônes PNG de l'appli (écran d'accueil iPhone, Android, manifeste)
 * à partir du dessin de `public/icone.svg`, avec le Chromium de Playwright
 * (aucune dépendance de plus). À relancer seulement si le dessin change :
 *   npm run icones
 */
import { chromium } from '@playwright/test'
import { writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const PUBLIC = fileURLToPath(new URL('../public/', import.meta.url))
const VERT = '#1D7444'

// Le dessin (branches du fil vert) dans un carré de 64, centré sur (32, 32).
const DESSIN =
  '<g fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round"><circle cx="20" cy="16" r="5"/><circle cx="44" cy="32" r="5"/><circle cx="20" cy="48" r="5"/><path d="M20 21v22M20 32h19"/></g>'

/** Fond plein (iOS et les masques Android arrondissent eux-mêmes), dessin réduit d'un facteur `echelle`. */
const plein = (echelle) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="${VERT}"/><g transform="translate(32 32) scale(${echelle}) translate(-32 -32)">${DESSIN}</g></svg>`

/** Coins arrondis, fond transparent autour (icône « any »). */
const arrondi = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="${VERT}"/>${DESSIN}</svg>`

const ICONES = [
  // iOS : 180×180, opaque, sans coins arrondis (sinon coins noirs).
  { fichier: 'apple-touch-icon.png', taille: 180, svg: plein(0.85) },
  { fichier: 'pwa-192x192.png', taille: 192, svg: arrondi },
  { fichier: 'pwa-512x512.png', taille: 512, svg: arrondi },
  // Android « maskable » : tout le dessin dans le cercle de sécurité (80 % central).
  { fichier: 'maskable-512x512.png', taille: 512, svg: plein(0.65) },
  { fichier: 'favicon-32x32.png', taille: 32, svg: arrondi },
]

const navigateur = await chromium.launch()
try {
  for (const { fichier, taille, svg } of ICONES) {
    const page = await navigateur.newPage({ viewport: { width: taille, height: taille }, deviceScaleFactor: 1 })
    await page.setContent(
      `<html><body style="margin:0;background:transparent">${svg.replace('<svg ', `<svg width="${taille}" height="${taille}" `)}</body></html>`,
    )
    const png = await page.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: taille, height: taille } })
    await writeFile(PUBLIC + fichier, png)
    await page.close()
    console.log(`public/${fichier} (${taille}×${taille})`)
  }
} finally {
  await navigateur.close()
}
