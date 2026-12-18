import { describe, expect, it } from 'vitest'
import { construireEtat } from '../domain/etat'
import { fichesSeed } from '../domain/seed'
import { cheminBrancheFilVert, cheminQuestion, cheminReponse, decoderId, libelleEcran } from './libelleEcran'

describe('libelleEcran', () => {
  const etat = construireEtat({
    ...fichesSeed(),
    reponses: [{ id: 'r/1', questionId: 'seed-vie', creeLe: '2026-12-02T00:00:00.000Z', modifieLe: '2026-12-02T00:00:00.000Z' }],
    reponseVersions: [{ id: 'v', reponseId: 'r/1', texte: 'Chimie', pourquoi: '', creeLe: '2026-12-02T00:00:00.000Z' }],
  })
  it('question, réponse, écrans fixes', () => {
    expect(libelleEcran(cheminQuestion('seed-vie'), etat)).toBe("Qu'est-ce que la vie ?")
    expect(libelleEcran(cheminReponse('r/1'), etat)).toBe('Chimie')
    expect(libelleEcran('/q/inconnue', etat)).toBe('Question')
    expect(libelleEcran('/r/inconnue', etat)).toBe('Réponse')
    expect(libelleEcran('/idees', etat)).toBe('Idées à trier')
    expect(libelleEcran('/filvert', etat)).toBe('Fil vert')
    expect(libelleEcran(cheminBrancheFilVert('seed-vie'), etat)).toBe('Fil vert')
  })
  it('ids encodés dans le chemin, « % » isolé toléré', () => {
    expect(cheminReponse('r/1')).toBe('/r/r%2F1')
    expect(cheminBrancheFilVert('q/1')).toBe('/filvert/q%2F1')
    expect(decoderId('r%2F1')).toBe('r/1')
    expect(decoderId('a%b')).toBe('a%b')
  })
})
