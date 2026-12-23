import { fmtIdee } from '../../domain/dates'
import { questionsPasRepondues } from '../../domain/classement'
import { ideesATrier } from '../../domain/idees'
import { souventUtilises, tagsActifs } from '../../domain/tags'
import { usePrechargement } from '../../ui/chargeur'
import { useDonnees } from '../../ui/Donnees'
import { Ecran } from '../../ui/Ecran'
import { couper, surUneLigne, guillemets, typo } from '../../ui/texte'
import { Icone } from '../../ui/Icone'
import { useNavigation } from '../../ui/Navigation'
import { BandeauContradictions } from '../contradictions/Marques'
import { BandeauMiseAJour } from '../maj/BandeauMiseAJour'
import { BandeauSafari, BandeauSauvegarde } from './Bandeaux'
import { GrandesQuestions, NouvelleGrandeQuestion } from './GrandesQuestions'
import { SansPlace } from './SansPlace'
import { SaisieExpress } from './SaisieExpress'
import { chargeurEcransTags, ouvrirEcranTags } from '../tags/acces'
import { chargeurPasRepondues } from './acces'

export function Accueil() {
  const etat = useDonnees()
  const { aller } = useNavigation()
  const idees = ideesATrier(etat)
  const derniere = idees[0]
  const pasRepondues = questionsPasRepondues(etat).length
  const nbTags = tagsActifs(etat).length
  usePrechargement(chargeurEcransTags, nbTags > 0)
  usePrechargement(chargeurPasRepondues, pasRepondues > 0)

  return (
    <Ecran
      titre="Guide de vie"
      pied={<NouvelleGrandeQuestion />}
      droite={
        <button type="button" className="btn-icone" aria-label="Sauvegarde et réglages" onClick={() => aller('/sauvegarde')}>
          <Icone nom="sauvegarde" />
        </button>
      }
    >
      {/* Ordre des bandeaux (Design D4) : Safari > Mise à jour > Contradictions > Sauvegarde. */}
      <BandeauSafari />
      <BandeauMiseAJour />
      <BandeauContradictions />
      <BandeauSauvegarde />
      <SaisieExpress />
      {/* Carte « Idées à trier » : aussi « Pas encore répondues (N) » et « Tags (N) », absentes à 0 (CA-59, CA-68, DT3, décision I1). */}
      <ul className="carte liste">
        <li>
          <button type="button" className="ligne-lien" onClick={() => aller('/idees')}>
            <span className="corps">
              <span className="lq">Idées à trier ({idees.length})</span>
              {derniere ? (
                <span className="petit doux idees-apercu">
                  {guillemets(couper(surUneLigne(derniere.texte), 60))} · {fmtIdee(derniere.creeLe)}
                </span>
              ) : (
                <span className="petit doux">Rien à trier</span>
              )}
            </span>
            <Icone nom="droite" />
          </button>
        </li>
        {pasRepondues > 0 && (
          <li>
            <button type="button" className="ligne-lien" onClick={() => aller('/pas-repondues')}>
              <span className="corps">
                <span className="lq">Pas encore répondues ({pasRepondues})</span>
                <span className="petit doux">
                  <span className="pt-vide" aria-hidden="true" />
                  Sans aucune réponse écrite
                </span>
              </span>
              <Icone nom="droite" />
            </button>
          </li>
        )}
        {nbTags > 0 && (
          <li>
            {/* Nom accessible « Tags (N) », la 2e ligne en description (DT3). */}
            <button
              type="button"
              className="ligne-lien"
              aria-labelledby="accueil-tags"
              aria-describedby="accueil-tags-apercu"
              onClick={() => ouvrirEcranTags(aller)}
            >
              <span className="corps">
                <span className="lq" id="accueil-tags">
                  Tags ({nbTags})
                </span>
                <span className="petit doux sur-une-ligne" id="accueil-tags-apercu">
                  {souventUtilises(etat, '', 3)
                    .map((t) => typo(surUneLigne(t.nom)))
                    .join(' · ')}
                </span>
              </span>
              <Icone nom="droite" />
            </button>
          </li>
        )}
      </ul>
      <GrandesQuestions />
      <SansPlace />
    </Ecran>
  )
}
