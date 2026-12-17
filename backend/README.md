# Backend — API NestJS

Seul lecteur applicatif de la base `job_market` : expose les offres collectées
par le pipeline et les indicateurs du marché, en lecture seule. Même socle
qu'item_scrapper (NestJS 11 sur Fastify, DDD + CQRS-lite, driver MongoDB 6).

```bash
cp .env.example .env               # MONGODB_URI, BACKEND_AUTH_SECRET
npm run start:dev                  # :3001, Swagger UI sur /docs, contrat sur /openapi.json
npm run token -- moi@gmail.com     # jeton interne pour curl / « Authorize » de Swagger (15 min)
npm test                           # Jest — domaine, queries, API HTTP, sans base
```

## Routes (`/api/v1`, toutes authentifiées sauf les sondes)

| Route | Contenu |
|---|---|
| `GET /offers?q&rome&region&contract&salaryMin&salaryMax&source&page&pageSize` | offres **ouvertes** de toutes les sources (France Travail, Adzuna, Choisir le service public), les plus récentes d'abord, chacune avec sa `source` (`q` : recherche plein texte française ; `rome` : codes de tout niveau séparés par des virgules ; `salaryMin`/`salaryMax` : fourchette, cf. règles ; `source` : une seule source). Les doublons d'une autre source (`status: duplicate`, `pipeline/src/refine/deduplicate.py`) n'y sont pas |
| `GET /offers/facets?q&rome&region&contract&salaryMin&salaryMax&source` | nombre d'offres que donnerait chaque choix des filtres (métiers, régions, contrats, sources, paliers de salaire), les autres filtres restant tels quels, et total de la recherche |
| `GET /offers/interpret?question=` | recherche en langage naturel : le modèle local (Ollama) traduit la question en filtres de `/offers` (`q`, `region`, `contract`, `salaryMin`, `salaryMax`), validés par le backend ; propositions écartées dans `ignored`. 503 `ASSISTANT_DISABLED` sans `LLM_URL`, `ASSISTANT_UNAVAILABLE` si le modèle ne répond pas (cf. « Recherche en langage naturel ») |
| `GET /offers/:id` | détail d'une offre, ouverte ou fermée, avec le lien vers sa source (`offerUrl` : France Travail, annonce Adzuna, recherche par référence sur Choisir le service public) ; identifiants préfixés hors France Travail (`adzuna-…`, `csp-…`) |
| `GET /market/overview?rome&region` | offres ouvertes, publiées et fermées sur 7 jours, salaire médian, répartition des contrats, date des données |
| `GET /market/jobs?region&limit` | métiers ROME classés par offres ouvertes |
| `GET /market/salary-trend?rome&region` | salaire médian par mois de publication, 12 mois |
| `GET /market/regions?rome` | offres ouvertes et salaire médian par région |
| `GET /market/daily/snapshot?rome&departement` | photographie du jour d'un périmètre : offres ouvertes, nouvelles et fermées depuis la veille, âge et durée de vie (médiane, quartiles), salaire (médiane, quartiles) |
| `GET /market/daily/departements?rome` | départements classés par offres ouvertes, pour un métier ou tous |
| `GET /market/daily/jobs?departement&limit` | métiers classés par offres ouvertes, dans un département ou France entière |
| `GET /market/daily/history?rome&departement&days` | évolution jour par jour d'un périmètre (90 jours par défaut, 400 au plus) |
| `GET /market/filters` | régions, contrats et paliers de salaire proposés dans les filtres, date des données |
| `GET /market/job-tree` | arbre grands domaines > domaines > métiers des offres ouvertes, avec effectifs (filtre par métier) |
| `GET /market/job-profile?rome=` | ce que demandent les offres ouvertes d'un métier (compétences, qualités, permis, langues, expérience, horaires) : 10 éléments par genre en part des offres, part exigée, tendance en points sur 90 jours (au moins 28 jours de recul), éléments en hausse d'au moins 3 points, compétences de la fiche ROME absentes des offres ; rien sous 30 offres ouvertes (`domain/job-profile.ts`) |
| `GET /market/job-bridges?rome&departement` | passerelles de reconversion : jusqu'à 8 métiers dont la fiche ROME partage au moins 3 compétences principales (indice de Jaccard ≥ 0,15, `domain/job-bridges.ts` ; l'API ROME refuse ses « métiers proches »), avec offres ouvertes, salaire médian et écart, demandeurs par offre, en France ou dans le département |
| `GET /market/history?rome&departement` | le marché du métier depuis 2021 selon France Travail (`ft_market_quarterly.series`) : offres enregistrées (trimestre, 12 mois glissants) et demandeurs A, B, C par trimestre, somme des départements collectés ou un département ; évolution sur un an au même trimestre ; dernier trimestre tenu à l'écart tant que moins de 95 % des départements à jour l'ont relu (`domain/ft-market-history.ts`) |
| `GET /market/hiring-companies?rome` | le marché caché : par département, entreprises que La Bonne Boite juge susceptibles de recruter dans les 6 mois (`hiring_companies`, relevé mensuel des départements d'au moins 30 offres ouvertes) et employeurs distincts qui publient chez nous, intermédiaires exclus ; les deux ne s'emboîtent pas (pas de SIRET dans nos offres) |
| `GET /market/job-access?rome` | chances de retour à l'emploi : part des demandeurs A, B qui recherchent ce métier et ont retrouvé un emploi dans les 6 mois (API Accès à l'emploi, `ft_job_access`), par département et toutes durées d'emploi ; taux masqué sous 30 demandeurs estimés (retours ÷ taux), total pondéré (`domain/job-access.ts`) |
| `GET /market/jobseekers?rome=` | offres du trimestre, demandeurs A, B, C et demandeurs par offre, par département, au dernier trimestre publié par France Travail (ratio masqué sous 30 offres) |
| `GET /market/job-sheet?rome=` | fiche ROME 4.0 du métier : définition, accès, compétences, contextes de travail ; `sheet: null` si le référentiel ne l'a pas |
| `GET /health/live`, `/health/ready` | sondes Kubernetes (publiques) |

Paramètre inconnu ou mal formé → 400 avec un `code` stable (`INVALID_ROME_CODE`,
`INVALID_OFFER_SEARCH`…) ; offre inconnue → 404 `OFFER_NOT_FOUND`.

## Règles de calcul

- **Sources** : la liste d'offres montre toutes les sources ; **tous les
  indicateurs du marché (`/market/*`) ne comptent que France Travail**
  (`FRANCE_TRAVAIL_ONLY`, `modules/market/infrastructure/market.stages.ts`,
  même règle que la photographie du pipeline) : seule source balayée en
  entier chaque jour. Une offre sans champ `source` (collectée avant l'ajout
  des autres sources) est de France Travail.

- **Salaire** : brut annuel équivalent temps plein (35 h) retenu par le
  pipeline, milieu de la fourchette (`normalized.comparableSalary.mid`). Sont
  écartées les offres sans salaire lu, hors euros, en net, en alternance, ou
  marquées `min_above_max`, `below_minimum_wage`, `implausibly_high`,
  `range_too_wide` — règle tenue par le seul pipeline (`pipeline/src/refine/salary_value.py`), le backend ne lit
  que le champ plat. Une médiane n'est publiée qu'à partir de **30 offres**
  (`MIN_SALARY_SAMPLE`) et toujours avec son effectif — seul propriétaire :
  `modules/market/domain/salary-policy.ts`.
- **Fenêtre récente** : 7 jours (`RECENT_WINDOW_DAYS`). « Publiées » compte les
  offres créées chez France Travail dans la fenêtre ; « fermées », celles que
  la collecte a fermées (absentes de deux balayages complets).
- **Courbe des salaires** : par mois de création de l'offre, offres fermées
  comprises ; un mois antérieur au premier balayage est marqué
  `beforeCollection` (seules les offres encore en ligne à ce moment-là y
  figurent).
- **Date des données** (`dataAsOf`) : début du dernier balayage complet.
- **Filtre par métier** (`rome`) : jusqu'à 50 codes (`MAX_ROME_SELECTIONS`),
  chacun grand domaine (`K`), domaine professionnel (`K23`) ou métier
  (`K2304`). Un code est le préfixe des métiers qu'il contient : `K23` retient
  `K2301`…`K2399` (expression ancrée `/^K23/`, servie par l'index sur
  `payload.romeCode`). Les codes se combinent en OU.
- **Filtre de salaire** (`salaryMin`, `salaryMax`, euros brut annuel temps
  plein, bornes facultatives) : une offre est retenue si sa fourchette
  **chevauche** celle demandée (`max offre ≥ salaryMin` et
  `min offre ≤ salaryMax`, sur `normalized.comparableSalary`). Dès qu'une
  borne est posée, seules les offres au salaire exploitable (mêmes exclusions
  que les médianes) restent. Paliers
  proposés par l'app : `SALARY_FILTER_STEPS` (`salary-policy.ts`).
- **Comptes par choix** (`/offers/facets`) : chaque critère est compté **sans
  lui-même** (`OfferSearch.without`) et sous tous les autres. Un métier se
  compte sans les métiers déjà cochés (les métiers se combinent en OU : en
  cocher un de plus élargit), mais sous la région, le contrat, le salaire et
  le texte choisis ; un palier du minimum de salaire, sous le maximum choisi.
  Métiers rendus par code à 5 caractères : un domaine additionne ses métiers.
  Six requêtes en parallèle, servies sans texte par l'index couvrant
  `offer_facets` ; résultat gardé 10 minutes par combinaison de filtres.
- **Fiche métier** (`/market/job-sheet`) : lue telle quelle dans
  `rome_job_sheets` (recopiée par le pipeline depuis l'API ROME 4.0 Métiers,
  détail par lots de 300 par nuit) ; `detailed: false` tant que compétences
  et contextes n'ont pas encore été lus. Cache mémoire 10 min comme le reste.
- **Arbre des métiers** (`/market/job-tree`) : hiérarchie tirée du code ROME,
  libellés de `rome_referential` (recopié chaque nuit par le pipeline depuis
  l'API ROME 4.0), à défaut celui des offres, à défaut le code. Seuls les
  nœuds ayant au moins une offre ouverte figurent.

## Recherche en langage naturel

« CDI de développeur Python à Lyon, au moins 45k » devient
`q=développeur python&region=84&contract=cdi&salaryMin=45000`. Le frontend
redirige ensuite vers la liste filtrée : l'utilisateur voit des filtres
ordinaires, qu'il corrige s'il le faut.

- **Modèle local** : Ollama (`LLM_URL`, `LLM_MODEL`, défaut `qwen2.5:1.5b`),
  déployé par le composant `k8s/components/ollama` si `k8s/install.sh` en
  reçoit un, sous une limite mémoire elle aussi demandée par `install.sh`
  (défaut 2 560 Mi). CPU seul, nœud de 15 Gio partagé avec MongoDB
  (≈ 6,4 Gio) et Airflow (≈ 2 Gio) : un 1,5B Q4 tient en ≈ 1,2 Gio chargé ;
  un 3B (≈ 3 Gio) **ne tient pas** — en production, la mémoire libre est
  tombée sous 1 Gio et le noyau a tué k3s-server. Une question coûte
  ≈ 500 tokens lus et ≈ 60 écrits (le premier appel après 30 min
  d'inactivité recharge le modèle).
- **Sortie contrainte** : schéma JSON (`INTERPRETATION_SCHEMA`) traduit en
  grammaire par Ollama ; régions et contrats y sont des listes fermées.
  Température 0 : même question, mêmes filtres.
- **Filtres inventés** : un petit modèle en ajoute que la question ne dit
  pas (« infirmier en Bretagne » → indépendant). Région, contrat et salaire
  ne sont gardés que si la question les cite (`question-clues.ts` : nom ou
  autre nom de région, ville connue, mot du contrat, montant). Une région ou
  un salaire que la question donne sans ambiguïté remplace celui du modèle
  (« boulanger à Lyon au moins 2000 euros » → 84, 24 000 €). Une période
  dite après le montant prime sur sa plage : « 12 euros de l'heure » ou
  « 12 €/h » → 21 840 € (× 151,67 h × 12, base du pipeline) ; « taux
  horaire de 11 € » aussi (période dite juste avant) ; « par mois »
  × 12, « par an » tel quel ; le reste va
  dans `ignored`. Une ville absente de la liste fait perdre le filtre de
  région, jamais en inventer un.
- **Le modèle ne décide de rien** : sa réponse repasse par
  `toSearchCriteria` (`modules/offers/domain/natural-search.ts`), fonctions
  pures. Région inconnue, contrat hors liste, salaire invraisemblable :
  écartés et cités dans `ignored`. Un montant sous 1 000 est lu en milliers
  (« 45 » → 45 000), de 1 000 à 10 000 comme mensuel (× 12) — un brut
  annuel temps plein ne descend pas sous le SMIC.
- **Cache** : une heure par question (casse et accents ignorés) ; la réponse
  ne dépend pas des offres.
- **Mesure** : chaque appel journalise sa durée et ses tokens lus et écrits
  (jamais la question) : `kubectl logs deployment/job-market-backend | grep interprétation`.
- **Régions** : `shared/domain/region-names.ts`, copie de la table du
  pipeline (`pipeline/src/refine/regions.py`, propriétaire), vérifiée par test.

## Photographie quotidienne (`market_stats_daily`)

Les routes `/market/daily/*` lisent la photographie écrite chaque nuit par le
pipeline (`pipeline/src/aggregate/market_stats.py`, définitions dans
`pipeline/README.md`) : aucune agrégation, une lecture indexée par écran,
même cache de 10 minutes. Le salaire (médiane **et** quartiles) est masqué
sous 30 offres comme ailleurs ; l'ancienneté ne l'est jamais, l'effectif
l'accompagne. La règle d'exclusion des salaires n'existe qu'en un exemplaire,
`pipeline/src/refine/salary_value.py`, pour la photographie comme pour le
champ `comparableSalary` que lisent les écrans à la demande.

## Agrégats calculés à la demande

Les indicateurs sont calculés sur `offers` à chaque demande, puis gardés
10 minutes en mémoire (`MARKET_CACHE_TTL_MS`). `$median` exige **MongoDB ≥ 7.0**
(l'instance d'item_scrapper est en `mongo:7`). Si les temps de réponse
deviennent gênants sur le stock réel, l'étape suivante est de faire écrire ces
agrégats par le pipeline chaque nuit et de remplacer `MongoMarketReadModel` —
le port `MarketReadModel` et tout le reste ne changent pas.

Les index des écrans (dont l'index texte `offers_text`) sont créés au
démarrage **sans bloquer** : le premier démarrage sur un gros stock reste
sous le délai de la sonde de vivacité ; la recherche texte répond en erreur
tant que l'index texte n'est pas construit. Liste, raison de chacun et index
remplacés (supprimés après la création de leur successeur) :
`shared/infrastructure/mongo/indexes.ts`. Deux règles les guident :

- **tri lu dans l'index** : la liste trie par `payload.dateCreation` puis
  `_id` ; l'index doit porter les deux, après les égalités du filtre
  (`status`, puis région, métier ou contrat), sinon MongoDB trie en mémoire
  toutes les offres retenues à chaque page ;
- **lecture couverte** : `offer_facets` contient tous les champs que lisent
  l'arbre des métiers et les comptes des filtres ; MongoDB répond depuis
  l'index sans ouvrir les offres (plusieurs Ko chacune). Aucun champ tableau
  ne doit y entrer (index multiclé = jamais couvrant).

Vérifier sur la vraie base après un changement : `explain("executionStats")`
de la requête, étape `IXSCAN` sans `SORT` pour la liste, `PROJECTION_COVERED`
(ou `totalDocsExamined: 0`) pour les comptes.

## Authentification

Identique à item_scrapper : le frontend authentifie l'utilisateur (Google),
puis signe à chaque appel un JWT HS256 de 60 s (`iss = job-market-frontend`,
`aud = job-market-backend`, `sub` = adresse vérifiée) avec
`BACKEND_AUTH_SECRET`. La garde globale (`AuthGuard`) refuse tout le reste ;
seules les sondes sont `@Public()`. Le backend ne parle jamais à Google.
