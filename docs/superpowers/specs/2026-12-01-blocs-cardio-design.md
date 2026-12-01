# Blocs cardio dans les programmes — design

Date : 2026-12-01 · Demandé par Hugo

## Pourquoi

Hugo a mis sa propre prépa « athlète rugby » dans HS Coaching. La partie cardio
n'y rentrait pas : un bloc « 2 séries de 6 sprints de 6 s, 24 s de récup, 4 min
entre les séries » a dû être saisi comme 12 lignes « 6s » avec la pause dans une
note, les distances (« 30m ») et les calories n'ont pas de vraie place, et rien
ne lance le chrono tout seul pendant la séance.

Objectif : qu'un programme avec du cardio soit simple à créer pour le coach et
simple à suivre pour le client. Exigence d'Hugo : **« extrêmement accessible
pour tous »**, du débutant à l'athlète.

## Ce qu'on vise

- Le coach crée un bloc cardio en choisissant une machine, un type de bloc et en
  remplissant 2 à 5 champs, avec une phrase d'aperçu en français simple.
- Le client lance le bloc et l'appli enchaîne seule effort, récup et repos entre
  séries, avec un bip et une vibration à chaque changement, lisible de loin
  (téléphone posé sur la machine).
- À la fin du bloc, une saisie légère : une valeur facultative (calories, ou
  temps pour la distance) et un ressenti en un clic.

- Les personnes sans compte (invités) ont accès à tout : création des blocs et chrono (demande d'Hugo du 2026-12-01).

## Hors du chantier (non-objectifs)

- Circuit enchaîné de plusieurs exercices différents (muscu + cardio mélangés) :
  deuxième étape, après retours des clients.
- Progression automatique semaine par semaine (S1, S2…).
- Connexion aux machines, cardiofréquencemètres ou montres.

## Ce qui serait un échec même si ça marche

- Un débutant ne comprend pas quoi faire en regardant l'écran.
- Un programme existant change d'affichage ou casse (les exercices de muscu et les
  séries « au temps » actuelles doivent rester exactement comme aujourd'hui).
- Copier, dupliquer ou importer un programme perd les réglages cardio.

## Contraintes trouvées dans le code

- Appli web statique (GitHub Pages, `hscoaching/hsapp`), fichiers JS/HTML déjà
  compactés, édités tels quels ; base Supabase (projet `rvftqdbdibfylauartii`).
- Les lignes d'un programme sont dans `program_exercises` (une ligne par exercice,
  `sets`, `reps` texte, `rest_seconds`, `day_label`, `superset_group`…).
- Les lectures font `select=*`, donc une nouvelle colonne arrive partout toute
  seule. **Mais les écritures listent les colonnes à la main** : enregistrement
  et copie dans `programmes.html` et `admin-programmes.js` (deux endroits
  chacun au moins), import dans `import.js`. Il faut y ajouter la nouvelle
  colonne, sinon elle est perdue.
- L'écran de séance gère déjà des séries « au temps » (`data-timed="1"`, champs
  min/s + distance). On n'y touche pas pour les exercices qui ne sont pas des
  blocs cardio.
- Exports PDF/texte (`account.js`, `admin-clients.js`, `export.js`) affichent
  `sets × reps` : ils doivent afficher la phrase du bloc cardio à la place.
- Le thème de l'appli : noir et blanc, titres Cinzel en capitales, angles droits,
  frise grecque. Les maquettes validées par Hugo suivent ce thème.

## Approches envisagées

1. **Une colonne `cardio` (jsonb) sur `program_exercises`** — retenue par Hugo.
   Un bloc cardio reste une ligne du programme ; la colonne porte ses réglages.
   Copie, dossiers et historique continuent de marcher ; il suffit d'ajouter la
   colonne aux écritures listées plus haut.
2. Encoder les réglages dans la case `reps` (« int:6/24×6×2 ») : aucun
   changement de base, mais illisible dans les anciens écrans et exports, et
   fragile.
3. Une table séparée pour les blocs cardio : chaque écran qui affiche un
   programme devrait lire deux endroits ; beaucoup plus de travail et de bugs.

## Le design

### Données

Nouvelle colonne nullable `program_exercises.cardio jsonb`. Null = exercice
normal (rien ne change). Rempli = bloc cardio. Forme :

```json
{ "type": "int",            // "int" | "cont" | "dist" | "cal"
  "work_s": 6, "rest_s": 24, // int : effort / récup en secondes
  "reps": 6, "sets": 2,      // int : répétitions par série, séries
  "set_rest_s": 240,         // int : repos entre séries
  "preset": "tabata",        // facultatif : "tabata" | "emom"
  "duration_s": 1200,        // cont
  "distance_m": 500,         // dist
  "calories": 15,            // cal
  "intensity": "À fond" }    // texte choisi dans une liste
```

`dist` et `cal` utilisent `sets` et `rest_s`. La ligne garde un `exercise_id`
vers la machine (Air bike, Rameur, Vélo stationnaire…, déjà dans la
bibliothèque) ; `sets`/`reps` classiques sont remplis avec une valeur lisible
(par exemple `sets` = séries, `reps` = phrase courte) pour les écrans qui
ne connaissent pas encore le cardio.

Résultat de séance : on garde ce que l'appli enregistre déjà dans
`session_logs`, avec pour le bloc la valeur facultative (calories ou temps) et
le ressenti (« Facile », « Dur », « À fond »). Le builder choisit le champ le
plus simple qui ne casse pas les rapports existants.

### Côté coach (création)

Dans l'éditeur de programme, un bouton « Ajouter un bloc cardio » ouvre le
formulaire de la maquette validée :

- Machine (liste des exercices de catégorie Cardio + Air bike).
- Type : Intervalles · Continu · Distance · Calories.
- Intervalles : effort (s), récup (s), répétitions, séries, repos entre séries
  (min), intensité. Raccourcis **Tabata** (20 s / 10 s × 8, 1 série) et
  **EMOM** (une répétition par minute pendant N minutes : `work_s` + `rest_s` =
  60, le client fait l'effort puis se repose le reste de la minute).
- Continu : durée (min), intensité (Zone 2 / Modéré / Fort).
- Distance : distance (m), séries, récup. Calories : calories, séries, récup.
- Aperçu : la phrase que verra le client + la durée totale quand elle est
  calculable.

On peut modifier un bloc existant avec le même formulaire.

### Côté client (séance)

Dans la liste de la séance, un bloc cardio s'affiche comme une carte avec sa
phrase et un bouton « Démarrer ». Il ouvre l'écran chrono validé en maquette :

- Intervalles / Tabata / EMOM / Continu : 10 s de mise en route, puis
  enchaînement automatique. Effort = écran blanc, gros mot « FONCE » et chrono
  ; récup = écran noir. Barres de progression (une par répétition), « Série
  x/y », ligne « Ensuite : … ». Boutons Pause, Passer, Quitter.
- Distance / Calories : le client fait sa série, appuie sur « Série faite »,
  puis la récup se chronomètre seule.
- Bip court et vibration (si le téléphone le permet) à chaque changement ;
  l'écran reste allumé pendant le bloc (Wake Lock si disponible).
- Arrêt en cours de bloc : bouton « J'arrête là » avec confirmation. Si au moins un effort est fait, écran « Bloc arrêté » (« 4 sprints sur 12 »), le résultat partiel est enregistré avec « arrêté ». Rien de fait : rien n'est enregistré (demande d'Hugo du 2026-12-01).
- Fin du bloc : valeur facultative + ressenti en un clic, puis « Bloc suivant ».

### Affichage ailleurs

Les comptes rendus affichent aussi le résultat : « Air bike : 12/12 sprints · 3 min 50 s · Dur » ou « 4/12 sprints · arrêté · Dur ».

Exports PDF/texte, fiche client côté coach, rapport de séance : afficher la
phrase du bloc (« Air bike : 2 séries de 6 × 6 s, 24 s de récup, 4 min entre
les séries. À fond. ») au lieu de `sets × reps`.

## Choix laissés au builder

- Nom exact des fonctions, découpage en fichiers (nouveau fichier
  `cardio.js` probable, chargé par les pages concernées).
- Comment stocker le résultat du bloc dans `session_logs` sans casser les
  rapports.
- Version de l'appli et cache du service worker (`sw.js`) à incrémenter selon
  l'habitude du dépôt (messages de commit « (vNNN) »).
- Migration du programme d'Hugo « Prépa athlète rugby — 8 semaines » : remplacer
  ses lignes cardio bricolées (air bike activation, air bike sprints, rameur)
  par de vrais blocs une fois la fonction en ligne. La marche du fermier et la
  planche restent des exercices normaux (gainage, pas du cardio).
- Si aucun exercice de la bibliothèque ne correspond à la machine voulue (SkiErg
  par exemple), proposer les machines existantes et laisser le coach renommer
  la ligne (`custom_name`), comme pour les autres exercices.
