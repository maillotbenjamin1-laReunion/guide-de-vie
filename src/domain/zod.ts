/**
 * Point d'entrée unique de zod dans l'appli : `import { z } from './zod'`, jamais `from 'zod'` directement.
 *
 * `jitless` : zod 4 sonde `new Function("")` à la création du premier schéma objet (puis compile ses
 * analyseurs avec `new Function`), ce qui provoque une violation `script-src` sous notre CSP stricte
 * (pas de `'unsafe-eval'`). La config doit s'appliquer AVANT toute création de schéma : ce module
 * est évalué entièrement avant le corps de ceux qui l'importent, donc c'est garanti tant que
 * tout passe par lui.
 */
import { z } from 'zod'

z.config({ jitless: true })

export { z }
