#!/usr/bin/env bash
#
# Production deploy: build the images whose source changed, back up the
# database, run migrations, start everything health-gated (compose recreates
# only the containers whose image or config changed), and keep the last few
# image tags for rollback.
#
# Each image is tagged by its own source, not by the commit: a hash of its
# app directory in HEAD (`git rev-parse HEAD:apps/<app>`) plus its resolved
# compose `build:` block (so a change to the web's NEXT_PUBLIC_* build args
# also rebuilds it). An image whose tag already exists is not rebuilt, and its
# containers keep running. Uncommitted changes under an app directory get a
# unique `-dirty-<time>` tag and are always rebuilt.
#
# The deployed tags are recorded in deploy/state/deployed.env (the one before
# in deploy/state/previous.env); ./deploy/rollback.sh returns to them.
#
# Usage: ./deploy/deploy.sh
#
# Environment overrides:
#   SKIP_BACKUP=1        skip the pre-migration backup (NOT recommended)
#   FORCE_BUILD=1        rebuild every image (pulling newer base images), e.g.
#                        for base-image security updates
#   KEEP_IMAGES=3        image tags to keep per service for rollback (on top
#                        of the deployed and previous ones)
#   WAIT_TIMEOUT=300     seconds to wait for services to become healthy
#
# -E: the ERR trap (rollback instructions) also fires inside functions.
set -Eeuo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"
KEEP_IMAGES="${KEEP_IMAGES:-3}"
WAIT_TIMEOUT="${WAIT_TIMEOUT:-300}"
# Services that build an image in docker-compose.prod.yml, each from
# apps/<service> into kuberan-<service>:${<SERVICE>_TAG} (mcp reuses the api's).
BUILT_SERVICES=(api web bot oracle backup)
STATE_DIR="deploy/state"
# Run-to-completion services: excluded from the health-gated wait.
ONE_SHOT_SERVICES=" hydra-migrate minio-init oracle "
# Backup service uid (apps/backup/Dockerfile); owns ./backups.
BACKUP_UID=10001

cd "$PROJECT_DIR"

# Verify .env.prod exists
if [ ! -f .env.prod ]; then
    echo "ERROR: .env.prod not found. Copy .env.prod.example to .env.prod and fill in values."
    exit 1
fi

# Preflight: settings the api/mcp/migrate binaries refuse to start without in
# production. Checking them here fails the deploy before anything is built or
# migrated, instead of at the health wait.
env_value() {
    # Last assignment wins, like compose; strips surrounding quotes.
    grep -E "^[[:space:]]*$1=" .env.prod | tail -n 1 | cut -d= -f2- \
        | sed -e 's/^[[:space:]]*//' -e 's/[[:space:]]*$//' -e 's/^"\(.*\)"$/\1/' -e "s/^'\(.*\)'$/\1/"
}
PREFLIGHT_ERRORS=()
JWT_SECRET_VALUE="$(env_value JWT_SECRET)"
if [ "${#JWT_SECRET_VALUE}" -lt 32 ]; then
    PREFLIGHT_ERRORS+=("JWT_SECRET must be at least 32 bytes (generate with: openssl rand -hex 32). Changing it signs everyone out once.")
fi
CORS_ORIGIN_VALUE="$(env_value CORS_ORIGIN)"
if [ -z "$CORS_ORIGIN_VALUE" ] || [[ "$CORS_ORIGIN_VALUE" == *"*"* ]]; then
    PREFLIGHT_ERRORS+=("CORS_ORIGIN must list the exact web origin(s), e.g. https://app.example.com (no '*').")
fi
if [ "${#PREFLIGHT_ERRORS[@]}" -gt 0 ]; then
    echo "ERROR: .env.prod needs updating before this deploy:"
    for e in "${PREFLIGHT_ERRORS[@]}"; do echo "  - $e"; done
    echo "See docs/backup-and-dr.md#upgrade-notes."
    exit 1
fi

# Compose reads .env.prod for ${VAR} interpolation. The .env symlink makes
# ad-hoc commands (cron's `compose run oracle`, docs snippets) see the same
# values without --env-file.
ln -sf .env.prod .env
COMPOSE=(docker compose -f docker-compose.prod.yml --env-file .env.prod)

GIT_SHA="$(git rev-parse --short=12 HEAD)"

image_of() { echo "kuberan-$1"; }
tag_var() { echo "$(echo "$1" | tr '[:lower:]' '[:upper:]')_TAG"; }
image_exists() { docker image inspect "$1" >/dev/null 2>&1; }
# This deploy's tag for a service (set below as API_TAG, WEB_TAG, ...).
# Indirection instead of an associative array: macOS ships bash 3.2.
tag_of() { local var; var="$(tag_var "$1")"; echo "${!var}"; }
sha256() {
    if command -v sha256sum >/dev/null 2>&1; then sha256sum; else shasum -a 256; fi
}

# Every profile enabled, for reading any service's config.
ALL_PROFILES=()
while IFS= read -r p; do ALL_PROFILES+=(--profile "$p"); done \
    < <("${COMPOSE[@]}" config --profiles)

# A service's resolved `build:` block (context, dockerfile, args).
build_config() {
    # ${a[@]+...}: bash 3.2 treats an empty array as unset under set -u.
    "${COMPOSE[@]}" ${ALL_PROFILES[@]+"${ALL_PROFILES[@]}"} config "$1" | awk -v svc="$1" '
        $0 == "  " svc ":" { in_svc = 1; next }
        in_svc && /^  [^ ]/ { in_svc = 0 }
        in_svc && $0 == "    build:" { in_build = 1; print; next }
        in_build && /^ {0,4}[^ ]/ { in_build = 0 }
        in_build { print }'
}

source_tag() {
    local svc="$1" tree cfg hash
    tree="$(git rev-parse "HEAD:apps/${svc}")"
    cfg="$(build_config "$svc")"
    if [ -z "$cfg" ]; then
        echo "ERROR: no build config found for service '${svc}' in docker-compose.prod.yml" >&2
        return 1
    fi
    hash="$(printf '%s\n%s\n' "$tree" "$cfg" | sha256 | cut -c1-12)"
    if [ -n "$(git status --porcelain -- "apps/${svc}")" ]; then
        hash="${hash}-dirty-$(date +%Y%m%d%H%M%S)"
    fi
    echo "$hash"
}

# Tags for this deploy, exported for compose interpolation.
for svc in "${BUILT_SERVICES[@]}"; do
    tag="$(source_tag "$svc")"
    export "$(tag_var "$svc")=${tag}"
done

mkdir -p "$STATE_DIR"
# The tags of the running deploy, i.e. what a rollback returns to.
if [ ! -f "$STATE_DIR/deployed.env" ]; then
    # First deploy with per-service tags: the running images are `latest`
    # (or a commit SHA that `latest` also points at), which this deploy
    # moves. Pin them under a stable tag so they survive as the rollback
    # target instead of becoming dangling and being pruned.
    {
        echo "# Synthesized by deploy.sh from the images tagged latest."
        for svc in "${BUILT_SERVICES[@]}"; do
            img="$(image_of "$svc")"
            if image_exists "${img}:latest"; then
                docker tag "${img}:latest" "${img}:pre-${GIT_SHA}"
                echo "$(tag_var "$svc")=pre-${GIT_SHA}"
            fi
        done
    } > "$STATE_DIR/deployed.env.tmp"
    if grep -q '_TAG=' "$STATE_DIR/deployed.env.tmp"; then
        mv "$STATE_DIR/deployed.env.tmp" "$STATE_DIR/deployed.env"
    else
        rm -f "$STATE_DIR/deployed.env.tmp"  # fresh install: nothing to return to
    fi
fi
PREDEPLOY_BACKUP=""

on_failure() {
    local rc=$?
    echo ""
    echo "!!! Deploy of ${GIT_SHA} FAILED (exit ${rc}) during: ${STAGE:-unknown}"
    echo ""
    echo "Diagnose:"
    echo "  ${COMPOSE[*]} ps"
    echo "  ${COMPOSE[*]} logs --tail=200 <service>"
    echo ""
    if [ -f "$STATE_DIR/deployed.env" ]; then
        echo "Roll back to the last successful deploy's images:"
        echo "  ./deploy/rollback.sh $STATE_DIR/deployed.env"
    else
        echo "No previous deploy is recorded; roll back by checking out the"
        echo "previous commit (git checkout <sha>) and re-running ./deploy/deploy.sh."
    fi
    if [ -n "$PREDEPLOY_BACKUP" ]; then
        echo ""
        echo "If migrations ran and must be undone, restore the pre-deploy backup"
        echo "(./backups/, label 'predeploy') per docs/backup-and-dr.md, or step"
        echo "back one migration with:"
        echo "  ${COMPOSE[*]} run --rm --no-deps -e DB_PORT=5432 --entrypoint /migrate api down 1"
    fi
    exit "$rc"
}
trap on_failure ERR

service_enabled() {
    "${COMPOSE[@]}" config --services | grep -qx "$1"
}

STAGE="build"
# Build an image only when its tag is missing (or FORCE_BUILD=1). The
# oracle sits behind a profile and is only ever started by the host cron job
# (`compose run`), so it is built in its own call: passing --profile to the
# main build would override the COMPOSE_PROFILES set in .env.prod.
ENABLED_SERVICES=" $("${COMPOSE[@]}" config --services | tr '\n' ' ') "
TO_BUILD=()
BUILD_ORACLE=0
for svc in "${BUILT_SERVICES[@]}"; do
    if [ "$svc" != oracle ] && [[ "$ENABLED_SERVICES" != *" $svc "* ]]; then
        continue  # its profile is off
    fi
    if [ "${FORCE_BUILD:-0}" = "1" ] || ! image_exists "$(image_of "$svc"):$(tag_of "$svc")"; then
        echo "==> ${svc}: changed, building $(image_of "$svc"):$(tag_of "$svc")"
        if [ "$svc" = oracle ]; then BUILD_ORACLE=1; else TO_BUILD+=("$svc"); fi
    else
        echo "==> ${svc}: unchanged ($(image_of "$svc"):$(tag_of "$svc"))"
    fi
done
BUILD_FLAGS=()
if [ "${FORCE_BUILD:-0}" = "1" ]; then BUILD_FLAGS+=(--pull); fi
if [ "${#TO_BUILD[@]}" -gt 0 ]; then
    "${COMPOSE[@]}" build ${BUILD_FLAGS[@]+"${BUILD_FLAGS[@]}"} "${TO_BUILD[@]}"
fi
if [ "$BUILD_ORACLE" = "1" ]; then
    "${COMPOSE[@]}" --profile oracle build ${BUILD_FLAGS[@]+"${BUILD_FLAGS[@]}"} oracle
fi

STAGE="database start"
if service_enabled postgres; then
    # Start (or recreate, e.g. onto new networks) the database first so the
    # backup and migrations below can reach it.
    echo "==> Ensuring postgres is up..."
    "${COMPOSE[@]}" up -d --wait --wait-timeout "$WAIT_TIMEOUT" postgres
fi

STAGE="pre-migration backup"
if [ "${SKIP_BACKUP:-0}" = "1" ]; then
    echo "==> WARNING: SKIP_BACKUP=1, deploying WITHOUT a pre-migration backup."
elif service_enabled backup; then
    echo "==> Taking a pre-migration backup..."
    # ./backups must be writable by the unprivileged backup user (older
    # deploys wrote it as root). One-shot root container with only CHOWN.
    mkdir -p backups
    "${COMPOSE[@]}" run --rm --no-deps --user 0 --cap-add CHOWN \
        --entrypoint chown backup -R "${BACKUP_UID}:${BACKUP_UID}" /backups
    "${COMPOSE[@]}" run --rm --no-deps \
        -e BACKUP_LABEL=predeploy -e BACKUP_SKIP_RECEIPTS=true \
        --entrypoint /backup.sh backup
    PREDEPLOY_BACKUP="yes"
else
    echo "==> WARNING: the 'backup' profile is not enabled (COMPOSE_PROFILES);"
    echo "    no pre-migration backup was taken. Rely on your provider's backups"
    echo "    (e.g. Supabase PITR) or enable the backup profile."
fi

STAGE="migrations"
echo "==> Running database migrations..."
# Migrations use advisory locks which require a direct connection,
# not the Supavisor transaction-mode pooler (port 6543).
# Override DB_PORT to use Supabase's direct connection (port 5432).
"${COMPOSE[@]}" run --rm --no-deps -e DB_PORT=5432 --entrypoint /migrate api up

STAGE="start services"
echo "==> Starting services (waiting up to ${WAIT_TIMEOUT}s for health)..."
LONG_RUNNING=()
while IFS= read -r svc; do
    case "$ONE_SHOT_SERVICES" in
        *" $svc "*) ;;
        *) LONG_RUNNING+=("$svc") ;;
    esac
done < <("${COMPOSE[@]}" config --services)
"${COMPOSE[@]}" up -d --wait --wait-timeout "$WAIT_TIMEOUT" "${LONG_RUNNING[@]}"

STAGE="tag images"
# `latest` follows the running deploy so cron (`compose run oracle`) and
# ad-hoc commands without the *_TAG variables use the same images.
NEW_STATE="$STATE_DIR/deployed.env.new"
{
    echo "# Written by deploy.sh for commit ${GIT_SHA} on $(date -u +%Y-%m-%dT%H:%M:%SZ)."
    for svc in "${BUILT_SERVICES[@]}"; do
        img="$(image_of "$svc")"
        if image_exists "${img}:$(tag_of "$svc")"; then
            docker tag "${img}:$(tag_of "$svc")" "${img}:latest"
            echo "$(tag_var "$svc")=$(tag_of "$svc")"
        fi
    done
} > "$NEW_STATE"

trap - ERR

# Record the deploy. A redeploy that changed nothing keeps the older
# previous.env, so a rollback still has somewhere to go.
if [ -f "$STATE_DIR/deployed.env" ] \
    && ! diff -q <(grep -v '^#' "$STATE_DIR/deployed.env") <(grep -v '^#' "$NEW_STATE") >/dev/null; then
    mv "$STATE_DIR/deployed.env" "$STATE_DIR/previous.env"
fi
mv "$NEW_STATE" "$STATE_DIR/deployed.env"

# Tags a rollback may need: never pruned.
# (previous.env is missing until the second deploy.)
PROTECTED_TAGS=" $(for f in "$STATE_DIR/deployed.env" "$STATE_DIR/previous.env"; do
    if [ -f "$f" ]; then grep -v '^#' "$f" | cut -d= -f2- || true; fi
done | tr '\n' ' ') "

echo "==> Pruning old images (keeping the deployed, the previous and ${KEEP_IMAGES} more tags per service)..."
for svc in "${BUILT_SERVICES[@]}"; do
    img="$(image_of "$svc")"
    # Newest first; never touch `latest` or a protected tag.
    docker image ls "$img" --format '{{.CreatedAt}}\t{{.Tag}}' \
        | sort -r | cut -f2 \
        | grep -v -e '^latest$' -e '^<none>$' \
        | while IFS= read -r tag; do
            [[ "$PROTECTED_TAGS" == *" $tag "* ]] || echo "$tag"
        done \
        | awk -v keep="$KEEP_IMAGES" 'NR > keep' \
        | while IFS= read -r tag; do
            docker image rm "${img}:${tag}" >/dev/null 2>&1 || true
        done || true
done
# Dangling layers only (untagged); tagged rollback images are kept.
docker image prune -f >/dev/null

echo "==> Done. Deployed ${GIT_SHA}. Services:"
"${COMPOSE[@]}" ps

echo ""
if [ -f "$STATE_DIR/previous.env" ]; then
    echo "Rollback: ./deploy/rollback.sh   (returns to $STATE_DIR/previous.env;"
    echo "          see docs/backup-and-dr.md#rollback)"
fi
echo "Site should be live at ${NEXT_PUBLIC_API_URL:-https://localhost}"
