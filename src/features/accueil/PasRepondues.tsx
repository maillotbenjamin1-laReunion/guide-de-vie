import type { ReactNode } from 'react'
import { RACINE, type Question } from '../../db/types'
import { pasReponduesParEndroit } from '../../domain/arbre'
import type { Etat } from '../../domain/etat'
import { texteReponse } from '../../domain/reponses'
import { useDonnees } from '../../ui/Donnees'
import { Ecran } from '../../ui/Ecran'
import { Icone } from '../../ui/Icone'
import { cheminQuestion } from '../../ui/libelleEcran'
import { useNavigation } from '../../ui/Navigation'
import { couperAuMot, guillemets, surUneLigne, typo } from '../../ui/texte'

/** Endroit d'une sous-question (DT4) : « Sous « réponse parente » » puis « dans : question parente ». */
function Endroit({ etat, parent }: { etat: Etat; parent: string }) {
  const qParent = etat.questions.get(etat.reponses.get(parent)?.questionId ?? '')
  return (
    <span className="petit doux texte-libre">
      Sous {guillemets(couperAuMot(surUneLigne(texteReponse(etat, parent)), 80))}
      {qParent && <> dans{' '}: {typo(couperAuMot(surUneLigne(qParent.texte), 80))}</>}
    </span>
  )
}

function Section({ id, titre, nombre, children }: { id: string; titre: string; nombre: number; children: ReactNode }) {
  if (!nombre) return null
  return (
    <section aria-labelledby={id}>
      <h2 id={id} className="section-titre">
        {titre} ({nombre})
      </h2>
      <ul className="carte liste liste-pr">{children}</ul>
    </section>
  )
}

function Ligne({ question, vers, children }: { question: Question; vers: string; children?: ReactNode }) {
  const { aller } = useNavigation()
  return (
    <li className={children ? 'avec-endroit' : undefined}>
      <button type="button" className="ligne-lien" onClick={() => aller(vers)}>
        <span className="corps">
          <span className="lq texte-libre">{typo(question.texte)}</span>
          {children}
        </span>
        <Icone nom="droite" />
      </button>
    </li>
  )
}

/**
 * « Pas encore répondues » (`#/pas-repondues`, CA-59, CA-55/I3, DT4) : toutes les questions sans aucune réponse,
 * par endroit (grandes questions, sous-questions, sans place). La marque « Pas encore répondue » est montrée une
 * fois sous le titre, pas sur chaque ligne ; la 2e ligne d'une sous-question dit où elle est rangée. Une question
 * qui reçoit une réponse sort de la liste sans rechargement (au retour, le focus va sur le titre, Design D5).
 */
export function PasRepondues() {
  const etat = useDonnees()
  const { grandes, sous, sansPlace } = pasReponduesParEndroit(etat)
  const total = grandes.length + sous.length + sansPlace.length

  return (
    <Ecran titre="Pas encore répondues">
      {total ? (
        <>
          <p className="petit doux">
            <span className="pt-vide" aria-hidden="true" />
            {total} question{total > 1 ? 's' : ''} sans aucune réponse
          </p>
          <Section id="t-pr-grandes" titre="Grandes questions" nombre={grandes.length}>
            {grandes.map((q) => (
              <Ligne key={q.id} question={q} vers={cheminQuestion(q.id, RACINE)} />
            ))}
          </Section>
          <Section id="t-pr-sous" titre="Sous-questions" nombre={sous.length}>
            {sous.map(({ question, parent }) => (
              <Ligne key={question.id} question={question} vers={cheminQuestion(question.id, parent)}>
                <Endroit etat={etat} parent={parent} />
              </Ligne>
            ))}
          </Section>
          <Section id="t-pr-sans-place" titre="Sans place" nombre={sansPlace.length}>
            {sansPlace.map((q) => (
              <Ligne key={q.id} question={q} vers={cheminQuestion(q.id)} />
            ))}
          </Section>
        </>
      ) : (
        <p className="note">Toutes tes questions ont au moins une réponse.</p>
      )}
    </Ecran>
  )
}
