#!/usr/bin/env bash
# Stages our app alongside pinned Blood std/ui packages into .blood-stage.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
source "${ROOT}/scripts/toolchain.sh"

STAGE="${ROOT}/.blood-stage"
MARKER="${STAGE}/.source-tag-${BLOOD_VERSION}"

mkdir -p "${STAGE}/pkg" "${STAGE}/home"
if [ ! -f "${MARKER}" ]; then
    rm -rf "${STAGE}/std" "${STAGE}/pkg" "${STAGE}/db" "${STAGE}/workspace.blood"
    mkdir -p "${STAGE}/pkg"
fi

for d in std pkg/verify pkg/abi pkg/ui; do
    mkdir -p "${STAGE}/${d}"
    cp -a "${BLOOD_SOURCE}/${d}/." "${STAGE}/${d}/"
done

rm -rf "${STAGE}/app"
mkdir -p "${STAGE}/app"
cp -a "${ROOT}/src/." "${STAGE}/app/"

cat > "${STAGE}/workspace.blood" <<'EOF'
Workspace { members: ["std", "pkg/verify", "pkg/abi", "pkg/ui", "pkg/ui/tokens", "pkg/ui/authority", "pkg/ui/doc", "pkg/ui/handoff", "pkg/ui/render_plan", "pkg/ui/web", "app"] }
EOF

touch "${MARKER}"

UID_NUM="$(id -u)"
GID_NUM="$(id -g)"

docker run --rm \
    --user "${UID_NUM}:${GID_NUM}" \
    -v "${ROOT}:/repo" \
    -w /repo/.blood-stage \
    -e HOME=/repo/.blood-stage/home \
    -e TMPDIR=/tmp \
    -e BLOOD_HOME=/opt/blood \
    -e BLOOD_TOOLCHAIN=local \
    -e BLOOD_TOOLCHAIN_AUTO=0 \
    -e BLOOD_STD_STORE=0 \
    -e BLOOD_CC=clang-23 \
    -e BLOOD_WASM_LD=wasm-ld-23 \
    -e BLOOD_OBJ_CACHE=/repo/.blood-stage/obj-cache \
    "${BLOOD_IMAGE}" \
    "$@"
