#!/usr/bin/env bash
# Compiles the Blood app to WASM and stages the static Cloudflare Pages site at repo root.
# Root output keeps existing Cloudflare Pages "no build command, output /" projects working.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

"${ROOT}/scripts/stage.sh" blood --db db build applegeese --cdylib --target wasm32-unknown-unknown -o /repo/.blood-stage/surface.wasm

cp "${ROOT}/.blood-stage/surface.wasm" "${ROOT}/surface.wasm"

mkdir -p "${ROOT}/assets/host"
rm -rf "${ROOT}/assets/host"
mkdir -p "${ROOT}/assets/host"

source "${ROOT}/scripts/toolchain.sh"
for f in abi.js editor.js render.js trap.js; do
    cp "${BLOOD_SOURCE}/pkg/ui/web/js/${f}" "${ROOT}/assets/host/${f}"
done
for f in audio.js canvas2d.js host.js window.js; do
    cp "${ROOT}/web/host/${f}" "${ROOT}/assets/host/${f}"
done

cp "${ROOT}/web/site.css" "${ROOT}/assets/site.css"
cp "${ROOT}/web/favicon.svg" "${ROOT}/favicon.svg"
cp "${ROOT}/web/index.html" "${ROOT}/index.html"
cp "${ROOT}/web/about.html" "${ROOT}/about.html"
cp "${ROOT}/web/_headers" "${ROOT}/_headers"
cp "${ROOT}/web/_redirects" "${ROOT}/_redirects"
cp "${ROOT}/web/sitemap.xml" "${ROOT}/sitemap.xml"
cp "${ROOT}/web/robots.txt" "${ROOT}/robots.txt"

# Clean deploy directory for Wrangler direct uploads or a `dist` output-directory setting.
rm -rf "${ROOT}/dist"
mkdir -p "${ROOT}/dist/assets"
cp "${ROOT}/surface.wasm" "${ROOT}/index.html" "${ROOT}/about.html" "${ROOT}/favicon.svg" \
   "${ROOT}/_headers" "${ROOT}/_redirects" "${ROOT}/sitemap.xml" "${ROOT}/robots.txt" "${ROOT}/dist/"
cp -r "${ROOT}/assets/host" "${ROOT}/dist/assets/host"
mkdir -p "${ROOT}/dist/assets/audio"
cp "${ROOT}/assets/audio/arcade.mp3" "${ROOT}/dist/assets/audio/arcade.mp3"
cp "${ROOT}/assets/site.css" "${ROOT}/dist/assets/site.css"
if [ -f "${ROOT}/assets/icon-180.png" ]; then
    cp "${ROOT}/assets/icon-180.png" "${ROOT}/dist/assets/icon-180.png"
fi
if [ -f "${ROOT}/assets/og.png" ]; then
    cp "${ROOT}/assets/og.png" "${ROOT}/dist/assets/og.png"
fi

echo "Built static site at ${ROOT} and ${ROOT}/dist (surface.wasm $(du -h "${ROOT}/surface.wasm" | cut -f1))"
