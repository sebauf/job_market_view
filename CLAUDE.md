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

Plan détaillé (architecture, collecte, modèle de données, indicateurs) : le
document « Job market view : architecture et plan » du projet.

## Stack (cible — le dépôt démarre vide)

Reprise de `sebauf/item_scrapper`, pour réutiliser le même cluster k8s et les
mêmes conventions :

- **Pipeline** (`pipeline/`) : Python 3, `requests` + `pymongo`. Client de
  l'API France Travail (OAuth2 *client credentials*, limiteur de débit,
  pagination), balayage complet découpé en tranches, raffinage, agrégats.
  Tests `pytest` + `mongomock`, sans réseau.
- **Airflow** : l'instance existante de item_scrapper ; les tâches tournent en
  Pods éphémères (`KubernetesPodOperator`) à partir de l'image du pipeline.
- **MongoDB** : l'instance existante, base dédiée `job_market`.
- **Backend** (`backend/`) : NestJS 11 sur Fastify, DDD + CQRS-lite, lecture
  seule des agrégats — seul lecteur applicatif de la base.
- **Frontend** (`frontend/`) : Next.js 15, React 19, Tailwind CSS v4, Auth.js v5
  (connexion Google), aucun driver de base ; appelle le backend côté serveur.
- **Kubernetes** (`k8s/`) : manifests Kustomize ; images publiées sur GHCR par
  GitHub Actions, déploiement manuel `kubectl apply -k`, comme item_scrapper.

## Commands

### Pipeline

```bash
cd pipeline
python -m venv .venv && .venv/bin/pip install -r requirements-dev.txt
cp .env.example .env                       # MONGODB_URI, FT_CLIENT_ID, FT_CLIENT_SECRET
python -m src.collect.full_scan            # balayage complet, code 1 si incomplet
python -m src.refine.normalize             # normalisation lieu / contrat / salaire (incrémentale)
python -m src.maintenance.purge_raw        # purge offers_raw > 30 jours (supprime des données)
python -m pytest                           # tests — ni réseau ni MongoDB
```

Détail du balayage, de la fermeture des offres et du déploiement :
`pipeline/README.md`. DAG Airflow : `airflow/dags/job_market_dag.py`, à copier
dans l'image Airflow d'item_scrapper.

## Contraintes de l'API France Travail

- Jeton : POST `https://entreprise.francetravail.fr/connexion/oauth2/access_token?realm=/partenaire`,
  scopes `api_offresdemploiv2 o2dsoffre` (+ `api_rome-metiersv1 nomenclatureRome`
  pour le référentiel ROME).
- Recherche : GET `https://api.francetravail.io/partenaire/offresdemploi/v2/offres/search`,
  `range=a-b` : 150 offres par page, index de début ≤ 1 000, de fin ≤ 1 149,
  donc **1 150 résultats au plus par requête** ; le total réel est dans
  l'en-tête `Content-Range`. Découpage : département → grand domaine ROME →
  code ROME → fenêtre de dates de création.
- Débit annoncé : 10 appels/s (offres), 1 appel/s (référentiel ROME).
- Réutilisation : citer « France Travail » comme source, avec la date des
  données et un lien, sur chaque écran.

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
