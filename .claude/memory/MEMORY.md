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
