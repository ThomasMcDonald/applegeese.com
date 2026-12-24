# applegeese.com

One goose. One apple orchard. Classic snake.

Click or tap any goose in the animated orchard to fly into a classic snake run and grow the longest neck in the meadow.

The site is a **Blood** project: the scene state machine, choreography, snake rules, and custom vector illustrations are written in Blood and compiled to WebAssembly (`surface.wasm`). It is a static website made for Cloudflare Pages — no Worker, server, or database required.

## Quick start

- **Play a built copy:** serve the repository root over HTTP (`python3 -m http.server 8000` and open <http://localhost:8000>). WASM must be served over HTTP(S), not `file://`.
- **Run Blood unit tests:**
  ```sh
  ./scripts/test.sh
  ```
- **Build the static site:**
  ```sh
  ./scripts/build.sh
  ```

## Toolchain

Pinned to **Blood `v0.0.21`**. WASM builds use **Clang 23 / wasm-ld 23** because Blood `0.0.21` emits LLVM 23 bitcode.

`scripts/toolchain.sh` fetches the pinned Blood source into `.cache/` and builds the Docker image `applegeese-blood:0.0.21` from `tools/Dockerfile.blood` (Ubuntu 24.04 + LLVM 23 + Blood installer). `scripts/stage.sh` stages our `src/` package alongside pinned Blood `std` and `pkg/ui` into `.blood-stage/` and runs commands inside that image as your user, so no `sudo` is required on the host.

For very fast pure-rule iteration without Docker, you can also install Blood `0.0.21` into `~/.blood` with the upstream installer and run `blood test` on a standalone package containing `src/rules.blood` (`--engine vm`).

## Project layout

| Path | What it is |
|---|---|
| `src/` | Blood package `applegeese` (staged to `.blood-stage/app/`) |
| `src/rules.blood` | Pure classic snake rules, interpolation, PRNG, unit & fuzz tests |
| `src/art.blood` | Storybook palette and vector goose/apple/orchard/snake painters |
| `src/scene.blood` | `Model`, `Msg`, state machine, transition choreography, HUD, input |
| `src/main.blood` | `ui.web.Surface` wrapper and C ABI WASM exports |
| `web/` | Static HTML shell, CSS, `_headers`, `_redirects`, and patched web host scripts |
| `web/host/canvas2d.js` | Canvas 2D renderer for quads, triangles, strokes, and text by Blood draw band |
| `web/host/host.js`, `web/host/window.js` | Blood `ui.web` host adapted for timer ticks (`EV_TICK`), arrow keys, `localStorage` best/theme/sound, and DOM status |
| `web/host/audio.js` | Arcade MP3 soundtrack + Web Audio goose/apple/UI sound effects driven by Blood header flags |
| `assets/` | Built static assets (`host/`, `site.css`, `og.png`) committed for root-based deploys |
| `dist/` | Clean static deploy directory produced by `./scripts/build.sh` (gitignored) |

### Why root has generated files

Cloudflare Pages projects connected to Git with **no build command and output directory `/`** publish the repository root directly. To make pushes deploy without touching Cloudflare settings, `./scripts/build.sh` writes the built site to the repository root as well as `dist/`.

If you prefer Pages to deploy only clean build output, set:
- **Build command:** `./scripts/build.sh`
- **Build output directory:** `dist`

Or deploy `dist/` directly with `npx wrangler pages deploy dist`.

## Cloudflare details

- `_headers` sets `Content-Type: application/wasm` and a CSP allowing `'wasm-unsafe-eval'`.
- `_redirects` sends retired game routes (`/farm.html`, `/goose.html`, `/idle.html`, `/rts*`, `/td*`, `/merge*`) to `/`.
- Preview with Cloudflare's local simulator: `npx wrangler pages dev dist --compatibility-date 2026-12-17`.

## Controls and features

- **Home:** click/tap any goose, press Enter/Space, or select a goose with Left/Right then Enter.
- **Steer:** Arrow keys, WASD, or swipe anywhere on the board.
- **Sound & music:** Arcade soundtrack during runs plus synthesized goose honks, apple crunches, and UI sounds. Toggle with the on-screen Sound button or `M`; preference is saved on the device.
- **Pause / restart:** Space or Escape to pause, Enter to resume; Game Over restarts with Enter or Play Again.
- **Modes:** Classic walls only (wall and self collisions end the run).
- **High score & theme:** saved locally on the device. Dark mode follows your OS setting until toggled manually.
- **Reduced motion:** respects `prefers-reduced-motion` with a short fade instead of the camera/flight transition and without screen shake or idle bobbing.
