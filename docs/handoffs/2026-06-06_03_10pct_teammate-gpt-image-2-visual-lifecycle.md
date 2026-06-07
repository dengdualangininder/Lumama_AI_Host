# Handoff 03 - 10% - Teammate B - gpt-image-2 Visual Lifecycle + Host Approval

Created: 2026-06-06 13:29:28 CST
Recipient: Teammate B
Loading: 10%
Priority: P0 for final OpenAI visual proof, non-blocking for game loop
Expected zip name: `vibestage-handoff-03-gpt-image-2-visual-lifecycle.zip`

## Current Base Snapshot

Do not start from GitHub `origin/main` alone. It is stale. Start from Sean's Phase 6 project snapshot:

```text
/Users/sean/Documents/AI-Agents/mavs-agent/work/2026-06-06-vibestage-hackathon/project
```

You will likely not receive an OpenAI API key. Implement lifecycle, route contracts, and safe fallback behavior. The final integration agent will run the real `gpt-image-2` generation proof.

## Objective

Complete the `gpt-image-2` visual asset lifecycle:

```text
host generate -> pending -> needs_approval -> approve -> published public stage asset
```

Current code can call `gpt-image-2`, but it publishes immediately. The contract requires host approval before the public stage swaps in generated art.

## Non-Negotiable Boundaries

- Do not use or request Sean's OpenAI API key.
- Do not include generated image bytes, base64, raw OpenAI response, raw prompt, request ID, or API key in the zip.
- Do not use DALL-E, stock images, emoji boss art, SVG illustrations, or non-OpenAI raster fallback.
- Do not alter the global visual design beyond necessary buttons/status copy.
- Do not implement canvas/vision; that is Handoff 01.
- Do not implement Realtime WebRTC; that is Handoff 02.
- Public stage must never show unapproved draft image.
- Public projection must never contain draft URL, base64, raw prompt, raw request ID, or raw OpenAI response.

## Read First

```text
docs/gpt-image-2-visual-system.md
docs/openai-tech-contract.md
docs/openai-proof-ledger-contract.md
docs/acceptance-tests.md
project/lib/visuals/generate.ts
project/lib/visuals/prompts.ts
project/app/api/visuals/generate/route.ts
project/lib/store/memory.ts
project/lib/game/types.ts
project/components/stage/StageClient.tsx
```

Also check current OpenAI Image Generation official docs before coding. Record URL in `PATCH_MANIFEST.md`.

## Allowed Files

You may edit/add:

```text
project/lib/visuals/generate.ts
project/lib/visuals/prompts.ts
project/app/api/visuals/generate/route.ts
project/lib/store/memory.ts
project/lib/game/types.ts
project/components/stage/StageClient.tsx
project/app/globals.css
project/.gitignore
```

Avoid touching player canvas, scoring, Realtime, or unrelated API routes.

## Required Implementation

### 1. VisualAsset State Machine

Implement this exact lifecycle:

```text
idle
-> pending
-> needs_approval
-> published
```

Also support:

```text
pending -> failed
needs_approval -> rejected
rejected -> pending
failed -> pending
```

### 2. Draft Storage Must Not Be Public

Generated draft image must not be public before approval.

Preferred storage:

```text
project/.vibestage-cache/generated-drafts/<asset-id>-<hash>.png
```

Then approval copies it to:

```text
project/public/generated/<asset-id>-<hash>.png
```

Update `.gitignore` so these generated artifacts are not committed:

```text
public/generated/
.vibestage-cache/
```

### 3. Route Actions

Extend:

```text
POST /api/visuals/generate
```

Supported actions:

```text
preflight
generate
approve
reject
```

All actions require host auth.

Expected behavior:

- `preflight`: updates state to `pending`, emits incomplete proof, no OpenAI call.
- `generate`: calls Images API with `model: "gpt-image-2"` only when key exists; writes draft image outside public; state becomes `needs_approval`; emits proof with `visualStatus: "needs_approval"`.
- `approve`: copies draft to public, updates `publicImageUrl`, state `published`, emits final success proof with `visualStatus: "published"`.
- `reject`: clears draft/public transition state, state `rejected`, emits proof.

If `OPENAI_API_KEY` is missing:

- `generate` must return incomplete/failure with explicit redacted reason.
- stage remains playable with layout-only pending/failed visual state.

### 4. Proof Requirements

On successful publish, proof must include:

```text
tech: gpt-image-2
source: gpt-image-2
status: success
visualStatus: published
visualAssetId: present
assetPathHash: present
generatedDuringEventWindow: true when generated during event window
requestIdHash/responseIdHash when available
inputHash: prompt hash
outputHash: hash only, not image bytes
```

On incomplete/failure:

```text
fallbackReason or redactedFailureCode
no raw prompt
no raw response
no image bytes
```

### 5. Host UI

In `StageClient`, update host controls minimally:

- `Visual preflight`
- `Generate boss art`
- `Approve visual`
- `Reject visual`

Rules:

- Buttons only appear/enable when state allows.
- Public stage continues to show placeholder until `published`.
- Host UI may show `needs approval` text but must not embed draft image unless it is a safe local host-only route that still does not expose base64. If this is too risky, skip draft preview and provide approve/reject buttons based on status only.

### 6. No Frontend Redesign

Keep CSS scoped and small. The final integration agent will unify visual polish.

## Acceptance Tests For This Handoff

Run:

```bash
npm test
npm run build
git diff --check
```

Manual smoke without OpenAI key:

- Create room.
- Host clicks `Visual preflight`.
- Stage remains playable.
- Visual state becomes `pending` or `failed/incomplete` with explicit proof.
- No public image URL is emitted.

Manual smoke with OpenAI key, if available:

- Host clicks `Generate boss art`.
- Host sees state `needs_approval`.
- Public stage still shows placeholder, not generated art.
- Host clicks `Approve visual`.
- Public stage shows `publicImageUrl`.
- Proof panel includes `gpt-image-2` success/published.

Projection redaction check:

```bash
curl /api/rooms/<roomId>/state?view=stage
```

Stage JSON must not contain:

```text
draftImageUrl
b64_json
revised_prompt
raw prompt
request id
OpenAI API key
```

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
qa/handoff-03-gpt-image-2-visual-lifecycle/smoke.md
qa/handoff-03-gpt-image-2-visual-lifecycle/screenshots/<optional png>
```

Do not include:

```text
.git/
node_modules/
.next/
.env
.env.*
public/generated/
.vibestage-cache/
generated png/webp/jpeg files
raw OpenAI image response
raw prompt containing hidden/system instructions
API keys
```

`PATCH_MANIFEST.md` must include:

- docs checked
- changed files
- commands run
- whether OpenAI key was unavailable
- visual state transitions verified
- explicit statement: "No secrets or generated image bytes included in this package."
