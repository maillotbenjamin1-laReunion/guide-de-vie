import { lazy, Suspense } from 'react'
import { Route, Switch } from 'wouter'
import { Accueil } from './features/accueil/Accueil'
import { chargeurPasRepondues } from './features/accueil/acces'
import { Astuce } from './features/astuces/Astuce'
import { Astuces } from './features/astuces/Astuces'
import { Introuvable } from './features/bientot/Bientot'
import { Chercher } from './features/chercher/Chercher'
import { chargeurContradictions } from './features/contradictions/acces'
import { BrancheFilVert, FilVert } from './features/filvert/FilVert'
import { Idees } from './features/idees/Idees'
import { chargeurHistorique } from './features/question/accesHistorique'
import { Question } from './features/question/Question'
import { Reponse } from './features/reponse/Reponse'
import { Sauvegarde } from './features/sauvegarde/Sauvegarde'
import { chargeurEcransTags } from './features/tags/acces'
import { tagActif } from './domain/tags'
import { Chargement } from './ui/Chargement'
import { useDonnees } from './ui/Donnees'
import { EcranParesseux } from './ui/EcranParesseux'
import { decoderId } from './ui/libelleEcran'

/** Approfondir (parseur, cartes) : chargé à la première ouverture, pour garder un démarrage léger (SPEC §6 « Perf mobile »). */
const Approfondir = lazy(() => import('./features/approfondir/Approfondir').then((m) => ({ default: m.Approfondir })))

/** Écrans des tags (F3, T5) : chunk paresseux, avec chargement et erreur de chargement (DT10). */
function RouteTags() {
  return (
    <EcranParesseux chargeur={chargeurEcransTags} titre="Tags">
      {(m) => <m.EcranTags />}
    </EcranParesseux>
  )
}

/** Liste « Pas encore répondues » : chunk paresseux (relecture F3, budget du bundle d'entrée). */
function RoutePasRepondues() {
  return (
    <EcranParesseux chargeur={chargeurPasRepondues} titre="Pas encore répondues">
      {(m) => <m.PasRepondues />}
    </EcranParesseux>
  )
}

/** Historique d'une question : chunk paresseux (F5 P1, budget du bundle d'entrée). */
function RouteHistorique({ id }: { id: string }) {
  return (
    <EcranParesseux chargeur={chargeurHistorique} titre="Historique">
      {(m) => <m.Historique id={id} />}
    </EcranParesseux>
  )
}

/** Écran Contradictions : chunk paresseux (F6 C1, CA-105). */
function RouteContradictions() {
  return (
    <EcranParesseux chargeur={chargeurContradictions} titre="Contradictions">
      {(m) => <m.Contradictions />}
    </EcranParesseux>
  )
}

function RouteVueTag({ id }: { id: string }) {
  const etat = useDonnees()
  return (
    <EcranParesseux chargeur={chargeurEcransTags} titre={tagActif(etat, id)?.nom ?? 'Tag'}>
      {(m) => <m.VueTag id={id} />}
    </EcranParesseux>
  )
}

/** Routes (hash). */
export function Routes() {
  return (
    <Switch>
      <Route path="/" component={Accueil} />
      <Route path="/idees" component={Idees} />
      <Route path="/pas-repondues" component={RoutePasRepondues} />
      <Route path="/tags" component={RouteTags} />
      <Route path="/tags/:id">{(p) => <RouteVueTag key={p.id} id={decoderId(p.id)} />}</Route>
      <Route path="/q/:id/historique">{(p) => <RouteHistorique key={p.id} id={decoderId(p.id)} />}</Route>
      <Route path="/q/:id/sous/:parent">
        {(p) => <Question key={`${p.id}/${p.parent}`} id={decoderId(p.id)} parent={decoderId(p.parent)} />}
      </Route>
      <Route path="/q/:id">{(p) => <Question key={p.id} id={decoderId(p.id)} />}</Route>
      <Route path="/r/:id">{(p) => <Reponse key={p.id} id={decoderId(p.id)} />}</Route>
      <Route path="/filvert" component={FilVert} />
      <Route path="/contradictions" component={RouteContradictions} />
      <Route path="/filvert/:id">{(p) => <BrancheFilVert key={p.id} id={decoderId(p.id)} />}</Route>
      <Route path="/astuces" component={Astuces} />
      <Route path="/a/:id">{(p) => <Astuce key={p.id} id={decoderId(p.id)} />}</Route>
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
