import { Route, Switch } from 'wouter'
import { Accueil } from './features/accueil/Accueil'
import { Bientot, Introuvable } from './features/bientot/Bientot'
import { Idees } from './features/idees/Idees'
import { Sauvegarde } from './features/sauvegarde/Sauvegarde'

/** Routes (hash). Les écrans des étapes suivantes affichent « Bientôt ». */
export function Routes() {
  return (
    <Switch>
      <Route path="/" component={Accueil} />
      <Route path="/idees" component={Idees} />
      <Route path="/filvert">
        <Bientot
          key="filvert"
          titre="Fil vert"
          texte="Tes réponses n°1, de question en question : ce que tu penses aujourd'hui."
        />
      </Route>
      <Route path="/astuces">
        <Bientot
          key="astuces"
          titre="Astuces"
          texte="Tes astuces (situation, astuce, pourquoi ça marche), accrochées à tes réponses."
        />
      </Route>
      <Route path="/chercher">
        <Bientot
          key="chercher"
          titre="Chercher"
          texte="La recherche dans tes questions, réponses, astuces et idées, même avec des fautes de frappe."
        />
      </Route>
      <Route path="/sauvegarde" component={Sauvegarde} />
      <Route>
        <Introuvable />
      </Route>
    </Switch>
  )
}
