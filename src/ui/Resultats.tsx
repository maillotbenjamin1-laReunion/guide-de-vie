/**
 * Contenu d'une ligne de résultat de recherche (onglet Chercher et sélecteurs) : même présentation partout
 * (maquette `resultatsRecherche` / `listeChoix`). Textes sur une ligne, mots trouvés surlignés.
 */
import type { Etat } from '../domain/etat'
import { reponsesFilVert } from '../domain/questions'
import { contientTerme, extrait, rangsDe } from '../domain/recherche'
import { versionCourante } from '../domain/reponses'
import { LigneN1, Pastille } from './LigneN1'
import { Surligne } from './Surligne'
import { couper, surUneLigne } from './texte'

/** Question : texte (600), puis sa n°1 ou « ? Je ne sais pas encore ». */
export function CorpsQuestion({ etat, id, termes }: { etat: Etat; id: string; termes: readonly string[] }) {
  const q = etat.questions.get(id)
  if (!q) return null
  return (
    <span className="corps">
      <span className="lq texte-libre">
        <Surligne texte={surUneLigne(q.texte)} termes={termes} />
      </span>
      <span className="petit">
        <LigneN1 etat={etat} questionId={id} />
      </span>
    </span>
  )
}

/**
 * Réponse : « texte » (vert avec pastille si dans le fil vert), extrait du « pourquoi » s'il contient un mot
 * trouvé absent du texte, puis « question · n°X » ou « question · écartée ».
 */
export function CorpsReponse({
  etat,
  id,
  termes,
  rang = rangsDe(etat),
}: {
  etat: Etat
  id: string
  termes: readonly string[]
  /** Calcul des rangs partagé entre les lignes d'une même liste. */
  rang?: ReturnType<typeof rangsDe>
}) {
  const r = etat.reponses.get(id)
  const v = versionCourante(etat, id)
  if (!r || !v) return null
  const vert = reponsesFilVert(etat).has(id)
  const texte = surUneLigne(v.texte)
  const pourquoi = termes.length > 0 && !contientTerme(texte, termes) && contientTerme(v.pourquoi, termes)
  const rg = rang(id)
  const question = etat.questions.get(r.questionId)?.texte ?? ''
  return (
    <span className="corps">
      <span className={vert ? 'lq n1 texte-libre' : 'lq texte-libre'}>
        {vert && <Pastille />}« <Surligne texte={texte} termes={termes} /> »
      </span>
      {pourquoi && (
        <span className="petit doux texte-libre">
          Pourquoi : <Surligne texte={extrait(v.pourquoi, termes)} termes={termes} />
        </span>
      )}
      <span className="petit doux texte-libre">
        {couper(surUneLigne(question), 50)} · {rg === 'ecartee' ? 'écartée' : rg ? `n°${rg}` : ''}
      </span>
    </span>
  )
}
