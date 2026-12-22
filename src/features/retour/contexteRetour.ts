/**
 * « Envoyer un retour » (fonctionnalité 4) : lien vers le formulaire d'issue du dépôt privé, pré-rempli.
 *
 * CONFIDENTIALITÉ (CA-78) : rien de personnel ne sort. Le type d'écran vient du **chemin seul** et appartient
 * à une liste fermée ; ce module ne reçoit jamais l'`Etat`, n'utilise ni `libelleEcran`, ni `document.title`,
 * ni les paramètres de route, ni IndexedDB, ni `sessionStorage`.
 */

export const DEPOT_RETOURS = 'maillotbenjamin1-laReunion/guide-de-vie-retours'
/** Nom du fichier du formulaire dans le dépôt privé (`.github/ISSUE_TEMPLATE/retour.yml`). */
export const TEMPLATE_RETOUR = 'retour.yml'
export const URL_NOUVEAU_RETOUR = `https://github.com/${DEPOT_RETOURS}/issues/new`

/** Libellés du champ « Écran concerné » (SPEC F4 §4.3, mêmes textes que l'ancienne liste du formulaire). */
export const TYPES_ECRAN = [
  'Accueil',
  'Idées',
  'Pas encore répondues',
  'Tags (liste)',
  'Un tag',
  'Question',
  'Sous-question',
  "Historique d'une question",
  'Réponse',
  'Fil vert',
  'Branche du fil vert',
  'Contradictions',
  'Astuces',
  'Une astuce',
  'Chercher',
  'Sauvegarde',
  'Approfondir',
  'Autre / je ne sais pas',
] as const

export type TypeEcran = (typeof TYPES_ECRAN)[number]

const FIXES: Readonly<Record<string, TypeEcran>> = {
  '/': 'Accueil',
  '/idees': 'Idées',
  '/pas-repondues': 'Pas encore répondues',
  '/tags': 'Tags (liste)',
  '/filvert': 'Fil vert',
  '/contradictions': 'Contradictions',
  '/astuces': 'Astuces',
  '/chercher': 'Chercher',
  '/sauvegarde': 'Sauvegarde',
  '/approfondir': 'Approfondir',
}

/** Un segment de chemin (id encodé) : ni vide ni « / ». */
const ID = '[^/]+'
const MOTIFS: readonly [RegExp, TypeEcran][] = [
  [new RegExp(`^/tags/${ID}$`), 'Un tag'],
  [new RegExp(`^/q/${ID}/historique$`), "Historique d'une question"],
  [new RegExp(`^/q/${ID}/sous/racine$`), 'Question'],
  [new RegExp(`^/q/${ID}/sous/${ID}$`), 'Sous-question'],
  [new RegExp(`^/q/${ID}$`), 'Question'],
  [new RegExp(`^/r/${ID}$`), 'Réponse'],
  [new RegExp(`^/filvert/${ID}$`), 'Branche du fil vert'],
  [new RegExp(`^/a/${ID}$`), 'Une astuce'],
]

/** Type d'écran d'après la route (chemin du hash, sans `#`) ; route inconnue : « Autre / je ne sais pas ». */
export function typeEcran(chemin: string): TypeEcran {
  if (Object.hasOwn(FIXES, chemin)) return FIXES[chemin]
  for (const [motif, type] of MOTIFS) if (motif.test(chemin)) return type
  return 'Autre / je ne sais pas'
}

export interface EnvRetour {
  chemin: string
  /** Largeur de la fenêtre en px CSS (arrondie ici). */
  largeur: number
  sombre: boolean
  installee: boolean
  version: string
}

/** Version affichée : 7 caractères hexadécimaux (commit) ou `dev` ; toute autre valeur devient `inconnue`. */
const versionSure = (v: string): string => (/^(?:[0-9a-f]{7}|dev)$/.test(v) ? v : 'inconnue')

/** Texte du champ « Contexte technique » (lignes séparées par `\n`). */
export function contexteTechnique({ chemin, largeur, sombre, installee, version }: EnvRetour): string {
  const l = Number.isFinite(largeur) ? Math.max(0, Math.round(largeur)) : 0
  return [
    `Écran : ${typeEcran(chemin)}`,
    `Version : ${versionSure(version)}`,
    `Largeur : ${l} px`,
    `Thème : ${sombre ? 'sombre' : 'clair'}`,
    `Mode : ${installee ? 'appli installée' : 'navigateur'}`,
  ].join('\n')
}

/** URL du formulaire pré-rempli : seuls `template`, `title`, `ecran` et `contexte`. */
export function lienRetour(env: EnvRetour): string {
  const ecran = typeEcran(env.chemin)
  const params = new URLSearchParams({
    template: TEMPLATE_RETOUR,
    title: `Retour : ${ecran}`,
    ecran,
    contexte: contexteTechnique(env),
  })
  return `${URL_NOUVEAU_RETOUR}?${params.toString()}`
}
