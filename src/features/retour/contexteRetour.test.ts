import { describe, expect, it } from 'vitest'
import sourceRoutes from '../../routes.tsx?raw'
import { cheminAstuce, cheminBrancheFilVert, cheminHistorique, cheminQuestion, cheminReponse, cheminTag } from '../../ui/libelleEcran'
import { contexteTechnique, lienRetour, TYPES_ECRAN, typeEcran, URL_NOUVEAU_RETOUR, type EnvRetour } from './contexteRetour'

const env = (chemin: string, autre: Partial<EnvRetour> = {}): EnvRetour => ({
  chemin,
  largeur: 390,
  sombre: false,
  installee: false,
  version: 'dev',
  ...autre,
})

describe('typeEcran (CA-79, tableau du 4.3)', () => {
  const cas: [string, string][] = [
    ['/', 'Accueil'],
    ['/idees', 'Idées'],
    ['/pas-repondues', 'Pas encore répondues'],
    ['/tags', 'Tags (liste)'],
    ['/tags/tag:sante', 'Un tag'],
    ['/q/abc', 'Question'],
    ['/q/abc/sous/racine', 'Question'],
    ['/q/abc/sous/rep-1', 'Sous-question'],
    ['/q/abc/historique', "Historique d'une question"],
    ['/r/rep-1', 'Réponse'],
    ['/filvert', 'Fil vert'],
    ['/filvert/abc', 'Branche du fil vert'],
    ['/contradictions', 'Contradictions'],
    ['/astuces', 'Astuces'],
    ['/a/ast-1', 'Une astuce'],
    ['/chercher', 'Chercher'],
    ['/sauvegarde', 'Sauvegarde'],
    ['/approfondir', 'Approfondir'],
    ['/nimporte/quoi', 'Autre / je ne sais pas'],
  ]
  it.each(cas)('%s → %s', (chemin, attendu) => {
    expect(typeEcran(chemin)).toBe(attendu)
  })

  it('couvre les 18 libellés de la liste fermée', () => {
    expect(new Set(cas.map(([, t]) => t))).toEqual(new Set(TYPES_ECRAN))
    expect(TYPES_ECRAN).toHaveLength(18)
  })

  it('chaque route de `routes.tsx` a son libellé (une route oubliée ici fait échouer ce test)', () => {
    const chemins = [...sourceRoutes.matchAll(/<Route\s+path="([^"]+)"/g)].map((m) => m[1])
    // Garde-fou : la lecture du source a bien trouvé les routes (sinon le test ne prouverait rien).
    expect(chemins.length).toBeGreaterThanOrEqual(17)
    expect(chemins).toContain('/q/:id/sous/:parent')
    for (const chemin of chemins) {
      const exemple = chemin.replace(/:[A-Za-z]+/g, 'id-exemple')
      expect(typeEcran(exemple), chemin).not.toBe('Autre / je ne sais pas')
    }
  })

  it('routes inconnues ou mal formées : « Autre / je ne sais pas »', () => {
    for (const c of ['', '/q', '/q/', '/q/a/b', '/q/a/sous/', '/r/a/b', '/tags/', '/idees/x', '/constructor', '/__proto__', 'q/abc'])
      expect(typeEcran(c)).toBe('Autre / je ne sais pas')
  })

  it('ids contenant « / », « % », « ? » (encodés) : même libellé', () => {
    for (const id of ['a/b', '50%', 'quoi?', 'x#y', 'racine/rep']) {
      expect(typeEcran(cheminQuestion(id))).toBe('Question')
      expect(typeEcran(cheminQuestion(id, 'racine'))).toBe('Question')
      expect(typeEcran(cheminQuestion(id, `${id}-rep`))).toBe('Sous-question')
      expect(typeEcran(cheminHistorique(id))).toBe("Historique d'une question")
      expect(typeEcran(cheminReponse(id))).toBe('Réponse')
      expect(typeEcran(cheminAstuce(id))).toBe('Une astuce')
      expect(typeEcran(cheminTag(id))).toBe('Un tag')
      expect(typeEcran(cheminBrancheFilVert(id))).toBe('Branche du fil vert')
    }
  })

  it('une réponse dont l’id est « racine » encodé autrement reste une sous-question seulement si ce n’est pas « racine »', () => {
    expect(typeEcran('/q/abc/sous/racinex')).toBe('Sous-question')
    expect(typeEcran('/q/abc/sous/xracine')).toBe('Sous-question')
  })
})

describe('contexteTechnique (CA-80, CA-81)', () => {
  it('format exact', () => {
    expect(contexteTechnique(env('/q/abc', { version: 'a1b2c3d', sombre: true, installee: true }))).toBe(
      'Écran : Question\nVersion : a1b2c3d\nLargeur : 390 px\nThème : sombre\nMode : appli installée',
    )
    expect(contexteTechnique(env('/'))).toBe('Écran : Accueil\nVersion : dev\nLargeur : 390 px\nThème : clair\nMode : navigateur')
  })

  it('largeur arrondie, jamais négative ni NaN', () => {
    expect(contexteTechnique(env('/', { largeur: 389.6 }))).toContain('Largeur : 390 px')
    expect(contexteTechnique(env('/', { largeur: 320.4 }))).toContain('Largeur : 320 px')
    expect(contexteTechnique(env('/', { largeur: Number.NaN }))).toContain('Largeur : 0 px')
    expect(contexteTechnique(env('/', { largeur: -5 }))).toContain('Largeur : 0 px')
  })

  it('version : commit court ou `dev`, sinon « inconnue » (rien d’arbitraire dans l’URL)', () => {
    expect(contexteTechnique(env('/', { version: 'SECRET-123' }))).toContain('Version : inconnue')
  })
})

describe('lienRetour (CA-77, CA-78)', () => {
  it('URL et paramètres exacts', () => {
    const url = new URL(lienRetour(env('/q/abc/sous/rep-1', { version: 'a1b2c3d', sombre: true, installee: true })))
    expect(`${url.origin}${url.pathname}`).toBe(URL_NOUVEAU_RETOUR)
    expect(URL_NOUVEAU_RETOUR).toBe('https://github.com/maillotbenjamin1-laReunion/guide-de-vie-retours/issues/new')
    expect([...url.searchParams.keys()]).toEqual(['template', 'title', 'ecran', 'contexte'])
    expect(url.searchParams.get('template')).toBe('retour.yml')
    expect(url.searchParams.get('title')).toBe('Retour : Sous-question')
    expect(url.searchParams.get('ecran')).toBe('Sous-question')
    expect(url.searchParams.get('contexte')).toBe(
      'Écran : Sous-question\nVersion : a1b2c3d\nLargeur : 390 px\nThème : sombre\nMode : appli installée',
    )
    expect(url.hash).toBe('')
  })

  it('moins de 400 caractères sur toutes les routes', () => {
    for (const c of ['/', '/q/abc/historique', '/pas-repondues', '/nimporte'])
      expect(lienRetour(env(c, { version: 'a1b2c3d', installee: true, largeur: 1920 })).length).toBeLessThan(400)
  })

  it('aucun id ni texte « SECRET » dans l’URL, sous aucune forme (CA-78)', () => {
    const ids = ['SECRET-123', 'SECRET/123', 'SECRET%123', 'SECRET?123', '6f1c2b9e-1d2a-4c3b-9f8e-SECRET123456', 'tag:secret-123']
    const formes = (s: string) => [s, s.toLowerCase(), encodeURIComponent(s), encodeURIComponent(encodeURIComponent(s)), s.replace(/-/g, '+')]
    for (const id of ids) {
      const chemins = [
        cheminQuestion(id),
        cheminQuestion(id, 'racine'),
        cheminQuestion('q', id),
        cheminHistorique(id),
        cheminReponse(id),
        cheminAstuce(id),
        cheminTag(id),
        cheminBrancheFilVert(id),
        `/inconnu/${encodeURIComponent(id)}`,
        `/${id}`,
      ]
      for (const chemin of chemins) {
        const url = lienRetour(env(chemin))
        const lu = decodeURIComponent(url.replace(/\+/g, ' '))
        for (const f of formes(id)) {
          expect(url).not.toContain(f)
          expect(lu).not.toContain(f)
        }
        expect(lu.toLowerCase()).not.toContain('secret')
        // Valeurs uniquement issues des listes fermées.
        const p = new URL(url).searchParams
        expect(TYPES_ECRAN).toContain(p.get('ecran'))
      }
    }
  })
})
