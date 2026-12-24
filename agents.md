# agents.md

## Project Overview

**applegeese.com** is a single animated classic snake game set in a goose-and-apple orchard. It is written in **Blood** (`src/*.blood`, package `applegeese`) and compiled to WebAssembly for browser play, with a small HTML/CSS shell and a patched Blood `ui.web` host. It deploys as a static site on Cloudflare Pages.

## Architecture & Conventions

- Load and follow the **`blood` skill** whenever editing `.blood` files, `package.blood`, or `workspace.blood`.
- Blood `v0.0.21` is pinned. WASM builds require **Clang 23 and `wasm-ld` 23** (Blood 0.0.21 emits LLVM 23 bitcode). Use `./scripts/stage.sh` so commands run in the pinned Docker image with a staged workspace at `.blood-stage/`.
- **Inner loop:** edit `src/`, then `./scripts/test.sh` (wraps `blood test` in the staged workspace). For pure rule tests, `src/rules.blood` also runs under native `blood test --engine vm`.
- **Finish gate (once at the end of Blood changes):**
  ```sh
  ./scripts/test.sh
  ./scripts/stage.sh bash -c 'blood --db db check applegeese && blood --db db lint applegeese'
  ./scripts/build.sh
  ```
- Keep snake rules in `src/rules.blood` pure and covered by unit/property tests; scene animation and UI belong in `src/scene.blood`, illustrations in `src/art.blood`, and WASM exports in `src/main.blood`.
- **Important `ui.web` facts for this repo:**
  - Blood's stock web `render.js` ignores `strokes` and `tris`. Our custom `web/host/canvas2d.js` paints quads, `tris`, `strokes`, and labels interleaved by Blood draw band on `#back`. Canvas drawings rely on this file.
  - `Cmds.after` timers only fire on `EV_TICK` (`kind = 1`). Our `host.js` sends `ev.tick` from timer/rAF callbacks.
  - High score, theme, and sound cross the zero-import WASM boundary via `set_saved_best` / `set_dark_mode` / `set_sound_enabled` exports plus header words `26..31` mirrored in `web/host/window.js`. Word 29 packs `dark` (bit 0), `reduced` (bit 1), `sound_on` (bit 2), `eat_seq` (bits 8–15), `sfx_seq` (bits 16–23), and `sfx_kind` (bits 24–31, 1 launch honk, 2 game over, 3 click, 4 pause); `web/host/audio.js` consumes these to drive `assets/audio/arcade.mp3` and Web Audio SFX.
  - When changing `web/` or `src/`, run `./scripts/build.sh` before finishing so the root static outputs (and `dist/`) are up to date.

## Branching

- `main` — production-ready code
- Feature branches: `feature/<issue-identifier>-<short-description>` (e.g. `feature/APP-15-create-agents-md`)
- Hotfix branches: `hotfix/<short-description>`

Branch names **must** include the Linear issue identifier (e.g. `APP-15`).

## Commit Messages

All commits must start with a sequential commit number (starting at 1 for the first commit on a branch, incrementing with each subsequent commit) followed by the issue identifier, then a short description:

```
<commit-number> APP-XX: <short description>
```

Example (first commit on a branch for APP-15):

```
1 APP-15: create agents.md
```

## Pull Requests

- **Title format**: `[applegeese] <Title>` (e.g. `[applegeese] Rebuild around goose snake`)
- Reference the Linear issue in the PR description (e.g. `Fixes https://linear.app/applegeese/issue/APP-XX/...`)
- PRs should target `main`

## Code Style

- Indent Blood, HTML, and CSS with 4 spaces; vendored/adapted `web/host/*.js` keeps Blood's 2-space JavaScript style.
- Indent `.blood` files cleanly and keep `blood lint` at 0 findings.
- Light/dark themes live in `applegeese.art.palette(dark: bool)`; dark mode also toggles `<html class="dark">` via the host.
- Do not re-add links or metadata for the retired multi-game pages. Old routes stay redirected in `web/_redirects`.
