/**
 * Déclaration minimale de `node:module` pour `src/test/setup.ts` (seul fichier qui l'utilise, sous Vitest) : on
 * n'ajoute pas les types Node à toute l'appli (code navigateur).
 */
declare module 'node:module' {
  interface Exiger {
    (id: string): unknown
    resolve(id: string): string
  }
  export function createRequire(url: string): Exiger
}
