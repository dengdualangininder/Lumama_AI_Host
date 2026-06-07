# State And Route Contract

This contract freezes the implementation target for the event-day build.

## Hosting And State Strategy

Primary MVP strategy:

```text
local Next.js server
-> reachable through LAN IP or secure tunnel
-> in-memory store
-> one Node process owns all room state
```

Why:

- fastest path for one-day demo
- QR phone and stage share one process
- avoids Supabase setup risk before core loop works

Fallback:

- if a public deploy is required, move state to Supabase before deploy
- public deploy must add admin token/rate limiting for cost-bearing routes

Related contracts:

- `security-constants-contract.md`
- `live-phone-network-contract.md`
- `stage-projector-contract.md`

## LAN / Tunnel Default

Use LAN first:

```bash
npm run dev -- --hostname 0.0.0.0
ipconfig getifaddr en0
```

Set `NEXT_PUBLIC_APP_URL` to:

```text
http://<LAN_IP>:3000
```

If venue Wi-Fi blocks peer access, use a secure tunnel only after Sean confirms the exposure. Treat the tunnel as public and cost-bearing:

- admin and OpenAI routes require `hostSecret`
- player routes require `playerSecret`
- rate limits remain enabled
- no auto OpenAI loops
- no public deploy without Sean approval
- tunnel/public demo uses production mode only: `next build && next start`

## Canonical API Routes

| Route | Method | Purpose |
|---|---|---|
| `/api/rooms/create` | POST | cheap room creation: room ID/code, `hostSecret`, `roomEpoch`, fallback config; no OpenAI call |
| `/api/rooms/[roomId]/state?view=stage` | GET | public redacted stage projection |
| `/api/rooms/[roomId]/state?view=player` | GET | player projection; requires `playerSecret` |
| `/api/rooms/[roomId]/state?view=host` | GET | host controls/debug projection; requires `hostSecret` |
| `/api/players/join` | POST | join room and generate role |
| `/api/rounds/start` | POST | start next round |
| `/api/submissions/create` | POST | create text/image submission |
| `/api/submissions/score` | POST | score exactly one submission |
| `/api/admin/score-pending` | POST | demo control for pending bot/live submissions |
| `/api/admin/finish-boss` | POST | demo control to complete boss safely |
| `/api/admin/reset` | POST | reset demo room |
| `/api/realtime/session` | POST | mint Realtime ephemeral token |
| `/api/visuals/generate` | POST | generate `gpt-image-2` boss/victory asset |

Avoid alternate names such as `/api/room/*` or `/api/victory-card` unless this contract is updated.

## Round Lifecycle Invariants

`startRound(roomId, roundKey)` must validate:

- room exists
- room status is not `completed`
- requested round belongs to room
- requested round is the next valid round or explicitly allowed host override
- only one round can be active
- previous active round is marked completed
- room `currentRoundId` points to the requested round

`createSubmission` must validate:

- room exists and is not completed
- player belongs to room
- request includes valid `playerSecret` issued at join
- round belongs to room
- round is active
- submission type matches round input type
- text length and image payload limits pass

## Host And Player Secrets

The MVP does not need full auth, but it must not rely on public IDs alone.

- `createRoom` returns `roomId`, room code, `hostSecret`, and `roomEpoch` to the host browser.
- `createRoom` is cheap and does not call OpenAI; host-authenticated follow-up routes perform AI config/visual work.
- `joinPlayer` returns `playerId` and server-generated `playerSecret` to that player browser.
- `playerId` may be stored in localStorage, but it is not authentication by itself.
- Player mutation routes validate `roomId + playerId + playerSecret`.
- Host/admin/OpenAI-triggering routes validate `roomId + hostSecret`.
- Stage projection never exposes `playerSecret`, `hostSecret`, raw image payloads, OpenAI request details, or ephemeral Realtime client secrets.
- Client storage key is scoped as `vibestage:<roomId>:player`.
- Resume validates `roomId + roomEpoch + playerId + playerSecret`; invalid resume clears storage and shows join/rejoin.

## Host Secret Transport

`hostSecret` is scoped to the host browser:

```text
sessionStorage key: vibestage:<roomId>:host
```

Rules:

- never put `hostSecret` in URL query, URL hash, QR code, player direct URL, localStorage, DOM text, screenshots, console logs, public state, or stage feed
- host/admin/OpenAI-triggering calls send it only in request body or authorization-style header
- `/stage/[roomId]` remains public redacted unless host controls are unlocked from the same browser session
- QR/direct URL is player-only
- if host session is lost, create a new room or use a local non-public recovery path

## State Projection Contract

Do not return the raw in-memory room object to every client.

| View | Allowed Fields | Forbidden Fields |
|---|---|---|
| `stage` | room code, boss, HP, current public round, leaderboard, redacted feed, public visual status | player secrets, host secret, raw prompts, raw OpenAI responses, image data URLs, ephemeral tokens |
| `player` | that player's role, own submission status, current round input state, generic room status | other players' private data, host controls, raw tool args, tokens |
| `host` | host controls, redacted debug proof, room state needed for demo ops | API keys, ephemeral client secret except direct session response, raw headers, stack traces |

Every projection includes:

- `roomEpoch`
- monotonic `stateVersion`
- event sequence IDs for feed rows

Clients ignore responses older than the latest seen `stateVersion`.

## Atomic Scoring Contract

All score application goes through one mutation:

```text
applyScore(submissionId, source)
```

It must:

1. load submission, player, round, room
2. reject if submission already scored
3. acquire a per-submission scoring lock or reserve status `scoring`
4. reject or return existing result if another request already owns the lock
5. reject wrong-room/wrong-round/inactive-round state
6. call AI/fallback scoring outside the critical mutation section while the submission is reserved
7. re-enter the critical section and re-check submission status/idempotency token
8. re-load room and verify same `roomEpoch`
9. if room is completed, return `already_completed` without applying damage or writing another defeat event
10. clamp score and boss HP delta
11. apply update under a room-level final-apply guard or `room.stateVersion` compare-and-swap
12. mark submission scored
13. insert exactly one score record
14. update player score
15. update boss HP with minimum 0
16. increment `stateVersion`
17. write `score_attack` tool event with event sequence ID
18. if HP reaches 0, mark room completed and write exactly one `boss_defeated` event immediately

Victory card generation happens after room completion. It must not block HP/status update.

## Idempotency Rule

Duplicate scoring requests for the same submission return the existing score, `scoring_in_progress`, or a safe `already_scored` result. They must not start a second AI scoring call or apply damage twice.

For the in-memory MVP, keep a process-local `scoringLocks: Set<submissionId>` or equivalent lock map. Always release the lock on success or failure. If the AI call times out or fails, commit the deterministic fallback score once, then release.

In Supabase/Postgres, add a unique constraint on `scores.submission_id` when persistence is introduced.

Two different submissions can score concurrently, so per-submission locks are not enough. Final HP/victory mutation also needs a room-level guard:

- re-check `room.status` after AI returns
- use room-level lock or `stateVersion` compare-and-swap for final apply
- emit exactly one `boss_defeated`
- return `already_completed` for late score callbacks after victory
- compare `roomEpoch` before writing state; stale callbacks no-op after reset

## Cost-Bearing Route Guards

Every route that can call OpenAI or mutate demo-critical state must have:

- actor validation: `hostSecret`, `playerSecret`, or server-owned agent call
- rate cap per room/player/IP
- idempotency key or lock where mutation can be retried
- timeout and deterministic fallback for OpenAI calls
- redacted logging only

This applies to:

- game config/role/scoring routes
- `/api/submissions/score`
- `/api/visuals/generate`
- `/api/realtime/session`
- admin demo controls

## Bot-Only Demo Path

The demo must work with zero live players:

1. reset creates room
2. seed 3 bot players
3. seed one text attack and one sketch attack placeholder
4. host starts round 1
5. host clicks Score Pending
6. host starts round 2
7. host clicks Score Pending
8. host clicks Finish Boss if HP remains above 0
9. victory screen appears
10. reset clears state and creates a fresh code

## Reset Invariants

Reset must:

- always create a new room ID/code, `hostSecret`, and `roomEpoch`
- restore HP
- clear current round
- clear submissions/scores/events unless intentionally seeding bots
- handle old `localStorage` player IDs gracefully
- leave no stale stage/player state that can corrupt the next demo
- invalidate all old `playerSecret`s and old host controls
- clear `scoringLocks`, visual locks, Realtime session attempts, and pending async job handles
- make in-flight score/visual callbacks compare `roomEpoch` and no-op if stale
