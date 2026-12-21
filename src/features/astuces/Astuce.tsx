import { useRef, useState } from 'react'
import { ecrire } from '../../db/ecrire'
import { astuceActive, soutiensDeLAstuce } from '../../domain/astuces'
import { ErreurAction, retirerSoutien, soutenirReponse, supprimerAstuce } from '../../domain/actions'
import { texteReponse } from '../../domain/reponses'
import { useAttendreEtat, useDonnees } from '../../ui/Donnees'
import { Ecran } from '../../ui/Ecran'
import { Feuille } from '../../ui/Feuille'
import { Icone } from '../../ui/Icone'
import { cheminReponse } from '../../ui/libelleEcran'
import { useNavigation } from '../../ui/Navigation'
import { SelecteurReponse } from '../../ui/Selecteur'
import { couper, surUneLigne, guillemets, typo } from '../../ui/texte'
import { useToast } from '../../ui/Toast'
import { useVerrou } from '../../ui/verrou'
import { Introuvable } from '../bientot/Bientot'
import { CorpsLien } from '../contradictions/Marques'
import { CarteScience } from '../science/CarteScience'
import { FormulaireAstuce } from './FormulaireAstuce'
import { MESSAGE_SOUTIEN } from './textes'

type Feuilles = 'modifier' | 'soutenir' | 'supprimer' | null

/**
 * Fiche astuce (`#/a/:id`, schémas §8b, maquette `ECRANS.astuce`) : Situation (titre), Astuce, Pourquoi ça marche,
 * « Le pourquoi, selon la science » (CA-S10, même carte que les réponses), mots-déclencheurs en étiquettes,
 * « Réponses qu'elle soutient (N) » avec « Soutenir une réponse » (CA-47) et « Retirer » par lien, « Modifier » dans
 * l'en-tête, « Supprimer cette astuce… » (suppression logique, confirmée).
 */
export function Astuce({ id }: { id: string }) {
  const etat = useDonnees()
  const nav = useNavigation()
  const toast = useToast()
  const attendre = useAttendreEtat()
  // L'écran reste monté : verrou relâché après l'affichage qui suit le succès (double tap).
  const verrou = useVerrou()
  const [feuille, setFeuille] = useState<Feuilles>(null)
  const [echec, setEchec] = useState<string | undefined>()
  const [echecLien, setEchecLien] = useState<string | undefined>()
  const boutonSoutenir = useRef<HTMLButtonElement>(null)
  const a = astuceActive(etat, id)
  if (!a) return <Introuvable />

  const soutiens = soutiensDeLAstuce(etat, id)
  const nb = soutiens.length
  const fermer = () => {
    setFeuille(null)
    setEchec(undefined)
  }

  async function soutenir(reponseId: string) {
    if (!verrou.prendre()) return
    try {
      const e = soutenirReponse(etat, id, reponseId)
      await ecrire(e)
      await attendre(e)
      fermer()
      verrou.relacherApresAffichage()
      toast(MESSAGE_SOUTIEN)
    } catch (e) {
      verrou.relacher()
      fermer()
      toast(e instanceof ErreurAction ? e.message : 'Pas enregistré. Réessaie.')
    }
  }

  async function retirer(soutienId: string) {
    if (!verrou.prendre()) return
    try {
      const e = retirerSoutien(etat, soutienId)
      await ecrire(e)
      await attendre(e)
      verrou.relacherApresAffichage()
      setEchecLien(undefined)
      // La ligne disparaît : le focus passe sur « Soutenir une réponse ».
      boutonSoutenir.current?.focus()
      toast('Lien « soutient » retiré')
    } catch (e) {
      verrou.relacher()
      setEchecLien(e instanceof ErreurAction ? e.message : 'Pas enregistré. Réessaie.')
    }
  }

  async function supprimer() {
    if (!verrou.prendre()) return
    try {
      // Sans attendre le nouvel état : sinon la fiche afficherait « n'existe plus » avant le retour.
      await ecrire(supprimerAstuce(etat, id))
      fermer()
      verrou.relacherApresAffichage()
      nav.retour()
      toast('Astuce supprimée')
    } catch (e) {
      verrou.relacher()
      setEchec(e instanceof ErreurAction ? e.message : 'Pas enregistré. Réessaie.')
    }
  }

  return (
    <Ecran
      titre={a.situation}
      titreEnPage
      droite={
        <button type="button" className="btn" onClick={() => setFeuille('modifier')}>
          Modifier
        </button>
      }
    >
      <section>
        <p className="section-titre">Situation</p>
        <h1 className="titre-page texte-libre titre-astuce" id="titre-ecran" tabIndex={-1}>
          {typo(a.situation)}
        </h1>
      </section>
      <section className="carte carte-pad" aria-labelledby="t-astuce">
        <h2 id="t-astuce" className="section-titre">
          Astuce
        </h2>
        <p className="texte-section texte-libre texte-astuce">{typo(a.astuce)}</p>
      </section>
      <section aria-labelledby="t-pourquoi-a">
        <h2 id="t-pourquoi-a" className="section-titre">
          Pourquoi ça marche
        </h2>
        <p className="texte-section texte-libre">{a.pourquoi ? a.pourquoi : <span className="doux">Pas encore écrit.</span>}</p>
      </section>
      <CarteScience cible="astuce" cibleId={id} texte={a.pourquoi || a.astuce} titre={a.pourquoi ? 'Le pourquoi, selon la science' : 'L’astuce, selon la science'} />
      <section aria-labelledby="t-declencheurs">
        <h2 id="t-declencheurs" className="section-titre">
          Mots-déclencheurs
        </h2>
        {a.declencheurs.length > 0 ? (
          <ul className="tags texte-section">
            {a.declencheurs.map((d) => (
              <li key={d} className="tag texte-libre">
                {d}
              </li>
            ))}
          </ul>
        ) : (
          <p className="petit doux texte-section">Aucun mot-déclencheur. Ajoute-en avec « Modifier » pour la retrouver plus vite.</p>
        )}
      </section>
      <section className="carte carte-pad" aria-labelledby="t-soutient">
        <h2 id="t-soutient" className="section-titre">
          Réponses qu'elle soutient ({nb})
        </h2>
        {nb > 0 && (
          <ul className="liste liste-contredit">
            {soutiens.map((s) => (
              <li key={s.id}>
                <button type="button" className="ligne-lien" onClick={() => nav.aller(cheminReponse(s.reponseId))}>
                  <CorpsLien etat={etat} reponseId={s.reponseId} />
                  <Icone nom="droite" />
                </button>
                <button
                  type="button"
                  className="btn-texte btn-retirer-contra"
                  aria-label={`Retirer le lien avec « ${couper(surUneLigne(texteReponse(etat, s.reponseId)), 40)} »`}
                  onClick={() => void retirer(s.id)}
                >
                  Retirer le lien
                </button>
              </li>
            ))}
          </ul>
        )}
        {echecLien && (
          <p className="erreur-champ" role="alert">
            {echecLien}
          </p>
        )}
        <button ref={boutonSoutenir} type="button" className="btn-texte" onClick={() => setFeuille('soutenir')}>
          <Icone nom="plus" petite /> Soutenir une réponse
        </button>
      </section>
      <button type="button" className="btn-texte btn-danger" onClick={() => setFeuille('supprimer')}>
        Supprimer cette astuce…
      </button>
      {feuille === 'modifier' && <FormulaireAstuce astuce={a} onFermer={fermer} />}
      {feuille === 'soutenir' && (
        <SelecteurReponse
          titre="Soutenir quelle réponse ?"
          exclure={soutiens.map((s) => s.reponseId)}
          onChoisir={(r) => void soutenir(r)}
          onFermer={fermer}
        />
      )}
      {feuille === 'supprimer' && (
        <Feuille titre="Supprimer cette astuce ?" onFermer={fermer} centre>
          <p>
            {guillemets(couper(surUneLigne(a.situation), 80))} sera masquée. Rien n'est effacé : elle reste dans tes sauvegardes.
            {nb > 0 && ` Elle n'apparaîtra plus sur ${nb > 1 ? `les ${nb} réponses` : 'la réponse'} qu'elle soutient.`}
          </p>
          {echec && (
            <p className="erreur-champ" role="alert">
              {echec}
            </p>
          )}
          <div className="rangee-btn">
            <button type="button" className="btn" data-focus onClick={fermer}>
              Annuler
            </button>
            <button type="button" className="btn btn-principal btn-danger" onClick={() => void supprimer()}>
              Supprimer
            </button>
          </div>
        </Feuille>
      )}
    </Ecran>
  )
}
