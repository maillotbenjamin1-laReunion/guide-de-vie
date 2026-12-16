import { tmpdir } from 'node:os'
import { join } from 'node:path'

const racine = join(tmpdir(), 'gdv-pwa-e2e')
export const DOSSIERS = { racine, v1: join(racine, 'v1'), v2: join(racine, 'v2') }
