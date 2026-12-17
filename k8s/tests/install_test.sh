#!/usr/bin/env bash
# Tests de k8s/install.sh, sans cluster : le script tourne sur une copie de
# k8s/ avec un faux kubectl (fake-kubectl) en tête du PATH ; l'overlay produit
# est ensuite rendu par le vrai kubectl (kustomize) et validé par kubeconform
# s'il est installé.
#
# Usage : k8s/tests/install_test.sh   (kubectl requis, kubeconform facultatif)
set -euo pipefail

TESTS_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
K8S_DIR="$(dirname "$TESTS_DIR")"
REAL_KUBECTL="$(command -v kubectl)" || { echo "kubectl requis pour rendre l'overlay" >&2; exit 1; }
# @, / et : dans le mot de passe : MONGODB_URI doit les encoder.
MONGO_PASSWORD='p@ss/w:rd'
ENCODED_MONGO_PASSWORD='p%40ss%2Fw%3Ard'

FAILURES=0
pass() { printf '  \033[32mok\033[0m %s\n' "$1"; }
fail() { printf '  \033[31mÉCHEC\033[0m %s\n' "$1"; FAILURES=$((FAILURES + 1)); }
check() {  # check <description> <commande…>
  local description="$1"; shift
  if "$@" >/dev/null 2>&1; then pass "$description"; else fail "$description"; fi
}

# Copie fraîche de k8s/ (sans les fichiers générés) et faux kubectl.
setup() {
  WORK="$(mktemp -d)"
  cp -R "$K8S_DIR" "$WORK/k8s"
  rm -rf "$WORK/k8s/install.conf" "$WORK/k8s/base/secrets.env" "$WORK/k8s/overlays/local"
  mkdir "$WORK/bin"
  cp "$TESTS_DIR/fake-kubectl" "$WORK/bin/kubectl"
  chmod +x "$WORK/bin/kubectl"
  export FAKE_KUBECTL_LOG="$WORK/kubectl.log"
  : > "$FAKE_KUBECTL_LOG"
  export FAKE_MONGO_PASSWORD="$MONGO_PASSWORD"
  export FAKE_ISSUERS="letsencrypt-prod"
  FAKE_DAGS_IMAGE="ghcr.io/sebauf/job_market_view-dags@sha256:$(printf 'a%.0s' {1..64})"
  export FAKE_DAGS_IMAGE
  export FAKE_MISSING=""
}
teardown() { rm -rf "$WORK"; }

run_install() {  # run_install <options…> < réponses
  PATH="$WORK/bin:$PATH" "$WORK/k8s/install.sh" "$@" > "$WORK/output.txt" 2>&1
}

secret_line() { grep -q "^$1=$2\$" "$WORK/k8s/base/secrets.env"; }
logged()      { grep -q -- "$1" "$FAKE_KUBECTL_LOG"; }
not_logged()  { ! logged "$1"; }
output_has()  { grep -q -- "$1" "$WORK/output.txt"; }
rendered_has() { grep -q -- "$1" "$WORK/rendered.yaml"; }

render_overlay() {
  "$REAL_KUBECTL" kustomize "$WORK/k8s/overlays/local" > "$WORK/rendered.yaml"
}

# Chaque objet rendu est dans le namespace partagé (kubeconform ne le voit
# pas : un objet sans namespace est valide, il atterrit dans « default »).
all_in_namespace() {
  local objects namespaced
  objects="$(grep -c '^kind:' "$WORK/rendered.yaml")"
  namespaced="$(grep -c '^  namespace: price-tracker$' "$WORK/rendered.yaml")"
  [[ "$objects" -gt 0 && "$objects" == "$namespaced" ]]
}

# Chaque configMapKeyRef vise une ConfigMap rendue (nom haché compris).
config_map_refs_resolved() {
  local names refs ref
  names="$(awk '/^kind: ConfigMap$/ { cm = 1 } /^---/ { cm = 0 } cm && /^  name: / { print $2 }' "$WORK/rendered.yaml")"
  refs="$(grep -A2 'configMapKeyRef:' "$WORK/rendered.yaml" | sed -n 's/^ *name: //p' | sort -u)"
  [[ -n "$refs" ]] || return 1
  for ref in $refs; do
    grep -qx -- "$ref" <<< "$names" || return 1
  done
}

# Limite mémoire du conteneur Ollama dans le rendu.
ollama_memory_limit() {
  awk '/^kind: Deployment$/ { d = 1 } /^---/ { d = 0; o = 0 } d && /^  name: job-market-ollama$/ { o = 1 }
       o && /^ *limits:$/ { l = 1; next } o && l && /^ *memory: / { print $2; exit }' "$WORK/rendered.yaml" \
    | tr -d '"' | grep -qx -- "$1"
}

validate_rendered() {
  if command -v kubeconform >/dev/null 2>&1; then
    check "l'overlay rendu est valide (kubeconform -strict)" kubeconform -strict "$WORK/rendered.yaml"
  else
    echo "  (kubeconform absent : validation des schémas ignorée)"
  fi
}

# Réponses, dans l'ordre des questions d'une première installation.
first_install_answers() {
  cat <<'EOF'
o
sebauf

jobs.example.fr

qwen2.5:1.5b

ft-id
ft-secret





adzuna-id
adzuna-key
o
n
o
EOF
}

test_first_install() {
  echo "Première installation interactive"
  setup
  if first_install_answers | run_install; then pass "le script se termine sans erreur"
  else fail "le script se termine sans erreur"; cat "$WORK/output.txt"; fi

  check "MONGODB_URI reprend le compte root partagé, mot de passe encodé, base job_market" \
    secret_line MONGODB_URI "mongodb://admin:${ENCODED_MONGO_PASSWORD}@mongodb:27017/job_market?authSource=admin"
  check "identifiants France Travail saisis" secret_line FT_CLIENT_ID ft-id
  check "clé Adzuna facultative saisie" secret_line ADZUNA_APP_KEY adzuna-key
  check "client OAuth repris d'item_scrapper" secret_line AUTH_GOOGLE_ID partage.apps.googleusercontent.com
  check "secret OAuth repris d'item_scrapper" secret_line AUTH_GOOGLE_SECRET secret-google-partage
  check "liste blanche reprise d'item_scrapper" secret_line AUTH_ALLOWED_EMAILS moi@example.com
  check "AUTH_URL dérivée du domaine" secret_line AUTH_URL https://jobs.example.fr
  check "BACKEND_AUTH_SECRET généré (64 hex)" secret_line BACKEND_AUTH_SECRET '[0-9a-f]\{64\}'
  check "AUTH_SECRET généré (64 hex)" secret_line AUTH_SECRET '[0-9a-f]\{64\}'
  check "secrets.env en permissions 600" test "$(stat -c %a "$WORK/k8s/base/secrets.env")" = 600
  check "aucun secret dans install.conf" bash -c "! grep -qE 'ft-secret|secret-google-partage' '$WORK/k8s/install.conf'"
  check "réponses mémorisées" grep -qx "DOMAIN=jobs.example.fr" "$WORK/k8s/install.conf"
  check "modèle de langage mémorisé" grep -qx "LLM_MODEL=qwen2.5:1.5b" "$WORK/k8s/install.conf"
  check "limite mémoire d'Ollama prudente par défaut, mémorisée" grep -qx "LLM_MEMORY_LIMIT=2560Mi" "$WORK/k8s/install.conf"

  render_overlay
  check "images backend et frontend de l'owner, tag main" \
    rendered_has "image: ghcr.io/sebauf/job_market_view-backend:main"
  check "Ingress sur le domaine" rendered_has "host: jobs.example.fr"
  check "récapitulatif HTTPS" output_has "certificat cert-manager (letsencrypt-prod)"
  check "certificat demandé à cert-manager" rendered_has "cert-manager.io/cluster-issuer: letsencrypt-prod"
  check "bloc tls sur le domaine" rendered_has "secretName: job-market-frontend-tls"
  check "namespace partagé" rendered_has "namespace: price-tracker"
  check "Ollama déployé avec le composant" rendered_has "image: ollama/ollama:"
  check "backend branché sur Ollama" rendered_has "name: LLM_URL"
  check "modèle choisi dans la ConfigMap" rendered_has "LLM_MODEL: qwen2.5:1.5b"
  check "limite mémoire d'Ollama de 2 560 Mi" ollama_memory_limit 2560Mi
  check "récapitulatif du modèle et de sa limite" output_has "Modèle de langage: qwen2.5:1.5b (Ollama dans le cluster, limite mémoire 2560Mi)"
  check "attente du Pod Ollama" logged "rollout status deployment job-market-ollama"
  check "tous les objets, composant Ollama compris, dans price-tracker" all_in_namespace
  check "le backend et Ollama lisent la ConfigMap hachée du modèle" config_map_refs_resolved
  validate_rendered

  check "manifests appliqués" logged "apply -k $WORK/k8s/overlays/local"
  check "pas de rollout restart refusé" not_logged "rollout restart"
  check "attente des Pods" logged "rollout status deployment job-market-backend"
  check "digest du DAG affiché" output_has "job_market_view-dags@sha256:"
  check "DAG sorti de pause après confirmation" logged "airflow dags unpause job_market_full_scan"
  check "rappel de l'URI de rappel Google" output_has "https://jobs.example.fr/api/auth/callback/google"

  echo "Relance sans question (-y --restart)"
  : > "$FAKE_KUBECTL_LOG"
  local before
  before="$(sha256sum < "$WORK/k8s/base/secrets.env")"
  if run_install -y --restart < /dev/null; then pass "le script se termine sans erreur"
  else fail "le script se termine sans erreur"; cat "$WORK/output.txt"; fi
  check "secrets.env conservé à l'identique" test "$before" = "$(sha256sum < "$WORK/k8s/base/secrets.env")"
  check "rollout restart demandé par --restart" logged "rollout restart deployment job-market-backend job-market-frontend"
  check "pas de sortie de pause sans confirmation" not_logged "dags unpause"

  echo "Mise à jour d'un secrets.env antérieur aux clés Adzuna (-y)"
  sed -i '/^ADZUNA_/d' "$WORK/k8s/base/secrets.env"
  run_install -y < /dev/null || { fail "le script se termine sans erreur"; cat "$WORK/output.txt"; }
  check "ADZUNA_APP_ID ajoutée vide, sans question" secret_line ADZUNA_APP_ID ""
  check "ADZUNA_APP_KEY ajoutée vide, sans question" secret_line ADZUNA_APP_KEY ""

  echo "Changement de modèle et de limite mémoire par install.conf"
  sed -i 's/^LLM_MODEL=.*/LLM_MODEL=qwen3:4b-instruct/; s/^LLM_MEMORY_LIMIT=.*/LLM_MEMORY_LIMIT=3Gi/' "$WORK/k8s/install.conf"
  run_install -y < /dev/null || { fail "le script se termine sans erreur"; cat "$WORK/output.txt"; }
  render_overlay
  check "le nouveau modèle remplace celui du composant" rendered_has "LLM_MODEL: qwen3:4b-instruct"
  check "une seule ConfigMap du modèle" test "$(grep -c 'LLM_MODEL: ' "$WORK/rendered.yaml")" = 1
  check "nouvelle limite mémoire appliquée au conteneur Ollama" ollama_memory_limit 3Gi
  check "toujours tout dans price-tracker" all_in_namespace
  check "références à la nouvelle ConfigMap hachée" config_map_refs_resolved

  echo "Changement de domaine avec secrets.env conservé"
  sed -i 's/^DOMAIN=.*/DOMAIN=emploi.example.org/' "$WORK/k8s/install.conf"
  run_install -y < /dev/null || { fail "le script se termine sans erreur"; cat "$WORK/output.txt"; }
  check "AUTH_URL suit le nouveau domaine" secret_line AUTH_URL https://emploi.example.org
  render_overlay
  check "Ingress sur le nouveau domaine" rendered_has "host: emploi.example.org"
  teardown
}

test_missing_shared_component() {
  echo "Composant partagé absent"
  setup
  export FAKE_MISSING="mongodb"
  if printf 'o\n' | run_install; then fail "le script échoue"; else pass "le script échoue"; fi
  check "il renvoie vers item_scrapper" output_has "Installe d'abord item_scrapper"
  check "il nomme le composant manquant" output_has "Service mongodb"
  check "rien n'est appliqué" not_logged "apply"
  check "aucun secrets.env écrit" test ! -e "$WORK/k8s/base/secrets.env"
  teardown
}

test_dry_run_without_cert_manager() {
  echo "--dry-run sans cert-manager ni DAG déployé"
  setup
  export FAKE_ISSUERS="" FAKE_DAGS_IMAGE=""
  # Sans ClusterIssuer, pas de question TLS ; sans apply, pas de restart.
  if printf '%s\n' o sebauf '' jobs.example.fr '' ft-id ft-secret '' '' '' '' '' '' '' | run_install --dry-run; then
    pass "le script se termine sans erreur"
  else fail "le script se termine sans erreur"; cat "$WORK/output.txt"; fi
  check "rien n'est appliqué" not_logged "apply"
  check "aucun rollout" not_logged "rollout"
  check "HTTPS en amont signalé" output_has "doit être assuré en amont"
  check "marche à suivre pour le digest du DAG" output_has "Digest de l'image de DAG job_market_view"
  render_overlay
  check "pas de bloc tls" bash -c "! grep -q 'tls:' '$WORK/rendered.yaml'"
  check "modèle de langage désactivé par défaut" grep -qx "LLM_MODEL=-" "$WORK/k8s/install.conf"
  check "pas d'Ollama sans modèle" bash -c "! grep -q 'ollama' '$WORK/rendered.yaml'"
  check "tous les objets dans price-tracker" all_in_namespace
  validate_rendered
  teardown
}

test_invalid_answers() {
  echo "Réponses invalides"
  setup
  if printf 'o\nSebAuf\n' | run_install; then fail "owner en majuscules refusé"
  else check "owner en majuscules refusé" output_has "Owner invalide"; fi
  if printf 'o\nsebauf\n\nhttps://jobs.example.fr\n' | run_install; then fail "domaine avec https:// refusé"
  else check "domaine avec https:// refusé" output_has "Domaine invalide"; fi
  if printf 'o\nsebauf\n\njobs.example.fr\n\nMinistral 3B\n' | run_install; then fail "modèle invalide refusé"
  else check "modèle invalide refusé" output_has "Modèle invalide"; fi
  if printf 'o\nsebauf\n\njobs.example.fr\n\nqwen2.5:1.5b\n2.5Gi\n' | run_install; then fail "limite mémoire mal formée refusée"
  else check "limite mémoire mal formée refusée" output_has "Limite mémoire invalide"; fi
  if printf 'o\nsebauf\n\njobs.example.fr\n\nqwen2.5:1.5b\n512Mi\n' | run_install; then fail "limite mémoire trop basse refusée"
  else check "limite mémoire trop basse refusée" output_has "Limite mémoire trop basse"; fi
  teardown
}

test_first_install
test_missing_shared_component
test_dry_run_without_cert_manager
test_invalid_answers

echo
if [[ "$FAILURES" -gt 0 ]]; then
  echo "$FAILURES échec(s)."
  exit 1
fi
echo "Tous les tests passent."
