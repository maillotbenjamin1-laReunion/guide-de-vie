# Guide de vie

PWA personnelle (iPhone d'abord, aussi ordinateur Linux) : arbre Question → Réponses classées → sous-questions, fil vert (les réponses n°1), contradictions, « Ce qu'en dit la science », Approfondir (copier-coller avec une IA gratuite), astuces, recherche, sauvegarde par export/fusion.
Spec, critères, modèle de données, plan et journal : **`SPEC.md`** (à lire avant toute étape). Référence visuelle et fonctionnelle validée : **`maquette/index.html`**.

## Stack
- **Node 24 LTS** via nvm (installé dans `~/.nvm`, sans sudo ; `.nvmrc` = 24). Le Node système (20.20) est en fin de vie et trop vieux pour Vitest 5.
- Vite 8 · TypeScript 7 (`tsc -b`) · React 19 (`@vitejs/plugin-react` 6) · wouter 3 (routage par hash) · oxlint (lint, config du modèle officiel Vite)
- Dexie 4 (IndexedDB) + dexie-react-hooks · MiniSearch 7 · zod 4
- vite-plugin-pwa 2 (Workbox, `registerType: 'prompt'`)
- CSS simple + variables (`src/styles/tokens.css`, reprises de la maquette)
- Vitest 5 + fake-indexeddb + Testing Library · Playwright (`iphone-webkit`, `android-chromium`)
- Hébergement : GitHub Pages (`https://<compte>.github.io/guide-de-vie/`), `base` via `BASE_PATH`

## Commandes (confirmées à l'étape 1)
```bash
# nvm n'est pas chargé automatiquement par ~/.zshrc : dans chaque nouveau terminal
export NVM_DIR="$HOME/.nvm"; . "$NVM_DIR/nvm.sh"; nvm use   # → Node 24 (lit .nvmrc)

npm install                                  # installer
npx playwright install webkit chromium       # navigateurs e2e (une fois ; a suffi sans --with-deps ni sudo)
npm run dev        # vite, host: true → réseau local, port 5173 (strictPort)
npm test           # vitest run (unitaires + composants, jsdom + fake-indexeddb)
npm run lint       # oxlint
npm run typecheck  # tsc -b (app + configs + tests e2e)
npm run test:e2e   # playwright test (iphone-webkit + android-chromium), lance/réutilise le serveur de dev
taskset -c 0-1 npx playwright test --workers=2   # e2e sur CPU bridé (imite le runner GitHub, ~45 min) : à lancer avant de dire « stable »
npx playwright test tests/e2e/perf.spec.ts --project=iphone-webkit   # mesures de perf à 2 000 questions / 6 000 réponses (WebKit), chiffres dans la sortie « [perf] »
npm run test:e2e:pwa # e2e PWA sur le build de production sous /guide-de-vie/ (v1 + v2 construites en tmp ; service worker, hors ligne, manifeste, CSP, mise à jour) : playwright.pwa.config.ts, tests/pwa/
npm run build      # tsc -b + vite build → dist/ (BASE_PATH=/guide-de-vie/ en CI)
npm run preview    # sert le dernier build (dist/) sur le réseau local, port 4173
npm run preview:pages  # build avec BASE_PATH=/guide-de-vie/ puis preview → http://localhost:4173/guide-de-vie/
                       # (comme GitHub Pages ; service worker actif seulement sur localhost, pas sur l'IP en HTTP)
npm run icones     # régénère les PNG de public/ depuis le dessin de l'icône (Chromium de Playwright) ; seulement si le dessin change

# Maquette validée (référence) :
cd maquette && python3 -m http.server 8000 --bind 0.0.0.0   # → http://<ip>:8000
```

## Ouvrir l'appli sur l'iPhone
1. iPhone et PC sur le même Wi-Fi. `npm run dev`.
2. IP du PC : `hostname -I | awk '{print $1}'` → `http://<ip>:5173` dans Safari.
3. Si ça ne charge pas et que `ufw` est actif : `sudo ufw allow 5173/tcp` (8000 pour la maquette).
4. **En HTTP sur l'IP locale, pas de contexte sécurisé** : pas de `crypto.randomUUID`, `navigator.clipboard`, `navigator.share`, `storage.persist`, service worker. Le code a des replis (`nouvelId()`, copie manuelle, téléchargement) ; installation et hors ligne se testent sur l'URL GitHub Pages (à partir de l'étape 3).
5. **Données du serveur de dev jetables.** Vraies données : uniquement dans l'appli installée depuis GitHub Pages (Safari → Partager → Sur l'écran d'accueil). Sur iOS, appli installée et onglet Safari ont des stockages **séparés**.

## PWA (étape 3)
- `vite-plugin-pwa` en `generateSW`, `registerType: 'prompt'`, **désactivé en dev et dans Vitest** (`vite.config.ts`). Le service worker n'est enregistré que dans le build (`import.meta.env.PROD`, `src/main.tsx` → `features/maj/enregistrer.ts`).
- Manifeste **écrit à la main** : `public/manifest.webmanifest` (`manifest: false` dans le plugin), URL relatives → marche sous n'importe quel `base`. Icônes : `apple-touch-icon.png` (180, opaque), `pwa-192x192.png`, `pwa-512x512.png`, `maskable-512x512.png`, `favicon-32x32.png`, `icone.svg`.
- `BASE_PATH` normalisé par `src/config/build.ts` (`guide-de-vie` → `/guide-de-vie/`, refuse `..` et les URL).
- **CSP** en `<meta>` injectée **seulement au build** (le dev de Vite a besoin de scripts en ligne) ; définie dans `src/config/build.ts`. Pas de `<script>`/`style` en ligne, pas de ressource tierce. Option API (étape 16) : ajouter `https://api.anthropic.com` à `connect-src`.
- Mise à jour (CA-53) : `features/maj/etatMaj.ts` (état pur) + `BandeauMiseAJour` sur l'Accueil. **Jamais de rechargement sans le geste « Mettre à jour »** (y compris dans un autre onglet quand la nouvelle version a été activée ailleurs) ; secours : rechargement 4 s après le geste si la nouvelle version ne prend pas la main. Vérification de nouvelle version au retour au premier plan (≤ 1/min) et toutes les heures (`surveillance.ts`).
- Le service worker ne touche jamais IndexedDB ; `cleanupOutdatedCaches` ne supprime que les anciens caches Workbox. Désinstaller le service worker n'efface pas les données ; **supprimer l'icône de l'écran d'accueil, si**.
- Les tests e2e (`npm run test:e2e`) tournent sur le serveur de dev, donc **sans service worker** : installation, hors ligne et mise à jour se vérifient sur un build (`npm run preview:pages`, Playwright sur `http://localhost:4173/guide-de-vie/`).

## Déploiement (GitHub Pages)
- Site : `https://maillotbenjamin1-lareunion.github.io/guide-de-vie/` (le nom d'hôte GitHub est en minuscules ; le chemin `/guide-de-vie/` est sensible à la casse et correspond au nom du dépôt, en minuscules). Dépôt public (Pages gratuit). Branche de déploiement : **`master`**.
- `.github/workflows/ci.yml` : `verif` (lint, typecheck, `npm test`), `e2e` (4 shards `--shard=i/4`, WebKit + Chromium, `fail-fast: false`, traces `playwright-test-results-e2e-<n>`) et `e2e-pwa` (`test:e2e:pwa`, une fois). Cache de `~/.cache/ms-playwright` (clé : version de Playwright). Sur pull request, et appelé par le déploiement ; le déploiement exige que tous les jobs soient verts. Si la suite grossit, passer à 5 ou 6 shards (changer `shard: [...]` et le `/4`).
- `.github/workflows/deploy.yml` : sur push `master` (ou manuel) : CI → `BASE_PATH=/guide-de-vie/ npm run build` → `upload-pages-artifact` (dist/) → `deploy-pages`. Node 24 via `.nvmrc`, `npm ci`. Seul `dist/` est publié.
- `.github/dependabot.yml` : mises à jour mensuelles groupées (npm) et des actions.
- Mettre en ligne une étape validée : `git push` sur `master` (après accord de B) ; l'iPhone affiche ensuite le bandeau « Mettre à jour ».
- **Ne jamais renommer le dépôt ni le compte** : l'origine `https://<compte>.github.io` change et les données IndexedDB de l'iPhone deviennent inaccessibles (exporter d'abord).
- Aucun secret dans le dépôt ni dans les workflows (aucun `secrets.*` utilisé).

## Structure
```
src/db/        schema.ts (schéma complet v1), types.ts, seed.ts (seederSiBesoin : une fois par appareil, `meta.seedFait`),
               etat.ts (useEtat, useSuiviSauvegarde),
               ecrire.ts (seul code qui écrit : ecrire, importerEnFusion, remplacerTout, marquerSauvegarde ;
               chaque écriture incrémente `meta.modifsDepuisSauvegarde`), stockage.ts (storage.persist),
               ouvrir.ts (ouvrirEtPreparer = ouverture + seed ; cause probable d'échec → écran « Impossible d'ouvrir tes données »)
src/config/    build.ts (normaliserBase, CSP : utilisés par vite.config.ts)
src/features/maj/  service worker et bandeau « Mettre à jour »
scripts/       icones.mjs (génération des PNG)
src/navigation.ts  piles d'écrans par onglet (pur, testé) ; ui/Navigation.tsx la relie au hash
src/domain/    logique pure testée : ids, etat, index (index en mémoire mis en cache par Etat), seed (grandes questions
               de départ), classement, questions (grandes questions), reponses (versions), historique (question et
               réponse, reconstruit), actions, sauvegarde, recherche (MiniSearch), arbre (graphe : parents,
               sous-questions, boucles, plus court chemin, sans place, orphelins), filVert (emplacement canonique,
               arbre affiché avec renvois, chemin d'une branche, « N questions plus loin », bilan), contradictions
               (actives, liens d'une réponse, `nouvelles`/`nouvellesApres`, présentation de l'alerte), science
               (`NIVEAUX`, évaluation courante, « à revoir », « Ta vérité », `nouveauxContraires`, `niveauDepuisTexte`,
               `urlVerification`) ; astuces (astuce active, liste triée, `lireDeclencheurs`, liens « soutient » des deux
               côtés : `soutiensDeLAstuce` / `soutiensDeLaReponse`) ; approfondir/ : prompt (contexte, options effectives, prompt à format fixe, URL
               claude.ai/ChatGPT), analyse (lecture tolérante du texte collé), propositions (analyser, doublons,
               empêchements, `ecrituresPropositions`), session (session courante, pure)
src/features/  un dossier par écran ; contradictions/ : Controle.tsx (FournisseurControle + alerte CA-37, monté dans
               App.tsx), ecritureControlee.ts (useEcritureControlee), Contradictions.tsx (écran), Marques.tsx (bandeau, marques) ;
               science/ : CarteScience.tsx (variante détaillée, réutilisable pour les astuces), FeuilleEvaluation.tsx,
               TaVerite.tsx, brouillon.ts (pur), messages.ts (avertissement doux) ;
               approfondir/ : Approfondir.tsx (écran 1/3 → 3/3, chargé à la demande), Etape1/Etape2/Cartes.tsx,
               BoutonApprofondir.tsx, Reprise.tsx (reprise au démarrage), pressePapiers.ts, textes.ts ;
               astuces/ : Astuces.tsx (onglet : liste, filtre, « + Astuce »), Astuce.tsx (fiche `#/a/:id`),
               FormulaireAstuce.tsx (créer, modifier, ranger une idée), textes.ts
src/ui/        composants partagés (IndicateurScience + GlypheScience, Selecteur : SelecteurReponse/SelecteurQuestion/SelecteurAstuce, ChampRecherche, Surligne, Resultats,
               feuilles, alertes…), plateforme.ts (iOS, installée, tactile), session.ts (textes en sessionStorage),
               ariane.ts (fil d'Ariane et endroit courant d'une question, depuis la pile d'écrans)
src/test/      utilitaires de test (graphe.ts : état décrit en quelques lignes ; approfondir.ts : état avec fil vert F1–F3)
src/styles/    tokens.css, base.css
tests/e2e/     Playwright
maquette/      référence validée (ne pas modifier, non déployée)
```

## Conventions
- Identifiants et UI en français, cohérents avec SPEC.md (`Question`, `Reponse`, `ClassementVersion`, `filVert`, `creeLe`…).
- `domain/` : fonctions pures sans React ni Dexie, couvertes par des tests unitaires. Une action utilisateur = `actions.ts` → `Ecritures`, simulées sur l'`Etat` (contradictions) puis écrites par `db/ecrire.ts`. Les composants ne touchent jamais Dexie.
- **Jamais d'écrasement** : `ReponseVersion`, `ClassementVersion`, `EvaluationScience` en ajout seul ; ailleurs suppressions logiques (`supprimeLe`).
- Horloge : toute modification d'une fiche modifiable prend `modifieLe = modifieApres(ancien.modifieLe, maintenant)` (`domain/actions.ts`, max(maintenant, ancien + 1 ms)) ; l'import refuse les dates à plus de 24 h dans le futur. Ids déterministes vérifiés à l'import.
- Ids : `nouvelId()` (jamais `crypto.randomUUID` directement) ; **ids déterministes** pour `Rattachement` (`parent>question`), `Contradiction` (`a~b` triés), `Soutien` (`astuce>reponse`) et les grandes questions de départ (`seed-…`).
- **Seed** (`domain/seed.ts`) : ids, textes, ordre **et dates fixes** (`DATE_SEED`) identiques sur tous les appareils → la fusion de deux appareils neufs n'écrit rien (CA-8) et une modification (renommage, déplacement, suppression) gagne toujours contre la version de départ d'un autre appareil. **Ne jamais modifier** ces fiches après la mise en ligne. Le seed ne compte pas comme modification à sauvegarder.
- Réponses : ajouter une réponse n'écrit pas de classement (elle arrive en dernier) ; avec « C'est ma réponse n°1 », réponse, version et `ClassementVersion` portent la **même date** : c'est ainsi que l'historique reconnaît « réponse ajoutée en n°1 » (une seule entrée, `ajouteeEnN1` dans `domain/reponses.ts`). Versions et classements prennent `modifieApres(précédent.creeLe, maintenant)` pour rester les plus récents.
- Classement (étape 5) : « Réordonner » → `enregistrerClassement` (brouillon normalisé, rien d'écrit si inchangé), « Rétablir » → `retablirReponse` ; toujours un **nouveau** `ClassementVersion` daté `modifieApres(précédent.creeLe, maintenant)`, jamais de modification. Classement courant = le plus récent par (`creeLe`, puis id) : après fusion de deux classements concurrents, tous les appareils retiennent le même. Brouillon de la feuille : `features/classement/brouillon.ts` (pur).
- Historique (`domain/historique.ts`) : reconstruit à chaque affichage depuis les tables en ajout seul ; chaque classement est comparé au classement effectif juste avant (classement précédent + réponses existant à cette date, textes de l'époque). Toute nouvelle sorte d'événement (sous-questions, contradictions, science) s'ajoute ici, pas dans une table « journal ».
- Routes de données : `cheminQuestion(id, parent?)` / `cheminReponse(id)` / `cheminHistorique(questionId)` (`ui/libelleEcran.ts`, ids encodés, `lireChemin` pour les relire) ; le libellé du bouton retour vient de `libelleEcran` (texte de la question ou de la réponse). Une question touchée sous une réponse s'ouvre en `/q/:id/sous/:parent` : `ui/ariane.ts` en déduit, depuis la pile d'écrans, le fil d'Ariane et « ici » (pour « ↔ Aussi sous » et « Retirer d'ici ») ; sans parent (recherche, Accueil, rechargement), le plus court chemin (`cheminLePlusCourt`).
- **Liens refaits** (`domain/liens.ts`) : `Rattachement`, `Contradiction`, `Soutien` refaits après un retrait reprennent la même fiche ; le cycle précédent (`creeLe` + `supprimeLe`) est recopié dans `evenements?: EvenementLien[]` (facultatif, export toujours v1) et l'historique affiche tous les cycles (`evenementsDuLien`). Fusion (`sauvegarde.ts`, `ficheGagnante`) : la plus récente donne l'état, ses `evenements` = union des deux côtés (+ cycle en cours de la perdante, − celui de la gagnante) ; si la locale gagne mais que le fichier apporte des cycles, seuls ses `evenements` sont réécrits. Tout nouveau lien à id déterministe : l'ajouter à `TABLES_LIENS` et utiliser `evenementsApresReprise` à la reprise.
- Sous-questions (étape 7) : rangement = `Rattachement` à id déterministe ; un rangement retiré puis refait reprend la même fiche (sans `supprimeLe`, daté de maintenant). Vue question : pas de « Sous-questions (0) » ; « + Sous-question » directement sur la n°1 seulement (pour les autres, depuis l'écran de la réponse). Fil d'Ariane sans la question courante, masqué s'il ne reste que « Accueil ». Première sous-question d'une réponse : le bouton « + Sous-question » d'origine est remplacé par celui de la liste dépliée ; le focus y est replacé à la fermeture de la feuille (`ajoutSous` dans `Question.tsx`). Toute action qui peut laisser une question sans place (supprimer une question / une réponse, retirer un rangement) renvoie `AvecPlacement` (`ecritures` + `placees`) : les questions qui perdent leur dernier endroit sont placées en bas des grandes questions (haut de branche seulement, `orphelinsAPlacer`) et le message les nomme. « Dans le fil vert » = `domain/filVert.ts` (`questionDansFilVert`, `reponsesFilVert`), jamais « est une grande question ».
- Fil vert (étape 8) : `arbreFilVert(etat)` (mis en cache par `Etat`) développe chaque question **une seule fois**, à son emplacement canonique (`placeFilVert`, parcours en largeur) ; ailleurs un nœud `renvoi` (« ↔ déjà développée sous … », qui entre dans la branche où elle est développée). La profondeur affichée est une affaire d'écran : `NIVEAU_MAX = 2` dans `features/filvert/Arbre.tsx` (grandes questions = niveau 1 ; dans une branche `#/filvert/:id`, la question d'entrée = niveau 0). Arbre en listes imbriquées de boutons natifs (pas de `role="tree"`). Replié/déplié : `features/filvert/replis.ts` (mode par défaut + exceptions, en mémoire et `sessionStorage`, partagé entre le fil vert et ses branches). **Le titre d'une question l'ouvre toujours ; un chevron séparé** (`.fv-chevron`, 44 × 44, `aria-expanded`, « Déplier / Replier « … » ») plie et déplie (décision de B). **Questions encore ouvertes** (n°1 = « ? ») : masquées dans l'arbre, renvois vers elles compris (`estMasqueDansLArbre`, `enfantsAffiches`), non comptées dans « N questions plus loin », listées dans la section repliée « Encore ouvertes (N) » (`questionsOuvertes`, `EncoreOuvertes.tsx`, état en `sessionStorage`) en fin de liste, aussi dans une branche (celles de la branche). Ordre de `FilVert.tsx` : bandeau contradictions, « Ta vérité », Tout déplier/replier, arbre, Encore ouvertes, bilan.
- Recherche (`domain/recherche.ts`) : un seul index MiniSearch partagé (`indexRecherche(etat)`), **incrémental** (compare chaque document à sa dernière version indexée). Normalisation `normaliser` (minuscules, sans accents, œ → oe), préfixe, fautes tolérées selon la longueur (0 jusqu'à 3 lettres, 1 jusqu'à 6, puis 2) + variantes à lettres voisines inversées. Un nouveau type cherchable = un extracteur dans `EXTRACTEURS`. Astuces (étape 12) : situation + astuce en `texte`, « pourquoi ça marche » en `secondaire`, déclencheurs en `motsCles` (même poids que le texte, CA-49) ; groupe « Astuces » en tête ; dès qu'il y a au moins un résultat, les groupes vides sont masqués (Design, phase 2). Surlignage par `segmenter` → `<Surligne>` (jamais d'`innerHTML`). Les sélecteurs (`ui/Selecteur.tsx`) utilisent le même index.
- Fermer une feuille après une écriture qui change ce qu'il y a derrière : `await ecrire(e); await attendreEtat(e); onFermer()` (`useAttendreEtat`, `ui/Donnees.tsx`) — sinon l'ancien état s'affiche un instant (l'état est relu après la transaction).
- Graphe : tout parcours de questions tient un ensemble « déjà vu » (les boucles sont interdites à la création mais possibles après fusion).
- Contradictions (étape 9) : lien `Contradiction` sans sens, id `a~b` trié (`marquerContradiction` / `retirerContradiction`, un lien retiré puis remarqué reprend la même fiche). Active = les deux réponses dans le fil vert (`contradictionsActives`). Réponse modifiée : le lien reste ; écartée / hors fil vert : listé « (hors fil vert) », sans alerte ; supprimée (ou sa question) : rien n'est écrit, le lien est ignoré à l'affichage. **Toute action qui peut rendre une contradiction active passe par `useEcritureControlee()`** (`features/contradictions/ecritureControlee.ts`) au lieu de `ecrire()` : simulation (`appliquer` + `nouvelles`), alerte bloquante si besoin, et une `Issue` (`ecrit` → l'appelant affiche son message ; `garde`/`revoir` → message déjà affiché, et après `revoir` ne pas naviguer ; `annule` → rien n'est écrit). Branché sur Réordonner, Rétablir, Écarter, supprimer une réponse / une question, Ranger aussi sous, Retirer d'ici, mettre dans les grandes questions, Marquer une contradiction, Terminer d'Approfondir (étape 11). Issue supplémentaire `averti` (étape 10) : voir « Science ». Pas d'alerte après une fusion (bandeau seulement).
- Science (étape 10) : `EvaluationScience` en ajout seul ; courante = la plus récente par (`creeLe`, puis id) (`domain/science.ts`). Actions `evaluerScience` (toujours une nouvelle fiche datée `modifieApres(courante.creeLe, maintenant)` ; « Non évalué » = remise à zéro, rien si jamais évaluée) et `marquerSourceVerifiee` (« J'ai vérifié » : copie datée de la courante). Sources : lien `http(s)` seulement (`estUrlWeb` à la saisie, `ErreurSource` avec l'index) **et refiltré au rendu** (`sourcesAffichables`) ; liens `target="_blank" rel="noopener noreferrer"` ; « Vérifier » = Google Scholar (`urlVerification`). Source saisie à la main = `verifiee: true` ; source reprise inchangée garde son état. « À revoir » = évaluation antérieure à la dernière version qui change le **texte** (pas le seul « pourquoi »). Le niveau n'entre jamais dans le classement ni le fil vert (aucun import de `science.ts` dans `classement`/`filVert`). Avertissement doux (CA-S9) : après une évaluation (`messageApresEvaluation`) et dans `useEcritureControlee` (issue `averti` : écrit, message de l'action + avertissement déjà affichés ; traiter comme `ecrit` pour la navigation). Toast : `toast(message, { duree })` pour imposer 8 s. Entrées d'historique `science` (question et réponse). Étapes 11/12 : réutiliser `CarteScience` (prop `titre`), `FeuilleEvaluation`, `niveauDepuisTexte`, `evaluerScience(…, origine)`.
- Approfondir (étape 11) : rien n'est écrit pendant le tri des cartes ; **Terminer** construit toutes les écritures (`ecrituresPropositions`, simulées proposition après proposition, dates +1 ms) et les passe en une fois par `useEcritureControlee` (origine `lien` s'il y a une contradiction acceptée). Session `SessionApprofondir` (id `courante`) enregistrée à chaque changement (`enregistrerSession`/`supprimerSession`, ne comptent pas comme modifications), jamais exportée ni touchée par « Tout remplacer » ; elle garde le texte copié et les références (F1…, numéros) pour relire la réponse avec les mêmes codes ; cible disparue → écran « n'a plus d'objet ». `Rattachement.via` (facultatif, `'approfondir'`) → « via Approfondir » dans l'historique. Texte collé : borné (`COLLE_MAX`, `LIGNES_MAX`, champs), texte brut, liens http(s) seulement, sources IA `verifiee: false`. `FeuilleEvaluation` a un mode `proposition` (n’écrit rien, renvoie le brouillon). Copier = `navigator.clipboard.writeText` dans le geste, repli par champ sélectionné ; ouvrir claude.ai/ChatGPT = navigation (aucun `connect-src`), **sans pré-remplissage** (`URL_CLAUDE` = conversation vide ; `?q=` retiré sur décision de B : le texte resterait dans l'historique de Safari). « Terminer » : une fois l'écriture faite, plus jamais de réécriture, même si la clôture de la session échoue (« Enregistré ; la session n'a pas pu être close »). Texte collé : chaque ligne bornée à `LIGNE_MAX` avant `sansMarkdown` (quadratique), test de perf `analyse.perf.test.ts`. Cartes 3/3 : compteur global « k sur N » ; contradiction « existe déjà » = un seul bouton « Rejeter ». Écran en `lazy` (bundle initial proche des 200 Ko gzip).
- Astuces (étape 12) : `Astuce` modifiable **sans versions** (la SPEC n'en prévoit pas : « Modifier » remplace la fiche, `modifieApres` ; à la fusion la plus récente l'emporte). Actions `creerAstuce`, `modifierAstuce`, `supprimerAstuce` (logique ; ses liens ne sont pas réécrits, ignorés à l'affichage), `rangerIdeeEnAstuce` (idée `rangeeEn: { type: 'astuce' }`), `soutenirReponse` / `retirerSoutien` (`Soutien` à id `astuce>reponse`, un lien retiré puis refait reprend la même fiche). Situation et Astuce obligatoires (`ErreurChampAstuce` avec le champ) ; déclencheurs saisis en texte et lus par `lireDeclencheurs` (virgules, `;`, retours à la ligne ; doublons casse/accents retirés). **Soutenir ne touche ni au classement ni au fil vert** (test dans `astuces.test.ts`) : écriture directe par `ecrire()`, pas par `useEcritureControlee`. Science du « pourquoi » : `CarteScience cible="astuce" titre="Le pourquoi, selon la science"` (pas de « à revoir » pour une astuce : pas de versions), indicateur compact dans la liste. Filtre de l'onglet = même index que Chercher (`types: ['astuce']`), gardé en `sessionStorage` ; liste paginée par 100 (« Afficher plus »).
- Double tap : toute action qui écrit prend un verrou (`useVerrou()`, `ui/verrou.ts`, ou un `useRef` équivalent) et ne le relâche **jamais dans un `finally`**. Sur une feuille qui se ferme après le succès : relâché seulement en cas d'erreur ou d'annulation. Sur un écran qui reste monté : `relacherApresAffichage()` (après le rendu qui suit le succès). Tests : `src/features/doubleTap.test.tsx` (taps simultanés et 2e tap juste après le succès, avant le rendu).
- Feuilles empilées : une `Feuille` ouverte par-dessus une autre (alerte de contradiction) rend celles du dessous `inert` ; l'écran ne redevient actif qu'à la fermeture de la dernière.
- **Typographie** (`ui/texte.ts`) : `typo()` À L'AFFICHAGE seulement (espace fine insécable avant `? ! ;`, insécable avant `:` `»` et après `«` ; jamais dans les données ni dans les `aria-label`), appliquée aux titres, listes, `Surligne`, toasts, titres de feuilles ; `guillemets(t)` pour les « … » générés dans le JSX. Les tests Vitest comparent les noms accessibles sans ces espaces (`src/test/setup.ts`) ; pour un `textContent`, normaliser `\s`. Playwright normalise les **chaînes** (`hasText`, `toContainText`, `getByText`, noms) mais **pas les expressions régulières** ni `allInnerTexts()` / `innerText()` / `textContent()` : écrire `\s` dans les regex (`/Avant\s:\s«\sV3\s»/`) et remplacer `[\u00A0\u202F]` par une espace dans les textes lus (helpers `sp`, `motif` des specs).
- Noms accessibles : un texte `.sr` (position absolue) compte comme un bloc dans le calcul du nom → le navigateur ajoute des espaces autour (« Question , déjà… ») ; pour une ponctuation collée, utiliser `aria-label`.
- L'IA ne modifie jamais le classement ; tout texte collé/importé est du texte brut (pas de `dangerouslySetInnerHTML`).
- Le vert est réservé au fil vert ; l'indicateur science n'utilise jamais le vert ni la couleur seule.
- Changement de schéma après mise en ligne : nouvelle `db.version(n)` + migration + `schemaVersion` d'export + test de fusion.
- **zod** : toujours `import { z } from './zod'` (`src/domain/zod.ts`, qui applique `z.config({ jitless: true })` avant toute création de schéma), jamais `from 'zod'` directement (interdit par oxlint `no-restricted-imports`). Sans ça, zod 4 appelle `new Function` → violation CSP `script-src` à chaque chargement.
- Sauvegarde (`domain/sauvegarde.ts`) : toute nouvelle table ou tout nouveau champ doit être ajouté au schéma zod (sinon il est retiré à l'import) ; migrations d'export dans `MIGRATIONS`. L'export se construit depuis l'`Etat` en mémoire, sans `await` avant `navigator.share` (le geste de l'utilisateur doit rester valide sur iOS).
- Mobile-first : 390 px, cibles ≥ 44 px, champs ≥ 16 px, pas de défilement horizontal, libellés VoiceOver. En-têtes de feuille : `flex-wrap`, `hyphens: manual`, titre en pleine largeur sous 360 px ; bandeaux `.alerte` en `flex-wrap`.
- Perf mesurée (2026-12-21, WebKit Linux, 2 000 questions / 6 000 réponses, `tests/e2e/perf.spec.ts`) : Réordonner → Passer → affichage ≈ 215-240 ms (dont ~60 ms de relecture brute d'IndexedDB : tout l'état est relu après chaque écriture), frappe dans Chercher ≈ 45 ms (pire ≈ 95), Fil vert ≈ 65 ms. Piste si ça se sent sur l'iPhone : appliquer les écritures locales en mémoire (`appliquer`) avant la relecture.
- Sécurité : CSP stricte, aucun script/police/analytics tiers, aucun secret dans le dépôt.
- Commits conventionnels (`feat:`, `fix:`, `test:`, `chore:`…), un commit par étape validée.
