import { fmtIdee } from '../../domain/dates'
import { ideesATrier } from '../../domain/idees'
import { useDonnees } from '../../ui/Donnees'
import { Ecran } from '../../ui/Ecran'
import { couper, surUneLigne, guillemets } from '../../ui/texte'
import { Icone } from '../../ui/Icone'
import { useNavigation } from '../../ui/Navigation'
import { BandeauContradictions } from '../contradictions/Marques'
import { BandeauMiseAJour } from '../maj/BandeauMiseAJour'
import { BandeauSafari, BandeauSauvegarde } from './Bandeaux'
import { GrandesQuestions } from './GrandesQuestions'
import { SansPlace } from './SansPlace'
import { SaisieExpress } from './SaisieExpress'

export function Accueil() {
  const etat = useDonnees()
  const { aller } = useNavigation()
  const idees = ideesATrier(etat)
  const derniere = idees[0]

  return (
    <Ecran
      titre="Guide de vie"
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
      <div className="carte">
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
      </div>
      <GrandesQuestions />
      <SansPlace />
    </Ecran>
  )
}
