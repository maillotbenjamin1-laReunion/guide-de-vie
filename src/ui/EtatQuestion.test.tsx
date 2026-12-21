import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { JSNP } from '../db/types'
import { graphe } from '../test/graphe'
import { EtatQuestion } from './EtatQuestion'
import { CorpsQuestion } from './Resultats'

/**
 * A : n°1 a1 (fil vert) → B sous a2 (hors fil vert, n°1 b1) ; C : aucune réponse ; D : réponse écartée ;
 * E : « ? » devant e1.
 */
const etat = graphe({
  racines: ['A', 'C', 'D', 'E'],
  reponses: { A: ['a1', 'a2'], B: ['b1'], C: [], D: ['d1'], E: ['e1'] },
  sous: { a2: ['B'] },
  classements: { D: { ordre: [JSNP], ecartees: ['d1'] }, E: { ordre: [JSNP, 'e1'] } },
})

function rendu(questionId: string) {
  const { container } = render(
    <p data-testid="etat">
      <EtatQuestion etat={etat} questionId={questionId} />
    </p>,
  )
  return { el: screen.getByTestId('etat'), container }
}

describe('EtatQuestion (CA-55, CA-56, DT1)', () => {
  it('aucune réponse : « Pas encore répondue », cercle vide à trait plein, texte droit', () => {
    const { el, container } = rendu('C')
    expect(el).toHaveTextContent(/^Pas encore répondue$/)
    expect(container.querySelector('.pas-rep')).not.toBeNull()
    expect(container.querySelector('.pt-vide')).toHaveAttribute('aria-hidden', 'true')
    expect(container.querySelector('.pt-vide')).toBeEmptyDOMElement()
    // Distinct de « ? Je ne sais pas encore » : ni cercle pointillé, ni italique (.jsnp), ni vert.
    expect(container.querySelector('.pt-jsnp, .jsnp, .n1, .point')).toBeNull()
  })

  it('réponses toutes écartées : « ? Je ne sais pas encore » (pas « Pas encore répondue »)', () => {
    const { el, container } = rendu('D')
    expect(el).toHaveTextContent(/^\?\s*Je ne sais pas encore$/)
    expect(container.querySelector('.jsnp .pt-jsnp')).toHaveAttribute('aria-hidden', 'true')
    expect(container.querySelector('.pt-vide, .pas-rep')).toBeNull()
  })

  it('« ? » classé devant une réponse : « ? Je ne sais pas encore »', () => {
    expect(rendu('E').el).toHaveTextContent(/^\?\s*Je ne sais pas encore$/)
  })

  it('n°1 dans le fil vert : pastille verte et « Fil vert : » ; hors fil vert : le texte seul', () => {
    const a = rendu('A')
    expect(a.el).toHaveTextContent(/^Fil vert :\s*Réponse a1$/)
    expect(a.container.querySelector('.n1 .point')).not.toBeNull()
    a.container.remove()
    const b = rendu('B')
    expect(b.el).toHaveTextContent(/^Réponse b1$/)
    expect(b.container.querySelector('.n1, .point, .pt-vide, .jsnp')).toBeNull()
  })
})

describe('CorpsQuestion : la marque dans Chercher, pas dans les sélecteurs (DT1)', () => {
  it('Chercher : « Pas encore répondue » ; sélecteur : rien sous le texte ; « Je ne sais pas encore » reste', () => {
    const { container, unmount } = render(<CorpsQuestion etat={etat} id="C" termes={[]} />)
    expect(container).toHaveTextContent(/Question C \?\s*Pas encore répondue/)
    unmount()
    const s = render(<CorpsQuestion etat={etat} id="C" termes={[]} selecteur />)
    expect(s.container).toHaveTextContent(/^Question C \?$/)
    s.unmount()
    const d = render(<CorpsQuestion etat={etat} id="D" termes={[]} selecteur />)
    expect(d.container).toHaveTextContent(/Je ne sais pas encore$/)
  })
})
