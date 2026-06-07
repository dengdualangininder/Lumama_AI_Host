# Phase 6 Text Attack Agents SDK Scoring Log

Phase: text attack, Agents SDK, function tool, Structured Outputs, and scoring
Date/time: 2026-06-06 13:16:23 CST to 13:18 CST

Scope:
- Text attack submit and score.
- Boss HP and leaderboard mutation.
- Real OpenAI Agents SDK proof path.
- Function tool proof event tied to `score_attack`.
- Strict Structured Outputs proof event tied to the same scoring mutation.
- Stage first-screen proof visibility.

Docs checked:
- OpenAI official docs: `Using tools` documents Agents SDK function tool wiring with `tool({ name, parameters, execute })` and attaching tools to `Agent.tools`.
- OpenAI official docs: `Structured Outputs vs JSON mode` documents Responses API `text.format.type = "json_schema"` with `strict: true` and schema adherence.

Reviewed paths:
- `project/lib/ai/agents.ts`
- `project/lib/ai/schemas.ts`
- `project/lib/store/memory.ts`
- `project/app/api/submissions/score/route.ts`
- `project/components/stage/StageClient.tsx`
- `project/components/stage/OpenAIProofPanel.tsx`
- `project/lib/game/types.ts`
- `project/app/api/**/route.ts`

Reviewer verdicts:
- Product / UI / Reliability: BLOCKED in the single Phase 6 review round.
- Architecture / AI Boundary / Security: BLOCKED in the single Phase 6 review round.

Blocking findings from required 2-agent review:
- [P2] Stage first viewport did not reliably show leaderboard update proof; leaderboard could fall below the fixed projector viewport.
- [P2] Structured Outputs public proof displayed as fallback-only and did not show a positive pass signal clearly enough.
- [P2] Structured Outputs path was not a real Responses API strict JSON schema call when an OpenAI key exists.
- [P2] Agents SDK/function tool proof was not tied to the actual scoring mutation; prior flow scored first, then ran a separate proof smoke.

Fixes applied:
- Added a first-screen `top-leader` strip inside the HP card so the current #1 player and score are visible in the primary projector viewport.
- Extended public proof summaries with `source`, `schemaName`, `zodResult`, and `toolName`, then updated the proof panel to render `structured-output: pass` and `function-tool: success score_attack`.
- Added `generateStructuredScoreResult(...)` in `lib/ai/schemas.ts`; when `OPENAI_API_KEY` exists, it calls `client.responses.create(...)` with `text.format.type = "json_schema"`, `strict: true`, schema hash, Zod validation, request/response hash proof, and fallback on parse/schema/API failure.
- Added `score_attack` apply tool in `lib/ai/agents.ts`; the Agents SDK `Agent` calls the function tool exactly once, the tool calls Structured Outputs, and the server applies score/HP mutation exactly once through `applyScoreResult(...)`.
- Updated `/api/submissions/score` `action: "score_pending"` to use `runAgentsSdkScoreSubmission(...)` instead of separate fallback score plus proof smoke.
- Kept duplicate score protection through submission locks, room apply locks, existing score idempotency, and server-side score/damage clamps.

Verification:
- `OPENAI_API_KEY`: present in process env, not stored in project `.env`.
- `npm test`: pass.
- `npm run build`: pass.
- `git diff --check`: pass.
- `npm audit --omit=dev`: found 0 vulnerabilities.
- Source-only secret pattern scan over app source/config/public files: 0 matches.
- Production server: `http://10.67.32.94:3018` / `http://127.0.0.1:3018`.
- Production text/Agents SDK scoring smoke:
  - create room: 201
  - join player: 201
  - start text round: 200
  - submit text attack: 201
  - score pending via `/api/submissions/score` `action: "score_pending"`: 200
  - public stage state: 200
  - room: `vbr-beee52c9`, code `EE52C9`
  - boss HP: 120 -> 103, delta 17
  - leaderboard top: `Phase6 Player`, score 91
  - host proof ledger contained:
    - `structured-output`, source `structured-output`, status `success`, schema `score_result`, `zodResult: "pass"`
    - `function-tool`, source `agents-sdk`, status `success`, `toolName: "score_attack"`
    - `agents-sdk`, source `agents-sdk`, status `success`, `toolName: "score_attack"`
- Browser stage smoke:
  - 1440x900 stage first viewport showed boss HP 103, `#1 Phase6 Player 91`, `agents-sdk: success score_attack`, `function-tool: success score_attack`, and `structured-output: pass`.
  - console errors: 0
  - screenshot: `qa/screenshots/phase-6/phase-6-stage-agents-score-linked-1440.png`

Remaining risks / deferred P3:
- Canvas attack and OpenAI vision proof are not Phase 6 scope; they remain Phase 7.
- `gpt-image-2` published asset proof is not Phase 6 scope; it remains Phase 8.
- Realtime WebRTC browser connection proof is not Phase 6 scope; it remains Phase 9.

Phase decision:
- PASS for Phase 6 under the updated single-round Phase 1-8 protocol.
- Stop here per Sean request; do not start Phase 7 until Sean reviews current progress.
