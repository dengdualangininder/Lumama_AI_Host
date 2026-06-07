# OpenAI Tech Contract

Sean's updated MVP rule: OpenAI technologies must be explicitly used in the demo, including but not limited to Agents SDK, Realtime API/WebRTC, ephemeral token, function tools, image input/vision, Structured Outputs, and `gpt-image-2`.

This is P0 scope.

Proof implementation must follow `openai-proof-ledger-contract.md`.

At event start, verify current OpenAI docs and model access before implementation:

- confirm `gpt-image-2` access and any OpenAI organization verification requirement with the event API key, without generating pre-event demo assets
- confirm Realtime WebRTC GA endpoint shape and avoid stale beta-header examples
- if a required OpenAI capability is unavailable, mark that proof `incomplete` and keep the game loop playable

## Required OpenAI Coverage

| Technology | MVP Use | Proof In Demo | Failure Behavior |
|---|---|---|---|
| Agents SDK | GameDirector / Scoring / Realtime MC orchestration wrapper | safe proof of real `@openai/agents` `Agent`, `run(...)`, and `tool(...)` path with `source: "agents-sdk"` | fallback direct route call |
| Function tools | controlled requests like `score_attack`, `announce_round`, `generate_visual` | server-recorded tool event with `callId`, tool name, args hash, handler result, idempotency key | app validates and may reject |
| Structured Outputs | game config, role card, score result, victory card | strict JSON schema evidence plus Zod validation result | deterministic fallback |
| Image input / vision | canvas sketch scoring | one successful OpenAI image-input score when `OPENAI_API_KEY` exists, or explicit fallback reason | fallback sketch score |
| `gpt-image-2` | boss stage art at minimum | live `published` asset or event-window cached `gpt-image-2` asset with provenance | layout-only stage slot; no substitute illustration |
| Realtime API / WebRTC | AI MC voice/text connection path | Realtime status badge and one MC attempt | text MC continues |
| Ephemeral token | browser obtains Realtime client secret from server route | token route smoke passes without exposing API key | route fails closed; text MC continues |

## Non-Critical But Non-Optional

Realtime and image generation may fail without breaking the game loop, but the implementation must include:

- `/api/realtime/session` or equivalent server route
- browser WebRTC connection attempt using ephemeral token
- visible Realtime status: `connecting`, `live`, `fallback`
- `/api/visuals/generate` or equivalent server route using `gpt-image-2`
- visual asset state: `idle`, `pending`, `needs_approval`, `published`, `rejected`, `failed`
- cached/generated `gpt-image-2` asset support from the allowed event build window only

Realtime route note:

- use the current GA Realtime WebRTC docs at event start
- current docs show ephemeral token creation through `/v1/realtime/client_secrets` and WebRTC SDP exchange through `/v1/realtime/calls`
- unified interface through `/v1/realtime/calls` is also documented; pick one path and log the choice
- browser proceeds through offer/auth attempt states
- do not use stale beta-only headers or examples

## Security Boundary

- `OPENAI_API_KEY` is server-only.
- Browser never receives standard OpenAI API key.
- Browser Realtime uses only ephemeral token/client secret minted by server.
- The ephemeral Realtime client secret may appear only in the authenticated `/api/realtime/session` response to the requesting browser and the direct WebRTC auth path.
- The ephemeral client secret must never be logged, rendered in UI, persisted, cached, screenshotted, exposed in debug feeds, or returned by any other route.
- Realtime token route validates `roomId + playerId + playerSecret` or `hostSecret`.
- Token route rejects inactive/completed rooms.
- Token route is rate-limited for local tunnel and public deploy use; treat any phone-reachable URL as public/cost-bearing.
- Token route sets `OpenAI-Safety-Identifier` to a stable hashed room/player identifier.
- Token route never logs the client secret.

## Host Secret Transport

`hostSecret` is a bearer credential.

- Store it only in `sessionStorage` under `vibestage:<roomId>:host`.
- Never put it in URL query, URL hash, QR code, direct player URL, localStorage, rendered DOM, stage/debug UI, screenshots, or logs.
- Host/admin/OpenAI-triggering calls send it only in request body or an authorization-style header.
- QR/direct URL is player-only and never contains host controls or host secret.
- Losing the host session requires creating a new room or using a local host recovery control that does not expose the secret publicly.

## Route Security Matrix

Treat LAN URLs, tunnel URLs, and public deploy URLs as cost-bearing surfaces.

| Route | Actor | Secret/Auth | Rate/Abuse Guard | Idempotency | Notes |
|---|---|---|---|---|---|
| `/api/rooms/create` | host | returns `hostSecret` to host browser | 5/IP/10min; no OpenAI call | room code uniqueness | cheap creation; fallback config only |
| `/api/rooms/[roomId]/state?view=stage` | stage | room code only | read throttle | n/a | returns public redacted stage projection only |
| `/api/rooms/[roomId]/state?view=player` | player | `roomId + playerId + playerSecret` | read throttle | n/a | returns only that player's private role/state |
| `/api/rooms/[roomId]/state?view=host` | host | `roomId + hostSecret` | read throttle | n/a | returns host controls and redacted debug proof |
| `/api/players/join` | player | join creates `playerId + playerSecret` | max joins per room/IP; name length limits | dedupe by player secret | localStorage stores both ids; player secret is never shown on stage |
| `/api/rounds/start` | host | `hostSecret` | host-only | round transition id | no player route can start rounds |
| `/api/submissions/create` | player | `roomId + playerId + playerSecret` | max submissions per round/player; payload limits | submission id | validates active round/input type before OpenAI |
| `/api/submissions/score` | host/agent | `hostSecret` or server-owned agent call | max score attempts; per-submission lock | `submissionId` lock/idempotency key | never callable by anonymous player |
| `/api/admin/score-pending` | host | `hostSecret` | click throttled | per-submission lock | demo control only |
| `/api/admin/finish-boss` | host | `hostSecret` | host-only | room completion guard | fail closed for completed rooms |
| `/api/admin/reset` | host | `hostSecret` | host-only; reset cooldown | new room id | clears stale state |
| `/api/realtime/session` | host/player | host secret or `playerSecret` | max tokens per room/player/IP; short TTL | one session attempt id | returns ephemeral client secret only to caller |
| `/api/visuals/generate` | host | `hostSecret` | max one active generation per asset type/room | visual asset id | never auto-loop; host approval before public swap |

## Public State And Debug Redaction

Expose projections, not raw in-memory state:

- `stage`: boss, HP, current round, public leaderboard, redacted event/tool feed, visual asset public status.
- `player`: that player's role, current input state, own submission status, generic room state.
- `host`: host controls and safe debug proof, still redacted.

Never expose:

- standard OpenAI API key
- ephemeral Realtime client secret outside `/api/realtime/session`
- raw OpenAI responses
- request/response headers
- SDP contents
- base64 canvas image payloads
- generated image base64/data URLs
- raw prompts that contain user content or hidden system/developer instructions
- internal errors, stack traces, request IDs, or full args payloads

## Structured Output Boundary

Use strict Structured Outputs where supported:

- Responses API `text.format` JSON schema or SDK/Zod helper.
- `text.format.type = "json_schema"` and `strict: true` where supported.
- schema names are recorded in safe debug proof.
- App-side Zod validation remains mandatory.
- Refusal, incomplete response, timeout, parse error, and schema mismatch all trigger deterministic fallback.
- Model output cannot directly mutate state.

## Function Tool Boundary

Function tools are requests, not authority.

Allowed tool pattern:

```text
model/tool requests score_attack(submissionId)
-> server checks room, round, player, submission, host/agent authority
-> server calls applyScore once
-> server writes redacted tool event with callId, tool name, args hash, handler result, idempotency key, source
```

Forbidden pattern:

```text
browser or model directly changes bossHp/playerScore/reset state
```

## Image Input / Vision Boundary

Before sending canvas data to OpenAI:

- MIME allowlist: PNG, JPEG, WEBP
- max payload bytes, defined as an implementation constant before the canvas phase
- max dimensions, defined as an implementation constant before the canvas phase
- non-blank canvas check
- player/round/room match
- active round input type must be `canvas`
- use cost-conscious image detail for demo scoring

## GPT Image 2 Boundary

All public illustrative raster visuals must be generated with `gpt-image-2`.

Allowed fallback:

- cached/generated `gpt-image-2` asset produced during the allowed event build window, with model/generatedAt/prompt hash/asset path/raw request ID stored server-side only
- layout-only HTML/CSS placeholder with no illustrative substitute
- pending/failed state copy

Public state may contain only short asset URL, status, version, model, generatedAt, and prompt hash. Raw prompt, request ID, and image bytes are server-only.

Forbidden fallback:

- DALL-E
- stock image
- emoji boss art
- hand-drawn SVG illustration
- non-OpenAI generated raster illustration

## Acceptance Proof

The final demo must show or log:

- real Agents SDK run/tool event, not decorative feed text
- strict schema validation success/fallback with Zod result
- vision score from canvas image when `OPENAI_API_KEY` exists, or fallback with explicit failure reason
- `gpt-image-2` boss visual `published` asset or event-window cache provenance when model access is available. `pending/failed` can keep the game loop playable, but visual proof is `incomplete`, not passed.
- Realtime token route and browser connection status
- no standard OpenAI API key in browser/network/console/screenshot

The final proof must come from `OpenAIProofEvent` records emitted by server-side wrapper modules. UI text alone does not pass.
