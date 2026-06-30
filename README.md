# Buzzer Game Moderation Backend

Backend API for the Buzzer Game Moderation Console. Provides authentication, JSON configuration management, modification request workflows, and audit history tracking.

## Author

**Rohit Pani** - Buzzer Team

## Tech Stack

- **Runtime:** Node.js + TypeScript (strict mode)
- **Framework:** Express
- **Database:** SQLite (via better-sqlite3), structured for easy migration to DynamoDB/Postgres
- **Auth:** JWT with bcrypt password hashing
- **Testing:** Vitest + Supertest

## Getting Started

### Prerequisites

- Node.js 24+
- npm

### Setup

```bash
npm install
cp .env.example .env
npm run seed
npm run dev
```

The server starts on `http://localhost:3000`.

### Test Accounts (after seeding)

| Email             | Password  | Role  |
|-------------------|-----------|-------|
| admin@buzzer.dev  | admin123  | admin |
| user@buzzer.dev   | user123   | user  |

## Scripts

| Command              | Description                    |
|----------------------|--------------------------------|
| `npm run dev`        | Start dev server with hot reload |
| `npm run build`      | Compile TypeScript to dist/    |
| `npm start`          | Run compiled server            |
| `npm test`           | Run integration tests          |
| `npm run test:watch` | Run tests in watch mode        |
| `npm run seed`       | Seed database with sample data |
| `npm run lint`       | Type-check without emitting    |
| `npm run release:dry`| Preview the next version bump and changelog |
| `npm run release`    | Bump version, update CHANGELOG, commit, and tag |

## API Endpoints

### Authentication

| Method | Endpoint            | Auth | Description          |
|--------|---------------------|------|----------------------|
| POST   | /api/auth/register  | No   | Create account       |
| POST   | /api/auth/login     | No   | Login, returns JWT   |
| GET    | /api/auth/me        | Yes  | Current user info    |

### Configurations

| Method | Endpoint                 | Auth  | Description           |
|--------|--------------------------|-------|-----------------------|
| GET    | /api/configurations      | Yes   | List all configs      |
| GET    | /api/configurations/:id  | Yes   | Get single config     |
| POST   | /api/configurations      | Admin | Create new config     |
| PUT    | /api/configurations/:id  | Admin | Update config         |
| DELETE | /api/configurations/:id  | Admin | Delete config         |

### Modification Requests

| Method | Endpoint                     | Auth  | Description              |
|--------|------------------------------|-------|--------------------------|
| GET    | /api/requests                | Yes   | List requests            |
| GET    | /api/requests/:id            | Yes   | Get single request       |
| POST   | /api/requests                | Yes   | Create modification request |
| PUT    | /api/requests/:id/approve    | Admin | Approve request          |
| PUT    | /api/requests/:id/reject     | Admin | Reject request with reason |

### History

| Method | Endpoint                 | Auth | Description                    |
|--------|--------------------------|------|--------------------------------|
| GET    | /api/history             | Yes  | List history (filter by configId) |
| GET    | /api/history/:configId   | Yes  | History for specific config    |

### Football Game Mapper V2

A separate feature area for tagging events against a recorded football match on the
YouTube timeline. It reuses the same auth, error shape, and SQLite store. There is no
approval gating here; events and clips go live the moment a mapper saves them.

Access control: any authenticated user is treated as a "mapper" (the repo has no
dedicated mapper role). Game **create** and **delete** are admin-only; reading, status
flips (`PATCH`), and all event/clip writes are open to any authenticated user.
`mappedByName` / `clippedByName` are resolved from the authenticated user record and are
never read from the request body.

#### Games (Arena Streams)

| Method | Endpoint                      | Auth  | Description                              |
|--------|-------------------------------|-------|------------------------------------------|
| GET    | /api/games                    | Yes   | Paginated list (search/status/sort/page) |
| POST   | /api/games                    | Admin | Create a game                            |
| GET    | /api/games/:id                | Yes   | Get a single game                        |
| PATCH  | /api/games/:id                | Yes   | Update a game (e.g. flip status)         |
| DELETE | /api/games/:id                | Admin | Delete a game                            |
| GET    | /api/games/:id/lineups        | Yes   | Both teams with their players            |

`GET /api/games` query params: `search` (title/competition/venue), `status`
(`in_queue`/`in_progress`/`done`), `sort` (default `scheduledAt:desc`; sortable fields:
`scheduledAt`, `title`, `status`, `createdAt`), `page` (default 1), `pageSize` (default
20, max 100). Response is a paginated envelope:

```json
{
  "data": [ /* GameResponse */ ],
  "page": 1,
  "pageSize": 20,
  "total": 1,
  "totalPages": 1
}
```

GameResponse:

```json
{
  "id": "uuid",
  "title": "FC Palm City vs Riverside Rovers",
  "slug": "fc-palm-city-vs-riverside-rovers",
  "homeTeamId": "uuid",
  "awayTeamId": "uuid",
  "competition": "Premier Invitational",
  "venueName": "Palm City Arena",
  "venueLocation": "Palm City",
  "scheduledAt": "2026-05-30T18:30:00.000Z",
  "status": "in_progress",
  "coverImageUrl": null,
  "videoUrl": "https://www.youtube.com/watch?v=...",
  "durationSec": 6000,
  "eventCount": 4,
  "clipCount": 2,
  "createdAt": "2026-06-01T10:00:00.000Z",
  "updatedAt": "2026-06-01T10:00:00.000Z"
}
```

`GET /api/games/:id/lineups` returns `{ "home": TeamWithPlayers, "away": TeamWithPlayers }`:

```json
{
  "home": {
    "id": "uuid", "name": "FC Palm City", "shortName": "Palm City",
    "code": "PLM", "crestUrl": null, "primaryColor": "#0a7d4b", "accentColor": "#ffffff",
    "players": [
      { "id": "uuid", "teamId": "uuid", "squadNumber": 17, "displayName": "Kevin De Bruyne", "position": "Attacking Midfield" }
    ]
  },
  "away": { "...": "same shape" }
}
```

#### Events (Activity Log)

| Method | Endpoint                       | Auth | Description                            |
|--------|--------------------------------|------|----------------------------------------|
| GET    | /api/games/:id/events          | Yes  | Filterable list (denormalized fields)  |
| POST   | /api/games/:id/events          | Yes  | Create an event                        |
| GET    | /api/games/:id/events/export   | Yes  | CSV export (respects list filters)     |
| PATCH  | /api/events/:eventId           | Yes  | Update an event                        |
| DELETE | /api/events/:eventId           | Yes  | Delete an event                        |

`GET /api/games/:id/events` filters (all optional): `teamId`, `playerId`, `action`,
`outcome`, `half`, `intensity`; `sort` (default `videoTimestampSec:asc`; also
`createdAt`). EventResponse:

```json
{
  "id": "uuid",
  "gameId": "uuid",
  "videoTimestampSec": 1935,
  "half": "first",
  "teamId": "uuid",
  "teamName": "FC Palm City",
  "teamCode": "PLM",
  "playerId": "uuid",
  "playerDisplayName": "Erling Haaland",
  "playerSquadNumber": 9,
  "action": "shot",
  "outcome": "on_target",
  "intensity": "high",
  "zone": "D7",
  "mappedByUserId": "uuid",
  "mappedByName": "Admin User",
  "createdAt": "2026-06-01T10:00:00.000Z",
  "updatedAt": "2026-06-01T10:00:00.000Z"
}
```

`POST /api/games/:id/events` body (server sets `mappedBy*` from auth):

```json
{
  "videoTimestampSec": 1935,
  "half": "first",
  "teamId": "uuid",
  "playerId": "uuid",
  "action": "shot",
  "outcome": "on_target",
  "intensity": "high",
  "zone": "D7"
}
```

Enums: `half` ∈ `first|second|extra_first|extra_second`; `action` ∈
`pass|shot|cross|dribble|tackle|interception|clearance|foul|other`; `outcome` ∈
`complete|incomplete|on_target|off_target|won|lost`; `intensity` ∈ `low|medium|high`;
`zone` matches `^[A-E][1-8]$` (5 columns A-E x 8 rows 1-8 = 40 pitch cells). Unknown
enums, a bad zone, a `teamId` not in the game, or a `playerId` not on that team all
return `400`.

`GET /api/games/:id/events/export` returns `text/csv` as an attachment with columns:
`Time (mm:ss), Half, Team, Player, Action, Outcome, Intensity, Zone, Mapped By, Created At`.
It honors the same query filters as the list endpoint.

#### Clips

A clip is metadata only: a `startSec`/`endSec` span on the YouTube timeline plus a title
and comment. No video files, URLs, or thumbnails are stored; the frontend replays the
span by seeking the embedded player.

| Method | Endpoint                    | Auth | Description           |
|--------|-----------------------------|------|------------------------|
| GET    | /api/games/:id/clips        | Yes  | List clips for a game  |
| POST   | /api/games/:id/clips        | Yes  | Create a clip          |
| PATCH  | /api/clips/:clipId          | Yes  | Update a clip          |
| DELETE | /api/clips/:clipId          | Yes  | Delete a clip          |

ClipResponse:

```json
{
  "id": "uuid",
  "gameId": "uuid",
  "startSec": 1925,
  "endSec": 1965,
  "title": "Haaland chance",
  "comment": "On target, big save by the keeper.",
  "eventId": "uuid-or-null",
  "clippedByUserId": "uuid",
  "clippedByName": "Admin User",
  "createdAt": "2026-06-01T10:00:00.000Z",
  "updatedAt": "2026-06-01T10:00:00.000Z"
}
```

`POST` body: `{ startSec, endSec, title, comment?, eventId? }`. `endSec` must be greater
than `startSec`, and (when the game's `durationSec` is set) the span must fit within it,
else `400`. A supplied `eventId` must reference an event in the same game.

### Organisation Panel (v1)

A per-club admin console. v1 is single-organisation. All routes require auth; create,
update and delete are admin-only. The Game Mapper per-game `Player` and this
`AthleteProfile` (tied 1:1 to a `User`) are intentionally separate concepts for v1.

| Method | Endpoint                              | Auth  | Description                                  |
|--------|---------------------------------------|-------|----------------------------------------------|
| GET    | /api/organisation                     | Yes   | The single seeded organisation               |
| GET    | /api/organisations/:id/squad          | Yes   | Squad members (denormalized athlete fields)  |
| POST   | /api/organisations/:id/squad          | Admin | Add a squad member                           |
| PATCH  | /api/squad/:squadMemberId             | Admin | Update a squad member                        |
| DELETE | /api/squad/:squadMemberId             | Admin | Remove a squad member                        |
| GET    | /api/athletes/:userId                 | Yes   | Full athlete profile + career history        |
| PATCH  | /api/athletes/:userId                 | Admin | Update an athlete profile                    |
| GET    | /api/organisations/:id/staff          | Yes   | Flat staff list (frontend groups by category)|
| POST   | /api/organisations/:id/staff          | Admin | Add a staff member                           |
| PATCH  | /api/staff/:staffId                   | Admin | Update a staff member                        |
| DELETE | /api/staff/:staffId                   | Admin | Remove a staff member                        |
| GET    | /api/organisations/:id/arenas         | Yes   | The org's games, via the games serializer    |

**Arenas** are not a new entity: the existing `games` table gains a nullable
`organisationId` FK, and the arena list is simply the org's games. Arena details reuse the
existing single-game read and `GET /api/games/:id/events`.

OrganisationResponse:

```json
{
  "id": "uuid",
  "name": "FC Palm City",
  "type": "Football Club",
  "crestUrl": null,
  "country": "England",
  "createdAt": "2026-06-01T10:00:00.000Z",
  "updatedAt": "2026-06-01T10:00:00.000Z"
}
```

SquadMemberResponse (`displayName`, `photoUrl`, `age` are denormalized from the linked
user and athlete profile; `age` is computed from `birthDate`, null when no profile):

```json
{
  "id": "uuid",
  "organisationId": "uuid",
  "userId": "uuid",
  "position": "Striker",
  "agreementEnd": "2027-06-30",
  "displayName": "Elijah Stone",
  "photoUrl": null,
  "age": 30,
  "createdAt": "2026-06-01T10:00:00.000Z",
  "updatedAt": "2026-06-01T10:00:00.000Z"
}
```

`POST` squad body: `{ userId, position, agreementEnd? }` (`userId` must reference an
existing user). `PATCH` squad body: `{ position?, agreementEnd? }`. The squad list is
sortable via `?sort=` by `name`, `position`, `age`, or `agreementEnd` (default `name:asc`,
direction `:asc`/`:desc`).

AthleteProfileResponse (`participations` is always `[]` in v1):

```json
{
  "id": "uuid",
  "userId": "uuid",
  "displayName": "Elijah Stone",
  "email": "elijah.stone@palmcity.dev",
  "photoUrl": null,
  "birthDate": "1995-09-30",
  "age": 30,
  "nationality": "Mauritius",
  "position": "Striker",
  "heightCm": 195,
  "weightKg": 95,
  "gameIq": "Proficient",
  "health": "Fit",
  "experienceYears": 6,
  "caps": 137,
  "isProfessional": true,
  "isVerified": true,
  "awards": ["Golden Boot 2024", "Player of the Season 2023"],
  "careerHistory": [
    {
      "id": "uuid",
      "role": "Striker",
      "clubName": "FC Palm City",
      "clubCrestUrl": null,
      "startDate": "2022-07-01",
      "endDate": null,
      "isCurrent": true
    }
  ],
  "participations": [],
  "createdAt": "2026-06-01T10:00:00.000Z",
  "updatedAt": "2026-06-01T10:00:00.000Z"
}
```

`PATCH` athlete body: any of `photoUrl`, `birthDate`, `nationality`, `position`,
`heightCm`, `weightKg`, `gameIq`, `health`, `experienceYears`, `caps`, `isProfessional`,
`isVerified`, `awards` (string array). Career history is seeded in v1 (no edit endpoint).

StaffResponse (`category` is one of `club_president`, `executive_management`,
`operations_administration`; unknown values are rejected with `400`):

```json
{
  "id": "uuid",
  "organisationId": "uuid",
  "name": "Marcus Bellweather",
  "roleTitle": "Club President",
  "category": "club_president",
  "nationality": "England",
  "photoUrl": null,
  "createdAt": "2026-06-01T10:00:00.000Z",
  "updatedAt": "2026-06-01T10:00:00.000Z"
}
```

`POST` staff body: `{ name, roleTitle, category, nationality?, photoUrl? }`.
`PATCH` staff body: any of those fields.

### Match Scheduling (Smart Resource Allocator)

A stateless time-slot mapper for the weekly schedule grid (X-axis time slots, Y-axis
venues/arenas). It takes the matches to place, the available venues (from Arena Set) and
referee availability **in the request body**, and returns conflict-free slots. Nothing is
persisted — the frontend writes accepted slots back through the Game Mapper. There is no
table and no migration; the same constraint logic powers both the solver and the validator
so the UI and backend can never disagree.

Access control: all routes require auth. The solver (`/suggest`) is admin-only; reading the
rule contract (`/rules`) and validating a proposed drop (`/validate`) are open to any
authenticated user.

| Method | Endpoint                  | Auth  | Description                                       |
|--------|---------------------------|-------|---------------------------------------------------|
| GET    | /api/scheduling/rules     | Yes   | The validation contract (rules as data)           |
| POST   | /api/scheduling/validate  | Yes   | Authoritative re-check of proposed assignments    |
| POST   | /api/scheduling/suggest   | Admin | Auto-schedule matches into conflict-free slots     |

The three hard constraints, enforced server-side and exposed via `/rules`:

- **`team-one-per-day`** — a team cannot play two matches on the same calendar day (UTC).
- **`referee-no-overlap`** — a referee cannot officiate two matches whose times overlap.
- **`venue-buffer`** — consecutive matches at one venue need a 30-minute buffer (cleanup/prep).

**Frontend flow (drag-and-drop grid):** fetch `GET /api/scheduling/rules` **once** on load and
run the three predicates locally (the `kind` field tells you which check: `same-day-exclusion`,
`time-overlap`, `min-gap`) to block a conflicting drop instantly, before any backend call. Use
`POST /api/scheduling/validate` as the authoritative confirmation on drop/save, and
`POST /api/scheduling/suggest` to auto-fill the whole grid. Times are ISO 8601 UTC; the
one-per-day rule compares UTC calendar days, so convert before comparing day boundaries if the
grid renders local time.

`POST /api/scheduling/suggest` body (`config` is optional; defaults shown):

```json
{
  "matches": [{ "id": "m1", "homeTeamId": "uuid", "awayTeamId": "uuid" }],
  "venues": [
    { "id": "v1", "name": "Main Arena", "availability": [{ "start": "2026-07-01T09:00:00.000Z", "end": "2026-07-01T18:00:00.000Z" }] }
  ],
  "referees": [
    { "id": "r1", "name": "A. Taylor", "availability": [{ "start": "2026-07-01T09:00:00.000Z", "end": "2026-07-01T18:00:00.000Z" }] }
  ],
  "config": { "matchDurationMin": 90, "venueBufferMin": 30, "slotIntervalMin": 15 }
}
```

Response — placed `assignments` plus any `unscheduled` matches with human-readable reasons:

```json
{
  "assignments": [
    {
      "matchId": "m1",
      "venueId": "v1", "venueName": "Main Arena",
      "refereeId": "r1", "refereeName": "A. Taylor",
      "start": "2026-07-01T09:00:00.000Z",
      "end": "2026-07-01T10:30:00.000Z"
    }
  ],
  "unscheduled": [
    { "matchId": "m2", "reasons": ["Every open slot falls on a day a team is already playing."] }
  ],
  "config": { "matchDurationMin": 90, "venueBufferMin": 30, "slotIntervalMin": 15 }
}
```

`GET /api/scheduling/rules` returns the contract (each rule also carries a `description`):

```json
{
  "defaults": { "matchDurationMin": 90, "venueBufferMin": 30, "slotIntervalMin": 15 },
  "rules": [
    { "id": "team-one-per-day",   "scope": "team",    "kind": "same-day-exclusion" },
    { "id": "referee-no-overlap", "scope": "referee", "kind": "time-overlap" },
    { "id": "venue-buffer",       "scope": "venue",   "kind": "min-gap", "gapMinutes": 30 }
  ]
}
```

**Replicating the predicates client-side** (so the local check matches the server exactly). Each
rule compares a candidate slot `a` against every already-placed slot `b`; times are epoch ms:

- **`team-one-per-day`** (`same-day-exclusion`) — fires when the slots share *any* team **and**
  start on the same UTC calendar day:
  `sharesTeam(a, b) && a.start.toISOString().slice(0, 10) === b.start.toISOString().slice(0, 10)`,
  where `sharesTeam` is true if either of `a`'s team ids equals either of `b`'s.
- **`referee-no-overlap`** (`time-overlap`) — fires when same `refereeId` **and** the half-open
  ranges overlap: `a.refereeId === b.refereeId && a.start < b.end && b.start < a.end`.
- **`venue-buffer`** (`min-gap`) — fires when same `venueId` **and** the gap is under
  `gapMinutes`: `a.venueId === b.venueId && Math.max(b.start - a.end, a.start - b.end) < gapMinutes * 60000`.
  Note the gap is negative when the two ranges overlap, so two overlapping matches at one venue
  also violate the buffer.

A pair can break more than one rule at once (e.g. same referee *and* same venue too close), so a
single drop may surface multiple violations.

`POST /api/scheduling/validate` body is a set of proposed assignments (include the dragged slot
in the set). It checks every pair and returns the conflicts:

```json
{
  "assignments": [
    { "matchId": "m1", "homeTeamId": "A", "awayTeamId": "B", "venueId": "v1", "refereeId": "r1", "start": "2026-07-01T09:00:00.000Z", "end": "2026-07-01T10:30:00.000Z" },
    { "matchId": "m2", "homeTeamId": "C", "awayTeamId": "D", "venueId": "v2", "refereeId": "r1", "start": "2026-07-01T10:00:00.000Z", "end": "2026-07-01T11:30:00.000Z" }
  ]
}
```

```json
{
  "valid": false,
  "violations": [
    { "ruleId": "referee-no-overlap", "scope": "referee", "message": "The referee is already officiating an overlapping match.", "matchId": "m2", "conflictsWith": "m1" }
  ]
}
```

All routes require the `Authorization: Bearer <jwt>` header (the JWT from `/api/auth/login`).
Errors use the standard shape `{ "message": string, "error": string }`:

- `400` — malformed input: empty `matches`/`venues`/`referees`, a window whose `end` is not
  after `start`, an out-of-range `config` value (`matchDurationMin`/`slotIntervalMin` must be
  positive, `venueBufferMin` non-negative), or a missing id (the `message` names the field).
- `401` — missing or invalid token.
- `403` — a non-admin calling `POST /api/scheduling/suggest`.

### Video Games (HTML5 Game Bundles)

Upload, list, play, and delete self-contained HTML5 game bundles. A `.zip` with a root
`index.html` is validated, extracted, and stored per game — in Vercel Blob in prod, on the
local filesystem under `STORAGE_DIR` in dev/test — and served at a public, playable URL.
Upload is **synchronous**: the response returns once extraction and storage finish, so there
is no job/polling layer. All routes require auth.

| Method | Endpoint                       | Auth | Description                                  |
|--------|--------------------------------|------|----------------------------------------------|
| POST   | /api/video-games               | Yes  | Upload a `.zip` bundle (multipart `file`)    |
| GET    | /api/video-games               | Yes  | Paginated list (`page`/`pageSize`)           |
| GET    | /api/video-games/:id           | Yes  | Get a single game                            |
| GET    | /api/video-games/:id/original  | Yes  | Download the original uploaded `.zip`        |
| DELETE | /api/video-games/:id           | Yes  | Delete the game and purge its stored files   |

`POST /api/video-games` is `multipart/form-data` with the bundle in the `file` field and an
optional `title` field (defaults to the zip's base file name). The archive must contain an
`index.html` at its root; a single wrapping top-level folder is stripped automatically.
Returns `201` with a `VideoGameSummary`:

```json
{
  "gameId": "uuid",
  "title": "Brain Test",
  "playableUrl": "http://localhost:3000/games/uuid/index.html",
  "status": "ready",
  "fileCount": 3,
  "sizeBytes": 20480,
  "createdAt": "2026-06-01T10:00:00.000Z"
}
```

**Upload validation** (all rejected with `400`): not a `.zip`, no root `index.html`, a
compressed size over `MAX_UPLOAD_BYTES` (50MB), more than `MAX_EXTRACTED_FILES` (2000)
entries, any single file over `MAX_EXTRACTED_FILE_BYTES` (50MB), or an uncompressed total
over `MAX_EXTRACTED_BYTES` (250MB). The count, per-file, and total-size caps are checked from
the zip's central directory **before** decompressing, so a zip bomb (tiny archive, huge
contents) is rejected without being expanded. Zip-slip entries (paths containing `..` or
resolving outside the game directory) are skipped/rejected.

`GET /api/video-games` returns the standard paginated envelope (newest first); `page`
defaults to 1, `pageSize` to 20 (max 100):

```json
{
  "data": [ /* VideoGameSummary */ ],
  "page": 1,
  "pageSize": 20,
  "total": 1,
  "totalPages": 1
}
```

The extracted bundle is served per game so its relative asset paths, ES modules, WASM, and
service worker all keep working, and each game lives under its own `games/<id>/` base path so
service-worker scopes never collide. Content-types are set from the file extension on both
paths — `express.static` (via `mime-types`) in dev, and an explicit `contentType` on each Blob
upload in prod — so `.wasm` serves as `application/wasm` and JS modules as `text/javascript`
(a wrong type would break WASM streaming / module loading).

`GET /api/video-games/:id/original` returns the **original uploaded `.zip`**, which is retained
after extraction (stored in Blob in prod, under `STORAGE_DIR/originals/` in dev — outside the
publicly-served `games/` tree, so it is only reachable through this authenticated route). In
prod it `302`-redirects to the Blob URL; in dev it streams the file as an attachment. Returns
`404` if the game is unknown or predates original retention.

`DELETE /api/video-games/:id` removes the database row **and** purges both the extracted bundle
and the retained original from storage (the Blob prefix + original blob in prod, the recursive
game directory + original `.zip` locally), returning `204`. Files are purged before the row is
removed, so a storage failure leaves the game intact and retryable rather than orphaning a row
that points at deleted files. Returns `404` for an unknown id.

## Project Structure

```
src/
  app.ts                          # Express app setup
  server.ts                       # Entry point
  config/
    env.ts                        # Environment configuration
    database.ts                   # SQLite connection + migrations
  middleware/
    auth.middleware.ts             # JWT verification
    role.middleware.ts             # Role-based access control
    error.middleware.ts            # Global error handler
  modules/
    auth/                         # Authentication module
    configurations/               # JSON configuration CRUD
    requests/                     # Modification request workflow
    history/                      # Audit log tracking
    teams/                        # Football teams + players (lineups)
    games/                        # Football games (Arena Streams) + seed
    events/                       # Mapped events + CSV export
    clips/                        # Video clip spans
    organisations/                # Organisation panel: club, arenas, seed
    athletes/                     # Athlete profiles + career history
    squad/                        # Squad members (org <-> athlete users)
    staff/                        # Club staff (3 categories)
    scheduling/                   # Smart Resource Allocator (stateless, no DB)
    video-games/                  # HTML5 game bundle upload/serve (Blob/filesystem)
  common/
    types.ts                      # Shared TypeScript types
    errors.ts                     # Custom error classes
    validation.ts                 # Shared input guards (enums, ints)
    datetime.ts                   # UTC ISO 8601 timestamp serialization
tests/
  integration/                    # Integration tests
seed/
  seed.ts                         # Database seeding script
```

## Configuration Schema

Each configuration entry maps backend fields to frontend-friendly names:

| Backend Field | Frontend Field  | Description                        |
|---------------|-----------------|------------------------------------|
| `type`        | `key`           | Immutable identifier/category      |
| `value`       | `configuration` | The JSON configuration content     |
| `note`        | `description`   | Optional description               |
| `synced`      | `synced`        | Production sync status (resets on update) |

## Request Workflow

1. User creates a modification request with proposed changes
2. Request is stored with `pending` status, capturing current and proposed values
3. Admin reviews and either approves (applies changes) or rejects (with reason)
4. All actions are recorded in the history log

## Environment Variables

| Variable              | Default                                          | Description                          |
|-----------------------|--------------------------------------------------|--------------------------------------|
| PORT                  | 3000                                             | Server port                          |
| JWT_SECRET            | (required)                                       | JWT signing secret                   |
| DB_PATH               | ./data/dev.sqlite                                | SQLite file path                     |
| NODE_ENV              | development                                      | Environment                          |
| CORS_ALLOWED_ORIGINS  | http://localhost:4200,http://localhost:3000       | Comma-separated allowed CORS origins |
| STORAGE_DIR           | ./storage                                        | Local dir for uploaded game bundles (dev/test) |
| PUBLIC_BASE_URL       | http://localhost:3000                            | Base URL used to build playable game links (filesystem mode) |
| MAX_UPLOAD_BYTES      | 52428800 (50MB)                                  | Max compressed size of an uploaded `.zip` |
| MAX_EXTRACTED_FILES   | 2000                                             | Max file count in an extracted game bundle |
| MAX_EXTRACTED_FILE_BYTES | 52428800 (50MB)                               | Max uncompressed size of any single file in a bundle |
| MAX_EXTRACTED_BYTES   | 262144000 (250MB)                                | Max total uncompressed size of a bundle (zip-bomb guard) |
| BLOB_READ_WRITE_TOKEN | (unset)                                          | Vercel Blob token; when set, bundles are stored in Blob instead of the filesystem |

## Releases

Versioning follows [Semantic Versioning](https://semver.org/) and the changelog follows
[Keep a Changelog](https://keepachangelog.com/). Releases are driven from the conventional
commit history by [commit-and-tag-version](https://github.com/absolute-version/commit-and-tag-version),
run through `npx` with a pinned version so it never touches `package-lock.json`.

### Bump rules

The next version is inferred from the commits since the last tag:

- a `fix:` commit produces a **patch** (1.0.0 to 1.0.1)
- a `feat:` commit produces a **minor** (1.0.0 to 1.1.0)
- a commit with a `BREAKING CHANGE:` footer produces a **major** (1.0.0 to 2.0.0)

`feat` lands under Added, `fix` under Fixed, and `perf`/`refactor`/`revert` under Changed.
`docs`, `style`, `test`, `build`, `ci`, and `chore` are kept out of the changelog.

### Cutting a release

```bash
npm run release:dry   # preview the bump and changelog, writes nothing
npm run release       # bump package.json, regenerate CHANGELOG.md, commit, and create the tag
git push --follow-tags
```

Then deploy manually (see below). There is no auto-deploy on tag or merge.

> The first release after this was set up needs the baseline tag so future releases diff
> from it: `git tag v1.0.0 && git push origin v1.0.0`.

## Vercel Deployment

The backend is configured to run on Vercel as a serverless function using `@vercel/node`.

### How it works

- `vercel.json` defines a single build from `api/index.ts` and rewrites all routes to it
- Express handles its own routing inside the serverless function
- On every cold start, the app runs migrations and auto-seeds the SQLite database with demo data if the `users` table is empty
- SQLite data is ephemeral on Vercel (resets on cold start); this is acceptable for the current demo window

### Required env vars in Vercel dashboard

Set these in your Vercel project settings under Environment Variables:

- `JWT_SECRET` - a strong random string for production
- `NODE_ENV` - set to `production`
- `CORS_ALLOWED_ORIGINS` - your frontend URL(s), comma-separated

### Deploy command

```bash
vercel deploy --prod
```

> **Note:** Do not run the deploy command without confirming with the team first.

### TODO

- [ ] Swap SQLite for Turso (LibSQL) or Neon Postgres so data persists across cold starts (planned for the next sprint)
