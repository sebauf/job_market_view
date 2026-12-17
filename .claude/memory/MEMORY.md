# Mémoire consolidée des sessions passées

Leçons, pièges et décisions des sessions précédentes que `CLAUDE.md` ne dit pas
encore. Dépôt public : connaissance du code seulement, rien sur le serveur réel,
ses adresses ou une personne. Aucune session consolidée pour l'instant
(créé le 2026-12-09, en reprenant le harnais de item_scrapper).

## Leçons et pièges

- L'API Offres d'emploi plafonne une recherche à 1 150 résultats (index de
  début ≤ 1 000, de fin ≤ 1 149, 150 par page) : toute collecte exhaustive
  découpe en tranches et vérifie le total de l'en-tête `Content-Range`.
- `$median` (agrégats du backend) exige MongoDB ≥ 7.0. Les tests du backend
  n'exécutent pas les agrégations (pas de mongod en CI) : les briques sont
  testées comme données (`market.stages.spec.ts`), à vérifier contre une
  vraie base après tout changement de pipeline d'agrégation.
- L'API ne garde aucun historique : une offre pourvue disparaît. Les tendances
  n'existent que si le dépôt photographie le stock lui-même, chaque jour.
- `npm run gen:api` sans MongoDB : le backend refuse de démarrer sans base ;
  on peut produire `/openapi.json` en compilant `AppModule` avec
  `@nestjs/testing` et `MONGO_CLIENT` remplacé par un `MongoClient` non
  connecté, puis servir le fichier et pointer `BACKEND_URL` dessus.

## Décisions et pourquoi

- Pile reprise de item_scrapper (Airflow + KubernetesPodOperator, MongoDB,
  NestJS, Next.js) pour réutiliser le cluster et ses conventions.
- Périmètre : France entière, tous métiers ROME.
- Appli mobile = **PWA** Next.js (pas de store, pas de Capacitor), comme
  item_scrapper : une seule base de code, même session Google, installable
  sur Android et iOS. Une PWA ne s'installe qu'en HTTPS.
- Agrégats du marché calculés **à la demande** par le backend sur `offers`
  (+ cache mémoire 10 min) plutôt que précalculés par le pipeline : premier
  jet. À basculer vers des collections d'agrégats écrites par le pipeline si
  les temps de réponse le demandent (seul `MongoMarketReadModel` change).
- **Airflow partagé, DAG livré par image** (2026-12-09) : git-sync refusé (tout
  commit de la branche suivie part en production sans validation) ; copie
  manuelle dans l'image d'item_scrapper abandonnée (couplage des releases).
  Image de DAG fixée par digest dans le déploiement d'Airflow ; elle embarque
  le digest du pipeline, pour qu'un seul geste déploie ou annule les deux.
- **Statistiques par métier et département** (2026-12-10) : photographie
  quotidienne `market_stats_daily` écrite par le pipeline (tâche
  `market_stats` après `normalize`, `all_done`), conservée sans limite, quatre
  niveaux additifs (France, ROME, département, ROME × département). Les
  écrans par région restent calculés à la demande (choix : valider la
  photographie avant de basculer).
- **Stockage des offres** (2026-12-10) : `offers` et `offers_raw` en
  compression zstd (2 à 3 fois moins de disque que snappy, mesuré sur une base
  réelle de l'ordre du Go), créées explicitement avant toute écriture par le
  pipeline (`ensure_collections`) et par le backend (`ensureCompressedCollections`,
  plutôt que de différer ses index : sans index texte, la recherche
  échouerait jusqu'au redémarrage suivant). Rétention de `offers_raw` ramenée
  de 30 à 14 jours. Motif : croissance disque estimée à ~25 Go/an, disque
  partagé avec item_scrapper. mongomock refuse l'option `storageEngine` :
  les tests espionnent `create_collection` (fixture
  `created_collection_options`).
- **Comptes des filtres et salaire exploitable** (2026-12-10) : nombres par
  choix (facettes) mis à jour **en direct** pendant qu'on coche (petit script
  client, la page reste utilisable sans JS) et dans toutes les listes, y
  compris Région et Contrat. Le pipeline écrit `normalized.comparableSalary`
  (normalisation v2), seul propriétaire de la règle d'exclusion : le backend
  ne lit plus `flags` (tableau → index multiclé, jamais couvrant). Plus de
  duplication pipeline/backend de cette règle.
- **Normalisation v3 : salaires et entreprise** (2026-12-11), décidée sur une
  analyse en lecture seule de la base de production (479 461 offres). Période
  corrigée seulement quand min **et** max tombent dans une plage sans
  ambiguïté (9–100 € horaire, 1 000–10 000 € mensuel, ≥ 15 000 € annuel ;
  rien entre deux plages), drapeau `period_corrected`, valeur saisie gardée
  (`declaredPeriod`), libellé structuré seulement (dans un commentaire,
  « prime annuelle de 1 500 € » deviendrait un salaire), jamais hors euros
  (les francs CFP tomberaient dans les plages). Toute l'alternance exclue (`work_study`) : n'exclure que les
  alternants sous le SMIC biaisait la médiane vers le haut. Fourchette > 3×
  exclue. Montant seul sans période d'un commentaire (1 000–10 000 €) lu
  comme mensuel (`assumed_period`) ; pas de conversion net → brut, le net
  reste exclu. SMIC en table datée selon `dateCreation` (un recalcul du stock
  ne doit pas juger une offre de juin au barème de décembre). Entreprise :
  rien deviné quand le nom manque (`status` + partenaire `via`), clé pliée
  sans table d'alias, `intermediary` par NAF 78 (ou 85 + alternance), limites
  écrites dans `company.py`. Les photographies `market_stats_daily` d'avant
  restent en v2 : marche dans la série des salaires, recalcul de l'historique
  proposé mais non implémenté (`pipeline/README.md`).
- **LLM local pour la recherche en langage naturel** (2026-12-14) : premier
  usage choisi parmi trois (recherche en langage naturel, enrichissement des
  offres par le pipeline, résumé d'offre) parce que la machine du cluster
  n'a pas de GPU : sur CPU, lire le prompt domine, et une question (≈ 500
  tokens) coûte bien moins qu'une description d'offre à chaque nouvelle
  offre. Ollama plutôt que llama.cpp nu : image officielle, téléchargement
  des modèles, sortie par schéma JSON. Le modèle remplit les filtres
  existants (redirection vers `/offers`), jamais une requête Mongo. Les
  générateurs d'un overlay passent **avant** ses composants : `install.sh`
  surcharge le modèle par un second composant local (`overlays/local/llm-model`),
  un `configMapGenerator` `behavior: merge` dans l'overlay échoue. Le
  `namespace:` d'une base ne couvre pas les composants de l'overlay : il est
  répété dans l'overlay généré, sinon Ollama part dans `default` et les
  `configMapKeyRef` du backend perdent le suffixe haché (bug de la PR 15,
  invisible pour kubeconform ; `install_test.sh` le vérifie désormais).
  **Mémoire** : un 3B (ministral-3:3b, ≈ 3 Gio) ne tient pas sur le nœud
  (15 Gio, MongoDB ≈ 6,4 Gio, Airflow ≈ 2 Gio) : sous une limite de 6 Gi,
  la mémoire libre est tombée sous 1 Gio et le noyau a tué k3s-server. Défaut
  passé à qwen2.5:1.5b (≈ 1,2 Gio) sous 2 560 Mi, limite demandée par
  `install.sh`. Une limite au-delà de la mémoire libre ne protège rien.
  **Qualité** : le 1,5B invente des filtres (contrat, région, salaire mensuel
  lu ×10) ; d'où la confrontation à la question (`question-clues.ts`).
- **Autres sources d'offres** (2026-12-17) : Adzuna (API, clé gratuite,
  usage personnel) et Choisir le service public (CSV data.gouv.fr) ;
  APEC, Indeed, LinkedIn, WTTJ écartés (pas d'accès ouvert, CGU). Même
  collection `offers`, traduites **au format France Travail** (une couche
  de traduction par source) plutôt qu'une collection à part : recherche,
  index texte, facettes et écran d'offre inchangés. Les statistiques
  restent sur France Travail seul (`source` ∈ {`france_travail`, null}),
  pour ne pas faire bouger les séries au gré du quota Adzuna. Doublons
  d'autres sources en `status: duplicate` plutôt qu'un champ à part : tous
  les filtres `status: 'open'` existants (liste, facettes couvertes par
  l'index) les écartent sans changement. mongomock ne sait pas `$push` d'un
  document à champs calculés (`{id: "$_id"}` → vide) : `$project` puis
  `$push: "$$ROOT"`.
- Les index du backend sont créés sans bloquer le démarrage (différence
  voulue avec item_scrapper) : l'index texte sur tout le stock dépasserait le
  délai de la sonde de vivacité.

## Procédure de reprise (dreaming incrémental)
1. `list_sessions` (mine) : sessions closes de ce dépôt depuis la dernière consolidation, hors
   autres projets et sessions purement serveur/déploiement.
2. Lecture par lots (sous-agents, `list_events` `kinds: ["user","assistant"]`, remonter avec
   `before_id`) : leçons et décisions seulement, vérifiées dans le code, absentes de `CLAUDE.md`.
3. Fusionner : retirer ce que le code a rendu faux, promouvoir en `CLAUDE.md` ce qui devient
   convention, rayer les défauts corrigés, mettre la date à jour, rester ≤ ~180 lignes.
