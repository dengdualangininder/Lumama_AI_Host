# Implementation Tasks

## Thread A: Stage UI

Goal: make the big-screen view look like a live game show before backend is perfect.

Files:

- `app/stage/[roomId]/page.tsx`
- `components/stage/StageClient.tsx`

Acceptance:

- boss name, HP bar, round prompt, QR/direct URL, MC line, tool-call feed, leaderboard visible
- readable at projector distance
- polls state every 1 second
- no nested card clutter
- follows `docs/stage-projector-contract.md`
- fixed boss-art slot exists from first shell
- host-authenticated setup triggers or exposes non-blocking `gpt-image-2` boss art generation early; room creation itself stays cheap and non-OpenAI
- HP hit tween, damage burst, latest hit highlight, feed insert, leaderboard update, and victory reveal are visible
- long feed/MC/submission text truncates without overlap
- polling uses stable IDs and animates only changed rows/state deltas, not full-list re-entry every second

## Thread B: Player Controller

Files:

- `app/play/[roomId]/page.tsx`
- `components/play/PlayerClient.tsx`
- `components/play/CanvasAttack.tsx`

Acceptance:

- mobile join form works
- player ID and server-issued player secret persist client-side for that browser only
- text attack submits
- canvas drawing supports touch and mouse
- submit triggers scoring
- explicit states exist: `join`, `joining`, `roleLoading`, `waitingForRound`, `textReady`, `drawingReady`, `submitting`, `scoring`, `submitted`, `errorRetry`
- QR/direct URL real-phone scan reaches role card within 15 seconds on the chosen LAN/tunnel URL and follows `docs/live-phone-network-contract.md`
- join uses scoped `vibestage:<roomId>:player` storage, resume validation, invalid-secret clearing, and visible rejoin path
- deterministic fallback role is committed within 1 second; AI enhancement may update role copy if ready within 6-8 seconds
- canvas uses Pointer Events, `touch-action: none`, pointer capture, DPR scaling, blank-canvas prevention, large submit target, and no page scroll while drawing

## Thread C: Game State

Files:

- `lib/store/memory.ts`
- `lib/game/types.ts`
- `app/api/**/route.ts`

Acceptance:

- create room
- get room state
- join player
- start round
- create submission
- score submission
- reset demo
- finish boss control
- routes follow `state-and-route-contract.md`
- `applyScore(submissionId)` is atomic/idempotent
- duplicate score calls never apply damage twice
- victory status/HP/event update happens before victory-card generation
- bot-only demo path works
- reset invariants pass

## Thread D: AI Boundary

Files:

- `lib/ai/client.ts`
- `lib/ai/schemas.ts`
- `lib/ai/fallbacks.ts`
- `lib/ai/agents.ts`

Acceptance:

- every AI call has timeout and fallback
- model output parsed by Zod
- scoring clamped server-side
- no OpenAI key reaches browser
- if API key missing, demo still works
- OpenAI proof events follow `docs/openai-proof-ledger-contract.md`
- Agents SDK uses a real `@openai/agents` `Agent`, `run(...)`, and `tool(...)` path for at least one orchestration path
- function tools are real server-side handlers, not decorative feed text; tool events record redacted callId, tool name, args hash, handler result, idempotency key, and source
- strict Structured Outputs plus Zod validation are used; safe proof records schema name and validation/fallback result
- refusal, incomplete, timeout, parse error, schema mismatch use deterministic fallbacks
- canvas image input has server-side MIME/size/dimension/non-blank validation
- when `OPENAI_API_KEY` exists, at least one canvas score writes a successful `OpenAIProofEvent` with `tech: "vision"` and `source: "vision"` before final freeze
- AI never directly mutates critical state

## Thread E: GPT Image 2 Visuals

Files:

- `lib/visuals/prompts.ts`
- `lib/visuals/generate.ts`
- `app/api/visuals/generate/route.ts`
- `docs/gpt-image-2-visual-system.md`

Acceptance:

- route calls OpenAI Images API with `model: "gpt-image-2"`
- boss art can be generated after room loads
- victory poster can be generated after victory
- image generation failure does not block game
- generated image has no complex embedded text
- no emoji/stock/SVG/DALL-E/non-OpenAI illustrative fallback
- `VisualAsset` state supports `idle`, `pending`, `needs_approval`, `published`, `rejected`, `failed`
- moderation-blocked and timeout errors fail safely
- host approval occurs before public stage swap
- public polling state carries only short URL/version/provenance, never data URL/base64/image bytes
- final proof has a `published` live asset or event-window cached `gpt-image-2` asset with model, generatedAt, prompt hash, asset path, and server-side request ID

## Thread G: Realtime MC

Files:

- `app/api/realtime/session/route.ts`
- `components/stage/RealtimeMCStatus.tsx`
- `lib/ai/realtime.ts`

Acceptance:

- server mints ephemeral Realtime client secret
- standard OpenAI API key never reaches browser
- ephemeral client secret appears only in `/api/realtime/session` response and direct WebRTC auth path; never logs/UI/screenshots/debug feeds/persistent storage
- request validates active room/player or host session
- request sets hashed `OpenAI-Safety-Identifier`
- browser attempts WebRTC connection
- proof records `token_minted`, `offer_created`, `webrtc_auth_attempted`, then `live` or `failed_with_code`
- status displays `connecting`, `live`, or `fallback`
- audio/WebRTC failure leaves text MC and game loop working

## Thread F: Demo Ops

Files:

- `app/admin/reset/page.tsx`
- `lib/game/seed.ts`

Acceptance:

- bot players exist
- seeded attacks exist
- reset button works
- finish boss button works
- demo can complete with zero real participants

## Recommended Parallel Order

```text
1. A + C fake state
2. D + E + G early OpenAI proof skeleton: schemas, safe proof panel, agent/tool route, realtime session route, VisualAsset state
3. B player join and LAN QR
4. C scoring with idempotent state
5. D real scoring/vision calls
6. E image route + G realtime WebRTC connection
7. F demo ops
```

## Stop Conditions

Stop adding features if any of these is false at 15:30:

- phone can join
- a text attack changes boss HP
- a canvas attack can be submitted or fallback-scored
- reset works
- bot-only demo works

## Mandatory Review Gate

Use `docs/phase-review-protocol.md` as the only event-day phase gate source of truth. Threads are work slices inside those named phases; they do not create extra review gates by themselves.

Phase 1-8 composite reviewers:

```text
Product / UI / Reliability
Architecture / AI Boundary / Security
```

Phase 9-10 use the 5 focused reviewers listed in `docs/phase-review-protocol.md`.

Do not advance with unresolved BLOCKED or P0/P1/P2 findings. Phase 1-8 have a single 2-agent review round; Phase 9-10 have at most 3 review rounds with 5 agents per round.
