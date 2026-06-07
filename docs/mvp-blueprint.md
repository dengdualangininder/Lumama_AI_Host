# VibeStage MVP Blueprint

## Product

VibeStage turns a live room into an AI-hosted multiplayer game show in 60 seconds.

MVP mode: Boss Rush

Default event theme:

```text
OpenAI vibe coding hackathon
```

Default boss:

```text
The Boring Demo Dragon
```

## P0 Demo Promise

A judge scans the QR code, joins the room, gets an AI-generated role, submits a text or drawing attack, sees AI score it, watches boss HP drop, and sees a leaderboard/victory screen update on the stage.

## Win Loop Priority

This win loop outranks proof polish:

```text
QR join -> role -> attack -> score -> HP drop -> leaderboard -> victory/reset/bots
```

All required OpenAI technologies remain mandatory, but they should appear as compact proof badges and server-side `OpenAIProofEvent` records around the live loop. Do not let Realtime voice, image approval polish, or detailed debug UI delay the playable demo.

## Authoritative Contracts

If this blueprint conflicts with the copied source spec, use these bundle contracts:

- `competition-compliance.md`
- `openai-tech-contract.md`
- `openai-proof-ledger-contract.md`
- `state-and-route-contract.md`
- `security-constants-contract.md`
- `live-phone-network-contract.md`
- `stage-projector-contract.md`
- `phase-review-protocol.md`

## Architecture

```text
Host / Stage browser
  -> Next.js App Router pages
  -> Next.js route handlers
  -> in-memory store first, Supabase only if public deploy requires shared state
  -> OpenAI server-side calls
  -> player phone polls room state
```

## First Screen Rule

VibeStage is a usable event app first.

Do not build a landing page as the first screen. `/`, `/host`, and `/stage/[roomId]` must show functional host/stage/player UI according to `stage-projector-contract.md`.

## Stack

| Layer | MVP Choice | Reason |
|---|---|---|
| App | Next.js App Router | fastest full-stack deploy path |
| UI | React + CSS first | no design-system install dependency on day one |
| State | in-memory Map first | guarantees local loop before Supabase |
| Persistence | Supabase P1 | useful after core loop, risky before |
| AI text/vision | OpenAI Responses API + Agents SDK | structured outputs, image input, tool orchestration |
| AI visuals | OpenAI Images API with `gpt-image-2` | direct, single-image boss/poster generation |
| Validation | Zod | runtime schema validation and fallback boundary |
| Sync | polling every 1s | simpler than WebSocket for hackathon |
| Realtime | OpenAI Realtime API over WebRTC | mandatory AI MC proof, non-critical to game state |

## Non-Negotiable State Rule

AI never directly mutates critical game state.

```text
AI returns score recommendation
-> server validates score, player, round, duplicate state
-> server applies score and boss HP delta
-> event feed displays controlled state transition
```

## P0 Scope

| Feature | Ship Criteria |
|---|---|
| Host create room | `/host` creates Boss Rush room and redirects to stage |
| Stage screen | boss, HP, current round, QR, MC, tool feed, leaderboard visible |
| Player join | `/play/[roomId]` joins with name and vibe |
| Role card | generated or fallback role appears on phone |
| Text round | player submits one-line attack |
| Text scoring | AI/fallback score updates stage |
| Canvas round | player draws and submits PNG data URL |
| Vision scoring | AI/fallback score updates stage |
| Victory | boss reaches 0 HP, victory screen appears |
| Reset | demo returns to fresh room quickly |
| Bots | demo can complete with zero real players |
| Agents SDK | at least one game/scoring/MC orchestration path uses Agents SDK |
| Function tools | real server-recorded tool invocation appears in ToolCallFeed with call metadata |
| Structured Outputs | AI game/role/score outputs use strict schema and Zod fallback proof |
| Vision | canvas image input is scored by AI when key exists, or fallback has explicit failure reason |
| `gpt-image-2` boss art | stage reserves boss-art slot and reaches published/event-window cached asset proof |
| Realtime/WebRTC | browser obtains ephemeral token and attempts AI MC session |

## P1 Scope

Only after P0 passes twice:

1. victory poster
2. role-card crests
3. audience vote

Boss art and Realtime token/session are no longer P1; they are P0 but non-critical-path.

## Build Order Mapping

```text
phase-review-protocol.md is the only event-day phase source of truth.

Implementation order:
1. stage shell with fake state + boss-art slot + VisualAsset state
2. early OpenAI proof skeleton: strict schemas, Agents SDK tool path, Realtime session route, safe proof panel
3. room/player APIs, host/player secrets, QR join, non-blocking gpt-image-2 boss-art trigger, and minimal host approval gate
4. text attack, real function tool, and scoring
5. canvas attack, image input, and vision scoring
6. victory/reset/bots
7. Realtime WebRTC MC proof + gpt-image-2 event-window cache/approval polish
8. optional victory poster or audience vote
```

Hard stop:

```text
At 14:30, stop adding architecture. Finish reliability and demo polish.
```

## Fallback Ladder

| Failure | Fallback |
|---|---|
| OpenAI text fails | fallback boss text/config, fallback roles, fallback scoring; visual slot remains layout-only pending/failed unless `gpt-image-2` asset is published |
| Vision scoring fails | fixed sketch score and honest MC line |
| Image generation slow | keep event-window cached/generated previous `gpt-image-2` art or layout-only pending state; do not block game |
| Supabase setup fails | in-memory store |
| QR scan fails | show direct `/play/[roomId]` URL |
| no audience joins | bot players + seeded submissions |
| boss not defeated in time | host `Finish Boss` control |

## Why This Can Win

VibeStage uses AI as the host, generator, judge, vision evaluator, and visual artifact creator. The product is understandable, participatory, and demo-friendly. It fits the event categories directly: social, gaming, entertainment.
