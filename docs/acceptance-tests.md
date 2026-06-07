# Acceptance Tests

Use these in layers:

- Phase smoke: run the tests relevant to the just-finished named phase.
- Final acceptance: run Tests 0-12 before demo freeze.
- Public/tunnel security: run Test 12 before any tunnel/public judge demo.

Do not require final-only tests after early phases.

## Test 0: Functional First Screen

Steps:

1. Open `/`.
2. Open `/host`.
3. Open `/stage/demo` or a created room stage.

Expected:

- first viewport is functional host/stage/player UI, not a marketing landing page
- no decorative hero blocks before the usable controls/game state
- no body scroll on 1920x1080 stage

## Test 1: Room Creation

Steps:

1. Open `/host`.
2. Create room with theme `OpenAI vibe coding hackathon`.

Expected:

- redirects to `/stage/[roomId]`
- stage shows boss
- HP bar visible
- QR/direct URL visible
- room creation is cheap: it returns room ID/code, `hostSecret`, `roomEpoch`, and fallback config without calling OpenAI
- `hostSecret` is stored only in same-tab `sessionStorage` under `vibestage:<roomId>:host`
- `hostSecret` is absent from stage URL, QR/direct player URL, DOM text, console, screenshots, public state, and localStorage
- no blocking console error

## Test 2: Player Join

Steps:

1. Open `/play/[roomId]` on phone or second browser.
2. Enter name and vibe.
3. Submit.
4. Repeat on a real phone through the chosen LAN/tunnel URL.

Expected:

- player sees role card
- player appears on stage leaderboard within 1-2 seconds
- player ID and server-issued player secret are saved client-side for that browser only; player ID alone is not accepted as auth
- scan-to-role-card is within 15 seconds on the chosen LAN/tunnel URL
- stage shows QR plus human-readable short URL or room code
- QR URL is decoded/copied and proven not to be `localhost`, `127.0.0.1`, or `::1`
- exact QR URL opens on a real phone and can submit one attack
- invalid/stale `playerSecret` or stale `roomEpoch` clears client storage and shows join/rejoin
- deterministic fallback role commits within 1 second
- AI role enhancement can update role copy if ready within 6-8 seconds; otherwise fallback role remains and player continues

## Test 3: Text Attack

Steps:

1. Start text round.
2. Submit one-line text attack.
3. Repeat score request for same submission.
4. Fire multiple concurrent score requests for the same submission.
5. Fire two different score requests that can both drop boss HP to zero.

Expected:

- submission appears in feed
- score appears
- boss HP decreases once
- `score_attack()` appears in tool feed
- HP hit tween, damage burst, latest hit highlight, and feed insertion are visible
- duplicate score requests do not double-apply damage
- concurrent requests produce one score record, one HP delta per accepted submission, and release locks after failure/success
- room-level final apply guard or `stateVersion` CAS emits exactly one `boss_defeated`
- late score callbacks after victory return `already_completed` without applying damage
- polling does not reanimate unchanged feed/leaderboard rows every second
- clients ignore stale polling responses with older `stateVersion`

## Test 4: Canvas Attack

Steps:

1. Start sketch round.
2. Draw simple symbol.
3. Submit.
4. Try blank or oversized/malformed image payload.

Expected:

- submission represented in feed
- AI vision score returns when `OPENAI_API_KEY` exists; fallback score is accepted only with explicit failure reason
- boss HP decreases
- leaderboard updates
- canvas does not scroll page while drawing
- blank or oversized/malformed image is rejected before OpenAI call
- XSS payloads in player names, attacks, AI reasons, and MC lines render as inert text; no `dangerouslySetInnerHTML` or raw Markdown HTML

## Test 5: Victory

Steps:

1. Continue scoring or click Finish Boss.
2. Force victory-card generation timeout/failure.

Expected:

- room status becomes completed
- victory screen appears
- winner is shown
- reset can create a fresh loop
- victory appears even if victory-card generation is slow or falls back

## Test 6: OpenAI Failure

Steps:

1. Temporarily remove `OPENAI_API_KEY` from local env.
2. Restart app.
3. Create room and play.

Expected:

- fallback boss text/config appears
- fallback roles appear
- fallback scoring works
- full demo still completes
- fallback boss means text/config only; visual slot shows layout-only pending/failed state unless a `gpt-image-2` asset is published

## Test 7: OpenAI Stack Proof

Steps:

1. Create room.
2. Trigger game config/role/scoring.
3. Submit text and canvas attacks.
4. Trigger Realtime MC connection.
5. Trigger boss-art generation.

Expected:

- Agents SDK path is exercised and logged server-side or in safe debug UI.
- proof is emitted through append-only `OpenAIProofEvent` records from `docs/openai-proof-ledger-contract.md`; UI text alone does not pass
- Agents SDK proof includes real `@openai/agents` `Agent`, `run(...)`, and `tool(...)` path with hashed SDK run/tool evidence and `OpenAIProofEvent.source = "agents-sdk"`.
- Function tool event is real and tied to server-side handler, with redacted `callId`, tool name, args hash, handler result, and idempotency key.
- Structured Outputs use a real Responses call with `text.format.type = "json_schema"` and `strict: true` where supported, record schema/hash, and pass Zod validation; fallback-only means proof incomplete.
- Canvas image input/vision path records proof tied to `submissionId`, canvas SHA256/input hash, MIME/dimension/blank checks, model/detail, and request/response id hash when key exists; fallback requires explicit failure reason.
- `/api/realtime/session` mints an ephemeral token server-side.
- Browser Realtime proof reaches `token_minted`, `offer_created`, `webrtc_auth_attempted`, then `live` or `failed_with_code`; fallback badge alone does not satisfy Realtime proof.
- Confirm `gpt-image-2` model access / organization verification with the event API key before relying on visual proof, without generating pre-event demo assets.
- `gpt-image-2` visual asset reaches `published`, or uses an event-window cached `gpt-image-2` asset with provenance metadata: model, generatedAt, prompt hash, asset path, and redacted/hash server request ID.
- generated visual enters `needs_approval` before `published`; unapproved draft never appears on public stage.
- public polling state contains only short URL/version/provenance, never generated image data URL/base64, raw prompt, raw request ID, or raw OpenAI response.
- No standard OpenAI API key appears in browser, client bundle, network responses, console, screenshots, terminal logs, or public logs.
- Ephemeral Realtime client secret appears only in the authenticated `/api/realtime/session` response and direct WebRTC auth path; it is not logged, rendered, persisted, screenshotted, or exposed through debug UI.

## Test 8: Visual Failure

Steps:

1. Trigger boss art generation with invalid/missing key.
2. Trigger a moderation-blocked or user-error visual prompt if safe to simulate.

Expected:

- route returns a safe error
- stage remains playable
- no API key appears in browser or logs shown to audience
- no non-`gpt-image-2` illustrative fallback is shown

## Test 9: Realtime Failure

Steps:

1. Disable microphone or force Realtime connection failure.
2. Run text and canvas rounds.

Expected:

- Realtime status shows fallback.
- Text MC transcript continues.
- scoring, HP, leaderboard, victory, and reset still work.

## Test 10: Bot-Only And Reset

Steps:

1. Reset demo.
2. Seed bots.
3. Start round 1 and score pending.
4. Start round 2 and score pending.
5. Finish boss if needed.
6. Reset again.

Expected:

- bot players appear
- seeded text/sketch attacks score
- victory appears
- new reset clears old room/player/submission/score/event state
- stale localStorage player IDs fail gracefully
- reset creates new `roomId`, room code, `hostSecret`, and `roomEpoch`; stale async score/visual callbacks no-op

## Test 11: Stage Projector Matrix

Steps:

1. Open 1920x1080 stage viewport.
2. Capture screenshots for the matrix in `docs/stage-projector-contract.md`.
3. Seed long boss name, 80-character player names, 280-character MC line, long direct URL, 10 players, and rapid 5-score burst.

Expected:

- no body scroll
- QR remains scannable
- HP remains dominant
- leaderboard max 5 rows
- tool/proof feed remains compact
- no clipped key text
- no HP/leaderboard/proof/QR/boss-art overlap
- damage bursts stay inside allowed region
- boss art `pending`, `failed`, `needs_approval`, and `published` states preserve the same slot geometry

## Test 12: Route Security And Projection Redaction

Steps:

1. Request host view without or with wrong `hostSecret`.
2. Request player view without or with wrong `playerSecret`.
3. Request stage view and inspect response.
4. Hit rate limits for room create, joins, submissions, scoring, Realtime tokens, visual generation, reset.
5. In tunnel/public mode, run `next build && next start`; do not tunnel `next dev`.

Expected:

- wrong/missing host/player secrets fail closed
- `hostSecret` is absent from URL query/hash, QR payload, direct player URL, DOM text, public state, console logs, screenshots, browser traces, and localStorage
- stage projection does not expose `hostSecret`, `playerSecret`, raw prompts, raw OpenAI responses, base64 images, ephemeral Realtime secrets, stack traces, raw tool args, or generated image bytes
- rate limits return `429` and write redacted proof/log marker such as `openaiCallAttempted=false`
- room create remains cheap and does not call OpenAI
- tunnel/public mode has no dev overlay, HMR exposure, or public stack traces

## Ship Gate

Pass condition:

```text
Tests 0-12 pass or fail safely where specified.
2-minute demo rehearsed once with live player and once bot-only.
Phase 10 final review follows `docs/phase-review-protocol.md` and has no unresolved BLOCKED or P0/P1/P2 findings.
1920x1080 stage screenshot has no incoherent overlap, clipped key text, unreadable QR, or boss-art crop issue.
OpenAI stack proof includes positive happy-path `OpenAIProofEvent` evidence for Agents SDK, function tools, Structured Outputs, vision, Realtime ephemeral token/WebRTC attempt, and gpt-image-2 when OPENAI_API_KEY exists and required model access is available.
```

## Security Scan Gate

Before public demo:

```bash
rg -n "NEXT_PUBLIC_OPENAI|OPENAI_API_KEY\\s*=\\s*[^\\s#]+|SUPABASE_SERVICE_ROLE_KEY\\s*=\\s*[^\\s#]+|Authorization: Bearer|sk-[A-Za-z0-9]" project 2>/dev/null
```

Run from the bundle root. After `next build`, also inspect `project/.next/static`, browser network responses, console logs, screenshots, terminal output, and any HAR/browser trace exports for leaked secrets.

Allowed exception:

- An ephemeral Realtime client secret may appear only in the `/api/realtime/session` network response to the requesting browser and direct WebRTC auth path. It must not appear in console logs, rendered UI, screenshots, persisted storage, debug feeds, source files, or static bundles.

Do not run the secret scan over `docs/` as a pass/fail signal; planning documents intentionally mention environment variable names.
