#!/usr/bin/env bash
# Installation / mise à jour de job_market_view sur le cluster d'item_scrapper.
#
# Ce dépôt ne possède que le backend, le frontend (PWA), leur Ingress et le
# Secret `job-market-secrets` (lu aussi par les Pods du DAG). Airflow, MongoDB,
# le namespace et le pull secret GHCR appartiennent à item_scrapper : le script
# les vérifie et les réutilise, sans jamais les modifier.
#
#   - réponses non secrètes mémorisées dans k8s/install.conf (non commité),
#     proposées par défaut aux relances ;
#   - aucun fichier suivi par git n'est modifié : l'overlay est généré dans
#     k8s/overlays/local/ (non commité) puis appliqué ;
#   - k8s/base/secrets.env existant conservé par défaut.
#
# Usage :
#   ./install.sh                installation ou mise à jour interactive
#   ./install.sh -y             redéploie sans question avec les réponses sauvées
#   ./install.sh -y --restart   idem + rollout restart (tire les nouvelles images)
#   ./install.sh --dry-run      écrit secrets.env et l'overlay, n'applique rien
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BASE_DIR="$SCRIPT_DIR/base"
OVERLAY_DIR="$SCRIPT_DIR/overlays/local"
CONF_FILE="$SCRIPT_DIR/install.conf"
SECRETS_FILE="$BASE_DIR/secrets.env"

# Objets d'item_scrapper (dépôt sebauf/item_scrapper, k8s/base/).
NAMESPACE="price-tracker"
SHARED_SECRET="price-tracker-secrets"
SHARED_MONGO_SERVICE="mongodb"
SHARED_SCHEDULER="airflow-scheduler"
SHARED_PULL_SECRET="ghcr-pull-secret"
# Init container du composant k8s/components/job-market-dags d'item_scrapper.
DAGS_INIT_CONTAINER="dags-job-market"

# Objets de ce dépôt (k8s/base/).
BACKEND_DEPLOYMENT="job-market-backend"
FRONTEND_DEPLOYMENT="job-market-frontend"
FRONTEND_INGRESS="job-market-frontend"
TLS_SECRET="job-market-frontend-tls"
MONGO_DATABASE="job_market"
DAG_ID="job_market_full_scan"            # airflow/dags/job_market_dag.py
# Recherche en langage naturel : composant k8s/components/ollama (facultatif).
LLM_COMPONENT="../../components/ollama"
LLM_MODEL_DIR="llm-model"                # sous-dossier de l'overlay
LLM_DEPLOYMENT="job-market-ollama"
LLM_DISABLED="-"
# Modèle proposé et limite mémoire par défaut d'Ollama. Prudents à dessein :
# sur un nœud de 15 Gio partagé avec MongoDB (≈ 6,4 Gio) et Airflow (≈ 2 Gio),
# un 3B (≈ 3 Gio chargé) sous une limite de 6 Gi a fait tuer k3s-server par
# le noyau. Un 1,5B tient en ≈ 1,2 Gio chargé.
LLM_SUGGESTED_MODEL="qwen2.5:1.5b"
LLM_DEFAULT_MEMORY_LIMIT="2560Mi"
# Plancher : la demande mémoire du conteneur (k8s/components/ollama/ollama.yaml)
# plus de quoi charger le plus petit modèle utile.
LLM_MIN_MEMORY_MI=1024
ROLLOUT_TIMEOUT="180s"

# Clés de job-market-secrets lues par les manifests et le DAG : un secrets.env
# conservé d'une version antérieure est complété clé par clé (cf. complete_secrets).
REQUIRED_SECRET_KEYS=(
  MONGODB_URI FT_CLIENT_ID FT_CLIENT_SECRET
  BACKEND_AUTH_SECRET AUTH_SECRET AUTH_GOOGLE_ID AUTH_GOOGLE_SECRET
  AUTH_ALLOWED_EMAILS AUTH_URL
  ADZUNA_APP_ID ADZUNA_APP_KEY
)

# --- Affichage -------------------------------------------------------------
bold() { printf '\033[1m%s\033[0m\n' "$1"; }
info() { printf '\033[36m==>\033[0m %s\n' "$1"; }
warn() { printf '\033[33m!!\033[0m %s\n' "$1"; }
err()  { printf '\033[31mERREUR:\033[0m %s\n' "$1" >&2; }
die()  { err "$1"; exit 1; }

usage() { sed -n '2,20p' "$0" | sed 's/^# \{0,1\}//'; }

# --- Options ---------------------------------------------------------------
ASSUME_YES=false
DO_RESTART=false
DRY_RUN=false

parse_args() {
  local arg
  for arg in "$@"; do
    case "$arg" in
      -y|--yes) ASSUME_YES=true ;;
      --restart) DO_RESTART=true ;;
      --dry-run) DRY_RUN=true ;;
      -h|--help) usage; exit 0 ;;
      *) err "Option inconnue : $arg"; usage; exit 1 ;;
    esac
  done
}

# --- Saisie ----------------------------------------------------------------
# ask <var> <question> [défaut] — valeur requise ; en mode -y, le défaut est
# pris sans question (et son absence est une erreur).
ask() {
  local __var="$1" __prompt="$2" __default="${3:-}" __reply
  if [[ "$ASSUME_YES" == "true" ]]; then
    [[ -n "$__default" ]] || die "Mode -y : aucune valeur mémorisée pour « $__prompt ». Relance sans -y."
    printf -v "$__var" '%s' "$__default"
    return
  fi
  while true; do
    if [[ -n "$__default" ]]; then
      read -r -p "$__prompt [$__default]: " __reply
      __reply="${__reply:-$__default}"
    else
      read -r -p "$__prompt: " __reply
    fi
    [[ -n "$__reply" ]] && break
    warn "Valeur requise."
  done
  printf -v "$__var" '%s' "$__reply"
}

# ask_secret <var> <question> [défaut] [origine du défaut] — saisie masquée ;
# Entrée garde le défaut (valeur générée ou reprise d'item_scrapper), jamais
# affiché. Impossible en mode -y : un secret ne se devine pas.
ask_secret() {
  local __var="$1" __prompt="$2" __default="${3:-}" __origin="${4:-valeur générée}" __reply
  [[ "$ASSUME_YES" != "true" ]] || die "Mode -y : « $__prompt » doit être saisi. Relance sans -y."
  while true; do
    if [[ -n "$__default" ]]; then
      read -r -s -p "$__prompt [Entrée = $__origin]: " __reply
      __reply="${__reply:-$__default}"
    else
      read -r -s -p "$__prompt: " __reply
    fi
    echo
    [[ -n "$__reply" ]] && break
    warn "Valeur requise."
  done
  printf -v "$__var" '%s' "$__reply"
}

# ask_optional <var> <question> [masqué : true|false] — valeur facultative :
# Entrée la laisse vide, et le mode -y aussi (rien à deviner ni à exiger).
ask_optional() {
  local __var="$1" __prompt="$2" __hidden="${3:-false}" __reply=""
  if [[ "$ASSUME_YES" != "true" ]]; then
    if [[ "$__hidden" == "true" ]]; then
      read -r -s -p "$__prompt [Entrée = aucune]: " __reply || true
      echo
    else
      read -r -p "$__prompt [Entrée = aucune]: " __reply || true
    fi
  fi
  printf -v "$__var" '%s' "$__reply"
}

# confirm <question> [réponse en mode -y : y|n, défaut n]
confirm() {
  local __prompt="$1" __yes_default="${2:-n}" __reply
  if [[ "$ASSUME_YES" == "true" ]]; then
    [[ "$__yes_default" == "y" ]]
    return
  fi
  read -r -p "$__prompt [o/N]: " __reply
  [[ "$__reply" =~ ^[oOyY]$ ]]
}

# --- Règles pures (testables sans cluster) ----------------------------------
gen_hex_key() { openssl rand -hex 32; }

# Encodage « pourcent » d'un composant d'URI : un mot de passe Mongo contenant
# @, : ou / casserait sinon MONGODB_URI.
urlencode() {
  local LC_ALL=C s="$1" out="" c hex i
  for ((i = 0; i < ${#s}; i++)); do
    c="${s:i:1}"
    case "$c" in
      [a-zA-Z0-9._~-]) out+="$c" ;;
      *) printf -v hex '%%%02X' "'$c"; out+="$hex" ;;
    esac
  done
  printf '%s' "$out"
}

mongodb_uri() {  # mongodb_uri <utilisateur> <mot de passe>
  printf 'mongodb://%s:%s@%s:27017/%s?authSource=admin' \
    "$(urlencode "$1")" "$(urlencode "$2")" "$SHARED_MONGO_SERVICE" "$MONGO_DATABASE"
}

is_ghcr_owner() { [[ "$1" =~ ^[a-z0-9]([a-z0-9-]*[a-z0-9])?$ ]]; }
is_domain()     { [[ "$1" =~ ^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$ ]]; }
# Nom de modèle Ollama : « qwen2.5:1.5b », « qwen3:4b-instruct », « hf.co/org/modele:Q4_K_M ».
is_llm_model()  { [[ "$1" =~ ^[a-z0-9][a-z0-9._/-]*(:[A-Za-z0-9._-]+)?$ ]]; }
llm_enabled()   { [[ -n "$LLM_MODEL" && "$LLM_MODEL" != "$LLM_DISABLED" ]]; }
# Quantité Kubernetes en Mi ou Gi entiers (« 2560Mi », « 3Gi ») ; affiche sa valeur en Mi.
memory_mi() {
  [[ "$1" =~ ^([1-9][0-9]*)(Mi|Gi)$ ]] || return 1
  if [[ "${BASH_REMATCH[2]}" == "Gi" ]]; then
    echo $((BASH_REMATCH[1] * 1024))
  else
    echo "${BASH_REMATCH[1]}"
  fi
}

# --- Lecture du cluster ------------------------------------------------------
kube() { kubectl -n "$NAMESPACE" "$@"; }

# Valeur décodée d'une clé du Secret d'item_scrapper (vide si absente).
shared_secret_value() {
  kube get secret "$SHARED_SECRET" -o "jsonpath={.data.$1}" 2>/dev/null | base64 -d 2>/dev/null || true
}

cluster_issuers() {
  kubectl get clusterissuers -o 'jsonpath={.items[*].metadata.name}' 2>/dev/null || true
}

deployed_dags_image() {
  kube get deployment "$SHARED_SCHEDULER" \
    -o "jsonpath={.spec.template.spec.initContainers[?(@.name==\"$DAGS_INIT_CONTAINER\")].image}" \
    2>/dev/null || true
}

# --- Étapes ----------------------------------------------------------------
load_saved_answers() {
  GITHUB_OWNER=""
  IMAGE_TAG="main"
  DOMAIN=""
  TLS_ISSUER=""
  LLM_MODEL="$LLM_DISABLED"
  LLM_MEMORY_LIMIT="$LLM_DEFAULT_MEMORY_LIMIT"
  if [[ -f "$CONF_FILE" ]]; then
    # shellcheck source=/dev/null
    source "$CONF_FILE"
    info "Réponses précédentes chargées depuis $CONF_FILE"
  fi
}

check_kube_context() {
  info "Étape 0 — Contexte kubectl"
  CURRENT_CTX="$(kubectl config current-context 2>/dev/null || echo '<aucun>')"
  echo "Contexte kubectl actif : $CURRENT_CTX"
  confirm "Continuer sur ce contexte ?" y \
    || die "Installation annulée. Change de contexte avec 'kubectl config use-context <ctx>' puis relance."
}

# Arrêt net si item_scrapper n'est pas installé : sans Mongo ni Airflow,
# aucun Pod de ce dépôt ne fonctionnerait.
check_shared_components() {
  info "Étape 1 — Composants partagés avec item_scrapper"
  local missing=()
  kubectl get namespace "$NAMESPACE" >/dev/null 2>&1 || missing+=("namespace $NAMESPACE")
  if [[ ${#missing[@]} -eq 0 ]]; then
    kube get service "$SHARED_MONGO_SERVICE" >/dev/null 2>&1 || missing+=("Service $SHARED_MONGO_SERVICE (MongoDB)")
    kube get deployment "$SHARED_SCHEDULER" >/dev/null 2>&1 || missing+=("Deployment $SHARED_SCHEDULER (Airflow)")
    kube get secret "$SHARED_SECRET" >/dev/null 2>&1 || missing+=("Secret $SHARED_SECRET")
  fi
  if [[ ${#missing[@]} -gt 0 ]]; then
    err "Composants d'item_scrapper introuvables dans le contexte '$CURRENT_CTX' :"
    printf '    - %s\n' "${missing[@]}" >&2
    die "Installe d'abord item_scrapper (son k8s/install.sh), puis relance ce script."
  fi
  info "Namespace, MongoDB, Airflow et $SHARED_SECRET présents : réutilisés tels quels."
  if ! kube get secret "$SHARED_PULL_SECRET" >/dev/null 2>&1; then
    warn "Secret '$SHARED_PULL_SECRET' absent : sans lui, les images GHCR doivent être publiques."
  fi
}

ask_deployment_answers() {
  info "Étape 2 — Images, domaine et HTTPS"
  ask GITHUB_OWNER "Owner GitHub des images, en minuscules (ghcr.io/<owner>/job_market_view-*)" "$GITHUB_OWNER"
  is_ghcr_owner "$GITHUB_OWNER" || die "Owner invalide : « $GITHUB_OWNER » (GHCR n'accepte que des minuscules)."
  ask IMAGE_TAG "Tag des images backend et frontend" "$IMAGE_TAG"

  # Domaine obligatoire : Google n'accepte que des URLs de rappel HTTPS et un
  # navigateur n'installe une PWA qu'en HTTPS. Il sert aussi de host à
  # l'Ingress, plus spécifique que l'Ingress sans host d'item_scrapper.
  ask DOMAIN "Domaine public HTTPS de l'application (ex. emploi.example.fr)" "$DOMAIN"
  is_domain "$DOMAIN" || die "Domaine invalide : « $DOMAIN » (nom DNS en minuscules, sans https:// ni chemin)."

  ask_tls_issuer
  ask_llm_model
}

# Modèle de langage local (Ollama dans le cluster) pour la recherche en
# langage naturel. Désactivé par défaut : il occupe de la RAM et du CPU sur le
# même nœud que MongoDB et Airflow. La limite mémoire doit rester sous la
# mémoire libre du nœud : au-delà, c'est le noyau qui tue un processus (pas
# forcément Ollama), pas Kubernetes qui redémarre le Pod.
ask_llm_model() {
  ask LLM_MODEL "Modèle de langage local pour la recherche en langage naturel (ex. $LLM_SUGGESTED_MODEL ; '$LLM_DISABLED' = désactivé)" \
    "${LLM_MODEL:-$LLM_DISABLED}"
  llm_enabled || return 0
  is_llm_model "$LLM_MODEL" || die "Modèle invalide : « $LLM_MODEL » (nom Ollama, ex. $LLM_SUGGESTED_MODEL)."
  ask LLM_MEMORY_LIMIT "Limite mémoire d'Ollama (Mi ou Gi, sous la mémoire libre du nœud)" \
    "${LLM_MEMORY_LIMIT:-$LLM_DEFAULT_MEMORY_LIMIT}"
  local mi
  mi="$(memory_mi "$LLM_MEMORY_LIMIT")" \
    || die "Limite mémoire invalide : « $LLM_MEMORY_LIMIT » (entier suivi de Mi ou Gi, ex. $LLM_DEFAULT_MEMORY_LIMIT)."
  [[ "$mi" -ge "$LLM_MIN_MEMORY_MI" ]] \
    || die "Limite mémoire trop basse : « $LLM_MEMORY_LIMIT » (au moins ${LLM_MIN_MEMORY_MI}Mi)."
}

# cert-manager présent : on propose de lui faire émettre le certificat. Sinon
# le TLS doit être terminé en amont (certificat par défaut de Traefik, tunnel…).
ask_tls_issuer() {
  local issuers reply
  issuers="$(cluster_issuers)"
  if [[ -z "$issuers" ]]; then
    TLS_ISSUER=""
    warn "Aucun ClusterIssuer cert-manager : le HTTPS de $DOMAIN doit être assuré en amont du cluster."
    return
  fi
  info "ClusterIssuer(s) cert-manager trouvé(s) : $issuers"
  if [[ "$ASSUME_YES" == "true" ]]; then
    return
  fi
  local default="${TLS_ISSUER:-${issuers%% *}}"
  read -r -p "ClusterIssuer pour le certificat de $DOMAIN (Entrée = $default ; '-' = TLS géré en amont): " reply
  reply="${reply:-$default}"
  if [[ "$reply" == "-" ]]; then
    TLS_ISSUER=""
  elif [[ " $issuers " == *" $reply "* ]]; then
    TLS_ISSUER="$reply"
  else
    die "ClusterIssuer inconnu : « $reply » (disponibles : $issuers)."
  fi
}

save_answers() {
  cat > "$CONF_FILE" <<EOF
# Généré par k8s/install.sh — non commité, éditable à la main. Aucun secret.
GITHUB_OWNER=${GITHUB_OWNER}
IMAGE_TAG=${IMAGE_TAG}
DOMAIN=${DOMAIN}
TLS_ISSUER=${TLS_ISSUER}
LLM_MODEL=${LLM_MODEL}
LLM_MEMORY_LIMIT=${LLM_MEMORY_LIMIT}
EOF
}

# Valeur de secret par clé ; les défauts viennent du cluster (item_scrapper)
# ou sont générés. Un secret propre à cette application n'est jamais repris
# d'item_scrapper : BACKEND_AUTH_SECRET et AUTH_SECRET sont générés.
# shellcheck disable=SC2034  # variables lues par indirection, "${!key}"
prompt_secret_value() {  # prompt_secret_value <clé> -> variable du même nom
  local key="$1" shared
  case "$key" in
    MONGODB_URI)
      local user password
      user="$(shared_secret_value MONGO_ROOT_USERNAME)"
      password="$(shared_secret_value MONGO_ROOT_PASSWORD)"
      [[ -n "$user" && -n "$password" ]] \
        || die "MONGO_ROOT_USERNAME / MONGO_ROOT_PASSWORD absents de $SHARED_SECRET."
      MONGODB_URI="$(mongodb_uri "$user" "$password")"
      info "MONGODB_URI construite depuis $SHARED_SECRET (compte $user, base $MONGO_DATABASE)."
      ;;
    FT_CLIENT_ID)
      ask FT_CLIENT_ID "FT_CLIENT_ID (application francetravail.io abonnée à l'API Offres d'emploi v2)"
      ;;
    FT_CLIENT_SECRET)
      ask_secret FT_CLIENT_SECRET "FT_CLIENT_SECRET"
      ;;
    BACKEND_AUTH_SECRET)
      ask_secret BACKEND_AUTH_SECRET "BACKEND_AUTH_SECRET (jeton frontend → backend, propre à job_market)" "$(gen_hex_key)"
      ;;
    AUTH_SECRET)
      ask_secret AUTH_SECRET "AUTH_SECRET (cookie de session, propre à job_market)" "$(gen_hex_key)"
      ;;
    AUTH_GOOGLE_ID)
      ask AUTH_GOOGLE_ID "AUTH_GOOGLE_ID (client OAuth Google)" "$(shared_secret_value AUTH_GOOGLE_ID)"
      ;;
    AUTH_GOOGLE_SECRET)
      shared="$(shared_secret_value AUTH_GOOGLE_SECRET)"
      ask_secret AUTH_GOOGLE_SECRET "AUTH_GOOGLE_SECRET" "$shared" "celui d'item_scrapper"
      ;;
    AUTH_ALLOWED_EMAILS)
      ask AUTH_ALLOWED_EMAILS "AUTH_ALLOWED_EMAILS (adresses autorisées, séparées par des virgules)" \
        "$(shared_secret_value AUTH_ALLOWED_EMAILS)"
      ;;
    AUTH_URL)
      AUTH_URL="https://$DOMAIN"   # dérivée du domaine, cf. sync_auth_url
      ;;
    # Facultatives : sans clé Adzuna, la collecte Adzuna ne fait rien. Pour
    # l'ajouter plus tard, renseigner les deux lignes de k8s/base/secrets.env
    # puis relancer `./k8s/install.sh -y`.
    ADZUNA_APP_ID)
      ask_optional ADZUNA_APP_ID "ADZUNA_APP_ID (facultatif, https://developer.adzuna.com)"
      ;;
    ADZUNA_APP_KEY)
      ask_optional ADZUNA_APP_KEY "ADZUNA_APP_KEY" true
      ;;
    *) die "Clé de secret inconnue : $key" ;;
  esac
}

write_secrets_file() {
  local key
  umask 077
  {
    echo "# Généré par k8s/install.sh — jamais commité. Secret job-market-secrets."
    for key in "${REQUIRED_SECRET_KEYS[@]}"; do
      printf '%s=%s\n' "$key" "${!key}"
    done
  } > "$SECRETS_FILE"
  chmod 600 "$SECRETS_FILE"
}

# Un secrets.env conservé d'une version antérieure peut manquer de clés : sans
# elles, les Pods resteraient en CreateContainerConfigError. On complète sans
# toucher aux valeurs présentes.
complete_secrets() {
  local key
  for key in "${REQUIRED_SECRET_KEYS[@]}"; do
    if ! grep -q "^${key}=" "$SECRETS_FILE"; then
      warn "$key absent de $SECRETS_FILE : ajout."
      prompt_secret_value "$key"
      printf '%s=%s\n' "$key" "${!key}" >> "$SECRETS_FILE"
    fi
  done
}

# AUTH_URL suit toujours le domaine saisi : un domaine changé avec un
# secrets.env conservé casserait sinon l'URL de rappel OAuth.
sync_auth_url() {
  local tmp
  tmp="$(mktemp)"
  sed "s|^AUTH_URL=.*|AUTH_URL=https://${DOMAIN}|" "$SECRETS_FILE" > "$tmp"
  cat "$tmp" > "$SECRETS_FILE"
  rm -f "$tmp"
}

prepare_secrets() {
  info "Étape 3 — Secrets (k8s/base/secrets.env → Secret job-market-secrets)"
  SECRETS_STATUS="conservé"
  local regenerate=true key
  if [[ -f "$SECRETS_FILE" ]]; then
    regenerate=false
    if confirm "$SECRETS_FILE existe — l'écraser avec de nouvelles valeurs ?"; then
      regenerate=true
    fi
  elif [[ "$ASSUME_YES" == "true" ]]; then
    die "Mode -y : $SECRETS_FILE est absent. Relance sans -y pour le générer."
  fi

  if [[ "$regenerate" == "true" ]]; then
    for key in "${REQUIRED_SECRET_KEYS[@]}"; do
      prompt_secret_value "$key"
    done
    write_secrets_file
    SECRETS_STATUS="régénéré"
  else
    complete_secrets
  fi
  sync_auth_url
  info "$SECRETS_FILE prêt (permissions 600, non commité)."
}

# Overlay local : owner et tag des images, host de l'Ingress, TLS facultatif.
render_overlay() {
  cat <<EOF
# Généré par k8s/install.sh — non commité, régénéré à chaque exécution.
apiVersion: kustomize.config.k8s.io/v1beta1
kind: Kustomization

# Fixé ici aussi, pas seulement dans la base : le namespace d'une base ne
# s'applique qu'à ses propres objets, et ceux des composants (Ollama)
# finiraient sinon dans « default », avec des références de ConfigMap
# laissées sans leur suffixe de hachage.
namespace: ${NAMESPACE}

resources:
  - ../../base

images:
  - name: ghcr.io/REPLACE_GITHUB_OWNER/job_market_view-backend
    newName: ghcr.io/${GITHUB_OWNER}/job_market_view-backend
    newTag: "${IMAGE_TAG}"
  - name: ghcr.io/REPLACE_GITHUB_OWNER/job_market_view-frontend
    newName: ghcr.io/${GITHUB_OWNER}/job_market_view-frontend
    newTag: "${IMAGE_TAG}"
EOF
  # Le composant déploie Ollama et branche le backend dessus ; le modèle choisi
  # remplace le sien par un second composant, local (cf. render_llm_model) :
  # les générateurs de l'overlay passent avant ses composants et ne
  # pourraient pas fusionner une ConfigMap que le composant n'a pas encore créée.
  if llm_enabled; then
    cat <<EOF

components:
  - ${LLM_COMPONENT}
  - ${LLM_MODEL_DIR}
EOF
  fi
  cat <<EOF

patches:
  - target:
      kind: Ingress
      name: ${FRONTEND_INGRESS}
    patch: |-
      - op: replace
        path: /spec/rules/0/host
        value: ${DOMAIN}
EOF
  if [[ -n "$TLS_ISSUER" ]]; then
    cat <<EOF
      - op: add
        path: /metadata/annotations
        value:
          cert-manager.io/cluster-issuer: ${TLS_ISSUER}
      - op: add
        path: /spec/tls
        value:
          - hosts:
              - ${DOMAIN}
            secretName: ${TLS_SECRET}
EOF
  fi
}

# Composant local de l'overlay : le modèle choisi dans la ConfigMap du
# composant Ollama, et la limite mémoire de son conteneur.
render_llm_model() {
  cat <<EOF
# Généré par k8s/install.sh — non commité, régénéré à chaque exécution.
apiVersion: kustomize.config.k8s.io/v1alpha1
kind: Component

configMapGenerator:
  - name: job-market-llm
    behavior: merge
    literals:
      - LLM_MODEL=${LLM_MODEL}

patches:
  - target:
      kind: Deployment
      name: ${LLM_DEPLOYMENT}
    patch: |-
      - op: replace
        path: /spec/template/spec/containers/0/resources/limits/memory
        value: ${LLM_MEMORY_LIMIT}
EOF
}

write_overlay() {
  info "Étape 4 — Overlay k8s/overlays/local/"
  mkdir -p "$OVERLAY_DIR"
  rm -rf "${OVERLAY_DIR:?}/${LLM_MODEL_DIR}"
  if llm_enabled; then
    mkdir -p "$OVERLAY_DIR/$LLM_MODEL_DIR"
    render_llm_model > "$OVERLAY_DIR/$LLM_MODEL_DIR/kustomization.yaml"
  fi
  render_overlay > "$OVERLAY_DIR/kustomization.yaml"
  info "Overlay écrit dans $OVERLAY_DIR/kustomization.yaml"
}

print_summary() {
  bold "Récapitulatif :"
  echo "  Contexte kubectl : $CURRENT_CTX"
  echo "  Namespace        : $NAMESPACE (partagé avec item_scrapper)"
  echo "  Images           : ghcr.io/${GITHUB_OWNER}/job_market_view-{backend,frontend}:${IMAGE_TAG}"
  echo "  Application      : https://${DOMAIN}"
  if [[ -n "$TLS_ISSUER" ]]; then
    echo "  HTTPS            : certificat cert-manager ($TLS_ISSUER)"
  else
    echo "  HTTPS            : terminé en amont du cluster"
  fi
  if llm_enabled; then
    echo "  Modèle de langage: $LLM_MODEL (Ollama dans le cluster, limite mémoire $LLM_MEMORY_LIMIT)"
  else
    echo "  Modèle de langage: désactivé (recherche en langage naturel éteinte)"
  fi
  echo "  secrets.env      : $SECRETS_STATUS"
}

apply_manifests() {
  info "Étape 5 — Application des manifests"
  print_summary
  if [[ "$DRY_RUN" == "true" ]]; then
    warn "--dry-run : rien n'est appliqué. Rendu complet avec :"
    echo "    kubectl kustomize $OVERLAY_DIR"
    return 1
  fi
  if ! confirm "Lancer 'kubectl apply -k k8s/overlays/local' maintenant ?" y; then
    warn "Apply non lancé. Plus tard : kubectl apply -k $OVERLAY_DIR"
    return 1
  fi
  kubectl apply -k "$OVERLAY_DIR"
}

# imagePullPolicy: Always ne suffit pas : un tag `main` republié n'est tiré
# qu'au redémarrage d'un Pod.
restart_deployments() {
  if [[ "$DO_RESTART" == "true" ]] || confirm "Rollout restart (tirer les images '${IMAGE_TAG}' fraîchement publiées) ?"; then
    kube rollout restart deployment "$BACKEND_DEPLOYMENT" "$FRONTEND_DEPLOYMENT"
  fi
  info "Attente des Pods (jusqu'à $ROLLOUT_TIMEOUT chacun)…"
  local deployment
  for deployment in "$BACKEND_DEPLOYMENT" "$FRONTEND_DEPLOYMENT"; do
    kube rollout status deployment "$deployment" --timeout="$ROLLOUT_TIMEOUT" \
      || warn "$deployment pas prêt dans le délai : kubectl -n $NAMESPACE describe deployment $deployment"
  done
  if llm_enabled; then
    # Premier démarrage : téléchargement du modèle (≈ 1 Go), parfois plus long
    # que le délai des autres Pods. Le backend répond 503 en attendant.
    kube rollout status deployment "$LLM_DEPLOYMENT" --timeout="$ROLLOUT_TIMEOUT" \
      || warn "$LLM_DEPLOYMENT pas encore prêt (téléchargement du modèle ?) : kubectl -n $NAMESPACE logs deployment/$LLM_DEPLOYMENT"
  fi
}

# Le DAG appartient à l'Airflow d'item_scrapper : on lit seulement quel digest
# y est monté et on dit quoi faire, sans toucher à son déploiement.
report_dags() {
  info "Étape 6 — DAG dans l'Airflow partagé"
  local image
  image="$(deployed_dags_image)"
  if [[ -z "$image" ]]; then
    warn "Aucune image de DAG job_market_view montée dans $SHARED_SCHEDULER."
    echo "    Relève le digest dans le résumé du run « DAG — image » de la CI,"
    echo "    puis donne-le à k8s/install.sh d'item_scrapper"
    echo "    (question « Digest de l'image de DAG job_market_view »)."
    return
  fi
  echo "Image de DAG déployée : $image"
  echo "    Mettre à jour ou revenir en arrière = changer ce digest via k8s/install.sh d'item_scrapper."
  # Un DAG naît en pause : sans ce geste, aucune photographie quotidienne.
  if [[ "$DRY_RUN" != "true" ]] \
     && confirm "Sortir le DAG $DAG_ID de pause (sans effet s'il tourne déjà) ?"; then
    kube exec "deployment/$SHARED_SCHEDULER" -c scheduler -- airflow dags unpause "$DAG_ID" \
      || warn "Échec : le scheduler n'a peut-être pas encore lu le DAG. Réessaie dans quelques minutes."
  fi
}

print_next_steps() {
  echo
  bold "=== Terminé ==="
  echo "Dans la console Google (client OAuth), URI de redirection autorisée :"
  echo "    https://${DOMAIN}/api/auth/callback/google"
  echo "État du déploiement :"
  echo "    kubectl -n $NAMESPACE get pods -l 'app in ($BACKEND_DEPLOYMENT,$FRONTEND_DEPLOYMENT)'"
  echo "Prochaines mises à jour (après un build CI) :"
  echo "    ./k8s/install.sh -y --restart"
}

main() {
  parse_args "$@"
  echo
  bold "=== Installation / mise à jour de job_market_view (Kubernetes) ==="
  echo
  command -v kubectl >/dev/null 2>&1 || die "'kubectl' est requis mais introuvable dans le PATH."
  command -v openssl >/dev/null 2>&1 || die "'openssl' est requis mais introuvable dans le PATH."

  load_saved_answers
  check_kube_context
  check_shared_components
  ask_deployment_answers
  save_answers
  prepare_secrets
  write_overlay
  if apply_manifests; then
    restart_deployments
  fi
  report_dags
  print_next_steps
}

main "$@"
