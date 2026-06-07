# Competition Compliance Boundary

Source: https://luma.com/vibe-hack?tk=nXJdNV
Checked: 2026-06-06 CST

Source event rule: all building happens during the event.

This bundle is pre-event planning material, not a finished runnable submission.

## Allowed Before Event

- product strategy
- architecture plan
- route/state/API contracts
- acceptance tests
- prompt drafts
- visual direction and `gpt-image-2` prompt templates
- review protocol
- event-day task breakdown
- one empty `project/` placeholder directory with no code-shaped scaffold, files, dependencies, symlinks, generated assets, or runnable configuration

## Not Allowed Before Event Unless Organizer Confirms In Writing

- runnable app implementation
- code-shaped scaffold directories such as `app/`, `components/`, `lib/`, `public/generated/`, or `supabase/`
- `package.json`, lockfiles, framework config, route files, component files, or generated source files
- dependency installation
- generated production/demo assets intended to be submitted
- deployed public app
- final database schema provisioned for submission
- final OpenAI-generated visuals for the live demo

## Event-Day Build Boundary

At the event, build the runnable project from the contracts in this bundle.

Recommended statement if asked:

```text
Before the event we prepared product specs, implementation contracts, and acceptance tests. The runnable app, generated assets, integration wiring, and final demo were built during the hackathon window.
```

## Current Project Directory Status

`project/` is intentionally an empty placeholder directory until the official event build window starts or the organizer gives written confirmation that scaffolding is allowed.

Sean approval alone does not override the event rule. If the event has not started and there is no organizer confirmation, stop at planning/contracts and keep `project/` empty.

## Compliance Checklist

Before demo:

- do not claim pre-event code was written during the event
- keep source planning docs separate from event-day commits
- record official event-day start time, first write/install command, and first runnable commit
- generate and cache `gpt-image-2` demo visuals only during the allowed build window
- keep build log or commit history showing event-day implementation
