# Stage Projector Contract

The stage screen is a game surface, not a landing page.

## No Landing Page

The first viewport of `/`, `/host`, and `/stage/[roomId]` must be functional product UI:

- `/` can redirect to `/host` or show a direct create-room control
- `/host` shows room creation and demo controls
- `/stage/[roomId]` shows the game state

Do not build a marketing hero, pitch page, or decorative landing page as the first screen.

## 1920x1080 Layout

Target viewport:

```text
1920x1080, no body scroll
```

Required fixed regions:

| Region | Rule |
|---|---|
| Boss/visual | left 55-65%; fixed aspect slot; no layout shift across `pending/needs_approval/published/failed` |
| HP/current round | top center/right; always dominant; min 44px label, min 64px HP number |
| QR/direct URL | fixed right rail; QR min 180px with quiet zone; direct URL/code readable |
| Leaderboard | max 5 visible rows; stable row height; overflow summarized |
| MC/submission feed | max 3 visible feed rows; line clamp |
| OpenAI proof | compact badges only on stage; detailed metadata in host/debug view |

Stage body:

- no nested cards
- no scroll
- no clipped key text
- no overlap between boss art, QR, leaderboard, proof badges, HP, or damage animation
- high contrast for projector readability
- text letter spacing stays `0`

## Boss Art Slot

Boss image generation uses landscape `1536x1024`, but stage is 16:9.

Slot rules:

- slot aspect: stable landscape region inside left 55-65% of stage
- use `object-fit: cover` only when the boss silhouette remains visible
- default object position: center-left
- reserve overlay safe zone on right side of generated prompt
- if crop hurts readability, use matte/background fill and `object-fit: contain`
- screenshots required for `pending`, `failed`, `needs_approval`, and `published`

Generated images must not carry complex text. Deterministic React/CSS overlays handle labels.

## Text Limits

Seed and test worst cases:

- boss name: 64 chars
- player name: 80 chars
- MC line: 280 chars
- attack text: 280 chars
- direct URL: long tunnel URL
- players: 10

Rules:

- line clamp or ellipsis long text
- stable heights for rows and feed items
- no polling-triggered re-entry animation for unchanged rows
- newest changed row may animate; unchanged rows stay still

## Animation Boundaries

Animations must support the demo, not cover controls.

- HP hit tween stays inside HP/boss region
- damage burst never covers QR, leaderboard, or proof badges
- rapid 5-score burst test must not create overlap or unreadable text
- victory reveal must not block reset control for host
- reduced motion fallback is acceptable

## Screenshot Matrix

Use Browser or Playwright after implementation:

1. initial stage with QR
2. long-text seed state
3. active text scoring
4. rapid 5-score burst
5. boss art `pending`
6. boss art `failed`
7. boss art `needs_approval`
8. boss art `published`
9. victory screen

Fail if:

- body scroll appears
- QR cannot be scanned
- key text is clipped
- HP/leaderboard/proof/QR overlap
- boss art crop hides the boss silhouette
