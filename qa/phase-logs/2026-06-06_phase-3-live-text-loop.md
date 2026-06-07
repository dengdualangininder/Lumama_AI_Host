# Phase 3 Live Text Loop Log

Phase: live room / player join / text attack loop
Date/time: 2026-06-06 12:23:27 CST

Scope:
- Host creates a live room and stores room-scoped host secret in same-tab sessionStorage.
- Stage polls redacted public/host projections, shows QR/direct URL, HP, feed, leaderboard, proof panel, and demo controls.
- Player joins by QR/direct URL, receives fallback role, stores room-scoped player credentials, polls player projection, submits text attack.
- Host scores pending text submission; boss HP and leaderboard update.
- Security hardening for room lifecycle, rate limits, player epoch validation, reset tombstone, canvas input boundary, Realtime auth boundary, proof correctness.

Round 1 reviewer verdicts:
- Product/Judge-Fit + Reliability/QA: BLOCKED. P2 QR/direct URL used `window.location.origin` and could produce localhost QR for real phones.
- Codebase Architecture + Game Loop: BLOCKED. P2 public stage reads auto-created rooms, stale/inactive round scoring, out-of-order round start, missing room-level final-apply guard, missing roomEpoch validation, missing canvas validation.
- AI Boundary + OpenAI Proof: BLOCKED. P2 Realtime token_minted was marked success too early, player Realtime branch rejected all players, canvas/vision proof missing, actual scoring skipped structured-output proof.
- UI / Visual / Animation: BLOCKED. P2 missing animation/reduced-motion support and visual centerpiece read as empty scaffold.
- Security / Privacy: BLOCKED. P1 stage GET could create/restore rooms and cost-bearing routes lacked rate limits; P2 Realtime player auth missing, reset invalidation incomplete, canvas boundary missing.

Fixes applied after round 1:
- Split room read from room creation: only `/api/rooms/create` creates normal rooms; `/stage/demo` can still bootstrap demo; unknown rooms return 404 and reset tombstoned rooms return 410.
- Added reset tombstones and scoped lock cleanup; old stage URLs do not resurrect after reset.
- Added roomEpoch validation for player state and submission routes; stale credentials return `stale_room_epoch`.
- Added in-memory route rate limits for room create, join, round start, submission, score, score-pending, finish boss, reset, visual generation, and Realtime session.
- Blocked `startRound` while a round is active or pending submissions exist; enforced next locked round order.
- `scorePending` scores only current active round submissions and then completes the round, enabling the next locked round.
- Added room-level final-apply guard plus structured-output proof event before fallback score mutation.
- Added server-side canvas data URL validation: MIME allowlist, decoded byte limit, dimension parsing, rough nonblank check, and `vision` fallback/incomplete proof events.
- Updated Realtime session route to authenticate host or player, reject inactive/completed rooms before OpenAI calls, rate-limit per actor, and record token mint as `incomplete` until WebRTC offer/auth proof exists.
- Stage host actions no longer duplicate hostSecret in JSON body; secret stays in header.
- Added host-selected Phone base URL, QR precedence `sessionStorage` -> `NEXT_PUBLIC_APP_URL` -> origin, and localhost QR blocking.
- Added animated cinematic boss signal, scanline motion, and `prefers-reduced-motion` guard; no non-OpenAI raster/SVG/stock/emoji boss fallback.
- Added gpt-image-2 generated asset persistence for host-triggered `generate` action under ignored `public/generated/*.png`.
- Removed production-broken `/favicon.ico` route and replaced with static transparent technical favicon; production favicon now returns 200.
- Production CSP now omits `unsafe-eval`; dev keeps it for Next tooling.

Verification after fixes:
- `npm run typecheck`: pass.
- `npm test`: pass.
- `npm run build`: pass.
- `npm audit --omit=dev`: pass, `found 0 vulnerabilities`.
- Source secret scan excluding `node_modules`, `.next`, and lockfile: no matches.
- `.next/static` scan for OpenAI keys, host/player secrets, and client secret strings: no matches.
- Product illustrative asset scan excluding `node_modules`, `.next`, and `public/generated`: no raster/SVG product assets.
- Dev API smoke:
  - unknown stage: 404 `room_not_found`
  - create room: 201
  - host state: 200
  - start first round: 200 text, `canStartRound=false`
  - second start while active: 409 `round_already_active`
  - join player: 201 with roomEpoch
  - stale player state: 409 `stale_room_epoch`
  - valid player state: 200 text round
  - text submit: 201 pending
  - start with pending/active: 409
  - score pending: 200, 1 scored
  - stage after score: HP 108, leaderboard score 72, structured-output proof present
  - host after score: currentRound null, `canStartRound=true`
  - start second round: 200 canvas
  - invalid canvas MIME: 400 `invalid_canvas_mime`
  - reset: new roomId, old stage 410 `room_expired`
- Realtime player auth smoke on setup room: 409 `realtime_room_not_active`, proving player branch validates before OpenAI calls.
- Production API smoke on `http://localhost:3001`:
  - create room -> start text -> join -> submit -> score pending -> stage HP 108 / leaderboard 72 / structured-output proof present.
  - unknown stage remains 404.
  - reset tombstones old room.
- Production favicon smoke: `GET /favicon.ico` returns 200.
- Production browser smoke via Playwright MCP:
  - `http://localhost:3001/stage/demo` loads with 0 console errors.
  - Screenshot: `qa/screenshots/phase-3/stage-demo-prod-fixes-1440-mcp.png`
  - Localhost QR is blocked with LAN URL warning; no Next dev badge.

Round 2 review status:
- Completed at 2026-06-06 12:29:59 CST with 5 reviewers.
- Product/Judge-Fit + Reliability/QA: BLOCKED.
  - P2 `npm test` currently fails because stale `.next/dev/types/validator.ts` references deleted `app/favicon.ico/route.js`.
  - P3 Stage blocks localhost QR, but still displays the localhost direct URL text.
- Codebase Architecture + Game Loop: BLOCKED.
  - P2 current test gate fails due stale `.next/dev` favicon route generated type.
  - P2 host/admin rate limits run before host auth, so unauthenticated callers who know a roomId can consume host quotas.
  - P3 completed rooms can still show score controls if many pending submissions remain after boss defeat.
- AI Boundary + OpenAI Proof: BLOCKED.
  - P2 canvas nonblank validation is byte-entropy based, not pixel-level; blank PNG-like inputs can pass.
  - P2 current test gate fails due stale `.next/dev` favicon route generated type.
- UI / Visual / Animation: BLOCKED.
  - P2 current test gate fails due stale `.next/dev` favicon route generated type.
  - P2 IPv6 loopback / bind-all phone URLs are not fully blocked; `[::1]` and `0.0.0.0` need normalization.
  - P3 current visual direction is acceptable for MVP and reduced-motion is implemented.
- Security / Privacy: BLOCKED.
  - P2 public IP rate limit trusts client-controlled `x-forwarded-for`; room creation can bypass limits by rotating the header.
  - P2 current test gate fails due stale `.next/dev` favicon route generated type.
  - P3 routes still accept host/player secrets in request bodies as fallback.
  - P3 production CSP still allows inline scripts/styles.

Advance decision:
- HOLD. Phase 3 round 2 has unresolved P2 blockers, so the project must not advance to round 3 or the next named phase yet.
- Per Sean's instruction, pause here after this review round so he can inspect current progress before any further fixes.

Protocol update:
- At 2026-06-06 12:47:47 CST, Sean changed review rules: phases 1-8 now use a single 2-agent review round; phases 9-10 use at most 3 review rounds, with 5 agents per round.
- Updated current planning contracts in `README.md`, `docs/phase-review-protocol.md`, `docs/hackathon-runbook.md`, `docs/event-start-prompt.md`, `docs/acceptance-tests.md`, `docs/implementation-tasks.md`, and `docs/event-day-scaffold-spec.md`.

Fixes applied after Sean's inspection:
- Changed `npm run typecheck` to remove stale `.next/dev` build artifacts before and after `next typegen`, then run `tsc --noEmit`; `npm test` is green again.
- Added a global room-create bucket and stopped trusting client-supplied forwarding headers unless `VIBESTAGE_TRUST_PROXY_HEADERS=1`.
- Moved host/admin rate-limit consumption after successful host authentication for start round, score pending, reset, and finish boss.
- Replaced canvas byte-entropy blank detection with pixel-level PNG decoding and scanline unfiltering; blank PNG canvas now fails before OpenAI.
- Normalized loopback host checks for `[::1]` and `0.0.0.0`; blocked QR state no longer displays a copyable localhost direct URL.

Verification after fixes:
- `npm test`: pass.
- `git diff --check`: pass.
- `npm run build`: pass.
- `npm audit --omit=dev`: pass, `found 0 vulnerabilities`.
- Production API smoke on `http://127.0.0.1:3015`:
  - invalid host `startRound` calls returned 401 and did not consume host quota; valid host start still returned 200.
  - room-create spoof attempts with rotated `x-forwarded-for` hit 429 after the shared local bucket.
  - text attack submit and score-pending updated HP to 108 and leaderboard score to 72.
  - blank PNG canvas returned 400 `blank_canvas`.
  - drawn PNG canvas returned 201.
- Production browser smoke on `http://localhost:3016/stage/demo`:
  - stage loaded with 0 console errors.
  - screenshot saved to `qa/screenshots/phase-3/phase-3-stage-after-round2-fixes-1440.png`.

Updated advance decision:
- HOLD until the new Phase 3 single-round 2-agent review completes with no unresolved BLOCKED/P0/P1/P2.

Updated protocol Phase 3 review:
- Completed at 2026-06-06 12:51:37 CST with 2 reviewers.
- Product / UI / Reliability: PASS WITH RISKS.
  - P3 `CanvasAttack.tsx` still shows a pending canvas scaffold outside canvas scope; defer to Phase 7 / final polish.
- Architecture / AI Boundary / Security: BLOCKED.
  - P2 `/api/submissions/score` consumed score/proof quota before host authentication.

Fix after updated review:
- Moved `/api/submissions/score` host validation before `checkRateLimit`, matching the host/admin route pattern.

Verification after updated review fix:
- `npm test`: pass.
- `npm run build`: pass.
- `git diff --check`: pass.
- `npm audit --omit=dev`: pass, `found 0 vulnerabilities`.
- Production score quota regression on `http://127.0.0.1:3017`:
  - five invalid score requests returned 401.
  - valid host score returned 200.
  - valid host `proof_smoke` returned 200 with `success`.

Final Phase 3 advance decision:
- PASS WITH RISKS under Sean's updated single-round 2-agent protocol. No unresolved P0/P1/P2 remains for Phase 3.
- Advance to Phase 4: player controller and LAN/QR join.
