"""Le DAG se charge dans l'Airflow partagé d'item_scrapper, avec le bon enchaînement.

Ce DAG voyage dans une image de DAG que le scheduler d'item_scrapper recopie
au démarrage (cf. `airflow/Dockerfile`). Une erreur d'import (provider
manquant, paramètre renommé d'une version d'Airflow à l'autre) ne se verrait
donc qu'en production, par un DAG absent de l'interface. Ces tests chargent
le fichier comme le ferait le scheduler, avec la même version d'Airflow
(cf. `.github/workflows/pipeline.yml`), avant que l'image ne soit publiée.
"""
import importlib.util
from pathlib import Path

import pytest
from airflow.models import DagBag

DAGS_FOLDER = Path(__file__).resolve().parents[1] / "dags"
DAG_ID = "job_market_full_scan"


def load_dag_module():
    spec = importlib.util.spec_from_file_location("job_market_dag", DAGS_FOLDER / "job_market_dag.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


@pytest.fixture(scope="module")
def dag_bag() -> DagBag:
    return DagBag(dag_folder=str(DAGS_FOLDER), include_examples=False)


def test_le_dossier_se_charge_sans_erreur_d_import(dag_bag):
    assert dag_bag.import_errors == {}


# `dag_bag.dags` plutôt que `get_dag()` : ce dernier interroge la base de
# métadonnées d'Airflow, que la CI n'a pas besoin d'initialiser.
def test_le_dag_quotidien_est_declare(dag_bag):
    dag = dag_bag.dags.get(DAG_ID)
    assert dag is not None
    assert dag.max_active_runs == 1
    assert dag.catchup is False


def test_normalisation_statistiques_et_purge_suivent_le_balayage(dag_bag):
    dag = dag_bag.dags.get(DAG_ID)
    assert set(dag.task_ids) == {"full_scan", "normalize", "market_stats", "purge_raw", "rome_referential", "rome_job_sheets", "ft_market_stats", "job_profiles", "hiring_companies", "job_access", "adzuna_offers", "public_service_offers", "deduplicate"}
    assert dag.get_task("full_scan").downstream_task_ids == {"normalize", "purge_raw"}
    assert dag.get_task("normalize").downstream_task_ids == {"market_stats", "deduplicate"}


def test_la_normalisation_tourne_meme_si_le_balayage_echoue(dag_bag):
    normalize = dag_bag.dags.get(DAG_ID).get_task("normalize")
    assert normalize.trigger_rule == "all_done"


def test_les_statistiques_tournent_meme_si_une_etape_precedente_echoue(dag_bag):
    market_stats = dag_bag.dags.get(DAG_ID).get_task("market_stats")
    assert market_stats.trigger_rule == "all_done"


def test_chaque_tache_lance_un_module_du_pipeline(dag_bag):
    pipeline_modules = Path(__file__).resolve().parents[2] / "pipeline"
    for task in dag_bag.dags.get(DAG_ID).tasks:
        module = task.cmds[-1]
        module_path = pipeline_modules / (module.replace(".", "/") + ".py")
        assert module_path.is_file(), f"{task.task_id} lance {module}, introuvable dans pipeline/"


# La base de métadonnées d'Airflow est partagée avec les DAGs d'item_scrapper :
# un identifiant sans préfixe pourrait un jour écraser le leur, ou l'inverse.
def test_tous_les_dag_id_portent_le_prefixe_du_projet(dag_bag):
    assert dag_bag.dags
    for dag_id in dag_bag.dags:
        assert dag_id.startswith("job_market_"), dag_id


# La pool borne les créneaux que ce projet peut prendre au scheduler commun.
def test_chaque_tache_passe_par_la_pool_du_projet(dag_bag):
    for dag in dag_bag.dags.values():
        for task in dag.tasks:
            assert task.pool == "job_market", f"{dag.dag_id}.{task.task_id}"


def test_le_code_metier_tourne_dans_un_pod_et_non_dans_airflow(dag_bag):
    from airflow.providers.cncf.kubernetes.operators.pod import KubernetesPodOperator

    for dag in dag_bag.dags.values():
        for task in dag.tasks:
            assert isinstance(task, KubernetesPodOperator), f"{dag.dag_id}.{task.task_id}"
            assert task.env_from[0].secret_ref.name == "job-market-secrets"


def test_l_image_fixee_par_la_ci_l_emporte_sur_le_scheduler(tmp_path):
    module = load_dag_module()
    pinned = tmp_path / "pipeline_image.txt"
    pinned.write_text("ghcr.io/o/job_market_view-pipeline@sha256:abc\n", encoding="utf-8")
    environ = {"JOB_MARKET_PIPELINE_IMAGE": "ghcr.io/o/job_market_view-pipeline:main"}

    assert module.pipeline_image(pinned, environ) == "ghcr.io/o/job_market_view-pipeline@sha256:abc"


def test_sans_image_fixee_la_variable_du_scheduler_puis_main(tmp_path):
    module = load_dag_module()
    absent = tmp_path / "pipeline_image.txt"

    assert module.pipeline_image(absent, {"JOB_MARKET_PIPELINE_IMAGE": "img:sha-1234567"}) == "img:sha-1234567"
    assert module.pipeline_image(absent, {}) == module.FALLBACK_PIPELINE_IMAGE


def test_un_fichier_vide_ne_fixe_rien(tmp_path):
    module = load_dag_module()
    empty = tmp_path / "pipeline_image.txt"
    empty.write_text("\n", encoding="utf-8")

    assert module.pipeline_image(empty, {}) == module.FALLBACK_PIPELINE_IMAGE


def test_un_digest_reste_en_cache_un_tag_mobile_est_toujours_retelecharge():
    module = load_dag_module()

    assert module.pull_policy("ghcr.io/o/p@sha256:abc") == "IfNotPresent"
    assert module.pull_policy("ghcr.io/o/p:main") == "Always"


def test_le_referentiel_rome_ne_depend_d_aucune_autre_tache(dag_bag):
    rome_referential = dag_bag.dags.get(DAG_ID).get_task("rome_referential")
    assert rome_referential.upstream_task_ids == set()
    assert rome_referential.downstream_task_ids == {"rome_job_sheets"}


def test_les_fiches_metiers_suivent_le_referentiel_sans_bloquer_le_balayage(dag_bag):
    rome_job_sheets = dag_bag.dags.get(DAG_ID).get_task("rome_job_sheets")
    assert rome_job_sheets.upstream_task_ids == {"rome_referential"}
    assert rome_job_sheets.downstream_task_ids == set()


def test_le_marche_du_travail_suit_les_statistiques_du_jour(dag_bag):
    """Les couples métier × département à relire viennent de `market_stats_daily`."""
    ft_market_stats = dag_bag.dags.get(DAG_ID).get_task("ft_market_stats")
    assert ft_market_stats.upstream_task_ids == {"market_stats"}
    assert ft_market_stats.trigger_rule == "all_done"


def test_le_profil_des_offres_suit_les_statistiques_meme_en_cas_d_echec(dag_bag):
    """Une photographie manquée ne se rattrape pas ; une lecture du stock à la fois."""
    job_profiles = dag_bag.dags.get(DAG_ID).get_task("job_profiles")
    assert job_profiles.upstream_task_ids == {"market_stats"}
    assert job_profiles.trigger_rule == "all_done"


def test_la_bonne_boite_suit_le_profil_des_offres_meme_en_cas_d_echec(dag_bag):
    """Deux lectures du stock ouvert, l'une après l'autre."""
    hiring_companies = dag_bag.dags.get(DAG_ID).get_task("hiring_companies")
    assert hiring_companies.upstream_task_ids == {"job_profiles"}
    assert hiring_companies.trigger_rule == "all_done"


def test_l_acces_a_l_emploi_suit_les_statistiques_du_jour(dag_bag):
    """Mêmes couples que le Marché du travail, tirés de `market_stats_daily`."""
    job_access = dag_bag.dags.get(DAG_ID).get_task("job_access")
    assert job_access.upstream_task_ids == {"market_stats"}
    assert job_access.trigger_rule == "all_done"


def test_les_autres_sources_precedent_la_normalisation_et_le_dedoublonnage_la_suit(dag_bag):
    dag = dag_bag.dags.get(DAG_ID)
    assert dag.get_task("normalize").upstream_task_ids == {"full_scan", "adzuna_offers", "public_service_offers"}
    assert dag.get_task("adzuna_offers").upstream_task_ids == set()
    assert dag.get_task("public_service_offers").upstream_task_ids == set()
    deduplicate = dag.get_task("deduplicate")
    assert deduplicate.upstream_task_ids == {"normalize"}
    assert deduplicate.trigger_rule == "all_done"
