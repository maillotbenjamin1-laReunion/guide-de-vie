/**
 * Contenu d'une ligne de résultat de recherche (onglet Chercher et sélecteurs) : même présentation partout
 * (maquette `resultatsRecherche` / `listeChoix`). Textes sur une ligne, mots trouvés surlignés.
 */
import { etatReponse } from '../domain/classement'
import type { Etat } from '../domain/etat'
import { reponsesFilVert } from '../domain/filVert'
import { contientTerme, extrait, rangsDe } from '../domain/recherche'
import { versionCourante } from '../domain/reponses'
import { compteurs, tagsDeCle, tagsDeLaQuestion } from '../domain/tags'
import { EtatQuestion } from './EtatQuestion'
import { Pastille } from './LigneN1'
import { Surligne } from './Surligne'
import { couper, INSECABLE, surUneLigne } from './texte'

/**
 * Astuce : situation (600), « → astuce », extrait du « pourquoi ça marche » s'il contient un mot trouvé absent des
 * deux premiers, puis les déclencheurs trouvés en étiquettes (schémas §8c « déclencheur : [trancher] »).
 */
export function CorpsAstuce({ etat, id, termes }: { etat: Etat; id: string; termes: readonly string[] }) {
  const a = etat.astuces.get(id)
  if (!a) return null
  const situation = surUneLigne(a.situation)
  const astuce = couper(surUneLigne(a.astuce), 160)
  const ailleurs = (t: string) => termes.length > 0 && !contientTerme(situation, termes) && !contientTerme(astuce, termes) && contientTerme(t, termes)
  const declencheurs = termes.length > 0 ? a.declencheurs.filter((d) => contientTerme(d, termes)) : []
  return (
    <span className="corps">
      <span className="lq texte-libre">
        <Surligne texte={situation} termes={termes} />
      </span>
      <span className="ast-fleche texte-libre">
        → <Surligne texte={astuce} termes={termes} />
      </span>
      {ailleurs(a.pourquoi) && (
        <span className="petit doux texte-libre">
          Pourquoi : <Surligne texte={extrait(a.pourquoi, termes)} termes={termes} />
        </span>
      )}
      {declencheurs.length > 0 && (
        <span className="petit doux tags-ligne">
          {declencheurs.length > 1 ? 'déclencheurs :' : 'déclencheur :'}{' '}
          {declencheurs.map((d) => (
            <span key={d} className="tag texte-libre">
              <Surligne texte={d} termes={termes} />
            </span>
          ))}
        </span>
      )}
    </span>
  )
}

/**
 * Question : texte (600), puis sa n°1, « ? Je ne sais pas encore » ou « Pas encore répondue » (CA-55), puis les tags
 * trouvés en étiquettes surlignées (CA-66, DT9 : explique pourquoi la question est trouvée).
 * `selecteur` : pas de marque « Pas encore répondue » (DT1 : bruit dans les sélecteurs).
 */
export function CorpsQuestion({
  etat,
  id,
  termes,
  selecteur = false,
}: {
  etat: Etat
  id: string
  termes: readonly string[]
  selecteur?: boolean
}) {
  const q = etat.questions.get(id)
  if (!q) return null
  const vide = selecteur && etatReponse(etat, id) === 'pas_repondue'
  const tags = termes.length > 0 ? tagsDeLaQuestion(etat, id).filter((t) => contientTerme(t.nom, termes)) : []
  return (
    <span className="corps">
      <span className="lq texte-libre">
        <Surligne texte={surUneLigne(q.texte)} termes={termes} />
      </span>
      {!vide && (
        <span className="petit">
          <EtatQuestion etat={etat} questionId={id} />
        </span>
      )}
      {tags.length > 0 && (
        <span className="petit doux tags-ligne">
          {tags.map((t) => (
            <span key={t.id} className="tag texte-libre">
              <span className="sr">Tag :</span>{' '}
              <Surligne texte={t.nom} termes={termes} />
            </span>
          ))}
        </span>
      )}
    </span>
  )
}

/** Tag (CA-66, DT9) : puce avec le nom surligné (« (en double) » s'il a un doublon de nom), puis « N questions ». */
export function CorpsTag({ etat, id, termes }: { etat: Etat; id: string; termes: readonly string[] }) {
  const t = etat.tags.get(id)
  if (!t) return null
  const n = compteurs(etat).get(id) ?? 0
  return (
    <span className="corps">
      <span className="lq">
        <span className="puce-tag">
          <span className="sr">Tag :</span>{' '}
          <Surligne texte={t.nom} termes={termes} />
        </span>
        {tagsDeCle(etat, t.cle).length > 1 && <span className="doux lt-double"> (en double)</span>}
      </span>
      <span className="petit doux">
        {n} question{n > 1 ? 's' : ''}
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
        {vert && <Pastille />}«{INSECABLE}<Surligne texte={texte} termes={termes} />{INSECABLE}»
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
