# Guide de vie — Schémas d'écrans (iPhone)

Schémas en texte, largeur d'un écran d'iPhone (environ 38 caractères). Ce ne sont pas des maquettes : ils montrent **ce qu'il y a sur chaque écran, dans quel ordre, et ce qu'on y fait**. Les couleurs, typos et espacements viendront après validation.

**Légende**
- `●` = réponse n°1 = dans le **fil vert** (affichée en vert à l'écran)
- `?` = « Je ne sais pas encore »
- `/!\` = alerte (contradiction, sauvegarde)
- `▸` replié · `▾` déplié · `>` ouvre un écran · `[Bouton]` = zone tactile d'au moins 44 px
- `↔` = question qui apparaît à plusieurs endroits

**Navigation principale** : 4 onglets en bas, toujours visibles.
`Accueil` (saisie + grandes questions) · `Fil vert` · `Astuces` · `Chercher`.
Les réglages et la sauvegarde sont en haut à droite de l'Accueil.

---

## 1. Accueil

```text
+--------------------------------------+
| Guide de vie              [Réglages] |
|--------------------------------------|
| /!\ 2 réponses de ton fil vert se    |
|     contredisent           [Voir >]  |
|--------------------------------------|
| /!\ Dernière sauvegarde : il y a     |
|     9 jours           [Sauvegarder]  |
|--------------------------------------|
| +----------------------------------+ |
| | Une idée, une question…   (micro)| |
| +----------------------------------+ |
|                          [ Ajouter ] |
|                                      |
| Idées à trier (4)                  > |
|   « La peur vient-elle toujours      |
|   avant la colère ? »   hier 22:14   |
|                                      |
| MES GRANDES QUESTIONS                |
|                                      |
| Qu'est-ce que la vie ?             > |
|   ● Un processus chimique qui se     |
|     copie et s'entretient            |
|                                      |
| L'être humain n'est-il qu'une        |
| machine biologique ?               > |
|   ● Non : la conscience dépasse la   |
|     chimie du cerveau                |
|                                      |
| Comment bien vivre ?               > |
|   ? Je ne sais pas encore            |
|                                      |
| Comment sait-on qu'une chose est     |
| vraie ?                            > |
|   ● Quand elle résiste aux tests     |
|                                      |
| [+ Nouvelle grande question]         |
|--------------------------------------|
| Accueil  Fil vert  Astuces  Chercher |
+--------------------------------------+
```

- **Saisie express** : taper ou dicter (micro du clavier iOS) puis « Ajouter ». Le champ se vide, l'idée part dans « Idées à trier ». Rien d'autre à choisir sur le moment.
- **Grandes questions** : chacune affiche sa réponse n°1 en vert (ou « Je ne sais pas encore »). Un tap ouvre la question. Appui long : renommer, réordonner, supprimer.
- Les **bandeaux d'alerte** n'apparaissent que s'il y a un problème (contradiction dans le fil vert, plus de 7 jours sans sauvegarde avec des modifications). Sinon, rien.
- L'Accueil **remplace l'onglet « Arbre »** : la racine de l'arbre, c'est cette liste.

### 1b. Idées à trier

```text
+--------------------------------------+
| < Accueil          Idées à trier (4) |
|--------------------------------------|
| « La peur vient-elle toujours avant  |
| la colère ? »                        |
| hier 22:14                           |
| Ranger en :                          |
| [Question] [Réponse] [Astuce]  [...] |
|--------------------------------------|
| « Respirer 4 s / bloquer 4 s quand   |
| je panique avant une réunion »       |
| 12 déc.                              |
| Ranger en :                          |
| [Question] [Réponse] [Astuce]  [...] |
|--------------------------------------|
| « Le hasard n'est peut-être que mon  |
| ignorance des causes »               |
| 10 déc.                              |
| Ranger en :                          |
| [Question] [Réponse] [Astuce]  [...] |
|--------------------------------------|
| Accueil  Fil vert  Astuces  Chercher |
+--------------------------------------+
```

- Un bouton par destination : le formulaire s'ouvre **pré-rempli** avec le texte. Pour « Question », on choisit où la mettre (grande question, ou sous une réponse) ; pour « Réponse », à quelle question elle répond.
- `[...]` : modifier, supprimer. Pas de balayage (geste caché, difficile à découvrir).

---

## 2. Vue d'une question

```text
+--------------------------------------+
| < Retour              [Approfondir]  |
| Accueil › L'humain : machine ?       |
|--------------------------------------|
| L'être humain n'est-il qu'une        |
| machine biologique ?                 |
|                                      |
| ↔ Aussi sous : « Avons-nous un libre |
|   arbitre ? › Non, tout est          |
|   déterminé »                      > |
|--------------------------------------|
| MES RÉPONSES                         |
| de la plus à la moins convaincante   |
|                         [Réordonner] |
|                                      |
| 1 ● Non : la conscience dépasse la   |
|     chimie du cerveau                |
|     1 astuce · /!\ 1 contradiction   |
|   ▾ Sous-questions (2)               |
|     Qu'est-ce que la conscience ?  > |
|       ● Un phénomène émergent        |
|     D'où vient le sens moral ?     > |
|       ? Je ne sais pas encore        |
|     [+ Sous-question]                |
|                                      |
| 2   Oui : tout se réduit à la        |
|     biologie, même la pensée         |
|   ▸ Sous-questions (1)               |
|                                      |
| 3   C'est une machine, mais pas      |
|     « seulement » une machine        |
|   ▸ Sous-questions (0)               |
|                                      |
| [+ Ajouter une réponse]              |
|                                      |
| Historique (5 changements)         > |
|--------------------------------------|
| Accueil  Fil vert  Astuces  Chercher |
+--------------------------------------+
```

- Tap sur le **texte d'une réponse** : ouvre la réponse (écran 3). Tap sur **« ▸ Sous-questions »** : déplie / replie sur place, sans changer d'écran. Seule la n°1 est dépliée par défaut.
- **« ↔ Aussi sous »** : cette question existe aussi ailleurs (même question, mêmes réponses). Le tap y emmène. C'est le pont entre deux branches.
- Le fil d'Ariane suit **le chemin par lequel on est arrivé** (une question partagée a plusieurs chemins possibles).
- Appui long sur une réponse : Modifier · Marquer une contradiction · Approfondir · Supprimer.

### 2b. Réordonner les réponses

```text
+--------------------------------------+
| Réordonner                 [Terminé] |
|--------------------------------------|
| 1  Non : la conscience     [↑] [↓]   |
|    dépasse la chimie…                |
| 2  Oui : tout se réduit    [↑] [↓]   |
|    à la biologie…                    |
| 3  C'est une machine,      [↑] [↓]   |
|    mais pas « seulement »            |
| -  Je ne sais pas encore   [↑] [↓]   |
+--------------------------------------+

        (après « Terminé »)
+--------------------------------------+
| Tu as changé ton classement.         |
| Pourquoi ? (facultatif)              |
| +----------------------------------+ |
| | Lu un article sur la conscience  | |
| | des pieuvres…                    | |
| +----------------------------------+ |
|            [Passer]  [Enregistrer]   |
+--------------------------------------+
```

- Boutons **↑ / ↓** plutôt que glisser-déposer : plus sûr d'une main, et lisible par VoiceOver.
- **« Je ne sais pas encore » est une ligne qu'on peut classer** : la monter tout en haut veut dire « aucune réponse ne me convainc encore » (la question apparaît alors avec `?` dans le fil vert), sans supprimer les réponses.
- L'ancien classement est gardé, daté, avec la raison (écran 7).

---

### 2c. Ajouter une réponse (case « C'est ma réponse n°1 », CA-19)

```text
  (question sans aucune réponse :
   case cochée d'office)
+--------------------------------------+
| Nouvelle réponse                     |
| Qu'est-ce que la conscience ?        |
|                                      |
| Réponse                              |
| +----------------------------------+ |
| | Un phénomène émergent            | |
| +----------------------------------+ |
| Pourquoi j'y crois (facultatif)      |
| +----------------------------------+ |
| |                                  | |
| +----------------------------------+ |
| [x] C'est ma réponse n°1             |
|     Ta première réponse passe devant |
|     « Je ne sais pas encore ».       |
|     Décoche si elle ne te convainc   |
|     pas encore.                      |
|                                      |
|          [Annuler]  [ Ajouter ]      |
+--------------------------------------+

  (question qui a déjà 3 réponses :
   case décochée)
| [ ] C'est ma réponse n°1             |
|     Elle arrivera en dernier (n°4).  |
|     Tu pourras la classer avec       |
|     Réordonner.                      |

  (cochée par B)
| [x] C'est ma réponse n°1             |
|     Elle passera devant « Non : la   |
|     conscience dépasse… » (ta n°1    |
|     actuelle).                       |
```

- Toast après « Ajouter » : « Ajoutée en n°1 : elle entre dans ton fil vert » / « Ajoutée en n°1 » (question hors fil vert) / « Ajoutée en dernier du classement ».
- Historique : une seule entrée « réponse ajoutée en n°1 ».
- Même case dans « Ranger en réponse » depuis une idée (proposé, à confirmer). Jamais dans Approfondir.

---

## 3. Vue d'une réponse

```text
+--------------------------------------+
| < L'humain : machine ? [Approfondir] |
|--------------------------------------|
| RÉPONSE N°1 · dans ton fil vert ●    |
|                                      |
| Non : la conscience dépasse la       |
| chimie du cerveau                    |
|                                      |
| Pourquoi j'y crois                   |
| Personne n'explique comment des      |
| neurones produisent le ressenti.     |
| Décrire le cerveau ne décrit pas ce  |
| que ça fait d'être moi.              |
|                           [Modifier] |
|--------------------------------------|
| /!\ CONTREDIT (1)                    |
| « Non, tout est déterminé »          |
|   n°1 de : Avons-nous un libre       |
|   arbitre ?                        > |
| [+ Marquer une contradiction]        |
|--------------------------------------|
| SOUTENUE PAR (1 astuce)              |
| Quand une envie me « commande » :    |
| nommer l'émotion à voix basse      > |
| [+ Accrocher une astuce]             |
|--------------------------------------|
| SOUS-QUESTIONS (2)                   |
| Qu'est-ce que la conscience ?      > |
| D'où vient le sens moral ?         > |
| [+ Sous-question]                    |
|--------------------------------------|
| HISTORIQUE                           |
| 3 déc.  texte modifié              > |
| 12 sept. passée de n°2 à n°1       > |
| 2 sept. créée                        |
|--------------------------------------|
| Accueil  Fil vert  Astuces  Chercher |
+--------------------------------------+
```

- **Modifier** : on réécrit le texte ; l'ancien est gardé dans l'historique (raison facultative, comme pour le classement).
- **Marquer une contradiction** : recherche d'une autre réponse, n'importe où dans l'arbre, puis « contredit ». Le lien apparaît des deux côtés.
- **Accrocher une astuce** : recherche d'une astuce ; elle s'affiche comme argument (« soutient »).
- Le tap sur une ligne d'historique montre le texte d'avant en entier.

---

## 4. Le fil vert

Le problème : un arbre profond ne tient pas en 38 caractères de large. La solution proposée : un **plan indenté qui ne montre que les réponses n°1**, avec au plus **3 niveaux de retrait** ; au-delà, on « entre » dans la branche.

```text
+--------------------------------------+
| Fil vert            au 15 déc. 2026  |
| Ce que je pense aujourd'hui          |
|--------------------------------------|
| /!\ 1 contradiction à trancher     > |
|--------------------------------------|
| [Tout déplier]  [Tout replier]       |
|                                      |
| ▾ Qu'est-ce que la vie ?             |
|   ● Un processus chimique qui se     |
|     copie et s'entretient            |
|   ▾ Pourquoi est-elle apparue ?      |
|     ● Par hasard, puis tri par la    |
|       sélection naturelle            |
|                                      |
| ▾ L'humain n'est-il qu'une machine ? |
|   ● Non : la conscience dépasse la   |
|     chimie du cerveau            /!\ |
|   ▾ Qu'est-ce que la conscience ?    |
|     ● Un phénomène émergent          |
|     ▸ 2 questions plus loin      [>] |
|   ▸ D'où vient le sens moral ?       |
|     ? Je ne sais pas encore          |
|                                      |
| ▾ Avons-nous un libre arbitre ? ↔    |
|   ● Non, tout est déterminé      /!\ |
|                                      |
| ▸ Comment bien vivre ?               |
|   ? Je ne sais pas encore            |
|                                      |
| 9 réponses · 3 « je ne sais pas »    |
|--------------------------------------|
| Accueil  Fil vert  Astuces  Chercher |
+--------------------------------------+
```

```text
  (après tap sur [>] : on entre dans
   la branche « conscience »)
+--------------------------------------+
| < Fil vert                           |
| … › L'humain › Conscience            |
|--------------------------------------|
| ▾ Qu'est-ce que la conscience ?      |
|   ● Un phénomène émergent            |
|   ▾ Émerge-t-elle chez l'animal ?    |
|     ● Oui, par degrés                |
|   ▾ Une IA peut-elle être            |
|     consciente ?                     |
|     ● Pas avec l'architecture        |
|       actuelle                       |
+--------------------------------------+
```

- **Lecture de haut en bas** = « mon explication du monde ». Tap sur une question : déplie / replie. Tap sur une réponse : ouvre la réponse.
- Au-delà de 3 niveaux, une ligne **« ▸ N questions plus loin [>] »** fait entrer dans la branche (fil d'Ariane en haut pour remonter). Jamais de défilement horizontal.
- Une question partagée (`↔`) n'est écrite **qu'une fois** ; aux autres endroits : « ↔ voir plus haut ».
- `/!\` en bout de ligne : cette réponse est en contradiction avec une autre réponse du fil vert.

---

## 5. Approfondir avec l'IA (copier → coller → trier)

Accessible par le bouton **[Approfondir]** d'une question ou d'une réponse.

### 5a. Étape 1 sur 3 : copier

```text
+--------------------------------------+
| < Retour          Approfondir  1/3   |
|--------------------------------------|
| Sur : « L'être humain n'est-il       |
| qu'une machine biologique ? »        |
|                                      |
| Je veux :                            |
| [x] des questions que je n'ai pas    |
|     posées                           |
| [x] d'autres réponses possibles      |
| [x] des objections à mes réponses    |
| [x] les contradictions avec mon      |
|     fil vert                         |
|                                      |
| Inclure mon fil vert (titres     [o] |
| seulement) — utile pour les          |
| contradictions                       |
|                                      |
| ▸ Voir le texte qui sera copié       |
|                                      |
| [      Copier le texte       ]       |
|                                      |
| Puis colle-le dans :                 |
| [Ouvrir claude.ai] [Ouvrir ChatGPT]  |
|                                      |
| Ce texte part chez le service que tu |
| choisis. Vérifie qu'il n'utilise pas |
| tes conversations pour s'entraîner.  |
+--------------------------------------+
```

- Un tap sur **Copier** met le texte dans le presse-papiers (« Copié ✓ » s'affiche). Les boutons ouvrent le site dans Safari.
- Le texte copié demande à l'IA de répondre dans un **format fixe** que l'appli sait relire.
- **L'appli mémorise l'approfondissement en cours** : en revenant de Safari (même si iOS a fermé l'appli entre-temps), on retombe directement sur l'étape 2.

### 5b. Étape 2 sur 3 : coller

```text
+--------------------------------------+
| < Retour          Approfondir  2/3   |
|--------------------------------------|
| Copie toute la réponse de l'IA et    |
| colle-la ici.                        |
|                                      |
| [  Coller depuis le presse-papiers ] |
|                                      |
| +----------------------------------+ |
| | ### QUESTIONS                    | |
| | - Une machine peut-elle avoir    | |
| | une vie intérieure ?             | |
| | ### RÉPONSES                     | |
| | - Le dualisme de Descartes…      | |
| |                                  | |
| +----------------------------------+ |
|                                      |
| [         Analyser           ]       |
|                                      |
| [Recommencer à l'étape 1]            |
+--------------------------------------+

  (si le texte n'est pas reconnu)
+--------------------------------------+
| /!\ Je n'ai pas reconnu le format.   |
| Vérifie que tu as copié toute la     |
| réponse, depuis « ### QUESTIONS ».   |
| [Réessayer]  [Recopier le texte 1/3] |
+--------------------------------------+
```

- Deux façons de coller : le gros bouton (iOS demande d'autoriser), ou appui long dans le champ → « Coller ».
- L'analyse est faite **sur le téléphone**, rien n'est envoyé.

### 5c. Étape 3 sur 3 : trier les propositions

```text
+--------------------------------------+
| < Retour          Approfondir  3/3   |
| 7 propositions · 2 acceptées         |
|--------------------------------------|
| QUESTION OUVERTE              2 sur 3|
| « Une machine pourrait-elle avoir    |
| une vie intérieure ? »               |
| Se rangera sous : ta réponse n°1     |
|                         [Changer]    |
| [ Rejeter ]           [ Accepter ]   |
|--------------------------------------|
| AUTRE RÉPONSE                 1 sur 2|
| « Le panpsychisme : la conscience    |
| est une propriété de toute matière » |
| Source citée : Philip Goff, 2019     |
| Se rangera en dernier (n°4)          |
| [ Rejeter ]           [ Accepter ]   |
|--------------------------------------|
| OBJECTION à ta réponse n°1           |
| « Ne pas savoir expliquer le         |
| ressenti ne prouve pas qu'il dépasse |
| la chimie. »                         |
| [ Rejeter ]           [ Accepter ]   |
|--------------------------------------|
| CONTRADICTION avec ton fil vert      |
| Ta n°1 ici ⟷ « Non, tout est         |
| déterminé » (Libre arbitre ?)        |
| [ Rejeter ]  [ Marquer contredit ]   |
|--------------------------------------|
|           [ Terminer (2 acceptées) ] |
+--------------------------------------+
```

- **Une décision par carte**. La carte traitée se replie (« Acceptée ✓ — annuler »). On peut aussi **modifier le texte** avant d'accepter (tap sur le texte).
- Une **autre réponse** acceptée arrive **en dernier** du classement : l'IA ne change jamais le fil vert, c'est B qui réordonne.
- Une **objection** acceptée devient une sous-question de la réponse visée : « Que répondre à : … ? » (voir Points à trancher).
- « Terminer » avec des cartes non traitées : elles sont abandonnées (confirmation demandée).

---

## 6. L'alerte de contradiction

Elle apparaît **au moment où l'action crée le problème** : on passe en n°1 une réponse qui contredit une autre réponse du fil vert, ou on marque « contredit » entre deux réponses du fil vert.

```text
+--------------------------------------+
|                                      |
|  /!\ Contradiction dans ton fil vert |
|                                      |
|  Tu viens de mettre en n°1 :         |
|  « Non : la conscience dépasse la    |
|  chimie du cerveau »                 |
|  (L'humain n'est-il qu'une machine?) |
|                                      |
|  Elle contredit ta n°1 :             |
|  « Non, tout est déterminé »         |
|  (Avons-nous un libre arbitre ?)     |
|                                      |
|  [ Garder les deux, je tranche     ] |
|  [ plus tard                       ] |
|  [ Revoir « Libre arbitre ? »      ] |
|  [ Annuler mon changement          ] |
|                                      |
+--------------------------------------+
```

```text
  (« Contradictions à trancher »,
   depuis le bandeau de l'Accueil
   ou du Fil vert)
+--------------------------------------+
| < Retour    Contradictions (1)       |
|--------------------------------------|
| « Non : la conscience dépasse la     |
| chimie du cerveau »                > |
|   L'humain : machine ? · n°1         |
|            ⟷ contredit               |
| « Non, tout est déterminé »        > |
|   Libre arbitre ? · n°1              |
|                                      |
| [Ce n'est plus une contradiction]    |
|--------------------------------------|
| Accueil  Fil vert  Astuces  Chercher |
+--------------------------------------+
```

- Fenêtre par-dessus l'écran ; les boutons pleine largeur, faciles au pouce. « Garder les deux » : l'alerte reste sur l'Accueil et le fil vert jusqu'à ce que ce soit réglé.
- Pour trancher : on ouvre l'une des deux questions et on change le classement, ou on retire le lien « contredit ».

---

## 7. L'historique d'une question (« ce que je pensais avant »)

```text
+--------------------------------------+
| < L'humain : machine ?               |
| Historique                           |
|--------------------------------------|
| 15 déc. 2026 · classement changé     |
|   Avant      →   Après               |
|   1 Oui, tout    1 Non, la           |
|     biologie       conscience…       |
|   2 Non, la      2 Oui, tout         |
|     conscience…    biologie          |
|   « Lu un article sur la conscience  |
|   des pieuvres »                     |
|--------------------------------------|
| 3 déc. 2026 · réponse modifiée       |
|   « Non : la conscience dépasse … »  |
|   Avant : « Non, il y a une âme »  > |
|--------------------------------------|
| 20 oct. 2026 · réponse ajoutée       |
|   « C'est une machine, mais pas      |
|   seulement » (via Approfondir)      |
|--------------------------------------|
| 2 sept. 2026 · question créée        |
|   1 Oui, tout se réduit à la         |
|     biologie                         |
|--------------------------------------|
| Accueil  Fil vert  Astuces  Chercher |
+--------------------------------------+
```

- Du plus récent au plus ancien. Chaque entrée : date, ce qui a changé, l'état d'avant, la raison si elle a été donnée.
- Tap sur « Avant : … » : texte complet de l'ancienne version. Rien n'est jamais effacé.

---

## 8. Les astuces et la recherche

### 8a. Liste des astuces

```text
+--------------------------------------+
| Astuces (23)              [+ Astuce] |
| +----------------------------------+ |
| | Filtrer les astuces…             | |
| +----------------------------------+ |
|--------------------------------------|
| Quand je panique avant une réunion > |
|   → Respirer 4 s / bloquer 4 s       |
|   #stress #réunion #panique          |
|--------------------------------------|
| Quand je n'arrive pas à trancher   > |
|   → Pile ou face, et observer ce     |
|     que j'espère pendant qu'elle     |
|     tourne                           |
|   #décider #trancher #hésiter        |
|--------------------------------------|
| Quand une envie me « commande »    > |
|   → Nommer l'émotion à voix basse    |
|   #impulsion #colère · soutient 1    |
|--------------------------------------|
| Accueil  Fil vert  Astuces  Chercher |
+--------------------------------------+
```

### 8b. Fiche astuce

```text
+--------------------------------------+
| < Astuces                 [Modifier] |
|--------------------------------------|
| SITUATION                            |
| Quand je n'arrive pas à trancher     |
| entre deux choix                     |
|                                      |
| ASTUCE                               |
| Jouer à pile ou face, et observer ce |
| que j'espère pendant que la pièce    |
| tourne.                              |
|                                      |
| POURQUOI ÇA MARCHE                   |
| Le tirage force une décision ; la    |
| réaction immédiate révèle la         |
| préférence que je n'osais pas voir.  |
|                                      |
| MOTS-DÉCLENCHEURS                    |
| [décider] [trancher] [hésiter]       |
|--------------------------------------|
| SOUTIENT (1 réponse)                 |
| « Les émotions savent souvent avant  |
| la raison »                          |
|   Comment décide-t-on ? · n°1      > |
| [+ Soutenir une réponse]             |
|--------------------------------------|
| Accueil  Fil vert  Astuces  Chercher |
+--------------------------------------+
```

- Création : 3 champs (Situation, Astuce, Pourquoi) + déclencheurs séparés par des virgules.
- « Soutenir une réponse » : recherche d'une réponse, l'astuce s'affiche ensuite sur la fiche de cette réponse (écran 3).

### 8c. Recherche (onglet « Chercher »)

```text
+--------------------------------------+
| +----------------------------------+ |
| | tranhcer                     (x) | |
| +----------------------------------+ |
|--------------------------------------|
| ASTUCES (1)                          |
| Quand je n'arrive pas à trancher   > |
|   déclencheur : [trancher]           |
|--------------------------------------|
| QUESTIONS (1)                        |
| Comment trancher entre raison et   > |
| émotion ?                            |
|--------------------------------------|
| RÉPONSES (1)                         |
| « Les émotions savent souvent      > |
| avant la raison » · n°1 ●            |
|--------------------------------------|
| IDÉES À TRIER (0)                    |
|--------------------------------------|
| Accueil  Fil vert  Astuces  Chercher |
+--------------------------------------+
```

- Résultats **à chaque lettre**, tolérants aux fautes, aux accents et aux majuscules (« tranhcer » trouve « trancher »). Le mot trouvé est surligné.
- Groupés par type ; un tap ouvre l'élément. Aucun résultat : « Rien trouvé pour “…” — [L'ajouter en idée] ».
- Le champ prend le focus dès l'ouverture de l'onglet (clavier tout de suite).

---

## 9. La sauvegarde

```text
+--------------------------------------+
| < Accueil              Sauvegarde    |
|--------------------------------------|
| Dernière sauvegarde :                |
| 6 déc. 2026 (il y a 9 jours)         |
| 14 changements depuis                |
|                                      |
| [ Exporter maintenant ]              |
| Crée guide-de-vie-2026-12-15.json    |
| → Enregistrer dans Fichiers, iCloud, |
|   ou s'envoyer par mail              |
|--------------------------------------|
| IMPORTER UN FICHIER                  |
| [ Fusionner avec mes données ]       |
|   ajoute ce qui manque, ne perd rien |
| [ Tout remplacer ]                   |
|   une sauvegarde de l'état actuel    |
|   est faite d'abord                  |
|--------------------------------------|
| Stockage protégé par iOS : oui ✓     |
| Appli installée sur l'écran          |
| d'accueil : oui ✓                    |
|--------------------------------------|
| Accueil  Fil vert  Astuces  Chercher |
+--------------------------------------+
```

```text
  (bandeau sur l'Accueil, si plus de
   7 jours ET des changements depuis)
+--------------------------------------+
| /!\ Dernière sauvegarde : il y a     |
|     9 jours           [Sauvegarder]  |
+--------------------------------------+

  (si ouvert dans Safari au lieu de
   l'appli installée, en haut de tout)
+--------------------------------------+
| /!\ Tu es dans Safari : ces données  |
| sont séparées de l'appli installée.  |
| [Comment installer]                  |
+--------------------------------------+
```

- **Exporter** ouvre la feuille de partage iOS. « Sauvegarder » du bandeau fait la même chose en un tap, sans passer par cet écran.
- **Tout remplacer** demande une confirmation explicite. Fichier invalide : message clair, rien n'est modifié.

---

## 10. Ce qu'en dit la science

Légende : `▮` barre pleine (bleu `--accent`) · `▯` barre vide · `✕` croix orange · `(…)` bulle de pensée (gris) · `░` barres en pointillé. **Jamais de vert.** Le libellé texte est toujours affiché.

### 10a. Les 7 niveaux (glyphe + libellé)

```text
 Détaillé (fiche)                 Compact (listes, fil vert)
 ▮▮▮▮ Établi                      ▮▮▮▮ Établi
 ▮▮▮▯ Bien soutenu                ▮▮▮▯ Soutenu
 ▮▮▯▯ Débattu                     ▮▮▯▯ Débattu
 ▮▯▯▯ Hypothèse                   ▮▯▯▯ Hypothèse
 ✕▯▯▯▯ Contredit par les preuves  ✕ Contredit        (orange)
 (…)  Hors du champ de la science (…) Hors science   (gris)
 ░░░░ Non évalué                  (rien)
```

- 4 barres de **même hauteur** (pas un signal réseau). Hors science : pictogramme **à la place** de la jauge, jamais « 0 barre ».
- VoiceOver lit « Science : Débattu » (glyphe masqué).

### 10b. Variante compacte

```text
  FIL VERT
+--------------------------------------+
| ▾ L'être humain n'est-il qu'une      |
|   machine biologique ?               |
|   ● Non : la conscience dépasse  /!\ |
|     la chimie du cerveau             |
|     ▮▮▯▯ Débattu                     |
|  │ Qu'est-ce que la conscience ?     |
|  │ ● Un phénomène émergent           |
|  │   ▮▯▯▯ Hypothèse                  |
|--------------------------------------|
|   Qu'est-ce que la vie ?             |
|   ● Une information qui cherche      |
|     à durer                          |
|     ✕ Contredit par les preuves      |
|--------------------------------------|
|   Comment bien vivre ?               |
|   ● Choisir mes valeurs              |
|     (…) Hors science                 |
+--------------------------------------+
  (réponse non évaluée : pas de 3e ligne)
  (Contredit : libellé long dans le fil
   vert = l'avertissement doux, CA-S9)

  VUE QUESTION (ligne méta d'une réponse)
| 1  Non : la conscience dépasse la    |
|    chimie du cerveau                 |
|    1 astuce · /!\ 1 contradiction ·  |
|    ▮▮▯▯ Débattu                      |

  LISTE DES ASTUCES
| Quand je panique avant une réunion > |
| → Respirer 4 s, bloquer 4 s…         |
| #stress #réunion · ▮▮▮▯ Soutenu      |
```

### 10c. Variante détaillée (fiche réponse, sous « Pourquoi j'y crois »)

```text
  ÉVALUÉE
+--------------------------------------+
| CE QU'EN DIT LA SCIENCE              |
| ▮▮▯▯ Débattu                         |
| Preuves sérieuses dans plusieurs     |
| sens ; les spécialistes ne sont pas  |
| d'accord.                            |
| │ « Le "problème difficile" de la    |
| │ conscience reste ouvert ; aucune   |
| │ théorie ne fait consensus. »       |
| Sources                              |
| • Chalmers, The Conscious Mind, 1996 |
|   ✓ vérifiée                         |
| • Goff, Galileo's Error, 2019        |
|   (? non vérifiée)      [Vérifier]   |
| Proposé par l'IA, modifié par toi    |
| · 12 déc. 2026                       |
|                      [Mettre à jour] |
| ▸ Historique de l'évaluation (2)     |
+--------------------------------------+

  NON ÉVALUÉE
+--------------------------------------+
| CE QU'EN DIT LA SCIENCE              |
| ░░░░ Non évalué                      |
| Est-ce établi par la science,        |
| débattu, ou hors de son champ ?      |
|                          [Évaluer]   |
+--------------------------------------+

  À REVOIR (texte modifié après l'évaluation)
+--------------------------------------+
| CE QU'EN DIT LA SCIENCE              |
| +----------------------------------+ |
| | ↻ Évaluée avant la dernière      | |
| |   modification du texte —        | |
| |   à revoir ?    [Mettre à jour]  | |
| +----------------------------------+ |
| ▮▮▮▯ Bien soutenu                    |
| …                                    |
+--------------------------------------+

  CONTREDIT + DANS LE FIL VERT (avertissement doux)
+--------------------------------------+
| CE QU'EN DIT LA SCIENCE              |
| ┃ Cette réponse de ton fil vert va   |
| ┃ contre les preuves disponibles.    |
| ┃ Tu peux la garder : c'est ton      |
| ┃ choix.                             |
| ✕▯▯▯▯ Contredit par les preuves      |
| …                                    |
+--------------------------------------+
  (┃ = filet orange, fond gris clair,
   texte normal ; pas de triangle)

  HORS SCIENCE
| (…) Hors du champ de la science      |
| La science ne peut pas trancher :    |
| c'est une question de valeurs ou de  |
| sens. Ce n'est ni faux, ni faible.   |

  HISTORIQUE DE L'ÉVALUATION (déplié)
| ▾ Historique de l'évaluation (2)     |
|  12 déc. 2026 · ▮▮▯▯ Débattu         |
|     proposé par l'IA, modifié        |
|  3 nov. 2026  · ▮▯▯▯ Hypothèse       |
|     par toi                          |
|     ▸ Justification                  |
```

- Astuce : même carte, titre « LE POURQUOI, SELON LA SCIENCE », sous « Pourquoi ça marche ».
- « Vérifier » ouvre une recherche web sur la source ; au retour, le bouton devient « J'ai vérifié » (nouvelle évaluation datée, rien n'est écrasé).

### 10d. Feuille d'évaluation

```text
+--------------------------------------+
| [Annuler] Ce qu'en dit  [Enregistrer]|
|           la science                 |
|--------------------------------------|
| « Non : la conscience dépasse la     |
|   chimie du cerveau »                |
|                                      |
| NIVEAU                               |
| ( ) ▮▮▮▮ Établi                      |
|     Consensus, preuves massives.     |
|     Ex. : le feu brûle la peau.      |
| ( ) ▮▮▮▯ Bien soutenu                |
|     Preuves solides, quelques        |
|     questions ouvertes.              |
| (•) ▮▮▯▯ Débattu                     |
|     Les spécialistes ne sont pas     |
|     d'accord.                        |
| ( ) ▮▯▯▯ Hypothèse                   |
|     Plausible, peu de preuves.       |
| ( ) ✕▯▯▯▯ Contredit par les preuves  |
|     Les preuves vont contre.         |
| ------------------------------------ |
| ( ) (…) Hors du champ de la science  |
|     Valeurs, sens : la science ne    |
|     tranche pas. Ex. : la vie a-t-   |
|     elle un sens ?                   |
| ( ) ░░░░ Non évalué (remettre à zéro)|
|                                      |
| Justification (facultatif)           |
| +----------------------------------+ |
| | Le problème difficile reste      | |
| | ouvert…                          | |
| +----------------------------------+ |
| Une ou deux phrases. Si la réponse   |
| mêle un fait et des valeurs, évalue  |
| le fait.                             |
|                                      |
| Sources (facultatif)                 |
| +----------------------------------+ |
| | Chalmers, The Conscious Mind,1996| |
| +----------------------------------+ |
| +----------------------------------+ |
| | Lien (facultatif) https://…      | |
| +----------------------------------+ |
|                          [Retirer]   |
| [+ Ajouter une source]               |
|                                      |
| Ton évaluation est datée. L'ancienne |
| reste dans l'historique.             |
+--------------------------------------+
```

- Chaque ligne de niveau = un bouton radio de 56 px au moins. Aucun niveau choisi → « Enregistrer » désactivé + « Choisis un niveau ».
- « Enregistrer » reste visible au-dessus du clavier (en-tête de la feuille).

### 10e. Carte dans Approfondir (étape 3/3)

```text
+--------------------------------------+
| CE QU'EN DIT LA SCIENCE       1 sur 3|
| Réponse n°1 : « Non : la conscience  |
| dépasse la chimie du cerveau »       |
|                                      |
| Proposé : ▮▮▯▯ Débattu               |
| Actuel :  ▮▯▯▯ Hypothèse · 3 nov.    |
| │ « Aucune théorie de la conscience  |
| │ ne fait consensus… »               |
| Sources :                            |
| • Goff, Galileo's Error, 2019        |
|   (? non vérifiée)      [Vérifier]   |
| +----------------------------------+ |
| | (i) L'IA peut se tromper et      | |
| |  inventer des sources : vérifie  | |
| |  avant d'accepter.               | |
| +----------------------------------+ |
| [Modifier]                           |
| [ Rejeter ]          [ Accepter ]    |
+--------------------------------------+

  NIVEAU NON RECONNU
| Proposé : niveau non reconnu         |
|   « plutôt probable »                |
|   [Choisir le niveau]                |
| ...                                  |
| [ Rejeter ]  [ Accepter ] (grisé)    |
| Choisis d'abord un niveau.           |

  NUMÉRO DE RÉPONSE NON RECONNU
| À quelle réponse ?                   |
| [ Choisir…                       v ] |

  APRÈS DÉCISION
| Acceptée ✓ — Réponse n°1 : Débattu   |
|                           [Annuler]  |
```

- « Modifier » ouvre la feuille 10d pré-remplie (origine « proposé par l'IA, modifié par toi »).
- Même niveau qu'actuellement : « Même niveau que maintenant » ; accepter met à jour justification, sources et date.

### 10f. Résumé « Ta vérité » (bas du fil vert)

```text
|        12 réponses · 3 « je ne       |
|        sais pas » · au 16 déc.       |
| +----------------------------------+ |
| | TA VÉRITÉ                        | |
| | Ce qu'en dit la science sur tes  | |
| | 12 réponses du fil vert          | |
| |                                  | |
| | ▮▮▮▮ établies                 2  | |
| | ▮▮▯▯ débattues                3  | |
| | ▮▯▯▯ hypothèse                1  | |
| | ✕    contredite par les       1  | |
| |      preuves                     | |
| | (…)  hors science             4  | |
| | ░░░░ non évaluée              1  | |
| +----------------------------------+ |
```

- Seulement les niveaux présents, dans l'ordre de l'échelle ; accord au pluriel. Non interactif au MVP (filtre à l'étape 13).

### 10g. Avertissement doux (CA-S9)

```text
  Juste après l'action (toast, 8 s, en haut) :
+--------------------------------------+
| Cette réponse de ton fil vert va     |
| contre les preuves disponibles. Tu   |
| peux la garder : c'est ton choix.    |
+--------------------------------------+
  + dans le fil vert : « ✕ Contredit par
    les preuves » sous la réponse (10b)
  + sur la fiche : note à filet orange (10c)
  Jamais : bandeau sur l'Accueil, fenêtre
  bloquante, triangle d'alerte.
```

---

## Points à trancher (pour B)

1. **Accueil = racine de l'arbre** : on supprime l'onglet « Arbre » et on garde 4 onglets (Accueil, Fil vert, Astuces, Chercher). D'accord ?
2. **« Je ne sais pas encore » comme une ligne classable** : la mettre en n°1 dit « aucune réponse ne me convainc », sans rien supprimer. Ça te parle, ou tu préfères un simple interrupteur ?
3. **Réponses abandonnées** : elles restent simplement en bas du classement, ou tu veux une zone « Écartées » (gardées pour l'historique, mais repliées) ?
4. **Objection acceptée (Approfondir)** : elle devient une sous-question « Que répondre à : … ? » sous la réponse visée (proposé), ou une simple note attachée à la réponse ?
5. **Approfondir et vie privée** : le texte copié contient ta question, tes réponses et (si tu le coches) les titres de ton fil vert, envoyés à claude.ai ou ChatGPT gratuits. Par défaut, ces services peuvent utiliser les conversations pour s'entraîner (réglage à désactiver de ton côté). Le fil vert est-il inclus par défaut ou non ?
