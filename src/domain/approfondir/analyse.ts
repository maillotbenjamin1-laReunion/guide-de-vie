/**
 * Lecture tolérante de la réponse collée (SPEC §4 « Parseur tolérant »). Pur, sans réseau : tout se fait sur
 * l'appareil. Le texte collé est HOSTILE par défaut : il n'est jamais interprété (ni HTML, ni Markdown rendu),
 * seulement découpé en lignes de texte brut, et toutes les longueurs sont bornées.
 *
 * 1. Clôtures de bloc de code retirées ; tout ce qui précède la première section reconnue est ignoré.
 * 2. Titre de section : ligne sans puce, sans « | » ni « ? », qui, réduite à ses lettres et chiffres et normalisée
 *    (minuscules, sans accents), fait moins de 30 caractères et commence par precisions (ou « versions plus
 *    précises », F5), question, reponse, objection, contradiction ou science (« ### QUESTIONS », « **Réponses :** », « Autres réponses », « Ce qu'en dit la
 *    science »…). Les `###` peuvent avoir disparu (texte affiché copié à la main).
 * 3. Dans une section, chaque ligne est un élément (puces `-`, `*`, `•`, `1.`, `1)` retirées), champs séparés par
 *    « | ». Si la section a des puces, une ligne sans puce n'est pas un élément (phrase de conclusion de l'IA) ;
 *    si elle n'en a aucune (puces perdues à la copie), chaque ligne en est un.
 * Ce module ne connaît pas l'arbre : `propositions.ts` transforme les éléments en propositions.
 */
import { normaliser } from '../recherche'

export type Section = 'precision' | 'question' | 'reponse' | 'objection' | 'contradiction' | 'science'

/** Longueur maximale du texte collé (au-delà, la fin est ignorée). */
export const COLLE_MAX = 100_000
/** Lignes lues au plus (protège le téléphone d'un collage démesuré). */
export const LIGNES_MAX = 2_000
/** Longueur maximale d'un champ (texte d'une proposition, justification…). */
export const CHAMP_MAX = 1_000
/**
 * Longueur maximale d'une ligne lue (au-delà, la fin est ignorée) : le retrait du gras (`sansMarkdown`) est
 * quadratique sur une ligne pleine de `**` ouverts ; borner chaque ligne garde le pire cas sous ~150 ms pour un
 * collage de `COLLE_MAX` caractères (test de performance dans `analyse.test.ts`).
 */
export const LIGNE_MAX = 4 * CHAMP_MAX

/**
 * Premières lignes des textes copiés (Approfondir, F6 « Chercher avec l'IA ») : un texte qui en contient une a sans
 * doute été recollé à la place de la réponse de l'IA. Ici (et réexportées par `prompt.ts` / `contradictions.ts`) :
 * ce module n'importe ni l'un ni l'autre.
 */
export const PREMIERE_LIGNE_APPROFONDIR = 'Tu m’aides à approfondir ma réflexion personnelle.'
export const PREMIERE_LIGNE_CONTRADICTIONS = 'Tu m’aides à repérer les contradictions de ma réflexion personnelle.'

export interface Element {
  section: Section
  /** Champs séparés par « | », nettoyés (Markdown léger retiré), non vides. */
  champs: string[]
  /** Numéro de la puce (« 2. … ») s'il y en avait une : repli pour le numéro de réponse de la science. */
  numeroPuce?: number
}

export interface Lecture {
  elements: Element[]
  /** Lignes non vides, dans une section, qui ne sont pas des éléments (« 2 lignes non reconnues »). */
  ignorees: number
  /** Sections reconnues, dans l'ordre. */
  sections: Section[]
  /** Le texte contient la première ligne du texte copié : c'est sans doute lui qui a été recollé. */
  ressembleAuPrompt: boolean
}

/** Clé de comparaison : minuscules, sans accents, lettres et chiffres seulement (doublons, titres, repli). */
export function cle(s: string): string {
  return normaliser(s)
    .replace(/[^\p{L}\p{N}°]+/gu, ' ')
    .trim()
}

/** Coupe un champ trop long (« … »). */
export const borner = (s: string, max = CHAMP_MAX): string => (s.length > max ? s.slice(0, max - 1).trimEnd() + '…' : s)

/** Caractères invisibles ou de contrôle retirés (sauf tabulation), espaces insécables et tabulations → espace. */
function nettoyerLigne(l: string): string {
  return l
    .replace(/[​-‍⁠﻿­]/g, '')
    // eslint-disable-next-line no-control-regex -- retirer les caractères de contrôle est le but
    .replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, '')
    .replace(/[   \t]/g, ' ')
    .trim()
}

const CLOTURE = /^(```|~~~)/
const SEPARATEUR = /^([-*_=]\s*){3,}$/
const PUCE = /^(?:[-•‣◦▪▫●○·+–—]\s*(?=\S)|\*\s+|(\d{1,3})[.)]\s+|\((\d{1,3})\)\s+)/

/**
 * F5 : « PRÉCISIONS » / « Versions plus précises » (avec ou sans accents, `###`, gras, deux-points). Un titre qui
 * commence par « question » (« Questions précises ») reste QUESTIONS : le texte copié n'emploie jamais ce titre-là.
 */
const MOTS_SECTION: readonly [RegExp, Section][] = [
  [/^(?:precisions?|versions? plus precises?)\b/, 'precision'],
  [/^(?:autres? )?questions?\b/, 'question'],
  [/^(?:autres? )?reponses?\b/, 'reponse'],
  [/^objections?\b/, 'objection'],
  [/^contradictions?\b/, 'contradiction'],
  [/^(?:ce qu ?en dit la |avis de la )?science\b/, 'science'],
]

/** Section dont `ligne` est le titre, sinon `null`. */
export function titreSection(ligne: string): Section | null {
  if (PUCE.test(ligne)) return null
  if (/[|?]/.test(ligne)) return null
  const n = cle(ligne)
  if (!n || n.length >= 30) return null
  for (const [motif, s] of MOTS_SECTION) if (motif.test(n)) return s
  return null
}

/** Markdown léger retiré : gras/italique, code en ligne, citation. Le reste est gardé tel quel (texte brut). */
/**
 * Gras / italique Markdown retirés seulement quand ils encadrent : tout le texte (`**…**`, `__…__`, `*…*`, `_…_`), ou
 * un passage délimité par des espaces ou de la ponctuation (`le **libre arbitre** existe`). Jamais à l'intérieur
 * d'un mot (`a**b**c`), et jamais autour d'un identifiant (`__init__`, `_x_`, `window.__x`) : un texte collé peut
 * parler de code.
 */
function sansMarkdown(s: string): string {
  let t = s.replace(/^>+\s*/, '').replace(/`+/g, '').trim()
  // Passages en gras au milieu du texte, entre deux frontières (pas de lettre, chiffre, _ ou * collés à l'extérieur).
  t = t.replace(/(^|[^\p{L}\p{N}_*])\*\*(?=\S)(.+?)(?<=\S)\*\*(?![\p{L}\p{N}_*])/gu, '$1$2')
  for (let i = 0; i < 2; i++) {
    const m = /^(\*\*|__|\*|_)(?=\S)(.+?)(?<=\S)\1$/su.exec(t)
    if (!m) break
    const souligne = m[1].startsWith('_')
    if (souligne && /^[\p{L}\p{N}_.]+$/u.test(m[2])) break // identifiant : `__init__`
    t = m[2].trim()
  }
  return t
}

/** Guillemets qui entourent tout le texte retirés (« … », "…", “…”). */
export function sansGuillemets(s: string): string {
  const m = /^[«"“”„']\s*([\s\S]*?)\s*[»"”“']$/.exec(s)
  return m && m[1] ? m[1] : s
}

/** Phrases de politesse de l'IA après la dernière section (texte copié à la main, sans puces). */
const CONCLUSION =
  /^(j ?espere|n ?hesite|bonne reflexion|si tu (veux|souhaites)|dis moi|souhaites tu|veux tu|voici|tu peux aussi|je peux)/

export function lire(texteBrut: string): Lecture {
  const texte = texteBrut.slice(0, COLLE_MAX)
  const lignes = texte.replace(/\r\n?/g, '\n').split('\n').slice(0, LIGNES_MAX).map(nettoyerLigne)
  const debut = cle(texte.slice(0, 2_000))
  const ressembleAuPrompt = [PREMIERE_LIGNE_APPROFONDIR, PREMIERE_LIGNE_CONTRADICTIONS].some((l) => debut.includes(cle(l)))

  interface Brut {
    texte: string
    puce: boolean
    numeroPuce?: number
  }
  const blocs: { section: Section; lignes: Brut[] }[] = []
  /** Bloc de code ouvert avant la première section : sa clôture termine la réponse (la suite est du bavardage). */
  let blocAvant = false
  for (const l of lignes) {
    if (CLOTURE.test(l)) {
      if (!blocs.length) blocAvant = !blocAvant
      else if (blocAvant) break
      continue
    }
    if (!l || SEPARATEUR.test(l)) continue
    const s = titreSection(l)
    if (s) {
      blocs.push({ section: s, lignes: [] })
      continue
    }
    const bloc = blocs[blocs.length - 1]
    if (!bloc) continue // avant la première section : ignoré (« Voici mes propositions »…)
    const m = PUCE.exec(l)
    const n = m?.[1] ?? m?.[2]
    const texte = (m ? l.slice(m[0].length) : l).slice(0, LIGNE_MAX)
    bloc.lignes.push({ texte, puce: !!m, ...(n ? { numeroPuce: Number(n) } : {}) })
  }

  const elements: Element[] = []
  let ignorees = 0
  for (const b of blocs) {
    const avecPuces = b.lignes.some((l) => l.puce)
    for (const l of b.lignes) {
      const propre = sansMarkdown(l.texte)
      if ((avecPuces && !l.puce) || (!avecPuces && CONCLUSION.test(cle(propre)))) {
        ignorees++
        continue
      }
      const champs = propre
        .split(/[|｜]/)
        .map((c) => sansMarkdown(borner(c)))
        .filter(Boolean)
      if (!champs.length) {
        ignorees++
        continue
      }
      elements.push({ section: b.section, champs, ...(l.numeroPuce !== undefined ? { numeroPuce: l.numeroPuce } : {}) })
    }
  }
  return { elements, ignorees, sections: blocs.map((b) => b.section), ressembleAuPrompt }
}

/* ---------- Champs ---------- */

/** Préfixe « Source : », « Sources : », « Justification : », « Niveau : » retiré d'un champ. */
export const sansPrefixe = (s: string, mots: string): string => s.replace(new RegExp(`^(?:${mots})\\s*:\\s*`, 'i'), '').trim()

const RE_SOURCE = /^sources?\s*(?:cit[ée]es?|propos[ée]es?)?\s*:\s*/i
/** Le champ annonce des sources (« Source : », « Sources : », « Source citée : »). */
export const estChampSource = (s: string): boolean => RE_SOURCE.test(s.trim())
/** Champ de sources sans son préfixe. */
export const sansPrefixeSource = (s: string): string => s.trim().replace(RE_SOURCE, '').trim()

/** « aucune », « aucun », « none », « n/a », « - »… : pas de source. */
export const estAucune = (s: string): boolean => /^(aucune?s?|none|n ?a|neant|pas de source|-+|\.+)$/.test(cle(s) || s.trim())

/**
 * F6 : « - aucune » de la consigne des contradictions, et ses variantes (« Aucune contradiction », « Aucune nouvelle
 * contradiction trouvée », « Pas de contradiction », « None ») : ni carte, ni ligne non reconnue.
 */
export const estAucunePaire = (s: string): boolean =>
  estAucune(s) || /^(aucune?|pas de|pas d autres?|none|no)( nouvelles?| autres?| vraies?)? contradictions?( nouvelles?)?( trouvees?)?$/.test(cle(s))

/**
 * Numéro de réponse : `1`, `n°1`, `#1`, `réponse 1`, `R1`, `(1)`, `1.` → 1 ; sinon `null`.
 */
/**
 * « R » : la réponse à approfondir quand elle est écartée (elle n'a pas de numéro ; c'est ce que le prompt demande,
 * voir `numeroCible` dans `prompt.ts`). Tolère `[R]`, `(R)`, `R.`, `R :`.
 */
export function estMarqueCible(s: string): boolean {
  return /^[([]?\s*r\s*[)\]]?\s*[.:]?$/i.test(s.trim())
}

export function lireNumero(s: string): number | null {
  const n = normaliser(s)
    .trim()
    .replace(/^[([]\s*|\s*[)\]]$/g, '')
  const m = /^(?:r(?:eponse)?\s*)?(?:n\s*°\s*|no\.?\s*|#\s*)?(\d{1,3})\s*[.:]?$/.exec(n)
  return m ? Number(m[1]) : null
}

/** Code du fil vert en tête d'élément (`F3`, `[F3]`, `F3 :`, `F 3 -`) : numéro et reste du texte. */
export function lireCode(s: string): { numero: number; reste: string } | null {
  const m = /^[[(«"“]?\s*F\s*(\d{1,4})\b\s*[\])»"”]?\s*[:.\-–—]?\s*([\s\S]*)$/i.exec(s.trim())
  return m ? { numero: Number(m[1]), reste: m[2].trim() } : null
}

/** Code du fil vert n'importe où dans le texte (« ta réponse F3 contredit… »). */
export function codeDansTexte(s: string): number | null {
  const m = /\bF\s?(\d{1,4})\b/.exec(s)
  return m ? Number(m[1]) : null
}

/** Texte entre guillemets dans l'élément (repli des contradictions), sinon `null`. */
export function texteCite(s: string): string | null {
  const m = /[«"“]\s*([^»"”]{3,}?)\s*[»"”]/.exec(s)
  return m ? m[1] : null
}

/** URL `http(s)` trouvée dans un texte (jamais d'autre schéma). */
export function urlDans(s: string): string | null {
  const m = /https?:\/\/[^\s<>"'«»)\]]+/i.exec(s)
  return m ? m[0].replace(/[.,;:]+$/, '') : null
}

/** Ressemblance de deux textes (0 à 1) : part des mots communs, pour le repli des contradictions. */
export function ressemblance(a: string, b: string): number {
  const ma = new Set(cle(a).split(' ').filter((m) => m.length > 2))
  const mb = new Set(cle(b).split(' ').filter((m) => m.length > 2))
  if (!ma.size || !mb.size) return 0
  let communs = 0
  for (const m of ma) if (mb.has(m)) communs++
  return communs / Math.max(ma.size, mb.size)
}
