import { tmpdir } from 'node:os'
import { join } from 'node:path'

const racine = join(tmpdir(), 'gdv-pwa-e2e')
export const DOSSIERS = { racine, v1: join(racine, 'v1'), v2: join(racine, 'v2'), ancienne: join(racine, 'ancienne') }

/**
 * Dernier commit dont la base est au schéma v1 (Dexie `version(1)`, export format 1) : la version en ligne avant la
 * fonctionnalité 3. Sert à l'e2e de mise à jour AVEC DONNÉES (`migration.spec.ts`). À ne changer que pour viser une
 * autre version en ligne lors d'un futur changement de schéma.
 */
export const COMMIT_SCHEMA_V1 = '16694fde42f169d506d20da28c6e10d4215a4e08'
