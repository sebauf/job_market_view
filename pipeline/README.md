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
.venv/bin/python -m src.maintenance.purge_raw   # purge du brut > 30 jours (supprime des données)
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
| `salary` | `salary.py` | `status` (`parsed`, `absent`, `unparsed`), `source` (`label` ou `comment`), `period`, `currency`, `basis` (`gross`/`net`), `min`/`max`, `monthsPerYear`, `annualMin`/`annualMax` (brut annuel versé), `fullTimeAnnualMin`/`Max` (équivalent temps plein 35 h), `flags` |

- **Incrémental** : seules les offres nouvelles, actualisées
  (`dateActualisation`) ou normalisées par une autre `NORMALIZATION_VERSION`
  sont traitées. Changer une règle = incrémenter cette version.
- **Rien n'est corrigé en silence** : un salaire sous le SMIC, invraisemblable
  ou supposé à temps plein porte un drapeau dans `salary.flags` ; c'est
  l'agrégation qui décide d'exclure.
- Chaque passage est journalisé dans `ingestion_runs` (`kind: "normalize"`) avec
  la répartition des niveaux de lieu, des catégories de contrat, des statuts et
  des drapeaux de salaire : une hausse de `unparsed` signale un nouveau format
  de libellé chez France Travail.
- Seuils à tenir à jour : `MINIMUM_HOURLY_WAGE` (SMIC, à chaque
  revalorisation) dans `salary.py`.

## Déploiement (cluster d'item_scrapper)

- Image `ghcr.io/<owner>/job_market_view-pipeline:main`, publiée par
  `.github/workflows/pipeline.yml` à chaque push sur `main` (plus un tag
  immuable `sha-<7 caractères>` par commit, pour revenir en arrière en
  posant `JOB_MARKET_PIPELINE_IMAGE`).
- Secret `job-market-secrets` dans le namespace `price-tracker` :
  `k8s/base/secrets.env.example` → `secrets.env`, puis `kubectl apply -k k8s/base`.
- DAG `airflow/dags/job_market_dag.py` (balayage → normalisation, balayage →
  purge) : à copier dans `airflow/dags/`
  d'item_scrapper (l'image Airflow intègre ses DAGs) en remplaçant
  `YOUR_GITHUB_USERNAME`, ou en posant `JOB_MARKET_PIPELINE_IMAGE` sur le
  scheduler. Le DAG naît en pause, comme tous les nouveaux DAGs.

## Non vérifié contre l'API réelle

Le code suit la documentation publique de l'API, mais n'a pas encore tourné
contre elle. Points à surveiller au premier balayage (`ingestion_runs`) :
bornes des filtres de date (incluses ou non), plafond éventuel sur l'étendue
d'une recherche par dates, format exact de `Content-Range`, couverture réelle.
