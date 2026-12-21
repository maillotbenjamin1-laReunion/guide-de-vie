import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { COMMIT_SCHEMA_V1, DOSSIERS } from './dossiers.ts'

const RACINE = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const vite = join(RACINE, 'node_modules/.bin/vite')

function construire(cwd: string, sortie: string) {
  execFileSync(vite, ['build', '--outDir', sortie, '--emptyOutDir'], {
    cwd,
    env: { ...process.env, BASE_PATH: '/guide-de-vie/' },
    stdio: 'pipe',
  })
}

/**
 * Code d'un ancien commit extrait dans `dossier` (`git archive`). Sur un clone superficiel (CI), le commit est
 * d'abord récupéré seul (`git fetch --depth=1 origin <sha>`).
 */
function extraireCommit(commit: string, dossier: string) {
  const git = (args: string[], options: { input?: Buffer } = {}) => execFileSync('git', args, { cwd: RACINE, stdio: 'pipe', maxBuffer: 1 << 30, ...options })
  try {
    git(['cat-file', '-e', `${commit}^{commit}`])
  } catch {
    git(['fetch', '--depth=1', 'origin', commit])
  }
  mkdirSync(dossier, { recursive: true })
  const archive = git(['archive', '--format=tar', commit])
  execFileSync('tar', ['-x', '-C', dossier], { input: archive, stdio: ['pipe', 'pipe', 'pipe'] })
}

/**
 * v1 = le code actuel ; v2 = une copie dont le titre de l'Accueil change (« Guide de vie v2 ») ;
 * ancienne = la version en ligne avant le schéma v2 de la base (`COMMIT_SCHEMA_V1`), pour la mise à jour avec données.
 */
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

  const ancien = join(DOSSIERS.racine, 'proj-ancien')
  extraireCommit(COMMIT_SCHEMA_V1, ancien)
  if (readFileSync(join(ancien, 'src/db/schema.ts'), 'utf8').includes('version(2)'))
    throw new Error('COMMIT_SCHEMA_V1 ne pointe pas sur une base au schéma v1')
  symlinkSync(join(RACINE, 'node_modules'), join(ancien, 'node_modules'))
  construire(ancien, DOSSIERS.ancienne)
  if (!existsSync(join(DOSSIERS.ancienne, 'sw.js'))) throw new Error('ancienne version sans service worker')
}
