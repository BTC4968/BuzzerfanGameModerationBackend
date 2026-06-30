# Changelog

All notable changes to this project will be documented in this file. See [commit-and-tag-version](https://github.com/absolute-version/commit-and-tag-version) for commit guidelines.

## [1.1.0](https://github.com/Buzzer-Team/buzzer-game-moderation-backend/compare/v1.0.0...v1.1.0) (2026-06-04)


### Added

* **games:** seed five more demo games ([be47c57](https://github.com/Buzzer-Team/buzzer-game-moderation-backend/commit/be47c57d758ea4303433e5a672d9f7cae4604e72))


### Fixed

* **seed:** use deterministic hardcoded ids for all seeded rows ([0f9fdd7](https://github.com/Buzzer-Team/buzzer-game-moderation-backend/commit/0f9fdd7c2305a0655d94fe306ff98d30c43e9407))

## [1.0.0] - 2026-06-02

### Added

- Authentication with JWT and bcrypt password hashing: register, login, and current-user endpoints.
- JSON configuration management (CRUD) with a modification request workflow and an audit history log.
- Admin approval gating for configuration availability changes.
- CORS support and root info endpoints.
- Football Game Mapper V2: games (arena streams), teams and lineups, mapped events with CSV export, and clip spans on the video timeline.
- Organisation Panel v1: organisation, squad members, athlete profiles with career history, staff, and arena links.
- Vercel serverless deployment with auto-seed of demo data on cold start.

### Changed

- Normalize all API timestamps to UTC ISO 8601 with a `Z` suffix.
- Resolve `requestedBy` and `reviewedBy` to user email in modification request responses.

### Fixed

- Return `409` when approving or rejecting a non-pending request.
- Enforce the `regular user` role and prevent role escalation through register.
- Replace ESM-only `uuid` with `crypto.randomUUID` for Vercel compatibility.
- Store SQLite under `/tmp` on Vercel's read-only filesystem.
- Correct CORS allowed-origins parsing and add the dev console origin.
- Point the demo game at an embeddable football video instead of a dead livestream recording.

[1.0.0]: https://github.com/Buzzer-Team/buzzer-game-moderation-backend/releases/tag/v1.0.0
