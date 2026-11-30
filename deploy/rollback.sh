#!/usr/bin/env bash
#
# Roll the production images back to a deploy recorded by deploy.sh.
#
# Usage: ./deploy/rollback.sh [state-file]
#
#   (no argument)               the deploy before the current one
#                               (deploy/state/previous.env)
#   deploy/state/deployed.env   the last successful deploy, e.g. after a
#                               deploy that failed partway
#
# Images only: it does not undo migrations (see docs/backup-and-dr.md#rollback)
# or the compose file. Containers whose image is unchanged keep running.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"
STATE_DIR="deploy/state"
cd "$PROJECT_DIR"

TARGET="${1:-$STATE_DIR/previous.env}"
if [ ! -f "$TARGET" ]; then
    echo "ERROR: $TARGET not found; no deploy to roll back to is recorded."
    echo "Check out the previous commit (git checkout <sha>) and re-run ./deploy/deploy.sh."
    exit 1
fi
if [ ! -f .env.prod ]; then
    echo "ERROR: .env.prod not found."
    exit 1
fi

# Lines look like API_TAG=<tag>; the image is kuberan-api.
ENTRIES=()
while IFS= read -r line; do
    case "$line" in ''|'#'*) continue ;; esac
    var="${line%%=*}"
    tag="${line#*=}"
    svc="$(echo "${var%_TAG}" | tr '[:upper:]' '[:lower:]')"
    img="kuberan-${svc}"
    if ! docker image inspect "${img}:${tag}" >/dev/null 2>&1; then
        echo "ERROR: ${img}:${tag} (from $TARGET) no longer exists; roll back by"
        echo "checking out that commit and re-running ./deploy/deploy.sh."
        exit 1
    fi
    ENTRIES+=("${img}:${tag}")
done < "$TARGET"
if [ "${#ENTRIES[@]}" -eq 0 ]; then
    echo "ERROR: $TARGET lists no images."
    exit 1
fi

echo "==> Rolling back to:"
printf '      %s\n' "${ENTRIES[@]}"

# The second --env-file supplies the ${<SERVICE>_TAG} values the compose
# file's image: lines interpolate.
docker compose -f docker-compose.prod.yml --env-file .env.prod --env-file "$TARGET" \
    up -d --no-build

# `latest` follows the running images (cron's `compose run oracle`).
for entry in "${ENTRIES[@]}"; do
    docker tag "$entry" "${entry%%:*}:latest"
done

# The rolled-back-to deploy is now the current one; the one it replaced becomes
# previous.env, so running this again undoes the rollback.
# Absolute path without realpath (missing, or lacking -m, on macOS).
abspath() { echo "$(cd "$(dirname "$1")" && pwd -P)/$(basename "$1")"; }
if [ "$(abspath "$TARGET")" != "$(abspath "$STATE_DIR/deployed.env")" ]; then
    tmp="$(mktemp "$STATE_DIR/rollback.XXXXXX")"
    cp "$TARGET" "$tmp"
    if [ -f "$STATE_DIR/deployed.env" ]; then
        mv "$STATE_DIR/deployed.env" "$STATE_DIR/previous.env"
    fi
    mv "$tmp" "$STATE_DIR/deployed.env"
fi

echo "==> Rolled back. Services:"
docker compose -f docker-compose.prod.yml --env-file .env.prod --env-file "$STATE_DIR/deployed.env" ps
