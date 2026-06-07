# Phase Review Protocol

This is a hard gate for the VibeStage hackathon build.

After every named small phase, dispatch the required review agents for that phase. Do not continue to the next phase until the review is resolved.

Event-day interpretation:

- a "small phase" means one of the 10 named phase gates below, not every tiny edit
- implementation threads are work slices inside named phases; threads do not add extra gates by themselves
- each gate is timeboxed to protect the 16:00 demo deadline
- use real subagents when available; if tool thread limits exist, run them in batches
- if true subagents are unavailable, run the same reviewer personas sequentially and record that fallback in the phase log
- phases 1-8 have exactly 1 review round with 2 reviewers total
- phases 9-10 have at most 3 review rounds total, with 5 reviewers per round
- `BLOCKED`, P0, P1, and P2 findings stop the next phase; P3 findings are logged follow-ups
- for phases 1-8, fix any `BLOCKED` or P0/P1/P2 findings locally after the single review round and use main-agent verification evidence for the phase decision
- for phases 9-10, if round 3 still has `BLOCKED` or P0/P1/P2, stop advancing and report the phase as blocked for Sean decision instead of starting round 4

## When To Trigger

Trigger after each phase:

1. planning/docs bundle
2. project scaffold
3. stage UI shell plus early OpenAI proof skeleton
4. player controller and LAN/QR join
5. room/player APIs and route security matrix
6. text attack, Agents SDK, function tool, and scoring
7. canvas attack, image input, vision scoring, and Structured Outputs
8. `gpt-image-2` visual generation pipeline
9. victory/reset/bots/demo ops and Realtime WebRTC proof
10. final pre-demo freeze

Recommended event-day timebox:

| Phase | Review Budget |
|---|---:|
| scaffold | 8 minutes |
| stage/player/API core | 8 minutes each |
| scoring/vision/image/realtime | 10 minutes each |
| final freeze | 15 minutes |

If review time runs long, require reviewers to return only `BLOCKED` and P0/P1/P2 blockers first. P3 can be appended to the phase log after the next implementation step starts.

If a subagent or reviewer thread hangs past the timebox:

- record the missing reviewer in the phase log
- the main agent immediately runs that same reviewer scope locally as a P0/P1-only fallback
- P2/P3 from the missing reviewer can be added later
- do not advance until all required scopes for that phase have either returned or been covered by the fallback

## Required Reviewers

Phases 1-8 use 2 composite reviewers:

| # | Reviewer | Scope |
|---:|---|---|
| 1 | Product / UI / Reliability Reviewer | first-place strategy, 2-minute clarity, acceptance evidence, fallbacks, projector/mobile UX, generated-image policy, cinematic cyber design guide fit, animation, no overlap |
| 2 | Architecture / AI Boundary / Security Reviewer | module boundaries, game state, rounds, scoring, HP, leaderboard, Agents SDK, Realtime/WebRTC, ephemeral token, function tools, Structured Outputs, vision, `gpt-image-2`, auth, secret hygiene, proof redaction |

Phases 9-10 use 5 focused reviewers:

| # | Reviewer | Scope |
|---:|---|---|
| 1 | Product/Judge-Fit + Reliability/QA Reviewer | first-place strategy, 2-minute clarity, acceptance evidence, fallbacks, bot demo, reset, failure rehearsal |
| 2 | Codebase Architecture + Game Loop Reviewer | module boundaries, framework fit, room state, rounds, scoring, HP, leaderboard, victory transitions |
| 3 | AI Boundary + OpenAI Proof Reviewer | Agents SDK, Realtime/WebRTC, ephemeral token, function tools, Structured Outputs, vision, `gpt-image-2`, deterministic fallbacks |
| 4 | UI / Visual / Animation Reviewer | stage projector, mobile player UX, generated-image policy, cinematic cyber design guide fit, motion usefulness, no overlap |
| 5 | Security / Privacy Reviewer | secret hygiene, API key boundary, host/player auth, proof redaction, user content safety, trust boundaries |

## Output Format

Each reviewer must return:

```text
Reviewer:
Verdict: PASS / PASS WITH RISKS / BLOCKED
Findings:
- [P0/P1/P2/P3] file/path or feature: issue, impact, suggested fix
Test gaps:
- gap
Must fix before next phase:
- item
Can defer:
- item
```

## Gate Rule

The phase can advance only if:

- no reviewer returns `BLOCKED`
- no P0/P1/P2 finding remains unresolved
- every security or secret finding is fixed or explicitly marked false positive
- every UI/image/animation finding that would harm the 2-minute demo is fixed
- every missing acceptance test that blocks demo confidence is added or replaced by a concrete manual smoke

`PASS WITH RISKS` can advance only when the risks are explicitly documented in the phase log and do not threaten the demo.

## Main-Agent Duties

After the required reviews:

1. merge duplicate findings
2. fix P0/P1/P2 issues
3. update affected docs/code
4. record the phase verdict
5. only then start the next phase

## Phase Log Template

```text
Phase:
Date/time:
Reviewed paths:
Reviewer verdicts:
- Product/Judge-Fit + Reliability/QA:
- Codebase Architecture + Game Loop:
- AI Boundary + OpenAI Proof:
- UI / Visual / Animation:
- Security / Privacy:

Blocking findings:
- none / list

Fixes applied:
- item

Advance decision:
PASS / HOLD
```

Phase logs must be written under:

```text
qa/phase-logs/
```

Include:

- timestamp
- reviewed paths
- reviewer verdicts
- blocking findings
- fixes applied
- screenshots or smoke evidence when available
- console/network/security scan status
- advance decision
