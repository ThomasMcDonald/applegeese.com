# applegeese.com

Home of Goose Game — a goose-themed snake game at applegeese.com, created with AI.

## Local development

Apply the D1 migrations locally and start Pages Functions:

```sh
npx wrangler d1 migrations apply applegeese --local
npx wrangler pages dev . --port 8788
```

`.dev.vars` (gitignored, never committed) should set `ALLOWED_ORIGINS=http://localhost:8788` and the Cloudflare Turnstile test secret `1x0000000000000000000000000000000AA`, plus `TICKET_SECRET` and your local `IP_SALT`:

```ini
ALLOWED_ORIGINS=http://localhost:8788
TURNSTILE_SECRET=1x0000000000000000000000000000000AA
IP_SALT=local-dev-salt
TICKET_SECRET=local-dev-ticket-secret-at-least-32-characters
# Optional local-only bypass for /api/admin/* (never honoured on applegeese.com):
# DEV_ADMIN=1
# Or test real bearer auth locally by setting a 40+ character token instead:
# ADMIN_TOKEN=<openssl rand -base64 48 output>
```

On `localhost`, the client automatically uses the Turnstile test sitekey `1x00000000000000000000AA` (rendered invisibly with `execution: "execute"`, pre-warmed on Game Over), and the server accepts test-key `siteverify` responses (`example.com` hostname, testing-key metadata) while keeping the production hostname check for real keys.

`ALLOWED_ORIGINS` is a comma-separated list of origins allowed to call the `/api/post/*` write endpoints (`score`, `me`, `start`, `share`, `event`, `report`). Production sets `ALLOWED_ORIGINS = "https://applegeese.com"` in `wrangler.toml` `[vars]`.

## Run tickets, moderation & reports

- `POST /api/post/start` issues single-use HMAC-SHA256 run tickets (`{ mode, day, nonce, issuedAt }`) using `TICKET_SECRET` for daily/sprint runs on today or yesterday. `POST /api/post/score` requires an unused ticket under 2 hours old whose elapsed wall time is at least `0.9 × simTimeMs`, verified via server-side deterministic replay.
- Replay features (optimal path efficiency, last-chance turns, 1-tick turn share, ticks/apple) feed `functions/_lib/suspicion.js` (threshold 60). Flagged runs are hidden from public boards, weekly totals, `/r/` pages, `/og/` cards and `/api/ghost`, and appear as `under review` only to their own player via `/api/post/me`. Banned players/IPs are quietly stored as `hidden` with a normal-looking response.
- All write endpoints live under `/api/post/` so existing WAF `/api/post/` rules cover them without any WAF rule changes.

## Admin bearer token (`/admin` and `/api/admin/*`)

- `/admin` serves a public Blood-themed shell (`admin/index.html` + `admin/admin.js`) containing no data. It prompts for a password token (`sign in`), stores it in `localStorage` under `gooseAdminToken`, and sends it only in the `Authorization: Bearer <token>` header (never in URLs). A 404 from `/api/admin/stats` clears the stored token and shows `wrong token`; `sign out` clears it. The `/?review=<id>` ghost watcher reads the same localStorage token and sends the Bearer header.
- Every `/api/admin/*` route (and middleware) calls `requireAdmin` (`functions/_lib/admin.js`): compares SHA-256 digests with `crypto.subtle.timingSafeEqual`. Any missing/wrong token, or an `ADMIN_TOKEN` shorter than 40 characters (or unset), returns a plain 404. `DEV_ADMIN=1` works only for local localhost requests and is never honoured on `applegeese.com`.

### Production setup

1. Generate an admin token:

   ```sh
   openssl rand -base64 48
   ```

2. In the Cloudflare dashboard, add `ADMIN_TOKEN` to the Pages project as an **encrypted environment variable** (must be at least 40 characters; the value above is 64). Set it as **encrypted** as well for `TICKET_SECRET` (`openssl rand -base64 48`). Optionally set `MOD_WEBHOOK_URL` for Slack flag alerts.
3. To rotate `ADMIN_TOKEN` (or `TICKET_SECRET`), change the variable value in the Pages project (and redeploy/retry if needed). Rotating `ADMIN_TOKEN` immediately invalidates previously stored browser tokens (`wrong token` on next load).

## Privacy-friendly analytics

- The client batches anonymous gameplay events in memory and sends them with `navigator.sendBeacon` to `POST /api/post/event` (max 40 entries, max 4 KB). No cookies, no third-party scripts, no raw ids or IPs are stored: `player` is hashed with `SHA-256(player + "|" + IP_SALT)` into 32 hex chars, and `daily_players` rows older than 60 days are pruned opportunistically (1% of event posts).
- `/r/:id` increments `r_view` (`human` vs `crawler` from user-agent) server-side.

## Before deploying

Apply the D1 migrations to the remote database before (or right after) deploying:

```sh
npx wrangler d1 migrations apply applegeese --remote
```

(Applies `0002_player_hash`, `0003_cards`, `0005_analytics`, `0006_moderation` if not already applied.) Ensure `ALLOWED_ORIGINS`, `TURNSTILE_SECRET`, `IP_SALT`, `TICKET_SECRET` and `ADMIN_TOKEN` are set as encrypted variables in the Pages project.

## Social card preview

Render a sample 1200×630 indexed-colour PNG card locally (no external dependencies):

```sh
node scripts/card-preview.mjs card-preview.png
```
