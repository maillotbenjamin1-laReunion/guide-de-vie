import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { DOSSIERS } from './dossiers.ts'

const RACINE = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const vite = join(RACINE, 'node_modules/.bin/vite')

function construire(cwd: string, sortie: string) {
  execFileSync(vite, ['build', '--outDir', sortie, '--emptyOutDir'], {
    cwd,
    env: { ...process.env, BASE_PATH: '/guide-de-vie/' },
    stdio: 'pipe',
  })
}

/** v1 = le code actuel ; v2 = une copie dont le titre de l'Accueil change (« Guide de vie v2 »). */
export default function globalSetup() {
  rmSync(DOSSIERS.racine, { recursive: true, force: true })
  mkdirSync(DOSSIERS.racine, { recursive: true })
  construire(RACINE, DOSSIERS.v1)

  const copie = join(DOSSIERS.racine, 'proj')
  mkdirSync(copie)
  for (const f of ['src', 'public', 'index.html', 'vite.config.ts', 'package.json', 'tsconfig.json', 'tsconfig.app.json', 'tsconfig.node.json'])
    cpSync(join(RACINE, f), join(copie, f), { recursive: true })
  symlinkSync(join(RACINE, 'node_modules'), join(copie, 'node_modules'))
  const accueil = join(copie, 'src/features/accueil/Accueil.tsx')
  const source = readFileSync(accueil, 'utf8')
  if (!source.includes('titre="Guide de vie"')) throw new Error('Accueil.tsx : titre introuvable pour fabriquer la v2')
  writeFileSync(accueil, source.replace('titre="Guide de vie"', 'titre="Guide de vie v2"'))
  construire(copie, DOSSIERS.v2)
  if (!existsSync(join(DOSSIERS.v2, 'sw.js'))) throw new Error('v2 sans service worker')
}
