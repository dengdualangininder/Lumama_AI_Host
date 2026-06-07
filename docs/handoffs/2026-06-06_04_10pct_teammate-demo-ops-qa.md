# Handoff 04 - 10% - Teammate C - Bot-Only Demo Ops + QA Harness

Created: 2026-06-06 13:29:28 CST
Recipient: Teammate C
Loading: 10%
Priority: P0 for final rehearsal confidence
Expected zip name: `vibestage-handoff-04-demo-ops-qa.zip`

## Current Base Snapshot

Do not start from GitHub `origin/main` alone. It is stale. Start from Sean's Phase 6 project snapshot:

```text
/Users/sean/Documents/AI-Agents/mavs-agent/work/2026-06-06-vibestage-hackathon/project
```

This handoff must be implementable without OpenAI API key. It focuses on deterministic demo fallback, bot-only rehearsal, reset invariants, and QA scripts.

## Objective

Make the app demo-completable when no real participants join:

```text
host creates room -> seed bots -> start text round -> seed text attack -> score -> start sketch round -> seed sketch attack -> score or fallback -> finish/victory -> reset -> fresh room
```

This package should not own OpenAI API features. It provides deterministic fallback operations and smoke scripts.

## Non-Negotiable Boundaries

- Do not use or request Sean's OpenAI API key.
- Do not implement real canvas drawing or OpenAI vision; that is Handoff 01.
- Do not implement Realtime WebRTC; that is Handoff 02.
- Do not implement `gpt-image-2` approval/publish; that is Handoff 03.
- Do not redesign stage/player UI. Add only compact host controls and status labels needed for demo ops.
- All bot/demo routes must require host auth.
- Bot routes must be rate-limited.
- Bot routes must not expose host secret, player secret, raw image data, or stack traces.

## Read First

```text
docs/hackathon-runbook.md
docs/acceptance-tests.md
docs/state-and-route-contract.md
docs/security-constants-contract.md
docs/implementation-tasks.md
project/lib/store/memory.ts
project/lib/game/seed.ts
project/lib/game/types.ts
project/components/stage/StageClient.tsx
project/app/api/admin/reset/route.ts
project/app/api/admin/finish-boss/route.ts
project/app/api/admin/score-pending/route.ts
```

## Allowed Files

You may edit/add:

```text
project/lib/game/seed.ts
project/lib/store/memory.ts
project/lib/game/types.ts
project/app/api/admin/seed-bots/route.ts
project/app/api/admin/seed-attack/route.ts
project/app/api/admin/demo-step/route.ts
project/components/stage/StageClient.tsx
project/app/globals.css
project/scripts/demo-smoke.mjs
project/package.json
```

If adding scripts, keep them dependency-free and Node 20+ compatible.

## Required Implementation

### 1. Bot Player Helpers

Add deterministic helpers in `lib/store/memory.ts`:

```ts
seedBotPlayers({ roomId, hostSecret, count?: number })
```

Requirements:

- host auth required
- no more than 5 bot players
- bot names deterministic and short
- `kind: "bot"`
- role cards use fallback only
- feed event says bots joined
- does not create player secrets visible in public state
- keeps normal human join flow unchanged

### 2. Seed Attack Helpers

Add deterministic helpers:

```ts
seedBotTextAttack({ roomId, hostSecret })
seedBotCanvasAttack({ roomId, hostSecret })
```

Requirements:

- host auth required
- active round required
- input type must match round
- choose a bot player if available; create one only through `seedBotPlayers`
- text attack should be a strong one-line pitch
- canvas attack can use a small deterministic PNG data URL that passes server validation after Handoff 01 is merged
- if Phase 7 canvas validation is not present yet, record this as an integration dependency in `PATCH_MANIFEST.md`
- seeded attack creates a normal pending `Submission`
- scoring still goes through existing `/api/submissions/score` / `score_pending`, not direct HP mutation

### 3. Demo-Step Route

Add:

```text
POST /api/admin/demo-step
```

Host authenticated.

Input:

```ts
{
  roomId: string;
  action:
    | "seed_bots"
    | "seed_attack_for_current_round"
    | "score_pending"
    | "finish_boss_if_needed";
}
```

Expected:

- `seed_bots`: adds deterministic bots
- `seed_attack_for_current_round`: adds matching text/canvas seeded attack
- `score_pending`: calls the existing scoring route/helper where possible, preserving locks/idempotency
- `finish_boss_if_needed`: uses existing `finishBoss` only if HP is still above zero and demo timer requires it

Do not make one route that blindly mutates every state at once. Each step must be inspectable and reversible through reset.

### 4. Host Controls

Add compact host controls:

- `Seed bots`
- `Seed attack`
- `Demo step`

Rules:

- show only in host view
- disabled when action impossible
- keep existing `Start round`, `Score pending`, `Finish boss`, `Reset`
- no host secret in DOM

### 5. Victory / Reset Invariants

Ensure:

- completed room shows clear victory state on stage
- reset creates new `roomId`, `roomCode`, `hostSecret`, and `roomEpoch`
- old room stage returns 410 or does not resurrect
- stale player localStorage fails gracefully
- pending async score/visual callbacks after reset do not mutate old room

### 6. Demo Smoke Script

Add:

```text
project/scripts/demo-smoke.mjs
```

The script must:

- accept base URL via `VIBESTAGE_BASE_URL` or default `http://127.0.0.1:3018`
- create room
- seed bots
- start text round
- seed text attack
- score pending
- start sketch round if available
- seed sketch attack if available
- score pending or log explicit canvas dependency
- finish boss if needed
- reset
- print a redacted JSON summary

Do not print hostSecret/playerSecret. Store them in variables only.

Suggested run:

```bash
VIBESTAGE_BASE_URL=http://127.0.0.1:3018 node scripts/demo-smoke.mjs
```

## Acceptance Tests For This Handoff

Run:

```bash
npm test
npm run build
git diff --check
```

Manual smoke:

1. Start production server.
2. Open `/host`.
3. Create room.
4. Click `Seed bots`.
5. Start text round.
6. Click `Seed attack`.
7. Click `Score pending`.
8. Confirm boss HP and leaderboard update.
9. Start sketch round if canvas package is present.
10. Seed/score sketch if possible; otherwise log dependency.
11. Click `Finish boss`.
12. Confirm victory state.
13. Click `Reset`.
14. Confirm old room no longer works and new room is fresh.

Script smoke:

```bash
VIBESTAGE_BASE_URL=http://127.0.0.1:3018 node scripts/demo-smoke.mjs
```

The script output must contain no secrets.

## Self Review Required

Write results into `PATCH_MANIFEST.md`:

```text
Reviewer 1: Product / UI / Reliability
Reviewer 2: Architecture / AI Boundary / Security
```

No unresolved P0/P1/P2.

## Zip Packaging Contract

Return:

```text
PATCH_MANIFEST.md
patch.diff
project/<changed files only, preserving paths>
qa/handoff-04-demo-ops-qa/smoke.md
qa/handoff-04-demo-ops-qa/screenshots/<optional png>
```

Do not include:

```text
.git/
node_modules/
.next/
.env
.env.*
public/generated/
hostSecret/playerSecret values
API keys
browser traces with secrets
```

`PATCH_MANIFEST.md` must include:

- changed files
- commands run
- manual smoke result
- script smoke result
- any dependency on Handoff 01 canvas validation/scoring
- explicit statement: "No secrets included in this package."
