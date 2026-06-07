# Handoff 02 - 30% - Teammate A - Realtime WebRTC + Ephemeral Token Proof

Created: 2026-06-06 13:29:28 CST
Recipient: Teammate A
Loading: 30%
Priority: P0 for final OpenAI proof, non-blocking for game loop
Expected zip name: `vibestage-handoff-02-realtime-webrtc.zip`

## Current Base Snapshot

Do not start from GitHub `origin/main` alone. It is stale. Start from Sean's Phase 6 project snapshot:

```text
/Users/sean/Documents/AI-Agents/mavs-agent/work/2026-06-06-vibestage-hackathon/project
```

You will likely not receive an OpenAI API key. Implement the client/server flow and fallback behavior without secrets. The final integration agent will run the real OpenAI Realtime proof.

## Objective

Complete the Realtime/WebRTC proof path:

```text
authenticated host/player -> /api/realtime/session -> ephemeral client secret -> browser WebRTC offer/auth attempt -> proof events -> visible Realtime status
```

The current server route can mint a Realtime client secret, but the browser does not yet attempt WebRTC and proof does not reach `offer_created` / `webrtc_auth_attempted` / `live` or `failed_with_code`.

## Non-Negotiable Boundaries

- Never use or request Sean's OpenAI API key.
- Never put standard OpenAI API key in browser code.
- Never log, render, persist, zip, screenshot, or manifest an ephemeral client secret.
- Never log or zip SDP offer/answer contents.
- Do not implement canvas/vision; that is Handoff 01.
- Do not implement `gpt-image-2` lifecycle; that is Handoff 03.
- Do not redesign the stage. Add only a compact status component using existing CSS conventions.
- Browser Realtime failure must not break text MC, scoring, HP, leaderboard, reset, or stage polling.

## Read First

```text
docs/openai-tech-contract.md
docs/openai-proof-ledger-contract.md
docs/acceptance-tests.md
docs/implementation-tasks.md
project/app/api/realtime/session/route.ts
project/lib/store/memory.ts
project/lib/game/types.ts
project/components/stage/StageClient.tsx
project/components/stage/OpenAIProofPanel.tsx
```

Also check current OpenAI official Realtime WebRTC docs before coding. Record the exact docs URL in `PATCH_MANIFEST.md`.

## Allowed Files

You may edit/add:

```text
project/app/api/realtime/session/route.ts
project/app/api/realtime/proof/route.ts
project/lib/ai/realtime.ts
project/lib/store/memory.ts
project/lib/game/types.ts
project/components/stage/RealtimeMCStatus.tsx
project/components/stage/StageClient.tsx
project/components/play/RealtimePlayerStatus.tsx
project/components/play/PlayerClient.tsx
project/app/globals.css
```

Avoid editing scoring, canvas, visual generation, or route security unrelated to Realtime.

## Required Implementation

### 1. Extract Realtime Server Wrapper

Move or wrap the current inline Realtime client-secret logic into:

```text
project/lib/ai/realtime.ts
```

Expected server wrapper behavior:

- validates host or player before OpenAI call
- checks room is active
- rate limits per room/actor
- calls `/v1/realtime/client_secrets` only server-side
- sets hashed `OpenAI-Safety-Identifier`
- returns ephemeral secret only to caller
- emits proof with `realtimeState: "token_minted"` on successful token mint
- returns 503/502 fallback/failure with redacted error when key/API unavailable

### 2. Add Browser Proof Route

Add an authenticated proof route:

```text
POST /api/realtime/proof
```

This route records browser-side Realtime milestones without accepting raw tokens or SDP.

Request body:

```ts
{
  roomId: string;
  hostSecret?: string;
  playerId?: string;
  playerSecret?: string;
  roomEpoch?: string;
  realtimeState: "offer_created" | "webrtc_auth_attempted" | "live" | "failed_with_code";
  callIdHash?: string;
  errorCode?: string;
}
```

Rules:

- authenticate host or player the same way as `/api/realtime/session`
- reject inactive/completed room
- rate limit proof writes
- never accept or store raw token, raw SDP, raw call ID, headers, or full OpenAI response
- append `OpenAIProofEvent` with:
  - `tech: "realtime-webrtc"`
  - `source: "realtime-webrtc"`
  - `status: "incomplete"` for `offer_created` and `webrtc_auth_attempted`
  - `status: "success"` for `live`
  - `status: "failed"` for `failed_with_code`
  - `realtimeEndpoint: "calls"` or `"unified_calls"` based on the docs path chosen
  - hashed call id only if available

### 3. Browser WebRTC Status Component

Add compact component:

```text
project/components/stage/RealtimeMCStatus.tsx
```

It should:

- be usable from host stage view
- show one of: `idle`, `connecting`, `live`, `fallback`
- have a host-only button: `Start Realtime MC`
- call `/api/realtime/session` with host secret from `sessionStorage`
- create `RTCPeerConnection`
- create local offer
- record `offer_created`
- attempt WebRTC auth/SDP exchange with OpenAI using only the ephemeral client secret
- record `webrtc_auth_attempted`
- record either `live` or `failed_with_code`
- never display token, SDP, or raw errors

Use low-risk audio behavior:

- Do not require microphone by default.
- Prefer `recvonly` audio or data-channel-only if current docs support it.
- If microphone permission is required and denied, show fallback and keep game loop running.

### 4. Player-Side Optional Status

If time permits, add `RealtimePlayerStatus.tsx` for a player button. This is optional. Host-side proof is enough for this handoff if it reaches browser attempt states.

### 5. Proof Panel

The existing `OpenAIProofPanel` already lists `realtime-webrtc`. Ensure stage proof panel eventually shows:

```text
realtime-webrtc: live
```

or:

```text
realtime-webrtc: failed_with_code
```

The latter is acceptable when no key/network/mic exists, but the proof must show offer/auth attempt if the browser reached that far.

## Acceptance Tests For This Handoff

Run from `project/`:

```bash
npm test
npm run build
git diff --check
```

Manual smoke without OpenAI key:

- Create room.
- Join a player.
- Start a round so room is active.
- Host clicks `Start Realtime MC`.
- Route fails closed with no standard API key exposed.
- UI shows `fallback`.
- Stage scoring and polling still work.

Manual smoke with OpenAI key, if available:

- `/api/realtime/session` returns an ephemeral `value` only in the route response.
- The value never appears in DOM, console, screenshots, localStorage, sessionStorage, proof events, or zip files.
- Browser records:
  - `token_minted`
  - `offer_created`
  - `webrtc_auth_attempted`
  - `live` or `failed_with_code`

Security scan:

```bash
rg -n --pcre2 '(client_secret|OPENAI_API_KEY)' app components lib public
```

Also scan for long OpenAI key prefixes and private-key headers with your local secret scanner. False positives for endpoint names are allowed only if explained in `PATCH_MANIFEST.md`. Raw token values are not allowed.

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
qa/handoff-02-realtime-webrtc/smoke.md
qa/handoff-02-realtime-webrtc/screenshots/<optional png>
```

Do not include:

```text
.git/
node_modules/
.next/
.env
.env.*
public/generated/
raw ephemeral token
raw SDP
OpenAI API key
browser trace containing secrets
```

`PATCH_MANIFEST.md` must include:

- docs checked
- Realtime endpoint path chosen
- changed files
- commands run
- whether OpenAI key was unavailable
- proof states reached
- explicit statement: "No secrets, raw tokens, or SDP included in this package."
