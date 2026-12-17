# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Objet

`job_market_view` collecte chaque jour **toutes les offres d'emploi en ligne
sur France Travail, pour toute la France et tous les métiers ROME**, via l'API
Offres d'emploi v2 (francetravail.io), les historise, les raffine (salaires,
métiers, territoires, doublons, durée de vie) et les restitue en tableaux de
bord : métiers qui recrutent, évolution des salaires, territoires.

L'API ne garde **aucun historique** : une offre pourvue ou expirée disparaît.
Toute tendance repose donc sur nos propres photographies quotidiennes du stock.

La liste d'offres ajoute deux autres sources, traduites au format France
Travail dans `offers` avec un champ `source` : **Adzuna** (API, clé
facultative) et **Choisir le service public** (CSV hebdomadaire de
data.gouv.fr). Les doublons d'une offre France Travail sont écartés de la
liste ; **les statistiques ne comptent que France Travail**
(`pipeline/README.md`, « Autres sources d'offres »).

Plan détaillé (architecture, collecte, modèle de données, indicateurs) : le
document « Job market view : architecture et plan » du projet.

## Stack

Reprise de `sebauf/item_scrapper`, pour réutiliser le même cluster k8s et les
mêmes conventions :

- **Pipeline** (`pipeline/`) : Python 3, `requests` + `pymongo`. Client de
  l'API France Travail (OAuth2 *client credentials*, limiteur de débit,
  pagination), balayage complet découpé en tranches, raffinage, agrégats.
  Tests `pytest` + `mongomock`, sans réseau.
- **Airflow** : l'instance existante de item_scrapper, **partagée** ; ce dépôt
  y livre son DAG par une « image de DAG » (pas de copie, pas de git-sync), et
  les tâches tournent en Pods éphémères (`KubernetesPodOperator`) à partir de
  l'image du pipeline.
- **MongoDB** : l'instance existante, base dédiée `job_market`.
- **Backend** (`backend/`) : NestJS 11 sur Fastify, DDD + CQRS-lite, lecture
  seule des agrégats — seul lecteur applicatif de la base.
- **Frontend** (`frontend/`) : Next.js 15, React 19, Tailwind CSS v4, Auth.js v5
  (connexion Google), aucun driver de base ; appelle le backend côté serveur.
  **PWA installable** sur Android (Chrome : « Installer l'application ») et iOS
  (Safari : Partager → « Sur l'écran d'accueil ») — pas d'app de store, comme
  item_scrapper.
- **Kubernetes** (`k8s/`) : manifests Kustomize ; images publiées sur GHCR par
  GitHub Actions, déploiement manuel `kubectl apply -k`, comme item_scrapper.
- **LLM local** (facultatif) : Ollama dans le cluster, CPU seul
  (`k8s/components/ollama`, ajouté par `install.sh` si on choisit un modèle,
  défaut `qwen2.5:1.5b` sous une limite de 2 560 Mi, toutes deux demandées
  par `install.sh` ; un 3B ne tient pas sur le nœud). Sert la recherche en langage naturel : le backend
  (`GET /offers/interpret`) fait traduire une question en filtres de
  `/offers`, puis les valide lui-même — le modèle ne décide d'aucune requête.
  Sans `LLM_URL`, la route répond 503 et le reste marche.

## Commands

### Pipeline

```bash
cd pipeline
python -m venv .venv && .venv/bin/pip install -r requirements-dev.txt
cp .env.example .env                       # MONGODB_URI, FT_CLIENT_ID, FT_CLIENT_SECRET
python -m src.collect.full_scan            # balayage complet, code 1 si incomplet
python -m src.refine.normalize             # normalisation lieu / contrat / salaire (incrémentale)
python -m src.aggregate.market_stats       # photographie du jour par métier et département (market_stats_daily)
python -m src.aggregate.job_profiles       # ce que demandent les offres par métier (job_profiles_daily)
python -m src.maintenance.purge_raw        # purge offers_raw > 14 jours (supprime des données)
python -m src.collect.rome_referential     # référentiel ROME (API ROME 4.0 Métiers) -> rome_referential
python -m src.collect.rome_job_sheets      # fiches métiers ROME (même API) -> rome_job_sheets, détail par lots de 300
python -m src.collect.ft_market_stats      # offres et demandeurs France Travail par métier × département -> ft_market_quarterly
python -m src.collect.hiring_companies     # entreprises susceptibles de recruter (La Bonne Boite) par métier × département -> hiring_companies
python -m src.collect.job_access           # accès à l'emploi des demandeurs par métier × département -> ft_job_access
python -m src.collect.adzuna_offers        # nouvelles annonces Adzuna -> offers (rien sans ADZUNA_APP_ID/KEY)
python -m src.collect.public_service_offers # offres en ligne de Choisir le service public (CSV data.gouv.fr) -> offers
python -m src.refine.deduplicate           # fermeture à expiration et dédoublonnage des autres sources
python -m pytest                           # tests — ni réseau ni MongoDB
```

### Backend

```bash
cd backend
cp .env.example .env                       # MONGODB_URI, BACKEND_AUTH_SECRET
npm run start:dev                          # :3001, Swagger sur /docs, contrat sur /openapi.json
npm run token -- moi@gmail.com             # jeton interne pour curl / Swagger (15 min)
npm test                                   # Jest — sans base
```

Routes, règles de calcul (médiane masquée sous 30 offres, fenêtre de 7 jours)
et choix des agrégats à la demande : `backend/README.md`.

### Frontend

```bash
cd frontend
cp .env.example .env                       # BACKEND_URL, AUTH_SECRET, AUTH_GOOGLE_ID/SECRET, BACKEND_AUTH_SECRET
npm run dev                                # :3000 — backend requis
npm test                                   # Vitest + Testing Library (jsdom), sans backend
npm run typecheck
npm run gen:api                            # régénère src/lib/api-types.ts depuis /openapi.json du backend
```

### Kubernetes

```bash
./k8s/install.sh                 # interactif : backend, frontend, Ingress, Secret
./k8s/install.sh -y --restart    # mise à jour après un build CI, réponses mémorisées
./k8s/install.sh --dry-run       # écrit secrets.env et l'overlay, n'applique rien
k8s/tests/install_test.sh        # tests du script, faux kubectl (kubectl réel requis pour le rendu)
```

`install.sh` exige un item_scrapper déjà installé (namespace `price-tracker`,
Service `mongodb`, Deployment `airflow-scheduler`, Secret
`price-tracker-secrets`) et s'arrête sinon ; il n'y modifie rien. Il lit dans
ce Secret le compte root Mongo (→ `MONGODB_URI`, base `job_market`, mot de
passe encodé) et propose son client OAuth Google et sa liste blanche ; génère
`AUTH_SECRET` / `BACKEND_AUTH_SECRET` propres à l'application ; dérive
`AUTH_URL` du domaine ; propose cert-manager s'il trouve un `ClusterIssuer`.
Il écrit `k8s/install.conf` (réponses, sans secret), `k8s/base/secrets.env`
et l'overlay `k8s/overlays/local/` (tous ignorés par git), puis l'applique.
Pour le DAG, il affiche seulement le digest monté dans le scheduler (à changer
via `k8s/install.sh` d'item_scrapper) et propose de sortir
`job_market_full_scan` de pause.

Détail du balayage, de la fermeture des offres et du déploiement :
`pipeline/README.md`. DAG Airflow : `airflow/dags/job_market_dag.py`, livré à
l'Airflow d'item_scrapper par l'image de DAG (section suivante).

### CI (GitHub Actions, `.github/workflows/`)

| Workflow | Déclenché par | Fait |
|---|---|---|
| `pipeline.yml` | `pipeline/**`, `airflow/**` (PR, push `main`, tag `v*.*.*`, manuel) | tests du pipeline + chargement du DAG avec Airflow 2.10.4 (Python 3.12, version de l'image d'item_scrapper), puis image du pipeline, puis image de DAG qui embarque le digest de la première |
| `backend.yml`, `frontend.yml` | PR, push `main`, tag `v*.*.*`, manuel | tests + typecheck, puis image via `docker-image.yml` |
| `docker-image.yml` | appelé seulement (`workflow_call`) | PR : build sans push ; sinon build + push GHCR, tags `main`, `sha-<7>`, semver ; sortie `ref` = `nom@sha256:…` |
| `k8s.yml` | `k8s/**` | `kubectl kustomize` + `kubeconform -strict`, `shellcheck` et tests de `install.sh` |

Images : `ghcr.io/<owner>/job_market_view-{pipeline,dags,backend,frontend}`.
Aucun secret de dépôt : la publication utilise le `GITHUB_TOKEN` du run.

### Image de DAG (Airflow partagé)

`airflow/Dockerfile` : busybox + `airflow/dags/` sous `/dags/job_market/`, plus
`pipeline_image.txt` = image du pipeline **par digest**, construite au même
run. Le scheduler d'item_scrapper la lance en init container, fixée par son
digest (composant `k8s/components/job-market-dags` d'item_scrapper, digest demandé par son `k8s/install.sh`), et recopie `/dags/job_market/` dans
`/opt/airflow/dags/job_market/`. Mettre en production = changer ce digest
(affiché dans le résumé du run « DAG — image ») ; revenir en arrière = remettre
l'ancien : DAG et code du pipeline bougent ensemble. Règles de cohabitation,
vérifiées par `airflow/tests/` : `dag_id` préfixé `job_market_`, toutes les
tâches dans la pool `job_market` (créée par le scheduler d'item_scrapper),
code métier seulement en `KubernetesPodOperator` avec `job-market-secrets`.

```bash
cd airflow && pip install -r requirements-ci.txt \
  --constraint https://raw.githubusercontent.com/apache/airflow/constraints-2.10.4/constraints-3.12.txt
python -m pytest                           # Python 3.12 : Airflow 2.10 refuse 3.13
```

## Contraintes de l'API France Travail

- Jeton : POST `https://entreprise.francetravail.fr/connexion/oauth2/access_token?realm=/partenaire`,
  scopes `api_offresdemploiv2 o2dsoffre` (+ `api_rome-metiersv1 nomenclatureRome`
  pour le référentiel ROME, `api_stats-offres-demandes-emploiv1 offresetdemandesemploi`
  pour Marché du travail, `api_labonneboitev2 search office` pour La Bonne Boite,
  `api_stats-perspectives-retour-emploiv1 retouremploi` pour Accès à l'emploi). Un jeton n'ouvre que l'URL de base de son API.
- Recherche : GET `https://api.francetravail.io/partenaire/offresdemploi/v2/offres/search`,
  `range=a-b` : 150 offres par page, index de début ≤ 1 000, de fin ≤ 1 149,
  donc **1 150 résultats au plus par requête** ; le total réel est dans
  l'en-tête `Content-Range`. Découpage : département → grand domaine ROME →
  code ROME → fenêtre de dates de création.
- Débit annoncé : 10 appels/s (offres, Marché du travail, Accès à l'emploi), 2 appels/s (La Bonne Boite), 1 appel/s (référentiel ROME).
- Réutilisation : citer « France Travail » comme source, avec la date des
  données et un lien, sur chaque écran.

## Contraintes des autres sources

- Adzuna : clé gratuite (`ADZUNA_APP_ID`, `ADZUNA_APP_KEY`, facultatives),
  usage personnel ; chaque annonce reprise porte la mention « Adzuna » liée
  à son site (carte d'offre, détail, mention des sources). Quota du compte
  non publié : 200 appels par nuit au plus, 20 par minute.
- Choisir le service public : Licence Ouverte 2.0, citer la source ; pas de
  salaire, pas de code ROME, pas d'adresse d'offre (lien de recherche par
  référence).

## Authentification (comme item_scrapper)

Connexion Google **obligatoire** : rien n'est joignable sans session.

```
navigateur / PWA ──cookie Auth.js (JWE)──▶ frontend ──Bearer HS256 60 s──▶ backend
```

- Frontend : `src/auth.ts` (Auth.js v5, Google, session JWT sans base),
  `src/middleware.ts` (tout est gardé sauf `/login`, `/api/auth/*`,
  `/api/health`, le manifeste et `/icons/*` — fichiers d'installation de la
  PWA, téléchargés sans cookie). `email_verified` exigé, liste blanche
  `AUTH_ALLOWED_EMAILS` revérifiée à chaque requête.
- Jeton interne : `backend/src/shared/infrastructure/auth/internal-token.ts`,
  copie dans `frontend/src/lib/internal-token.ts` ; `iss = job-market-frontend`,
  `aud = job-market-backend`, secret `BACKEND_AUTH_SECRET` propre à cette
  application. `frontend/src/lib/api.ts` et `internal-token.ts` importent
  `'server-only'`.
- Backend : `AuthGuard` global, `@Public()` réservé aux sondes.

## Secrets — dépôt public

Identifiant et secret client France Travail, URI Mongo, secrets Auth.js :
**jamais dans le dépôt**. En local `.env` (ignoré), en k8s un Secret généré
depuis `k8s/base/secrets.env` (ignoré), avec un `secrets.env.example` sans
valeurs. Ne jamais les journaliser.

## Claude Code harness (`.claude/`, versioned)

Repris de item_scrapper. Cloud sessions get it from the clone; `.gitignore`
lets through only `skills/`, `hooks/`, `memory/` and `settings.json`
(`settings.local.json` stays personal).

- `memory/MEMORY.md` — consolidated memory of past sessions: pitfalls,
  verification methods, decisions and why — only what this file does not
  already say. Public repo: code knowledge only, nothing about the real server
  or any person. Refresh procedure at the end of the file.

@.claude/memory/MEMORY.md

- `settings.json` — `permissions.allow` (tests, typechecks, builds, read-only
  git) and the two hooks below.
- `hooks/session-start.sh` (**SessionStart**, cloud only via
  `CLAUDE_CODE_REMOTE`, synchronous): `npm ci` in `backend/` and `frontend/`
  and `pipeline/.venv` from `requirements-dev.txt`, in parallel; a component
  not created yet is skipped. The venv is put first on the session's `PATH`
  through `$CLAUDE_ENV_FILE`. Idempotent: each install keeps a hash of the
  files that decide it inside the directory it fills.
- `hooks/first-prompt-grilling.py` (**UserPromptSubmit**, every session): on
  the session's first human prompt, adds the instruction to run the
  `grilling` skill before acting. Skipped for a prompt starting with `/`, one
  containing `#nogrill`, or with `CLAUDE_NO_GRILL=1` in the environment (set
  it on an environment that serves unattended sessions — scheduled tasks).

### Skills (`.claude/skills/`)

Third-party skills are copied unmodified from skills.sh; source, commit and
update procedure in `.claude/skills/THIRD_PARTY.md`, licence (MIT) in each
folder.

- `grill-me` / `grilling` (mattpocock/skills) — interview in rounds until a
  shared understanding, facts looked up by the agent, decisions left to the
  user. **Repo rule**: every round is asked through the `AskUserQuestion`
  tool, never as free text — at most 4 questions per call, 2–4 options each,
  the recommended one first with « (Recommandé) », each question
  self-contained.
- `domain-driven-design` (wondelai/skills) and `clean-ddd-hexagonal`
  (ccheney/robust-skills) — generic DDD and hexagonal guidance. Where they
  disagree with a deliberate convention of this repo (this file,
  `clean-code`), **the repo wins** — e.g. the backend read side queries Mongo
  directly, with no aggregate or repository, because it has no invariant to
  protect.
- `clean-code` — review and refactoring against Uncle Bob's *Clean Code*
  (`references/uncle-bob.md`) and this repo's conventions, one reference per
  component (`pipeline.md`, `backend.md`, `frontend.md`). Adapted from
  item_scrapper's; the component references describe the **target**
  conventions until the code exists — update them with the code.

## Conventions

- Identifiers in English; comments, messages and test names in French.
- Business rule = pure function; I/O at the edges (entry points, repositories,
  controllers). The database, the HTTP client and the clock are parameters.
- Every business threshold is a named constant with its unit and its origin,
  one owner only.
