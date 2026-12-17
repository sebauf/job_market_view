# Pipeline — import des offres France Travail

Balayage complet quotidien de l'API Offres d'emploi v2 : toutes les offres en
ligne, France entière, tous métiers, écrites dans la base MongoDB `job_market`.

## Lancer

```bash
cd pipeline
python -m venv .venv && .venv/bin/pip install -r requirements-dev.txt
cp .env.example .env                 # MONGODB_URI, FT_CLIENT_ID, FT_CLIENT_SECRET
.venv/bin/python -m src.collect.full_scan       # balayage complet (code 1 si incomplet)
.venv/bin/python -m src.refine.normalize        # normalisation lieu / contrat / salaire (incrémentale)
.venv/bin/python -m src.aggregate.market_stats  # photographie du jour par métier et département
.venv/bin/python -m src.maintenance.purge_raw   # purge du brut > 14 jours (supprime des données)
.venv/bin/python -m src.collect.rome_referential  # référentiel ROME -> rome_referential (API ROME 4.0)
.venv/bin/python -m src.collect.rome_job_sheets   # fiches métiers ROME -> rome_job_sheets (même API)
.venv/bin/python -m src.collect.ft_market_stats   # offres et demandeurs par métier × département -> ft_market_quarterly
.venv/bin/python -m src.collect.adzuna_offers     # nouvelles annonces Adzuna -> offers (rien sans ADZUNA_APP_ID/KEY)
.venv/bin/python -m src.collect.public_service_offers  # offres en ligne de Choisir le service public -> offers
.venv/bin/python -m src.refine.deduplicate        # fermeture à expiration et dédoublonnage des autres sources
.venv/bin/python -m pytest                      # tests : ni réseau ni base
```

## Ce que fait un balayage

1. Compte les offres en ligne (recherche sans filtre, total de `Content-Range`).
2. Découpe les deux dernières années en fenêtres de 30 jours de date de
   création, puis coupe en deux toute fenêtre de plus de 1 150 offres (plafond
   d'une recherche), jusqu'à la seconde ; une seconde encore trop pleine est
   découpée par département (`src/collect/slicing.py`).
3. Lit chaque tranche par pages de 150 et écrit :
   - `offers_raw` : une version par (offre, `dateActualisation`) ;
   - `offers` : l'état courant, `firstSeenAt`, `lastSeenAt`, `status`, `closedAt`.
   Le champ `contact` (coordonnées du recruteur) n'est jamais stocké.
4. Enregistre le balayage dans `ingestion_runs` : complet seulement sans
   tranche en échec ni tronquée, et avec au moins 98 % du total annoncé.
5. S'il est complet, ferme les offres absentes des deux derniers balayages
   complets.

## Normalisation (`src/refine/`)

Après le balayage, `python -m src.refine.normalize` écrit dans chaque offre de
`offers` un sous-document `normalized`, calculé depuis `payload` par des
fonctions pures :

| Bloc | Module | Contenu principal |
|---|---|---|
| `location` | `geography.py` | `level` (`commune`, `departement`, `region`, `country`, `foreign`, `unknown`), `communeCode` (INSEE), `departementCode`, `regionCode` et `regionName` (COG INSEE), `postalCode`, `latitude`/`longitude` contrôlées |
| `contract` | `contract.py` | `code` de l'API, `category` (`cdi`, `cdd`, `interim`, `seasonal`, `self_employed`, `other`, `unknown`), `permanent`, `durationDays`, `workStudy` (alternance), `insertion` |
| `workingTime` | `contract.py` | `weeklyHours`, `fullTime` |
| `salary` | `salary.py` | `status` (`parsed`, `absent`, `unparsed`), `source` (`label` ou `comment`), `period` (après correction), `declaredPeriod` (saisie), `currency`, `basis` (`gross`/`net`), `min`/`max`, `monthsPerYear`, `annualMin`/`annualMax` (brut annuel versé), `fullTimeAnnualMin`/`Max` (équivalent temps plein 35 h), `flags` |
| `comparableSalary` | `salary_value.py` | salaire **exploitable** `{min, max, mid}` (brut annuel temps plein, en euros, hors drapeaux d'exclusion), `null` sinon — champ plat lu par le backend (filtre, comptes, médianes) |
| `company` | `company.py` | `name` (tel que publié), `key` (nom replié : casse, accents, formes juridiques, « France » final), `status` (`named`, `anonymous`, `partner_unnamed`), `via` (premier partenaire), `intermediary` (NAF 78, ou 85 en alternance) |

Drapeaux de salaire (`salary.flags`) :

| Drapeau | Sens | Exclu de `comparableSalary` |
|---|---|---|
| `min_above_max` | bornes inversées (remises dans l'ordre) | oui |
| `below_minimum_wage` | sous 95 % du SMIC en vigueur à la création de l'offre (`minimum_wage.py`) | oui |
| `implausibly_high` | plus de 300 000 € brut annuel temps plein | oui |
| `range_too_wide` | maximum plus de 3 fois le minimum | oui |
| `work_study` | alternance : payée en % du SMIC, jamais comparée au SMIC | oui, toute l'alternance |
| `period_corrected` | période du libellé (en euros) relue d'après le montant (« Mensuel de 12.31 Euros » → horaire) ; jamais pour un commentaire libre | non |
| `assumed_period` | commentaire sans période, montant seul de 1 000 à 10 000 € lu comme mensuel | non |
| `assumed_full_time` | durée du travail inconnue, temps plein supposé | non |
| `short_hours` | moins de 10 h par semaine (suivi) | non |

- **Incrémental** : seules les offres nouvelles, actualisées
  (`dateActualisation`) ou normalisées par une autre `NORMALIZATION_VERSION`
  sont traitées. Changer une règle = incrémenter cette version.
- **Rien n'est corrigé en silence** : un salaire sous le SMIC, invraisemblable
  ou supposé à temps plein porte un drapeau dans `salary.flags`. Les deux
  seules corrections (période contredite par le montant, période supposée
  d'un montant seul) portent elles aussi leur drapeau. La décision
  d'exclure est prise une seule fois, dans `salary_value.py`, et écrite dans
  `comparableSalary` : le backend ne connaît pas les drapeaux. Pourquoi un
  champ plat plutôt qu'un filtre sur `flags` : un tableau rend tout index
  « multiclé », et un index multiclé ne peut jamais répondre seul à une
  requête (lecture couverte) ; les comptes des filtres de l'app le peuvent
  grâce à ce champ (index `offer_facets` du backend). Changer la règle =
  incrémenter `NORMALIZATION_VERSION` (2 pour ce champ, 3 pour les
  corrections de salaire et l'entreprise, cf. « Normalisation v3 » plus bas).
- Chaque passage est journalisé dans `ingestion_runs` (`kind: "normalize"`) avec
  la répartition des niveaux de lieu, des catégories de contrat, des statuts et
  des drapeaux de salaire, des statuts d'entreprise (`companyStatuses`) et du
  nombre d'intermédiaires (`intermediaries`) : une hausse de `unparsed`
  signale un nouveau format de libellé chez France Travail.
- Table à tenir à jour : `MINIMUM_HOURLY_WAGES` et
  `MINIMUM_HOURLY_WAGES_MAYOTTE` (`minimum_wage.py`), une ligne datée à chaque
  revalorisation du SMIC.

### Normalisation v3 : rupture des photographies

Le passage à la version 3 recalcule tout `offers` la nuit du déploiement.
Les lignes de `market_stats_daily` écrites **avant** restent calculées avec
les règles v2 : la série des salaires (`salary`) présente une marche ce
jour-là, qui ne traduit aucun mouvement du marché. Ordres de grandeur
(base de production, décembre 2026) : environ 3 500 alternants sortent du
calcul, 1 750 fourchettes trop larges aussi (dont des milieux à 162 000 €/an),
environ 2 570 offres à période corrigée et une partie des 3 391 commentaires
`unparsed` y entrent. Les effectifs (`openOffers`, `newOffers`,
`closedOffers`, `age`, `lifetime`) ne dépendent pas de la normalisation des
salaires et ne bougent pas.

**Proposition, non implémentée : recalculer l'historique depuis `offers`.**
Les offres fermées y sont conservées avec `firstSeenAt`, `lastSeenAt`,
`closedAt` et, après la nuit v3, un `normalized` v3. Pour chaque jour passé
`D` de `market_stats_daily`, l'état du stock se reconstitue :
offre ouverte en `D` ⇔ `firstSeenAt ≤ asOf(D)` et (`closedAt` absent ou
`> asOf(D)`). Un script `python -m src.aggregate.rebuild_market_stats
--from AAAA-MM-JJ` réutiliserait `offer_facts` / `compute_rows` avec cet
état et la fenêtre de chaque jour, puis remplacerait les lignes du jour
(même `row_id`). Limites : le payload est celui de la **dernière** version de
l'offre (une offre actualisée entre-temps est recalculée avec son salaire le
plus récent), et `lastSeenAt` d'une offre encore ouverte ne dit pas si elle
était visible un jour donné ; à valider sur quelques jours avant de
remplacer toute la série. Ajouter `normalizationVersion` à chaque ligne
permettrait aussi au backend de signaler la rupture sur les courbes.

## Référentiel ROME (`rome_referential`)

Les offres ne portent que leur code métier (`K2304`) et son libellé. Le
filtre par métier de l'app affiche l'arborescence complète — grand domaine
(`K`), domaine professionnel (`K23`), métier (`K2304`) — dont les libellés
viennent de l'API **ROME 4.0 - Métiers** :

- un seul appel, `GET /partenaire/rome-metiers/v1/metiers/domaine-professionnel`
  avec `champs=code,libelle,grandDomaine(code,libelle),metiers(code,libelle)` ;
- jeton propre (scopes `api_rome-metiersv1 nomenclatureRome`), mêmes
  identifiants `FT_CLIENT_ID` / `FT_CLIENT_SECRET` : **l'application
  francetravail.io doit être abonnée à l'API « ROME 4.0 - Métiers »**, sinon
  le jeton est refusé et la tâche échoue (le reste du DAG n'en dépend pas) ;
- débit limité à 0,8 appel/s (1 annoncé) ;
- une ligne par nœud (`_id` = code, `level`, `label`, `parentCode`,
  `seenAt`) ; les nœuds que l'API ne rend plus sont supprimés ;
- la réponse est vérifiée avant toute écriture : les 14 grands domaines (A à
  N) doivent y être, chacun avec au moins un métier, sinon rien n'est écrit
  et la tâche sort en code 1 (la copie de la veille reste en place).

Tâche `rome_referential` du DAG, chaque nuit, indépendante du balayage. Tant
qu'elle n'a pas tourné, le backend classe quand même les offres (la
hiérarchie se lit dans le code) mais n'affiche que les codes des grands
domaines et des domaines.

## Fiches métiers ROME (`rome_job_sheets`)

L'écran métier de l'app montre, à côté des chiffres tirés des offres, ce
qu'est le métier : définition, accès à l'emploi, appellations, compétences
principales, contextes de travail, centres d'intérêt, emploi cadre ou
réglementé, transitions. Même API (**ROME 4.0 - Métiers**), même jeton et même
débit que le référentiel. Deux contraintes de l'API, relevées en décembre 2026,
imposent deux étapes :

- la liste `GET /metiers/metier` rend les 1 923 fiches en un appel (~3 Mo),
  mais refuse en 400 (« n'est pas selectionnable ») les compétences, les
  contextes de travail, les centres d'intérêt, les thèmes et `obsolete` ; elle
  n'accepte que `code,libelle,definition,accesEmploi,emploiCadre,
  emploiReglemente,transition*,appellations(libelle)` ;
- `GET /metiers/metier/{code}` rend tout, mais à 1 appel/s par application
  (`X-Ratelimit-*-Clientidlimiter`) : une demi-heure pour tout le référentiel.

Chaque nuit : la liste (vérifiée : au moins 1 500 fiches, sinon rien n'est
écrit et la tâche sort en code 1), puis un lot de 300 fiches détaillées
(jamais détaillées d'abord, puis les plus anciennes), environ 6 minutes.
Tout le référentiel est détaillé en 7 nuits, puis rafraîchi au même rythme.
Une fiche en échec est retentée au lot suivant ; un lot entièrement en échec
sort en code 1. Les textes arrivent avec des `\n` littéraux, remplacés par de
vrais sauts de ligne.

Tâche `rome_job_sheets` du DAG, après `rome_referential` (`all_done`) : les
deux ne tournent jamais ensemble, elles se partageraient la limite de
1 appel/s. Les mobilités entre métiers ne sont pas sélectionnables
(`mobilites` répond 400).

## Offres et demandeurs France Travail (`ft_market_quarterly`)

Pour dire combien de demandeurs d'emploi il y a pour une offre, par métier et
par département, le pipeline recopie deux indicateurs trimestriels de l'API
**Marché du travail** (`stats-offres-demandes-emploi/v1`, scopes
`api_stats-offres-demandes-emploiv1 offresetdemandesemploi`, abonnement de
l'application requis) :

| Indicateur | Appel (POST) | Nomenclature | Gardé |
|---|---|---|---|
| `OFF_1` offres enregistrées dans le trimestre | `indicateur/stat-offres` | `ORIGINEOFF` | `PE` (France Travail), `TOFF` (toutes sources), et leurs cumuls 12 mois |
| `DE_1` demandeurs en fin de trimestre | `indicateur/stat-demandeurs` | `CATCAND` | `A`, `ABC` |

Contraintes relevées en décembre 2026 : un appel par territoire × métier ×
indicateur (ni liste de codes ni filtre de période, champs inconnus ignorés en
silence), tout l'historique depuis 2021T1 à chaque réponse (jusqu'à ~1,5 Mo),
réponse vide = 200 sans `listeValeursParPeriode`, code ROME inconnu = 404,
effectifs **arrondis à la dizaine**, `codeTypeNomenclature` obligatoire.

Seuls les couples métier × département déjà vus par notre collecte
(`market_stats_daily`, ~62 000) sont lus. Un document par couple : série par
trimestre et dernier trimestre (`latest`), `status` (`ok`, `empty`,
`unknown_code`), `sourceVersion` = `datMaj` de la publication. Chaque nuit,
après `market_stats` (`all_done`) : un appel témoin (Paris × M1805) lit la
date de publication ; on relit au plus 12 000 couples jamais lus ou lus pour
une publication antérieure (2 appels chacun, ~50 min à 8 appels/s). Après une
publication trimestrielle, tout est relu en 6 nuits ; sinon la tâche ne fait
qu'un appel. Un couple en échec est retenté la nuit suivante ; un lot
entièrement en échec sort en code 1.

Non utilisés pour l'instant, mais disponibles : embauches (`stat-embauches`,
`CATCANDxDUREEEMP`), tension annuelle (`stat-perspective-employeur`,
`TYPE_TENSION`, 8 composantes), dynamique de l'emploi par territoire
(`stat-dynamique-emploi`, `DYNEMP`, activité `MOYENNE`).

## Marché caché : La Bonne Boite (`hiring_companies`)

`python -m src.collect.hiring_companies`, tâche du DAG après `job_profiles`
(`all_done`). Pour chaque couple métier × département d'au moins 30 offres
ouvertes à la dernière photographie (`MIN_OPEN_OFFERS`), deux nombres :

- `companies` : entreprises à fort potentiel d'embauche dans les 6 mois selon
  l'API La Bonne Boite v2 (`GET /nombreEntreprise?rome=…&department_number=…`,
  champ `hits` ; la Corse passe par `department` et son nom). Relu tous les
  30 jours (`REFRESH_DAYS`), 3 000 couples par nuit au plus à 1,6 appel/s
  (~31 min). Jeton propre : scopes `api_labonneboitev2 search office`.
- `publishers` : employeurs distincts qui publient une offre ouverte chez
  nous (`normalized.company.key`), intermédiaires exclus ; recalculé chaque
  nuit.

Les deux ne s'emboîtent pas : nos offres ne portent pas de SIRET. Format de
réponse pris dans la spécification OpenAPI (2.27.3), **pas encore vérifié sur
l'API réelle** : une réponse sans `hits` compte le couple en échec, un 400 ou
422 le marque `rejected`.

## Accès à l'emploi des demandeurs (`ft_job_access`)

`python -m src.collect.job_access`, tâche du DAG après `market_stats`
(`all_done`). API « Accès à l'emploi des demandeurs d'emploi », indicateur
`ACC_1` (`POST /v1/indicateur/stat-acces-emploi`, base
`…/partenaire/stats-perspectives-retour-emploi` **sans** `/v1` final),
nomenclature `DUREEEMP` (durée de l'emploi retrouvé : `SUP1M` plus d'un mois,
emploi durable, toutes durées). Mêmes couples que `ft_market_quarterly`, même
relecture par publication (`datMaj` de l'appel témoin Paris × M1805), 12 000
couples par nuit. Jeton propre : scopes `api_stats-perspectives-retour-emploiv1
retouremploi`.

**Écrit d'après la spécification OpenAPI 1.1, sans appel réel** (une
exploration antérieure recevait des 400 et 500). L'appel témoin essaie le
trimestre puis l'année et garde le premier qui rend des valeurs ; s'il
n'obtient rien, la tâche sort en code 1 sans écrire, avec la cause par type
de période dans le journal. Le journal donne aussi le champ où le taux a été
trouvé (`valeurPrincipaleTaux` ou `valeurSecondairePourcentage`), à vérifier
au premier passage avec l'échelle (pourcentage 0–100 supposé).

## Autres sources d'offres : Adzuna, Choisir le service public

France Travail reste la source de référence ; deux sources complètent la
liste d'offres de l'app. Toutes écrivent dans `offers`, **au format des
offres France Travail** (traduction dans `src/adzuna/translate.py` et
`src/public_service/translate.py`), avec un champ `source`
(`france_travail`, `adzuna`, `choisir_le_service_public`, cf.
`src/sources.py`). La normalisation, la recherche et l'écran d'une offre les
traitent donc sans cas particulier ; la version d'origine reste dans
`offers_raw` (14 jours).

| Source | Accès | Tâche | Ce qui est lu |
|---|---|---|---|
| Adzuna | API gratuite avec clé (`ADZUNA_APP_ID`, `ADZUNA_APP_KEY`, [inscription](https://developer.adzuna.com/signup)) ; usage personnel, mention « Adzuna » liée à son site sur chaque annonce | `adzuna_offers` | annonces des 2 derniers jours, les plus récentes d'abord, jusqu'à retrouver celles de la veille ou 200 appels (10 000 annonces) |
| Choisir le service public | [jeu de données data.gouv.fr](https://www.data.gouv.fr/datasets/les-offres-diffusees-sur-choisir-le-service-public) (DGAFP, Licence Ouverte 2.0), CSV hebdomadaire | `public_service_offers` | offres encore en ligne du dernier fichier (~31 000 au 22 novembre 2026), une fois par fichier |

APEC, Indeed, LinkedIn, Welcome to the Jungle : écartés, faute d'accès
ouvert (pas d'API publique, collecte automatique interdite par leurs
conditions).

### Ce qui change par rapport à France Travail

- **Statistiques : France Travail seul.** `market_stats`, `job_profiles`,
  `hiring_companies`, la fermeture par balayage et les agrégats du backend
  filtrent `source` (`FRANCE_TRAVAIL_ONLY` ; une offre sans `source`, écrite
  avant ce changement, compte comme France Travail). Adzuna n'est lu qu'en
  partie (quota) et le fichier public une fois par semaine : les mêler aux
  séries les ferait bouger au gré des quotas, et une offre reprise par
  plusieurs sites y compterait plusieurs fois.
- **Pas de code ROME** : Adzuna classe en une trentaine de catégories,
  Choisir le service public selon le répertoire des métiers de la fonction
  publique (gardé en `appellationlibelle`, lu par la recherche texte). Ces
  offres n'apparaissent pas dans le filtre par métier.
- **Fermeture à expiration** (`expiresAt`), faute de relire ces sources en
  entier : fin de publication annoncée + 1 jour (Choisir le service public,
  bornée à 6 mois), date de création + 30 jours (Adzuna, hypothèse à
  confronter aux durées de vie mesurées sur France Travail). Une offre dont
  la fin de publication est repoussée est rouverte.
- **Salaire** : Adzuna seulement, quand il est publié (une estimation
  d'Adzuna, `salary_is_predicted`, n'est pas reprise), lu comme un libellé
  « Annuel de … Euros » brut. Le fichier public n'en donne pas.

### Dédoublonnage (`src/refine/deduplicate.py`, tâche `deduplicate`)

La normalisation (version 4) écrit `normalized.dedupKey` =
`intitulé replié sans « H/F »|clé de l'employeur|département`
(`src/refine/dedup_key.py`), `None` s'il manque l'employeur ou le
département : dans le doute, aucun rapprochement. Chaque nuit, après la
normalisation, les offres visibles de même clé sont réunies :

- France Travail l'emporte : les offres des autres sources de même clé
  passent en `status: "duplicate"` (hors de la liste, toujours lisibles par
  leur adresse) ; une offre France Travail n'est jamais marquée ;
- entre autres sources seulement, la première vue reste ouverte ;
- le calcul est refait en entier : une offre redevient `open` quand celle qui
  la doublait se ferme.

Limites : une offre anonyme chez France Travail et nommée ailleurs n'est
pas rapprochée ; 85 % des offres de Choisir le service public n'ont pas
d'employeur nommé (seulement l'organisme de rattachement, « Communes ») et
ne sont donc jamais rapprochées.

La normalisation v4 n'ajoute que `dedupKey` : aucune règle de salaire, de
lieu ni de contrat ne change, les séries ne présentent pas de marche.

### Suivi

`ingestion_runs`, `kind` = `adzuna_offers` (pages, annonces lues, nouvelles,
illisibles, disponibles, `caughtUp` : la collecte de la veille est
rattrapée), `public_service_offers` (`fileDate`, `openOffers`) et
`deduplicate` (`closed`, `reopened`, `duplicates`, `marked`, `restored`).
`caughtUp: false` plusieurs nuits de suite : le quota de 200 appels ne
suffit plus à suivre Adzuna (`MAX_CALLS_PER_RUN`).

**Non vérifié contre l'API réelle d'Adzuna** (pas de clé au moment de
l'écriture) : forme de `location.area` pour la France (supposée pays,
région, département, commune) et quota réel du compte.

## Stockage : compression zstd et rétention du brut

`offers` et `offers_raw` sont compressées en **zstd** au lieu de snappy, le
défaut de WiredTiger. Mesure sur une base réelle (MongoDB 7.0, décembre
2026) : `offers` 1 212 → 414 Mo, `offers_raw` 717 → 351 Mo, soit 2 à 3 fois
moins de disque, pour un surcoût CPU négligeable à ce débit d'écriture.

- Le compresseur d'une collection se choisit **à sa création** et ne se change
  plus. Une création implicite (premier upsert, `create_index`) donnerait du
  snappy : le balayage appelle donc `ensure_collections`
  (`src/collect/store.py`) avant `ensure_indexes` et avant toute écriture, et
  le backend fait de même au démarrage pour `offers`
  (`backend/src/shared/infrastructure/mongo/indexes.ts`, réglage copié, à
  garder aligné). Une collection existante n'est jamais recréée ni convertie.
- `offers_raw` est purgée au-delà de **14 jours** (`RAW_RETENTION_DAYS`,
  `src/maintenance/purge_raw.py`) : le brut ne sert qu'à recalculer la
  normalisation après un changement de règle, et deux semaines y suffisent.
  Le plafond du brut passe d'environ 2 Go à environ 1 Go non compressé.
- `market_stats_daily` et `ingestion_runs`, petites, gardent le défaut.

### Convertir une base existante (snappy → zstd)

À faire à la main, **hors du créneau du DAG** (02:30 heure de Paris, et la
durée du balayage) et backend arrêté ou toléré en lecture seule, collection
par collection, dans `mongosh` sur la base `job_market`. Exemple pour
`offers` (même chose pour `offers_raw`) :

```javascript
// 1. Collection cible en zstd.
db.createCollection("offers_zstd", {
  storageEngine: { wiredTiger: { configString: "block_compressor=zstd" } },
});

// 2. Copie (côté serveur, sans transiter par le client).
db.offers.aggregate([{ $merge: { into: "offers_zstd" } }]);

// 3. Mêmes index que l'original, sauf _id. L'index texte se recrée depuis
//    ses `weights` (sa clé ne contient que _fts / _ftsx).
db.offers.getIndexes().filter((i) => i.name !== "_id_").forEach((i) => {
  const { key, v, ns, textIndexVersion, ...options } = i;
  const keys = i.weights
    ? Object.fromEntries(Object.keys(i.weights).map((field) => [field, "text"]))
    : key;
  db.offers_zstd.createIndex(keys, options);
});

// 4. Vérifier : mêmes comptes, mêmes noms d'index, compresseur zstd.
db.offers.countDocuments() === db.offers_zstd.countDocuments();
db.offers_zstd.getIndexes().map((i) => i.name);
db.offers_zstd.stats().wiredTiger.creationString.match(/block_compressor=\w+/)[0];

// 5. Bascule : l'ancienne est gardée sous un autre nom le temps de vérifier.
db.offers.renameCollection("offers_snappy");
db.offers_zstd.renameCollection("offers");

// 6. Après vérification (balayage suivant réussi, écrans corrects) :
db.offers_snappy.drop();
```

Si les comptes diffèrent (écriture pendant la copie), supprimer
`offers_zstd` et recommencer dans un créneau calme.

## Statistiques quotidiennes (`src/aggregate/`)

Après la normalisation, `python -m src.aggregate.market_stats` photographie le
marché dans `market_stats_daily`, une ligne par (jour, niveau, métier,
département). La photographie est **conservée** : l'API n'ayant pas
d'historique, c'est elle qui permet les courbes d'évolution.

| `level` | `romeCode` | `departementCode` |
|---|---|---|
| `national` | `None` | `None` |
| `rome` | code ROME | `None` |
| `departement` | `None` | code INSEE |
| `rome_departement` | code ROME | code INSEE |

Une offre sans code ROME ou sans département précis compte dans la case
`unknown` du niveau concerné : les niveaux restent additifs.

| Champ | Définition |
|---|---|
| `date` | jour de la photographie : début du balayage, heure de Paris |
| `asOf` | début du balayage photographié |
| `scanComplete` | `false` si ce balayage était incomplet (calcul fait quand même) |
| `windowStart` | calcul de la photographie précédente (24 h avant la toute première) |
| `openOffers` | offres ouvertes au moment du calcul |
| `newOffers` | offres dont `firstSeenAt` tombe dans la fenêtre |
| `closedOffers` | offres dont `closedAt` tombe dans la fenêtre |
| `age` | âge des offres ouvertes en jours (`asOf` − `dateCreation`) : effectif, médiane, quartiles, `over30DaysShare` |
| `lifetime` | durée de vie des offres fermées dans la fenêtre (`lastSeenAt` − `dateCreation`) |
| `salary` | brut annuel temps plein des offres ouvertes (`refine/salary_value.py`) : effectif, médiane, quartiles |

- La fenêtre des flux part de la photographie précédente, pas de « 24 h » :
  après un jour manqué, chaque entrée et chaque sortie est comptée une fois.
- La durée de vie utilise `lastSeenAt` (dernière fois que l'API montrait
  l'offre) et non `closedAt`, daté jusqu'à deux balayages plus tard.
- Rien n'est masqué ici : le seuil de 30 offres sous lequel le backend ne
  publie pas un salaire appartient au backend (`salary-policy.ts`).
  L'ancienneté n'est jamais masquée.
- Relancer le même jour remplace les lignes du jour (`delete` + `insert`).
- Chaque passage est journalisé dans `ingestion_runs` (`kind: "market_stats"`).
- Pas de reconstitution des jours antérieurs : la première photographie est
  celle de la première nuit où la tâche tourne.

## Profil des offres par métier (`job_profiles_daily`)

`python -m src.aggregate.job_profiles`, tâche `job_profiles` du DAG, après
`market_stats` (`all_done`). Chaque nuit, sur les offres **ouvertes** du
dernier balayage, une ligne par métier ROME (et `romeCode = "*"` pour la
France entière) compte ce que les offres demandent :

| Genre | Champ de l'API | Clé de regroupement |
|---|---|---|
| `skills` | `competences[]` (`code`, `libelle`, `exigence`) | code, sinon libellé plié |
| `qualities` | `qualitesProfessionnelles[]` | libellé plié |
| `licences` | `permis[]` | libellé plié |
| `languages` | `langues[]` | libellé plié |
| `schedules` | lignes de `dureeTravailLibelle` après la durée (« Travail en journée ») | libellé plié |
| `experience` | `experienceExige` (`D`, `S`, `E`) | débutant / souhaitée / exigée |

Règles (`src/refine/requirements.py`, fonctions pures) : un élément cité deux
fois par une offre compte une fois ; `required` compte les offres qui
l'exigent (`exigence = "E"`). Seuls les plus cités sont gardés
(`TOP_ITEMS` : 30 compétences, 15 qualités ou horaires, 10 permis ou
langues). `offersWith` compte les offres qui renseignent au moins un élément
du genre : le journal de la tâche le donne pour la France entière, un genre
tombé à 0 signale un champ que l'API ne rend plus.

**Conservation** : tout sur 120 jours (`DAILY_RETENTION_DAYS`, la tendance du
backend compare à 90 jours), puis le premier jour de chaque mois ; environ
1 500 lignes de 4 Ko par jour. Relancer le même jour remplace ses lignes.

**Non vérifié** : la forme de `competences`, `qualitesProfessionnelles`,
`permis`, `langues` et `experienceExige` suit la documentation de l'API ; leur
taux de remplissage réel est à lire dans le journal de la première nuit.

## Déploiement (cluster d'item_scrapper)

- Image `ghcr.io/<owner>/job_market_view-pipeline`, publiée par
  `.github/workflows/pipeline.yml` à chaque push sur `main` (tags `main` et
  `sha-<7 caractères>`). Les tâches Airflow ne la tirent pas par tag mais
  **par digest**, celui qu'embarque l'image de DAG.
- Image de DAG `ghcr.io/<owner>/job_market_view-dags`, publiée par le même
  workflow juste après : `airflow/dags/` + `pipeline_image.txt` (référence
  `…-pipeline@sha256:…` du même run). Le scheduler de l'Airflow partagé
  (item_scrapper) la lance en init container, fixée par son digest, et
  recopie le DAG dans `/opt/airflow/dags/job_market/`. Pour déployer : relever
  le digest dans le résumé du run « DAG — image » (ou sur la page du package
  GHCR), et le donner à `k8s/install.sh` d'item_scrapper (question « Digest de l'image de DAG job_market_view »).
  Le scheduler redémarre et charge la nouvelle version ; remettre l'ancien
  digest revient en arrière (DAG et pipeline ensemble).
- Pool Airflow `job_market` (2 créneaux : la normalisation, puis les
  statistiques, tournent en parallèle de la purge ; le balayage et les deux
  autres sources se partagent les créneaux, la troisième tâche attend) : créée au démarrage du scheduler d'item_scrapper.
  Sans elle, les tâches resteraient « scheduled » indéfiniment.
- Secret `job-market-secrets` dans le namespace `price-tracker` :
  écrit et appliqué par `k8s/install.sh` (à défaut : `k8s/base/secrets.env.example`
  → `secrets.env`, puis `kubectl apply -k`).
- Le DAG `job_market_full_scan` naît en pause, comme tous les nouveaux DAGs.
- Hors cluster (essai local), sans `pipeline_image.txt`, le DAG lit
  `JOB_MARKET_PIPELINE_IMAGE`, sinon le tag `main`.

## Non vérifié contre l'API réelle

Le code suit la documentation publique de l'API, mais n'a pas encore tourné
contre elle. Points à surveiller au premier balayage (`ingestion_runs`) :
bornes des filtres de date (incluses ou non), plafond éventuel sur l'étendue
d'une recherche par dates, format exact de `Content-Range`, couverture réelle.
