"""Balayage quotidien des offres France Travail, normalisation, puis purge du brut ancien.

Ce fichier est fait pour l'Airflow **existant** de item_scrapper, dont l'image
intègre ses DAGs (pas de volume de DAGs en k8s) : il faut le copier dans
`airflow/dags/` de item_scrapper, et republier l'image Airflow. Il ne dépend
pas de `pipeline_tasks.py` de ce dépôt-là, qui injecte le Secret de
item_scrapper dans tous ses Pods : ici les Pods ne reçoivent que
`job-market-secrets` (URI Mongo, identifiants France Travail).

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
"""
import os
from datetime import timedelta

import pendulum
from airflow import DAG
from airflow.providers.cncf.kubernetes.operators.pod import KubernetesPodOperator
from airflow.utils.trigger_rule import TriggerRule
from kubernetes.client import models as k8s

IMAGE = os.environ.get("JOB_MARKET_PIPELINE_IMAGE", "ghcr.io/YOUR_GITHUB_USERNAME/job_market_view-pipeline:main")
NAMESPACE = os.environ.get("AIRFLOW_K8S_NAMESPACE", "price-tracker")
SECRET_NAME = "job-market-secrets"


def pipeline_task(task_id: str, module: str, timeout: timedelta, **kwargs) -> KubernetesPodOperator:
    return KubernetesPodOperator(
        task_id=task_id,
        name=f"job-market-{task_id.replace('_', '-')}",
        namespace=NAMESPACE,
        image=IMAGE,
        # Tag mobile `main` : sans `Always`, le nœud réutiliserait l'image en cache.
        image_pull_policy="Always",
        cmds=["python", "-m", module],
        env_from=[k8s.V1EnvFromSource(secret_ref=k8s.V1SecretEnvSource(name=SECRET_NAME))],
        image_pull_secrets=[k8s.V1LocalObjectReference(name="ghcr-pull-secret")],
        is_delete_operator_pod=True,
        get_logs=True,
        in_cluster=True,
        execution_timeout=timeout,
        **kwargs,
    )


with DAG(
    dag_id="job_market_full_scan",
    description="France Travail : balayage complet des offres -> offers, normalisation, purge de offers_raw",
    default_args={"owner": "airflow", "retries": 1, "retry_delay": timedelta(minutes=30)},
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
    purge_raw = pipeline_task("purge_raw", "src.maintenance.purge_raw", timedelta(minutes=15))
    full_scan >> normalize
    full_scan >> purge_raw
