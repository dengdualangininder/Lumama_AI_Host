# Handoff 01 - 50% - Sean-agent / Claude Code - Core Canvas + Vision + Phase 7

Created: 2026-06-06 13:29:28 CST
Recipient: Sean-agent / Claude Code
Loading: 50%
Priority: P0
Expected zip name: `vibestage-handoff-01-core-canvas-vision.zip`

## Current Base Snapshot

Do not start from GitHub `origin/main` alone. `origin/main` currently only contains the initial scaffold commit and is missing the local Phase 3-6 implementation.

Start from Sean's current Phase 6 local project snapshot:

```text
/Users/sean/Documents/AI-Agents/mavs-agent/work/2026-06-06-vibestage-hackathon/project
```

If working from Sean-agent, treat the `mavs-agent` path as read-only input unless Sean explicitly gives you a copied project folder. Do not write into `mavs-agent` directly from Sean-agent. Return a zip with changed files only.

## Objective

Complete Phase 7:

```text
canvas attack -> image input validation -> OpenAI vision scoring -> Structured Outputs proof -> boss HP / leaderboard update
```

This is the largest unfinished engineering slice. The current `CanvasAttack` component is only a scaffold and has no real drawing or submit behavior.

## Non-Negotiable Boundaries

- Do not include `.env`, `.env.local`, API keys, host secrets, player secrets, Realtime tokens, SDP, raw OpenAI responses, or generated base64 in the zip.
- Do not push to GitHub unless Sean explicitly asks.
- Do not modify `docs/handoffs/*`.
- Do not implement `gpt-image-2` host approval/publish lifecycle; that is Handoff 03.
- Do not implement Realtime WebRTC browser flow; that is Handoff 02.
- Do not restyle the whole app. Add only scoped CSS needed for canvas usability, using the existing cinematic cyber UI language in `app/globals.css`.
- Every OpenAI call must have timeout, fallback, redacted proof, and no raw secret exposure.
- If `OPENAI_API_KEY` is not available in your environment, implement and verify fallback paths. The final integration agent will run the real-key proof.

## Read First

Read these before editing:

```text
docs/acceptance-tests.md
docs/openai-tech-contract.md
docs/openai-proof-ledger-contract.md
docs/implementation-tasks.md
qa/phase-logs/2026-06-06_phase-6-text-agents-scoring.md
project/components/play/CanvasAttack.tsx
project/components/play/PlayerClient.tsx
project/lib/ai/vision.ts
project/lib/ai/schemas.ts
project/lib/ai/agents.ts
project/lib/store/memory.ts
project/app/api/submissions/create/route.ts
project/app/api/submissions/score/route.ts
project/lib/game/types.ts
```

Also check current OpenAI official docs for image input / vision and Structured Outputs before coding. If docs lookup fails, state it in `PATCH_MANIFEST.md`.

## Allowed Files

You may edit:

```text
project/components/play/CanvasAttack.tsx
project/components/play/PlayerClient.tsx
project/app/globals.css
project/lib/ai/vision.ts
project/lib/ai/schemas.ts
project/lib/ai/fallbacks.ts
project/lib/ai/agents.ts
project/lib/store/memory.ts
project/lib/game/types.ts
project/app/api/submissions/create/route.ts
project/app/api/submissions/score/route.ts
project/package.json
project/package-lock.json
```

Only add dependencies if absolutely necessary. Prefer no new dependencies. If adding one, explain why built-in browser canvas / Node primitives are insufficient.

## Required Implementation

### 1. Real CanvasAttack Component

Replace the current scaffold with a real drawing controller.

Requirements:

- Use `<canvas>`, not SVG.
- Support touch and mouse via Pointer Events.
- Use `touch-action: none` on the drawing surface.
- Use pointer capture while drawing.
- Handle device pixel ratio scaling correctly.
- Maintain stable CSS dimensions and redraw on resize without losing current drawing if practical.
- Use a white or very light drawing surface and dark high-contrast stroke so server nonblank validation passes.
- Provide `Clear` and `Submit sketch` buttons.
- Disable submit when blank, disabled, submitting, or no active canvas round.
- Produce `image/png` data URL.
- Keep resulting payload under the current route max of `800_000` chars/bytes. If canvas size must be constrained, use roughly `640x420` CSS pixels or less.
- Do not allow page scroll while drawing on mobile.
- Buttons must be large enough for a phone.
- Do not expose player secret or image data in visible UI.

Suggested prop shape:

```ts
type CanvasAttackProps = {
  disabled?: boolean;
  submitting?: boolean;
  onSubmit?: (imageDataUrl: string) => Promise<void> | void;
};
```

### 2. PlayerClient Canvas Submit

Add `submitCanvasAttack(imageDataUrl)` in `PlayerClient`.

It must call:

```text
POST /api/submissions/create
```

With:

```json
{
  "roomId": "...",
  "roomEpoch": "...",
  "playerId": "...",
  "type": "canvas",
  "imageDataUrl": "data:image/png;base64,..."
}
```

And header:

```text
x-vibestage-player-secret: <playerSecret>
```

Expected behavior:

- On success, player flow becomes `submitted`.
- On error, player flow becomes `errorRetry` and shows the redacted error code.
- Clear attack state after success.
- Existing text flow must keep working.

### 3. Server Canvas Validation

`lib/ai/vision.ts` already validates PNG/JPEG/WEBP, dimensions, payload size, and PNG nonblank check. Keep or improve it.

Must reject before any OpenAI call:

- missing data URL
- unsupported MIME
- invalid dimensions
- too large
- blank canvas
- wrong round type
- stale `roomEpoch`
- invalid player secret

### 4. Vision Scoring Wrapper

Add a real OpenAI image input scoring wrapper in `lib/ai/vision.ts`.

Expected exported shape:

```ts
type VisionScoreContext = {
  roomId: string;
  submissionId: string;
  imageDataUrl: string;
  mime: "image/png" | "image/jpeg" | "image/webp";
  width: number;
  height: number;
  blankCheck: "pass";
  bossName: string;
  bossHp: number;
  bossMaxHp: number;
  roundTitle: string;
  roundPrompt: string;
  playerDisplayName: string;
};

export async function generateVisionScoreResult(context: VisionScoreContext): Promise<{
  result: ScoreResult;
  source: "vision" | "fallback";
  event: Omit<OpenAIProofEvent, "proofId" | "roomEpoch" | "stateVersion" | "createdAt">;
}>;
```

Behavior:

- Use `getOpenAIClient()` and `getVisionModel()`.
- Use the Responses API with image input and text output.
- Use Structured Outputs with the same `ScoreResult` schema used by text scoring, if supported by current docs.
- Always Zod-validate final score.
- Clamp score/damage on server through existing `applyScoreResult`.
- If key/model/API/schema parse fails, return deterministic fallback with explicit proof fields:
  - `tech: "vision"`
  - `source: "vision"` for real API attempt, `source: "direct-route-fallback"` if no key
  - `status: "success" | "failed" | "fallback" | "incomplete"` as appropriate
  - `submissionId`
  - `mime`
  - `width`
  - `height`
  - `blankCheck: "pass"`
  - `imageDetail: "low"`
  - request/response id hashes when available
  - input/output hashes only; no raw image/base64 or raw response

### 5. Store + Score Route Support For Canvas

Add store functions parallel to text scoring:

- `getCanvasSubmissionScoringContext({ roomId, submissionId })`
- `runVisionScoreSubmission({ roomId, submissionId })`, or an equivalent wrapper path

Update `/api/submissions/score` and/or existing `score_pending` path so:

- text submissions still use the current Agents SDK function tool path
- canvas submissions use the vision scoring path
- duplicate score calls do not apply damage twice
- concurrent score calls do not double-apply HP damage
- score records for canvas have `source: "vision"` when OpenAI vision succeeds and `source: "fallback"` when it falls back
- round completion works after all pending canvas submissions are scored

### 6. Round Progression

The current game has two rounds:

```text
round-text -> round-sketch
```

Ensure after text round completes, host can start sketch round.

Manual flow must work:

```text
create room
join player
start text round
submit text
score pending
start sketch round
draw canvas
submit canvas
score pending
boss HP decreases
leaderboard updates
proof panel shows vision evidence
```

## Acceptance Tests For This Handoff

Run from `project/`:

```bash
npm test
npm run build
git diff --check
npm audit --omit=dev
```

Manual/API smoke:

1. Start app with `npm run build && PORT=3018 npm run start`.
2. Create room.
3. Join player.
4. Start text round, submit text, score pending.
5. Start sketch round, open player controller, draw sketch, submit.
6. Score pending.
7. Confirm stage:
   - boss HP decreases for sketch
   - leaderboard score increases
   - feed shows sketch/score event
   - proof panel includes `vision`
8. Confirm invalid canvas payloads reject:
   - blank PNG
   - oversized payload
   - wrong MIME

If no OpenAI key is available, step 7 may show fallback/failed vision proof, but it must still be explicit and game loop must continue. If OpenAI key is available, at least one proof must be:

```text
tech: vision
source: vision
status: success
blankCheck: pass
submissionId: present
```

## Self Review Required

Before packaging, perform this review locally and write results into `PATCH_MANIFEST.md`:

```text
Reviewer 1: Product / UI / Reliability
Reviewer 2: Architecture / AI Boundary / Security
```

List any P0/P1/P2 found and fixed. Do not package with unresolved P0/P1/P2.

## Zip Packaging Contract

Return a zip with this structure:

```text
PATCH_MANIFEST.md
patch.diff
project/<changed files only, preserving paths>
qa/handoff-01-core-canvas-vision/smoke.md
qa/handoff-01-core-canvas-vision/screenshots/<optional png>
```

Generate `patch.diff` from your working copy:

```bash
git diff --binary > patch.diff
```

Do not include:

```text
.git/
node_modules/
.next/
.env
.env.*
public/generated/
*.tsbuildinfo
hostSecret/playerSecret/API key/token values
```

`PATCH_MANIFEST.md` must include:

- base snapshot timestamp
- changed files
- commands run and pass/fail
- docs checked
- whether OpenAI key was available
- manual smoke steps and results
- known residual risks
- explicit statement: "No secrets included in this package."
