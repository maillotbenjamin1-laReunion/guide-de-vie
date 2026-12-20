import { lazy, Suspense } from 'react'
import { Route, Switch } from 'wouter'
import { Accueil } from './features/accueil/Accueil'
import { Bientot, Introuvable } from './features/bientot/Bientot'
import { Chercher } from './features/chercher/Chercher'
import { Contradictions } from './features/contradictions/Contradictions'
import { BrancheFilVert, FilVert } from './features/filvert/FilVert'
import { Idees } from './features/idees/Idees'
import { Historique } from './features/question/Historique'
import { Question } from './features/question/Question'
import { Reponse } from './features/reponse/Reponse'
import { Sauvegarde } from './features/sauvegarde/Sauvegarde'
import { Chargement } from './ui/Chargement'
import { decoderId } from './ui/libelleEcran'

/** Approfondir (parseur, cartes) : chargé à la première ouverture, pour garder un démarrage léger (SPEC §6 « Perf mobile »). */
const Approfondir = lazy(() => import('./features/approfondir/Approfondir').then((m) => ({ default: m.Approfondir })))

/** Routes (hash). Les écrans des étapes suivantes affichent « Bientôt ». */
export function Routes() {
  return (
    <Switch>
      <Route path="/" component={Accueil} />
      <Route path="/idees" component={Idees} />
      <Route path="/q/:id/historique">{(p) => <Historique key={p.id} id={decoderId(p.id)} />}</Route>
      <Route path="/q/:id/sous/:parent">
        {(p) => <Question key={`${p.id}/${p.parent}`} id={decoderId(p.id)} parent={decoderId(p.parent)} />}
      </Route>
      <Route path="/q/:id">{(p) => <Question key={p.id} id={decoderId(p.id)} />}</Route>
      <Route path="/r/:id">{(p) => <Reponse key={p.id} id={decoderId(p.id)} />}</Route>
      <Route path="/filvert" component={FilVert} />
      <Route path="/contradictions" component={Contradictions} />
      <Route path="/filvert/:id">{(p) => <BrancheFilVert key={p.id} id={decoderId(p.id)} />}</Route>
      <Route path="/astuces">
        <Bientot
          key="astuces"
          titre="Astuces"
          texte="Tes astuces (situation, astuce, pourquoi ça marche), accrochées à tes réponses."
        />
      </Route>
      <Route path="/chercher" component={Chercher} />
      <Route path="/sauvegarde" component={Sauvegarde} />
      <Route path="/approfondir">
        <Suspense fallback={<Chargement />}>
          <Approfondir />
        </Suspense>
      </Route>
      <Route>
        <Introuvable />
      </Route>
    </Switch>
  )
}
