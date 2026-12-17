"""Balayage quotidien des offres France Travail, normalisation, statistiques, purge du brut, référentiel ROME.

Ce fichier tourne dans l'Airflow **partagé** hébergé par item_scrapper, sans
y être recopié : la CI de ce dépôt le publie dans une petite « image de DAG »
(`ghcr.io/<owner>/job_market_view-dags`, cf. `airflow/Dockerfile`), qu'un
init container du scheduler d'item_scrapper recopie dans
`/opt/airflow/dags/job_market/` à chaque démarrage. Cette image est fixée par
son digest dans le déploiement d'Airflow : rien de ce dépôt n'arrive en
production sans que ce digest soit changé à la main.

Cohabitation avec les DAGs des autres projets :

- tout `dag_id` de ce dépôt commence par `job_market_` (`DAG_ID_PREFIX`) : la
  base de métadonnées d'Airflow est commune, deux DAGs de même identifiant
  s'écraseraient l'un l'autre ;
- toutes les tâches passent par la pool `job_market` (`POOL`), créée par le
  scheduler d'item_scrapper : ce projet ne peut pas occuper plus de créneaux
  d'exécution que cette pool n'en a, quoi qu'il arrive à ses DAGs ;
- le code métier ne s'exécute jamais dans le processus d'Airflow : chaque
  tâche lance l'image du pipeline dans un Pod éphémère
  (`KubernetesPodOperator`), avec ses propres dépendances et le seul Secret
  `job-market-secrets`. Ce DAG n'importe donc rien de `pipeline/`, et ne
  dépend pas de `pipeline_tasks.py` d'item_scrapper, qui injecte le Secret
  d'item_scrapper dans tous ses Pods.

Image du pipeline lancée par les tâches (`pipeline_image()`), par ordre de
priorité :

1. `pipeline_image.txt`, posé à côté de ce fichier par la CI lors de la
   construction de l'image de DAG : la référence **par digest** de l'image du
   pipeline construite au même commit. Fixer l'image de DAG fixe donc aussi le
   code qui tourne, et un retour arrière ramène les deux ensemble ;
2. la variable `JOB_MARKET_PIPELINE_IMAGE` du scheduler (hors image de DAG :
   essais locaux) ;
3. le tag mobile `main` (`FALLBACK_PIPELINE_IMAGE`).

Horaires et délais :

- 02:30 heure de Paris : le stock de la nuit est stable et le scrape
  d'item_scrapper (01:00 + délai aléatoire) ne partage avec ce DAG que le
  scheduler, pas l'API appelée.
- 2 h de délai : le balayage national est estimé à 10-20 min à 8 appels/s ;
  la marge couvre les reprises sur 429/5xx et un stock plus gros que prévu.
- une relance après 30 min : un balayage incomplet sort en code 1 ; le
  relancer une fois rattrape une panne passagère de l'API.
- `max_active_runs=1` : deux balayages simultanés se disputeraient le débit
  autorisé de l'application francetravail.io.
- la normalisation suit le balayage **même s'il a échoué** (`all_done`) : les
  offres déjà écrites sont valides, et elle ne traite que les offres nouvelles
  ou actualisées. 1 h de délai : quelques minutes d'ordinaire, davantage la
  nuit où `NORMALIZATION_VERSION` change et où tout le stock est recalculé.
- les statistiques par métier et par département (`market_stats`) suivent la
  normalisation, **même en cas d'échec** (`all_done`) : une photographie
  manquée ne se rattrape jamais (l'API n'a pas d'historique) ; celle d'un
  balayage incomplet porte `scanComplete: false`. 30 min de délai : une
  lecture du stock ouvert, quelques minutes attendues.
- le référentiel ROME (`rome_referential` : libellés des grands domaines,
  domaines et métiers, pour le filtre par métier de l'app) est relu chaque
  nuit, **indépendamment** du balayage : un seul appel à l'API ROME, sur son
  propre jeton et son propre débit ; un échec laisse en place la copie de la
  veille. 10 min de délai : quelques secondes attendues.
- le profil des offres par métier (`job_profiles` : compétences, qualités,
  permis, langues, horaires, expérience demandés) suit les statistiques,
  **même en cas d'échec** (`all_done`), pour la même raison qu'elles : une
  photographie manquée ne se rattrape pas. Après `market_stats` plutôt qu'en
  parallèle : deux lectures complètes du stock à la fois chargeraient Mongo
  sans rien faire gagner. 30 min de délai : une lecture du stock ouvert.
- les entreprises susceptibles de recruter (`hiring_companies` : La Bonne
  Boite, par métier et département) suivent le profil des offres, **même en
  cas d'échec** (`all_done`) : elles relisent elles aussi le stock ouvert
  (employeurs distincts), une lecture à la fois. Jeton et débit propres
  (2 appels/s) ; 3 000 couples par nuit au plus, ~31 min : 1 h de délai.
- l'accès à l'emploi des demandeurs (`job_access` : API Accès à l'emploi,
  taux de retour à l'emploi à 6 mois par métier recherché et département)
  suit les statistiques (`all_done`), comme `ft_market_stats` dont il reprend
  les couples et la relecture par publication. Jeton propre ; 12 000 couples
  par nuit au plus, ~25 min : 1 h de délai.
- les autres sources d'offres sont lues **en parallèle** du balayage, avant
  la normalisation qui les traduit comme les offres France Travail :
  `adzuna_offers` (annonces récentes d'Adzuna, 200 appels au plus à 20 par
  minute, ~10 min : 30 min de délai ; ne fait rien sans clé Adzuna) et
  `public_service_offers` (fichier hebdomadaire de Choisir le service
  public sur data.gouv.fr, ~150 Mo lus en flux, une seule fois par fichier :
  30 min de délai). Elles ne touchent pas à l'API France Travail.
- `deduplicate` suit la normalisation, **même en cas d'échec** (`all_done`) :
  il ferme les offres des autres sources arrivées à expiration et sort de la
  liste celles qu'une autre source publie déjà (France Travail d'abord), à
  partir de la clé écrite par la normalisation. Une lecture des offres
  ouvertes : 20 min de délai.
"""
import os
from datetime import timedelta
from pathlib import Path

import pendulum
from airflow import DAG
from airflow.providers.cncf.kubernetes.operators.pod import KubernetesPodOperator
from airflow.utils.trigger_rule import TriggerRule
from kubernetes.client import models as k8s

DAG_ID_PREFIX = "job_market_"
POOL = "job_market"
NAMESPACE = os.environ.get("AIRFLOW_K8S_NAMESPACE", "price-tracker")
SECRET_NAME = "job-market-secrets"

PINNED_IMAGE_FILE = Path(__file__).with_name("pipeline_image.txt")
FALLBACK_PIPELINE_IMAGE = "ghcr.io/YOUR_GITHUB_USERNAME/job_market_view-pipeline:main"


def pipeline_image(pinned_file: Path = PINNED_IMAGE_FILE, environ=os.environ) -> str:
    """Image du pipeline : celle fixée par la CI, sinon celle du scheduler, sinon `main`."""
    if pinned_file.is_file():
        pinned = pinned_file.read_text(encoding="utf-8").strip()
        if pinned:
            return pinned
    return environ.get("JOB_MARKET_PIPELINE_IMAGE") or FALLBACK_PIPELINE_IMAGE


def pull_policy(image: str) -> str:
    """`IfNotPresent` pour un digest (immuable), `Always` pour un tag (mobile).

    Un tag comme `main` est réécrit à chaque publication : sans `Always`, le
    nœud réutiliserait l'image en cache. Un digest désigne au contraire un
    contenu unique : le cache est forcément le bon, et le Pod démarre même si
    GHCR est injoignable.
    """
    return "IfNotPresent" if "@sha256:" in image else "Always"


IMAGE = pipeline_image()


def pipeline_task(task_id: str, module: str, timeout: timedelta, **kwargs) -> KubernetesPodOperator:
    return KubernetesPodOperator(
        task_id=task_id,
        name=f"job-market-{task_id.replace('_', '-')}",
        namespace=NAMESPACE,
        image=IMAGE,
        image_pull_policy=pull_policy(IMAGE),
        cmds=["python", "-m", module],
        env_from=[k8s.V1EnvFromSource(secret_ref=k8s.V1SecretEnvSource(name=SECRET_NAME))],
        image_pull_secrets=[k8s.V1LocalObjectReference(name="ghcr-pull-secret")],
        pool=POOL,
        is_delete_operator_pod=True,
        get_logs=True,
        in_cluster=True,
        execution_timeout=timeout,
        **kwargs,
    )


with DAG(
    dag_id=f"{DAG_ID_PREFIX}full_scan",
    description=(
        "France Travail : balayage complet des offres -> offers, normalisation, "
        "statistiques quotidiennes par métier et département, purge de offers_raw > 14 jours, "
        "référentiel ROME -> rome_referential, fiches métiers ROME -> rome_job_sheets, "
        "offres et demandeurs France Travail par métier et département -> ft_market_quarterly, "
        "profil des offres par métier -> job_profiles_daily, "
        "entreprises susceptibles de recruter (La Bonne Boite) -> hiring_companies, "
        "accès à l'emploi des demandeurs par métier et département -> ft_job_access, "
        "autres sources d'offres (Adzuna, Choisir le service public) -> offers, dédoublonnage"
    ),
    default_args={"owner": "job_market_view", "retries": 1, "retry_delay": timedelta(minutes=30)},
    schedule="30 2 * * *",
    start_date=pendulum.datetime(2026, 12, 1, tz="Europe/Paris"),
    catchup=False,
    max_active_runs=1,
    tags=["job-market", "france-travail"],
) as dag:
    full_scan = pipeline_task("full_scan", "src.collect.full_scan", timedelta(hours=2))
    normalize = pipeline_task(
        "normalize", "src.refine.normalize", timedelta(hours=1), trigger_rule=TriggerRule.ALL_DONE
    )
    market_stats = pipeline_task(
        "market_stats", "src.aggregate.market_stats", timedelta(minutes=30), trigger_rule=TriggerRule.ALL_DONE
    )
    purge_raw = pipeline_task("purge_raw", "src.maintenance.purge_raw", timedelta(minutes=15))
    rome_referential = pipeline_task("rome_referential", "src.collect.rome_referential", timedelta(minutes=10))
    # Un lot de 300 fiches détaillées à 0,8 appel/s : environ 6 minutes.
    rome_job_sheets = pipeline_task(
        "rome_job_sheets", "src.collect.rome_job_sheets", timedelta(minutes=20), trigger_rule=TriggerRule.ALL_DONE
    )
    # Lot de 12 000 couples métier × département (2 appels chacun, ~50 min)
    # quand France Travail a publié un trimestre ; un seul appel sinon.
    ft_market_stats = pipeline_task(
        "ft_market_stats", "src.collect.ft_market_stats", timedelta(hours=2), trigger_rule=TriggerRule.ALL_DONE
    )
    job_profiles = pipeline_task(
        "job_profiles", "src.aggregate.job_profiles", timedelta(minutes=30), trigger_rule=TriggerRule.ALL_DONE
    )
    hiring_companies = pipeline_task(
        "hiring_companies", "src.collect.hiring_companies", timedelta(hours=1), trigger_rule=TriggerRule.ALL_DONE
    )
    job_access = pipeline_task(
        "job_access", "src.collect.job_access", timedelta(hours=1), trigger_rule=TriggerRule.ALL_DONE
    )
    adzuna_offers = pipeline_task("adzuna_offers", "src.collect.adzuna_offers", timedelta(minutes=30))
    public_service_offers = pipeline_task(
        "public_service_offers", "src.collect.public_service_offers", timedelta(minutes=30)
    )
    deduplicate = pipeline_task(
        "deduplicate", "src.refine.deduplicate", timedelta(minutes=20), trigger_rule=TriggerRule.ALL_DONE
    )
    full_scan >> normalize >> market_stats >> [ft_market_stats, job_profiles, job_access]
    [adzuna_offers, public_service_offers] >> normalize >> deduplicate
    job_profiles >> hiring_companies
    full_scan >> purge_raw
    # Après le référentiel, jamais en même temps : l'API ROME limite à 1 appel/s
    # par application, deux clients en parallèle se gêneraient (429).
    rome_referential >> rome_job_sheets
