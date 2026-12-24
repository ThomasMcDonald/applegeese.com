#!/usr/bin/env bash
# Ensures the pinned Blood source tree and LLVM 23 build image are available.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
export BLOOD_VERSION="0.0.21"
export BLOOD_IMAGE="applegeese-blood:${BLOOD_VERSION}"
export BLOOD_SOURCE="${ROOT}/.cache/blood-src-${BLOOD_VERSION}"

mkdir -p "${ROOT}/.cache"

if [ ! -f "${BLOOD_SOURCE}/.source-tag-${BLOOD_VERSION}" ]; then
    echo "Fetching Blood v${BLOOD_VERSION} sources..." >&2
    tmp_tar="${ROOT}/.cache/blood-${BLOOD_VERSION}.tar.gz"
    tmp_dir="${ROOT}/.cache/.blood-src-${BLOOD_VERSION}.tmp"
    rm -rf "${tmp_dir}"
    mkdir -p "${tmp_dir}"
    curl -fsSL --retry 3 "https://github.com/anomalyco/blood/archive/refs/tags/v${BLOOD_VERSION}.tar.gz" -o "${tmp_tar}"
    tar -xzf "${tmp_tar}" --strip-components=1 -C "${tmp_dir}"
    rm -rf "${BLOOD_SOURCE}"
    mv "${tmp_dir}" "${BLOOD_SOURCE}"
    touch "${BLOOD_SOURCE}/.source-tag-${BLOOD_VERSION}"
fi

if ! docker image inspect "${BLOOD_IMAGE}" >/dev/null 2>&1; then
    echo "Building ${BLOOD_IMAGE} (Clang 23 + wasm-ld 23 + Blood ${BLOOD_VERSION})..." >&2
    docker build -t "${BLOOD_IMAGE}" -f "${ROOT}/tools/Dockerfile.blood" "${ROOT}/tools"
fi
