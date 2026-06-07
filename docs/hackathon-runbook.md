# Hackathon Runbook

## Competition Timeline

| Time | Work | Exit Condition |
|---|---|---|
| 10:30-10:45 | record event start + create event-day scaffold + install | local app opens |
| 10:45-11:10 | stage UI shell + early OpenAI proof skeleton | boss, HP, leaderboard, QR area, boss-art slot, safe proof panel visible |
| 11:10-11:35 | player join + LAN URL | phone joins and appears on stage |
| 11:35-12:00 | role + boss generation + boss-art trigger | AI/fallback content appears; `gpt-image-2` visual state is pending/needs_approval/published/failed |
| 12:00-12:30 | text attack + real Agents SDK/tool proof | submit, score, HP update works; real tool event is recorded |
| 12:30-13:00 | lunch smoke | one full text loop works |
| 13:00-13:40 | canvas attack | drawing submits |
| 13:40-14:20 | vision scoring + strict Structured Outputs proof | sketch score updates HP |
| 14:20-14:50 | victory/reset/bots | demo completes without real players |
| 14:50-15:15 | OpenAI stack proof hardening | Agents SDK, tool event, Realtime token/session, vision, `gpt-image-2` route/cache all shown |
| 15:15-15:35 | polish | stage readability, boss-art slot, loading states |
| 15:35-15:50 | failure rehearsal | disable AI, demo still completes |
| 15:50-16:00 | freeze | no new features |

## Review Gate After Each Phase

Every named phase must stop for the review defined in `phase-review-protocol.md`.

This includes UI, generated images, animations, security, architecture, AI boundaries, fallbacks, and full codebase coherence. If any reviewer returns `BLOCKED` or any P0/P1/P2 issue remains unresolved, hold the next phase and fix it first.

For event-day speed, keep each review gate timeboxed. Phases 1-8 get one 2-agent review round. Phases 9-10 get at most 3 review rounds, with 5 agents per round. P3 findings become logged follow-ups unless they threaten the live demo.

## Compliance Boundary

Before the event, keep this bundle as planning/contracts. During the event, create runnable files from `event-day-scaffold-spec.md`.

If the organizer allows pre-built scaffolds, record that confirmation before turning `project/` into a runnable app.

## Setup Commands

Run only after official event build start or written organizer confirmation.

Run inside `project/`:

```bash
date
npm init -y
npm pkg set type=module
npm pkg set scripts.dev="next dev --hostname 0.0.0.0"
npm pkg set scripts.build="next build"
npm pkg set scripts.start="next start"
npm pkg set scripts.typecheck="tsc --noEmit"
npm view @openai/agents version
npm install next@16.2.7 react@19.2.7 react-dom@19.2.7 openai@6.42.0 @openai/agents@0.11.6 zod@4.4.3 qrcode.react@4.2.0
npm install -D typescript @types/node @types/react @types/react-dom
npm run dev
```

Required local env:

```bash
OPENAI_API_KEY=
NEXT_PUBLIC_APP_URL=http://localhost:3000
OPENAI_TEXT_MODEL=<check-current-OpenAI-docs-at-event-start>
OPENAI_VISION_MODEL=<check-current-OpenAI-docs-at-event-start>
OPENAI_IMAGE_MODEL=gpt-image-2
```

Primary network plan:

```text
local Next.js server + LAN IP or secure tunnel + in-memory store
```

LAN-first commands:

```bash
npm run dev
ipconfig getifaddr en0
```

Use:

```text
NEXT_PUBLIC_APP_URL=http://<LAN_IP>:3000
```

If LAN fails, ask Sean before using a tunnel. Treat tunnel as public/cost-bearing, run `npm run build && npm run start`, do not tunnel `next dev`, and keep rate limits/admin secrets enabled.

Supabase waits unless public deployment becomes mandatory.

## 2-Minute Demo

### 0:00-0:12 Hook

```text
Most AI demos are still single-player chat boxes. Today with Codex, we built VibeStage: an AI-native Jackbox for live rooms.
```

### 0:12-0:25 Create Room

Show `/host`.

```text
Theme: OpenAI vibe coding hackathon
Mode: Boss Rush
```

### 0:25-0:45 Judges Join

```text
Scan this QR. You will get a role card in a few seconds.
```

Show role cards and the stage leaderboard.

If no judge joins within 10 seconds, inject seeded bot/player flow and keep QR visible.

Operator cutoffs:

- no human joins by 0:45 -> keep QR visible and seed bot player immediately
- no human text attack by 1:05 -> seed text attack and score it
- no human sketch by 1:30 -> seed sketch attack and score it
- boss not close to defeat by 1:45 -> use Finish Boss control

### 0:45-1:10 Text Attack

```text
The Boring Demo Dragon is protected by vague value propositions. Write one line that makes your product impossible to misunderstand.
```

Show:

```text
Tool call: score_attack()
Boss HP -12
Leaderboard updated
```

### 1:10-1:35 Sketch Attack

```text
Now draw a weapon that defeats boring demos.
```

Show vision score and boss HP drop.

Also point at the stack proof if visible:

```text
Here the Agents SDK requests a score tool, Structured Outputs validates it, and the server applies the damage.
```

### 1:35-1:50 Victory

Use bot hit or finish control if needed.

```text
Boss defeated. The room won together.
```

### 1:50-2:00 Close

```text
VibeStage is not a fixed party game. For hackathons, classrooms, workshops, and livestreams, it gives instant multiplayer participation with no app install.
```

## Judge Q&A

### Is this just Jackbox with AI?

Jackbox gives fixed games. VibeStage generates a custom live game show for each room: boss, roles, prompts, scoring commentary, vision scoring, and victory artifact.

### Why does this need AI?

AI is the game master. Without AI, the product loses the adaptive boss, role cards, text and drawing judgment, MC commentary, and generated visual recap.

### How do you prevent unfair AI scoring?

AI returns a score recommendation through schema-validated output. The server clamps score and damage, checks state, prevents duplicate scoring, and applies the update.

### What is the business?

First markets: hackathons, classrooms, workshops, creator communities, and brand activations. Organizers need live participation without app installs.

## Freeze Gate

Before demo:

- one full loop with a real phone
- one full loop with bot-only fallback
- game loop can finish with image generation pending/failed, but OpenAI visual proof passes only with a published or event-window cached `gpt-image-2` asset when model access is available
- required OpenAI stack proof is visible or logged: Agents SDK, function tools, Structured Outputs, vision, Realtime token/session, `gpt-image-2`
- proof is positive where possible: real Agents SDK run, real tool metadata, strict schema validation, one vision success when key exists, `gpt-image-2` published asset or event-window cache provenance
- no API key in screenshots, terminal output, or repo files
- ephemeral Realtime client secret appears only in `/api/realtime/session` response and direct WebRTC auth path, never logs/UI/screenshots
- browser console has no blocking errors
