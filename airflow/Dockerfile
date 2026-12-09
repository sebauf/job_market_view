# Image de DAG : seulement les fichiers de DAG de ce projet, rien à exécuter.
#
# L'Airflow partagé (déploiement d'item_scrapper) lance cette image en init
# container du scheduler, qui recopie `/dags/job_market/` dans son dossier de
# DAGs, puis s'arrête. Contrat avec ce déploiement : les fichiers sont sous
# `/dags/<projet>/`, et l'image fournit `sh` et `cp`.
#
# busybox (≈ 4 Mo) fournit `cp` ; fixé par digest (1.37.0, index multi-arch)
# pour que la même source donne la même image.
FROM busybox:1.37.0@sha256:a7dbc319b1438115a207e11930dc4bb3e643dcb3ec0bdd694bb36cd8fad289ec

# Référence par digest de l'image du pipeline construite au même commit
# (`ghcr.io/<owner>/job_market_view-pipeline@sha256:…`), passée par la CI.
# Vide sur une PR (rien n'est publié) : le DAG retombe alors sur le tag `main`.
ARG PIPELINE_IMAGE=""

COPY dags/ /dags/job_market/
RUN if [ -n "$PIPELINE_IMAGE" ]; then echo "$PIPELINE_IMAGE" > /dags/job_market/pipeline_image.txt; fi \
    && chmod -R a+rX,go-w /dags

# Aucun droit d'écriture nécessaire pour lire et copier : utilisateur `nobody`.
USER 65534:65534
CMD ["sh", "-c", "ls -lR /dags"]
