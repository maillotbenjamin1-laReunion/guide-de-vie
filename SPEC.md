# Guide de vie — SPEC

> **Révision 2 (2026-12-16, architecte).** Les sections 1 à 7 sont **réécrites** pour suivre le concept validé par B avec la maquette (`maquette/index.html`, « c'est bien ») et les décisions du Journal des 15 et 16/12. **Ce qui est retiré** de la version du 15/12 : l'entité `Theorie` et son statut (J'y adhère / Je doute / Abandonnée), les liens à 4 types (soutient, contredit en partie, précise, lié à), le fil vert par composantes connexes, les instantanés quotidiens du fil vert, le rappel à l'ouverture dans le MVP, la racine « Le monde et la vie ». **Ce qui reste** : PWA, stack, synchro par export/fusion, GitHub Pages, sauvegarde à 7 jours, recherche tolérante, saisie express.
> **Références** : `maquette/index.html` = référence fonctionnelle et visuelle (jetons de couleur, écrans, comportements). `docs/schemas.md` = descriptions d'écrans ; ses « Points à trancher » sont tranchés par la maquette (4 onglets, « Je ne sais pas encore » classable, zone « Écartées », objection → sous-question, fil vert décoché par défaut). Fil vert : **2 niveaux** (et non 3 comme dans les schémas).

## 1. Résumé fonctionnel

Un guide de vie personnel, pour une seule personne (B), utilisé surtout sur iPhone (appli installée sur l'écran d'accueil) et parfois sur un ordinateur Linux.
**Le cœur est un arbre de réflexion** : une **Question** reçoit plusieurs **Réponses**, **classées par ordre de conviction** (la ligne « Je ne sais pas encore » se classe comme une réponse) ; chaque réponse peut ouvrir des **sous-questions**, et ainsi de suite. Une même question peut être rangée à plusieurs endroits (elle sert de **pont** entre deux branches). Rien n'est jamais écrasé : classements et textes sont **historisés et datés**.
Le **fil vert** = les réponses n°1, de question en question depuis les grandes questions : « ce que je pense aujourd'hui ». L'appli **avertit** quand deux réponses du fil vert sont marquées comme se **contredisant**.
**Approfondir** : l'appli prépare un texte à copier dans une IA gratuite (claude.ai, ChatGPT), puis analyse la réponse recollée en **propositions** que B accepte ou rejette une par une (questions, réponses, objections, contradictions, avis de la science).
**Ce qu'en dit la science** (fonctionnalité 2) : un indicateur par réponse (et par astuce), distinct de la conviction.
Autour : **Astuces** (Situation → Astuce → Pourquoi ça marche) qui **soutiennent** des réponses, **saisie express** (dictée iOS), **recherche** tolérante aux fautes, **sauvegarde par export** dès le départ.

### Ce que l'appli n'est pas
- Pas un éditeur de notes : texte brut, champs structurés.
- La valeur est dans la **structure** (arbre, classement, versions) et dans ce qu'elle **fait remonter** (fil vert, contradictions, science, historique, recherche). Chaque étape du plan sert l'un de ces points.
- L'IA ne décide jamais : elle propose, B trie. **L'IA ne change jamais le classement**, donc jamais le fil vert.

## 2. Critères d'acceptation

Viewport de référence : iPhone (390×844, Safari et PWA installée, moteur WebKit). Ils doivent aussi passer sur un écran d'ordinateur. Les critères de la science sont dans la section « Fonctionnalité 2 » (CA-S1 à CA-S10).

### Saisie express et idées à trier
- CA-1 Étant donné l'Accueil, quand je tape (ou dicte) un texte et touche « Ajouter » (ou Entrée), alors l'idée est enregistrée en moins d'une seconde, le champ se vide et l'idée apparaît dans « Idées à trier », datée.
- CA-2 Étant donné le champ de saisie, quand j'utilise le micro du clavier iOS, alors la dictée fonctionne (champ texte natif, `lang="fr"`, `font-size` ≥ 16 px).
- CA-3 Étant donné une idée à trier, quand je touche « Question », « Réponse » ou « Astuce », alors un formulaire pré-rempli s'ouvre : pour une question je choisis où la ranger (grandes questions, ou sous une réponse) ; pour une réponse je choisis la question (elle arrive en dernier du classement). Une fois validée, l'idée quitte la liste (elle reste en base, marquée « rangée », avec un lien vers ce qu'elle est devenue).
- CA-4 Étant donné une idée, quand je touche « … », alors je peux la modifier ou la supprimer (pas de geste de balayage).
- CA-5 Étant donné que je ferme ou recharge l'appli, quand je la rouvre, alors toutes mes données sont là (IndexedDB).

### Sauvegarde (risque n°1 : perte de données)
- CA-6 Étant donné des données, quand je touche « Exporter » (écran Sauvegarde ou bandeau), alors un fichier `guide-de-vie-AAAA-MM-JJ.json` est produit ; sur iPhone la feuille de partage iOS s'ouvre (Fichiers / iCloud Drive / mail) ; sur ordinateur, ou si le partage n'est pas disponible, le fichier est téléchargé.
- CA-7 Étant donné un fichier d'export, quand je l'importe en « Fusionner », alors tout ce qui manque est ajouté, les fiches modifiées plus récemment remplacent les anciennes, les historiques (versions de textes, classements, évaluations science) sont réunis sans perte, et réimporter le même fichier ne change rien (idempotent).
- CA-8 Étant donné deux appareils neufs (téléphone et ordinateur) qui ont chacun créé les grandes questions de départ, quand je fusionne l'export de l'un dans l'autre, alors les grandes questions ne sont pas en double.
- CA-9 Étant donné un fichier invalide ou d'une version de schéma plus récente, quand je l'importe, alors rien n'est modifié et un message clair s'affiche.
- CA-10 Étant donné « Tout remplacer », quand je confirme, alors un export de l'état actuel est proposé d'abord, puis les données sont remplacées.
- CA-11 Étant donné plus de 7 jours depuis le dernier export **et** des modifications depuis, quand j'ouvre l'appli, alors un bandeau « Dernière sauvegarde : il y a N jours — Sauvegarder » s'affiche sur l'Accueil ; « Sauvegarder » exporte en un tap. Aucun bandeau sinon.
- CA-12 Étant donné le premier lancement en HTTPS, quand l'appli démarre, alors elle demande le stockage persistant (`navigator.storage.persist()`) ; l'écran Sauvegarde indique « Stockage protégé : oui/non » et « Appli installée sur l'écran d'accueil : oui/non ».
- CA-13 Étant donné l'appli ouverte dans un onglet Safari sur iOS (pas en mode installé), quand elle s'affiche, alors un bandeau prévient que ces données sont séparées de l'appli installée, avec « Comment installer ».

### Accueil et grandes questions
- CA-14 Étant donné le premier lancement, quand j'ouvre l'Accueil, alors je vois les grandes questions de départ (§4), chacune avec « ? Je ne sais pas encore », **sans aucune réponse pré-remplie**.
- CA-15 Étant donné l'Accueil, quand je le regarde, alors chaque grande question affiche sa réponse n°1 (pastille et texte verts) ou « ? Je ne sais pas encore » ; un tap ouvre la question.
- CA-16 Étant donné « + Nouvelle grande question », quand je valide, alors elle s'ajoute en bas de la liste ; il n'y a **pas de limite** au nombre de grandes questions. Depuis le menu d'une grande question : renommer, monter/descendre, la ranger aussi sous une réponse, la retirer des grandes questions (si elle est rangée ailleurs) ou la supprimer.

### Vue d'une question
- CA-17 Étant donné une question, quand je l'ouvre, alors je vois : le fil d'Ariane du chemin par lequel je suis arrivé (ou, si j'arrive par la recherche, le plus court chemin depuis l'Accueil), le texte, « ↔ Aussi sous : … » si elle est rangée à plusieurs endroits (chaque autre endroit cliquable), puis « Mes réponses » de la plus à la moins convaincante, numérotées, la ligne « Je ne sais pas encore » à sa place dans le classement, « Écartées (N) » repliée, « + Ajouter une réponse », « Historique ».
- CA-18 Étant donné les réponses d'une question, quand j'ouvre la question, alors les sous-questions de la n°1 sont dépliées et celles des autres repliées ; « ▸ Sous-questions (N) » déplie/replie sur place ; chaque sous-question affiche sa propre n°1.
- CA-19 Étant donné « + Ajouter une réponse » (texte, « Pourquoi j'y crois » facultatif, case « C'est ma réponse n°1 »), quand je valide, alors la réponse arrive **en n°1** si la case est cochée (devant les autres réponses et « Je ne sais pas encore » ; un nouveau classement daté est enregistré et l'historique affiche « réponse ajoutée en n°1 »), **en dernier** du classement sinon. La case est **cochée d'office quand la question n'a encore aucune réponse** (ni classée ni écartée) et décochée dans tous les autres cas ; elle reste modifiable avant de valider. Le message de confirmation dit où la réponse est arrivée (« Ajoutée en n°1 : elle entre dans ton fil vert » si la question est dans le fil vert, « Ajoutée en n°1 », ou « Ajoutée en dernier du classement »). (Décision de B du 2026-12-16.)

### Classement
- CA-20 Étant donné « Réordonner », quand je déplace les lignes avec ↑/↓ (y compris « Je ne sais pas encore ») puis touche « Terminé », alors un « Pourquoi ? » facultatif est demandé, puis le nouveau classement est enregistré, daté, et l'ancien reste dans l'historique avec la raison. Les flèches ont des libellés VoiceOver et le nouveau rang est annoncé.
- CA-21 Étant donné « Je ne sais pas encore » placé en tête, quand j'enregistre, alors la question affiche « ? » dans le fil vert et sur l'Accueil, sans qu'aucune réponse soit supprimée, et ses sous-questions ne sont plus dans le fil vert.
- CA-22 Étant donné « Écarter » sur une réponse dans Réordonner, quand j'enregistre, alors elle passe dans « Écartées » (repliée, texte barré, gardée pour l'historique) ; « Rétablir » la remet en dernier du classement.

### Vue d'une réponse et versions
- CA-23 Étant donné une réponse, quand je l'ouvre, alors je vois son rang (« Réponse n°2 », « n°1 · dans ton fil vert », « n°1 · hors fil vert (branche non retenue) » ou « Écartée »), son texte, « Pourquoi j'y crois », « Ce qu'en dit la science », « Contredit (N) », « Soutenue par (N astuces) », « Sous-questions (N) » et son historique.
- CA-24 Étant donné « Modifier » sur une réponse, quand je change le texte ou le « pourquoi » (raison du changement facultative), alors une **nouvelle version** datée est créée ; l'historique montre les textes précédents, intacts.

### Sous-questions et ponts (graphe)
- CA-25 Étant donné une réponse, quand j'ajoute une sous-question, alors elle apparaît sous cette réponse (vue réponse et vue question).
- CA-26 Étant donné une question existante, quand je choisis « Ranger aussi sous… » puis une réponse (recherche), alors la **même** question (mêmes réponses, même classement) apparaît aux deux endroits, avec « ↔ » ; une modification faite à un endroit se voit à l'autre.
- CA-27 Étant donné un rangement qui créerait une boucle (la question est déjà au-dessus de la réponse visée, par n'importe quelle réponse), quand je le demande, alors il est refusé avec un message clair (« Cette question contient déjà cette réponse plus bas : la ranger ici ferait une boucle »).
- CA-28 Étant donné une question rangée à plusieurs endroits, quand je choisis « Retirer d'ici », alors seul ce rangement disparaît. S'il s'agit de son dernier endroit, l'appli propose « La mettre dans les grandes questions » ou « Supprimer la question ».
- CA-29 Étant donné la suppression d'une question ou d'une réponse, quand je confirme (la confirmation dit ce qui sera masqué), alors la suppression est logique (rien n'est effacé de la base) et les sous-questions qui n'ont plus aucun endroit sont **automatiquement placées dans les grandes questions**, avec un message qui les nomme. Pour une réponse, « Écarter » est proposé en premier comme alternative.

### Historique
- CA-30 Étant donné l'historique d'une question, quand je l'ouvre, alors je vois, du plus récent au plus ancien : classements (avant → après, raison), réponses ajoutées (et « via Approfondir » le cas échéant), modifiées (ancien texte consultable), écartées, rétablies, sous-questions ajoutées, contradictions marquées/retirées. Rien n'est jamais effacé.

### Fil vert
- CA-31 Étant donné l'onglet Fil vert, quand je l'ouvre, alors je vois un plan indenté : pour chaque grande question (dans l'ordre de l'Accueil), sa réponse n°1, puis ses sous-questions avec leur n°1 ; **2 niveaux** (grandes questions, puis leurs sous-questions) ; au-delà, une ligne « ▸ N questions plus loin » fait **entrer dans la branche** (fil d'Ariane pour remonter). « Tout déplier / Tout replier ». Jamais de défilement horizontal en 390 px.
- CA-32 Étant donné une question dont la n°1 est « Je ne sais pas encore », quand j'ouvre le fil vert, alors elle affiche « ? Je ne sais pas encore » et sa branche s'arrête là.
- CA-33 Étant donné une question rangée à plusieurs endroits du fil vert, quand j'ouvre le fil vert, alors elle est développée **une seule fois** (à l'endroit le plus proche des grandes questions) ; aux autres endroits, une ligne « ↔ déjà développée sous … » y renvoie.
- CA-34 Étant donné des données contenant une boucle (par exemple après une fusion), quand j'ouvre le fil vert ou une question, alors l'affichage se termine normalement (pas de boucle infinie) et la question déjà vue est affichée en renvoi.
- CA-35 Étant donné le bas du fil vert, quand je le lis, alors un bilan affiche « N réponses · N « je ne sais pas » » et la date du jour ; avec la fonctionnalité 2, le résumé science (CA-S8).

### Contradictions
- CA-36 Étant donné une réponse, quand je touche « Marquer une contradiction » et choisis une autre réponse n'importe où (recherche), alors le lien « contredit » apparaît sur les deux réponses.
- CA-37 Étant donné une action qui rend **active** une nouvelle contradiction (les deux réponses dans le fil vert) — classement, lien « contredit », rangement d'une sous-question, propositions acceptées dans Approfondir — quand je la valide, alors **avant tout enregistrement** une alerte affiche les deux réponses et propose « Garder les deux, je tranche plus tard » (enregistre), « Revoir « … » » (enregistre et ouvre l'autre question) et « Annuler mon changement » (rien n'est enregistré).
- CA-38 Étant donné au moins une contradiction active, quand j'ouvre l'Accueil ou le Fil vert, alors un bandeau « N contradictions à trancher — Voir » s'affiche ; l'écran Contradictions liste les paires (chaque réponse cliquable) avec « Ce n'est plus une contradiction » (retrait logique, daté). Les réponses concernées portent une marque d'alerte dans le fil vert.
- CA-39 Étant donné un lien « contredit » dont une réponse n'est pas dans le fil vert, quand j'ouvre la réponse, alors il est listé « (hors fil vert) », sans alerte.

### Approfondir (copier → coller → trier)
- CA-40 Étant donné « Approfondir » sur une question ou une réponse, quand l'écran 1/3 s'ouvre, alors je coche ce que je veux (questions, autres réponses, objections, contradictions, ce qu'en dit la science — tout coché par défaut, contradictions seulement si le fil vert est inclus), l'interrupteur « Inclure mon fil vert » est **désactivé par défaut**, « Voir le texte qui sera copié » montre le texte exact, et une note explique que le texte part chez le service choisi.
- CA-41 Étant donné « Copier le texte », quand je le touche, alors le texte est dans le presse-papiers (« Copié ✓ ») ; « Ouvrir claude.ai » / « Ouvrir ChatGPT » ouvrent le site.
- CA-42 Étant donné une session Approfondir en cours, quand iOS ferme l'appli pendant que je suis dans Safari puis que je la rouvre, alors je retombe sur la session à la même étape (options, texte collé et décisions conservés), avec « Reprendre » / « Abandonner ».
- CA-43 Étant donné la réponse de l'IA collée (bouton « Coller » ou appui long), quand je touche « Analyser », alors l'analyse se fait **sur le téléphone, sans aucune requête réseau**, et reconnaît le format même si : les `###` ont disparu (copie du texte affiché), le texte est dans un bloc de code, il y a des phrases avant/après, les puces sont `-`, `*`, `•` ou des numéros, les accents ou majuscules diffèrent. Si rien n'est reconnu : message clair, le texte collé reste, « Recopier le texte (1/3) ». Les lignes ignorées sont comptées (« 2 lignes non reconnues »).
- CA-44 Étant donné les propositions, quand je les trie, alors chaque carte se décide seule (Accepter / Rejeter, « Modifier le texte » avant d'accepter, « Annuler » après décision) : une **question** devient une sous-question de la réponse visée (modifiable) ; une **autre réponse** arrive en dernier du classement ; une **objection** devient la sous-question « Que répondre à : … ? » sous la réponse visée ; une **contradiction** crée un lien « contredit » (avec l'alerte de CA-37 si besoin) ; un **avis de la science** suit CA-S5. Les doublons d'éléments existants sont signalés « existe déjà ».
- CA-45 Étant donné « Terminer » avec des cartes non traitées, quand je le touche, alors une confirmation est demandée ; à la fin, les ajouts portent « via Approfondir » dans l'historique et la session est close.

### Astuces
- CA-46 Étant donné l'onglet Astuces, quand je crée une astuce (Situation, Astuce, Pourquoi ça marche, mots-déclencheurs séparés par des virgules), alors elle apparaît dans la liste (filtrable), ses déclencheurs en étiquettes.
- CA-47 Étant donné une astuce, quand je touche « Soutenir une réponse » (ou « Accrocher une astuce » depuis une réponse), alors le lien apparaît des deux côtés (« Soutient » / « Soutenue par »).

### Recherche
- CA-48 Étant donné l'onglet Chercher, quand il s'ouvre, alors le champ a le focus ; à chaque frappe les résultats s'affichent (< 100 ms pour 2 000 éléments sur iPhone), groupés : Astuces, Questions, Réponses (avec rang, pastille verte si fil vert), Idées à trier ; le mot trouvé est surligné.
- CA-49 Étant donné une astuce avec le déclencheur « trancher », quand je cherche « tranchér », « TRANCHER », « tranhcer » ou « tranch », alors elle est trouvée.
- CA-50 Étant donné une recherche sans résultat, quand elle s'affiche, alors « Rien trouvé pour “…” — L'ajouter en idée » est proposé.
- CA-51 La recherche porte sur : questions, texte et « pourquoi » de la version courante des réponses (écartées incluses, marquées), tous les champs des astuces, idées non rangées. Le même moteur sert aux sélecteurs (contradiction, soutien, « Ranger aussi sous… »).

### PWA, mobile, accessibilité
- CA-52 Étant donné l'URL GitHub Pages dans Safari iOS, quand je fais « Partager → Sur l'écran d'accueil », alors l'appli s'installe avec son icône et son nom, s'ouvre en plein écran, et fonctionne **hors connexion** après le premier chargement.
- CA-53 Étant donné une nouvelle version déployée, quand je rouvre l'appli, alors un bandeau propose « Mettre à jour » (jamais de rechargement forcé pendant une saisie).
- CA-54 Toutes les vues sont utilisables d'une main en 390 px sans défilement horizontal ; cibles tactiles ≥ 44×44 px ; navigation au clavier sur ordinateur ; libellés VoiceOver ; contraste AA en mode clair et sombre ; taille de texte système respectée ; le clavier iOS ne masque pas les boutons de validation.

## 3. Choix techniques

### Plateforme : PWA (inchangé)
- **Pourquoi** : pas de compte Apple Developer ni de machine macOS → natif iOS impossible à installer durablement. Aucun besoin natif réel (ni capteurs, ni arrière-plan, ni notifications). Une PWA s'installe sur l'écran d'accueil, marche hors ligne, et le même code tourne sur l'ordinateur Linux. Le presse-papiers et la feuille de partage (Approfondir, export) sont disponibles en web sur iOS.
- **Écarté** : React Native/Expo et Flutter (distribution sur iPhone impossible sans compte payant ; Expo Go n'est pas fait pour un usage quotidien).

### Stack (versions vérifiées sur npm le 2026-12-16)
| Élément | Choix | Pourquoi | Écarté |
|---|---|---|---|
| Runtime | **Node 24 LTS** (via nvm, sans sudo) | Node 20 (installé : 20.20) est **en fin de vie** depuis avril 2026 et Vitest 5 exige Node ≥ 22.12. Node 24 est LTS jusqu'en 2028. | Rester en Node 20 en figeant Vitest 4 : dette dès le départ. Node 26 : LTS plus récent, possible, mais 24 suffit et est plus éprouvé. |
| Build | **Vite 8** + **TypeScript** | Standard, rapide, `server.host` pour le réseau local, `base` pour GitHub Pages. | Next.js : serveur inutile pour un site statique. |
| UI | **React 19** + `@vitejs/plugin-react` 6 | Le plus documenté ; la maquette se transpose écran par écran en composants. | Svelte : gain de poids négligeable ici, moins de ressources. |
| Routage | **wouter 3**, routage par **hash** (`#/q/123`) | Minuscule ; le hash évite les 404 et les soucis de sous-chemin sur GitHub Pages. | React Router : plus lourd que nécessaire. |
| Stockage | **Dexie 4** (IndexedDB) + `dexie-react-hooks` | Base locale robuste, index, transactions, écrans réactifs. | localStorage : ~5 Mo, synchrone. |
| Recherche | **MiniSearch 7** | Plein texte en mémoire, fuzzy + préfixe + pondération, normalisation personnalisable (accents). | Fuse.js : plus lent, pas de vrai index. |
| Validation | **zod 4** | Valide le fichier importé avant de toucher la base. | Validation manuelle : fragile. |
| PWA | **vite-plugin-pwa 2** (Workbox, `registerType: 'prompt'`) | Compatible Vite 8 ; service worker, manifeste, bandeau de mise à jour. | Service worker à la main : bugs de cache. |
| Styles | **CSS simple + variables** reprises de la maquette (`--vert`, `--accent`, `--alerte`…, clair/sombre) | Zéro dépendance ; les contrastes AA sont déjà vérifiés par le designer. | Tailwind / librairie de composants : inutile. |
| Tests unitaires | **Vitest 5** + `fake-indexeddb` + Testing Library | Même config que Vite. | Jest : config en double. |
| Tests e2e | **Playwright** — projets `iphone-webkit` (`devices['iPhone 15']`, WebKit = moteur de Safari) et `android-chromium` (`devices['Pixel 7']`) | WebKit sous Linux = le plus proche de Safari iOS sans Mac. | Cypress : pas de WebKit fiable. |
| Hébergement | **GitHub Pages** via GitHub Actions (**validé par B**) | Gratuit, HTTPS (indispensable pour le service worker, le presse-papiers, le partage). Dépôt public sans aucune donnée personnelle. | Cloudflare Pages (écarté par B). |

### Synchro téléphone ↔ ordinateur (inchangé sur le principe)
- **Pas de synchro automatique.** Le téléphone est la source principale ; synchro par **fichier** : export (feuille de partage → iCloud Drive, mail…) puis import en **Fusionner** sur l'autre appareil.
- Rendu fiable par le modèle : UUID, `modifieLe`, suppressions logiques, tables d'historique **en ajout seul**, **identifiants déterministes** pour les liens et les grandes questions de départ (une même relation créée sur deux appareils a le même id → pas de doublon à la fusion).
- Plus tard seulement si c'est pénible : Supabase (+ chiffrement côté client). Le modèle est compatible.

### IA : « Approfondir » par copier-coller (MVP), API en option plus tard
- **MVP : aucune IA intégrée, aucun coût, aucune clé.** L'appli génère un texte (prompt) au **format de réponse fixe**, B le colle dans la version gratuite de claude.ai ou ChatGPT, recolle la réponse, l'appli l'**analyse localement**. Rien ne part de l'appli elle-même : c'est B qui colle.
- **Robustesse** : le prompt demande une réponse **dans un seul bloc de code** (claude.ai et ChatGPT affichent un bouton « Copier » sur les blocs de code, qui donne le texte brut exact) ; le parseur accepte aussi le texte affiché copié à la main (sans `###`). Les réponses du fil vert sont référencées par des **codes courts** (`F1`, `F2`…) et les réponses de la question par leur **numéro** : bien plus fiable que de demander à l'IA de recopier un texte exact.
- **Amélioration à tester à l'étape 11** : claude.ai documente un paramètre `?q=` qui pré-remplit le champ (texte tronqué vers 14 000 caractères). Si ça marche depuis l'iPhone, « Ouvrir claude.ai » peut pré-remplir le texte en plus de la copie. La copie reste la méthode de référence (ChatGPT non vérifié).
- **Vie privée** : le texte copié contient la question, ses réponses, et (si coché) les titres du fil vert. Les services gratuits peuvent utiliser les conversations pour l'entraînement selon leurs réglages : l'écran le dit, le fil vert est exclu par défaut.
- **Post-MVP, optionnel** : appel direct à l'API Anthropic (Claude Haiku 5.5 : 0,10 $/M jetons en entrée, 0,50 $/M en sortie, vérifié le 2026-12-15 ; ~0,001 $ par approfondissement, 5 $ de crédits minimum), clé saisie dans Réglages et stockée seulement sur l'appareil, CSP `connect-src` élargie à `https://api.anthropic.com`. **Même prompt, même parseur** : le format fixe rend ce passage simple. À ne faire que si le copier-coller s'avère pénible à l'usage.

## 4. Architecture

### Structure des dossiers
```
guide-de-vie/
├── index.html
├── vite.config.ts            # base (BASE_PATH), plugin PWA, server.host
├── playwright.config.ts
├── maquette/index.html       # référence validée (ne pas modifier, ne pas déployer)
├── docs/schemas.md
├── public/                   # icônes PWA (192, 512, maskable, apple-touch-icon 180)
├── src/
│   ├── main.tsx  App.tsx  routes.tsx
│   ├── db/
│   │   ├── schema.ts         # Dexie : tables + index (schéma complet dès l'étape 1)
│   │   ├── types.ts          # types des entités
│   │   ├── seed.ts           # grandes questions de départ (ids déterministes)
│   │   ├── etat.ts           # useEtat() : charge tout en mémoire (useLiveQuery) → Etat
│   │   └── ecrire.ts         # applique des Ecritures dans une transaction Dexie (seul code qui écrit)
│   ├── domain/               # logique pure (sans React ni Dexie), testée unitairement
│   │   ├── ids.ts            # nouvelId() (avec repli hors HTTPS), ids déterministes
│   │   ├── etat.ts           # type Etat + index en mémoire, appliquer(Ecritures, Etat)
│   │   ├── classement.ts     # classement effectif, rang, n°1
│   │   ├── arbre.ts          # parents, chemins, boucles, questions sans place
│   │   ├── filVert.ts        # parcours des n°1 → arbre du fil vert
│   │   ├── contradictions.ts # actives, nouvelles (avant/après)
│   │   ├── historique.ts     # historique d'une question/réponse reconstruit
│   │   ├── science.ts        # niveaux, libellés, évaluation courante, résumé
│   │   ├── actions.ts        # chaque action utilisateur → Ecritures (pur)
│   │   ├── approfondir/      # prompt.ts, analyse.ts (parseur tolérant), propositions.ts
│   │   ├── sauvegarde.ts     # format d'export, zod, fusion
│   │   └── recherche.ts      # normalisation, config MiniSearch
│   ├── features/             # un dossier par écran : accueil/ idees/ question/ reponse/
│   │                         # classement/ filvert/ contradictions/ science/ approfondir/
│   │                         # astuces/ chercher/ sauvegarde/ reglages/ maj/
│   ├── ui/                   # composants partagés (boutons, cartes, feuille, alerte, toast,
│   │                         # PastilleFilVert, IndicateurScience, SelecteurReponse…)
│   └── styles/               # tokens.css (repris de la maquette), base.css
└── tests/e2e/
```

### Principe : état en mémoire + actions pures
Les volumes sont petits (centaines à quelques milliers d'éléments). `useEtat()` charge toutes les tables (useLiveQuery) et construit un `Etat` indexé en mémoire. Toute action utilisateur passe par une fonction pure `domain/actions.ts` : `(Etat, paramètres) → Ecritures` (liste d'ajouts/mises à jour). On peut ainsi **simuler** l'action (`appliquer(Ecritures, Etat)`) pour détecter une nouvelle contradiction **avant** d'écrire (CA-37), puis écrire en une transaction (`db/ecrire.ts`). Les composants ne touchent jamais Dexie.

### Modèle de données (IndexedDB, base `guide-de-vie`, schéma v1)
Tous les ids sont des chaînes. `creeLe`/`modifieLe` en ISO 8601. Entités modifiables : `modifieLe` + `supprimeLe?` (suppression **logique**, jamais physique). Tables marquées **AJOUT SEUL** : on n'y modifie ni ne supprime jamais rien.

```ts
type Via = 'saisie' | 'idee' | 'approfondir'

Question          { id, texte, creeLe, modifieLe, supprimeLe? }
// Où une question est rangée. Plusieurs lignes = plusieurs parents (pont).
Rattachement      { id /* = `${parentId}>${questionId}` déterministe */, questionId,
                    parentId: 'racine' | string /* id de Reponse */, ordre: number,
                    creeLe, modifieLe, supprimeLe? }
Reponse           { id, questionId, creeLe, modifieLe, supprimeLe? }      // une réponse appartient à UNE question
ReponseVersion    { id, reponseId, texte, pourquoi: string, raison?: string, via?: Via, creeLe }   // AJOUT SEUL ; courante = la plus récente
ClassementVersion { id, questionId, ordre: string[] /* ids de Reponse + '?' */, ecartees: string[],
                    raison?: string, creeLe }                                // AJOUT SEUL ; courant = le plus récent
Contradiction     { id /* = `${min(a,b)}~${max(a,b)}` */, a, b, note?, via?: Via, creeLe, modifieLe, supprimeLe? }
Astuce            { id, situation, astuce, pourquoi, declencheurs: string[], creeLe, modifieLe, supprimeLe? }
Soutien           { id /* = `${astuceId}>${reponseId}` */, astuceId, reponseId, creeLe, modifieLe, supprimeLe? }
EvaluationScience { id, cible: 'reponse' | 'astuce', cibleId, niveau: NiveauScience, justification: string,
                    sources: Source[], origine: 'manuel' | 'ia' | 'ia_modifiee', creeLe }   // AJOUT SEUL (fonctionnalité 2)
Idee              { id, texte, creeLe, modifieLe, rangeeLe?, rangeeEn?: { type: 'question'|'reponse'|'astuce', id }, supprimeLe? }
SessionApprofondir{ id: 'courante', cible: { type: 'question'|'reponse', id }, etape: 1|2|3,
                    options: { questions, reponses, objections, contradictions, science: boolean },
                    inclureFilVert: boolean, texteCopie?: string, texteColle: string,
                    propositions: Proposition[], creeLe, modifieLe }        // LOCALE, non exportée
Meta              { cle, valeur }   // seedFait, derniereSauvegardeLe, modifsDepuisSauvegarde, cleApiIA (post-MVP)
```
Index Dexie : `rattachements: id, questionId, parentId` · `reponses: id, questionId` · `reponseVersions: id, reponseId` · `classementVersions: id, questionId` · `contradictions: id, a, b` · `soutiens: id, astuceId, reponseId` · `evaluationsScience: id, cibleId` · `idees: id, creeLe` · `sessions: id` · `meta: cle`. (`parentId` vaut `'racine'` et non `null` : IndexedDB n'indexe pas `null`.)

Pourquoi ces choix :
- **Rattachement séparé** (et non un tableau `sousQuestions` dans la réponse) : deux appareils qui rangent la même question à deux endroits différents fusionnent sans perte ; l'id déterministe évite les doublons ; un retrait est une suppression logique datée.
- **Classement en ajout seul** : l'historique « avant → après » se lit directement ; la fusion de deux classements concurrents garde les deux (le plus récent devient le courant).
- **Pas d'instantanés du fil vert** : il se recalcule à la volée ; les tables en ajout seul permettront plus tard de reconstituer « ce que je pensais à telle date ».
- **Historique reconstruit** (`domain/historique.ts`) à partir de `ReponseVersion`, `ClassementVersion`, `Reponse.creeLe`/`supprimeLe`, `Rattachement`, `Contradiction` (création/retrait), `EvaluationScience` : pas de table « journal » à tenir en double.

### Classement effectif (`domain/classement.ts`)
```
classementEffectif(q, etat):
  v = dernière ClassementVersion de q (par creeLe), sinon { ordre: ['?'], ecartees: [] }
  actives = réponses non supprimées de q
  ordre    = v.ordre filtré (garde '?' et les réponses actives, sans doublon)
  ecartees = v.ecartees ∩ actives, hors ordre
  manquantes = actives non présentes dans ordre ni ecartees, triées par creeLe   // réponses ajoutées depuis
  si '?' absent : l'ajouter à la fin de ordre
  return { ordre: [...ordre, ...manquantes], ecartees }
n1(q) = ordre[0] si ≠ '?', sinon null ; rang(r) = position de r en ignorant '?'
```
Ajouter une réponse **n'écrit pas** de ClassementVersion : elle apparaît en « manquante », donc en dernier. Cette normalisation rend aussi la fusion sûre (une réponse créée sur l'ordinateur pendant qu'on réordonnait sur le téléphone n'est pas perdue).

### Arbre et boucles (`domain/arbre.ts`)
- `sousQuestions(r)` = rattachements actifs `parentId = r`, triés par `ordre`, questions non supprimées. `parents(q)` = rattachements actifs de `q`.
- `creeraitUneBoucle(q, r, etat)` : parcours en profondeur depuis `q` sur **toutes** les réponses (classées et écartées) et leurs sous-questions ; vrai si on atteint la question de `r`. Utilisé avant tout rangement (CA-27).
- `cheminLePlusCourt(q)` : parcours en largeur depuis les grandes questions (avec ensemble des questions vues), pour le fil d'Ariane quand on arrive par la recherche.
- `sansPlace(etat)` : questions non supprimées sans aucun rattachement actif menant à une grande question. Après une suppression, l'action les range dans les grandes questions (CA-29). Après une fusion, s'il en reste (cas rare), l'Accueil affiche « N questions sans place » en bas.
- **Tous les parcours tiennent un ensemble « déjà vu »** : la création de boucles est interdite dans l'interface, mais une fusion de deux appareils peut en produire ; aucun algorithme ne doit boucler.

### Fil vert : algorithme (`domain/filVert.ts`, pur)
```
1. racines = rattachements actifs parentId='racine', triés par ordre (questions non supprimées).
2. Emplacement canonique, par parcours EN LARGEUR depuis les racines (ordre conservé) :
     file ← racines (parent='racine') ; place = Map<questionId, parent>
     tant que file : (q, parent) ← défiler ; si place.has(q) continuer ; place.set(q, parent)
                     r = n1(q) ; si r : enfiler chaque s de sousQuestions(r) avec parent=r
   → chaque question atteinte est développée là où elle est la plus proche des racines.
3. Construction de l'arbre affiché : noeud(q, parent) =
     si place.get(q) ≠ parent → { questionId: q, renvoi: true }      // « ↔ déjà développée sous … »
     sinon { questionId: q, reponseId: n1(q) | null, enfants: n1(q) ? sousQuestions(n1(q)).map(s → noeud(s, n1(q))) : [] }
4. reponsesFilVert = { n1(q) | q ∈ place, n1(q) ≠ null }   (sert aux contradictions, à la recherche, aux pastilles)
5. bilan : nb de réponses, nb de « je ne sais pas », résumé science (fonctionnalité 2).
```
L'étape 2 coupe les boucles et les doublons ; l'étape 3 ne développe chaque question qu'une fois, donc termine toujours. Complexité linéaire, recalcul à chaque changement (négligeable). L'affichage applique la profondeur (2 niveaux, puis « N questions plus loin » = nombre de questions canoniques sous ce nœud) ; « entrer dans la branche » affiche le sous-arbre du nœud avec la même fonction.
Une réponse n°1 sous une réponse qui n'est pas n°1 n'est **pas** dans le fil vert (« hors fil vert (branche non retenue) »). Les astuces ne sont pas dans le fil vert.

### Contradictions (`domain/contradictions.ts`)
- `actives(etat)` = contradictions non supprimées dont `a` et `b` ∈ `reponsesFilVert`.
- `nouvelles(avant, apres)` = actives(après) \ actives(avant). Chaque action susceptible d'en créer (classement, lien contredit, rattachement, propositions Approfondir, rétablir) est simulée : si `nouvelles` n'est pas vide → alerte (CA-37), sinon écriture directe. Après une **fusion**, pas d'alerte bloquante : seulement le bandeau.

### Approfondir (`domain/approfondir/`)
**Texte copié** (`prompt.ts`, construit d'après les options) :
```
Tu m'aides à approfondir ma réflexion personnelle.
Question : « … »                      [+ Réponse à approfondir : « … » si la cible est une réponse]
Mes réponses, de la plus à la moins convaincante :
1. …
2. …
- (je ne sais pas encore)
[Mon fil vert (ce que je pense aujourd'hui) :      ← seulement si « Inclure mon fil vert »
F1. <question> → <réponse n°1>
F2. …]
Propose-moi : <liste selon les options>
Réponds UNIQUEMENT avec le texte ci-dessous, dans un seul bloc de code, sans rien ajouter.
Garde les titres ### tels quels, une ligne par élément commençant par « - ».
### QUESTIONS
- une question que je ne me suis pas posée
### RÉPONSES
- une autre réponse possible | Source : auteur, titre, année (ou « aucune »)
### OBJECTIONS
- une objection à ma réponse n°1 (ou à la réponse à approfondir)
### CONTRADICTIONS
- F3 | pourquoi cette réponse de mon fil vert contredit ma réponse n°1
### SCIENCE
- 1 | <un niveau parmi : Établi, Bien soutenu, Débattu, Hypothèse, Contredit par les preuves, Hors du champ de la science> | justification en une ou deux phrases | Sources : … ; … (ou « aucune »)
N'invente jamais de source : si tu n'es pas certain qu'elle existe, écris « Sources : aucune ».
```
Seules les sections cochées figurent dans le texte. SCIENCE : une ligne par réponse numérotée si la cible est une question, une seule ligne (avec le numéro de la réponse) si la cible est une réponse.

**Parseur tolérant** (`analyse.ts`, pur, sans réseau) :
1. Retire les clôtures de bloc de code ; ignore tout ce qui précède la première section reconnue.
2. Une ligne est un **titre de section** si, débarrassée de `#`, `*`, `:` et des espaces, et normalisée (minuscules, sans accents), elle **commence par** `question`, `reponse`, `objection`, `contradiction` ou `science` et fait moins de 30 caractères.
3. Dans une section, chaque ligne non vide est un élément (puces `-`, `*`, `•`, `1.`, `1)` retirées). Champs séparés par `|`.
4. RÉPONSES : `texte | Source : …` (source facultative). CONTRADICTIONS : `F3 | explication` ; repli : texte entre guillemets comparé (normalisé, puis approché) aux réponses du fil vert. SCIENCE : `n°/numéro | niveau | justification | Sources : a ; b` ; numéro accepté sous les formes `1`, `n°1`, `#1`, `réponse 1` ; niveau reconnu par mots-clés (voir fonctionnalité 2) ; niveau ou numéro non reconnu → la carte demande de choisir.
5. Éléments en double ou identiques à un élément existant (texte normalisé) → marqués « existe déjà ». Au plus 50 propositions. Les lignes ignorées sont comptées.
6. Tout est traité comme du **texte brut** (jamais interprété comme HTML).
Ce parseur doit avoir une batterie de tests unitaires à partir de vraies réponses de claude.ai et ChatGPT (copiées par bouton et à la main), à collecter à l'étape 11.

**Session persistée** : `SessionApprofondir` (une seule à la fois, id `'courante'`) est écrite à chaque changement d'étape, d'option, de texte collé et de décision. Au démarrage de l'appli, si elle existe → ouvrir l'écran Approfondir à son étape (« Reprendre / Abandonner »). Supprimée à « Terminer » ou « Abandonner ». Non exportée.

**Proposition** : `{ id, type: 'question'|'reponse'|'objection'|'contradiction'|'science', texte, source?, reponseVisee?, autreReponse?, explication?, niveau?, justification?, sources?, existeDeja?, decision: null|'acceptee'|'rejetee', modifiee: boolean }`. « Terminer » transforme les acceptées en Ecritures (`via: 'approfondir'`), simulées pour CA-37.

### Format d'export
```json
{ "app": "guide-de-vie", "schemaVersion": 1, "exporteLe": "ISO",
  "donnees": { "questions": [], "rattachements": [], "reponses": [], "reponseVersions": [],
               "classementVersions": [], "contradictions": [], "astuces": [], "soutiens": [],
               "evaluationsScience": [], "idees": [] } }
```
**Fusion** (`domain/sauvegarde.ts`, pure, testée) : tables AJOUT SEUL → union par `id` ; tables modifiables → union par `id`, le plus grand `modifieLe` l'emporte (à égalité, le local reste ; les suppressions logiques se propagent). Les ids déterministes (rattachements, contradictions, soutiens, grandes questions de départ) évitent les doublons. Aucun état dérivé n'est stocké (classement courant, fil vert, évaluation courante se recalculent). Import : validation zod complète d'abord ; références orphelines tolérées (ignorées à l'affichage). `schemaVersion` plus récent que l'appli → refus (CA-9) ; plus ancien → migration.

### Écrans et navigation (détail visuel : la maquette)
4 onglets en bas : **Accueil** (bandeaux, saisie express, idées à trier, grandes questions ; Réglages et Sauvegarde en haut à droite) · **Fil vert** · **Astuces** · **Chercher**. Chaque onglet garde sa propre pile d'écrans (comme la maquette).
Routes (hash) : `#/` · `#/idees` · `#/q/:id` (+ `/historique`) · `#/r/:id` · `#/filvert` · `#/filvert/:questionId` · `#/contradictions` · `#/astuces` · `#/a/:id` · `#/chercher` · `#/sauvegarde` · `#/reglages` · `#/approfondir`. Le chemin parcouru (fil d'Ariane) vit dans l'état de navigation ; à défaut, `cheminLePlusCourt`.
Feuilles (bas d'écran) pour les formulaires, Réordonner, sélecteurs ; fenêtre centrée pour l'alerte de contradiction.

### Grandes questions de départ (seed, modifiables, supprimables)
Plus de racine unique : l'Accueil **est** la racine. Les anciennes sous-questions deviennent des grandes questions (on ne peut pas les ranger sous des réponses que B n'a pas encore écrites) ; il les rangera sous ses réponses au fil de l'eau avec « Ranger aussi sous… » puis « Retirer des grandes questions ». **Aucune réponse pré-remplie.** Ids déterministes (`seed-vie`, `seed-machine`…) ; seed uniquement si `Meta.seedFait` est absent.
1. Qu'est-ce que la vie ?
2. L'être humain n'est-il qu'une machine biologique ?
3. Qu'est-ce que la conscience ?
4. Avons-nous un libre arbitre ?
5. D'où vient l'univers ?
6. Le hasard existe-t-il ?
7. Comment sait-on qu'une chose est vraie ?
8. Comment bien vivre ?
9. Qu'est-ce que le bonheur ?
10. Comment bien vivre avec les autres ?
11. Comment prendre soin de son corps et de sa santé ?
12. Comment fonctionne la société ?
13. La vie a-t-elle un sens ?
14. Que penser de la mort ?

## 5. Plan d'implémentation

Chaque étape = un commit (ou plus), testée (unitaires + e2e en viewport iPhone WebKit), **essayable sur iPhone**. Étapes 1 à 12 = **MVP**. Jusqu'à l'étape 2 : serveur de dev sur le réseau local (données jetables). **À partir de l'étape 3, l'appli est en ligne sur GitHub Pages et B y saisit ses vraies données** ; chaque étape suivante, une fois validée et poussée (avec l'accord de B pour le premier déploiement), arrive sur son iPhone par le bandeau « Mettre à jour ».
**Le schéma de données complet (v1) est posé dès l'étape 1 et la sauvegarde couvre toutes les tables dès l'étape 2** : ainsi, aucune migration de vraies données n'est nécessaire pendant le MVP.

| # | Étape | Contenu | Essai sur iPhone | Fichiers principaux |
|---|---|---|---|---|
| 1 | **Squelette + saisie express** | Node 24, Vite 8 + React + TS, `server.host`, Vitest + Playwright configurés. `domain/ids.ts` (`nouvelId()` avec repli `crypto.getRandomValues`, car `crypto.randomUUID` n'existe pas en HTTP sur l'IP locale). Schéma Dexie **complet** + types. `tokens.css` repris de la maquette. 4 onglets (les 3 autres affichent « Bientôt »). Accueil : saisie express ; écran Idées à trier (modifier, supprimer). Manifeste minimal. | `http://<ip>:5173` dans Safari : noter des idées, dicter, recharger. Données jetables. | `package.json`, `vite.config.ts`, `playwright.config.ts`, `src/main.tsx`, `App.tsx`, `db/schema.ts`, `db/types.ts`, `db/etat.ts`, `db/ecrire.ts`, `domain/ids.ts`, `domain/etat.ts`, `features/accueil/`, `features/idees/`, `styles/`, `tests/e2e/capture.spec.ts` |
| 2 | **Sauvegarde** | `domain/sauvegarde.ts` (format v1 toutes tables, zod, fusion, idempotence, ids déterministes : tests unitaires exhaustifs). Export : `navigator.share({ files })` si disponible, sinon téléchargement. Import Fusionner / Tout remplacer. Bandeau 7 jours, `storage.persist()`, bandeau « Tu es dans Safari », écran Sauvegarde (via Réglages). | Exporter (téléchargement en HTTP ; feuille de partage testée à l'étape 3), réimporter, fusionner deux fois. | `domain/sauvegarde.ts`, `features/sauvegarde/`, `features/reglages/`, `features/accueil/` |
| 3 | **PWA + déploiement GitHub Pages** | vite-plugin-pwa (service worker, icônes, `apple-touch-icon`, standalone, bandeau « Mettre à jour »), `base` lue dans `BASE_PATH` (`/guide-de-vie/` en CI, `/` en dev), workflow GitHub Actions, CSP stricte. **Action publique : préparée par le devops, exécutée après validation de B.** | Installer depuis l'URL HTTPS, mode avion, export par feuille de partage. **Dès ici : vraies données** (idées) dans l'appli installée. | `vite.config.ts`, `public/`, `.github/workflows/deploy.yml`, `features/maj/`, `index.html` |
| 4 | **Grandes questions + réponses** | Seed (14, ids déterministes). Accueil : liste avec n°1 / « ? », nouvelle grande question, renommer, monter/descendre, supprimer. Vue question (réponses dans l'ordre effectif, ajout en dernier). Vue réponse (texte, pourquoi, Modifier = nouvelle `ReponseVersion` + raison). Ranger une idée en grande question ou en réponse. `domain/classement.ts`, `domain/actions.ts`. | Écrire ses premières réponses. | `db/seed.ts`, `domain/classement.ts`, `domain/actions.ts`, `features/question/`, `features/reponse/`, `features/accueil/`, `features/idees/` |
| 5 | **Classement + historique** | Réordonner (↑/↓, « Je ne sais pas encore » classable, Écarter), « Pourquoi ? », `ClassementVersion`, zone Écartées + Rétablir, historique d'une question et d'une réponse (`domain/historique.ts`). | Choisir ses n°1 : elles s'affichent en vert sur l'Accueil. | `features/classement/`, `features/question/`, `domain/historique.ts` |
| 6 | **Recherche** | `domain/recherche.ts` (normalisation, MiniSearch, index mis à jour à chaque écriture), onglet Chercher (groupes, surlignage, « L'ajouter en idée »), composant `SelecteurReponse` / `SelecteurQuestion` réutilisable. Test de perf 2 000 éléments. | Chercher « tranhcer ». | `domain/recherche.ts`, `features/chercher/`, `ui/Selecteur*.tsx` |
| 7 | **Sous-questions et ponts** | Sous-question sous une réponse (vue question dépliable, vue réponse), « Ranger aussi sous… », « ↔ Aussi sous », fil d'Ariane, refus des boucles, « Retirer d'ici », suppression question/réponse avec placement des sous-questions orphelines, ranger une idée en sous-question. `domain/arbre.ts` (tests : boucles, chemins, sans place). | Construire une branche à 3 niveaux, ranger une question à deux endroits. | `domain/arbre.ts`, `domain/actions.ts`, `features/question/`, `features/reponse/` |
| 8 | **Fil vert** | `domain/filVert.ts` (tests : JSNP, partage, boucles, profondeur, branche non retenue), onglet Fil vert (2 niveaux, « N questions plus loin », entrer dans une branche, tout déplier/replier, bilan). | Lire « ce que je pense aujourd'hui ». | `domain/filVert.ts`, `features/filvert/` |
| 9 | **Contradictions** | `domain/contradictions.ts`, Marquer une contradiction (sélecteur), simulation avant écriture + alerte (CA-37) branchée sur classement / rattachement / rétablir, écran Contradictions, bandeaux Accueil et Fil vert, marques d'alerte. | Provoquer une contradiction en changeant une n°1. | `domain/contradictions.ts`, `features/contradictions/`, `features/classement/`, `features/filvert/` |
| 10 | **Ce qu'en dit la science (manuel)** | Fonctionnalité 2, partie manuelle : `domain/science.ts`, composant `IndicateurScience`, section sur la vue réponse, formulaire d'évaluation (niveau + justification + sources), historique, marque « à revoir » si le texte a changé, indicateur dans le fil vert, résumé « Ta vérité », avertissement doux. **Le designer livre l'indicateur avant cette étape.** | Évaluer « le feu brûle le corps » = Établi, une réponse philosophique = Hors science ; voir le résumé du fil vert. | `domain/science.ts`, `ui/IndicateurScience.tsx`, `features/science/`, `features/reponse/`, `features/filvert/` |
| 11 | **Approfondir** | `domain/approfondir/` (prompt, parseur tolérant + tests sur de vraies réponses collectées, propositions), écrans 1/3, 2/3, 3/3, session persistée et reprise au démarrage, presse-papiers (avec repli : sélection du texte + copie manuelle), cartes y compris **SCIENCE**, application avec simulation (CA-37). Tester le pré-remplissage `claude.ai/new?q=`. | Approfondir une vraie question avec claude.ai gratuit depuis l'iPhone, quitter/revenir, trier les cartes. | `domain/approfondir/`, `features/approfondir/`, `App.tsx` |
| 12 | **Astuces** | Liste filtrable, création, fiche, modifier, Soutenir une réponse / Accrocher une astuce (`Soutien`), « Soutenue par » sur la réponse, ranger une idée en astuce, indexation recherche, **indicateur science simple sur le « Pourquoi ça marche »** (manuel). | Créer une astuce et l'accrocher à une réponse. | `features/astuces/`, `features/reponse/`, `domain/recherche.ts` |
| 13 | *Post-MVP* — **Science, suite** | Approfondir sur une astuce (avis science proposé par l'IA), filtre du fil vert par niveau, liste « réponses à réévaluer » (évaluations anciennes ou texte modifié). | | `features/science/`, `features/approfondir/` |
| 14 | *Post-MVP* — **Évolution de la pensée** | Frise des changements de n°1 (depuis `ClassementVersion`), « il y a un an, tu pensais… », comparaison de versions. | | `features/evolution/` |
| 15 | *Post-MVP* — **Rappel à l'ouverture** | Carte « À te rappeler » (réponse non revue depuis longtemps, « je ne sais pas encore » ancien…). | | `features/rappel/` |
| 16 | *Post-MVP, si le copier-coller pèse* — **Approfondir par API** | Clé Anthropic dans Réglages (stockée sur l'appareil), même prompt / même parseur, CSP élargie. | | `features/approfondir/`, `features/reglages/` |
| 17 | *Post-MVP, optionnel* — **Graphe sur ordinateur** | Grand graphe interactif (ex. Cytoscape.js) seulement sur grand écran. | | `features/graphe/` |
| 18 | *Post-MVP, si besoin* — **Synchro automatique** | Supabase + chiffrement côté client. | | à concevoir |

**Pourquoi la science dans le MVP (étape 10)** : c'est une demande explicite de B et elle touche à la promesse centrale (« la vérité, le flux d'information de notre monde ») ; la partie manuelle est petite (une table déjà prévue au schéma v1, un composant, un formulaire) ; la placer **avant** Approfondir permet d'écrire le parseur et les cartes une seule fois, section SCIENCE comprise ; elle vient **après** le fil vert et les contradictions parce qu'elle s'affiche dedans.
**Designer** : passe avant l'étape 1 pour transposer la maquette en composants/jetons (déjà presque fait), et avant l'étape 10 pour l'indicateur science (pictogrammes, libellés, sélecteur, carte de proposition, résumé).

## 6. Risques & points d'attention

- **Perte de données (risque n°1)**
  - Sur iOS, l'appli installée sur l'écran d'accueil a **son propre stockage, séparé de Safari** → vraies données **uniquement dans l'appli installée** ; bandeau si ouverte dans Safari (CA-13).
  - **Supprimer l'icône efface les données.** Safari peut aussi purger un site non installé après plusieurs jours sans visite. → Export régulier (CA-11), `storage.persist()`.
  - Les données sont liées à l'**origine** `https://<compte>.github.io`. Ne **pas** renommer le dépôt ni changer de domaine sans export préalable ; tous les sites GitHub Pages du même compte partagent cette origine (base IndexedDB nommée `guide-de-vie` pour éviter toute collision ; ne pas héberger sur ce compte de site au code non maîtrisé).
  - Données de dev (`http://<ip>:5173`) jetables.
- **Contexte non sécurisé en dev sur l'iPhone** (HTTP sur l'IP locale) : `crypto.randomUUID`, `navigator.clipboard`, `navigator.share`, `storage.persist` et le service worker **n'existent pas**. → `nouvelId()` avec repli ; copie avec repli (texte sélectionné + « Copier » iOS) ; export par téléchargement ; installation et hors ligne testés sur GitHub Pages. Option si besoin : `@vitejs/plugin-basic-ssl` (certificat auto-signé à accepter sur l'iPhone).
- **Graphe et boucles** : une même question à plusieurs endroits transforme l'arbre en graphe. Interdiction des boucles à la création, **et** ensemble « déjà vu » dans tous les parcours (fusion). Tests unitaires obligatoires sur des graphes avec boucles et partages.
- **Fusion concurrente** : deux classements concurrents → le plus récent est le courant, l'autre reste dans l'historique ; texte d'astuce modifié des deux côtés → le plus récent l'emporte (seul cas de perte, acceptable).
- **Approfondir** : les IA gratuites peuvent changer leur interface ou mal suivre le format → parseur tolérant, message clair, rien n'est perdu. **Vie privée** : les services gratuits peuvent utiliser les conversations pour l'entraînement (réglage à désactiver par B) ; fil vert exclu par défaut ; aucune donnée ne part de l'appli elle-même. **Les IA inventent des sources** : avertissement sur chaque carte, sources marquées « non vérifiée » (fonctionnalité 2).
- **Presse-papiers iOS** : `readText()` fait apparaître une bulle « Coller » à confirmer ; l'appui long dans le champ reste le repli. `writeText()` doit être appelé directement dans le geste de l'utilisateur.
- **Sécurité** : aucun `dangerouslySetInnerHTML` ; tout texte collé ou importé est du texte brut ; liens de sources : seulement `http(s)`, `rel="noopener noreferrer"` ; CSP stricte (`default-src 'self'`, `connect-src 'self'`) ; aucun script, police ou mesure d'audience tiers ; aucun secret dans le dépôt.
- **Perf mobile** : bundle initial < 200 Ko gzip ; état en mémoire OK jusqu'à quelques milliers d'éléments ; listes > 500 éléments paginées.
- **Clavier iOS** : `dvh` / `visualViewport` pour ne pas masquer les boutons ; champs ≥ 16 px.
- **Dette de version** : Node 20 en fin de vie → passer à Node 24 LTS avant l'étape 1.
- **Risque d'abandon** : saisie express en 2 gestes, vraies données dès l'étape 3, chaque étape apporte une chose visible. Après le MVP, faire le point avec B sur l'usage réel avant les étapes post-MVP.
- **Coûts** : 0 € (GitHub Pages gratuit, IA gratuite par copier-coller). API éventuelle : ~0,001 $ par approfondissement, 5 $ minimum.

## 7. Déploiement

- **Cible** : GitHub Pages (validé), site de projet `https://<compte>.github.io/guide-de-vie/`, dépôt public sans aucune donnée personnelle (la maquette peut rester dans le dépôt mais n'est pas publiée : seul `dist/` l'est).
- **Méthode** : GitHub Actions sur push `master` → Node 24 → `npm ci` → `npm test` → `BASE_PATH=/guide-de-vie/ npm run build` → `actions/upload-pages-artifact` → `actions/deploy-pages`. Le routage par hash évite les 404 ; manifeste (`start_url`, `scope`) et service worker suivent `base`.
- **Mises à jour** : le service worker détecte une nouvelle version → bandeau « Mettre à jour » (CA-53). Avant toute modification de schéma après le MVP : nouvelle `db.version(n)` + migration + `schemaVersion` + test de fusion avec un export de l'ancienne version.
- Toute action publique (création du dépôt distant, activation de Pages, premier déploiement) est préparée par le devops et **exécutée seulement après validation de B**.

## Fonctionnalité 2 : Ce qu'en dit la science

### 1. Résumé fonctionnel
Pour chaque réponse (et, en simple, pour le « Pourquoi ça marche » de chaque astuce), un **indicateur** dit à quel point l'affirmation est établie selon la science : « le feu brûle le corps » = **Établi** ; « la vie a un sens » = **Hors du champ de la science**. C'est **distinct de la conviction** : B peut garder en n°1 une réponse « Débattue ». L'évaluation est datée, justifiée, sourcée si possible, et historisée (la science évolue). B la pose à la main ou l'IA la propose via Approfondir ; dans ce cas il l'accepte, la modifie ou la rejette.

### Échelle retenue
| Code | Libellé (court en liste) | Sens | Jauge |
|---|---|---|---|
| `etabli` | Établi | Consensus scientifique, preuves massives et concordantes | 4/4 |
| `soutenu` | Bien soutenu (Soutenu) | Preuves solides et nombreuses, quelques questions ouvertes | 3/4 |
| `debattu` | Débattu | Preuves sérieuses dans plusieurs sens, les spécialistes ne sont pas d'accord | 2/4 |
| `hypothese` | Hypothèse | Plausible, mais peu ou pas encore de preuves (spéculatif) | 1/4 |
| `contraire` | Contredit par les preuves (Contredit) | Les preuves disponibles vont contre | 0/4 + croix |
| `hors_science` | Hors du champ de la science (Hors science) | Valeurs, sens, métaphysique : la science ne peut pas trancher (≠ faux, ≠ faible) | pas de jauge, pictogramme propre |
| `non_evalue` | Non évalué | Par défaut (aucune évaluation, ou remise à zéro) | rien en liste |

Ajustements par rapport à la proposition initiale, et pourquoi :
- **« Hors science » n'est pas un barreau de la jauge** mais un pictogramme à part : sinon il serait lu comme « moins que Hypothèse ».
- **Réponses mixtes** (un fait + un choix de valeurs, ex. « Prendre soin de quelques proches », dont le lien avec le bonheur est étudié) : on évalue **la part factuelle** et la justification le dit ; le prompt le demande à l'IA. Pas de double niveau (complexité inutile).
- Code `contraire` (et non `contredit`) pour ne pas confondre avec les liens « contredit » entre réponses. Dans l'interface, le libellé reste « Contredit par les preuves », mais l'écran Contradictions et l'indicateur ne doivent jamais se ressembler.

**Visuel** (principe, le designer finalise avant l'étape 10) : jauge à 4 barres + **libellé texte toujours présent**, couleur neutre (`--accent` bleu ou `--doux`), **jamais de vert** (réservé au fil vert) ; « Contredit » en `--alerte` (orange) avec croix ; « Hors science » avec un pictogramme distinct (ex. bulle de pensée) en `--doux`. Libellé VoiceOver : « Science : Débattu ». Lisible sans la couleur.

### 2. Critères d'acceptation
- CA-S1 Étant donné une réponse, quand je l'ouvre, alors la section « Ce qu'en dit la science » affiche l'indicateur (jauge/pictogramme + libellé), la justification, les sources, la date et l'origine (« par toi » / « proposé par l'IA ») ; si non évaluée : « Non évalué » + « Évaluer ».
- CA-S2 Étant donné « Évaluer » / « Mettre à jour », quand je choisis un niveau (liste des 7 niveaux avec une ligne d'explication chacun, y compris un exemple pour Établi et Hors science), écris une justification courte (facultative mais encouragée) et ajoute 0 à N sources (texte + lien facultatif), alors une **nouvelle évaluation** datée est enregistrée ; les précédentes restent dans « Historique de l'évaluation » et dans l'historique de la question.
- CA-S3 Étant donné une réponse évaluée puis dont le texte est modifié, quand je l'ouvre, alors l'évaluation porte la mention « évaluée avant la dernière modification du texte — à revoir ? ».
- CA-S4 Étant donné une réponse classée n°1 et évaluée « Débattu », quand je regarde le classement, alors rien n'a changé : le niveau scientifique **n'influe jamais** sur le classement ni sur le fil vert.
- CA-S5 Étant donné Approfondir avec « Ce qu'en dit la science » coché, quand j'analyse la réponse de l'IA, alors chaque ligne SCIENCE devient une carte « Ce qu'en dit la science — réponse n°X « … » » montrant : niveau proposé, niveau actuel, justification, sources marquées **« non vérifiée »**, l'avertissement « L'IA peut se tromper et **inventer des sources** : vérifie avant d'accepter », et les actions Rejeter / Modifier / Accepter. Accepter crée une évaluation `origine: 'ia'` (`'ia_modifiee'` si modifiée).
- CA-S6 Étant donné une source non vérifiée, quand je touche « Vérifier », alors une recherche web sur le titre de la source s'ouvre dans Safari ; « J'ai vérifié » marque la source vérifiée (nouvelle évaluation datée, rien n'est écrasé).
- CA-S7 Étant donné le fil vert, quand je le lis, alors chaque réponse n°1 évaluée porte son indicateur compact (pictogramme + libellé court) ; les non évaluées n'affichent rien.
- CA-S8 Étant donné le bas du fil vert, quand je le lis, alors un résumé « Ta vérité : 3 établies · 4 débattues · 5 hors science · 2 non évaluées… » (seulement les niveaux présents) s'affiche.
- CA-S9 Étant donné une réponse du fil vert évaluée « Contredit par les preuves » (par une nouvelle évaluation, ou parce qu'elle devient n°1), quand l'action est enregistrée, alors un **avertissement doux**, non bloquant, s'affiche (note sous la réponse dans le fil vert et sur sa fiche, et un message après l'action : « Cette réponse de ton fil vert va contre les preuves disponibles. Tu peux la garder : c'est ton choix. »). Aucun bandeau sur l'Accueil, aucune fenêtre bloquante.
- CA-S10 Étant donné une astuce, quand je l'ouvre, alors « Le pourquoi, selon la science » affiche le même indicateur, évaluable à la main de la même façon (CA-S2) ; il apparaît aussi en compact dans la liste des astuces.

### 3. Choix techniques
- Aucune dépendance nouvelle. Table `EvaluationScience` **AJOUT SEUL** (déjà dans le schéma v1), une cible générique (`reponse` ou `astuce`) pour ne faire qu'un composant, un formulaire et une logique.
- `Source = { texte: string, url?: string, verifiee: boolean }` : une citation libre suffit (« Goff, Galileo's Error, 2019 ») ; l'URL est facultative, seuls `http(s)` sont acceptés.
- Évaluation courante = la plus récente par `cibleId` ; « à revoir » = `creeLe` de l'évaluation < `creeLe` de la dernière `ReponseVersion`.
- **Écarté** : une note chiffrée (0-100 %) — fausse précision, et inapplicable aux questions de sens ; une évaluation automatique par l'IA sans validation — contraire au principe « l'IA propose, B décide » et dangereux (sources inventées) ; un niveau par **version** de texte — plus lourd, la marque « à revoir » suffit.

### 4. Architecture
- `domain/science.ts` : `NIVEAUX` (code, libellé, libellé court, explication, jauge 0-4 ou `null`), `evaluationCourante(cibleId, etat)`, `aRevoir(reponseId, etat)`, `resumeFilVert(reponsesFilVert, etat)`, `niveauDepuisTexte(s)` (pour le parseur).
- Reconnaissance des niveaux dans la réponse de l'IA (texte normalisé) : `etabli|consensus|certain` → `etabli` ; `bien soutenu|soutenu|solide` → `soutenu` ; `debat|controvers` → `debattu` ; `hypothese|speculatif` → `hypothese` ; `contredit|refute|faux|contraire` → `contraire` ; `hors|pas scientifique|philosoph|valeur` → `hors_science` ; sinon → la carte demande de choisir.
- Le prompt SCIENCE ajoute : « Évalue l'état des connaissances scientifiques sur chaque réponse, pas mon opinion. Si une réponse mêle un fait et un choix de valeurs, évalue la part factuelle et dis-le. Si la question relève des valeurs ou du sens, réponds Hors du champ de la science. »
- `ui/IndicateurScience.tsx` (tailles compacte et complète), `features/science/` (formulaire, historique, carte de proposition réutilisée par Approfondir).
- Export : `evaluationsScience` (union par id à la fusion).

### 5. Plan
Intégré au plan principal : **étape 10** (manuel, fil vert, résumé, avertissement), **étape 11** (cartes SCIENCE dans Approfondir), **étape 12** (astuces, manuel), **étape 13** post-MVP (IA pour les astuces, filtre par niveau, liste à réévaluer).
**Faut-il l'appliquer aux astuces ?** Oui, en version simple (manuel, même composant) : « pourquoi ça marche » est souvent une affirmation empirique (respiration et rythme cardiaque, effet de nommer une émotion), et c'est exactement là qu'une croyance fausse peut s'installer. Coût quasi nul grâce à la cible générique.

### 6. Risques & points d'attention
- **Fausse autorité** : l'indicateur est l'évaluation **de B** (éventuellement aidée par une IA), datée — pas un verdict officiel. L'interface affiche toujours l'origine et la date, et « non vérifiée » sur les sources proposées par l'IA.
- **Sources inventées** par les IA gratuites : avertissement sur chaque carte, consigne explicite dans le prompt, bouton « Vérifier ».
- **Confusion avec le fil vert ou les contradictions** : pas de vert, libellé texte toujours visible, code `contraire` distinct des liens « contredit ».
- **Biais d'auto-justification** : rien n'empêche de tout marquer « Établi » ; c'est assumé (outil personnel), l'historique garde la trace.

### 7. Déploiement
Aucun changement : livré avec les étapes 10 à 12 du MVP.

## Design

> Section du designer (2026-12-16). **Référence visuelle : `maquette/index.html`, validée par B.** Le CSS de la maquette (lignes 13 à 245) est repris presque tel quel dans `src/styles/tokens.css` et `src/styles/base.css` ; les écarts voulus sont listés en « Corrections par rapport à la maquette ». Les numéros de ligne renvoient à `maquette/index.html`. Schémas ASCII : `docs/schemas.md` (sections 2c et 10).

### D1. Utilisateurs et parcours
Un seul utilisateur, B, sur iPhone, souvent d'une main, parfois dehors ; parfois sur son ordinateur Linux.
1. **Noter vite** (le plus fréquent, < 5 s) : ouvrir l'appli → Accueil, le champ est en haut → taper ou dicter → « Ajouter » ou Entrée → toast « Ajoutée dans « Idées à trier » ». Le rangement se fait plus tard, à tête reposée.
2. **Réfléchir à une question** : Accueil → toucher une grande question → lire les réponses classées → « + Ajouter une réponse » (case « C'est ma réponse n°1 ») ou « Réordonner » → « Pourquoi ? » → (alerte si contradiction) → la n°1 apparaît en vert sur l'Accueil et dans le Fil vert.
3. **Relire ce que je pense** : onglet Fil vert → plan indenté des n°1 avec l'indicateur science → bandeau contradictions éventuel → toucher une réponse pour sa fiche (pourquoi, science, contradictions, historique) → bas de page : bilan et « Ta vérité ».
4. **Approfondir** : question ou réponse → « Approfondir » → 1/3 cocher, Copier, ouvrir claude.ai → (Safari) → revenir → 2/3 Coller, Analyser → 3/3 trier les cartes une par une → Terminer.

### D2. Navigation et écrans
- **4 onglets en bas**, toujours visibles sauf dans Approfondir (plein écran avec retour) : Accueil · Fil vert · Astuces · Chercher. Chaque onglet garde sa pile d'écrans ; toucher l'onglet actif revient à sa racine (maquette l. 977-982).
- Écrans en pile (en-tête avec retour) : Idées à trier, Question, Historique, Réponse, Fil vert « branche », Contradictions, Astuce, Sauvegarde, Réglages, Approfondir.
- **Feuilles du bas** (jamais d'écran pour un formulaire) : ajout/modification, Réordonner, « Pourquoi ? », sélecteurs (réponse, question, astuce), évaluation science, menu « … ». **Fenêtre centrée** uniquement pour ce qui demande une décision : alerte de contradiction, confirmations destructrices.
- Écrans et hiérarchie : voir `docs/schemas.md` (sections 1 à 9, tranchées par la maquette) ; les ajouts de ce document sont en sections 2c et 10.

### D3. Jetons (`src/styles/tokens.css`, maquette l. 14-30)
Couleurs (clair / sombre, via `prefers-color-scheme`) :

| Jeton | Clair | Sombre | Usage |
|---|---|---|---|
| `--bg` | `#F4F3EE` | `#111311` | fond d'écran, en-tête, pied |
| `--surface` | `#FFFFFF` | `#1B1E1B` | cartes, feuilles, barre d'onglets, champs |
| `--surface2` | `#ECEAE3` | `#252925` | notes, étiquettes, texte du prompt, citations |
| `--texte` | `#1B1D1A` | `#ECEDE7` | texte principal |
| `--doux` | `#5A5E56` | `#A9ADA4` | texte secondaire, « Je ne sais pas encore », pictogramme Hors science |
| `--ligne` | `#DDDAD0` | `#323732` | séparateurs **décoratifs** uniquement |
| `--vert` | `#1D7444` | `#6BD196` | **fil vert seulement** (n°1 dans le fil vert, pastille, onglet Fil vert actif) |
| `--vert-fond` / `--vert-fil` | `#E3F1E8` / `#9CCBAE` | `#163022` / `#2F6B47` | fond de la ligne n°1, filet des sous-questions du fil vert |
| `--accent` | `#2A4A7A` | `#A9C2EE` | actions, liens, focus, **jauge science** |
| `--accent-fond` / `--sur-accent` | `#E6ECF5` / `#FFFFFF` | `#1F2A3D` / `#0D1726` | « Aussi sous », surlignage ; texte sur bouton principal |
| `--alerte` / `--alerte-fond` | `#8A4300` / `#FDF0DE` | `#F2B872` / `#33250F` | contradictions, sauvegarde en retard, « Contredit par les preuves » |
| `--danger` | `#A8261C` | `#FF9086` | supprimer, écarter, erreurs de champ |
| **`--bord-champ`** (nouveau) | `#83867D` | `#6E736B` | bordure des champs, interrupteur éteint (≥ 3:1, WCAG 1.4.11) |
| **`--jauge-vide`** (nouveau) | `#C3C9D4` | `#3D4656` | barres vides de la jauge science |

**Contrastes vérifiés (calcul WCAG, 2026-12-16)** — texte normal, minimum AA 4,5:1 :
- Clair : `--texte` 14,1 à 17,0 sur tous les fonds ; `--doux` 5,5 (sur `--surface2`) à 6,6 ; `--vert` 4,8 (sur `--surface2`) à 5,8 ; `--accent` 7,4 à 8,9 ; `--alerte` 6,0 à 7,3 ; `--danger` 5,9 à 7,1. Fonds testés : `--bg`, `--surface`, `--surface2`, `--vert-fond`, `--alerte-fond`, `--accent-fond`.
- Sombre : `--texte` ≥ 12,1 ; `--doux` ≥ 6,2 ; `--vert` ≥ 7,6 ; `--accent` ≥ 7,9 ; `--alerte` ≥ 8,0 ; `--danger` ≥ 6,5.
- `--sur-accent` sur `--accent` : 8,9 (clair) / 10,0 (sombre). Chiffre de rang n°1 (`--surface` sur `--vert`) : 5,8 / 9,0. Toast (`--bg` sur `--texte`) : 15,3 / 15,9.
- Non-texte (3:1) : `--bord-champ` 3,7 sur `--surface`, 3,3 sur `--bg` (clair) ; 3,5 / 3,9 (sombre). Barre pleine de la jauge contre barre vide : 5,3 (clair et sombre). `--ligne` (1,4:1) et `--jauge-vide` (1,4 à 2:1) ne portent **aucune information seule** : la jauge est toujours accompagnée de son libellé texte.

Typographie (maquette l. 32-35, 78-85) : police système (`-apple-system, system-ui…`), `html { font: -apple-system-body }` pour suivre la taille de texte iOS ; **toutes les tailles en `rem`** ; interligne 1.4.
| Rôle | Taille | Graisse |
|---|---|---|
| Titre d'en-tête (`.entete h1`) | 1.35rem | 700 |
| Titre de page (`.titre-page`) | 1.5rem, interligne 1.2 | 700 |
| Grand texte de réponse (`.grand-texte`) | 1.375rem | 700 |
| Texte de question/réponse en liste (`.lq`, `.rep-texte-btn`) | 1.0625rem | 600 |
| Corps | 1rem | 400 |
| Secondaire (`.petit`) | .875rem | 400 |
| Titre de section (`.section-titre`, `.etiquette`) | .8125rem, MAJUSCULES, espacement .06em | 700 |
| Onglets | .75rem | 500 (700 actif) |
| Champs de saisie | `max(16px, 1rem)` (évite le zoom iOS) | 400 |

Espacements : grille de 4 px. Marges d'écran 16 px (+ safe areas) ; 16 px entre blocs (`.defile > * + *`) ; 14 px entre éléments d'une feuille ; 8-10 px dans une rangée de boutons ; remplissage de carte 16 px.
Rayons : `--rayon` 14 px (cartes, bandeaux) ; 12 px (boutons, champs, notes) ; 20 px (feuilles) ; 999 px (étiquettes, interrupteur) ; 50 % (pastilles, rangs).
Ombres : `--ombre` uniquement pour le cadre grand écran ; toast `0 6px 24px rgba(0,0,0,.25)` ; pas d'ombre sur les cartes (bordure `--ligne`).
Mouvement : fondu du voile 150 ms, montée des feuilles 200 ms, toast 200 ms ; tout est coupé par `prefers-reduced-motion: reduce` (l. 243-245).

### D4. Composants (`src/ui/`)
Chaque composant reprend la classe CSS de la maquette indiquée. Les cibles tactiles font **au moins 44×44 px** partout.

| Composant | Maquette | Règles |
|---|---|---|
| **Barre d'onglets** `Onglets` | CSS l. 70-76, rendu l. 961-967, icônes l. 277-292 | Grille 4 colonnes, hauteur 56 px + `env(safe-area-inset-bottom)`. `<nav aria-label="Navigation principale">`, onglet actif `aria-current="page"`, couleur `--accent` (`--vert` pour Fil vert), graisse 700 : l'état actif ne repose pas que sur la couleur. Icône 24 px `aria-hidden`, libellé texte toujours visible. |
| **En-tête** `Entete` | CSS l. 56-64, `entete()` l. 503-508 | Hauteur min. 52 px. À gauche « ‹ Nom de l'écran précédent » (coupé à 20 caractères, `aria-label="Retour : <nom complet>"`), au centre le titre (`h1` focusable, `tabindex="-1"`), à droite une action (« Approfondir », icône Sauvegarde, compteur d'étape). **Ajouter `padding-top: env(safe-area-inset-top)`** (dans la maquette, c'est le bandeau de maquette qui le porte, l. 52). |
| **Fil d'Ariane** | CSS l. 131-133, logique l. 569-571, 594 | `<nav aria-label="Fil d'Ariane"><ol>` ; « Accueil › … › 2 derniers » au-delà de 3 niveaux ; libellés courts ; texte `--doux` .875rem, retour à la ligne autorisé (jamais de défilement horizontal). En MVP non cliquable (le bouton retour suffit) ; si on le rend cliquable, chaque élément doit faire 44 px de haut. |
| **Carte de question** (Accueil, sous-questions) | `.carte-q` l. 125-127 (rendu l. 528) ; `.ligne-lien` l. 111-114 (`lienQ` l. 510) | Un seul bouton par ligne : texte de la question (600), dessous sa n°1 (pastille + texte vert) ou « ? Je ne sais pas encore » (italique `--doux`), chevron à droite. Liste dans une `.carte.liste` avec séparateurs. |
| **« Aussi sous »** | `.aussi` l. 134-136, rendu l. 596-598 | Bouton pleine largeur, bordure pointillée `--accent`, fond `--accent-fond`, icône ↔. |
| **Ligne de réponse numérotée** | `.rep`, `.rang` l. 90-92, 138-148 ; rendu l. 574-589 | Rang dans un cercle de 28 px (`aria-hidden`), rang n°1 plein vert si la question est dans le fil vert (sinon cercle `--accent` plein et pas de fond vert : voir D6), « ? » en cercle pointillé. Texte = bouton (ouvre la réponse) avec préfixe lu par VoiceOver « Réponse n°2 : » / « Réponse n°1, dans ton fil vert : ». Ligne méta `.rep-meta` : astuces · contradictions (`⚠` orange si active) · **indicateur science compact**. Bouton « ▸ Sous-questions (N) » avec `aria-expanded`. La ligne n°1 a le fond `--vert-fond` et un filet gauche de 4 px. |
| **Pastille du fil vert** | `.point` l. 88, `point()` l. 496 ; `.pt-jsnp` l. 89 | Disque `--vert` de 0,62 em, toujours suivi du texte vert et d'un texte masqué « Fil vert : » pour VoiceOver. « Je ne sais pas encore » : cercle pointillé `--doux` avec « ? ». Jamais de pastille verte hors fil vert. |
| **Bandeau d'alerte** | `.alerte` l. 116-119 ; rendu l. 515-519, 534 | Fond `--alerte-fond`, texte et icône triangle `--alerte`, phrase en 600, un seul bouton d'action à bordure (`Voir`, `Sauvegarder`, `Mettre à jour`, `Comment installer`). Ordre en haut de l'Accueil : Safari > Mise à jour > Contradictions > Sauvegarde. `role="status"` pour ceux qui apparaissent en cours d'usage (mise à jour), rien pour ceux affichés au chargement. |
| **Feuille du bas** `Feuille` | `.voile`, `.feuille` l. 215-232 ; `ouvrirFeuille`/`fermerFeuille` l. 1001-1017 | `role="dialog"`, `aria-modal="true"`, `aria-labelledby` sur son `h2`. Arrière-plan `inert`. Focus : premier champ (`data-focus`) sinon le titre ; au fermeture, retour sur l'élément d'origine. Fermeture : Annuler, toucher le voile, Échap — **sauf feuilles « bloquantes »** (Réordonner, « Pourquoi ? », alerte). Hauteur max 92 % (`.grande` = 92 % fixe pour les sélecteurs) ; `padding-bottom` + safe area. **Clavier iOS** : hauteur limitée par `visualViewport.height` et bouton de validation dans l'en-tête de la feuille ou collé en bas, jamais caché. |
| **Formulaire** | `formulaire()` l. 1022-1033 ; `.lab`, `.champ`, `.erreur-champ` l. 122-123, 224-225 | Libellé visible au-dessus de chaque champ, « (facultatif) » en `--doux`. Validation à l'envoi : message « À remplir. » sous le champ (`--danger`), `aria-invalid`, `aria-describedby` vers le message, focus sur le premier champ en erreur. Boutons « Annuler » / action principale côte à côte. |
| **Fenêtre d'alerte (contradiction)** | `.alerte-titre`, `.citation-rep` l. 233-235 ; `alerteContradiction()` l. 1088-1096 | Fenêtre centrée `role="alertdialog"`, bloquante. Titre avec triangle `--alerte`. Les deux réponses dans deux blocs `--surface2` (texte vert + question en `--doux`). Trois boutons pleine largeur, dans cet ordre : « Garder les deux, je tranche plus tard » (principal, focus initial), « Revoir « … » », « Annuler mon changement » (`--danger`). |
| **Confirmation** | `confirmer()` l. 1034-1037 | Fenêtre centrée ; focus sur « Annuler » ; bouton destructif en `--danger`. |
| **Toast** | `.toast` l. 239-241 ; `toast()` l. 1018, `#toast` l. 257 | En haut, sous l'en-tête, `role="status"` `aria-live="polite"`, non interactif. Durée : **4 s, + 60 ms par caractère au-delà de 40, plafond 8 s** (la maquette fait 2,8 s : trop court pour les phrases longues). Une information importante n'est jamais *seulement* dans un toast. |
| **Annonce VoiceOver** | `#annonce` l. 258, `annoncer()` l. 1019 | Zone `aria-live="assertive"` masquée pour les changements sans focus (nouveau rang dans Réordonner). |
| **Champ de saisie express** | `.saisie` l. 122-124 ; rendu l. 535-539 ; Entrée l. 1297 ; envoi l. 1254-1258 | `<textarea rows="2" lang="fr" enterkeyhint="done">` avec `<label class="sr">Noter une idée ou une question</label>`, texte d'aide « Le micro du clavier marche aussi. », bouton « Ajouter » principal. Entrée = ajouter, Maj+Entrée = retour à la ligne. Vide → focus reste dans le champ + toast « Écris d'abord une idée ». Succès → champ vidé, focus conservé (pour enchaîner), toast. **Pas d'autofocus** à l'ouverture de l'appli (le clavier masquerait l'Accueil). |
| **Case « C'est ma réponse n°1 »** (nouveau, CA-19) | `.case` l. 195-196 | Voir D7. |
| **Cartes Accepter / Rejeter** (Approfondir 3/3) | `.prop`, `.prop-entete`, `.prop-texte`, `.prop-faite` l. 206-212 ; `carteProp()` l. 891-903 | En-tête : type (MAJUSCULES `--doux`) + « k sur n ». Texte proposé en 600, source citée, destination (« Se rangera sous… »), « Modifier le texte ». Rangée « Rejeter » (secondaire) / « Accepter » (principal) — « Marquer contredit » pour une contradiction. Une fois décidée, la carte se replie en une ligne « Acceptée ✓ / Rejetée — texte » + « Annuler », et le focus passe sur « Annuler ». « existe déjà » : étiquette `--surface2` en haut de la carte, « Rejeter » devient le bouton principal. Pied collant « Terminer (N acceptées) » (`.pied` l. 213). Carte SCIENCE : D9.5. |
| **Réordonner ↑/↓** | `.ro-liste`, `.btn-fleche`, `.ro-ecart` l. 226-232 ; `rendreReord()` l. 1054-1070 ; `roBouger` l. 1156-1164 | Feuille grande et bloquante. En-tête : « Annuler » · titre · « Terminé » (principal). Chaque ligne : rang, texte, « Écarter » (texte `--danger`, absent sur « Je ne sais pas encore »), deux flèches 44×44 avec `aria-label="Monter « … »"` / `"Descendre « … »"`, `disabled` aux extrémités. Après un déplacement : le focus suit la ligne (passe à l'autre flèche si on atteint un bord) et le nouveau rang est annoncé (« … est maintenant en position 2, n°2 »). Pas de glisser-déposer (geste peu fiable et inaccessible). |
| **Zone « Écartées »** | `.ecart-li` l. 149-150 ; rendu l. 604-607 ; dans Réordonner « Seront écartées » + « Garder » l. 1067 | Sous la liste des réponses, bouton « ▸ Écartées (N) » (`aria-expanded`), replié par défaut, absent si N = 0. Déplié : phrase « Gardées pour l'historique, hors du classement. », chaque réponse barrée en `--doux` (ouvre la fiche) + bouton « Rétablir » → toast « Rétablie en dernier du classement ». |
| **Interrupteur** | `.interrupteur` l. 199-203 | `<input type="checkbox" role="switch">` dans un `<label>` 44 px+. Voir corrections (couleur). |
| **Historique** | `.histo`, `.avant-apres`, `.citation` l. 159-165 ; `entreeHisto()` l. 613-620 | Date en gras · type ; avant → après en deux colonnes ; ancien texte dans `<details>` ; raison en citation. |
| **Sélecteur (réponse/question/astuce)** | `choisirReponse()`, `listeChoix()` l. 1039-1051 | Feuille grande, champ de recherche (focus), réponses du fil vert en premier (pastille), 25 résultats max, « Aucune réponse trouvée. ». |
| **Indicateur science** | (nouveau) | Voir D9. |

### D5. États
| Écran | Vide | Chargement | Erreur |
|---|---|---|---|
| Démarrage | — | Les données sont locales : rien pendant 300 ms, puis « Chargement… » centré (`--doux`). Pas de squelette. | IndexedDB inaccessible (navigation privée, quota) : écran plein « Impossible d'ouvrir tes données sur cet appareil » + cause probable + « Réessayer ». **Ne jamais afficher l'Accueil vide dans ce cas** (B croirait ses données perdues). |
| Accueil | Premier lancement : les 14 grandes questions avec « ? Je ne sais pas encore » ; carte « Idées à trier (0) · Rien à trier ». | — | Échec d'écriture (toutes actions) : la feuille reste ouverte, texte conservé, message « Pas enregistré. Réessaie. » (`role="alert"`). |
| Idées à trier | `.note` « Rien à trier. Les idées notées sur l'Accueil arrivent ici. » (l. 563) | — | — |
| Question | Aucune réponse : seule la ligne « ? Je ne sais pas encore », puis un bouton plein « + Écrire ta première réponse » ; « Réordonner » masqué tant qu'il y a moins d'une réponse. Pas d'Écartées : zone absente. | — | Question supprimée entre-temps : « Cet élément n'existe plus. » + retour (l. 509). |
| Réponse | « Pourquoi j'y crois » : « Pas encore écrit. » ; « Contredit (0) » : « Aucune contradiction marquée. » ; science : « Non évalué » + « Évaluer ». | — | idem Question |
| Historique | « Rien n'a encore changé depuis la création. » | — | — |
| Fil vert | Tout en « ? » : l'arbre s'affiche quand même + note « Ton fil vert se remplit quand tu mets une réponse en n°1. » | — | Boucle après fusion : renvoi « ↔ déjà développée sous … » (jamais d'erreur visible). |
| Contradictions | `.note` « Aucune contradiction dans ton fil vert. » | — | — |
| Astuces | « Pas encore d'astuce. » + « + Astuce » ; filtre sans résultat : « Aucune astuce pour « … ». » | — | — |
| Chercher | Champ vide : note d'aide (l. 776) ; sans résultat : « Rien trouvé pour « … » » + « L'ajouter en idée » | — | — |
| Sauvegarde | Jamais exporté : « Jamais sauvegardé » en `--alerte`. | Export en cours : bouton désactivé « Préparation… » | Fichier invalide / version plus récente : bandeau `role="alert"` avec la raison, « Rien n'a été modifié ». Partage annulé par l'utilisateur : rien (pas d'erreur). |
| Approfondir | — | Analyse : instantanée, pas d'état | Format non reconnu : bandeau `role="alert"` + « Recopier le texte (1/3) », texte collé conservé (l. 930) ; presse-papiers refusé : toast « Appui long dans le champ → Coller ». |

**Hors ligne** : l'appli fonctionne entièrement hors ligne ; aucun état « hors ligne » sauf « Ouvrir claude.ai / ChatGPT » et « Vérifier » (sources), qui ouvrent Safari (Safari affiche sa propre erreur). Ajouter sous ces boutons, seulement si `navigator.onLine === false` : « Pas de connexion : tu pourras ouvrir le site plus tard, ton texte reste copié. »
**Désactivé** : attribut `disabled` natif, opacité .35 (l. 103), jamais un bouton désactivé sans explication visible à côté (ex. « Accepter » d'une carte science sans niveau : « Choisis d'abord un niveau »).
**Focus** : `:focus-visible` = contour 3 px `--accent`, décalage 2 px (l. 38) ; champs : contour 3 px décalage 0 (l. 123). À chaque changement d'écran, le focus va sur le titre `#titre-ecran` (`tabindex="-1"`, l. 970) ; au retour, la position de défilement est restaurée (l. 959, 969).

### D6. Règles de couleur (non négociables)
- **Le vert ne signifie qu'une chose : « dans mon fil vert ».** Une réponse n°1 d'une question **hors fil vert** (branche non retenue) a un rang plein `--accent` et pas de fond vert.
- **L'orange (`--alerte`)** : quelque chose demande attention (contradiction, sauvegarde, « Contredit par les preuves »). Contradiction = **triangle** ; science contraire = **croix dans la jauge**. Jamais l'un pour l'autre.
- **Le bleu (`--accent`)** : actions et jauge science (une mesure neutre).
- Aucune information portée par la couleur seule : pastille + texte masqué, rang + préfixe VoiceOver, jauge + libellé.

**Corrections par rapport à la maquette** (à appliquer en codant) :
1. `.interrupteur input:checked` (l. 202) est en `--vert` → **`--accent`** ; piste éteinte en `--bord-champ` (et non `--ligne`, invisible) ; bouton rond en `--surface` (sinon blanc sur bleu clair en mode sombre).
2. `mark` (surlignage de recherche, l. 85) en `--vert-fond` → **`--accent-fond`** + graisse 700.
3. « Acceptée ✓ » (`.prop-faite .ok`, l. 212) et « oui ✓ » de la Sauvegarde (l. 820, classe `.n1`) en vert → **`--texte`** + ✓.
4. Bordure des champs (`.champ`, `.saisie textarea`, `.champ-recherche`, l. 122, 187) `--ligne` (1,4:1) → **`--bord-champ`** (≥ 3:1).
5. Safe area du haut sur `.entete` (et sur le toast, déjà fait l. 240), pas sur un bandeau.
6. Toast : durée variable (D4).
7. Cadre grand écran (l. 45-48) : ne **pas** reprendre l'aspect « téléphone dans un cadre » (voir D10).

### D7. Formulaire « Nouvelle réponse » avec « C'est ma réponse n°1 » (CA-19)
Feuille (maquette l. 1151-1152, + la case) ; schéma : `docs/schemas.md` §2c.
- Champs : « Réponse » (textarea 2 lignes, requis, focus), « Pourquoi j'y crois » (facultatif), puis la case.
- **Case** `.case` (≥ 44 px, case native 22 px, `accent-color: var(--accent)`) : libellé « **C'est ma réponse n°1** », aide sous le libellé (`aria-describedby`) :
  - question sans aucune réponse (ni classée ni écartée) → **cochée** ; aide : « Ta première réponse passe devant « Je ne sais pas encore ». Décoche si elle ne te convainc pas encore. »
  - sinon → **décochée** ; aide décochée : « Elle arrivera en dernier (n°N). Tu pourras la classer avec Réordonner. » ; aide cochée : « Elle passera devant « … » (ta n°1 actuelle). »
- Bouton « Ajouter ». Toast selon CA-19. L'historique affiche **une seule entrée** « réponse ajoutée en n°1 » (pas « ajoutée » + « classement changé »).
- Même case dans « Ranger en réponse » depuis une idée (voir Questions D12-1). Jamais dans Approfondir (l'IA ne touche pas au classement).

### D8. Accessibilité (WCAG 2.2 AA)
- **VoiceOver** : chaque écran a un `h1` (visible ou `.sr`) qui reçoit le focus ; landmarks `header`, `main`, `nav` ; icônes décoratives `aria-hidden="true" focusable="false"` ; boutons-icônes avec `aria-label` ; `aria-expanded` sur tout ce qui déplie ; `aria-current="page"` sur l'onglet ; préfixes masqués (« Fil vert : », « Réponse n°2 : », « Science : ») ; listes numérotées en `<ol>`. Ordre de lecture = ordre visuel.
- **Cibles** ≥ 44×44 px (boutons, lignes, flèches, cases, onglets 56 px) ; 8 px entre deux cibles voisines.
- **Safe areas** : `viewport-fit=cover` ; `env(safe-area-inset-*)` sur en-tête (haut), marges latérales (`.defile`, `.entete`, `.pied`, `.feuille`), barre d'onglets et pied (bas). Manifeste `display: standalone` ; `apple-mobile-web-app-status-bar-style: black-translucent` (le contenu passe sous la barre d'état, d'où le `padding-top` de l'en-tête) ; `theme-color` clair/sombre (l. 7-8).
- **Taille du texte** : `font: -apple-system-body` + `rem` partout ; tester à la plus grande taille iOS (hors tailles d'accessibilité) et à 200 % sur ordinateur : tout passe à la ligne, rien n'est coupé sauf les libellés de retour (ellipsis + `aria-label` complet). Les onglets peuvent passer sur 2 lignes.
- **`prefers-reduced-motion`** : aucune animation ni transition (l. 245), défilement non animé.
- **Clavier (ordinateur)** : tout est atteignable à Tab, Échap ferme les feuilles non bloquantes, Entrée valide ; le piège de focus est assuré par `inert` sur l'arrière-plan.
- **Mode sombre** automatique ; `forced-colors: active` : jauge en `CanvasText` (barres pleines) / contour `CanvasText` (barres vides).

### D9. « Ce qu'en dit la science » : l'indicateur (fonctionnalité 2)
Schémas : `docs/schemas.md` §10. Composant unique `ui/IndicateurScience.tsx` : `<IndicateurScience niveau taille="compacte|detaillee" />`.

**D9.1 Le glyphe.** Un SVG de 24×16 (compact : 22×12) placé avant le libellé :
- **Jauge** = 4 barres verticales **de même hauteur** (pas des barres croissantes : on les confondrait avec le réseau), 4 px de large (compact 4×12), 2 px d'écart, rayon 1 px. Barres pleines `--accent`, vides `--jauge-vide`.
- **Hors science** : pictogramme **bulle de pensée** (contour 2 px, `--doux`, 16 px) **à la place** de la jauge — jamais une jauge à 0.
- **Contredit** : **croix** 2 px `--alerte` superposée à la jauge vide (les 4 barres en `--jauge-vide`, la croix les barre) ; libellé `--alerte`.
- Jamais de vert, jamais d'animation.

| Code | Glyphe | Libellé détaillé | Libellé compact | Couleur du libellé |
|---|---|---|---|---|
| `etabli` | ▮▮▮▮ | Établi | Établi | `--texte` |
| `soutenu` | ▮▮▮▯ | Bien soutenu | Soutenu | `--texte` |
| `debattu` | ▮▮▯▯ | Débattu | Débattu | `--texte` |
| `hypothese` | ▮▯▯▯ | Hypothèse | Hypothèse | `--texte` |
| `contraire` | ✕ sur ▯▯▯▯ | Contredit par les preuves | Contredit | `--alerte`, 600 |
| `hors_science` | bulle | Hors du champ de la science | Hors science | `--doux` |
| `non_evalue` | ▯▯▯▯ en pointillé (détaillé seulement) | Non évalué | *(rien)* | `--doux` |

VoiceOver : glyphe `aria-hidden` ; texte masqué « Science : » devant le libellé visible → « Science : Débattu ». Le libellé est **toujours** affiché (lisible sans couleur, en niveaux de gris, en `forced-colors`).

**D9.2 Variante compacte** (une ligne, .875rem, hauteur de ligne normale, non interactive — c'est la ligne parente qui est cliquable) :
- **Fil vert** (CA-S7) : sur une 2e ligne sous le texte vert de la n°1, alignée sur le texte (`padding-left` 26 px comme `.fv-r`) ; rien si non évaluée. Pour `contraire` dans le fil vert, libellé **long** « Contredit par les preuves » (c'est la note d'avertissement de CA-S9, voir D9.7).
- **Vue question** : dans `.rep-meta`, après astuces et contradictions, séparé par « · ».
- **Liste des astuces** (CA-S10) : dans la ligne des déclencheurs.
- Pas dans les résultats de recherche ni les sélecteurs (bruit).

**D9.3 Variante détaillée** (fiche réponse, CA-S1) : carte « CE QU'EN DIT LA SCIENCE », placée **juste après « Pourquoi j'y crois »**.
1. Ligne principale : glyphe 24×16 + libellé détaillé en 1.0625rem 600.
2. Une ligne d'explication du niveau en `--doux` (texte de `NIVEAUX`), surtout utile pour Hors science : « La science ne peut pas trancher : c'est une question de valeurs ou de sens. Ce n'est ni faux, ni faible. »
3. Justification en citation (`.citation`).
4. **Sources** : liste ; chaque source = texte (lien `http(s)` facultatif, `rel="noopener noreferrer"`, `target="_blank"`) ; si non vérifiée : étiquette « non vérifiée » (`.tag`, `--surface2`, texte `--doux`, icône « ? ») + bouton « Vérifier » (ouvre une recherche web sur le texte de la source dans Safari) puis, après retour, « J'ai vérifié » (nouvelle évaluation datée). Vérifiée : « ✓ vérifiée » en `--texte`.
5. Pied : « par toi » / « proposé par l'IA » / « proposé par l'IA, modifié par toi » · date (« 12 déc. 2026 »).
6. **« À revoir »** (CA-S3) : bandeau interne `--surface2` avec icône ↻ : « Évaluée avant la dernière modification du texte — à revoir ? » + « Mettre à jour ».
7. Bouton « Mettre à jour » (ou « Évaluer » si non évalué), aligné à droite comme « Modifier » (l. 647).
8. « ▸ Historique de l'évaluation (N) » (`aria-expanded`, replié) : liste date · glyphe compact · libellé · origine, justification en `<details>`.
- **Non évalué** : glyphe pointillé + « Non évalué » + phrase « Est-ce établi par la science, débattu, ou hors de son champ ? » + bouton « Évaluer » (principal).
- **Astuce** (CA-S10) : même carte, titre « LE POURQUOI, SELON LA SCIENCE », sous « Pourquoi ça marche ».

**D9.4 Feuille d'évaluation** (CA-S2) — grande feuille, bloquante si quelque chose a été saisi. En-tête « Annuler » · « Ce qu'en dit la science » · « Enregistrer » (principal, toujours visible au-dessus du clavier).
- Rappel du texte évalué (citation, 2 lignes max).
- `<fieldset><legend>Niveau</legend>` : **7 boutons radio** natifs en grandes lignes (≥ 56 px) : glyphe + libellé (600) + une ligne d'explication `--doux` ; exemples : Établi « Ex. : le feu brûle la peau. », Hors science « Ex. : la vie a-t-elle un sens ? ». Ordre : Établi, Bien soutenu, Débattu, Hypothèse, Contredit par les preuves, *(séparateur)* Hors du champ de la science, Non évalué (« remettre à zéro »). Présélection : le niveau actuel (ou aucun si non évalué → « Enregistrer » désactivé avec « Choisis un niveau »).
- « Justification » (textarea 3 lignes, facultatif ; aide « Une ou deux phrases : sur quoi tu t'appuies. Si la réponse mêle un fait et un choix de valeurs, évalue le fait. »).
- « Sources » (facultatif) : chaque source = champ « Auteur, titre, année » + champ « Lien (facultatif) » (`type="url"`, `inputmode="url"`) + bouton « Retirer » (44 px, `aria-label="Retirer la source 2"`) ; « + Ajouter une source ». Erreur : « Le lien doit commencer par https:// ou http:// ».
- Note `--doux` : « Ton évaluation est datée. L'ancienne reste dans l'historique. »
- Après « Enregistrer » : toast « Évaluation enregistrée » ; si `contraire` et la réponse est dans le fil vert → message de D9.7 à la place.

**D9.5 Carte SCIENCE dans Approfondir 3/3** (CA-S5) — même gabarit que les autres cartes (`.prop`) :
- En-tête « CE QU'EN DIT LA SCIENCE » · « k sur n » ; dessous « Réponse n°X : « … » » (600).
- Deux lignes comparées : « Proposé : [glyphe] Débattu » / « Actuel : [glyphe] Hypothèse · 3 nov. » (ou « Actuel : Non évalué »). Si identiques : « Même niveau que maintenant » (accepter met à jour justification, sources et date).
- Justification en citation ; sources avec étiquette « non vérifiée » + « Vérifier » ; « Sources : aucune » si vide.
- Avertissement (note `--surface2`, icône info, pas orange — il est répété sur chaque carte, l'orange s'userait) : « L'IA peut se tromper et **inventer des sources** : vérifie avant d'accepter. »
- « Modifier » (ouvre la feuille D9.4 pré-remplie → origine `ia_modifiee`) ; « Rejeter » / « Accepter ».
- **Niveau non reconnu** : « Niveau non reconnu : « … » » + « Choisir le niveau » (ouvre D9.4) ; « Accepter » désactivé avec l'explication. **Numéro de réponse non reconnu** : sélecteur « À quelle réponse ? » (liste des réponses numérotées de la question).
- Repliée après décision : « Acceptée ✓ — Réponse n°X : Débattu » + « Annuler ».

**D9.6 Résumé « Ta vérité »** (CA-S8) — carte en bas du fil vert, sous le bilan :
- Titre « TA VÉRITÉ » + sous-titre `--doux` « Ce qu'en dit la science sur tes N réponses du fil vert ».
- **Une ligne par niveau présent** (liste, pas une phrase : plus lisible et mieux lu par VoiceOver), dans l'ordre Établi → Non évalué : glyphe compact + « 3 établies », « 4 bien soutenues », « 2 débattues », « 1 hypothèse / 2 hypothèses », « 1 contredite par les preuves », « 5 hors science », « 2 non évaluées ». Chiffres en `tabular-nums`, alignés à droite.
- Non interactif au MVP (le filtre par niveau est à l'étape 13 ; à ce moment-là, chaque ligne deviendra un bouton 44 px).
- Fil vert vide : carte absente.

**D9.7 Avertissement doux** (CA-S9) — jamais bloquant, jamais sur l'Accueil :
- **Après l'action** (évaluation `contraire` d'une réponse du fil vert, ou réponse `contraire` qui devient n°1) : toast long (8 s) « Cette réponse de ton fil vert va contre les preuves disponibles. Tu peux la garder : c'est ton choix. »
- **Fil vert** : l'indicateur compact en libellé long « ✕ Contredit par les preuves » sous la réponse (D9.2), rien de plus.
- **Fiche réponse** (si dans le fil vert) : en haut de la carte science, note avec filet gauche 3 px `--alerte` sur `--surface2`, texte `--texte` : « Cette réponse de ton fil vert va contre les preuves disponibles. Tu peux la garder : c'est ton choix. »
- Ton : constat, pas de reproche ; pas d'icône triangle (réservée aux contradictions).

### D10. Responsive
- **Mobile d'abord** (320 à 430 px) : une colonne, onglets en bas. À 320 px (iPhone SE en zoom) : la rangée « Question / Réponse / Astuce / ⋯ » des idées passe sur 2 lignes (`flex-wrap`, l. 104), rien ne déborde.
- **≥ 720 px** (ordinateur, iPad) : colonne de contenu centrée `max-width: 680px`, fond `--bg` sur toute la largeur ; barre d'onglets centrée sur la même largeur ; feuilles du bas → fenêtres centrées `max-width: 560px` ; pas de cadre de téléphone (le cadre arrondi de la maquette est un artifice de présentation). Survol : fond `--surface2` sur les lignes cliquables.
- Paysage téléphone : identique au portrait, safe areas latérales respectées.

### D11. Ce que le développeur reprend tel quel
Le CSS l. 13-245 (avec les corrections D6), les icônes l. 277-292 (+ nouvelles : bulle de pensée, ↻, info, lien externe), les textes de l'interface, la logique de focus/annonces (l. 970, 1001-1019, 1148, 1156-1164). **Ne pas reprendre** : `innerHTML` et la délégation d'événements (React), le bandeau de maquette, les boutons « Simuler » (`.btn-simu`), l'ancien format du prompt (l. 833-854, remplacé par celui de la SPEC §4).

### D12. Questions et points ouverts pour B
1. « Ranger en réponse » depuis une idée (CA-3) : le designer propose la **même case** « C'est ma réponse n°1 » (même règle de cochage). Sinon une idée rangée comme première réponse d'une question arriverait derrière « Je ne sais pas encore », incohérent avec CA-19.
2. « Vérifier » une source : ouvrir **Google Scholar** (le plus utile pour savoir si un article existe) ou un moteur généraliste plus respectueux de la vie privée (DuckDuckGo) ? Proposition : Google Scholar.
3. Pictogramme « Hors science » : **bulle de pensée** proposée (« ça se pense, ça ne se mesure pas »). Alternative : une balance (« question de valeurs »).

## Journal
- 2026-12-15 [chef de projet] Verdict critique-idees : ⚠️ à retravailler. Risque de refaire Apple Notes ; la valeur est de retrouver au bon moment, faire remonter, et garder un historique daté des pensées ; risque de perte de données (stockage local PWA sur iOS) ; risque d'abandon.
- 2026-12-15 [chef de projet] Décisions de B : pas de test préalable dans Apple Notes ; priorité aux Théories + fil vert + contradictions + arbre ; astuces liées aux théories ; solution gratuite et sans macOS ; IA acceptée (avec avertissement sur les données envoyées).
- 2026-12-15 [architecte] SPEC initiale : PWA React/Vite/Dexie/MiniSearch, synchro par export/import avec fusion, fil vert algorithmique sans IA, IA (Claude Haiku 5.5, clé locale) en post-MVP. Plan en 10 étapes MVP + 4 post-MVP. CLAUDE.md créé.
- 2026-12-15 — Décisions de B sur la proposition de l'architecte : stack PWA et périmètre OK (IA et synchro auto après le MVP) ; hébergement **GitHub Pages** ; rappel de sauvegarde à 7 jours OK ; grandes questions de départ OK, mais il doit pouvoir **en ajouter autant qu'il veut** ; fil vert = « la vérité, le flux d'information de notre monde ». **Nouvelle demande** : l'arbre doit alterner Question → plusieurs Réponses (il choisit celle qui lui convient → fil vert) → chaque réponse ouvre de nouvelles questions → etc. ; approfondissement de la réflexion par l'IA (conception à préciser). Il veut d'abord **voir une version concrète** (maquette) avant le développement. Clarifications en cours — modèle de données à revoir par l'architecte.
- 2026-12-15 — Clarifications de B : compréhension de l'arbre validée (Question → plusieurs Réponses → sous-questions… ; fil vert = réponses choisies ; historique daté des changements). **Plusieurs réponses retenues possibles par question, classées par ordre de conviction** (la n°1 = fil vert). **Une même question peut apparaître à plusieurs endroits** (et sert de pont pour valider/confronter des théories entre branches). IA « Approfondir » : questions ouvertes, autres réponses, objections, contradictions ; **l'IA peut proposer des réponses** (appuyées sur des recherches ou pertinentes dans le contexte) ; B valide chaque suggestion. **Démarrage avec la version IA gratuite par copier-coller** (prompt généré → claude.ai/ChatGPT gratuit → réponse recollée et transformée en propositions). Simplification acceptée : liens réduits à « contredit » et « astuce soutient réponse » ; rappel à l'ouverture, frise et grand graphe repoussés. Il veut d'abord des **schémas d'écrans** (moins coûteux qu'une maquette cliquable).
- 2026-12-15 — designer (schémas) : `docs/schemas.md` (9 écrans en wireframes ASCII). Impacts signalés pour l'architecte : 4 onglets (Accueil = racine de l'arbre, Fil vert, Astuces, Chercher) ; `Theorie`+statut → `Reponse` classée ; Question à plusieurs parents Réponse ; historique en ajout seul (classements + versions) ; « Je ne sais pas encore » classable ; liens réduits à contredit/soutient ; fil vert calculé par parcours des n°1 ; session Approfondir persistée + format fixe + analyse tolérante ; questions de départ à réorganiser. En attente des choix de B sur 5 points.
- 2026-12-16 — B n'arrivait pas à se représenter l'appli avec les schémas → designer : maquette cliquable `maquette/index.html` (fichier autonome, données fictives, choix recommandés appliqués : « Je ne sais pas encore » classable, zone « Écartées », objection → sous-question, fil vert décoché par défaut dans Approfondir). Vérifiée en WebKit (iPhone 13) et Chromium, ~30 vérifications auto. Points ouverts du designer : profondeur du fil vert (2 ou 3 niveaux), « Écarter » depuis Réordonner. En attente des retours de B.
- 2026-12-16 — B a essayé la maquette : « c'est bien » → concept, écrans et choix appliqués validés (4 onglets, « Je ne sais pas encore » classable, zone « Écartées », objection → sous-question, fil vert décoché par défaut dans Approfondir ; profondeur du fil vert : 2 niveaux puis « N questions plus loin », par défaut). **Nouvelle demande** : pour chaque réponse, un **indicateur de fiabilité scientifique** (« à quel point c'est vrai selon la science », ex. « le feu brûle le corps » = certain). Avis du chef de projet : bonne idée, à condition de (1) prévoir « hors du champ de la science » pour les réponses philosophiques/valeurs, (2) le distinguer clairement du classement par conviction, (3) le dater et l'historiser, (4) ne pas le baser sur une évaluation de l'IA sans validation ni source.
- 2026-12-16 [architecte] Révision 2 de la SPEC : sections 1-7 réécrites selon le concept validé par la maquette (Question → Réponses classées avec « Je ne sais pas encore » et Écartées, rattachements multiples, versions et classements en ajout seul, fil vert par parcours en largeur des n°1 avec coupure des boucles, contradictions simulées avant écriture, Approfondir par copier-coller avec format fixe en bloc de code et parseur tolérant, session persistée, fusion avec ids déterministes, 14 grandes questions de départ sans réponses). Retirés : Theorie + statut, liens à 4 types, instantanés du fil vert, rappel à l'ouverture (post-MVP). Ajout « Fonctionnalité 2 : Ce qu'en dit la science » (7 niveaux, ajout seul, manuel à l'étape 10, via Approfondir à l'étape 11, astuces en simple à l'étape 12). Plan : 12 étapes MVP (vraies données dès l'étape 3 sur GitHub Pages, schéma complet dès l'étape 1) + 6 post-MVP. Stack mise à jour : Node 24 LTS, Vite 8, Vitest 5, vite-plugin-pwa 2. CLAUDE.md mis à jour.
- 2026-12-16 — **Feu vert de B** sur le plan (étapes 1 à 12), l'échelle « Ce qu'en dit la science » à 7 niveaux et les 14 grandes questions. Question 1 de l'architecte tranchée par la proposition du chef de projet (acceptée avec le feu vert) : case « C'est ma réponse n°1 » dans le formulaire d'ajout de réponse, cochée d'office pour la toute première réponse d'une question (sinon la réponse arrive en dernier). → CA-19 à ajuster.
- 2026-12-16 [designer] Section « Design » ajoutée (D1-D12) : jetons extraits de la maquette avec contrastes recalculés (+ `--bord-champ`, `--jauge-vide`), composants avec renvois aux lignes de `maquette/index.html`, états, accessibilité, corrections de la maquette (interrupteur, surlignage et « ✓ » sortis du vert, bordure des champs, safe area de l'en-tête, durée du toast), indicateur « Ce qu'en dit la science » (glyphe, variantes compacte/détaillée, feuille d'évaluation, carte Approfondir, « Ta vérité », avertissement doux). CA-19 ajusté (case « C'est ma réponse n°1 »). Schémas ajoutés dans `docs/schemas.md` §2c et §10.
- 2026-12-16 — designer phase 1 : section `## Design` (D1–D12) + schémas 10a–10g (indicateur science), CA-19 ajusté. Questions mineures D12 tranchées par le chef de projet selon les recommandations du designer (B peut revenir dessus) : même case « C'est ma réponse n°1 » dans « Ranger en réponse » (CA-3 à ajuster à l'étape concernée) ; « Vérifier » une source → Google Scholar ; pictogramme « Hors science » = bulle de pensée.
- 2026-12-16 [developpeur] Étape 1 réalisée (non commitée) : Node 24 via nvm (`.nvmrc`), Vite 8 + React 19 + TypeScript 7 + oxlint (modèle officiel Vite), `server.host` port 5173. Schéma Dexie **complet v1** (12 tables, index de la SPEC), `db/ecrire.ts` (une transaction, `add` sur les tables en ajout seul), `db/etat.ts` (useEtat), `domain/ids.ts` (`nouvelId()` avec replis + ids déterministes), `domain/etat.ts` (Etat, Ecritures, `appliquer`), `domain/actions.ts` (ajouter/modifier/supprimer une idée, suppression logique). Accueil (saisie express, carte « Idées à trier »), écran Idées à trier (« ⋯ » → Modifier / Supprimer), 4 onglets avec pile par onglet (Fil vert, Astuces, Chercher et Sauvegarde : « Bientôt »), écran « Impossible d'ouvrir tes données sur cet appareil » + Réessayer, « Chargement… » après 300 ms, toast à durée variable, feuilles (inert, focus, Échap, visualViewport), manifeste minimal. 84 tests Vitest, smoke e2e Playwright (iphone-webkit + android-chromium). Écarts : boutons « Ranger en » absents (étape 4, une note l'indique), suppression d'une idée sans confirmation (comme la maquette), section « Mes grandes questions » absente de l'Accueil (étape 4).
- 2026-12-16 [testeur] Étape 1 : e2e `tests/e2e/capture.spec.ts` (31 tests × 2 profils + 1 fumée × 2 ; 2 relances stables : 124 passés) → 62 passés / 0 échoué / 2 ignorés (Échap, ordinateur seulement) ; Vitest 84/84 ; lint, typecheck, build OK ; dev `--host` répond (200) sur http://<ip-locale>:5173 puis arrêté. Aucun bug bloquant ; voir rapport pour les remarques.
- 2026-12-16 [developpeur] Étape 2 (sauvegarde) réalisée, non commitée : `zod` 4.6 ajouté aux dépendances (il manquait dans package.json). `domain/sauvegarde.ts` (format v1 des 10 tables, lecture validée par zod avec refus clairs : vide, illisible, autre appli, version plus récente, abîmé avec lieu de l'erreur ; dédoublonnage ; fusion idempotente : ajout seul = union par id sans jamais écraser, modifiables = `modifieLe` le plus grand comparé en instants, égalité → local ; bandeau 7 jours). `db/ecrire.ts` : compteur `modifsDepuisSauvegarde` (+ `modifsDepuisLe`) dans la même transaction que chaque écriture, `importerEnFusion` et `remplacerTout` en une transaction, `marquerSauvegarde`. `db/stockage.ts` : `storage.persist()` au démarrage (une fois dans un onglet, à chaque démarrage dans l'appli installée). Écran Sauvegarde (export partage iOS / téléchargement, Fusionner, Tout remplacer avec fichier validé puis confirmation « Exporter d'abord » / « Remplacer », stockage protégé, appli installée), bandeaux Safari (+ « Comment installer ») et sauvegarde sur l'Accueil. Écarts : pas d'écran Réglages (rien à y mettre, l'icône mène directement à Sauvegarde comme la maquette) ; jamais exporté → bandeau « Aucune sauvegarde depuis N jours » compté depuis la première modification. 184 tests Vitest (+100), lint, typecheck, build OK, e2e existant 62 passés / 2 ignorés.
- 2026-12-16 [testeur] Étape 2 (sauvegarde) : e2e `tests/e2e/sauvegarde.spec.ts` (CA-6 à CA-13 + CA-54 sur l'écran Sauvegarde ; 2 profils) ; titre périmé « Bientôt » corrigé dans `capture.spec.ts`. Suite complète : Vitest 184/184 ; lint, typecheck, build OK ; e2e 243 passés / 0 échoué / 7 ignorés (2 Échap ordinateur + 5 propres à un profil), 2 relances identiques. Aucun bug de production trouvé ; limites : feuille de partage iOS réelle et HTTPS non testables ici (simulés), CA-8 vérifié seulement par ids déterministes (le seed arrive à l'étape 4).
- 2026-12-16 [developpeur] Étape 3, partie code (non commitée ; remote, workflow et push laissés au devops) : `vite-plugin-pwa` 2.0 + `workbox-window` 7.4 (generateSW, `registerType: 'prompt'`, désactivé en dev/Vitest), précache de tout le build + repli de navigation `index.html`. Manifeste complet écrit à la main (`public/manifest.webmanifest`, URL relatives, `id`, standalone, icônes any + maskable). Icônes PNG générées par `npm run icones` (apple-touch-icon 180 opaque, 192, 512, maskable 512, favicon 32). `BASE_PATH` normalisé (`src/config/build.ts`). CSP stricte en `<meta>`, injectée au build seulement (le dev de Vite a besoin de scripts en ligne). Bandeau « Mettre à jour » sur l'Accueil (`features/maj/`) : jamais de rechargement sans le geste, y compris dans un autre onglet ; rechargement de secours 4 s après le geste ; vérification au retour au premier plan et toutes les heures. Script `npm run preview:pages`. Vérifié par un script Playwright jetable sur build + preview `/guide-de-vie/` (Chromium ×3, WebKit ×3 réussis) : service worker actif, hors connexion, CSP active sans violation, bandeau à la nouvelle version, aucune saisie perdue, données IndexedDB intactes après mise à jour, second onglet non rechargé de force. Vitest 201/201, lint, typecheck, build (139 Ko gzip) OK, e2e 243 passés / 7 ignorés. `npm audit` : 4 vulnérabilités modérées (glob, minimatch) dans `workbox-build`, outil de build uniquement, rien dans l'appli publiée.
- 2026-12-16 [testeur] Étape 3 (partie code) : e2e PWA `tests/pwa/pwa.spec.ts` + `playwright.pwa.config.ts` + `npm run test:e2e:pwa` (build de prod v1 et v2 sous /guide-de-vie/, serveur statique de test ; WebKit iPhone 15 + Chromium Pixel 7). 8 passés / 2 échoués : service worker, hors ligne + données, manifeste + icônes, apple-touch-icon 180 PNG opaque, mise à jour v1 → v2 OK ; ÉCHEC du test CSP « aucune violation » : violation `script-src eval` à chaque chargement (sonde `new Function` de zod, `allowsEval`), sans effet fonctionnel. Vitest 201/201, lint, typecheck, build OK, e2e dev 243 passés / 7 ignorés.
- 2026-12-16 [developpeur] Étape 3, correctif CSP (non commité) : violation `script-src eval` due à zod 4 (sonde `allowsEval` + compilation JIT par `new Function` à la création des schémas objet). Nouveau point d'entrée `src/domain/zod.ts` (`z.config({ jitless: true })` puis réexport de `z`), utilisé par `domain/sauvegarde.ts` ; import direct de `'zod'` interdit par oxlint (`no-restricted-imports`, sauf dans `zod.ts`). Test de non-régression `src/domain/zod.test.ts` (espion sur `Function` : échouait avant correctif, 3 appels ; passe après). Vitest 203/203, lint, typecheck OK, `npm run test:e2e:pwa` 10/10 (CSP « aucune violation » OK sur WebKit et Chromium).
- 2026-12-16 [devops] Préparation (local) du déploiement GitHub Pages : workflows ci.yml + deploy.yml (branche master), dependabot, README, section Déploiement de CLAUDE.md. Mesures locales : lint 0,2 s, typecheck 0,6 s, Vitest 3,5 s, e2e 243 passés en 64 s, e2e PWA 10 passés en 17 s. Alerte : l'identité git des commits devait être rendue neutre avant publication ; rien n'a été poussé ni créé.
- 2026-12-16 [developpeur] Correctifs 🟡 du relecteur (étapes 1-3), non commités : liens des sources limités à `http(s)` et 2 000 caractères (`estUrlWeb`) ; ids déterministes vérifiés à l'import (`Rattachement` `parent>question`, `Contradiction` `a~b` trié, `Soutien` `astuce>reponse`) → « abîmé » avec le lieu ; dates à plus de 24 h dans le futur refusées à l'import (motif `date-future`, message « horloge déréglée ») ; `modifieLe = max(maintenant, ancien + 1 ms)` (`modifieApres`) dans modifier/supprimer une idée ; export : compteur `modifsDepuisSauvegarde` lu dans la même transaction que les données (`chargerInstantane`, `useModifsDeLEtat`), puis soustrait par `marquerSauvegarde` (les modifications faites pendant le partage restent comptées) ; saisie express : champ vidé seulement s'il n'a pas changé pendant l'enregistrement (dictée iOS), brouillon gardé dans `sessionStorage` à chaque frappe et restauré au chargement (`features/accueil/brouillon.ts`) ; « Modifier l'idée » bloquante si le texte a changé (D9.4) ; SPEC §7 `master`, CLAUDE.md `seed.ts` à venir. +38 tests de non-régression (28 échouaient sur l'ancien code). Vitest 241/241, lint, typecheck OK, e2e 243 passés / 7 ignorés, e2e PWA 10/10.
- 2026-12-16 [testeur] Correctifs 🟡 du relecteur : +28 e2e d'import (URL javascript:/data:/file:, id incohérent, dates 2099/+25 h, témoins valides), brouillon sessionStorage (rechargement, vidé à la main, stockage indisponible, dictée pendant l'enregistrement), feuille « Modifier l'idée » bloquante. Vitest 241/241, lint, typecheck, build OK, e2e 313 passés / 0 échoué / 7 ignorés, e2e PWA 10/10. Aucun bug.
- 2026-12-16 — Décision de B (livraison) : actions publiques validées (dépôt public `guide-de-vie`, Pages en mode Actions, push `master`, protection de branche, alertes Dependabot) ; nom des commits publics = « B » avec l'e-mail noreply GitHub ; historique remplacé par un seul commit propre et journal reformulé sans détails personnels avant le premier push.
- 2026-12-16 [devops] Exécution : dépôt public créé, Pages activé en mode workflow, historique remplacé par un commit unique (auteur B, e-mail noreply), push de master, politique de l'environnement github-pages étendue à master, déploiement réussi (https://maillotbenjamin1-lareunion.github.io/guide-de-vie/ ; sw.js et manifest.webmanifest en 200), master protégée (pas de force-push ni de suppression), alertes Dependabot et correctifs de sécurité activés.
- 2026-12-17 — B : feu vert pour l'étape 4 ; accepte que chaque étape testée soit poussée sur `master` (déploiement auto) sans nouvelle validation, sauf nouvelle action publique.
- 2026-12-17 [developpeur] Étape 4 réalisée, non commitée : seed des 14 grandes questions (`domain/seed.ts` + `db/seed.ts`, ids `seed-…`, **dates fixes** `DATE_SEED` pour que deux appareils neufs produisent des fiches identiques et qu'un renommage/déplacement/suppression gagne toujours la fusion, CA-8 ; une seule fois via `meta.seedFait`, sans compter comme modification à sauvegarder, échec non bloquant au démarrage). `domain/classement.ts` (classement effectif SPEC §4, n°1, rang, écartées), `domain/questions.ts` (grandes questions dans l'ordre, égalités après fusion départagées), `domain/reponses.ts` (versions, historique des versions, « ajoutée en n°1 » reconnue par un classement de même date), `domain/index.ts` (index mis en cache par `Etat`). Actions : créer / renommer / monter-descendre (renumérotation complète) / supprimer (logique) une grande question, ajouter une réponse (case « C'est ma réponse n°1 » : réponse + version + `ClassementVersion` à la même date, une seule entrée d'historique), modifier une réponse (nouvelle version, raison facultative), ranger une idée en grande question ou en réponse (même case n°1, idée marquée `rangeeEn`). Écrans : « Mes grandes questions » sur l'Accueil (n°1 verte ou « ? », « ⋯ » → Renommer, Monter/Descendre avec position annoncée, Supprimer… avec confirmation qui dit ce qui sera masqué ; « + Nouvelle grande question »), vue question (`#/q/:id` : fil d'Ariane, réponses numérotées, « Je ne sais pas encore » à sa place, « + Écrire ta première réponse » / « + Ajouter une réponse »), vue réponse (`#/r/:id` : rang, texte, « Répond à », « Pourquoi j'y crois », Modifier, historique des versions avec anciens textes intacts), Idées à trier avec « Ranger en : Question / Réponse / ⋯ ». Choix à valider par le designer : menu « ⋯ » par grande question sur l'Accueil (absent de la maquette ; les schémas prévoyaient un appui long, écarté car geste caché) ; ligne « Je ne sais pas encore » en tête jamais sur fond vert ; vue réponse limitée à l'historique des versions (classements, contradictions, sous-questions, science, astuces : étapes 5, 7, 9, 10, 12) ; aide de la case décochée sans réponse : « Elle arrivera après « Je ne sais pas encore ». » (non prévue par D7) ; Astuce absente des boutons de rangement (étape 12, note affichée). 4 e2e de sauvegarde adaptés au seed (export d'un appareil neuf = 14 questions ; CA-8 refait avec le vrai seed sur deux contextes ; comparaisons hors fiches `seed-…`) et 1 test Vitest (état lu après démarrage). Vitest 306/306 (+65), lint 0 avertissement, typecheck OK, build OK (146 Ko gzip), e2e 313 passés / 7 ignorés, e2e PWA 10/10.
- 2026-12-17 [testeur] Étape 4 : e2e `tests/e2e/questions.spec.ts` (seed unique y compris après suppression de tout, CA-14/15/16, vue question CA-17/19, vue réponse et versions CA-23/24, rangement d'idées CA-3, CA-8 sur deux appareils avec renommage/déplacement/suppression/réponses, CA-54 : 44 px, noms, focus, 320/390 px, clair/sombre AA, XSS). Tests existants modifiés par le développeur (`sauvegarde.spec.ts`, `Sauvegarde.test.tsx`) relus : adaptés au seed, non affaiblis. Suite complète : Vitest 306/306 ; lint, typecheck, build OK ; e2e 435 passés / 0 échoué / 9 ignorés (3 exécutions identiques) ; e2e PWA 10/10. Aucun bug de production trouvé.
- 2026-12-17 [developpeur] Étape 5 (classement + historique) réalisée, non commitée. `domain/classement.ts` : `normaliser` (réutilisé par l'historique), `classementsDe`. Actions `enregistrerClassement` (brouillon normalisé : ids inconnus/doublons ignorés, « ? » ajouté, réponse arrivée pendant que la feuille était ouverte gardée à sa place ; rien d'écrit si inchangé ; raison facultative) et `retablirReponse` (en dernier du classement) : toujours un **nouveau** `ClassementVersion` daté strictement après le précédent (ajout seul). Fusion testée : deux classements concurrents (réponse écartée sur un appareil, réordonnée sur l'autre), dans les deux sens et à la même milliseconde → même classement effectif (plus récent, puis id), les deux restent dans l'historique, réimport idempotent. `domain/historique.ts` : historique d'une question (ajoutée / ajoutée en n°1 en **une seule entrée** / modifiée / classement avant → après avec les textes de l'époque et la raison / écartée / rétablie ; un classement identique au précédent après fusion n'apparaît que s'il porte une raison) et d'une réponse (ajout, versions, changements de rang y compris quand une autre passe devant, « Je ne sais pas encore » passe devant, écartée, rétablie). Écrans : feuille « Réordonner » (`features/classement/`, bloquante, Annuler · Réordonner · Terminé, ↑/↓ 44 px avec `aria-label` « Monter/Descendre « … » », désactivées aux bords, focus qui suit la ligne puis passe à l'autre flèche au bord, rang annoncé dans une zone `aria-live="assertive"`, Écarter / « Seront écartées » / Garder, n°1 en vert seulement si la question est dans le fil vert), « Tu as changé ton classement » (Pourquoi ? facultatif, Passer / Enregistrer), vue question (bouton Réordonner si au moins une réponse classée, « ▸ Écartées (N) » repliée avec Rétablir, ligne « Historique · N changements »), écran `#/q/:id/historique`, historique complet sur la vue réponse. `Feuille` accepte des actions d'en-tête (`gauche`/`droite`), `ChampTexte` un exemple (placeholder). Aide de la case n°1 vérifiée (« Tu pourras la classer avec Réordonner » est exacte) et corrigée dans un cas nouveau : question dont toutes les réponses sont écartées → « Elle arrivera après « Je ne sais pas encore » » au lieu de « en dernier (n°1) ». Écarts / choix à valider : ordre de la vue question repris de la maquette (« + Ajouter une réponse » sous la liste, puis Écartées, puis Historique) et non de l'énumération de CA-17 ; pas d'entrée « question créée » (état vide D5 « Rien n'a encore changé depuis la création. ») ; dans l'historique, la n°1 d'un ancien classement est en gras, pas en vert (D6 : elle n'est pas forcément dans le fil vert) ; feuille « Pourquoi ? » sans retour au classement (comme la maquette : Passer enregistre). Vitest 350/350 (+44), lint 0 avertissement, typecheck OK, build OK (149,5 Ko gzip), e2e 435 passés / 0 échoué / 9 ignorés (un premier passage : 1 échec intermittent du test « contrastes AA » de `questions.spec.ts`, reproduit 1 fois sur 48 sur le code de l'étape 4 : le test mesure avant que la 2e réponse soit affichée), e2e PWA 10/10.
- 2026-12-17 [testeur] Étape 5 : test instable « contrastes AA » (questions.spec.ts) rendu déterministe (attente des 2 réponses avant mesure, assertion inchangée). Nouveau `tests/e2e/classement.spec.ts` (60 tests × 2 profils : réordonner, « ? » en tête, Écarter/Rétablir, Terminé sans changement, Annuler, Passer/Enregistrer, historique question et réponse, persistance, fusion de deux appareils dans les deux sens, accessibilité 44 px / aria-live / focus / 320 px, clair/sombre AA). Suite : e2e 556 passés / 0 échoué / 10 ignorés (1re passe) puis 555 / 1 échoué (course dans mon test, corrigée par polling) ; classement+questions ×4 répétitions : 972 passés / 0 échoué ; e2e PWA 10/10 ×2 ; lint, typecheck, build OK. Aucun bug de production bloquant ; remarques mineures dans le rapport.
- 2026-12-17 [developpeur] Étape 6 (recherche) réalisée, non commitée. Dépendance `minisearch` 7.2 ajoutée (elle manquait dans package.json). `domain/recherche.ts` : normalisation (minuscules, accents, œ/æ, accents décomposés), index MiniSearch **incrémental** partagé (`indexRecherche(etat)` : seuls les documents changés sont ajoutés / remplacés / retirés à chaque nouvel état), préfixe + fautes selon la longueur (0 / 1 / 2) + variantes à lettres voisines inversées (MiniSearch compte une inversion comme 2 fautes : « raisno », « tranhc » sont ainsi trouvés), ET entre les mots, champs texte ×2 / pourquoi ×1 ; extracteurs par type (questions, réponses courantes écartées comprises, idées à trier) ; astuces : groupe prévu (`ORDRE_GROUPES`), extracteur à ajouter à l'étape 12 ; surlignage par segments (`<mark>` sans `innerHTML`). Onglet Chercher : champ dans l'en-tête, focus pendant le toucher de l'onglet (`flushSync`, pour que le clavier iOS s'ouvre) et à l'ouverture directe (pas au retour d'un résultat), rendu différé (`useDeferredValue`) au lieu d'un debounce, index préparé 300 ms après l'ouverture, groupes Questions / Réponses (pastille + n°X ou « écartée », extrait du « pourquoi » si le mot n'est que là) / Idées à trier avec leur nombre, 50 lignes max par groupe (« … et N autres »), résumé `aria-live` « N résultats », « Rien trouvé pour « … » » + « L'ajouter en idée », recherche gardée en `sessionStorage` (retour d'un résultat). `ui/Selecteur.tsx` : `SelecteurReponse` (fil vert d'abord) et `SelecteurQuestion` (grandes questions d'abord), 25 résultats, même index ; pas encore branchés (étapes 7, 9, 12). Perf (Vitest, 2 000 éléments, ~6 000 mots différents) : construction ~90 ms (une fois), frappe moyenne 1-2 ms (pire ~11 ms), mise à jour après une écriture ~4 ms. **Réordonner** : cause trouvée et corrigée — `ecrire()` se termine avant que l'état affiché soit relu (useLiveQuery), la feuille se fermait donc sur l'ancien état ; reproduit par un test (MutationObserver : « Alpha » en tête une fois la feuille fermée), corrigé par `useAttendreEtat` (la feuille se ferme quand l'état affiché contient les écritures, 2 s max). Test instable préexistant (focus après « Rétablir », 2 échecs sur 8 sur le code commité) rendu déterministe ; e2e `capture.spec.ts` adapté (Chercher n'est plus « Bientôt »). Vitest 400/400 (10 passages identiques ; 1 échec isolé non reproduit du test « brouillon survit au rechargement » d'`App.test.tsx` lors d'un passage), lint 0 avertissement, typecheck OK, build OK (JS 158,5 Ko gzip + CSS 4,7 Ko), e2e 556 passés / 0 échoué / 10 ignorés, e2e PWA 10/10. Écarts : groupes vides affichés « (0) » comme la maquette mais pas de groupe Astuces avant l'étape 12 ; texte d'aide sans « astuces » ; une faute de substitution dans un début de mot en cours de frappe (« tranh ») ne trouve rien avant la lettre suivante.
- 2026-12-17 [testeur] Étape 6 (recherche) : e2e `tests/e2e/chercher.spec.ts` (CA-48 à CA-51 + CA-54 : focus, fautes/casse/accents/préfixe, plusieurs mots, groupes et nombres, surlignage, extrait du « pourquoi », écartée, index à jour après ajout/modification/suppression d'idée, de grande question et de réponse, « Rien trouvé » → « L'ajouter en idée », retour conservé, XSS, 50 lignes max, 44 px, 320/390 px, clair/sombre). Réordonner : assertions strictes (sans `poll`) ajoutées dans `classement.spec.ts`, 8 passages identiques ; test d'historique instable (lecture unique de l'historique) stabilisé. Vitest 400/400 ×10 (+8 passages de App.test.tsx sous charge CPU) sans instabilité. Suite complète ×2 : lint, typecheck, build OK ; e2e 656 passés / 2 échoués / 12 ignorés (identique aux deux passages) ; e2e PWA 10/10. Bug : le champ de recherche (`input`) fait 42 px de haut (< 44 px, CA-54), échec attendu du test « le champ de recherche lui-même fait au moins 44 px de haut ».
- 2026-12-17 [developpeur] Étape 6, correctif CA-54 (signalé par le testeur) : `.champ-recherche input` mesurait 42 px de haut → `min-height: 44px` (onglet Chercher et sélecteurs). `npx playwright test tests/e2e/chercher.spec.ts` 102 passés / 2 ignorés (dont le test « au moins 44 px de haut », non modifié) ; Vitest 400/400, lint 0 avertissement, typecheck OK, e2e complet 658 passés / 0 échoué / 12 ignorés.
- 2026-12-17 [developpeur] Étape 7 (sous-questions et ponts) réalisée, non commitée. `domain/arbre.ts` (pur, tous les parcours avec ensemble « déjà vu ») : `sousQuestions`, `parents` (rattachements actifs sous un parent vivant), `creeraitUneBoucle` (toutes les réponses, classées et écartées), `cheminLePlusCourt` (largeur, ordre de l'Accueil puis des classements), `sansPlace`, `orphelinsAPlacer` (haut de chaque branche orpheline, parents d'abord). `domain/filVert.ts` : emplacement canonique du fil vert (étapes 1-2 de l'algorithme SPEC §4, réutilisable à l'étape 8) ; remplace la règle provisoire « grande question = fil vert » (`questionDansFilVert` / `reponsesFilVert` déplacés hors de `questions.ts`) → « n°1 · hors fil vert (branche non retenue) » correct (CA-23), sous-questions hors fil vert quand « ? » est en tête (CA-21). Actions : `ajouterSousQuestion`, `rangerAussiSous` (refus « déjà rangée » et boucle, CA-27), `retraitRangement` (dernier endroit : grandes questions ou suppression, CA-28), `suppressionQuestion` / `suppressionReponse` (logiques, orphelins placés et nommés, CA-29), `ecarterReponse` (« Écarter plutôt »), `mettreDansGrandesQuestions`, `rangerIdeeEnQuestion` sous une réponse (CA-3) ; rangement retiré puis refait = même fiche reprise. Historique : « sous-question ajoutée / retirée » (question et réponse, CA-30). Écrans : vue question (fil d'Ariane du chemin d'arrivée via `/q/:id/sous/:parent` et la pile d'écrans, sinon plus court chemin ; « ↔ Aussi sous » / « Aussi dans tes grandes questions » ; « ▸ Sous-questions (N) » par réponse, n°1 dépliée, « + Sous-question » ; menu « ⋯ » : Renommer, Ranger aussi sous…, Retirer d'ici / des grandes questions, Supprimer la question… ; note + bouton si la question est sans place), vue réponse (« Sous-questions (N) », « + Sous-question », « Supprimer cette réponse… » avec « Écarter plutôt » d'abord), menu des grandes questions (+ Ranger aussi sous…, Retirer des grandes questions si rangée ailleurs), « Ranger en question » d'une idée avec « Où la ranger ? » (sélecteur de réponse), Accueil : « N questions sans place » (après fusion). Écarts / choix à valider : « Renommer » ajouté au menu de toute question (sinon une sous-question ne peut pas être corrigée) ; « Aussi sous : … » ouvre la réponse parente (comme la maquette), « Aussi dans tes grandes questions » rouvre la question à cet endroit ; « Retirer d'ici » sans confirmation quand la question reste rangée ailleurs (puis retour à l'écran précédent) ; ses propres réponses et celles où elle est déjà rangée ne sont pas proposées dans « Ranger aussi sous… » ; sous-questions des réponses écartées visibles seulement dans la vue réponse ; pas de marque « ↔ » sur les lignes de sous-questions (seulement le bouton « Aussi sous » de la vue question, comme la maquette). Vitest 460/460 (+60, dont fusion créant une boucle, export/import des rattachements, perf 2 000 questions), lint 0 avertissement, typecheck OK, build OK (163,5 Ko gzip).
- 2026-12-18 [testeur] Étape 7 : e2e `tests/e2e/arbre.spec.ts` (50 scénarios × 2 profils : branche à 3 niveaux, pont CA-26, fil d'Ariane (chemin d'arrivée / plus court / recherche / rechargement), refus des boucles CA-27 (directe, indirecte, via réponse écartée), « Retirer d'ici » CA-28, suppression + orphelines + « Écarter plutôt » CA-29, idée rangée en sous-question CA-3, fil vert dans les vues CA-21/CA-23, historique CA-30, fusion de deux appareils faisant une boucle (« sans place » réparable), persistance, 44 px / noms / 320 px / clair-sombre, XSS). Suite complète : Vitest 460/460 (×2) ; lint, typecheck, build OK (×2) ; e2e 758 passés / 0 échoué / 12 ignorés (un 1er passage a eu 6 échecs de `sauvegarde.spec.ts` sur android-chromium pendant un saut d'horloge de la machine (suspension) : repassés seuls 118/118, puis suite complète propre) ; arbre.spec ×2 répétitions 200/200 ; e2e PWA 10/10 (×2). Aucun bug bloquant ; points mineurs dans le rapport (pas de « ↔ » sur les lignes de sous-question, rattachements morts laissés actifs sous une réponse supprimée, orpheline déjà « sans place » non replacée par une suppression).
- 2026-12-18 — Chef de projet, points mineurs du testeur sur l'étape 7 : (1) pas de « ↔ » sur les lignes de sous-question (choix maquette) → accepté provisoirement, à revoir par le designer en phase 2 ; (2) une suppression ne replace pas une question déjà « sans place » et (3) rattachements non marqués supprimés sous un parent supprimé → sans effet visible, à traiter lors de la relecture finale.
- 2026-12-18 [developpeur] Étape 8 (fil vert) réalisée, non commitée. `domain/filVert.ts` : `arbreFilVert` (étape 3 de l'algorithme SPEC §4 : chaque question développée une seule fois à son emplacement canonique, renvoi ailleurs ; sans récursion, linéaire, mis en cache par état), `questionsPlusLoin`, `cheminFilVert` (fil d'Ariane d'une branche par les emplacements canoniques), `bilanFilVert`. Onglet Fil vert (`features/filvert/`) : plan indenté sur 2 niveaux (grandes questions puis leurs sous-questions), « N questions plus loin » → `#/filvert/:id` (la question + 2 niveaux, fil d'Ariane « Fil vert › … », retour), questions à sous-questions repliables (`aria-expanded`), sinon le titre ouvre la question ; réponse → fiche réponse ; « ? Je ne sais pas encore » → question ; « Tout déplier / Tout replier » (annoncé à VoiceOver) ; état replié conservé pendant la session (mémoire + `sessionStorage`, partagé avec les branches) ; bilan « Au 18 déc. 2026 : N réponses · N « je ne sais pas » » ; notes d'état vide ; branche d'une question sortie du fil vert → message + « Ouvrir la question ». Accessibilité : listes imbriquées de boutons natifs plutôt que `role="tree"` (navigation par balayage de VoiceOver iOS, pas de gestion des flèches à recoder), cibles ≥ 44 px, aucun débordement à 320 px (vérifié en WebKit et Chromium, clair et sombre). Écarts / choix à valider : renvoi libellé « ↔ déjà développée sous « question parente » » (CA-33) et non « ↔ voir plus haut » (schémas) — l'emplacement canonique peut être plus bas à l'écran ou caché derrière « plus loin » — et c'est un bouton qui entre dans la branche où la question est développée ; « N questions plus loin » compte les questions différentes de la branche, renvois compris (SPEC : « questions canoniques ») pour que le nombre corresponde à ce qu'on voit en entrant ; date du jour dans le bilan seulement (pas dans l'en-tête comme la maquette, trop étroit à 320 px) ; pas de « Tout déplier / replier » dans une branche (comme la maquette) ; un nœud de niveau 2 replié masque aussi « plus loin » (comme la maquette). Tests existants adaptés : `capture.spec.ts` et `App.test.tsx` attendaient « Bientôt » sur le Fil vert. Vitest 494/494 (+34, dont perf 2 000 questions et chaîne de 2 000 niveaux), lint 0 avertissement, typecheck OK, build OK (165,5 Ko gzip), e2e 758 passés / 0 échoué / 12 ignorés, e2e PWA 10/10.
- 2026-12-18 [testeur] Étape 8 (fil vert) : nouveau `tests/e2e/filvert.spec.ts` (47 scénarios × 2 profils : n°1 seulement, « ? » en tête, branche non retenue, changement de n°1 / nouvelle réponse mis à jour sans rechargement, « N questions plus loin » + branches + fil d'Ariane + retour, question partagée développée une fois + renvoi cliquable, boucles (vrai > Boucle Y > vrai, auto-boucle, cycle isolé, deux grandes questions croisées), déplier/replier, tout déplier/replier, état conservé en session et partagé avec les branches, tap réponse / « ? », bilan, états vides, listes imbriquées / aria-expanded / 44 px / 320 px clair et sombre / contrastes AA, XSS, chaîne de 300 niveaux, lecture seule). Suite complète ×2 : Vitest 494/494 (×2 ; 1 échec isolé non reproduit de `App.test.tsx` « brouillon survit au rechargement », déjà connu, 3 passages ensuite identiques), lint, typecheck, build OK ; e2e 853 passés / 0 échoué / 13 ignorés (×2) ; e2e PWA 10/10 (×2). Aucun bug bloquant ; remarques mineures dans le rapport.
- 2026-12-18 — Chef de projet : à traiter avant la fin du MVP — test unitaire instable `App.test.tsx` « brouillon survit au rechargement » (vu 3 fois, non reproduit) ; espace avant la virgule dans le nom accessible des renvois du fil vert ; ergonomie « tap sur une question à sous-questions = replier » à faire valider par le designer en phase 2.
- 2026-12-18 [developpeur] Étape 9 (contradictions) réalisée, non commitée. `domain/contradictions.ts` (pur, mis en cache par état) : `contradictionsActives` (les deux réponses dans le fil vert), `liensDe` (liens vivants d'une réponse, actifs ou « hors fil vert »), `nouvelles(avant, apres)` / `nouvellesApres`, `presenter` (réponse montrée en premier et phrase de l'alerte). Comportement défini : réponse modifiée → le lien reste ; écartée ou hors fil vert → listé « (hors fil vert) », sans alerte, redevient actif si elle revient ; réponse ou question supprimée → rien n'est écrit sur le lien, il est ignoré à l'affichage (référence orpheline). Actions `marquerContradiction` (id `a~b` trié, a < b, refus avec elle-même / déjà marquées ; lien retiré puis remarqué = même fiche reprise, comme un rangement) et `retirerContradiction` (suppression logique datée). Historique (CA-30) : « contradiction marquée / retirée » sur la question et la réponse (une entrée par lien). Simulation avant écriture (`FournisseurControle` + `useEcritureControlee`) branchée sur Réordonner, Rétablir, Écarter plutôt, supprimer une réponse, Ranger aussi sous, Retirer d'ici / supprimer une question (placement d'office), mettre dans les grandes questions, Marquer une contradiction : alerte `alertdialog` bloquante (focus sur « Garder les deux, je tranche plus tard », « Revoir « … » », « Annuler mon changement » qui n'écrit rien), boutons pleine largeur ≥ 44 px, feuille du dessous rendue `inert` (`Feuille` gère l'empilement). Écran `#/contradictions` (paires cliquables, « Ce n'est plus une contradiction »), bandeau « N contradictions à trancher — Voir » sur l'Accueil (après Mise à jour, avant Sauvegarde) et le Fil vert, marque ⚠ (« en contradiction » pour VoiceOver) dans le fil vert, « ⚠ N contradictions » / « N contradictions (hors fil vert) » dans la vue question, section « Contredit (N) » dans la vue réponse. Fusion testée (export réel relu par zod) : marquée sur un appareil et retirée sur l'autre dans les deux sens, retirée puis remarquée plus tard, même lien marqué des deux côtés (une fiche), lien vers une réponse pas encore reçue. Correctifs : nom accessible des renvois du fil vert (« Question pont, déjà développée sous … », par `aria-label`, l'espace venait du `.sr` hors flux) ; test instable « le brouillon survit au rechargement » : cause trouvée et reproduite de façon déterministe (le brouillon était effacé par un `useEffect` exécuté après l'affichage du toast) → effacé directement dans `SaisieExpress`, test de non-régression ajouté. Écarts / choix à valider : l'alerte couvre aussi Écarter / supprimer la n°1 et les placements dans les grandes questions (ils changent aussi le fil vert) ; phrase « Elle entre dans ton fil vert : » quand la réponse n'a pas été mise en n°1 directement (sous-question, rangement) ; « Annuler mon changement » partout (la maquette dit « Annuler ce lien » pour un lien) ; si plusieurs contradictions naissent d'un coup, l'alerte montre la première et « Et N autres… » ; bouton « Retirer » par lien dans « Contredit (N) » de la vue réponse (sinon un lien hors fil vert ne pourrait jamais être retiré : l'écran Contradictions ne liste que les actives) ; remarquer un lien retiré remplace la date de l'ancien marquage dans l'historique (comme les rangements). Vitest 527/527 (+32), lint 0 avertissement, typecheck OK, build OK (168,9 Ko gzip), e2e 853 passés / 0 échoué / 13 ignorés, e2e PWA 10/10.
- 2026-12-18 [testeur] Étape 9 (contradictions) : 969 e2e passés / 0 échoué / 13 ignorés (deux tours identiques, iPhone WebKit + Android Chromium), dont 116 nouveaux (`tests/e2e/contradictions.spec.ts` 58 par profil, `tests/e2e/brouillon-saisie.spec.ts` 3 par profil) ; Vitest 527/527, lint 0, typecheck OK, build OK, e2e PWA 10/10 (deux tours). Couvert : CA-36 (visible des deux côtés, sélecteur), CA-37 (Réordonner, Écarter plutôt, supprimer la n°1, Ranger aussi sous, branche qui entre par un nouveau n°1, Retirer d'ici puis « La mettre dans les grandes questions », question sans place, supprimer une question, Marquer ; trois issues, rien d'écrit avant la décision, base identique après Annuler), CA-38, CA-39, historique CA-30, fusion (dans les deux sens, sans alerte), a11y (alertdialog, focus, 44 px, feuilles inertes, 320 px clair/sombre, contrastes), XSS. Aucun bug trouvé. Notes : Rétablir ne peut jamais créer d'alerte (réponse remise en dernier, jamais n°1) ; le test « brouillon » qui observe sessionStorage au moment du toast échoue bien sur l'ancien code (vérifié sur une copie), les deux autres (rechargement) passent aussi sans le correctif (course trop fine).
- 2026-12-18 — Chef de projet : décisions du développeur sur l'étape 9 acceptées provisoirement (alerte aussi sur Écarter/supprimer la n°1 et placements, intro « Elle entre dans ton fil vert », « Annuler mon changement » partout, « Et N autres… », bouton « Retirer » par lien dans la vue réponse, re-marquage = même fiche, message fusionné après « Garder les deux ») ; à revoir par le designer en phase 2.
- 2026-12-18 [developpeur] Étape 10 (« Ce qu'en dit la science », manuel) réalisée, non commitée. `domain/science.ts` (pur) : `NIVEAUX` (7 niveaux, libellés détaillé/court, explication, exemples Établi / Hors science, jauge 0-4 ou `null`), `evaluationsDe` / `evaluationCourante` (la plus récente par instant puis id : même courante sur tous les appareils après fusion) / `niveauCourant`, `aRevoir` (CA-S3), `sourcesAffichables` (liens non http(s) retirés au rendu), `urlVerification` (Google Scholar), `resumeFilVert` + accords (CA-S8), `nouveauxContraires` (CA-S9), `niveauDepuisTexte` (prêt pour le parseur de l'étape 11). Actions `evaluerScience` (nouvelle évaluation datée à chaque enregistrement, ajout seul ; sources nettoyées, lien http(s) seulement via `estUrlWeb`, erreur sur la source fautive ; « Non évalué » = remise à zéro) et `marquerSourceVerifiee` (« J'ai vérifié », CA-S6 : copie datée, l'ancienne reste). Historique : entrées « science » dans l'historique de la question et de la réponse (évaluée, ancien → nouveau niveau, source vérifiée, remise à zéro). Interface : `ui/IndicateurScience.tsx` (glyphe SVG : 4 barres bleues de même hauteur, croix orange pour Contredit, bulle de pensée pour Hors science, pointillé pour Non évalué ; libellé toujours affiché, « Science : … » pour VoiceOver ; `forced-colors` géré ; jamais de vert) ; vue question : indicateur compact dans la ligne méta après les contradictions ; fil vert : 2e ligne sous la n°1 (rien si non évaluée, « Contredit par les preuves » en long) et carte « Ta vérité » sous le bilan (absente si aucune réponse) ; vue réponse : carte détaillée après « Pourquoi j'y crois » (avertissement doux à filet orange si n°1 du fil vert « Contredit », « à revoir » + Mettre à jour, explication, justification, sources avec lien `target=_blank rel=noopener noreferrer`, « ✓ vérifiée » ou « ? non vérifiée » + Vérifier (Scholar) puis « J'ai vérifié », origine et date, Évaluer / Mettre à jour, « Historique de l'évaluation (N) » replié) ; feuille d'évaluation (grande, bloquante si modifiée, Annuler · titre · Enregistrer désactivé avec « Choisis un niveau pour enregistrer. », 7 radios natifs en lignes ≥ 56 px avec séparateur avant Hors science, justification, sources texte + lien `type=url` + Vérifier + Retirer, note de datation). Avertissement doux (CA-S9) : toast de 8 s après une évaluation « Contredit » d'une réponse du fil vert, et après toute action contrôlée qui fait entrer une réponse « Contredit » dans le fil vert (`useEcritureControlee` : nouvelle issue `averti`, message de l'action suivi de l'avertissement ; ajouté aussi au message après « Garder les deux ») ; jamais bloquant, rien sur l'Accueil. `toast()` accepte une durée. Choix à valider : source saisie à la main enregistrée « vérifiée » (seules les sources proposées par l'IA, étape 11, seront « non vérifiées ») ; « à revoir » ne se déclenche que si le texte change (pas le seul « Pourquoi j'y crois ») ; « Mettre à jour » préremplit la feuille avec l'évaluation courante (niveau, justification, sources) et réenregistrer le même niveau redate l'évaluation (efface « à revoir ») ; « Historique de l'évaluation (N) » compte toutes les évaluations, courante comprise (comme le schéma 10c) ; « J'ai vérifié » apparaît à côté de « Vérifier » après un toucher sur « Vérifier » ; note hors ligne « Pas de connexion : tu pourras vérifier plus tard. » sous des sources non vérifiées. Vitest 585/585 (+58 : `science.test.ts`, `science-fusion.test.ts`, `features/science/*.test.*`), lint 0 avertissement, typecheck OK, build OK (174 Ko gzip), e2e 969 passés / 0 échoué / 13 ignorés, e2e PWA 10/10. Vérification visuelle jetable en WebKit 390 / 320 px clair et sombre : aucun débordement horizontal, cibles ≥ 44 px (radios natifs de 22 px dans des lignes cliquables ≥ 56 px).
- 2026-12-18 [testeur] Étape 10 (science, à la main) : 1133 e2e passés / 0 échoué / 13 ignorés au tour 1 ; tour 2 : 1132 passés / 1 échoué (`questions.spec.ts` « double validation rapide », iPhone WebKit, test de l'étape 6 sans lien avec la science : 30/30 passés ensuite en isolé, flaky sous charge) ; nouveau `tests/e2e/science.spec.ts` (82 scénarios × 2 profils = 164, tous verts, 3 tours). Vitest 585/585 (×2), lint 0, typecheck OK, build OK (174 Ko gzip), e2e PWA 10/10 (×2). Couvert : CA-S1 (défaut, 7 niveaux, bulle, croix orange, jamais de vert en couleurs calculées), CA-S2 (feuille, Enregistrer désactivé, bloquante dès la saisie, liens javascript:/data:/ftp:/file:/relatif refusés, ajout seul, historique), CA-S3 (« à revoir » / Mettre à jour), CA-S4, CA-S6 (Scholar, noopener, J'ai vérifié sans écrasement), CA-S7, CA-S8 (chiffres exacts, accords, absente si vide), CA-S9 (toast 8 s, non bloquant, issue `averti` via Réordonner), fusion deux appareils (union, plus récente courante, réimport sans effet, départage par id), import refusé (12 cas), 44 px, 320 px clair/sombre, contrastes AA, forced-colors, XSS. Aucun bug bloquant trouvé.
- 2026-12-18 — Chef de projet : points incertains du développeur sur l'étape 10 acceptés provisoirement (source manuelle = vérifiée, « à revoir » sur le texte seul, « Mettre à jour » pré-rempli, message hors ligne) ; à revoir par le designer en phase 2. Test e2e instable à surveiller : `questions.spec.ts` « double validation rapide » (1 échec sous charge, 30/30 en isolé).
