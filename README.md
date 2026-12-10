# Exploding Kittens – Party Edition

A complete, server-authoritative, real-time multiplayer card game (2–15 players) inspired by Exploding Kittens.
All artwork, logo and card text are **original**. JavaScript only (no TypeScript in the game code).

* **Frontend** – Next.js (App Router) · React · Tailwind CSS · Zustand · Socket.IO client → `/frontend`
* **Backend** – Node.js · Express · Socket.IO · PostgreSQL (`pg` pool + transactions) → `/backend`
* **Hosting** – Render **free** Web Services ×2 + Render free PostgreSQL (or a free external Postgres). No Vercel, no Redis, no paid APIs.

```
/exploding-kittens
├─ frontend/                 Next.js app (deploy as Render Web Service #1)
│  ├─ app/                   routes: /, /room/[code], /history
│  ├─ components/            Home, Lobby, GameTable, Prompts, Overlays, SettingsEditor …
│  ├─ hooks/  store/  lib/   zustand store, socket client, sound (WebAudio), session helpers
├─ backend/                  Express + Socket.IO (deploy as Render Web Service #2)
│  ├─ server.js              entry (npm start)
│  ├─ src/config             env + validation
│  ├─ src/game               cards.js (registry) · deck.js (generator/validator) · engine.js (rules)
│  ├─ src/rooms              RoomManager (rooms, sessions, reconnection, timers, recovery)
│  ├─ src/socket             Socket.IO events, rate limiting, payload validation
│  ├─ src/routes + controllers   /health, /api/registry, /api/rooms/*, /api/history
│  ├─ src/middleware         CORS, security headers, HTTP rate limiting, error handler
│  ├─ src/database           pg pool, repo (parameterised SQL), migrations/001_init.sql
│  └─ test/                  node:test suites (63 tests)
├─ render.yaml               Render Blueprint (2 free web services + free Postgres)
├─ .env.example
└─ src/ next.config.mjs …    thin "all-in-one" wrapper used for the sandbox preview (see bottom)
```

---

## 1. Local development

Requirements: Node 18+ and (optionally) PostgreSQL. Without `DATABASE_URL` the backend still runs, but **memory-only** (a loud warning is printed) – use Postgres for anything real.

```bash
# 1) database (any local Postgres) – tables are created automatically on backend start
createdb exploding_kittens

# 2) backend  → http://localhost:10000
cd backend
npm install
cp ../.env.example .env          # edit DATABASE_URL / SESSION_SECRET / FRONTEND_URL=http://localhost:3000
npm run dev                      # or: npm start

# 3) frontend → http://localhost:3000   (second terminal)
cd frontend
npm install
echo "NEXT_PUBLIC_BACKEND_URL=http://localhost:10000" > .env.local
npm run dev
```

Open the site in several browser windows (or one normal + one private window) to play against yourself.

### Tests
```bash
cd backend && npm test
```
Covers: 2-player and 15-player games, 16th player rejected, simultaneous joins, every expansion toggle (enabled
cards included / disabled cards excluded), deck validation, every card effect, Explosion/Defuse, Attack stacking,
Skip, Nope / counter-Nope, elimination, winner detection, reconnection (token required), host disconnect → host
transfer, multiple simultaneous rooms, action-id de-duplication, privacy (no hand/deck leaks) and **backend restart
recovery** from persisted state.

---

## 2. Deploying on Render (free tier only)

### A. Database
1. Render dashboard → **New → PostgreSQL → Free**. Copy the **Internal Database URL**.
   *Free Render Postgres instances expire after ~30 days and can be deleted unless upgraded – see limitations.*
2. **Free alternative** (no expiry games): create a free project on **Neon** or **Supabase** and use its connection string
   as `DATABASE_URL`. SSL is auto-enabled for `*.render.com`, `neon.tech`, `supabase.co`; otherwise set `PGSSL=true`.
3. Nothing to run manually: the backend applies `src/database/migrations/*.sql` (idempotent) at every start.
   Manual run: `cd backend && DATABASE_URL=… npm run migrate`.

### B. Backend – Render Web Service #2 (Node, **Free**)
| Setting | Value |
|---|---|
| Root directory | `backend` |
| Build command | `npm install` |
| Start command | `npm start` |
| Health check path | `/health` |

Environment variables:
```
NODE_ENV=production
PORT=10000
DATABASE_URL=YOUR_DATABASE_URL
FRONTEND_URL=YOUR_RENDER_FRONTEND_URL      # e.g. https://ek-frontend.onrender.com  (comma-separate several origins)
SESSION_SECRET=YOUR_SECURE_RANDOM_SECRET   # openssl rand -hex 32
```
The server refuses to boot in production without `SESSION_SECRET` and `FRONTEND_URL`. WebSockets work out of the box on Render.

### C. Frontend – Render Web Service #1 (Node, **Free**)
| Setting | Value |
|---|---|
| Root directory | `frontend` |
| Build command | `npm install && npm run build` |
| Start command | `npm start` |

Environment variables:
```
NODE_ENV=production
NEXT_PUBLIC_BACKEND_URL=https://YOUR-BACKEND.onrender.com    # no trailing slash, set BEFORE the first build
```
Order: create the backend first → copy its URL into the frontend variable → deploy the frontend → copy the
frontend URL into the backend's `FRONTEND_URL` and redeploy the backend.

### D. One-click alternative
`render.yaml` is a Blueprint: **New → Blueprint** → select the repo → fill the two `sync: false` variables.

### Environment variable reference
| Variable | Service | Purpose |
|---|---|---|
| `NODE_ENV` | both | `production` on Render |
| `PORT` | backend | Render injects 10000; code reads it dynamically |
| `DATABASE_URL` | backend | PostgreSQL connection string |
| `FRONTEND_URL` | backend | CORS / Socket.IO origin allow-list |
| `SESSION_SECRET` | backend | HMAC key for session-token hashes |
| `NEXT_PUBLIC_BACKEND_URL` | frontend | Public backend URL (build-time) |
| `PG_POOL_MAX`, `NOPE_WINDOW_MS`, `RECONNECT_GRACE_MS`, `HOST_GRACE_MS`, `LOBBY_REMOVE_MS`, `ROOM_IDLE_UNLOAD_MS`, `DB_RETENTION_HOURS` | backend | optional tuning (see `.env.example`) |

---

## 3. Known free-tier limitations (please read)

* **Sleeping:** Render free web services spin down after ~15 min without traffic and take ~30–60 s to wake. The frontend shows
  "waking up the server" and keeps retrying; the Socket.IO client reconnects automatically and **re-authenticates with the saved
  session token**, restoring your seat, hand and turn. There is **no guarantee of 24/7 availability** and no uptime SLA.
* **Restarts / redeploys:** free instances restart at any time. Every room, player and in-progress game is persisted to PostgreSQL
  (debounced write-through) and recovered on boot. Actions in the last ~0.4 s before a crash may be lost.
* **Database retention:** Render's free Postgres is time-limited (about 30 days) and small (1 GB). Rooms are purged after
  `DB_RETENTION_HOURS` (72 h default). Game history lives in the same database, so it disappears if the instance does. Use Neon/Supabase
  free tiers or upgrade if you need permanence.
* **Single instance:** game timers and rooms live in the memory of ONE backend process (state is durable, sockets are not shared).
  To scale to several instances later, add the optional Redis adapter: `npm i @socket.io/redis-adapter redis`, then
  `io.adapter(createAdapter(pub, sub))` in `src/server.js` and enable sticky sessions. Redis is **not** needed or used today.
* **CPU/RAM:** 512 MB / shared CPU. The engine is lightweight (pure JSON state, no per-tick loops – one timer per active room).

---

## 4. Rules, editions & honest notes on mechanics

The card registry (`backend/src/game/cards.js`) is data-driven and every card has a real handler in `engine.js`
(an automated test plays **every** playable card). Descriptions are original text. Mechanics were cross-checked against the
public rule sheets of each edition; deliberate deviations:

| Topic | Implementation |
|---|---|
| **Original Edition** | Official 56-card composition (4 EK, 6 Defuse, 5 Nope, 4 Attack/Skip/Favor/Shuffle, 5 See the Future, 20 cats). Official setup: 1 Defuse + 7 cards each, `players−1` kittens, 2–3 players put only 2 spare Defuse in the deck. |
| **Core list vs. editions** | *Reverse, Draw from the Bottom, Alter the Future, Bury, Feral Cat* are **not** in the official 56-card Original deck. They ship with Imploding/Barking/Party content, so they appear when those toggles are on (**Party Pack** bundles them for convenience). |
| **Combos** | Pair (any 2 same-title cards, Feral = wild for cats) steals random; triple names a card; 5 different takes from the discard pile. Kittens / Streaking / Barking / Godcat cannot be combo cards. |
| **Attacks** | Stack exactly as official (victim of an attack who attacks gives next player *remaining + 2*; 4 then 3 example is tested). Defuse/Skip/Reverse/Armageddon end only **one** turn; Super Skip ends all. Targeted Attack = chosen player, play continues after them. Personal Attack = *you* take 3 turns. Attack of the Dead = 3 turns per dead player. |
| **Imploding Kitten** | First draw: reveal and re-insert **face-up**; face-up draw = instant elimination (no Defuse/Zombie/Streaking). Top card shown publicly when face-up on top. |
| **Streaking Kitten** | Hold one drawn kitten while you own the Streaking Kitten; if it leaves your hand the kitten explodes; a kitten stolen/given to you explodes you. Total kittens = players (adjusted with Imploding). |
| **Barking Kittens** | Twin pair: face-up wait → twin holder (or later player) must Defuse or explode (no re-insert); both discarded; cannot be Noped. Tower of Power crown: 6-card stash protects *all* theft. Potluck, Share the Future, I'll Take That implemented per rule sheet. |
| **Zombie Kittens** | Dead players keep hands, may play Nope / Clairvoyance / Feed the Dead. Zombie Kitten replaces explosion, revives one dead player and both kittens are secretly re-inserted. Dead players can win only if revived and surviving. |
| **Good vs. Evil** | Playmat Godcat/Devilcat never enter the deck. Armageddon duel (deal, keep-or-swap, Devilcat → Defuse/Zombie or die). Godcat = any allowed action (not Nope/Barking/Tower…) or a Defuse; returns to the mat. |
| **Not implemented** | The physical-only "blind"/"mark" mechanics (Curse of the Cat Butt, Mark, Catomic Bomb) are not in the requested card list and are omitted. |
| **15 players** | 6–15 players use **House Rules**: the card pool is multiplied by players/5, `players−1` kittens, ≥1 Defuse per player, hand size auto-reduced if the pool is too small, deck validated before start. **This is a custom balance, not an official ruleset.** |
| **NSFW** | Theme toggle (identical mechanics); host must confirm all players are adults. |
| **Recipes for Disaster** | Unlocks Recipe deck mode: Classic, Attack-focused, Defense-focused, See-the-Future, and the Custom recipe builder. Other deck modes: Automatic, Random Expansion Mix, Random custom deck, Custom deck. |

Cards in the registry can be inspected live at `GET /api/registry`.

---

## 5. Architecture & security

* **Server authoritative.** Clients only send intents (`play_card`, `draw_card`, `use_defuse`, `insert_explosion`, `choose_target`, `choose_card`, `nope_action`). The server re-validates ownership, turn, targets, pending prompts/Nope windows, quantities and combo shape; card data from the client is never trusted (only card *ids* which are looked up in the player's server-side hand).
* **Privacy.** `viewFor()` is the only way state leaves the engine: your hand, your private peeks, public counts. Deck order, other hands, and hidden kitten positions are never serialised. Each player receives their own `game_state_updated` over a private Socket.IO room.
* **Sessions.** 256-bit random token returned once; only an HMAC-SHA256 hash is stored. `reconnect_player` needs the token (timing-safe compare). Seats persist during disconnects; configurable grace → auto-play, host transfer.
* **Abuse protection.** Token-bucket per socket, per-IP limits on create/join/reconnect (anti brute-force of room codes), HTTP rate limiter, 20 KB socket payload cap, whitelisted action fields, sanitised nicknames/room names, room passwords hashed with scrypt, parameterised SQL only, strict CORS allow-list, security headers.
* **Consistency.** Joins run in a DB transaction with a row lock + capacity check; in-process joins reserve the seat synchronously so 25 simultaneous joins can never overfill a room. Duplicate actions are ignored via client `actionId`.
* **Durability.** Write-through debounced persistence of room/players/game (`games.engine_state` jsonb) + automatic recovery on boot and on demand. Graceful shutdown flushes state on `SIGTERM`.
* **Realtime events.** Client → server: `create_room, join_room, leave_room, player_ready, start_game, play_card, draw_card, use_defuse, insert_explosion, choose_target, choose_card, nope_action, reconnect_player` (+ `change_avatar, update_settings, kick_player, return_to_lobby`). Server → client: `room_created, room_updated, player_joined, player_left, game_started, game_state_updated, turn_changed, card_drawn, card_played, explosion_triggered, player_eliminated, defuse_used, player_won, game_ended, error_message` (+ private `future_seen`, `private_reveal`, `clairvoyance_reveal`, …).

### Database (`backend/src/database/migrations/001_init.sql`)
`rooms`, `players`, `games`, `game_players`, `game_history` exactly as specified (extra columns: `rooms.updated_at`, `games.engine_state`).

---

## 6. Feature checklist

- [x] Landing page with original logo + animated cat, Create / Join / How-to-play, responsive
- [x] Create room (name, 2–15 players, public/private, password, turn timer, editions, deck mode), 6-char code, host role
- [x] Join by code / invite link, nickname, avatar; errors: not found, full, started, bad password, nickname used; 16th player rejected
- [x] Lobby: code, copy invite, players, avatars, host badge, ready, capacity, settings, expansions, kick, avatar change, leave, ≥2 players to start
- [x] Card registry for Original, Party Pack, NSFW(theme), Imploding, Streaking, Barking, Zombie, Good vs Evil, Recipes; every card has a handler + test
- [x] Per-expansion ON/OFF toggles, locked at start, compatibility warnings/errors, deck summary
- [x] Automatic / Recipe / Random-mix / Random / Custom deck generation + validation; 2–15 players
- [x] Server-side shuffling, dealing, kitten insertion, never exposes the deck
- [x] Desktop table with seats around the oval; mobile strip + swipeable hand; timers; statuses; announcements; animations (boom, defuse, nope, confetti); WebAudio sound effects
- [x] Nope / counter-Nope, combos, Attack stacking, explosion/defuse/streaking/zombie/imploding flows, elimination, winner
- [x] Reconnection, grace periods, host transfer, restart recovery, rate limiting, action-id dedupe
- [x] Game history page + `game_history` table
- [x] Render blueprint, health endpoint, graceful shutdown, pooled Postgres, automated tests

---

## 7. All-in-one preview wrapper (sandbox only)

The repository root is a tiny Next.js app used by the build sandbox: its pages re-export `frontend/app/*`, and
`src/instrumentation.js` boots the **real** `backend/` inside the same process on a loopback port while
`next.config.mjs` proxies `/socket.io` and `/api/*` to it (so a single public port is enough). It is not used on Render –
there you deploy `frontend/` and `backend/` as two separate services as described above (set `EMBED_BACKEND=false`
if you ever deploy the root).

## Card artwork
All 43 card illustrations are original hand-coded SVGs in `frontend/public/cards/<expansion>/<card_id>.svg`,
generated by `tools/gen-card-art.py` (which also writes `frontend/lib/cardArt.js` with each card's flavor text and
expansion label). Edit the script and run `python3 tools/gen-card-art.py` to change or add art. No third-party artwork is used.
